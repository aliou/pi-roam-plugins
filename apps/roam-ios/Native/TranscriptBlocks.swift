import UIKit

final class TranscriptText: UITextView, UITextViewDelegate {
  var onQuote: ((String) -> Void)?
  var onMention: ((Int) -> Void)?

  init() {
    super.init(frame: .zero, textContainer: nil)
    delegate = self
    isEditable = false
    isScrollEnabled = false
    backgroundColor = .clear
    textContainerInset = .zero
    textContainer.lineFragmentPadding = 0
    setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ value: NSAttributedString, style: TranscriptStyle) {
    linkTextAttributes = [.foregroundColor: style.accent]
    guard !textStorage.isEqual(to: value) else { return }
    let shared = (textStorage.string as NSString).commonPrefix(with: value.string, options: .literal).utf16.count
    let prefix = NSRange(location: 0, length: shared)
    if shared > 0, textStorage.attributedSubstring(from: prefix).isEqual(to: value.attributedSubstring(from: prefix)) {
      textStorage.replaceCharacters(in: NSRange(location: shared, length: textStorage.length - shared),
        with: value.attributedSubstring(from: NSRange(location: shared, length: value.length - shared)))
    } else {
      textStorage.setAttributedString(value)
    }
    invalidateIntrinsicContentSize()
  }

  func textView(_ textView: UITextView, editMenuForTextIn range: NSRange, suggestedActions: [UIMenuElement]) -> UIMenu? {
    guard range.length > 0, let onQuote else { return nil }
    let selected = (text as NSString).substring(with: range)
    let quote = UIAction(title: "Quote", image: UIImage(systemName: "quote.opening")) { _ in onQuote(selected) }
    return UIMenu(children: suggestedActions.prefix(1) + [quote] + suggestedActions.dropFirst())
  }

  func textView(_ textView: UITextView, primaryActionFor textItem: UITextItem, defaultAction: UIAction) -> UIAction? {
    guard case .link(let url) = textItem.content, url.scheme == "roam-mention",
      let index = url.host.flatMap(Int.init) else { return defaultAction }
    return UIAction { [weak self] _ in self?.onMention?(index) }
  }
}

final class TranscriptQuote: UIView {
  let text = TranscriptText()
  private let bar = UIView()

  init() {
    super.init(frame: .zero)
    bar.layer.cornerRadius = 1.5
    for view in [bar, text] {
      view.translatesAutoresizingMaskIntoConstraints = false
      addSubview(view)
    }
    NSLayoutConstraint.activate([
      bar.leadingAnchor.constraint(equalTo: leadingAnchor), bar.widthAnchor.constraint(equalToConstant: 3),
      bar.topAnchor.constraint(equalTo: topAnchor), bar.bottomAnchor.constraint(equalTo: bottomAnchor),
      text.leadingAnchor.constraint(equalTo: bar.trailingAnchor, constant: 12), text.trailingAnchor.constraint(equalTo: trailingAnchor),
      text.topAnchor.constraint(equalTo: topAnchor), text.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ value: NSAttributedString, style: TranscriptStyle) {
    bar.backgroundColor = style.border
    text.show(value, style: style)
  }
}

final class TranscriptCode: UIView {
  private let label = UILabel()
  private let copyButton = UIButton(type: .system)
  private let scroll = UIScrollView()
  private let body = TranscriptText()
  private var code = ""

  init() {
    super.init(frame: .zero)
    layer.cornerRadius = 14
    layer.cornerCurve = .continuous
    clipsToBounds = true
    copyButton.setImage(UIImage(systemName: "document.on.document", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote)), for: .normal)
    copyButton.accessibilityLabel = "Copy code"
    copyButton.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      UIPasteboard.general.string = code
      copyButton.confirmCopy()
    }, for: .primaryActionTriggered)
    scroll.alwaysBounceVertical = false
    scroll.showsHorizontalScrollIndicator = false
    for view in [label, copyButton, scroll] {
      view.translatesAutoresizingMaskIntoConstraints = false
      addSubview(view)
    }
    body.translatesAutoresizingMaskIntoConstraints = false
    body.setContentCompressionResistancePriority(.required, for: .horizontal)
    scroll.addSubview(body)
    NSLayoutConstraint.activate([
      label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
      label.centerYAnchor.constraint(equalTo: copyButton.centerYAnchor),
      copyButton.topAnchor.constraint(equalTo: topAnchor), copyButton.trailingAnchor.constraint(equalTo: trailingAnchor),
      copyButton.widthAnchor.constraint(equalToConstant: 44), copyButton.heightAnchor.constraint(equalToConstant: 38),
      scroll.topAnchor.constraint(equalTo: copyButton.bottomAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -14),
      scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
      body.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 14),
      body.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -14),
      body.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
      body.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
      body.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ value: String, language: String?, style: TranscriptStyle, onQuote: @escaping (String) -> Void) {
    code = value
    backgroundColor = style.raised
    label.text = language ?? "code"
    label.font = style.font(.caption1)
    label.textColor = style.secondary
    copyButton.tintColor = style.secondary
    body.onQuote = onQuote
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineSpacing = 3
    paragraph.lineBreakMode = .byClipping
    body.show(NSAttributedString(string: value, attributes: [
      .font: style.code, .foregroundColor: style.text, .paragraphStyle: paragraph,
    ]), style: style)
  }
}

