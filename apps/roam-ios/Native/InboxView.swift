import SwiftUI

struct InboxState: Decodable {
  enum Status: String, Decodable { case loading, ready, failed, offline }
  var status: Status
  var waiting: [InboxRow] = []
  var history: [InboxRow] = []
  var moreHistory: Bool? = nil

  #if DEBUG
    static var previewRequested: Bool {
      ProcessInfo.processInfo.arguments.contains("--inbox-preview") || previewSheet != nil
    }

    static var previewSheet: String? {
      let args = ProcessInfo.processInfo.arguments
      if args.contains("--inbox-choices-preview") { return "choices" }
      if args.contains("--inbox-question-preview") { return "written" }
      return nil
    }

    static var preview: Self {
      let now = Date.now.timeIntervalSince1970 * 1000
      return Self(status: .ready, waiting: [
        InboxRow(id: "choices", kind: "pi.things.question", text: "Should the button say “Pay now” or “Place order”?",
          source: "Checkout copy pass · webshop", raisedAt: now - 3_600_000, canAnswer: true,
          session: "conversation", choices: ["Pay now", "Place order"],
          why: "Both fit the layout. German law expects the button to say that ordering costs money.", canDecline: true, previewTime: "1h"),
        InboxRow(id: "written", kind: "pi.things.question", text: "What should the new TTL be, and why?",
          source: "Move DNS to atlas · homelab", raisedAt: now - 3_600_000, canAnswer: true,
          session: "conversation", written: true, why: "I need a value before I write the zone file.",
          answerLimit: 4000, canDecline: true, previewTime: "1h", previewAskedTime: "20m"),
        InboxRow(id: "sign-in", kind: "pi.mcp.sign-in", text: "Sign in to the Cloudflare MCP server",
          source: "Move DNS to atlas · homelab", raisedAt: now - 7_200_000, canAnswer: false,
          session: "conversation", canDecline: true, previewTime: "2h"),
        InboxRow(id: "make", kind: "pi.things.thing", text: "Make a project for the new storefront?",
          source: "Upgrade to Vite 9 · webshop", raisedAt: now, canAnswer: false,
          session: "conversation", canDecline: true, previewTime: "Tue"),
      ], history: [
        InboxRow(id: "answered", kind: "pi.things.question", text: "Use the staging database", source: "",
          raisedAt: now, canAnswer: false, session: "conversation", outcome: "resolved", youAnswered: true,
          previewTime: "yesterday"),
        InboxRow(id: "declined", kind: "pi.things.question", text: "Install Playwright", source: "",
          raisedAt: now, canAnswer: false, session: "conversation", outcome: "declined", youDeclined: true,
          previewTime: "Monday"),
      ])
    }
  #endif
}

struct InboxRow: Decodable, Identifiable {
  let id: String
  let kind: String
  let text: String
  let source: String
  let raisedAt: Double
  let canAnswer: Bool
  var session: String?
  var conversation: String?
  var choices: [String]?
  var written: Bool?
  var why: String?
  var answerLimit: Int?
  var canDecline: Bool?
  var webPath: String?
  var outcome: String?
  var closedAt: Double?
  var declineReason: String?
  var youAnswered: Bool?
  var youDeclined: Bool?
  var answerText: String?
  var previewTime: String?
  var previewAskedTime: String?

  func source(in sessions: [RoamSession]) -> String {
    if previewTime != nil { return source }
    guard let session, let row = sessions.first(where: { $0.id == session }) else { return source }
    return [row.name, row.project].compactMap { $0 }.joined(separator: " · ")
  }

  var icon: String {
    switch kind {
    case "pi.things.question": "questionmark.bubble.fill"
    case "pi.mcp.sign-in": "key"
    case "pi.things.role", "pi.things.elevation": "lock"
    case "pi.things.thing": "folder"
    default: "tray"
    }
  }

  var decision: String {
    if youDeclined == true { return "You declined" }
    if youAnswered == true { return "You answered" }
    switch outcome {
    case "resolved": return "Answered"
    case "declined": return "Declined"
    case "expired": return "Expired"
    default: return "Closed"
    }
  }
}

struct InboxView: View {
  let state: InboxState
  let colors: ShellTheme.Colors?
  let refresh: () async -> Void
  let moreHistory: () async -> Void
  let sessions: [RoamSession]
  let open: (InboxRow) -> Void
  let decline: (InboxRow) -> Void
  let pending: InboxInteraction.Decline?
  @State private var showAll = false
  @State private var loadingHistory = false
  @ScaledMetric(relativeTo: .body) private var titleSize = 17.0
  @ScaledMetric(relativeTo: .subheadline) private var sourceSize = 14.0
  @ScaledMetric(relativeTo: .footnote) private var timeSize = 13.0

