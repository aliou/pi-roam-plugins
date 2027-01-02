import SwiftUI

struct ComposerMention: Codable, Hashable, Identifiable {
  let kind: String
  let type: String
  let subject: [String: String]
  let label: String
  var at: Int = 0
  var end: Int = 0
  private(set) var id = UUID()

  private enum CodingKeys: String, CodingKey { case kind, type, subject, label, at, end }

  var range: NSRange { NSRange(location: at, length: end - at) }

  static func session(_ session: RoamSession) -> Self {
    .init(kind: "mention", type: "pi.sessions.session", subject: ["session": session.id], label: session.name)
  }

  static func file(_ file: RoamSearchFile) -> Self? {
    guard let machine = file.machine else { return nil }
    return .init(kind: "mention", type: "pi.files.file", subject: ["machine": machine, "path": file.path], label: file.name)
  }
}

struct ComposerMentions<ModelControl: View, Action: View>: View {
  @Binding var text: String
  @Binding var mentions: [ComposerMention]
  @Binding var focus: Bool
  let fieldID: String
  let colors: ShellTheme.Colors?
  let boundsID: String
  let keyboardTop: CGFloat?
  let sessions: [RoamSession]
  let usage: String?
  let files: (String) async throws -> [RoamSearchFile]
  var supportsMentions = true
  @ViewBuilder let modelControl: () -> ModelControl
  @ViewBuilder let action: () -> Action
  @State private var manuallyOpened = false
  @State private var dismissedText: String?
  @State private var filesFound: [RoamSearchFile] = []
  @State private var filesUnavailable = false
  @State private var selection = NSRange(location: 0, length: 0)

  private var trigger: String? {
    guard selection.length == 0, selection.location <= text.utf16.count,
      !mentions.contains(where: { $0.at < selection.location && selection.location <= $0.end }) else { return nil }
    let prefix = (text as NSString).substring(to: selection.location)
    guard let word = prefix.split(whereSeparator: \.isWhitespace).last,
      word.first == "@", prefix.hasSuffix(word) else { return nil }
    return String(word.dropFirst())
  }

