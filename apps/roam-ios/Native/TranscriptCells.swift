import SwiftUI
import UIKit

struct TranscriptActions {
  var quote: (String) -> Void = { _ in }
  var steps: (TranscriptActivity) -> Void = { _ in }
  var mention: (RoamTranscriptEntry.Mention) -> Void = { _ in }
  var queue: (RoamQueuedMessage, Bool) -> Void = { _, _ in }
}

final class TranscriptBlocks: UIStackView {
  private var blocks: [UIView] = []

  init() {
    super.init(frame: .zero)
    axis = .vertical
    spacing = 14
  }

  @available(*, unavailable)
  required init(coder: NSCoder) { fatalError() }

  func show(_ content: [MarkdownBlock], style: TranscriptStyle, actions: TranscriptActions) {
    for (index, block) in content.enumerated() {
      if blocks.indices.contains(index), update(blocks[index], block, style: style, actions: actions) { continue }
      removeBlocks(from: index)
      let view = make(block)
      _ = update(view, block, style: style, actions: actions)
      addArrangedSubview(view)
      blocks.append(view)
    }
    removeBlocks(from: content.count)
  }

  private func removeBlocks(from index: Int) {
    guard index < blocks.count else { return }
    blocks[index...].forEach { $0.removeFromSuperview() }
    blocks.removeSubrange(index...)
  }

  private func make(_ block: MarkdownBlock) -> UIView {
    switch block {
    case .text: return TranscriptText()
    case .quote: return TranscriptQuote()
    case .code: return TranscriptCode()
    case .table: return TranscriptTable()
    case .rule:
      let rule = UIView()
      rule.heightAnchor.constraint(equalToConstant: 0.5).isActive = true
      return rule
    }
  }

  private func update(_ view: UIView, _ block: MarkdownBlock, style: TranscriptStyle, actions: TranscriptActions) -> Bool {
    switch (block, view) {
    case (.text(let value), let view as TranscriptText):
      view.onQuote = actions.quote
      view.show(value, style: style)
    case (.quote(let value), let view as TranscriptQuote):
      view.text.onQuote = actions.quote
      view.show(value, style: style)
    case (.code(let value, let language), let view as TranscriptCode):
      view.show(value, language: language, style: style, onQuote: actions.quote)
    case (.table(let rows), let view as TranscriptTable):
      view.show(rows, style: style)
    case (.rule, _) where type(of: view) == UIView.self:
      view.backgroundColor = style.border
    default: return false
    }
    return true
  }
}

final class TranscriptAnswerCell: UICollectionViewCell {
  private let blocks = TranscriptBlocks()
  private let copyButton = UIButton(type: .system)
  private var source = ""

  override init(frame: CGRect) {
    super.init(frame: frame)
    let stack = UIStackView(arrangedSubviews: [blocks, copyButton])
    stack.axis = .vertical
    stack.spacing = 8
    stack.translatesAutoresizingMaskIntoConstraints = false
    contentView.addSubview(stack)
    copyButton.setImage(UIImage(systemName: "document.on.document", withConfiguration: UIImage.SymbolConfiguration(textStyle: .subheadline)), for: .normal)
    copyButton.contentHorizontalAlignment = .leading
    copyButton.accessibilityLabel = "Copy answer"
    copyButton.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      UIPasteboard.general.string = source
      copyButton.confirmCopy()
    }, for: .primaryActionTriggered)
    copyButton.heightAnchor.constraint(equalToConstant: 32).isActive = true
    let bottom = stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -8)
    bottom.priority = .init(999)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 8), bottom,
      stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ entry: RoamTranscriptEntry, finished: Bool, style: TranscriptStyle, actions: TranscriptActions) {
    source = entry.text
    copyButton.isHidden = !finished
    copyButton.tintColor = style.secondary
    blocks.show(Markdown.blocks(entry.text, style: style), style: style, actions: actions)
  }
}

