import SwiftUI

#if DEBUG
struct ComposerGapMeasurement: ViewModifier {
  let id: String
  let keyboardTop: CGFloat?
  @State private var bottom: CGFloat = 0

  func body(content: Content) -> some View {
    content
      .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { bottom = $0 }
      .accessibilityElement(children: .contain)
      .accessibilityIdentifier(id)
      .accessibilityValue(keyboardTop.map { String(format: "%.1f", $0 - bottom) } ?? "")
  }
}
#endif
