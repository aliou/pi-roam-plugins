import SwiftUI

struct ChangesShelfCount {
  let additions: Int?
  let deletions: Int?
}

struct RoamHelper: Decodable, Identifiable {
  let conversation: String
  let name: String
  var model: String? = nil
  let state: String
  var step: String? = nil
  var rounds: Int? = nil
  var startedAt: Double? = nil
  let lastActivityAt: Double
  var cost: Double? = nil
  var lastMessage: String? = nil
  var unread: Bool? = nil
  var answerID: String? = nil
  var id: String { conversation }
  var busy: Bool { state == "busy" }
  var shortModel: String? { model?.split(separator: "/").last.map(String.init) }

  var status: String {
    switch state {
    case "busy":
      switch step {
      case nil, "working": "Working"
      case "thinking": "Thinking"
      case "compacting": "Compacting"
      default: "Using \(step ?? "")"
      }
    case "failed": "Failed"
    case "stopped": "Stopped"
    default: "Finished"
    }
  }
}

@MainActor @Observable final class SubagentsState {
  var showing = false
  var selected: RoamHelper?
  var rows: [RoamHelper] = []
  var canStop = false
  var canArchive = false
  var isMain = false
  var error: String?
  var detailJSON = ""
  private var request = ""
  private var owner = ""
  private var openedPreview = false
  private var readAnswers: [String: String] = [:]

  struct Detail: Decodable {
    let conversation: String
    let working: Bool
    let canSend: Bool
    let canStop: Bool
  }

  var detail: Detail? {
    try? JSONDecoder().decode(Detail.self, from: Data(detailJSON.utf8))
  }

  var label: String? {
    let working = rows.filter(\.busy)
    if working.count == 1 { return working.first?.name }
    if working.count > 1 { return "\(working.count) helpers" }
    return nil
  }

  func reset() {
    showing = false
    selected = nil
    rows = []
    detailJSON = ""
    canStop = false
    canArchive = false
    isMain = false
    error = nil
    request = ""
    owner = ""
    readAnswers = [:]
  }

  func receive(_ event: RoamEvent) {
    guard event.detail == request else { return }
    if let helpers = event.helpers {
      rows = helpers.map { helper in
        var row = helper
        if let answer = row.answerID {
          if selected?.id == row.id { readAnswers[row.id] = answer }
          row.unread = readAnswers[row.id] != answer
        }
        return row
      }
      error = nil
    }
    if let stop = event.stopHelpers { canStop = stop }
    if let archive = event.archiveHelpers { canArchive = archive }
    if let main = event.mainHelpers { isMain = main }
    if let detail = event.helperDetail { detailJSON = detail }
    if let message = event.message { error = message }
  }

  func observe(_ web: RoamWebController, session: String, mode: String) async {
    guard !Task.isCancelled else { return }
    let ticket = UUID().uuidString
    let key = selected?.id ?? ""
    if owner != session || mode == "off" { rows = []; canStop = false; canArchive = false; isMain = false }
    owner = session
    request = ticket
    error = nil
    if key.isEmpty || detail?.conversation != key { detailJSON = "" }
    if SubagentsPreview.requested && mode != "off" {
      rows = SubagentsPreview.rows
      canStop = true
      isMain = true
      if !key.isEmpty { detailJSON = SubagentsPreview.detail(key) }
      if !openedPreview {
        openedPreview = true
        showing = true
      }
      return
    }
    do { try await web.watchHelpers(session: session, mode: mode, selected: key, request: ticket) }
    catch { if request == ticket && mode == "list" { self.error = "Could not read helpers." } }
  }
}

struct SubagentsSheet<Composer: View, Steps: View>: View {
  @Environment(\.dismiss) private var dismiss
  @Bindable var state: SubagentsState
  let web: RoamWebController
  let session: String
  let theme: ShellTheme?
  @ViewBuilder let composer: () -> Composer
  @ViewBuilder let steps: (RoamRunSteps, @escaping () -> Void) -> Steps
  @State private var transcript = RoamWebController()
  @State private var ready = false
  @State private var run: RoamRunSteps?
  @State private var confirmStop = false
  @State private var draft = ""
  @State private var helperFocus = false
  @State private var busy = false

