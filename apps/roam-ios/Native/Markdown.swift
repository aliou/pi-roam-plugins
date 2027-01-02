import UIKit

struct TranscriptStyle: Equatable {
  let text: UIColor
  let secondary: UIColor
  let accent: UIColor
  let raised: UIColor
  let border: UIColor
  let category: UIContentSizeCategory

  init(_ colors: ShellTheme.Colors?, category: UIContentSizeCategory) {
    text = colors.map { UIColor($0[\.text]) } ?? .label
    secondary = colors.map { UIColor($0[\.secondary]) } ?? .secondaryLabel
    accent = colors.map { UIColor($0[\.accent]) } ?? .tintColor
    raised = colors.map { UIColor($0[\.raised]) } ?? .secondarySystemBackground
    border = colors.map { UIColor($0[\.border]) } ?? .separator
    self.category = category
  }

  func font(_ style: UIFont.TextStyle) -> UIFont {
    .preferredFont(forTextStyle: style, compatibleWith: UITraitCollection(preferredContentSizeCategory: category))
  }

  var code: UIFont {
    .monospacedSystemFont(ofSize: font(.footnote).pointSize, weight: .regular)
  }
}

enum MarkdownBlock: Equatable {
  case text(NSAttributedString)
  case quote(NSAttributedString)
  case code(String, language: String?)
  case table([[NSAttributedString]])
  case rule
}

@MainActor
enum Markdown {
  private final class Entry {
    let style: TranscriptStyle
    let blocks: [MarkdownBlock]
    init(style: TranscriptStyle, blocks: [MarkdownBlock]) {
      self.style = style
      self.blocks = blocks
    }
  }

  private static let cache: NSCache<NSString, Entry> = {
    let cache = NSCache<NSString, Entry>()
    cache.countLimit = 400
    return cache
  }()

  static func blocks(_ source: String, style: TranscriptStyle) -> [MarkdownBlock] {
    if let entry = cache.object(forKey: source as NSString), entry.style == style { return entry.blocks }
    let blocks = parse(source, style: style)
    cache.setObject(Entry(style: style, blocks: blocks), forKey: source as NSString)
    return blocks
  }

  private static func parse(_ source: String, style: TranscriptStyle) -> [MarkdownBlock] {
    let options = AttributedString.MarkdownParsingOptions(
      interpretedSyntax: .full, failurePolicy: .returnPartiallyParsedIfPossible)
    guard let parsed = try? AttributedString(markdown: source, options: options) else {
      return [.text(NSAttributedString(string: source, attributes: [.font: style.font(.body), .foregroundColor: style.text]))]
    }
    var builder = MarkdownBuilder(style: style)
    for (intent, range) in parsed.runs[\.presentationIntent] {
      builder.append(parsed[range], intent: intent)
    }
    return builder.finish()
  }
}

private struct MarkdownBuilder {
  let style: TranscriptStyle
  private var blocks: [MarkdownBlock] = []
  private var text = NSMutableAttributedString()
  private var quoting = false
  private var listItem: Int?
  private var table: Int?
  private var row: Int?
  private var rows: [[NSAttributedString]] = []

  init(style: TranscriptStyle) { self.style = style }

  mutating func append(_ content: AttributedSubstring, intent: PresentationIntent?) {
    let parts = intent?.components ?? []
    if let current = parts.first(where: { $0.kind.isTable }) {
      appendCell(content, parts: parts, table: current.identity)
      return
    }
    flushTable()
    for part in parts {
      switch part.kind {
      case .codeBlock(let language):
        flushText()
        let code = String(content.characters).trimmingCharacters(in: .newlines)
        blocks.append(.code(code, language: language))
        return
      case .thematicBreak:
        flushText()
        blocks.append(.rule)
        return
      default: break
      }
    }
    let quoted = parts.contains { $0.kind == .blockQuote }
    if quoted != quoting { flushText() }
    quoting = quoted
    appendParagraph(content, parts: parts)
  }

  mutating func finish() -> [MarkdownBlock] {
    flushTable()
    flushText()
    return blocks
  }

