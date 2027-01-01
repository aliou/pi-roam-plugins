import SwiftUI
import WebKit

struct DiffRow: Equatable {
  let kind: String
  let number: Int
  let oldNumber: Int
  let text: String
  var side: String { kind == "remove" ? "old" : "new" }

  static func parse(_ patch: String) -> [Self] {
    var old = 0
    var new = 0
    var insideHunk = false
    return patch.split(separator: "\n", omittingEmptySubsequences: false).compactMap { line in
      if let match = line.prefixMatch(of: /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)/),
        let before = Int(match.1), let after = Int(match.2) {
        old = before
        new = after
        insideHunk = true
        return Self(kind: "hunk", number: 0, oldNumber: 0, text: match.3.isEmpty ? String(line) : String(match.3))
      }
      guard insideHunk, let sign = line.first else { return nil }
      let text = String(line.dropFirst())
      switch sign {
      case "-":
        defer { old += 1 }
        return Self(kind: "remove", number: old, oldNumber: old, text: text)
      case "+":
        defer { new += 1 }
        return Self(kind: "add", number: new, oldNumber: 0, text: text)
      case " ":
        defer { old += 1; new += 1 }
        return Self(kind: "same", number: new, oldNumber: old, text: text)
      default: return nil
      }
    }
  }
}

struct ChangesDiffWebView: UIViewRepresentable {
  let rows: [DiffRow]
  let comments: [ChangesResponse.Comment]
  let colors: ShellTheme.Colors?
  let select: (DiffRow) -> Void
  let edit: (ChangesResponse.Comment) -> Void