  private var colors: ShellTheme.Colors? { (theme ?? .bundled)?.dark }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Subagents", handleID: "dismissSubagents", locked: false) {
      VStack(spacing: 0) {
        if let run {
          steps(run) { self.run = nil }
        } else {
          header
          if let row = state.selected {
            helper(row)
          } else {
            list
            if state.isMain { composer() }
          }
          if let error = state.error { Text(error).font(.footnote).foregroundStyle(colors?[\.negative] ?? .red).padding(8) }
        }
      }.foregroundStyle(colors?[\.text] ?? .primary)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .preferredColorScheme(.dark)
    .confirmationDialog("Stop all helpers?", isPresented: $confirmStop, titleVisibility: .visible) {
      Button("Stop all helpers", role: .destructive) { act("stop", key: "") }
      Button("Cancel", role: .cancel) {}
    } message: { Text("This stops the helpers that are working. The main conversation keeps running.") }
    .onDisappear { state.selected = nil }
    .task(id: [String(ready), state.detailJSON]) {
      if ready && !state.detailJSON.isEmpty { try? await transcript.renderHelper(state.detailJSON, theme: theme) }
    }
  }

  private var header: some View {
    HStack(spacing: 12) {
      Button {
        if state.selected != nil { state.selected = nil; draft = "" }
        else { dismiss() }
      } label: {
        Image(systemName: state.selected == nil ? "xmark" : "chevron.left").frame(width: 44, height: 44).shellControl(colors)
      }.buttonStyle(.plain).accessibilityLabel(state.selected == nil ? "Close Subagents" : "Back to Subagents")
      VStack(spacing: 2) {
        Text(state.selected?.name ?? "Subagents").font(.headline).accessibilityAddTraits(.isHeader)
        Text(state.selected == nil ? subtitle : state.selected?.shortModel ?? "").font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
      }.frame(maxWidth: .infinity)
      if state.selected == nil && state.canStop && state.rows.contains(where: \.busy) {
        Menu {
          Button("Stop all helpers", systemImage: "stop.circle", role: .destructive) { confirmStop = true }
        } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44).shellControl(colors) }
          .accessibilityLabel("Subagent actions")
      } else { Color.clear.frame(width: 44, height: 44).accessibilityHidden(true) }
    }.padding(.horizontal, 16).frame(minHeight: 60).offset(y: -6)
  }

  private var subtitle: String {
    let count = state.rows.count
    let label = "\(count) \(count == 1 ? "helper" : "helpers")"
    let costs = state.rows.compactMap(\.cost)
    let total = costs.reduce(0, +)
    guard total.isFinite, total >= 0.005 else { return label }
    return label + " · " + total.formatted(.currency(code: "USD").locale(Locale(identifier: "en_US")))
  }

  private var list: some View {
    let working = state.rows.filter(\.busy)
    let finished = state.rows.filter { !$0.busy }
    return List {
      if state.rows.isEmpty { Text("No subagents in this conversation.").foregroundStyle(.secondary) }
      if !working.isEmpty { section("Working", rows: working) }
      if !finished.isEmpty { section("Finished", rows: finished) }
      if let row = (working + finished).first(where: { $0.lastMessage != nil }), let text = row.lastMessage {
        sectionLabel("\(row.name)’s last message")
        Text(message(text))
          .font(.subheadline).listRowBackground(Color.clear).listRowSeparator(.hidden)
      }
    }.listStyle(.plain).scrollContentBackground(.hidden).environment(\.defaultMinListRowHeight, 0)
  }

  private func message(_ text: String) -> AttributedString {
    var message = (try? AttributedString(markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(text)
    for run in message.runs where run.inlinePresentationIntent?.contains(.code) == true {
      message[run.range].foregroundColor = colors?[\.information] ?? .blue
    }
    return message
  }

  private func sectionLabel(_ title: String) -> some View {
    Text(title).font(.caption.weight(.semibold)).foregroundStyle(colors?[\.secondary] ?? .secondary)
      .accessibilityAddTraits(.isHeader).listRowBackground(Color.clear).listRowSeparator(.hidden)
      .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 4, trailing: 16))
  }

  @ViewBuilder
  private func section(_ title: String, rows: [RoamHelper]) -> some View {
      sectionLabel(title)
      ForEach(rows) { row in
        Button {
          state.detailJSON = ""
          state.selected = row
        } label: {
          let time = row.startedAt ?? row.lastActivityAt
          let item = RoamSession(id: row.id, name: row.name, touchedAt: time, working: row.busy,
            attention: row.busy ? "working" : row.unread == true ? "unread" : "none", shortTime: time > 0 ? nil : " ")
          SessionRow(session: item, selected: false, colors: colors,
            detailOverride: row.status + (row.rounds.map { " · \($0) \($0 == 1 ? "round" : "rounds")" } ?? ""))
        }.buttonStyle(.plain).accessibilityIdentifier("helper-\(row.name)")
          .listRowBackground(Color.clear).listRowSeparator(.hidden)
          .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
          .swipeActions(allowsFullSwipe: false) {
            if row.busy && state.canStop { Button("Stop", role: .destructive) { act("stop", key: row.id) } }
            if !row.busy && state.canArchive { Button("Archive") { act("archive", key: row.id) } }
          }
      }
  }

  private func helper(_ row: RoamHelper) -> some View {
    VStack(spacing: 0) {
      RoamWebView(controller: transcript)
        .onAppear {
          if ready { return }
          transcript.onReady = { ready = true }
          transcript.onMessage = { event in
            if event.type == "steps", let entries = event.entries {
              run = RoamRunSteps(title: event.message ?? "Run steps", detail: event.detail ?? "", entries: entries)
            }
          }
          transcript.loadHelper()
        }
      if state.detail?.conversation == row.id, let detail = state.detail {
        if detail.canSend || (detail.working && detail.canStop) {
          let hasText = detail.canSend && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
          ComposerMentions(text: detail.canSend ? $draft : .constant(""), mentions: .constant([]), focus: $helperFocus,
            fieldID: "helperDraft", colors: colors, boundsID: "helperComposer", keyboardTop: nil, sessions: [], usage: nil,
            files: { _ in [] }, supportsMentions: false, modelControl: { EmptyView() }) {
              ConversationSendButton(working: detail.working, hasText: hasText,
                disabled: busy || (!hasText && !(detail.working && detail.canStop)), ink: colors?[\.canvas] ?? .black,
                fill: colors?[\.text] ?? .white,
                tap: { act(hasText ? "send" : "stop", key: row.id, text: draft) },
                queue: { act("queue", key: row.id, text: draft) })
            }
            .padding(.horizontal, 16).padding(.vertical, 4)
        } else { Text("Read only").font(.footnote).foregroundStyle(.secondary).padding(12) }
      }
    }
  }

  private func act(_ command: String, key: String, text: String = "") {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        if SubagentsPreview.requested {
          if command == "stop" { state.rows.removeAll { $0.busy && (key.isEmpty || $0.id == key) } }
        } else {
          try await web.helperAction(session: session, key: key, command: command, text: text)
        }
        if (command == "send" || command == "queue"), draft == text, state.selected?.id == key { draft = "" }
      } catch { state.error = "Could not update helpers." }
    }
  }
}

