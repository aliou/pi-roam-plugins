import SwiftUI

struct InboxRequestSheet: View {
  @Environment(\.dismiss) private var dismiss
  @FocusState private var writing: Bool
  let row: InboxRow
  let interaction: InboxInteraction
  let colors: ShellTheme.Colors?
  let sessions: [RoamSession]
  let answer: (String) -> Void
  let openSession: () -> Void
  let decline: () -> Void
  let webURL: URL?

  private var accent: Color { colors?[\.accent] ?? .accentColor }
  private var muted: Color { colors?[\.secondary] ?? .secondary }
  private var source: [String] { row.source(in: sessions).components(separatedBy: " · ") }
  private var time: String { row.previewAskedTime ?? row.previewTime ?? RoamRowTime.short(row.raisedAt) }
  private var answering: Bool { row.outcome == nil && row.canAnswer && !interaction.settledElsewhere }
  private var canDecline: Bool { row.canDecline == true && row.outcome == nil && !interaction.settledElsewhere && interaction.pendingDecline == nil }
  private var draft: Binding<String> {
    Binding(get: { interaction.drafts[row.id, default: ""] }, set: { value in
      guard let limit = row.answerLimit else { return }
      interaction.drafts[row.id] = String(String.UnicodeScalarView(value.unicodeScalars.prefix(limit)))
    })
  }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "request", handleID: "inboxRequestHandle",
      locked: interaction.sending, radius: row.written == true ? 38 : 20) {
      ViewThatFits(in: .vertical) {
        content.fixedSize(horizontal: false, vertical: true)
        ScrollView { content }.scrollBounceBehavior(.basedOnSize)
      }
    }
    .task(id: row.id) { if row.written == true && answering { writing = true } }
    .onChange(of: answering) { if !answering { writing = false } }
  }

  private var content: some View {
    VStack(spacing: 0) {
      header
      VStack(alignment: .leading, spacing: 8) {
        Text(row.text)
          .font(.system(size: row.written == true ? 24 : 22, weight: .bold))
          .accessibilityAddTraits(.isHeader)
        if let why = row.why, !why.isEmpty { Text(why).foregroundStyle(muted) }
        if row.outcome != nil {
          let settled = row.closedAt.map { RoamRowTime.history($0) } ?? row.previewTime
          Text([row.decision, settled].compactMap { $0 }.joined(separator: ", ")).foregroundStyle(muted)
          if let answer = row.answerText { Text(answer).textSelection(.enabled) }
          if let reason = row.declineReason, !reason.isEmpty { Text(reason).textSelection(.enabled) }
        }
        if let issue = interaction.issue {
          Text(issue).font(.footnote).foregroundStyle(colors?[\.negative] ?? .red)
            .accessibilityAddTraits(.updatesFrequently)
            .accessibilityIdentifier("inboxAnswerIssue")
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 4)
      .padding(.top, 6)
      .padding(.bottom, 18)
      if answering, let choices = row.choices {
        VStack(spacing: 0) {
          ForEach(Array(choices.enumerated()), id: \.offset) { index, choice in
            action(choice, icon: nil, accessory: interaction.selectedChoice == choice ? "checkmark" : "chevron.right") { answer(choice) }
              .accessibilityIdentifier("inboxChoice-\(index)")
              .accessibilityAddTraits(interaction.selectedChoice == choice ? .isSelected : [])
            if index < choices.count - 1 { Divider().padding(.leading, 16) }
          }
        }
        .shellControl(colors, radius: 14)
        .padding(.bottom, 14)
      }
      if answering && row.written == true {
        TextEditor(text: draft)
          .font(.body)
          .tint(accent)
          .scrollContentBackground(.hidden)
          .padding(10)
          .frame(height: 154)
          .shellControl(colors)
          .focused($writing)
          .accessibilityLabel("Written answer")
          .accessibilityIdentifier("inboxWrittenAnswer")
        Button("Send answer") { answer(draft.wrappedValue) }
          .font(.body.weight(.semibold))
          .frame(maxWidth: .infinity, minHeight: 50)
          .foregroundStyle(colors?[\.onAccent] ?? .white)
          .shellControl(colors, fill: accent)
          .buttonStyle(.plain)
          .disabled(draft.wrappedValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
          .padding(.top, 10)
      } else {
        VStack(spacing: 0) {
          if row.outcome == nil && !row.canAnswer {
            if let webURL {
              Link(destination: webURL) { actionLabel("Open on the web", icon: "safari", ink: accent) }
                .buttonStyle(.plain)
            } else {
              action("Open on the web", icon: "safari", ink: accent) {}.disabled(true)
            }
          }
          if row.session != nil { action("Open in session", icon: "bubble.left", ink: accent, run: openSession) }
          if canDecline {
            if row.session != nil || !row.canAnswer { Divider().padding(.leading, 16) }
            action("Decline", icon: "xmark", ink: colors?[\.negative] ?? .red, run: decline)
          }
        }
        .shellControl(colors, radius: 14)
      }
    }
    .disabled(interaction.sending)
    .foregroundStyle(colors?[\.text] ?? .primary)
    .padding(.horizontal, 16)
    .padding(.bottom, writing ? 10 : 16)
  }

  private var header: some View {
    ZStack {
      VStack(spacing: 2) {
        Text(source.first.flatMap { $0.isEmpty ? nil : $0 } ?? "Request").font(.headline).lineLimit(1)
        let context = source.dropFirst().joined(separator: " · ")
        Text([context.isEmpty ? nil : context, "asked \(time)\(time == "now" ? "" : " ago")"]
          .compactMap { $0 }.joined(separator: " · "))
          .font(.footnote).foregroundStyle(muted).lineLimit(1)
      }
      .padding(.horizontal, 50)
      HStack {
        Button("Close", systemImage: "xmark") { dismiss() }
          .labelStyle(.iconOnly)
          .frame(width: 44, height: 44)
          .shellControl(colors)
          .buttonStyle(.plain)
        Spacer()
        Menu {
          if row.session != nil { Button("Open in session", systemImage: "bubble.left", action: openSession) }
          if row.outcome == nil { Button("Decline", systemImage: "xmark", role: .destructive, action: decline).disabled(!canDecline) }
          Button("Copy request link", systemImage: "link") {
            if let webURL { UIPasteboard.general.url = webURL }
          }
          .disabled(webURL == nil)
        } label: {
          Image(systemName: "ellipsis").frame(width: 44, height: 44).shellControl(colors)
        }
        .accessibilityLabel("More request actions")
      }
    }
    .padding(.bottom, 8)
  }

  private func action(_ label: String, icon: String?, accessory: String? = nil, ink: Color? = nil,
                      run: @escaping () -> Void) -> some View {
    Button(action: run) {
      actionLabel(label, icon: icon, accessory: accessory, ink: ink)
    }
    .buttonStyle(.plain)
  }

  private func actionLabel(_ label: String, icon: String?, accessory: String? = nil, ink: Color? = nil) -> some View {
    HStack(spacing: 12) {
      if let icon { Image(systemName: icon).frame(width: 26).accessibilityHidden(true) }
      Text(label).frame(maxWidth: .infinity, alignment: .leading)
      if let accessory { Image(systemName: accessory).font(.footnote.weight(.semibold)).foregroundStyle(muted).accessibilityHidden(true) }
    }
    .foregroundStyle(ink ?? colors?[\.text] ?? .primary)
    .padding(.horizontal, 16)
    .padding(.vertical, 9)
    .frame(minHeight: 54)
    .contentShape(Rectangle())
  }
}
