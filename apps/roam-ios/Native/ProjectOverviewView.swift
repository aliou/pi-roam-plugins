import SwiftUI

struct RoamProjectOverview: Decodable {
  enum State: String, Decodable {
    case ready, archived, forbidden, unavailable, offline

    var title: String {
      switch self {
      case .ready: "Project"
      case .archived: "Project archived"
      case .forbidden: "You don’t have access to this project"
      case .unavailable: "Project not available"
      case .offline: "Roam is offline"
      }
    }
  }

  struct Row: Decodable, Identifiable {
    let id: String
    let name: String
    let icon: String
    var detail: String? = nil
    var caption: String? = nil
    var path: String? = nil
    var kind: String? = nil
    var localKind: String? { kind ?? (caption == "Board" ? "board" : caption == "Document" ? "document" : nil) }
  }

  let state: State
  var canStart: Bool? = nil
  var name: String? = nil
  var location: String? = nil
  var machine: String? = nil
  var path: String? = nil
  var documents: [Row]? = nil
  var settings: [Row]? = nil
  var archived: [Row]? = nil
  var incomplete: Bool? = nil
}

struct ProjectOverviewView<Rows: View, Composer: View>: View {
  let project: RoamProject
  let current: RoamProject?
  let colors: ShellTheme.Colors?
  let origin: String
  let preview: Bool
  let connection: String
  let read: () async throws -> RoamProjectOverview
  let back: () -> Void
  var openThing: (RoamProjectOverview.Row) -> Void = { _ in }
  @ViewBuilder let rows: () -> Rows
  @ViewBuilder let composer: () -> Composer
  @State private var overview: RoamProjectOverview?
  @State private var showArchive = false

  private var secondary: Color { colors?[\.secondary] ?? .secondary }
  private var raised: Color { colors?[\.raised] ?? .secondary.opacity(0.12) }
  private var state: RoamProjectOverview.State? {
    if connection == "Reconnecting…" { return .offline }
    return overview?.state
  }

