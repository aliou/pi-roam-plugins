import SwiftUI

private enum ShellTab: String, CaseIterable, Identifiable {
  case sessions = "Sessions"
  case inbox = "Inbox"
  case artifacts = "Artifacts"
  case settings = "Settings"

  var id: Self { self }

  var icon: String {
    switch self {
    case .sessions: "bubble.left.and.bubble.right"
    case .inbox: "tray"
    case .artifacts: "square.stack"
    case .settings: "gearshape"
    }
  }
}

struct ShellView: View {
  @Bindable var model: AppModel
  let web: RoamWebController
  let disconnected: Bool
  @State private var sessionQuery = ""
  @State private var outlineTarget: String?
  @State private var tab = ShellTab.sessions
  @State private var conversation = false
  @State private var searching = false
  @State private var conversationHeaderHeight: CGFloat = 54
  @State private var conversationComposerHeight: CGFloat = 79
  @Environment(\.colorScheme) private var scheme
  @Environment(\.dynamicTypeSize) private var typeSize
  @ScaledMetric(relativeTo: .title2) private var titleSize = 28.0
  @ScaledMetric(relativeTo: .title3) private var emptyTitleSize = 20.0
  @ScaledMetric(relativeTo: .body) private var emptyBodySize = 16.0
  @FocusState private var composerFocused: Bool

  private var canvas: Color { colors?[\.canvas] ?? Color(uiColor: .systemBackground) }
  private var transcriptInteractive: Bool { conversation && !model.showingSessions }

  private var colors: ShellTheme.Colors? {
    (model.theme?.scheme ?? scheme) == .dark ? model.theme?.dark : model.theme?.light
  }

  private var recentSessions: [RoamSession] {
    #if DEBUG
      if disconnected {
        return [RoamSession(
          id: "conversation", name: "iPhone transcript design",
          touchedAt: Date.now.timeIntervalSince1970 * 1000, working: false, attention: "none"
        )]
      }
    #endif
    return model.sessions
  }

  var body: some View {
    NavigationStack { shell }
  }

