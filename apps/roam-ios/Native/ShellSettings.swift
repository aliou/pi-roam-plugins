import SwiftUI

struct ShellSettings: View {
  @Bindable var model: AppModel
  let colors: ShellTheme.Colors?
  let disconnected: Bool
  @State private var settings: RoamSettings?
  @State private var detail: Int?
  @State private var previewAppearance = "system"
  @State private var destination: Destination?
  @State private var failure: String?
  @State private var saving = false
  @State private var providers: ProviderSettingsSnapshot?
  @State private var machines: [RoamMachine]?
  @State private var plugins: PluginSettingsSnapshot?
  @ScaledMetric(relativeTo: .body) private var labelSize = 17.0
  @ScaledMetric(relativeTo: .body) private var valueSize = 16.0

  private enum Destination: String, Identifiable {
    case appearance = "Appearance"
    case detail = "Conversation detail"
    case archive = "Archive"
    case server = "Pi server"
    case notifications = "Notifications"
    case models = "Models"
    case machines = "Machines"
    case plugins = "Plugins"
    case machinePreview
    var id: String { rawValue }
  }

  private var canWrite: Bool {
    !saving && (SettingsPreview.requested || (!disconnected && model.status == "Connected"))
  }

  private let appearances = [("system", "System"), ("light", "Light"), ("dark", "Dark")]