  var body: some View {
    VStack(spacing: 0) {
      header
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          if state == .ready {
            section("Sessions") {
              if overview?.archived != nil {
                Button("Archived") { showArchive = true }
                  .foregroundStyle(colors?[\.accent] ?? .accentColor)
              }
            }
            if let current, current.count != nil {
              if current.sessions.isEmpty { note("No sessions in this project.") }
              else { rows().padding(.horizontal, 4) }
            } else {
              note("Sessions are unavailable.")
            }
            if let documents = overview?.documents {
              section("Documents and boards") { EmptyView() }
              if documents.isEmpty { note("No documents or boards to show.") }
              else { group(documents) }
            }
            if let settings = overview?.settings, !settings.isEmpty {
              section("Project settings") { EmptyView() }.padding(.top, 14)
              group(settings)
            }
            if overview?.incomplete == true { note("Some project details are unavailable.") }
            if overview?.canStart == false { note("You can’t start sessions in this project.") }
          } else if let state {
            ContentUnavailableView {
              Label(state.title, systemImage: state == .offline ? "wifi.slash" : "folder")
            } description: {
              if state == .unavailable { Text("It may have been removed or you may no longer have access.") }
            }
          } else {
            ProgressView("Loading project…").frame(maxWidth: .infinity).padding()
          }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
      }
      .scrollDismissesKeyboard(.interactively)
      if state == .ready, overview?.canStart == true, current != nil {
        composer()
      }
    }
    .padding(.top, -3)
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .task(id: "\(connection)/\(current?.id ?? "")") {
      guard connection != "Reconnecting…" else { overview = nil; return }
      overview = nil
      do {
        let value = try await read()
        if !Task.isCancelled { overview = value }
      } catch {
        if !Task.isCancelled { overview = .init(state: .unavailable) }
      }
    }
    .sheet(isPresented: $showArchive) {
      NavigationStack {
        if let archived = overview?.archived, !archived.isEmpty {
          List(archived) { row in Label(row.name, systemImage: row.icon) }
            .navigationTitle("Archived sessions")
        } else {
          ContentUnavailableView("No archived sessions to show", systemImage: "archivebox")
            .navigationTitle("Archived sessions")
        }
      }
    }
  }

  private var header: some View {
    let title = current?.name ?? overview?.name ?? project.name
    let location = state == .ready ? overview?.location : nil
    let machine = overview?.machine
    return HStack(spacing: 8) {
      Button(action: back) { glyph("chevron.left") }
        .accessibilityLabel("Back to Sessions")
        .accessibilityIdentifier("projectBack")
      VStack(spacing: 2) {
        Text(title)
          .font(.subheadline.weight(.semibold)).lineLimit(1)
          .accessibilityIdentifier("projectTitle")
        if let location { ProjectFolderLabel(folder: location, machine: machine).foregroundStyle(secondary) }
      }
      .padding(.horizontal, 12)
      .frame(maxWidth: 202, minHeight: 44)
      .shellControl(colors)
      .frame(maxWidth: .infinity)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel([title, machine, location].compactMap { $0 }.joined(separator: ", "))
      .accessibilityAddTraits(.isHeader)
      Menu {
        if let url = url(for: overview?.path) { Link("Open on the web", destination: url) }
        Button("Archived sessions", systemImage: "archivebox") { showArchive = true }
          .disabled(overview?.archived == nil)
      } label: { glyph("ellipsis") }
      .accessibilityLabel("Project options")
      .disabled(state != .ready)
    }
    .buttonStyle(.plain)
    .padding(.horizontal, 16)
    .frame(minHeight: 54)
  }

  private func glyph(_ icon: String) -> some View {
    (icon == "ellipsis" ? Image(uiImage: shellMoreSymbol) : Image(systemName: icon))
      .font(.system(size: 17, weight: .semibold))
      .frame(width: 44, height: 44)
      .shellControl(colors)
  }

  private func section<Action: View>(_ name: String, @ViewBuilder action: () -> Action) -> some View {
    HStack {
      Text(name).accessibilityAddTraits(.isHeader)
      Spacer()
      action()
    }
    .font(.footnote.weight(.semibold)).foregroundStyle(secondary)
    .padding(.horizontal, 4).frame(minHeight: 34)
  }

  private func note(_ text: String) -> some View {
    Text(text).font(.footnote).foregroundStyle(secondary).padding(.horizontal, 4).padding(.vertical, 8)
  }

  private func group(_ rows: [RoamProjectOverview.Row]) -> some View {
    VStack(spacing: 0) {
      ForEach(rows) { row in
        if row.id != rows.first?.id { Divider().padding(.leading, 54) }
        if row.localKind == "board" || row.localKind == "document" {
          Button { openThing(row) } label: { rowLabel(row, chevron: true) }
            .buttonStyle(.plain).accessibilityIdentifier("projectThing-\(row.name)")
        } else if let url = url(for: row.path) {
          Link(destination: url) { rowLabel(row, chevron: true) }.buttonStyle(.plain)
        } else {
          rowLabel(row, chevron: preview)
        }
      }
    }
    .background(raised, in: RoundedRectangle(cornerRadius: 14))
  }

  private func rowLabel(_ row: RoamProjectOverview.Row, chevron: Bool) -> some View {
    HStack(spacing: 12) {
      Group {
        switch row.icon {
        case "square.grid.2x2": Image(uiImage: .projectBoard)
        case "book": Image(uiImage: .projectInstructions)
        default: Image(systemName: row.icon)
        }
      }.foregroundStyle(secondary).frame(width: 26).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(row.name).font(.body)
        if let caption = row.caption { Text(caption).font(.footnote).foregroundStyle(secondary) }
      }
      Spacer()
      if let detail = row.detail { Text(detail).font(.subheadline).foregroundStyle(secondary).lineLimit(1) }
      if chevron { Image(systemName: "chevron.right").font(.footnote).foregroundStyle(secondary).accessibilityHidden(true) }
    }
    .padding(.horizontal, 16).frame(minHeight: row.caption == nil ? 52 : 58)
    .contentShape(Rectangle())
  }

  private func url(for path: String?) -> URL? {
    guard let path, let base = URL(string: origin) else { return nil }
    return URL(string: path, relativeTo: base)?.absoluteURL
  }
}

#if DEBUG
extension RoamProjectOverview {
  static func preview(_ project: String) -> Self {
    guard project == "webshop" else {
      return .init(state: .ready, canStart: true, documents: [], archived: [])
    }
    return .init(
      state: .ready, canStart: true, location: "~/code/webshop", machine: "This device",
      documents: [
        .init(id: "checklist", name: "Launch checklist", icon: "doc.text", caption: "Document"),
        .init(id: "flow", name: "Checkout flow", icon: "square.grid.2x2", caption: "Board")
      ],
      settings: [
        .init(id: "defaults", name: "Session defaults", icon: "slider.horizontal.3", detail: "Opus 5.5"),
        .init(id: "instructions", name: "Instructions", icon: "book", detail: "2")
      ], archived: []
    )
  }
}
#endif

private struct ProjectFolderLabel: View {
  let folder: String
  let machine: String?