final class TranscriptUserCell: UICollectionViewCell, UIContextMenuInteractionDelegate {
  private static let collapsedHeight: CGFloat = 260
  private let bubble = UIView()
  private let clip = UIView()
  private let blocks = TranscriptBlocks()
  private let text = TranscriptText()
  private let more = UIButton(type: .system)
  private lazy var natural = bubble.widthAnchor.constraint(equalToConstant: 0)
  private lazy var limit = clip.heightAnchor.constraint(equalToConstant: Self.collapsedHeight)
  private var source = ""
  private var quote: (String) -> Void = { _ in }
  private var expand: () -> Void = {}

  override init(frame: CGRect) {
    super.init(frame: frame)
    bubble.layer.cornerRadius = 20
    bubble.layer.cornerCurve = .continuous
    bubble.addInteraction(UIContextMenuInteraction(delegate: self))
    bubble.translatesAutoresizingMaskIntoConstraints = false
    clip.clipsToBounds = true
    more.setTitle("Show more", for: .normal)
    more.contentHorizontalAlignment = .leading
    more.addAction(UIAction { [weak self] _ in self?.expand() }, for: .primaryActionTriggered)
    let content = UIStackView(arrangedSubviews: [text, blocks])
    content.axis = .vertical
    content.translatesAutoresizingMaskIntoConstraints = false
    clip.addSubview(content)
    let stack = UIStackView(arrangedSubviews: [clip, more])
    stack.axis = .vertical
    stack.spacing = 6
    stack.translatesAutoresizingMaskIntoConstraints = false
    bubble.addSubview(stack)
    contentView.addSubview(bubble)
    let bottom = bubble.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -8)
    bottom.priority = .init(999)
    let fit = content.bottomAnchor.constraint(equalTo: clip.bottomAnchor)
    fit.priority = .defaultHigh
    natural.priority = .init(998)
    NSLayoutConstraint.activate([
      natural,
      bubble.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 8), bottom,
      bubble.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -16),
      bubble.widthAnchor.constraint(lessThanOrEqualTo: contentView.widthAnchor, multiplier: 0.82),
      stack.topAnchor.constraint(equalTo: bubble.topAnchor, constant: 10),
      stack.bottomAnchor.constraint(equalTo: bubble.bottomAnchor, constant: -10),
      stack.leadingAnchor.constraint(equalTo: bubble.leadingAnchor, constant: 15),
      stack.trailingAnchor.constraint(equalTo: bubble.trailingAnchor, constant: -15),
      content.topAnchor.constraint(equalTo: clip.topAnchor), fit,
      content.leadingAnchor.constraint(equalTo: clip.leadingAnchor), content.trailingAnchor.constraint(equalTo: clip.trailingAnchor),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ entry: RoamTranscriptEntry, style: TranscriptStyle, actions: TranscriptActions, collapsed: Bool, expand: @escaping () -> Void) {
    source = entry.text
    quote = actions.quote
    self.expand = expand
    bubble.backgroundColor = style.raised
    more.tintColor = style.accent
    more.titleLabel?.font = style.font(.subheadline)
    more.isHidden = !collapsed
    limit.isActive = collapsed
    let mentions = entry.mentions ?? []
    let plain = entry.review == true || !mentions.isEmpty
    text.isHidden = !plain
    blocks.isHidden = plain
    guard plain else {
      let content = Markdown.blocks(entry.text, style: style)
      fit(content.reduce(0) { width, block in
        guard case .text(let value) = block else { return .greatestFiniteMagnitude }
        return max(width, value.size().width)
      })
      blocks.show(content, style: style, actions: actions)
      return
    }
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineSpacing = 3
    let value = NSMutableAttributedString(string: entry.text, attributes: [
      .font: style.font(.body), .foregroundColor: style.text, .paragraphStyle: paragraph,
    ])
    for (index, mention) in mentions.enumerated() where mention.opens && mention.end <= value.length && mention.at < mention.end {
      value.addAttribute(.link, value: URL(string: "roam-mention://\(index)")!, range: NSRange(location: mention.at, length: mention.end - mention.at))
    }
    fit(value.size().width)
    text.onQuote = actions.quote
    text.onMention = { actions.mention(mentions[$0]) }
    text.show(value, style: style)
  }

  private func fit(_ width: CGFloat) {
    natural.constant = ceil(min(width, 2000)) + 32
  }

  func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configurationForMenuAtLocation location: CGPoint) -> UIContextMenuConfiguration? {
    let source = source
    let quote = quote
    return UIContextMenuConfiguration(actionProvider: { _ in
      UIMenu(children: [
        UIAction(title: "Copy", image: UIImage(systemName: "document.on.document")) { _ in UIPasteboard.general.string = source },
        UIAction(title: "Quote", image: UIImage(systemName: "quote.opening")) { _ in quote(source) },
      ])
    })
  }
}