  class Coordinator: NSObject, WKScriptMessageHandler {
    var html = ""
    var rows: [DiffRow] = []
    var comments: [ChangesResponse.Comment] = []
    var select: ((DiffRow) -> Void)?
    var edit: ((ChangesResponse.Comment) -> Void)?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
      guard message.frameInfo.isMainFrame, let id = message.body as? Int else { return }
      if rows.indices.contains(id) { select?(rows[id]) }
      if id < 0 && comments.indices.contains(-(id + 1)) { edit?(comments[-(id + 1)]) }
    }
  }

  func makeCoordinator() -> Coordinator { Coordinator() }

  func makeUIView(context: Context) -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.userContentController.add(context.coordinator, name: "line")
    let web = WKWebView(frame: .zero, configuration: configuration)
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.contentInsetAdjustmentBehavior = .never
    return web
  }

  static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
    web.configuration.userContentController.removeScriptMessageHandler(forName: "line")
  }

  func updateUIView(_ web: WKWebView, context: Context) {
    context.coordinator.select = select
    context.coordinator.edit = edit
    let document = html
    guard context.coordinator.html != document else { return }
    let first = context.coordinator.html.isEmpty
    context.coordinator.html = document
    context.coordinator.rows = rows
    context.coordinator.comments = comments
    if first || web.isLoading {
      web.loadHTMLString(document, baseURL: nil)
    } else {
      web.callAsyncJavaScript("const next = new DOMParser().parseFromString(html, 'text/html'); document.head.replaceChildren(...next.head.childNodes); document.body.replaceChildren(...next.body.childNodes);", arguments: ["html": document], in: nil, in: .page)
    }
  }

  private var html: String {
    let palette = colors ?? ShellTheme.bundled?.dark
    var oldComments: [Int: [Int]] = [:]
    var newComments: [Int: [Int]] = [:]
    let old = Dictionary(rows.filter { $0.oldNumber > 0 }.map { ($0.oldNumber, $0.text) }, uniquingKeysWith: { first, _ in first })
    let new = Dictionary(rows.filter { $0.number > 0 && $0.side == "new" }.map { ($0.number, $0.text) }, uniquingKeysWith: { first, _ in first })
    var outdated: [Int] = []
    for (index, comment) in comments.enumerated() {
      let anchor = comment.anchor
      let lines = anchor.side == "old" ? old : new
      let matches = !anchor.quote.isEmpty && anchor.quote.enumerated().allSatisfy { offset, text in
        lines[anchor.line + offset].map { String($0.prefix(4000)) } == text
      }
      guard matches else { outdated.append(index); continue }
      if anchor.side == "old" { oldComments[anchor.endLine, default: []].append(index) }
      else { newComments[anchor.endLine, default: []].append(index) }
    }
    var body = outdated.map { card($0, outdated: true) }.joined()
    if rows.isEmpty { body += "<p>No text changed.</p>" }
    for (index, row) in rows.enumerated() {
      let code = escape(row.text)
      if row.kind == "hunk" {
        body += "<div class='hunk'>\(code)</div>"
        continue
      }
      let sign = row.kind == "remove" ? "−" : row.kind == "add" ? "+" : " "
      body += "<button class='row \(row.kind)' aria-label='Comment on line \(row.number) (\(row.side))' onclick='webkit.messageHandlers.line.postMessage(\(index))'><span class='number'>\(row.number)</span><span class='sign'>\(sign)</span><code>\(code)</code></button>"
      let anchored = (oldComments.removeValue(forKey: row.oldNumber) ?? []) +
        (row.kind == "remove" ? [] : newComments.removeValue(forKey: row.number) ?? [])
      body += anchored.map { card($0, outdated: false) }.joined()
    }
    body += (oldComments.values.flatMap { $0 } + newComments.values.flatMap { $0 }).map { card($0, outdated: true) }.joined()
    return """
    <!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
    <style>
    :root { color-scheme: dark; --surface: \(palette?.surface ?? "#1c1c1c"); --raised: \(palette?.raised ?? "#282827");
    --ink: \(palette?.text ?? "#e8e8d3"); --muted: \(palette?.secondary ?? "#98988b");
    --add: \(palette?.positive ?? "#afd787"); --remove: \(palette?.negative ?? "#da5d5a"); --warning: \(palette?.warning ?? "#ffaf00"); }
    body { margin: 0; color: var(--ink); background: var(--surface); font: 13px ui-monospace, monospace; }
    .row { display: flex; min-height: 24px; align-items: center; gap: 8px; line-height: 24px; }
    button { font: inherit; color: inherit; background: transparent; border: 0; padding: 0; text-align: left; width: 100%; }
    .number { width: 36px; flex: none; font-size: 11px; color: var(--muted); text-align: right; }
    .sign { width: 10px; flex: none; }
    code { color: var(--ink); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; padding-right: 12px; }
    .add { background: color-mix(in srgb, var(--add) 12%, var(--surface)); color: var(--add); }
    .remove { background: color-mix(in srgb, var(--remove) 12%, var(--surface)); color: var(--remove); }
    .hunk { color: var(--muted); padding: 0 62px; line-height: 24px; }
    aside { margin: 10px 16px; border-radius: 9px; border-inline-start: 3px solid var(--muted);
      background: var(--raised); padding: 14px; font: 16px/22px -apple-system, sans-serif; overflow-wrap: anywhere; }
    aside.draft { border-color: var(--warning); } aside.draft strong { color: var(--warning); }
    header { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; font-size: 13px; }
    header span { color: var(--muted); } p { margin: 16px; }
    </style><body>\(body)</body></html>
    """
  }

  private func card(_ index: Int, outdated: Bool) -> String {
    let comment = comments[index]
    let state = comment.state == "open" ? (comment.mine == true ? " · sent" : "") : " · \(escape(comment.state))"
    let line = comment.anchor.line == comment.anchor.endLine ? "Line \(comment.anchor.line)" : "Lines \(comment.anchor.line)–\(comment.anchor.endLine)"
    let style = comment.state == "draft" ? "draft" : ""
    let name = comment.mine == true ? "You" : escape(comment.authorName)
    let content = "<header><strong>\(name)\(state)</strong><span>\(line)\(outdated ? " · Outdated" : "")</span></header>\(escape(comment.body))"
    let editable = comment.mine == true && comment.state == "draft"
    return "<aside class='\(style)'>\(editable ? "<button onclick='webkit.messageHandlers.line.postMessage(\(-index - 1))'>\(content)</button>" : content)</aside>"
  }

  private func escape(_ text: String) -> String {
    text.replacingOccurrences(of: "&", with: "&amp;")
      .replacingOccurrences(of: "<", with: "&lt;")
      .replacingOccurrences(of: ">", with: "&gt;")
  }
}

import PDFKit

