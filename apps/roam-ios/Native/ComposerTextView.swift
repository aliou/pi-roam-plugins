import SwiftUI

struct ComposerTextView: UIViewRepresentable {
  @Binding var text: String
  @Binding var mentions: [ComposerMention]
  @Binding var selection: NSRange
  @Binding var focus: Bool
  let fieldID: String
  let ink: Color
  let accent: Color

  func makeCoordinator() -> Coordinator { Coordinator(self) }

  func makeUIView(context: Context) -> UITextView {
    let view = MentionEditor()
    view.delegate = context.coordinator
    view.backgroundColor = .clear
    view.font = .preferredFont(forTextStyle: .body)
    view.textColor = UIColor(ink)
    view.inlinePredictionType = .no
    view.smartInsertDeleteType = .no
    view.adjustsFontForContentSizeCategory = true
    view.textContainer.lineFragmentPadding = 0
    view.textContainerInset = UIEdgeInsets(top: 5, left: 0, bottom: 5, right: 0)
    view.accessibilityIdentifier = fieldID
    view.accessibilityLabel = "Message"
    return view
  }

  func updateUIView(_ view: UITextView, context: Context) {
    let coordinator = context.coordinator
    coordinator.editor = self
    Task { @MainActor [weak view] in
      guard let view else { return }
      coordinator.synchronize(view)
    }
  }

  func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
    guard let width = proposal.width else { return nil }
    let height = uiView.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude)).height
    let line = uiView.font?.lineHeight ?? 21
    return CGSize(width: width, height: min(max(height, 34), line * 4 + 10))
  }

  private func paint(_ view: UITextView) {
    let history = view.undoManager
    history?.disableUndoRegistration()
    defer { history?.enableUndoRegistration() }
    let font = UIFont.preferredFont(forTextStyle: .body)
    let base: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor(ink)]
    let attributed = NSMutableAttributedString(string: text, attributes: base)
    for mention in mentions where mention.at >= 0 && mention.end > mention.at && mention.end <= attributed.length {
      attributed.addAttribute(.foregroundColor, value: UIColor(accent), range: mention.range)
      attributed.addAttribute(.backgroundColor, value: UIColor(accent).withAlphaComponent(0.13), range: mention.range)
    }
    view.textStorage.setAttributedString(attributed)
    let caret = NSMaxRange(selection) <= attributed.length ? selection : NSRange(location: attributed.length, length: 0)
    if view.selectedRange != caret { view.selectedRange = caret }
    view.typingAttributes = base
  }

  static func replace(text: Binding<String>, mentions: Binding<[ComposerMention]>, range: NSRange,
                      with replacement: String, inserting: ComposerMention? = nil) {
    let delta = replacement.utf16.count - range.length
    var updated = mentions.wrappedValue.filter { $0.end <= range.location || $0.at >= NSMaxRange(range) }
    for index in updated.indices where updated[index].at >= NSMaxRange(range) {
      updated[index].at += delta
      updated[index].end += delta
    }
    if let inserting { updated.append(inserting) }
    mentions.wrappedValue = updated.sorted { $0.at < $1.at }
    text.wrappedValue = (text.wrappedValue as NSString).replacingCharacters(in: range, with: replacement)
  }

  static func atomicRange(_ change: NSRange, mentions: [ComposerMention]) -> NSRange {
    mentions.reduce(change) { range, mention in
      mention.at < NSMaxRange(range) && range.location < mention.end ? NSUnionRange(range, mention.range) : range
    }
  }

  final class Coordinator: NSObject, UITextViewDelegate {
    var editor: ComposerTextView
    var updating = false
    private var renderedText = ""
    private var renderedMentions: [ComposerMention] = []

    init(_ editor: ComposerTextView) { self.editor = editor }

    func textViewDidBeginEditing(_ textView: UITextView) { editor.focus = true }
    func textViewDidEndEditing(_ textView: UITextView) { editor.focus = false }

    func textViewDidChange(_ textView: UITextView) {
      guard !updating else { return }
      let value = textView.text ?? ""
      if !editor.mentions.isEmpty && value != editor.text {
        let before = Array(editor.text.unicodeScalars)
        let after = Array(value.unicodeScalars)
        let prefix = zip(before, after).prefix(while: { $0.0 == $0.1 }).count
        let suffix = zip(before.dropFirst(prefix).reversed(), after.dropFirst(prefix).reversed())
          .prefix(while: { $0.0 == $0.1 }).count
        let start = String(String.UnicodeScalarView(before[..<prefix])).utf16.count
        let removed = String(String.UnicodeScalarView(before[prefix..<(before.count - suffix)])).utf16.count
        let change = NSRange(location: start, length: removed)
        let replacement = String(String.UnicodeScalarView(after[prefix..<(after.count - suffix)]))
        if editor.mentions.contains(where: { $0.at < NSMaxRange(change) && change.location < $0.end }) {
          apply(change, value: replacement, to: textView)
        } else {
          editor.selection = textView.selectedRange
          ComposerTextView.replace(text: editor.$text, mentions: editor.$mentions, range: change, with: replacement)
          renderedText = value
          renderedMentions = editor.mentions
        }
        return
      }
      editor.selection = textView.selectedRange
      editor.text = value
      renderedText = value
    }

    func textViewDidChangeSelection(_ textView: UITextView) {
      guard !updating, textView.text == editor.text else { return }
      let selection = textView.selectedRange
      let range = selection.length == 0 ? selection : ComposerTextView.atomicRange(selection, mentions: editor.mentions)
      if editor.selection != range { editor.selection = range }
      if selection != range {
        updating = true
        textView.selectedRange = range
        updating = false
      }
      if textView.typingAttributes[.backgroundColor] != nil {
        textView.typingAttributes = [.font: UIFont.preferredFont(forTextStyle: .body), .foregroundColor: UIColor(editor.ink)]
      }
    }

    func textView(_ view: UITextView, shouldChangeTextIn change: NSRange, replacementText value: String) -> Bool {
      !applyIfAtomic(change, value: value, to: view)
    }

    func applyIfAtomic(_ change: NSRange, value: String, to view: UITextView) -> Bool {
      guard !updating, change.location != NSNotFound, NSMaxRange(change) <= editor.text.utf16.count,
        editor.mentions.contains(where: { $0.at < NSMaxRange(change) && change.location < $0.end }) else { return false }
      apply(change, value: value, to: view)
      return true
    }

    private func apply(_ change: NSRange, value: String, to view: UITextView) {
      let range = ComposerTextView.atomicRange(change, mentions: editor.mentions)
      let previous = (editor.text, editor.mentions, editor.selection)
      ComposerTextView.replace(text: editor.$text, mentions: editor.$mentions, range: range, with: value)
      editor.selection = NSRange(location: range.location + value.utf16.count, length: 0)
      repaint(view)
      registerUndo(previous, in: view)
    }

    private func registerUndo(_ state: (String, [ComposerMention], NSRange), in view: UITextView) {
      guard let history = view.undoManager else { return }
      let open = history.groupingLevel == 0
      if open { history.beginUndoGrouping() }
      history.registerUndo(withTarget: self) { [weak view] coordinator in
        MainActor.assumeIsolated {
          guard let view else { return }
          let current = (coordinator.editor.text, coordinator.editor.mentions, coordinator.editor.selection)
          coordinator.editor.mentions = state.1
          coordinator.editor.text = state.0
          coordinator.editor.selection = state.2
          coordinator.repaint(view)
          coordinator.registerUndo(current, in: view)
        }
      }
      if open { history.endUndoGrouping() }
    }

    func synchronize(_ view: UITextView) {
      if view.markedTextRange == nil, renderedText != editor.text || renderedMentions != editor.mentions {
        view.undoManager?.removeAllActions()
        repaint(view)
      }
      guard view.window != nil, editor.focus != view.isFirstResponder else { return }
      if editor.focus { view.becomeFirstResponder() }
      else { view.resignFirstResponder() }
    }

    private func repaint(_ view: UITextView) {
      updating = true
      editor.paint(view)
      renderedText = editor.text
      renderedMentions = editor.mentions
      updating = false
    }
  }
}