  private var shell: some View {
    GeometryReader { geometry in
      ZStack(alignment: .leading) {
        ZStack {
          content
            .allowsHitTesting(transcriptInteractive)
            .accessibilityHidden(!transcriptInteractive)
          if !conversation {
            VStack(spacing: 0) {
              header
              Group {
                switch tab {
                case .sessions: sessions
                case .inbox: inbox
                case .artifacts: artifacts
                case .settings: ShellSettings(model: model, colors: colors, disconnected: disconnected)
                }
              }
              .frame(maxWidth: .infinity, maxHeight: .infinity)
              tabBar
            }
            .background(canvas.ignoresSafeArea())
          }
        }
        .contentShape(Rectangle())
        .accessibilityHidden(model.showingSessions)
        .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { drag in
          if drag.startLocation.x < 24, drag.translation.width > 48,
            drag.translation.width > abs(drag.translation.height) {
            openDrawer()
          }
        })

        if model.showingSessions {
          Button { model.showingSessions = false } label: {
            Color.black.opacity(0.42).ignoresSafeArea()
          }
          .buttonStyle(.plain)
          .accessibilityHidden(true)
          drawer.frame(width: min(338, geometry.size.width * 0.84))
            .transition(.move(edge: .leading))
        }
      }
      .animation(.easeInOut(duration: 0.2), value: model.showingSessions)
    }
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
    .tint(colors?[\.accent] ?? .accentColor)
    .toolbar(.hidden, for: .navigationBar)
    .toolbar {
      ToolbarItemGroup(placement: .keyboard) {
        Spacer()
        Button("Done") { composerFocused = false }
      }
    }
    .onChange(of: model.origin) {
      conversation = false
      tab = .sessions
    }
    .sheet(isPresented: $searching, onDismiss: { sessionQuery = "" }) {
      NavigationStack {
        sessions
          .searchable(text: $sessionQuery, prompt: "Search sessions")
          .navigationTitle("Search sessions")
          .toolbar { Button("Done") { searching = false } }
      }
      .presentationCornerRadius(20)
    }
  }

  private func openDrawer() {
    composerFocused = false
    model.showingSessions = true
  }

  private var header: some View {
    HStack(spacing: 12) {
      drawerButton
        .accessibilityIdentifier("sessionsButton")
      tabTitle.fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 0)
      if tab == .sessions { newSessionButton }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
  }

  private var drawerButton: some View {
    control("Open drawer", icon: "sidebar.left", action: openDrawer)
  }

  private var tabTitle: some View {
    Text(tab.rawValue).font(.system(size: titleSize, weight: .bold))
      .tracking(-0.015 * titleSize)
      .accessibilityAddTraits(.isHeader)
  }

  private var tabBar: some View {
    HStack(spacing: 12) {
      tabs
        .layoutPriority(1)
      control("Search sessions", icon: "magnifyingglass", radius: 16, size: 62, action: openSearch)
    }
    .padding(.horizontal, 21)
    .padding(.vertical, 6)
  }

  private var tabs: some View {
    Group {
      if typeSize.isAccessibilitySize {
        VStack(spacing: 4) {
          HStack(spacing: 4) {
            tabButton(.sessions)
            tabButton(.inbox)
          }
          HStack(spacing: 4) {
            tabButton(.artifacts)
            tabButton(.settings)
          }
        }
      } else {
        HStack(spacing: 4) {
          ForEach(ShellTab.allCases, content: tabButton)
        }
      }
    }
    .frame(maxWidth: .infinity)
    .padding(4)
    .background(colors?[\.raised] ?? .secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
  }

  private func tabButton(_ item: ShellTab) -> some View {
    Button {
      tab = item
      sessionQuery = ""
    } label: {
      VStack(spacing: 3) {
        Image(systemName: item.icon).font(.system(size: 19, weight: .semibold))
        Text(item.rawValue).font(.caption2.weight(.semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      }
      .frame(maxWidth: .infinity, minHeight: 46)
      .padding(.vertical, 4)
      .foregroundStyle(tab == item ? (colors?[\.accent] ?? .accentColor) : (colors?[\.text] ?? .primary))
      .background(tab == item ? (colors?[\.surface] ?? .secondary.opacity(0.12)) : .clear,
                  in: RoundedRectangle(cornerRadius: 12))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(item.rawValue)
    .accessibilityAddTraits(tab == item ? .isSelected : [])
    .accessibilityIdentifier("tab-\(item.rawValue)")
  }

  private func openSearch() {
    model.showingSessions = false
    sessionQuery = ""
    searching = true
  }

  private func control(_ title: String, icon: String, radius: CGFloat = 12, size: CGFloat = 44, fill: Color? = nil, ink: Color? = nil, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: icon)
        .font(.system(size: 20, weight: .medium))
        .frame(minWidth: size, minHeight: size)
        .foregroundStyle(ink ?? colors?[\.text] ?? .primary)
        .background(fill ?? colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: radius))
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title)
  }

  private var newSessionButton: some View {
    control("New session", icon: "square.and.pencil") {
      tab = .sessions
      model.showingSessions = false
      let origin = model.origin
      let previous = model.selectedSession
      Task {
        await model.create()
        if model.origin == origin, tab == .sessions, !model.selectedSession.isEmpty,
          model.selectedSession != previous { conversation = true }
      }
    }
    .disabled(model.creatingSession || !model.hasToken)
  }

  private var inbox: some View {
    ScrollView {
      VStack(spacing: 12) {
        Text("Requests aren’t in the app yet").font(.system(size: emptyTitleSize, weight: .semibold))
        if let url = URL(string: disconnected ? "https://pi.example" : model.origin), url.host != nil {
          Link(destination: url) {
            Text("Open Pi in browser")
              .padding(.horizontal, 12)
              .frame(minHeight: 44)
              .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
          }
          .disabled(disconnected)
        }
      }
      .multilineTextAlignment(.center)
      .padding(24)
      .frame(maxWidth: .infinity)
    }
  }

  private var artifacts: some View {
    GeometryReader { area in
      ScrollView {
        VStack(spacing: 8) {
          Image(systemName: "square.stack")
            .font(.system(size: 34))
            .frame(minHeight: 48)
            .padding(.bottom, 6)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
            .accessibilityHidden(true)
          Text("Nothing here yet").font(.system(size: emptyTitleSize, weight: .semibold))
          Text("Documents, boards and other things your sessions make will show up here.")
            .font(.system(size: emptyBodySize))
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, typeSize.isAccessibilitySize ? 24 : 48)
        .padding(.top, typeSize.isAccessibilitySize ? 24 : min(210, area.size.height * 0.3))
        .frame(maxWidth: .infinity)
      }
    }
  }

  private var drawer: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 12) {
        HStack {
          control("Close drawer", icon: "sidebar.left") { model.showingSessions = false }
          Button(action: openSearch) {
            Label("Search", systemImage: "magnifyingglass")
              .font(.subheadline)
              .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
              .padding(.horizontal, 12)
              .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
          }
          .buttonStyle(.plain)
          newSessionButton
        }
        drawerHeading("Recents")
        sessionRows(recentSessions)
      }
      .padding(16)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .background((colors?[\.surface] ?? Color(uiColor: .secondarySystemBackground)).ignoresSafeArea(edges: [.top, .bottom]))
    .accessibilityIdentifier("sessionDrawer")
    .accessibilityAction(.escape) { model.showingSessions = false }
  }

  private func drawerHeading(_ title: String) -> some View {
    Text(title).font(.subheadline.weight(.semibold))
      .foregroundStyle(colors?[\.secondary] ?? .secondary)
      .accessibilityAddTraits(.isHeader)
      .frame(minHeight: 34)
  }

  private var content: some View {
    ZStack {
      (colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea()
      RoamWebView(controller: web, interactive: transcriptInteractive)

      if conversation, model.selectedSession.isEmpty, model.status == "Connected" {
        colors?[\.canvas] ?? Color(uiColor: .systemBackground)
        ContentUnavailableView {
          Label("Choose a session", systemImage: "bubble.left.and.text.bubble.right")
        } description: {
          Text("Pick up an existing conversation or start a new one.")
        } actions: {
          Button("New session") { Task { await model.create() } }
            .buttonStyle(.borderedProminent)
          Button("Browse sessions") { model.showingSessions = true }
            .buttonStyle(.bordered)
        }
      }

      if conversation, model.creatingSession {
        Label("Creating session…", systemImage: "square.and.pencil")
          .font(.subheadline.weight(.medium))
          .padding(.horizontal, 18)
          .padding(.vertical, 14)
          .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
      }

      if conversation, !model.atBottom, !model.selectedSession.isEmpty {
        VStack {
          Spacer()
          HStack {
            Spacer()
            Button(action: model.scrollToLatest) {
              Image(systemName: "arrow.down")
                .font(.system(size: 16, weight: .semibold))
                .frame(width: 44, height: 44)
                .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                .overlay {
                  RoundedRectangle(cornerRadius: 12).strokeBorder(Color.primary.opacity(0.1))
                  if model.hasUnread {
                    Circle()
                      .fill(.blue)
                      .frame(width: 9, height: 9)
                      .overlay(Circle().stroke(.background, lineWidth: 2))
                      .offset(x: 15, y: -15)
                  }
                }
                .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
            }
            .accessibilityLabel("Jump to latest messages")
          }
        }
        .padding(14)
      }
    }
    .safeAreaInset(edge: .top, spacing: 0) {
      if conversation {
        conversationHeader
          .accessibilityHidden(!transcriptInteractive)
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { conversationHeaderHeight = $0 }
      } else {
        Color.clear.frame(height: conversationHeaderHeight).accessibilityHidden(true)
      }
    }
    .safeAreaInset(edge: .bottom, spacing: 0) {
      if conversation {
        conversationComposer
          .accessibilityHidden(!transcriptInteractive)
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { conversationComposerHeight = $0 }
      } else {
        Color.clear.frame(height: conversationComposerHeight).accessibilityHidden(true)
      }
    }
    .sheet(isPresented: $model.showingOutline, onDismiss: {
      if let outlineTarget { model.scrollToMessage(outlineTarget) }
      outlineTarget = nil
    }) {
      TranscriptOutlineView(messages: model.messages) { outlineTarget = $0 }
        .presentationCornerRadius(20)
    }
  }

  private var conversationComposer: some View {
      VStack(spacing: 0) {
        if let error = model.error {
          Label(error, systemImage: "exclamationmark.triangle.fill")
            .font(.footnote)
            .lineLimit(3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .foregroundStyle(.orange)
            .onTapGesture { openSettings() }
        }
        Divider()
        HStack(spacing: 10) {
          TextField("Message", text: $model.draft, axis: .vertical)
            .lineLimit(1...4)
            .textFieldStyle(.plain)
            .padding(.horizontal, 8)
            .frame(minHeight: 44)
            .background(canvas, in: RoundedRectangle(cornerRadius: 12))
            .focused($composerFocused)
            .onSubmit { Task { await model.submit() } }
          if model.sending {
            ProgressView().frame(width: 44, height: 44)
          } else if model.working {
            control("Stop", icon: "stop.fill", radius: 9, fill: colors?[\.text] ?? .primary, ink: canvas) {
              Task { await model.abort() }
            }
          } else {
            control("Send", icon: "arrow.up", radius: 9, fill: colors?[\.text] ?? .primary, ink: canvas) {
              Task { await model.submit() }
            }
              .disabled(disconnected || model.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || model.selectedSession.isEmpty)
          }
        }
        .padding(8)
        .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
        .overlay {
          RoundedRectangle(cornerRadius: 14, style: .continuous)
            .stroke(Color.primary.opacity(0.08))
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
      }
  }

  private var conversationHeader: some View {
    HStack(spacing: 6) {
      control("Back to Sessions", icon: "chevron.left") {
        composerFocused = false
        conversation = false
      }
      drawerButton
        .accessibilityIdentifier("conversationDrawerButton")
      VStack(spacing: 2) {
        Text(selectedName).font(.headline).lineLimit(typeSize.isAccessibilitySize ? nil : 2).accessibilityAddTraits(.isHeader)
        if disconnected {
          Text("Preview").font(.caption2).foregroundStyle(.secondary)
            #if DEBUG
              .accessibilityValue(model.previewPulse)
              .accessibilityIdentifier("previewPulse")
            #endif
        } else if model.working {
          ProgressView("Working").controlSize(.mini).font(.caption2)
        } else if model.status != "Connected" {
          Text(model.status).font(.caption2).foregroundStyle(.secondary)
        }
      }
      .frame(maxWidth: .infinity)
      Menu {
        Button("Outline", systemImage: "list.bullet.indent") { model.showingOutline = true }
          .disabled(!model.messages.contains { $0.role == "user" })
        Button("Jump to latest", systemImage: "arrow.down", action: model.scrollToLatest)
          .disabled(model.atBottom)
        Button("Reconnect", systemImage: "arrow.clockwise", action: model.reconnect)
          .disabled(disconnected)
        Button("Open Pi in browser", systemImage: "safari") {
          if let url = URL(string: model.origin) { UIApplication.shared.open(url) }
        }
        .disabled(disconnected)
        Button("Settings", systemImage: "gearshape", action: openSettings)
        Button("Sign out", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive, action: model.signOut)
          .disabled(disconnected)
      } label: {
        Image(systemName: "ellipsis")
          .frame(minWidth: 44, minHeight: 44)
          .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("More")
      .accessibilityIdentifier("settingsButton")
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 5)
    .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
  }

  private func openSettings() {
    composerFocused = false
    conversation = false
    tab = .settings
  }

  private var sessions: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        drawerHeading("Recents")
        if model.creatingSession {
          ProgressView("Creating session…")
        }
        if sessionResults.isEmpty {
          ContentUnavailableView(
            sessionQuery.isEmpty ? "No sessions" : "No matching sessions",
            systemImage: "bubble.left"
          )
        } else {
          sessionRows(sessionResults)
        }
      }
      .padding(.horizontal, 16)
    }
  }

  private func sessionRows(_ sessions: [RoamSession]) -> some View {
    ForEach(sessions) { session in
      Button {
        searching = false
        model.showingSessions = false
        tab = .sessions
        if disconnected || session.id == model.selectedSession {
          if disconnected { model.selectedSession = session.id }
          conversation = true
        } else {
          let origin = model.origin
          Task {
            await model.select(session)
            if model.origin == origin, tab == .sessions, model.selectedSession == session.id {
              conversation = true
            }
          }
        }
      } label: {
        SessionRow(session: session, selected: session.id == model.selectedSession, colors: colors)
          .frame(minHeight: 63)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 12)
          .background(session.id == model.selectedSession ? (colors?[\.raised] ?? .secondary.opacity(0.12)) : .clear,
                      in: RoundedRectangle(cornerRadius: 12))
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
    }
  }

  private var selectedName: String {
    recentSessions.first { $0.id == model.selectedSession }?.name ?? "Roam"
  }

  private var sessionResults: [RoamSession] {
    guard !sessionQuery.isEmpty else { return recentSessions }
    return recentSessions.filter { $0.name.localizedCaseInsensitiveContains(sessionQuery) }
  }
}
