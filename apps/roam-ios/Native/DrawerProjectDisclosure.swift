import SwiftUI

struct DrawerProjectDisclosure<Content: View>: View {
  let name: String
  let isExpanded: Bool
  let secondary: Color
  let toggle: () -> Void
  let interaction: RoamRowInteraction
  @ViewBuilder let content: () -> Content

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Button(action: toggle) {
        HStack(spacing: 8) {
          Image(systemName: isExpanded ? "chevron.down" : "chevron.right")
            .font(.system(size: 11, weight: .semibold)).foregroundStyle(secondary).accessibilityHidden(true)
            .frame(width: 12)
          Text(name).font(.body.weight(.semibold)).frame(minHeight: 44)
          Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityValue(isExpanded ? "Expanded" : "Collapsed")
      .modifier(interaction)
      if isExpanded { content() }
    }
  }
}