  private var muted: Color { colors?[\.secondary] ?? .secondary }
  private var warning: Color { colors?[\.warning] ?? .orange }

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 0) {
        sectionLabel("Waiting for you")
        switch state.status {
        case .loading: ProgressView("Loading requests…").padding(16)
        case .failed: status("Couldn’t load requests. Pull down to retry.")
        case .offline: status("Inbox is offline")
        case .ready:
          if state.waiting.isEmpty { status("Nothing waiting for you") }
        }
        ForEach(state.waiting) { row in
          if pending?.row.id != row.id || pending?.phase == .retry { waitingRow(row) }
        }
        if !state.history.isEmpty {
          HStack {
            sectionLabel("History")
            Spacer()
            if state.history.count > 2 || state.moreHistory == true || state.history.contains(where: { $0.previewTime != nil }) {
              Button(showAll && state.moreHistory != true ? "Show less" : "Show all", action: toggleHistory)
                .disabled(loadingHistory)
                .foregroundStyle(colors?[\.accent] ?? .accentColor)
                .font(.footnote.weight(.medium))
                .frame(minHeight: 44)
                .padding(.trailing, 20)
            }
          }
          .frame(height: 34)
          .padding(.top, 14)
          LazyVStack(spacing: 0) {
            let rows = showAll ? state.history : Array(state.history.prefix(2))
            ForEach(rows) { row in
              historyRow(row)
              if row.id != rows.last?.id { Divider().padding(.leading, 54) }
            }
          }
          .shellControl(colors, radius: 14)
          .padding(.horizontal, 16)
        }
      }
      .padding(.bottom, 20)
    }
    .refreshable { await refresh() }
    .accessibilityIdentifier("inboxList")
  }

  private func toggleHistory() {
    if showAll && state.moreHistory != true { showAll = false; return }
    showAll = true
    guard state.moreHistory == true else { return }
    loadingHistory = true
    Task {
      await moreHistory()
      loadingHistory = false
    }
  }

  private func sectionLabel(_ label: String) -> some View {
    Text(label).font(.footnote.weight(.semibold))
      .foregroundStyle(muted)
      .frame(minHeight: 34)
      .padding(.horizontal, 20)
      .accessibilityAddTraits(.isHeader)
  }

  private func status(_ text: String) -> some View {
    Text(text).font(.subheadline).foregroundStyle(muted).padding(16)
  }

  @ViewBuilder private func waitingRow(_ row: InboxRow) -> some View {
    let content = HStack(alignment: .top, spacing: 12) {
      Image(systemName: row.icon)
        .font(.system(size: 16, weight: .medium))
        .foregroundStyle(warning)
        .frame(width: 36, height: 36)
        .background(warning.opacity(0.13), in: RoundedRectangle(cornerRadius: 9))
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 6) {
          let source = row.source(in: sessions)
          if !source.isEmpty {
            Text(source).font(.system(size: sourceSize, weight: .medium))
              .tracking(-0.015 * sourceSize)
              .lineLimit(1)
              .truncationMode(.tail)
          }
          Spacer(minLength: 0)
          Text(row.previewTime ?? RoamRowTime.short(row.raisedAt))
            .font(.system(size: timeSize))
            .tracking(-0.015 * timeSize)
            .fixedSize()
        }
        .frame(minHeight: 19)
        .foregroundStyle(muted)
        Text(row.text)
          .font(.system(size: titleSize, weight: .medium))
          .tracking(-0.015 * titleSize)
          .lineSpacing(2)
          .frame(minHeight: 23, alignment: .leading)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .padding(.vertical, 13)
    .padding(.horizontal, 16)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
    .accessibilityIdentifier("inbox-request-\(row.id)")
    Button { open(row) } label: { content }.buttonStyle(.plain)
      .modifier(InboxSwipe(enabled: row.canDecline == true && pending == nil && state.status == .ready,
        colors: colors, decline: { decline(row) }))
  }

  @ViewBuilder private func historyRow(_ row: InboxRow) -> some View {
    let content = HStack(spacing: 12) {
      Image(systemName: row.outcome == "resolved" ? "checkmark" : row.outcome == "declined" ? "xmark" : "clock")
        .font(.system(size: 18, weight: .medium))
        .foregroundStyle(muted)
        .frame(width: 26)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(row.text).font(.system(size: titleSize)).tracking(-0.02 * titleSize)
        let time = row.previewTime ?? row.closedAt.map { RoamRowTime.history($0) }
        Text([row.decision, time].compactMap { $0 }.joined(separator: ", "))
          .font(.system(size: sourceSize)).foregroundStyle(muted)
        if let answer = row.answerText { Text(answer).font(.footnote).foregroundStyle(muted) }
      }
      Spacer(minLength: 0)
      Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(muted)
        .accessibilityHidden(true)
    }
    .padding(.vertical, 11)
    .frame(maxWidth: .infinity, minHeight: 54, alignment: .leading)
    .padding(.horizontal, 16)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
    Button { open(row) } label: { content }.buttonStyle(.plain)
      .accessibilityIdentifier("inbox-history-\(row.id)")
  }
}

private struct InboxSwipe: ViewModifier {
  let enabled: Bool
  let colors: ShellTheme.Colors?
  let decline: () -> Void
  @State private var revealed = false

  func body(content: Content) -> some View {
    HStack(spacing: 0) {
      content.gesture(RowSwipe(enabled: enabled) { left in withAnimation(.snappy) { revealed = left } })
      if enabled && revealed {
        Button {
          revealed = false
          decline()
        } label: {
          Image(systemName: "xmark").frame(width: 52, height: 52)
            .shellControl(colors, fill: colors?[\.negative] ?? .red)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Decline request")
        .accessibilityIdentifier("swipe-Decline")
        .padding(.trailing, 12)
      }
    }
    .contextMenu { if enabled { Button("Decline", systemImage: "xmark", role: .destructive, action: decline) } }
  }
}

struct InboxDeclineNotice: View {
  let pending: InboxInteraction.Decline
  let colors: ShellTheme.Colors?
  let undo: () -> Void
  let retry: () -> Void

  var body: some View {
    HStack(spacing: 12) {
      Text(pending.notice ?? (pending.phase == .sending ? "Sending decline…" : "Declining request…"))
        .font(.footnote).accessibilityAddTraits(.updatesFrequently)
      if pending.phase == .undo {
        Button("Undo", action: undo).foregroundStyle(colors?[\.accent] ?? .accentColor)
      }
      if pending.phase == .retry { Button("Retry", action: retry) }
    }
    .padding(12)
    .shellControl(colors)
    .padding(.horizontal, 12)
    .padding(.top, 4)
  }
}