enum SubagentsPreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--subagents-preview")
    #else
      false
    #endif
  }

  private static let message = "Both edits look right. One thing left: `tokens.ts` still calls `Date.now` when it signs."

  static var rows: [RoamHelper] {
    let now = Date().timeIntervalSince1970 * 1000
    return [
      RoamHelper(conversation: "reviewer", name: "reviewer", state: "busy", step: "read", rounds: 4, startedAt: now - 60_000, lastActivityAt: now, cost: 0.12, lastMessage: message),
      RoamHelper(conversation: "docs", name: "docs", state: "idle", lastActivityAt: now - 360_000, cost: 0.04, unread: true),
      RoamHelper(conversation: "searcher", name: "searcher", state: "idle", lastActivityAt: now - 540_000, cost: 0.02)
    ]
  }

  static func detail(_ key: String) -> String {
    let entries: [[String: String]] = key == "reviewer" ? [
      ["id": "task", "role": "user", "text": "Check the import order."],
      ["id": "recent", "role": "assistant", "text": message],
      ["id": "read", "role": "tool", "text": "Read tokens.ts", "title": "Read tokens.ts", "tool": "read", "status": "Running"]
    ] : []
    let value: [String: Any] = ["conversation": key, "entries": entries, "working": key == "reviewer", "canSend": false, "canStop": key == "reviewer"]
    return (try? JSONSerialization.data(withJSONObject: value)).map { String(decoding: $0, as: UTF8.self) } ?? ""
  }
}

struct ConversationShelf: View {
  let changes: ChangesShelfCount?
  let colors: ShellTheme.Colors?
  let openChanges: () -> Void
  var helpers: String? = nil
  var openHelpers: () -> Void = {}
  var portsModel: AppModel? = nil

  var body: some View {
    if changes != nil || helpers != nil || portsModel != nil {
      HStack(spacing: 8) {
        if let changes {
        Button(action: openChanges) {
          HStack(spacing: 8) {
            Image(systemName: "plus.forwardslash.minus").foregroundStyle(colors?[\.secondary] ?? .secondary)
            Text("Changes").font(.footnote.weight(.semibold))
            if let additions = changes.additions, let deletions = changes.deletions {
              Text("+\(additions)").foregroundStyle(colors?[\.positive] ?? .green)
              Text("−\(deletions)").foregroundStyle(colors?[\.negative] ?? .red)
            }
          }
          .font(.caption.monospaced())
          .padding(.horizontal, 12)
          .frame(minHeight: 44)
          .shellControl(colors)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("shelfChanges")
        }
        if let helpers {
          Button(action: openHelpers) {
            Label(helpers, systemImage: "point.3.connected.trianglepath.dotted")
              .font(.footnote.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 44).shellControl(colors)
          }.buttonStyle(.plain).accessibilityIdentifier("shelfSubagents")
        }
        portsChip
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 16)
      .padding(.bottom, 6)
    }
  }
}