struct FileViewer: View {
  @Environment(\.dismiss) private var dismiss
  @State private var response: RoamFilesResponse?
  @State private var rendered: String?
  @State private var source = false
  @State private var selection: ClosedRange<Int>?
  @State private var local: URL?
  @State private var shared: URL?
  @State private var fetching = false
  @State private var downloadFailed = false
  let file: RoamFile
  let colors: ShellTheme.Colors?
  let read: (Bool) async throws -> RoamFilesResponse
  let markdown: (String) async throws -> String
  let quote: ((String) -> Void)?

  private var ext: String { URL(filePath: file.path).pathExtension.lowercased() }
  private var isImage: Bool { ["png", "jpg", "jpeg", "heic", "gif", "webp"].contains(ext) }
  private var canShowNative: Bool { isImage || ext == "pdf" }
  private var isMarkdown: Bool { ["md", "markdown"].contains(ext) }
  private var lines: [String] { (response?.text ?? "").components(separatedBy: .newlines) }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "File", handleID: "dismissFile", locked: false) {
      VStack(spacing: 0) {
        HStack {
          Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).shellControl(colors) }
            .accessibilityLabel("Close File")
          VStack(alignment: .leading, spacing: 2) {
            Text(response?.name ?? file.name).font(.headline).lineLimit(1).accessibilityIdentifier("viewerFileName")
            Text(file.path).font(.caption.monospaced()).lineLimit(1).truncationMode(.middle)
              .foregroundStyle(colors?[\.secondary] ?? .secondary)
          }
          Spacer()
          if response?.kind == "text", isMarkdown, rendered != nil {
            Button { source.toggle(); selection = nil } label: {
              Text(source ? "Preview" : "Source").padding(.horizontal, 12).frame(minHeight: 44).shellControl(colors)
            }
          }
        }.buttonStyle(.plain).padding(.horizontal, 16).frame(minHeight: 60)
        Divider()
        content.frame(maxWidth: .infinity, maxHeight: .infinity)
        if let selection, let quote, response?.text != nil, selection.upperBound <= lines.count {
          Button("Quote \(selection.count == 1 ? "line \(selection.lowerBound)" : "lines \(selection.lowerBound)–\(selection.upperBound)")") {
            quote((["\(file.path):\(selection.lowerBound)\(selection.count == 1 ? "" : "–\(selection.upperBound)")"] + lines[(selection.lowerBound - 1)..<selection.upperBound]).joined(separator: "\n"))
            dismiss()
          }.buttonStyle(.borderedProminent).accessibilityIdentifier("quoteFileLines").padding()
        }
      }.foregroundStyle(colors?[\.text] ?? .primary)
    }
    .preferredColorScheme(.dark)
    .task {
      do {
        let value = try await read(false)
        try Task.checkCancellation()
        response = value
        if let text = value.text, isMarkdown { rendered = try? await markdown(text) }
        if value.kind == "download", canShowNative, (value.size ?? Int.max) <= 25 * 1024 * 1024 {
          local = try await download()
        }
      } catch {
        if !Task.isCancelled, response == nil { response = .init(kind: "failed") }
      }
    }
    .sheet(isPresented: Binding(get: { shared != nil }, set: { if !$0 { shared = nil } })) {
      if let shared { FileShare(url: shared) }
    }
    .onDisappear { if let local { try? FileManager.default.removeItem(at: local.deletingLastPathComponent()) } }
  }

  @ViewBuilder private var content: some View {
    switch response?.kind {
    case "text":
      FileTextWebView(text: response?.text ?? "", html: source ? nil : rendered, colors: colors, selectable: quote != nil) { line in
        if let current = selection, current.count == 1, line != current.lowerBound {
          selection = min(line, current.lowerBound)...max(line, current.lowerBound)
        } else { selection = line...line }
      }.id(source || rendered == nil)
    case "download":
      if let local, ext == "pdf", let document = PDFDocument(url: local) {
        FilePDF(document: document)
      } else if let local, isImage, let image = UIImage(contentsOfFile: local.path) {
        Image(uiImage: image).resizable().scaledToFit().accessibilityLabel(file.name)
      } else {
        VStack(spacing: 10) {
          Label("No preview available", systemImage: "doc")
          if let size = response?.size {
            Text(ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)).font(.caption).foregroundStyle(.secondary)
          }
          Button("Download and share") {
            fetching = true
            Task {
              defer { fetching = false }
              do {
                if local == nil { local = try await download() }
                shared = local
                downloadFailed = false
              } catch { if !Task.isCancelled { downloadFailed = true } }
            }
          }.disabled(fetching)
          if downloadFailed { Text("Could not download this file.").font(.footnote) }
        }
      }
    case "away": Text("The machine is unavailable.")
    case nil: ProgressView()
    default: Text("Could not open this file.")
    }
  }

  private func download() async throws -> URL {
    guard let address = try await read(true).url, let url = URL(string: address) else { throw URLError(.badURL) }
    let (temporary, reply) = try await URLSession(configuration: .ephemeral).download(from: url)
    guard let http = reply as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw URLError(.badServerResponse) }
    try Task.checkCancellation()
    let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    let name = (response?.name ?? file.name).replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "\\", with: "_")
    let destination = directory.appending(path: ["", ".", ".."].contains(name) ? "file" : name)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    try FileManager.default.moveItem(at: temporary, to: destination)
    return destination
  }
}

