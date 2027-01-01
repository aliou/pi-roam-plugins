import SwiftUI

struct RoamBottomSheet<Content: View>: View {
  @Environment(\.dismiss) private var dismiss
  @GestureState private var dragOffset: CGFloat = 0
  let colors: ShellTheme.Colors?
  let title: String
  let handleID: String
  let locked: Bool
  var height: CGFloat? = nil
  var radius: CGFloat = 38
  @ViewBuilder let content: () -> Content

  var body: some View {
    GeometryReader { area in
      ZStack(alignment: .bottom) {
        Color.black.opacity(0.35).ignoresSafeArea()
          .onTapGesture(perform: close)
          .accessibilityHidden(true)
        VStack(spacing: 0) {
          Capsule().fill((colors?[\.secondary] ?? .secondary).opacity(0.55))
            .frame(width: 36, height: 5)
            .frame(maxWidth: .infinity, minHeight: 16)
            .contentShape(Rectangle())
            .gesture(DragGesture(coordinateSpace: .global).updating($dragOffset) { value, offset, _ in
              if !locked { offset = max(0, value.translation.height) }
            }.onEnded { value in
              if value.translation.height > 55 { close() }
            })
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Dismiss \(title)")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { close() }
            .accessibilityIdentifier(handleID)
          content()
        }
        .frame(height: height.map { min($0, area.size.height) })
        .background {
          UnevenRoundedRectangle(topLeadingRadius: radius, topTrailingRadius: radius)
            .fill(colors?[\.surface] ?? Color(uiColor: .secondarySystemBackground))
            .ignoresSafeArea(edges: .bottom)
        }
        .offset(y: dragOffset)
        .animation(.easeOut(duration: 0.18), value: dragOffset == 0)
      }
    }
    .presentationBackground(.clear)
    .accessibilityAction(.escape) { close() }
  }

  private func close() {
    if !locked { dismiss() }
  }
}
