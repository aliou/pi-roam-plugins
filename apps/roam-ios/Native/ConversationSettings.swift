import SwiftUI

enum ConversationDetailChoices {
  static let options = [
    ("Answers only", "One line per turn"),
    ("Standard", "One line between answers"),
    ("With thinking", "Adds thinking, closed"),
    ("Every step", "Each command and edit in the chat")
  ]
}

struct ConversationSettings: View {
  @Environment(\.dismiss) private var dismiss
  let colors: ShellTheme.Colors?
  let level: Int
  let defaultLevel: Int
  let change: (Int) -> Void
  let useForAll: (Int) async throws -> Void
  @State private var saving = false
  @State private var failure = false
  @ScaledMetric(relativeTo: .footnote) private var detailSize = 14.0
  @ScaledMetric(relativeTo: .body) private var sheetHeight = 420.0
  private let choices = ConversationDetailChoices.options

  var body: some View {
    RoamBottomSheet(colors: colors, title: "conversation settings", handleID: "conversationSettingsHandle", locked: saving, height: sheetHeight) {
      settings
    }
  }

  private var settings: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        ZStack(alignment: .leading) {
          VStack(spacing: 2) {
            Text("Conversation settings").font(.headline)
            Text("Detail level").font(.footnote).foregroundStyle(.secondary)
          }
          .frame(maxWidth: .infinity)
          Button("Close", systemImage: "xmark") { dismiss() }.labelStyle(.iconOnly)
            .frame(width: 44, height: 44)
            .shellControl(colors)
            .buttonStyle(.plain)
        }
        VStack(spacing: 0) {
          ForEach(1...4, id: \.self) { choice in
            Button { change(choice) } label: {
              HStack {
                VStack(alignment: .leading, spacing: 3) {
                  Text(choices[choice - 1].0)
                  Text(choices[choice - 1].1 + (defaultLevel == choice ? " · your default" : ""))
                    .font(.system(size: detailSize)).foregroundStyle(colors?[\.secondary] ?? .secondary)
                }
                Spacer()
                if level == choice { Image(systemName: "checkmark").foregroundStyle(colors?[\.accent] ?? .accentColor) }
              }
              .padding(.horizontal, 16).padding(.vertical, 9)
              .frame(minHeight: 58).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(level == choice ? .isSelected : [])
            .accessibilityIdentifier("conversationDetail-\(choice)")
            if choice < 4 { Divider().padding(.leading, 12) }
          }
        }
        .background(colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        Text("The four levels are Roam’s own. Steps always open in a sheet when you tap a run.")
          .font(.footnote).foregroundStyle(colors?[\.secondary] ?? .secondary)
          .padding(.horizontal, 16)
        Button("Use for all conversations") {
          let selected = level
          saving = true
          failure = false
          Task {
            defer { saving = false }
            do { try await useForAll(selected) }
            catch { failure = true }
          }
        }
        .buttonStyle(.plain)
        .foregroundStyle(colors?[\.accent] ?? .accentColor)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .padding(.horizontal, 16)
        .background(colors?[\.raised] ?? .secondary.opacity(0.15), in: RoundedRectangle(cornerRadius: 14))
        if failure { Text("Could not save your default. The existing default is unchanged.").font(.footnote) }
      }
      .disabled(saving)
      .padding(.horizontal, 16)
      .padding(.bottom, 16)
    }
    .foregroundStyle(colors?[\.text] ?? .primary)
  }
}