  var body: some View {
    let separator = folder.contains("\\") ? "\\" : "/"
    let parts = folder.split(separator: Character(separator))
    let prefix = machine.map { "\($0) · " } ?? ""
    ViewThatFits(in: .horizontal) {
      Text(prefix + folder).fixedSize()
      if machine != nil { Text(folder).fixedSize() }
      ForEach(Array((2..<max(2, parts.count)).reversed().prefix(4)), id: \.self) { count in
        Text("…" + separator + parts.suffix(count).joined(separator: separator)).fixedSize()
      }
      Text(parts.last.map(String.init) ?? folder).lineLimit(1).truncationMode(.head)
    }
    .font(.caption).lineLimit(1)
  }
}

struct RoamThingTarget: Identifiable {
  let workspace: String
  let row: RoamProjectOverview.Row
  var id: String { workspace + "/" + row.id }
}

struct RoamThingsSheet: View {
  @Environment(\.dismiss) private var dismiss
  let workspace: String
  let origin: String
  let theme: ShellTheme?
  let web: RoamWebController
  @State private var rows: [RoamProjectOverview.Row]?
  @State private var selected: RoamThingTarget?
  @State private var failed = false
  private var colors: ShellTheme.Colors? { (theme ?? .bundled)?.dark }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Things in here", handleID: "dismissThings", locked: false) {
      VStack(spacing: 0) {
        HStack {
          Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).shellControl(colors) }
            .accessibilityLabel("Close Things in here")
          Text("Things in here").font(.headline).frame(maxWidth: .infinity)
          Color.clear.frame(width: 44, height: 44)
        }.buttonStyle(.plain).padding(.horizontal, 16).frame(minHeight: 60)
        ScrollView {
          if failed { Text("Could not read things in here.") }
          else if let rows {
            if rows.isEmpty { Text("Nothing in here yet.").foregroundStyle(.secondary) }
            ForEach(rows) { row in
              if row.localKind == "board" || row.localKind == "document" {
                Button { selected = .init(workspace: workspace, row: row) } label: { thingLabel(row) }
              } else if let path = row.path, let base = URL(string: origin),
                let url = URL(string: path, relativeTo: base)?.absoluteURL {
                Link(destination: url) { thingLabel(row) }
              }
            }
          } else { ProgressView() }
        }.padding(.horizontal, 16).buttonStyle(.plain)
      }.foregroundStyle(colors?[\.text] ?? .primary).frame(maxWidth: .infinity, maxHeight: .infinity)
    }.preferredColorScheme(.dark)
      .sheet(item: $selected) { ThingViewer(target: $0, origin: origin, theme: theme, web: web) }
      .task {
        do { rows = try await web.thingsHere(workspace) }
        catch { failed = !Task.isCancelled }
      }
  }

  private func thingLabel(_ row: RoamProjectOverview.Row) -> some View {
    HStack(spacing: 12) {
      Image(systemName: row.icon).frame(width: 22).foregroundStyle(.secondary)
      Text(row.name)
      Spacer()
      Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
    }.padding(.horizontal, 12).frame(minHeight: 52).contentShape(Rectangle())
  }
}

struct ThingViewer: View {
  let target: RoamThingTarget
  let origin: String
  let theme: ShellTheme?
  let web: RoamWebController

  var body: some View {
    if target.row.localKind == "board" {
      BoardSheet(target: target, origin: origin, theme: theme, web: web)
    } else {
      let file = RoamFile(path: target.row.name + ".md", name: target.row.name, kind: "file", machine: "", workspace: target.workspace)
      FileViewer(file: file, colors: (theme ?? .bundled)?.dark, read: { _ in
        let text = if BoardPreview.requested { "# Launch checklist\n\n- Review checkout\n- Test the error state" }
          else { try await web.documentText(target.workspace, target.row.id) }
        return .init(kind: "text", text: text, name: target.row.name)
      }, markdown: web.fileMarkdown, quote: nil)
    }
  }
}

