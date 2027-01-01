import SwiftUI

struct SessionRow: View {
  let session: RoamSession
  let selected: Bool
  let colors: ShellTheme.Colors?
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    HStack(alignment: .center, spacing: 12) {
      VStack(alignment: .leading, spacing: 6) {
        Text(session.name)
          .font(.subheadline.weight(.medium))
          .foregroundStyle(colors?[\.text] ?? .primary)
          .lineLimit(typeSize.isAccessibilitySize ? nil : 2)
          .multilineTextAlignment(.leading)
        HStack(spacing: 5) {
          if session.attention == "needs-you" {
            Image(systemName: "exclamationmark.circle.fill")
              .foregroundStyle(colors?[\.warning] ?? .orange)
            Text("Needs your attention")
              .foregroundStyle(colors?[\.warning] ?? .orange)
          } else if session.attention == "failed" {
            Image(systemName: "exclamationmark.circle.fill")
              .foregroundStyle(colors?[\.negative] ?? .red)
            Text("Failed")
              .foregroundStyle(colors?[\.negative] ?? .red)
          } else if session.working {
            Circle()
              .fill(colors?[\.information] ?? .blue)
              .frame(width: 5, height: 5)
            Text("Working")
              .foregroundStyle(colors?[\.secondary] ?? .secondary)
          } else {
            Text(Date(timeIntervalSince1970: session.touchedAt / 1000), format: .relative(presentation: .named))
              .foregroundStyle(colors?[\.secondary] ?? .secondary)
          }
        }
        .font(.caption)
      }
      Spacer(minLength: 8)
      if session.working {
        ProgressView().controlSize(.mini)
      }
      if selected {
        Image(systemName: "checkmark")
          .font(.footnote.weight(.semibold))
          .foregroundStyle(.tint)
          .accessibilityLabel("Selected")
      }
    }
    .contentShape(Rectangle())
  }
}