struct TranscriptActivityRow: View {
  let activity: TranscriptActivity
  let colors: ShellTheme.Colors?
  let open: () -> Void

  private var secondary: Color { colors?[\.secondary] ?? .secondary }

  var body: some View {
    Button(action: open) {
      HStack(spacing: 8) {
        if activity.working { ProgressView().controlSize(.small) }
        Text(activity.title).lineLimit(1).truncationMode(.middle)
          .foregroundStyle(activity.failed ? colors?[\.negative] ?? .red : secondary)
        TimelineView(.periodic(from: .now, by: activity.working ? 1 : 3600)) { context in
          Text(activity.detail(at: context.date)).monospacedDigit().foregroundStyle(secondary.opacity(0.7)).fixedSize()
        }
        if !activity.entries.isEmpty {
          Image(systemName: "chevron.right").font(.caption2.weight(.semibold)).foregroundStyle(secondary.opacity(0.7))
        }
        Spacer(minLength: 0)
      }
      .font(.subheadline)
      .frame(minHeight: 36)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .disabled(activity.entries.isEmpty)
    .accessibilityIdentifier("transcriptRun")
  }
}

struct TranscriptThoughtRow: View {
  let entry: RoamTranscriptEntry
  let colors: ShellTheme.Colors?
  @State var open: Bool

  var body: some View {
    DisclosureGroup(entry.title ?? "Thought", isExpanded: $open) {
      Text(entry.text).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled).padding(.top, 6)
    }
    .font(.subheadline)
    .foregroundStyle(colors?[\.secondary] ?? .secondary)
    .tint(colors?[\.secondary] ?? .secondary)
  }
}

struct TranscriptQueuedRow: View {
  let message: RoamQueuedMessage
  let colors: ShellTheme.Colors?
  let act: (Bool) -> Void

  private var steering: Bool { message.steering == true }
  private var name: String { message.source == .returned ? "returned" : steering ? "steered" : "queued" }
  private var delivery: String { message.source == .returned ? "Returned" : steering ? "Joins this run" : "After this run" }

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: steering ? "arrow.turn.down.right" : message.source == .returned ? "arrow.uturn.backward" : "clock")
        .foregroundStyle(steering ? colors?[\.accent] ?? .accentColor : colors?[\.secondary] ?? .secondary)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(message.text.isEmpty ? "Attachment" : message.text).lineLimit(2)
        Text(delivery).font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
      }
      Spacer(minLength: 0)
      Button("Edit \(name) message", systemImage: "pencil") { act(true) }.disabled(!message.canEdit)
      Button("Remove \(name) message", systemImage: "xmark") { act(false) }
    }
    .labelStyle(.iconOnly)
    .buttonStyle(.borderless)
    .tint(colors?[\.secondary] ?? .secondary)
    .font(.subheadline)
    .padding(.horizontal, 14).padding(.vertical, 10)
    .background(colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground), in: .rect(cornerRadius: 18))
  }
}