struct BoardSheet: View {
  @Environment(\.dismiss) private var dismiss
  let target: RoamThingTarget
  let origin: String
  let theme: ShellTheme?
  let web: RoamWebController
  @State private var renderer = RoamWebController()
  @State private var ready = false
  @State private var ticket = UUID().uuidString
  @State private var items: String?
  @State private var canDraw = false
  @State private var canSend = false
  @State private var mode = "hand"
  @State private var text = ""
  @State private var location: [String: Double]?
  @State private var showingText = false
  @State private var busy = false
  @State private var undo: [String] = []
  @State private var notice: String?
  @State private var sendID = UUID().uuidString
  private var colors: ShellTheme.Colors? { (theme ?? .bundled)?.dark }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Board", handleID: "dismissBoard", locked: false) {
      VStack(spacing: 0) {
        header
        ZStack {
          (colors?[\.canvas] ?? Color(uiColor: .systemBackground))
          RoamWebView(controller: renderer).accessibilityIdentifier("boardCanvas")
          if items == nil && notice == nil { ProgressView() }
        }
        if let notice { Text(notice).font(.footnote).padding(6).accessibilityAddTraits(.updatesFrequently) }
        toolbar
      }.foregroundStyle(colors?[\.text] ?? .primary).frame(maxWidth: .infinity, maxHeight: .infinity)
    }.preferredColorScheme(.dark)
      .task { await open() }
      .task(id: [String(ready), items ?? ""]) {
        guard ready, let items else { return }
        _ = try? await renderer.boardCanvas("show", value: items, theme: theme)
      }
      .task(id: [String(ready), mode]) {
        if ready { _ = try? await renderer.boardCanvas("mode", value: mode) }
      }
      .onDisappear {
        let id = ticket
        renderer.onReady = nil
        renderer.onMessage = nil
        web.onBoardState = nil
        Task { _ = try? await web.board("close", id) }
      }
      .alert("Add text", isPresented: $showingText) {
        TextField("Text", text: $text)
        Button("Add") { addText() }.disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        Button("Cancel", role: .cancel) {}
      }
  }

  private var header: some View {
    HStack {
      Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).shellControl(colors) }
        .accessibilityLabel("Close Board")
      VStack(spacing: 2) {
        Text(target.row.name).font(.headline).accessibilityAddTraits(.isHeader)
        Text("Board").font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
      }.frame(maxWidth: .infinity)
      if let base = URL(string: origin), let path = target.row.path, let url = URL(string: path, relativeTo: base)?.absoluteURL {
        ShareLink(item: url) {
          Image(systemName: "square.and.arrow.up").frame(width: 44, height: 44).shellControl(colors)
        }.accessibilityLabel("Share board link")
      } else { Color.clear.frame(width: 44, height: 44) }
    }.buttonStyle(.plain).padding(.horizontal, 16).frame(minHeight: 60)
  }

  private var toolbar: some View {
    HStack {
      HStack(spacing: 0) {
        toolGlyph("hand.raised", selected: mode == "hand")
        if canDraw {
          toolGlyph("pencil", selected: mode == "pen")
          toolGlyph("textformat", selected: mode == "text")
          toolGlyph("arrow.uturn.backward", selected: false).opacity(undo.isEmpty || busy ? 0.4 : 1)
        }
      }.padding(.horizontal, 4).shellControl(colors).accessibilityHidden(true)
        .overlay {
          HStack(spacing: 0) {
            tool("Hand", key: "hand")
            if canDraw {
              tool("Pen", key: "pen")
              tool("Text", key: "text")
              Button { undoLast() } label: { toolTarget }
                .accessibilityLabel("Undo").disabled(undo.isEmpty || busy)
            }
          }.fixedSize()
        }
      Spacer()
      if canSend {
        ConversationSendButton(working: false, hasText: true, disabled: busy, ink: colors?[\.canvas] ?? .black,
          fill: colors?[\.accent] ?? .accentColor, tap: sendBoard, queue: {})
          .accessibilityHint("Send the visible board to Pi")
      }
    }.buttonStyle(.plain).padding(.horizontal, 16).padding(.vertical, 8)
  }

  private func tool(_ label: String, key: String) -> some View {
    Button { mode = key } label: { toolTarget }
      .accessibilityLabel(label).accessibilityAddTraits(mode == key ? .isSelected : [])
  }

  private var toolTarget: some View {
    Color.clear.frame(width: 44, height: 44).contentShape(Rectangle())
  }

  private func toolGlyph(_ icon: String, selected: Bool) -> some View {
    Image(systemName: icon).frame(width: 36, height: 44)
      .foregroundStyle(selected ? colors?[\.accent] ?? .accentColor : colors?[\.text] ?? .primary)
  }

  private func open() async {
    renderer.onReady = { ready = true }
    renderer.onMessage = { event in
      guard canDraw, let message = event.message, let object = decode(message) else { return }
      if event.type == "board-ink" { add(object) }
      if event.type == "board-text", let x = object["x"] as? Double, let y = object["y"] as? Double {
        location = ["x": x, "y": y]
        text = ""
        showingText = true
      }
    }
    renderer.loadHelper()
    if BoardPreview.requested {
      items = encode(BoardPreview.items)
      canDraw = true
      return
    }
    web.onBoardState = { event in
      guard event.detail == ticket, event.origin == origin, let data = event.message,
        let object = decode(data), let list = object["items"] else { return }
      items = encode(list)
      canDraw = object["canDraw"] as? Bool ?? false
      canSend = object["canSend"] as? Bool ?? false
      if !canDraw { mode = "hand" }
    }
    do { try await web.board("open", target.workspace, target.row.id, ticket) }
    catch { if !Task.isCancelled { notice = "Could not open this board." } }
  }

  private func addText() {
    guard let location, !text.isEmpty else { return }
    add(["x": location["x"] ?? 0, "y": location["y"] ?? 0, "w": 180, "h": 90,
      "body": ["kind": "text", "text": String(text.prefix(2000)), "size": 16]])
  }

  private func add(_ input: [String: Any]) {
    guard canDraw, !busy else { return }
    let id = UUID().uuidString
    var item = input
    item["id"] = id
    item["rotation"] = 0
    item["style"] = ["color": "ink", "stroke": "thin", "fill": "none"]
    guard let json = encode(item) else { return }
    act {
      if BoardPreview.requested {
        if let items, let rows = try JSONSerialization.jsonObject(with: Data(items.utf8)) as? [[String: Any]] {
          self.items = encode(rows + [item])
        }
      } else {
        let result = try await web.board("add", ticket, json) as? [String]
        guard result?.contains(id) == true else { throw CocoaError(.coderInvalidValue) }
      }
      undo.append(id)
    }
  }

  private func undoLast() {
    guard canDraw, let id = undo.last, let json = encode(id, fragments: true) else { return }
    act {
      if BoardPreview.requested {
        if let items, let rows = try JSONSerialization.jsonObject(with: Data(items.utf8)) as? [[String: Any]] {
          self.items = encode(rows.filter { $0["id"] as? String != id })
        }
      } else { try await web.board("undo", ticket, json) }
      undo.removeLast()
    }
  }

  private func sendBoard() {
    guard canSend else { return }
    act {
      guard let result = try await renderer.boardCanvas("region"), let region = decode(result),
        let json = encode(["region": region, "requestId": sendID]) else { throw CocoaError(.coderInvalidValue) }
      try await web.board("send", ticket, json)
      sendID = UUID().uuidString
      notice = "Sent to Pi."
    }
  }

  private func act(_ perform: @escaping () async throws -> Void) {
    guard !busy else { return }
    busy = true
    notice = nil
    Task {
      defer { busy = false }
      do { try await perform() }
      catch { notice = "Could not update this board." }
    }
  }

  private func encode(_ value: Any, fragments: Bool = false) -> String? {
    (try? JSONSerialization.data(withJSONObject: value, options: fragments ? .fragmentsAllowed : [])).map { String(decoding: $0, as: UTF8.self) }
  }

  private func decode(_ value: String) -> [String: Any]? {
    (try? JSONSerialization.jsonObject(with: Data(value.utf8))) as? [String: Any]
  }
}