final class TranscriptTable: UIView {
  private let scroll = UIScrollView()
  private var grid: UIStackView?
  private var shown: [[NSAttributedString]] = []

  init() {
    super.init(frame: .zero)
    scroll.showsHorizontalScrollIndicator = false
    scroll.translatesAutoresizingMaskIntoConstraints = false
    layer.cornerRadius = 14
    layer.cornerCurve = .continuous
    layer.borderWidth = 0.5
    clipsToBounds = true
    addSubview(scroll)
    NSLayoutConstraint.activate([
      scroll.topAnchor.constraint(equalTo: topAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
      scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  func show(_ rows: [[NSAttributedString]], style: TranscriptStyle) {
    layer.borderColor = style.border.cgColor
    guard rows != shown else { return }
    shown = rows
    grid?.removeFromSuperview()
    let columns = rows.map(\.count).max() ?? 0
    let widths = (0..<columns).map { column in
      min(240, rows.compactMap { $0.indices.contains(column) ? ceil($0[column].size().width) : nil }.max() ?? 0) + 1
    }
    let lines = rows.enumerated().map { index, row in line(row, widths: widths, style: style, heading: index == 0) }
    let grid = UIStackView(arrangedSubviews: lines)
    grid.axis = .vertical
    grid.translatesAutoresizingMaskIntoConstraints = false
    scroll.addSubview(grid)
    NSLayoutConstraint.activate([
      grid.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
      grid.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
      grid.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
      grid.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
      grid.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
      grid.widthAnchor.constraint(greaterThanOrEqualTo: scroll.frameLayoutGuide.widthAnchor),
    ])
    self.grid = grid
  }

  private func line(_ cells: [NSAttributedString], widths: [CGFloat], style: TranscriptStyle, heading: Bool) -> UIView {
    let labels = widths.enumerated().map { column, width in
      let label = UILabel()
      label.numberOfLines = 0
      label.attributedText = cells.indices.contains(column) ? cells[column] : nil
      label.widthAnchor.constraint(equalToConstant: width).isActive = true
      return label
    }
    let line = UIStackView(arrangedSubviews: labels + [UIView()])
    line.spacing = 20
    line.alignment = .top
    line.isLayoutMarginsRelativeArrangement = true
    line.directionalLayoutMargins = .init(top: 10, leading: 14, bottom: 10, trailing: 0)
    line.backgroundColor = heading ? style.raised : nil
    let rule = UIView()
    rule.backgroundColor = style.border
    rule.heightAnchor.constraint(equalToConstant: 0.5).isActive = true
    let stack = UIStackView(arrangedSubviews: heading ? [line] : [rule, line])
    stack.axis = .vertical
    return stack
  }
}

extension UIButton {
  func confirmCopy() {
    let original = image(for: .normal)
    setImage(UIImage(systemName: "checkmark", withConfiguration: original?.symbolConfiguration), for: .normal)
    UIImpactFeedbackGenerator(style: .light).impactOccurred()
    Task { [weak self] in
      try? await Task.sleep(for: .seconds(1.2))
      self?.setImage(original, for: .normal)
    }
  }
}