private struct FileTextWebView: UIViewRepresentable {
  let text: String
  let html: String?
  let colors: ShellTheme.Colors?
  let selectable: Bool
  let select: (Int) -> Void

  final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    var select: (Int) -> Void
    init(_ select: @escaping (Int) -> Void) { self.select = select }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
      if let line = message.body as? Int, line > 0 { select(line) }
    }
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
      decisionHandler(action.navigationType == .other && action.request.url?.absoluteString == "about:blank" ? .allow : .cancel)
    }
  }

  func makeCoordinator() -> Coordinator { Coordinator(select) }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.add(context.coordinator, name: "fileLine")
    let web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = context.coordinator
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.backgroundColor = .clear
    let body = html.map { "<article>\($0)</article>" } ?? text.components(separatedBy: .newlines).enumerated().map { index, line in
      let n = index + 1
      let marker = selectable ? "<button data-line=\"\(n)\" aria-label=\"Line \(n)\">\(n)</button>" : "<span>\(n)</span>"
      return "<div class=\"line\">\(marker)<code>\(escape(line))</code></div>"
    }.joined()
    web.loadHTMLString("""
      <!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
      <style>
        html { color-scheme: dark; color: \(hex(colors?.text, "#eee")); font: 16px -apple-system, system-ui; }
        body { margin: 0; } article { padding: 0 16px; overflow-wrap: anywhere; } pre { overflow-x: auto; }
        .line { display: grid; grid-template-columns: 3.2em minmax(0, 1fr); min-height: 28px; align-items: start; }
        button, .line span { background: transparent; border: 0; color: \(hex(colors?.secondary, "#aaa")); text-align: right; padding: 4px 8px; font: 13px ui-monospace; }
        code { font: 13px/1.6 ui-monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
        .line code { padding: 3px 8px; }
        .selected { background: \(hex(colors?.raised, "#303030")); }
      </style>\(body)
      <script>
        let anchor = null;
        document.addEventListener('click', e => {
          const button = e.target.closest('button[data-line]');
          if (!button) return;
          const n = Number(button.dataset.line), begin = anchor ?? n;
          document.querySelectorAll('button[data-line]').forEach(mark => {
            const i = Number(mark.dataset.line);
            mark.parentElement.classList.toggle('selected', i >= Math.min(n, begin) && i <= Math.max(n, begin));
          });
          anchor = anchor === null || anchor === n ? n : null;
          window.webkit.messageHandlers.fileLine.postMessage(n);
        });
      </script>
      """, baseURL: nil)
    return web
  }

  func updateUIView(_ web: WKWebView, context: Context) { context.coordinator.select = select }

  private func hex(_ token: String?, _ fallback: String) -> String {
    guard let value = token, value.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil else { return fallback }
    return value
  }

  private func escape(_ value: String) -> String {
    value.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
  }
}

private struct FilePDF: UIViewRepresentable {
  let document: PDFDocument
  func makeUIView(context: Context) -> PDFView {
    let view = PDFView()
    view.autoScales = true
    view.document = document
    return view
  }
  func updateUIView(_ view: PDFView, context: Context) {}
}

private struct FileShare: UIViewControllerRepresentable {
  let url: URL
  func makeUIViewController(context: Context) -> UIActivityViewController {
    UIActivityViewController(activityItems: [url], applicationActivities: nil)
  }
  func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