enum BoardPreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--board-preview")
    #else
      false
    #endif
  }

  static var items: [[String: Any]] {
    func item(_ x: Int, _ y: Int, _ w: Int, _ h: Int, _ color: String, _ body: [String: Any]) -> [String: Any] {
      ["x": x, "y": y, "w": w, "h": h, "rotation": 0, "style": ["color": color, "stroke": "medium", "fill": "none"], "body": body]
    }
    let boxes = [(40, 90, "Cart"), (230, 90, "Address"), (40, 260, "Done"), (230, 260, "Pay")]
    return boxes.flatMap { x, y, label in
      [item(x, y, 130, 70, "blue", ["kind": "rect"]), item(x + (130 - label.count * 8) / 2, y + 26, 116, 22, "ink", ["kind": "text", "text": label, "size": 16])]
    } + [
      item(170, 125, 60, 1, "gray", ["kind": "line", "x1": 0, "y1": 0, "x2": 1, "y2": 0, "arrow": "end"]),
      item(295, 160, 1, 100, "gray", ["kind": "line", "x1": 0, "y1": 0, "x2": 0, "y2": 1, "arrow": "end"]),
      item(170, 295, 60, 1, "gray", ["kind": "line", "x1": 1, "y1": 0, "x2": 0, "y2": 0, "arrow": "end"]),
      item(187, 225, 196, 132, "red", ["kind": "ellipse"]),
      item(191, 373, 195, 22, "red", ["kind": "text", "text": "needs an error state", "size": 16])
    ]
  }
}