  private var presented: Bool { supportsMentions && focus && (manuallyOpened || (trigger != nil && dismissedText != text)) }
  private var query: String { trigger ?? "" }
  private var matches: [RoamSession] {
    Array(sessions.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }.prefix(8))
  }
  private var pickerHeight: CGFloat {
    let rows = filesFound.count + matches.count
    let headings = (filesFound.isEmpty ? 0 : 1) + (matches.isEmpty ? 0 : 1)
    return CGFloat(min(250, max(34, 52 * rows + 34 * headings + (filesUnavailable ? 20 : 0))))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 28) {
      if presented {
        ScrollView {
          VStack(alignment: .leading, spacing: 0) {
            if !filesFound.isEmpty {
              heading("Files")
              ForEach(filesFound) { file in
                if let mention = ComposerMention.file(file) {
                  Button { insert(mention) } label: {
                    HStack {
                      Image(systemName: "doc.text").frame(width: 26).foregroundStyle(.secondary)
                      Text(file.name).font(.system(.subheadline, design: .monospaced)).lineLimit(1)
                      Spacer()
                      Text(file.folder).font(.callout).foregroundStyle(.secondary)
                        .lineLimit(1).truncationMode(.head)
                    }
                    .padding(.horizontal, 20)
                    .frame(minHeight: 52)
                    .contentShape(Rectangle())
                  }
                  .overlay(alignment: .bottomTrailing) {
                    if file.id != filesFound.last?.id {
                      Rectangle().fill(colors?[\.border] ?? .secondary.opacity(0.3))
                        .frame(height: 0.5).padding(.leading, 54)
                        .allowsHitTesting(false)
                    }
                  }
                }
              }
            }
            if filesUnavailable {
              Text("File search unavailable").font(.footnote).foregroundStyle(.secondary)
            }
            if !matches.isEmpty {
              heading("Sessions")
              ForEach(matches) { session in
                Button { insert(.session(session)) } label: {
                  HStack {
                    Image(systemName: "bubble.left").frame(width: 26).foregroundStyle(.secondary)
                    Text(session.name).lineLimit(1)
                    Spacer()
                    if let project = session.project { Text(project).font(.callout).foregroundStyle(.secondary).lineLimit(1) }
                  }
                  .padding(.horizontal, 20)
                  .frame(minHeight: 52)
                  .contentShape(Rectangle())
                }
                .accessibilityIdentifier("mention-session-\(session.id)")
              }
            } else if filesFound.isEmpty {
              Text("No matches").font(.footnote)
            }
          }
          .buttonStyle(.plain)
          .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollDismissesKeyboard(.never)
        .frame(height: pickerHeight)
        .background(colors?[\.raised] ?? .secondary.opacity(0.15), in: RoundedRectangle(cornerRadius: 16))
        .accessibilityIdentifier("mentionPicker")
      }
      ComposerLayout(expanded: expanded) {
        Button(presented ? "Close mentions" : "Insert mention", systemImage: "plus") {
          if presented { manuallyOpened = false; dismissedText = text; focus = true }
          else { manuallyOpened = true; focus = true }
        }
        .font(.system(size: 19, weight: .medium))
        .labelStyle(.iconOnly).buttonStyle(.plain).frame(width: 44, height: 44).contentShape(Rectangle())
        .opacity(supportsMentions ? 1 : 0).disabled(!supportsMentions).accessibilityHidden(!supportsMentions)
        ZStack(alignment: .leading) {
          if text.isEmpty { Text("Message").foregroundStyle(colors?[\.secondary] ?? .secondary).allowsHitTesting(false) }
          ComposerTextView(text: $text, mentions: $mentions, selection: $selection, focus: $focus, fieldID: fieldID,
                           ink: colors?[\.text] ?? .primary, accent: colors?[\.accent] ?? .accentColor)
        }
        HStack(spacing: 8) {
          modelControl()
          if let usage { Text(usage).font(.footnote).foregroundStyle(.secondary) }
        }
        .lineLimit(1).opacity(expanded ? 1 : 0).accessibilityHidden(!expanded)
        action()
      }
      .padding(.horizontal, 2).padding(.vertical, 2)
      .glassEffect(.regular.tint((colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground)).opacity(0.85)).interactive(), in: .rect(cornerRadius: 22))
      .animation(.easeInOut(duration: 0.18), value: expanded)
      #if DEBUG
        .modifier(ComposerGapMeasurement(id: boundsID, keyboardTop: keyboardTop))
      #endif
    }
    .task(id: presented ? query : nil) {
      filesFound = []
      filesUnavailable = false
      guard presented, !query.isEmpty else { return }
      do {
        try await Task.sleep(for: .milliseconds(200))
        let results = try await files(query)
        if !Task.isCancelled { filesFound = results }
      } catch {
        if !Task.isCancelled { filesUnavailable = true }
      }
    }
  }

  private var expanded: Bool { focus || !text.isEmpty }

  private func heading(_ title: String) -> some View {
    Text(title).font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
      .padding(.horizontal, 20).frame(minHeight: 34)
  }

  private func insert(_ choice: ComposerMention) {
    let start = min(selection.location, text.utf16.count)
    let length = trigger.map { $0.utf16.count + 1 } ?? 0
    let change = length > 0 ? NSRange(location: start - length, length: length)
      : NSRange(location: start, length: min(selection.length, text.utf16.count - start))
    let range = ComposerTextView.atomicRange(change, mentions: mentions)
    let label = "@" + choice.label
    var mention = choice
    mention.at = range.location
    mention.end = mention.at + label.utf16.count
    ComposerTextView.replace(text: $text, mentions: $mentions, range: range, with: label + " ", inserting: mention)
    selection = NSRange(location: mention.end + 1, length: 0)
    manuallyOpened = false
    dismissedText = text
    focus = true
  }
}

private struct ComposerLayout: Layout {
  let expanded: Bool

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? 340
    let text = subviews[1].sizeThatFits(.init(width: width - (expanded ? 28 : 92), height: nil))
    return CGSize(width: width, height: expanded ? max(42, text.height) + 44 : 44)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let row = bounds.maxY - 22
    subviews[0].place(at: CGPoint(x: bounds.minX, y: row), anchor: .leading, proposal: .init(width: 44, height: 44))
    subviews[3].place(at: CGPoint(x: bounds.maxX, y: row), anchor: .trailing, proposal: .init(width: 44, height: 44))
    subviews[2].place(at: CGPoint(x: bounds.minX + 46, y: row), anchor: .leading, proposal: .init(width: bounds.width - 92, height: 44))
    subviews[1].place(at: CGPoint(x: bounds.minX + (expanded ? 14 : 42), y: expanded ? bounds.minY + (bounds.height - 44) / 2 : row),
                      anchor: .leading, proposal: .init(width: bounds.width - (expanded ? 28 : 90), height: nil))
  }
}
