import SwiftUI

struct ShellSettings: View {
  @Bindable var model: AppModel
  let colors: ShellTheme.Colors?
  let disconnected: Bool

  var body: some View {
    ScrollView {
      VStack(spacing: 12) {
        appearanceSettings
        group("Pi Roam") {
          Button { model.changingOrigin = true } label: {
            row { LabeledContent("Pi server", value: disconnected ? "pi.example" : URL(string: model.origin)?.host ?? model.origin) }
          }
          .disabled(disconnected)
        }
        group("Connection") {
          row {
            LabeledContent("Status", value: disconnected ? "Disconnected" : model.status)
              #if DEBUG
                .accessibilityValue(disconnected ? model.previewPulse : "")
                .accessibilityIdentifier("connectionStatus")
              #endif
          }
          if let url = URL(string: model.origin), !disconnected {
            Divider()
            Link(destination: url) { row { Text("Open Pi in browser") } }
          }
          if model.hasToken, !disconnected {
            Divider()
            Button(action: model.reconnect) { row { Text("Reconnect") } }
            Divider()
            Button(role: .destructive, action: model.signOut) {
              row { Text("Sign out").foregroundStyle(colors?[\.negative] ?? .red) }
            }
          }
        }
      }
      .padding(.horizontal, 16)
    }
    .buttonStyle(.plain)
  }

  @ViewBuilder
  private var appearanceSettings: some View {
    if let theme = model.theme {
      group("Your account") {
        choice("Appearance", selection: preference("pi.chrome.theme", value: theme.mode)) {
          Text("System").tag("system")
          Text("Light").tag("light")
          Text("Dark").tag("dark")
        }
        if theme.hasSenzu {
          Divider()
          choice("Light variant", selection: preference("ad.senzu.light-variant", value: theme.lightVariant)) {
            ForEach(theme.lightOptions) { Text($0.name).tag($0.key) }
          }
          Divider()
          choice("Dark variant", selection: preference("ad.senzu.dark-variant", value: theme.darkVariant)) {
            ForEach(theme.darkOptions) { Text($0.name).tag($0.key) }
          }
        }
      }
      .disabled(model.status != "Connected" || disconnected)
    }
  }

  private func choice<Options: View>(_ title: String, selection: Binding<String>, @ViewBuilder options: () -> Options) -> some View {
    row {
      LabeledContent(title) {
        Picker(title, selection: selection, content: options)
          .labelsHidden()
          .accessibilityLabel(title)
      }
    }
  }

  private func group<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title).font(.subheadline.weight(.semibold))
        .foregroundStyle(colors?[\.secondary] ?? .secondary)
        .accessibilityAddTraits(.isHeader)
      VStack(spacing: 0, content: content)
        .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
    }
  }

  private func row<Content: View>(@ViewBuilder content: () -> Content) -> some View {
    content()
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .padding(.horizontal, 14)
      .contentShape(Rectangle())
  }

  private func preference(_ key: String, value: String) -> Binding<String> {
    Binding(get: { value }, set: { next in Task { await model.setPreference(key, next) } })
  }
}
