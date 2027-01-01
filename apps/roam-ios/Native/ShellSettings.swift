import SwiftUI

struct ShellSettings: View {
  @Bindable var model: AppModel
  let colors: ShellTheme.Colors?
  let disconnected: Bool
  @State private var showingNotifications = false
  @ScaledMetric(relativeTo: .body) private var labelSize = 17.0
  @ScaledMetric(relativeTo: .body) private var valueSize = 16.0

  var body: some View {
    ScrollView {
      VStack(spacing: 7) {
        #if DEBUG
          if disconnected && ProcessInfo.processInfo.arguments.contains("--design-preview") {
            designGroups
          } else {
            settingsGroups
          }
        #else
          settingsGroups
        #endif
      }
      .padding(.horizontal, 16)
    }
    .buttonStyle(.plain)
    .navigationDestination(isPresented: $showingNotifications) {
      NotificationSettings(notifications: model.notifications, colors: colors)
    }
    .onChange(of: model.notificationNavigation) { showingNotifications = false }
  }

  @ViewBuilder
  private var settingsGroups: some View {
        appearanceSettings
        group("This iPhone") {
          if model.notifications.state.visible {
            Button { showingNotifications = true } label: {
              settingsRow("Notifications", icon: "bell", value: model.notifications.state.device?.level.title ?? "Off")
            }
            .accessibilityIdentifier("notificationsSettings")
            Divider().padding(.leading, 50)
          }
          Button { model.changingOrigin = true } label: {
            settingsRow("Pi server", icon: "link", value: disconnected ? "pi.example" : URL(string: model.origin)?.host ?? model.origin)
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
              settingsRow("Sign out", icon: "rectangle.portrait.and.arrow.right", destructive: true)
            }
          }
        }
  }

  #if DEBUG
    @ViewBuilder
    private var designGroups: some View {
      group("Your account") {
        settingsRow("Aliou", icon: "person.crop.circle", value: "Owner")
        Divider().padding(.leading, 50)
        settingsRow("Appearance", icon: "moon.fill", value: "System")
        Divider().padding(.leading, 50)
        settingsRow("Conversation detail", icon: "list.bullet.indent", value: "Standard")
      }
      group("This Pi") {
        settingsRow("Models", icon: "cpu", value: "1 provider")
        Divider().padding(.leading, 50)
        settingsRow("Machines", icon: "desktopcomputer", value: "3")
        Divider().padding(.leading, 50)
        settingsRow("Plugins", icon: "puzzlepiece.extension", value: "1 update")
        Divider().padding(.leading, 50)
        settingsRow("Archive", icon: "archivebox", value: "6")
        Divider().padding(.leading, 50)
        settingsRow("Everything else", icon: "globe", detail: "Opens Roam on the web")
      }
      group("This iPhone") {
        if model.notifications.state.visible {
          Button { showingNotifications = true } label: {
            settingsRow("Notifications", icon: "bell", value: model.notifications.state.device?.level.title ?? "Off")
          }
          .accessibilityIdentifier("notificationsSettings")
          Divider().padding(.leading, 50)
        }
        settingsRow("Pi server", icon: "link", value: "studio.example")
        Divider().padding(.leading, 50)
        settingsRow("Sign out", icon: "rectangle.portrait.and.arrow.right", destructive: true)
      }
    }
  #endif

  private func settingsRow(_ title: String, icon: String, value: String? = nil, detail: String? = nil, destructive: Bool = false) -> some View {
    let secondary = colors?[\.secondary] ?? .secondary
    return HStack(spacing: 12) {
      Image(systemName: icon).font(.system(size: 18, weight: .medium))
        .frame(width: 26)
        .foregroundStyle(destructive ? colors?[\.negative] ?? .red : secondary)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.system(size: labelSize)).tracking(-0.02 * labelSize)
        if let detail { Text(detail).font(.subheadline).foregroundStyle(secondary) }
      }
      Spacer(minLength: 0)
      if let value { Text(value).font(.system(size: valueSize)).foregroundStyle(secondary) }
      if !destructive {
        Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold))
          .foregroundStyle(secondary)
          .accessibilityHidden(true)
      }
    }
    .foregroundStyle(destructive ? colors?[\.negative] ?? .red : colors?[\.text] ?? .primary)
    .padding(.horizontal, 14)
    .frame(minHeight: detail == nil ? 52 : 58)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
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
    VStack(alignment: .leading, spacing: 0) {
      Text(title).font(.footnote.weight(.semibold))
        .foregroundStyle(colors?[\.secondary] ?? .secondary)
        .padding(.leading, 4)
        .frame(minHeight: 34)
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