  private mutating func appendParagraph(_ content: AttributedSubstring, parts: [PresentationIntent.IntentType]) {
    if text.length > 0 { text.append(NSAttributedString(string: "\n")) }
    let start = text.length
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineSpacing = 3
    paragraph.paragraphSpacing = 10
    var font = style.font(.body)
    for part in parts {
      guard case .header(let level) = part.kind else { continue }
      font = headingFont(level)
      paragraph.paragraphSpacingBefore = start == 0 ? 0 : 10
      paragraph.paragraphSpacing = 6
    }
    let depth = parts.count { $0.kind.isListItem }
    if depth > 0 {
      let indent = CGFloat(depth) * 24
      paragraph.headIndent = indent
      paragraph.firstLineHeadIndent = indent
      paragraph.tabStops = [NSTextTab(textAlignment: .left, location: indent)]
      paragraph.paragraphSpacing = 6
      if let index = parts.firstIndex(where: { $0.kind.isListItem }), parts[index].identity != listItem {
        listItem = parts[index].identity
        paragraph.firstLineHeadIndent = indent - 20
        let marker = marker(parts[index].kind, in: parts.dropFirst(index + 1).first?.kind)
        text.append(NSAttributedString(string: marker + "\t", attributes: [.font: font, .foregroundColor: style.secondary]))
      }
    }
    text.append(inline(content, font: font, color: quoting ? style.secondary : style.text))
    text.addAttribute(.paragraphStyle, value: paragraph, range: NSRange(location: start, length: text.length - start))
  }

  private func marker(_ item: PresentationIntent.Kind, in list: PresentationIntent.Kind?) -> String {
    guard case .listItem(let ordinal) = item, list == .orderedList else { return "•" }
    return "\(ordinal)."
  }

  private func headingFont(_ level: Int) -> UIFont {
    let base = style.font(level == 1 ? .title2 : level == 2 ? .title3 : .headline)
    guard let bold = base.fontDescriptor.withSymbolicTraits(.traitBold) else { return base }
    return UIFont(descriptor: bold, size: 0)
  }

  private func inline(_ content: AttributedSubstring, font: UIFont, color: UIColor) -> NSAttributedString {
    let result = NSMutableAttributedString()
    for run in content.runs {
      let intent = run.inlinePresentationIntent ?? []
      var attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
      if intent.contains(.code) {
        attributes[.font] = UIFont.monospacedSystemFont(ofSize: font.pointSize * 0.88, weight: .regular)
        attributes[.foregroundColor] = style.accent
      } else {
        var traits = font.fontDescriptor.symbolicTraits
        if intent.contains(.stronglyEmphasized) { traits.insert(.traitBold) }
        if intent.contains(.emphasized) { traits.insert(.traitItalic) }
        if let descriptor = font.fontDescriptor.withSymbolicTraits(traits) {
          attributes[.font] = UIFont(descriptor: descriptor, size: 0)
        }
      }
      if intent.contains(.strikethrough) { attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
      if let link = run.link ?? run.imageURL { attributes[.link] = link }
      let value = intent.contains(.softBreak) ? "\u{2028}" : String(content[run.range].characters)
      result.append(NSAttributedString(string: value, attributes: attributes))
    }
    return result
  }

  private mutating func appendCell(_ content: AttributedSubstring, parts: [PresentationIntent.IntentType], table current: Int) {
    if table != current {
      flushTable()
      flushText()
      table = current
    }
    let line = parts.first { $0.kind.isTableRow }
    if line?.identity != row {
      rows.append([])
      row = line?.identity
    }
    let body = style.font(.subheadline)
    let heading = line?.kind == .tableHeaderRow
    let font = heading ? UIFont.systemFont(ofSize: body.pointSize, weight: .semibold) : body
    if case .tableCell(let column)? = parts.first(where: { $0.kind.isTableCell })?.kind {
      while rows[rows.count - 1].count < column { rows[rows.count - 1].append(NSAttributedString()) }
    }
    rows[rows.count - 1].append(inline(content, font: font, color: style.text))
  }

  private mutating func flushTable() {
    if !rows.isEmpty { blocks.append(.table(rows)) }
    rows = []
    table = nil
    row = nil
  }

  private mutating func flushText() {
    if text.length > 0 { blocks.append(quoting ? .quote(text) : .text(text)) }
    text = NSMutableAttributedString()
  }
}

private extension PresentationIntent.Kind {
  var isTable: Bool { if case .table = self { true } else { false } }
  var isTableCell: Bool { if case .tableCell = self { true } else { false } }
  var isTableRow: Bool {
    switch self {
    case .tableRow, .tableHeaderRow: true
    default: false
    }
  }
  var isListItem: Bool { if case .listItem = self { true } else { false } }
}
