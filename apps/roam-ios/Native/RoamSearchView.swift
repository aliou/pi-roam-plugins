import SwiftUI
import UIKit

struct RoamSearchHit: Decodable, Identifiable {
  let session: String
  let conversation: String
  let entry: Int
  let title: String
  let text: String
  let time: Double
  var id: String { "\(session)/\(conversation)/\(entry)" }
}

struct RoamSearchFile: Decodable, Identifiable {
  var machine: String? = nil
  var workspace: String? = nil
  let path: String
  let name: String
  let folder: String
  var id: String { path }
}

struct RoamSearchResults: Decodable {
  var offline: Bool?
  var messages: [RoamSearchHit] = []
  var files: [RoamSearchFile] = []
  var unavailable: [String] = []
}

struct RoamSearchView: View {
  let model: AppModel
  let recent: [RoamSession]
  let projects: [RoamProject]
  let project: RoamProject?
  let colors: ShellTheme.Colors?
  let close: () -> Void
  let openSession: (RoamSession) -> Void
  let openProject: (RoamProject) -> Void
  let openMessage: (RoamSearchHit) async -> Bool
  let create: (String) async -> Void
  let rowActions: RoamRowActions
  let web: RoamWebController
  let preview: Bool
  let mutate: (RoamRowMutation, RoamRowActions.Target) -> Void
  let rename: (RoamRowActions.Target, String) -> Void
  let rowNotice: () -> AnyView