private final class MentionEditor: UITextView {
  private let editHistory = UndoManager()
  override var undoManager: UndoManager? { editHistory }

  override func deleteBackward() {
    let selection = selectedRange
    if selection.location != NSNotFound, selection.length > 0 || selection.location > 0, markedTextRange == nil {
      let range = selection.length > 0 ? selection : (text as NSString).rangeOfComposedCharacterSequence(at: selection.location - 1)
      if (delegate as? ComposerTextView.Coordinator)?.applyIfAtomic(range, value: "", to: self) == true { return }
    }
    super.deleteBackward()
  }

  override func insertText(_ text: String) {
    if selectedRange.location != NSNotFound, markedTextRange == nil,
      (delegate as? ComposerTextView.Coordinator)?.applyIfAtomic(selectedRange, value: text, to: self) == true { return }
    super.insertText(text)
  }

  override func replace(_ range: UITextRange, withText text: String) {
    let start = offset(from: beginningOfDocument, to: range.start)
    let end = offset(from: beginningOfDocument, to: range.end)
    if start >= 0, end >= start, markedTextRange == nil,
      (delegate as? ComposerTextView.Coordinator)?.applyIfAtomic(NSRange(location: start, length: end - start), value: text, to: self) == true { return }
    super.replace(range, withText: text)
  }

  override func cut(_ sender: Any?) {
    guard selectedRange.length > 0 else { return }
    copy(sender)
    deleteBackward()
  }

}