  private var appearance: String? {
    SettingsPreview.requested ? previewAppearance : model.theme?.mode
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 7) {
        group("Your account") {
          if let account = settings?.account {
            settingsRow(account.name, icon: "person.crop.circle", value: account.owner ? "Owner" : nil, navigates: false)
            separator
          }
          route(.appearance, icon: "moon.fill", value: appearances.first { $0.0 == appearance }?.1)
          separator
          route(.detail, icon: "list.bullet.indent", value: detail.map { ConversationDetailChoices.options[$0 - 1].0 })
        }
        group("This Pi") {
          if let providers {
            let count = providers.providers.count
            route(.models, icon: "cpu", value: "\(count) \(count == 1 ? "provider" : "providers")")
            separator
          }
          if let machines {
            route(.machines, icon: "desktopcomputer", value: SettingsPreview.requested ? "3" : String(machines.count))
            separator
          }
          route(.plugins, icon: "puzzlepiece.extension", value: plugins?.badge)
          separator
          route(.archive, icon: "archivebox", value: settings.map { String($0.archive.count) })
          separator
          if !disconnected, let path = settings?.path, let base = URL(string: model.origin),
             let url = URL(string: path, relativeTo: base)?.absoluteURL {
            Link(destination: url) { webRow }
          } else {
            webRow
          }
        }
        group("This iPhone") {
          if model.notifications.state.visible || SettingsPreview.requested {
            route(.notifications, icon: "bell", value: SettingsPreview.requested
              ? "Most" : model.notifications.state.device?.level.title ?? "Off")
              .accessibilityIdentifier("notificationsSettings")
            separator
          }
          route(.server, icon: "link", value: SettingsPreview.requested
            ? "studio.example" : URL(string: model.origin)?.host)
          if !disconnected && model.hasToken || SettingsPreview.requested {
            separator
            Button(role: .destructive, action: { if !disconnected { model.signOut() } }) {
              settingsRow("Sign out", icon: "rectangle.portrait.and.arrow.right", destructive: true)
            }.disabled(disconnected)
          }
        }
        #if DEBUG
          if disconnected && !SettingsPreview.requested {
            row {
              LabeledContent("Status", value: "Disconnected")
                .accessibilityIdentifier("connectionStatus")
            }
          }
        #endif
        if let failure { Text(failure).font(.footnote) }
      }
      .padding(.horizontal, 16)
    }
    .buttonStyle(.plain)
    .navigationDestination(item: $destination) { screen in
      Group {
      if screen == .notifications {
        NotificationSettings(notifications: model.notifications, colors: colors)
      } else if screen == .machines {
        MachineSettingsList(machines: machines ?? [], model: model, colors: colors, webURL: settingsWebURL)
      } else if screen == .machinePreview {
        MachineSettingsDetail(machine: MachinePreview.atlas, model: model, colors: colors, webURL: settingsWebURL)
      } else if screen == .plugins {
        PluginSettingsView(model: model, colors: colors, snapshot: plugins) { plugins = $0 }
      } else if screen == .models, let providers {
        ProviderSettingsView(model: model, colors: colors, settings: providers, webPath: settings?.path) { self.providers = $0 }
      } else {
        VStack(spacing: 0) {
          SettingsHeader(title: screen.rawValue, parent: "Settings", colors: colors)
          ScrollView {
            VStack(spacing: 7) {
              switch screen {
              case .appearance: appearanceSettings
              case .detail: detailSettings
              case .archive: archiveSettings
              case .server: serverSettings
              case .notifications, .models, .machines, .machinePreview, .plugins: EmptyView()
              }
              if let failure { Text(failure).font(.footnote) }
            }
            .padding(.horizontal, 16)
          }
        }
        .buttonStyle(.plain)
        .toolbar(.hidden, for: .navigationBar)
      }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    }
    .task(id: [model.origin, String(model.authenticationGeneration), model.status]) {
      if SettingsPreview.requested {
        settings = SettingsPreview.content
        detail = 2
        providers = ProviderSettingsPreview.snapshot
        machines = MachinePreview.machines
        plugins = PluginPreview.snapshot
        if ProviderSettingsPreview.requested { destination = .models }
        if MachinePreview.requested { destination = .machinePreview }
        if PluginPreview.requested { destination = .plugins }
      } else {
        settings = nil
        detail = nil
        providers = nil
        machines = nil
        plugins = nil
        if !disconnected && model.status == "Connected" {
          await load()
          async let result = try? model.web?.providerSettings()
          async let found: [RoamMachine]? = try? model.web?.machineSettings("list")
          async let installed: PluginSettingsSnapshot? = try? model.web?.pluginSettings("list")
          let values = await (result, found, installed)
          if !Task.isCancelled { (providers, machines, plugins) = values }
        }
      }
    }
    .onChange(of: model.notificationNavigation) { destination = nil }
  }

  private var separator: some View { Divider().padding(.leading, 50) }

  private var settingsWebURL: URL? {
    if SettingsPreview.requested { return URL(string: "https://studio.example") }
    guard let path = settings?.path, let base = URL(string: model.origin) else { return nil }
    return URL(string: path, relativeTo: base)?.absoluteURL
  }

  private var webRow: some View {
    settingsRow("Everything else", icon: "globe", detail: "Opens Roam on the web")
  }

  private func route(_ screen: Destination, icon: String, value: String?) -> some View {
    Button { destination = screen } label: { settingsRow(screen.rawValue, icon: icon, value: value) }
  }

  private var appearanceSettings: some View {
    Group {
      group("Appearance") {
        ForEach(appearances, id: \.0) { key, title in
          option(title, selected: key == appearance) {
            if SettingsPreview.requested { previewAppearance = key }
            else { await model.setPreference("pi.chrome.theme", key) }
          }
          if key != "dark" { separator }
        }
      }
      if model.theme?.hasSenzu == true, let theme = model.theme {
        group("Senzu") {
          row {
            Picker("Light variant", selection: Binding(get: { theme.lightVariant }, set: { key in
              Task { await model.setPreference("ad.senzu.light-variant", key) }
            })) {
              ForEach(theme.lightOptions) { Text($0.name).tag($0.key) }
            }
          }
          separator
          row {
            Picker("Dark variant", selection: Binding(get: { theme.darkVariant }, set: { key in
              Task { await model.setPreference("ad.senzu.dark-variant", key) }
            })) {
              ForEach(theme.darkOptions) { Text($0.name).tag($0.key) }
            }
          }
        }
      }
    }.disabled(!canWrite)
  }

  private var detailSettings: some View {
    group("Default for all conversations") {
      ForEach(1...4, id: \.self) { level in
        option(ConversationDetailChoices.options[level - 1].0, selected: detail == level) {
          if SettingsPreview.requested { detail = level; return }
          guard let web = model.web else { return }
          await perform("Could not save your default.") {
            try await web.setPreference("pi.transcript.detail", String(level))
            detail = try await web.defaultDetail()
          }
        }
        if level != 4 { separator }
      }
    }.disabled(!canWrite)
  }

  private var archiveSettings: some View {
    group("Archived sessions") {
      if let sessions = settings?.archive {
        if sessions.isEmpty { row { Text("No archived sessions").foregroundStyle(.secondary) } }
        ForEach(sessions) { session in
          row {
            HStack {
              Text(session.name)
              Spacer()
              if session.canRestore {
                Button("Restore") { Task { await restore(session) } }
                  .disabled(!canWrite)
                  .accessibilityIdentifier("restore-\(session.id)")
              }
            }
          }
          if session.id != sessions.last?.id { separator }
        }
      } else if failure == nil {
        row { ProgressView() }
      }
    }
  }

  private var serverSettings: some View {
    group("Connection") {
      row { LabeledContent("Status", value: disconnected ? "Disconnected" : model.status) }
      if !disconnected {
        separator
        Button { model.changingOrigin = true } label: { row { Text("Change server") } }
        if model.hasToken {
          separator
          Button(action: model.reconnect) { row { Text("Reconnect") } }
        }
      }
    }
  }

  private func option(_ title: String, selected: Bool, action: @escaping () async -> Void) -> some View {
    Button { Task { await action() } } label: {
      row {
        HStack {
          Text(title)
          Spacer()
          if selected { Image(systemName: "checkmark").foregroundStyle(colors?[\.accent] ?? .accentColor) }
        }
      }
    }.accessibilityAddTraits(selected ? .isSelected : [])
  }

  private func restore(_ session: RoamSettings.ArchivedSession) async {
    if SettingsPreview.requested {
      settings?.archive.removeAll { $0.id == session.id }
      return
    }
    guard let web = model.web else { return }
    await perform("Could not restore this session.") {
      try await web.mutateRow(session.id, .restore, "")
      settings = try await web.settings()
    }
  }

  private func load() async {
    guard let web = model.web else { return }
    do {
      async let snapshot = web.settings()
      async let savedDetail = web.defaultDetail()
      let result = try await (snapshot, savedDetail)
      guard !Task.isCancelled else { return }
      settings = result.0
      detail = result.1
      failure = nil
    } catch {
      if !Task.isCancelled { failure = "Could not read settings." }
    }
  }

  private func perform(_ message: String, _ operation: () async throws -> Void) async {
    guard !saving else { return }
    saving = true
    failure = nil
    defer { saving = false }
    do { try await operation() }
    catch { failure = message }
  }

  private func settingsRow(_ title: String, icon: String, value: String? = nil, detail: String? = nil, destructive: Bool = false, navigates: Bool = true) -> some View {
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
      if !destructive && navigates {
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

  private func group<Content: View>(_ title: String, @ViewBuilder content: @escaping () -> Content) -> some View {
    SettingsGroup(title: title, colors: colors, content: content)
  }

  private func row<Content: View>(@ViewBuilder content: () -> Content) -> some View {
    content()
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .padding(.horizontal, 14)
      .contentShape(Rectangle())
  }

}