  @FocusState private var focused: Bool
  @State private var query = ""
  @State private var results = RoamSearchResults()
  @State private var loading = false
  @State private var error: String?
  @State private var notice: String?
  @State private var allMessages = false
  @State private var opening = false
  @State private var selectedFile: RoamFile?
  private var term: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
  private var sessions: [RoamSession] {
    var seen = Set<String>()
    let rows = recent + projects.flatMap(\.sessions) + model.searchSessions
    return rows.filter { visible($0.id) && seen.insert($0.id).inserted &&
      (rowActions.renamed[$0.id] ?? $0.name).localizedCaseInsensitiveContains(term) }
  }
  private var messages: [RoamSearchHit] { results.messages.filter { visible($0.session) } }
  private var matchingProjects: [RoamProject] { projects.filter { $0.name.localizedCaseInsensitiveContains(term) } }

  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 10) {
        HStack(spacing: 10) {
          Image(systemName: "magnifyingglass").foregroundStyle(secondary)
          TextField("Search", text: $query)
            .tint(colors?[\.accent] ?? .accentColor)
            .focused($focused)
            .accessibilityIdentifier("roamSearchField")
            .textInputAutocapitalization(.never)
        }
        .padding(.leading, 14)
        .frame(minHeight: 44)
        .shellControl(colors)
        Button(action: close) { Image(systemName: "xmark").frame(width: 44, height: 44) }
          .accessibilityLabel("Close search")
          .shellControl(colors)
      }
      .buttonStyle(.plain)
      .padding(.bottom, 12)
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          if term.isEmpty {
            heading("Recent sessions")
            ForEach(recent.prefix(12)) { session in sessionRow(session) }
          } else {
            messageResults
            if !results.files.isEmpty {
              heading(project.map { "Files in \($0.name)" } ?? "Files")
                .padding(.top, 8)
              VStack(spacing: 0) {
                ForEach(results.files) { file in
                  Button {
                    guard let machine = file.machine, let workspace = file.workspace else { return }
                    focused = false
                    selectedFile = RoamFile(path: file.path, name: file.name, kind: "file", machine: machine, workspace: workspace)
                  } label: {
                    HStack(spacing: 14) {
                      Image(systemName: "doc.text").foregroundStyle(secondary).frame(width: 20)
                      VStack(alignment: .leading, spacing: 2) {
                        Text(file.name).font(.subheadline.monospaced())
                        Text(file.folder).font(.footnote).foregroundStyle(secondary)
                      }
                      Spacer()
                    }
                    .padding(.horizontal, 20)
                    .frame(minHeight: 58)
                    .contentShape(Rectangle())
                  }
                  .disabled(file.machine == nil || file.workspace == nil)
                  .accessibilityHint("Opens the file")
                  if results.files.last?.id != file.id { Divider().padding(.leading, 54) }
                }
              }
              .background(raised, in: RoundedRectangle(cornerRadius: 12))
            }
            if !sessions.isEmpty {
              heading("Sessions")
              ForEach(sessions.prefix(12)) { session in sessionRow(session) }
            }
            if !matchingProjects.isEmpty {
              heading("Projects")
              ForEach(matchingProjects) { item in
                Button { openProject(item) } label: { row(item.name, icon: "folder") }
              }
            }
            if loading { ProgressView("Searching…") }
            if let error { Text(error).font(.footnote).foregroundStyle(secondary) }
            if !results.unavailable.isEmpty {
              Text("Search unavailable: \(results.unavailable.joined(separator: ", ")).")
                .font(.footnote).foregroundStyle(secondary)
            }
            if !loading, error == nil, results.unavailable.isEmpty, results.messages.isEmpty,
              results.files.isEmpty, sessions.isEmpty, matchingProjects.isEmpty {
              Text("No results").font(.footnote).foregroundStyle(secondary)
            }
            heading("Commands").padding(.top, results.files.isEmpty ? 0 : 6)
            Button {
              opening = true
              Task { await create(term); opening = false }
            } label: { row("New session “\(term)”", icon: "plus", font: .body, inset: 20).frame(minHeight: 52) }
              .background(raised, in: RoundedRectangle(cornerRadius: 12))
              .disabled(opening)
          }
          if let notice { Text(notice).font(.footnote).foregroundStyle(secondary) }
        }
        .accessibilityElement(children: .contain)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .buttonStyle(.plain)
      .scrollDismissesKeyboard(.interactively)
    }
    .padding(.horizontal, 16)
    .padding(.top, 2)
    .foregroundStyle(colors?[\.text] ?? .primary)
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .defaultFocus($focused, true)
    .task { focused = true }
    .task(id: term) { await update(term) }
    .sheet(item: $selectedFile) { model.fileViewer($0) }
    .onDisappear { Task { await model.cancelSearch() } }
    .modifier(RoamRowPrompts(actions: rowActions, rename: rename, delete: { mutate(.delete, $0) }))
    .overlay(alignment: .bottom) { rowNotice() }
  }

  @ViewBuilder private var messageResults: some View {
    if !messages.isEmpty {
      HStack {
        heading("Messages")
        Spacer()
        if messages.count > 2 {
          Button(allMessages ? "Show less" : "Show all \(messages.count)") { allMessages.toggle() }
            .font(.footnote).foregroundStyle(colors?[\.accent] ?? .accentColor)
            .padding(.trailing, 4)
            .offset(y: 4)
        }
      }
      .padding(.bottom, 6)
      ForEach(messages.prefix(allMessages ? messages.count : 2)) { hit in
        Button {
          opening = true
          Task {
            if !(await openMessage(hit)) { error = model.error ?? "Couldn’t open this message." }
            opening = false
          }
        } label: {
          VStack(alignment: .leading, spacing: 3) {
            HStack {
              Text(rowActions.renamed[hit.session] ?? hit.title).font(.subheadline).foregroundStyle(secondary)
                .lineLimit(1)
              Spacer()
              Text(relativeTime(hit.time)).font(.caption).foregroundStyle(secondary).fixedSize()
            }
            Text(highlighted(excerpt(hit.text))).font(.body).lineLimit(2)
          }
          .padding(.horizontal, 4)
          .frame(minHeight: 50)
          .contentShape(Rectangle())
        }
        .disabled(opening)
        .accessibilityIdentifier("searchMessageResult")
        .modifier(RoamRowInteraction(target: messageTarget(hit), actions: rowActions, web: web, preview: preview, run: mutate, allowsSwipe: false))
      }
    }
  }

  private var secondary: Color { colors?[\.secondary] ?? .secondary }
  private var raised: Color { colors?[\.raised] ?? .secondary.opacity(0.12) }

  private func messageTarget(_ hit: RoamSearchHit) -> RoamRowActions.Target {
    let session = (model.sessions + projects.flatMap(\.sessions)).first { $0.id == hit.session }
    return .init(id: hit.session, name: session?.name ?? hit.title, working: session?.working ?? false,
                 revision: session?.touchedAt ?? 0, attention: session?.attention ?? "", actionVersion: session?.actionVersion)
  }

  private func relativeTime(_ time: Double) -> String {
    let minutes = max(0, Int(Date().timeIntervalSince1970 - time / 1000) / 60)
    if minutes < 1 { return "Now" }
    if minutes < 60 { return "\(minutes)m" }
    if minutes < 1440 { return "\(minutes / 60)h" }
    return "\(minutes / 1440)d"
  }

  private func heading(_ title: String) -> some View {
    Text(title).font(.footnote.weight(.semibold)).foregroundStyle(secondary).accessibilityAddTraits(.isHeader)
      .padding(.leading, 4)
      .offset(y: 4)
  }

  private func sessionRow(_ session: RoamSession) -> some View {
    Button { openSession(session) } label: {
      row(rowActions.renamed[session.id] ?? session.name, detail: session.project, icon: "bubble.left")
    }
    .modifier(RoamRowInteraction(target: .init(id: session.id, name: session.name, working: session.working,
      revision: session.touchedAt, attention: session.attention, actionVersion: session.actionVersion),
      actions: rowActions, web: web, preview: preview, run: mutate))
  }

  private func visible(_ id: String) -> Bool {
    !rowActions.previewRemoved.contains(id) && rowActions.archive?.target.id != id
  }

  private func row(_ title: String, detail: String? = nil, icon: String, font: Font = .subheadline, inset: CGFloat = 12) -> some View {
    HStack(spacing: 12) {
      Image(systemName: icon).foregroundStyle(secondary).frame(width: 20)
      Text(title).font(font).lineLimit(1)
      Spacer()
      if let detail { Text(detail).font(.footnote).foregroundStyle(secondary).lineLimit(1) }
    }
    .padding(.horizontal, inset)
    .frame(minHeight: 44)
    .contentShape(Rectangle())
  }

  private func excerpt(_ snippet: String) -> String {
    let firstMatch = term.split(whereSeparator: \.isWhitespace).compactMap { word in
      snippet.range(of: String(word), options: [.caseInsensitive, .diacriticInsensitive])
    }.min { $0.lowerBound < $1.lowerBound }
    guard let firstMatch else { return snippet }
    let prefix = snippet[..<firstMatch.lowerBound]
    guard prefix.count > 30 else { return snippet }
    return "…" + prefix.suffix(30) + snippet[firstMatch.lowerBound...]
  }

  private func highlighted(_ snippet: String) -> AttributedString {
    var result = AttributedString(snippet)
    for word in term.split(whereSeparator: \.isWhitespace) {
      var start = result.startIndex
      while let range = result[start...].range(of: String(word), options: [.caseInsensitive, .diacriticInsensitive]) {
        result[range].foregroundColor = colors?[\.warning] ?? .orange
        result[range].font = .body.weight(.semibold)
        start = range.upperBound
      }
    }
    return result
  }

  private func update(_ text: String) async {
    results = RoamSearchResults()
    error = nil
    notice = nil
    allMessages = false
    loading = !text.isEmpty
    await model.cancelSearch()
    guard !text.isEmpty else { return }
    do {
      try await Task.sleep(for: .milliseconds(200))
      let found = try await model.search(text, project: project?.id ?? "")
      guard !Task.isCancelled, text == term else { return }
      results = found
      if found.offline == true { error = "Search is offline." }
      loading = false
    } catch {
      guard !Task.isCancelled, text == term else { return }
      self.error = model.hasToken ? "Search failed. Try again when connected." : "Search is offline."
      loading = false
    }
  }
}
