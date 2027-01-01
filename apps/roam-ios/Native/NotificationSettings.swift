import SwiftUI

struct NotificationSettings: View {
  let notifications: Notifications
  let colors: ShellTheme.Colors?
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var phase

  private var secondary: Color { colors?[\.secondary] ?? .secondary }
  private var accent: Color { colors?[\.accent] ?? .accentColor }

  var body: some View {
    VStack(spacing: 0) {
      ZStack {
        Text("Notifications")
          .font(.headline)
          .padding(.horizontal, 14)
          .frame(height: 44)
          .shellControl(colors)
          .accessibilityAddTraits(.isHeader)
        Button(action: { dismiss() }) {
          Image(systemName: "chevron.left").font(.body.weight(.semibold))
            .frame(width: 44, height: 44)
            .shellControl(colors)
        }
        .accessibilityLabel("Back to Settings")
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .padding(.horizontal, 16)
      .frame(height: 54)
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          if notifications.denied { permissionNotice }
          if let device = notifications.state.device {
            levels(device)
            footer("Most is the default.")
            Text("Or choose").font(.footnote.weight(.semibold)).foregroundStyle(secondary)
              .frame(height: 34).padding(.leading, 4).padding(.top, 16)
              .accessibilityAddTraits(.isHeader)
            events(device)
            footer("Saved on your Pi, for this iPhone.")
            extras(device).padding(.top, 16)
          } else if notifications.state.configured && !notifications.denied {
            Button { Task { await notifications.enable() } } label: {
              row("Turn on notifications") { Image(systemName: "bell") }
            }
            .disabled(notifications.busy)
          } else if !notifications.denied {
            footer("Notification settings are unavailable.")
          }
          if let notice = notifications.notice {
            footer(notice).accessibilityIdentifier("notificationResult")
          }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
      }
    }
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
    .tint(accent)
    .buttonStyle(.plain)
    .toolbar(.hidden, for: .navigationBar)
    .task { await notifications.checkPermission() }
    .onChange(of: phase) { if phase == .active { Task { await notifications.checkPermission() } } }
  }

  private var permissionNotice: some View {
    group {
      VStack(alignment: .leading, spacing: 6) {
        Text("iOS isn’t allowing notifications for Roam.")
        Text("Allow notifications in iOS Settings, then return to Roam.").font(.footnote).foregroundStyle(secondary)
        if let url = URL(string: UIApplication.openNotificationSettingsURLString) {
          Link("Open iOS Settings", destination: url)
            .foregroundStyle(accent).frame(minHeight: 44)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 16)
      .padding(.top, 12)
    }
    .padding(.bottom, 12)
  }

  private func levels(_ device: PushDevice) -> some View {
    group {
      ForEach([PushLevel.all, .most, .needsYou, .off], id: \.self) { level in
        Button { Task { await notifications.choose(level) } } label: {
          row(level.title, detail: levelDetail(level)) {
            if level == device.level { Image(systemName: "checkmark").foregroundStyle(accent).accessibilityHidden(true) }
          }
        }
        .accessibilityIdentifier("notificationLevel.\(level.rawValue)")
        .accessibilityValue(level == device.level ? "Selected" : "")
        if level != .off { divider() }
      }
    }
    .disabled(notifications.busy)
  }

  private func events(_ device: PushDevice) -> some View {
    group {
      ForEach(PushEvent.allCases, id: \.self) { event in
        Toggle(isOn: Binding(get: { device.includes(event) }, set: { value in
          Task { await notifications.choose(event, enabled: value) }
        })) {
          HStack(spacing: 12) {
            Image(systemName: eventIcon(event)).frame(width: 26).foregroundStyle(secondary).accessibilityHidden(true)
            label(event.text.title, detail: event.text.detail)
          }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 58)
        if event != .stopped { divider(leading: 52) }
      }
    }
    .disabled(notifications.busy)
  }

  private func extras(_ device: PushDevice) -> some View {
    group {
      Toggle("Show the question", isOn: Binding(get: { device.previews }, set: { value in
        Task { await notifications.showQuestion(value) }
      }))
      .padding(.horizontal, 16).frame(minHeight: 52)
      divider()
      Button { Task { await notifications.sendTest() } } label: {
        row("Send a test") { Image(systemName: "bell").foregroundStyle(secondary).accessibilityHidden(true) }
      }
    }
    .disabled(notifications.busy)
  }

  private func row<Trailing: View>(_ title: String, detail: String? = nil, @ViewBuilder trailing: () -> Trailing) -> some View {
    HStack {
      label(title, detail: detail)
      Spacer(minLength: 0)
      trailing()
    }
    .padding(.horizontal, 16)
    .frame(minHeight: detail == nil ? 52 : 58)
    .contentShape(Rectangle())
  }

  private func label(_ title: String, detail: String?) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title).font(.body)
      if let detail { Text(detail).font(.footnote).foregroundStyle(secondary) }
    }
  }

  private func group<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
    VStack(spacing: 0, content: content)
      .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
  }

  private func footer(_ text: String) -> some View {
    Text(text).font(.footnote).foregroundStyle(secondary).padding(.horizontal, 16).padding(.top, 8)
  }

  private func divider(leading: CGFloat = 16) -> some View { Divider().padding(.leading, leading) }

  private func levelDetail(_ level: PushLevel) -> String? {
    switch level {
    case .all: "Everything below"
    case .most: "Done, needs you, blocked"
    case .needsYou: "Questions, sign-ins and other requests"
    case .off, .custom: nil
    }
  }

  private func eventIcon(_ event: PushEvent) -> String {
    switch event {
    case .done: "checkmark"
    case .needsYou: "questionmark.circle.fill"
    case .blocked: "exclamationmark.triangle.fill"
    case .stopped: "stop.circle.fill"
    }
  }
}
