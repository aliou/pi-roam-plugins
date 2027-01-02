import SwiftUI

enum ShellTab: String, CaseIterable, Identifiable {
  case sessions = "Sessions"
  case inbox = "Inbox"
  case artifacts = "Artifacts"
  case settings = "Settings"
  case search = "Search"

  var id: Self { self }

  var icon: String {
    switch self {
    case .sessions: "bubble.left"
    case .inbox: "tray"
    case .artifacts: "square.stack.3d.up"
    case .settings: "gearshape"
    case .search: "magnifyingglass"
    }
  }
}

enum ShellRoute: Hashable {
  case project(String)
  case conversation
}

struct ShellView: View {
  @Bindable var model: AppModel
  let web: RoamWebController
  let disconnected: Bool
  @State var outlineTarget: String?
  @State private var inboxSessionToOpen: InboxRow?
  @State var tab: ShellTab = {
    #if DEBUG
      if InboxState.previewRequested { return .inbox }
      if SettingsPreview.requested { return .settings }
    #endif
    return .sessions
  }()
  @State var conversationTab: ShellTab? = ChangesPreview.views ? .sessions : nil
  @State var searchedSessionTitle: String?
  @State var searchProjectID: String?
  @State var openProject: RoamProject?
  @State var keyboardVisible = false
  @State var showingConversationSettings = false
  @State var conversationDetail = 2
  @State var startMentions: [String: [ComposerMention]] = [:]
  @State private var defaultDetail = 2
  @State private var keyboardTop: CGFloat?
  @State var rowActions = RoamRowActions()
  @Environment(\.scenePhase) var scenePhase
  @State var sessionNavigation = 0
  @State var startDrafts: [String: String] = [:]
  @State var creatingProject = false
  @Environment(\.colorScheme) private var scheme
  @State var composerFocused = false
  @State var helperComposerFocused = false
  @State private var openedThing: RoamThingTarget?
  @State var projectComposerFocused = false

  var conversation: Bool {
    get { conversationTab == tab }
    nonmutating set {
      if newValue { conversationTab = tab } else if conversationTab == tab { conversationTab = nil }
    }
  }

  private func path(_ item: ShellTab) -> Binding<[ShellRoute]> {
    Binding(get: {
      let project = item == .sessions ? openProject.map { ShellRoute.project($0.id) } : nil
      return [project, conversationTab == item ? .conversation : nil].compactMap { $0 }
    }, set: { routes in
      if conversationTab == item, !routes.contains(.conversation) { conversationTab = nil }
      if item == .sessions, routes.isEmpty { openProject = nil }
    })
  }

  var canvas: Color { colors?[\.canvas] ?? Color(uiColor: .systemBackground) }
  var rowConnection: String {
    disconnected ? "Connected" : model.status
  }
  var shownSession: String { conversation ? model.selectedSession : "" }
  private var notificationSession: String? {
    guard (disconnected || (model.hasToken && model.status == "Connected")), transcriptInteractive, openProject == nil,
      !showingConversationSettings, !model.showingOutline, !model.changingOrigin,
      model.runSteps == nil else { return nil }
    return shownSession.isEmpty ? nil : shownSession
  }
  var canOpenSession: Bool {
    #if DEBUG
      return !disconnected || model.previewReady
    #else
      return true
    #endif
  }
  var creationPreview: Bool {
    #if DEBUG
      disconnected && (ProcessInfo.processInfo.arguments.contains("--creation-preview") || ModelPickerPreview.flowRequested || SessionPlacePreview.flow)
    #else
      false
    #endif
  }

  var colors: ShellTheme.Colors? {
    (model.theme?.scheme ?? scheme) == .dark ? model.theme?.dark : model.theme?.light
  }

  private var modelProject: String? { tab == .sessions && !conversation ? openProject?.id ?? model.startProject : nil }
  var body: some View {
    shellContent
      .task(id: helpersObservationKey) {
        await model.subagents.observe(web, session: shownSession, mode: helpersMode)
      }
      .sheet(isPresented: Binding(get: { model.subagents.showing }, set: { model.subagents.showing = $0 })) {
        subagentsSheet
      }
      .sheet(item: $openedThing) { ThingViewer(target: $0, origin: model.origin, theme: model.theme, web: web) }
      .sheet(item: Binding(get: { rowActions.thingsTarget }, set: { rowActions.thingsTarget = $0 })) { target in
        RoamThingsSheet(workspace: target.id, origin: model.origin, theme: model.theme, web: web)
      }
      .onChange(of: model.subagents.showing) {
        composerFocused = false
        helperComposerFocused = false
      }
  }

  private var tabs: some View {
    TabView(selection: $tab) {
      Tab(ShellTab.sessions.rawValue, systemImage: ShellTab.sessions.icon, value: ShellTab.sessions) {
        stack(.sessions) { sessions }
      }
      Tab(ShellTab.inbox.rawValue, systemImage: ShellTab.inbox.icon, value: ShellTab.inbox) {
        stack(.inbox) { inbox }
      }
      .badge(model.inbox.waiting.count)
      Tab(ShellTab.artifacts.rawValue, systemImage: ShellTab.artifacts.icon, value: ShellTab.artifacts) {
        stack(.artifacts) { artifacts }
      }
      Tab(ShellTab.settings.rawValue, systemImage: ShellTab.settings.icon, value: ShellTab.settings) {
        stack(.settings) { ShellSettings(model: model, colors: colors, disconnected: disconnected) }
      }
      Tab(value: ShellTab.search, role: .search) {
        stack(.search) { search }
      }
    }
    .background { RoamWebView(controller: web, interactive: false).frame(width: 1, height: 1) }
  }

  private var shellContent: some View {
    presentedTabs
    .modifier(RoamRowPrompts(actions: rowActions, rename: { target, name in
      runRow(.rename, target, value: name)
    }, delete: { runRow(.delete, $0) }))
    .environment(\.rowConnection, rowConnection)
    .environment(\.rowColors, colors)
    .fullScreenCover(isPresented: $creatingProject) {
      ProjectCreateView(machines: model.places.creationMachines, web: web, colors: colors) { project, _, _ in
        #if DEBUG
          if disconnected { model.projects.append(project) }
        #endif
        creatingProject = false
        showProject(project)
      }
    }
    .task(id: archiveTimerKey) {
      guard let archive = rowActions.archive, scenePhase == .active,
        model.status != "Reconnecting…", !rowActions.undoFailed else { return }
      do { try await Task.sleep(for: .seconds(6)) } catch { return }
      guard rowActions.archive?.target.id == archive.target.id else { return }
      rowActions.finishArchive(model: model)
    }
    .task(id: [conversationDetailKey, shownSession, rowConnection]) {
      guard !shownSession.isEmpty, rowConnection == "Connected" else { return }
      let key = conversationDetailKey
      let fallback = (try? await web.defaultDetail()) ?? 2
      guard !Task.isCancelled, key == conversationDetailKey else { return }
      defaultDetail = fallback
      let saved = UserDefaults.standard.integer(forKey: key)
      conversationDetail = (1...4).contains(saved) ? saved : fallback
    }
    .task(id: [model.origin, rowConnection, modelProject]) {
      guard rowConnection == "Connected" else { return }
      await model.showStartModel(modelProject)
    }
    #if DEBUG
      .task(id: model.previewReady) {
        if model.previewReady, BoardPreview.requested {
          openProject = projects.first { $0.id == "webshop" }
          return
        }
        guard model.previewReady, ChangesPreview.views || SubagentsPreview.requested else { return }
        conversation = true
        if ChangesPreview.shelf {
          let preview = model.changes.preview
          await model.changes.load(showPatch: false) { command, value in preview.response(command, value) }
        }
      }
      .task {
        if SessionPlacePreview.grows {
          startDrafts["\(model.origin)\n"] = SessionPlacePreview.draft
          composerFocused = true
        }
      }
    #endif
  }

  private var presentedTabs: some View {
    observedTabs
    .fullScreenCover(isPresented: Binding(get: { model.inboxInteraction.selected != nil }, set: { showing in
      if !showing { model.inboxInteraction.selected = nil }
    }), onDismiss: {
      guard let row = inboxSessionToOpen else { return }
      inboxSessionToOpen = nil
      openInboxSession(row)
    }) {
      if let row = model.inboxInteraction.selected {
        InboxRequestSheet(row: row, interaction: model.inboxInteraction, colors: colors, sessions: inboxSessions,
          answer: { text in Task { await model.answerInbox(row, text: text) } }, openSession: {
            inboxSessionToOpen = row
            model.inboxInteraction.selected = nil
          }, decline: { model.scheduleInboxDecline(row) }, webURL: inboxWebURL(row))
      }
    }
    .fullScreenCover(isPresented: $showingConversationSettings) {
      ConversationSettings(colors: colors, level: conversationDetail, defaultLevel: defaultDetail, change: { value in
        conversationDetail = value
        UserDefaults.standard.set(value, forKey: conversationDetailKey)
      }, useForAll: { value in
        let key = conversationDetailKey
        try await web.setPreference("pi.transcript.detail", String(value))
        UserDefaults.standard.removeObject(forKey: key)
        guard key == conversationDetailKey else { return }
        defaultDetail = value
      })
    }
  }

  private var observedTabs: some View {
    tabs
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
    .tint(colors?[\.accent] ?? .accentColor)
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardVisible = true }
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillChangeFrameNotification)) { notification in
      keyboardTop = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect)?.minY
    }
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidHideNotification)) { _ in keyboardVisible = false }
    .onChange(of: model.origin) {
      conversationTab = nil
      tab = .sessions
      searchProjectID = nil
      openProject = nil
    }
    .onChange(of: model.authenticationGeneration) {
      model.subagents.reset()
      openProject = nil
      model.startProject = ""
      model.startMachine = nil
      model.places = SessionPlaces()
      creatingProject = false
      startDrafts = [:]
      startMentions = [:]
      rowActions.reset()
      model.clearMentionTrail()
    }
    .onChange(of: tab == .inbox && !conversation && openProject == nil) { wasVisible, visible in
      if wasVisible && !visible { model.flushInboxDecline() }
    }
    .onChange(of: scenePhase) { _, phase in
      if phase == .background { model.flushInboxDecline() }
    }
    .onChange(of: shownSession) { model.subagents.reset() }
    .onChange(of: [shownSession, model.selectedConversation]) { _, shown in
      if !disconnected, !shown.contains("") { Task { await model.showConversation(shown[0]) } }
    }
    .onChange(of: notificationSession, initial: true) { _, session in
      model.notifications.showSession(session)
    }
    .onDisappear {
      model.notifications.showSession(nil)
      Task { await model.subagents.observe(web, session: "", mode: "off") }
    }
    .onChange(of: model.notifications.readyTapID, initial: true) { _, id in
      guard id != nil, let tap = model.notifications.takeTap() else { return }
      Task { await openNotification(tap) }
    }
    #if DEBUG
      .overlay(alignment: .bottomTrailing) {
        if disconnected, let fixture = model.notifications.warmTapFixture {
          Button("Tap test alert") { model.notifications.receivePreviewTap(fixture) }
            .padding().background(.regularMaterial)
        }
      }
    #endif
    .onChange(of: model.queueEditCount) {
      if transcriptInteractive { composerFocused = true }
    }
  }

  private var archiveTimerKey: String {
    "\(rowActions.archive?.target.id ?? "")/\(scenePhase)/\(model.status)/\(rowActions.undoFailed)/\(rowActions.busy.count)"
  }

  var rowNotice: some View {
    RoamRowNotice(actions: rowActions, colors: colors, undo: { archive in
      runRow(.restore, archive.target, value: archive.parent)
    }, finish: { rowActions.finishArchive(model: model) })
  }

  func mutateRow(_ action: RoamRowMutation, _ target: RoamRowActions.Target) {
    runRow(action, target)
  }

  private func runRow(_ action: RoamRowMutation, _ target: RoamRowActions.Target, value: String = "") {
    Task {
      await rowActions.mutate(action, target: target, value: value, web: web, model: model, preview: disconnected) {
        conversation = false
        composerFocused = false
        searchedSessionTitle = nil
      }
    }
  }

  func rowVisible(_ id: String) -> Bool {
    !rowActions.previewRemoved.contains(id) && rowActions.archive?.target.id != id
  }

  func showProject(_ project: RoamProject) {
    model.clearMentionTrail()
    sessionNavigation += 1
    composerFocused = false
    conversation = false
    tab = .sessions
    searchProjectID = project.id
    openProject = project
  }

  private func projectOverview(_ project: RoamProject) async throws -> RoamProjectOverview {
    #if DEBUG
      if disconnected { return .preview(project.id) }
    #endif
    return try await web.projectOverview(project.id)
  }

  private func stack<Root: View>(_ item: ShellTab, @ViewBuilder root: () -> Root) -> some View {
    NavigationStack(path: path(item)) {
      root()
        .navigationTitle(item.rawValue)
        .background(canvas.ignoresSafeArea())
        .navigationDestination(for: ShellRoute.self) { route in
          switch route {
          case .project: projectScreen
          case .conversation: conversationScreen
          }
        }
    }
  }

  private var inbox: some View {
    InboxView(state: model.inbox, colors: colors, refresh: model.refreshInbox,
      moreHistory: model.moreInboxHistory, sessions: inboxSessions, open: model.inboxInteraction.open,
      decline: model.scheduleInboxDecline, pending: model.inboxInteraction.pendingDecline)
      .safeAreaInset(edge: .bottom) {
        if let pending = model.inboxInteraction.pendingDecline {
          InboxDeclineNotice(pending: pending, colors: colors, undo: model.undoInboxDecline,
            retry: { model.flushInboxDecline(retry: true) })
        }
      }
  }

  private var search: some View {
    RoamSearchView(
      model: model, recent: recentSessions.filter { rowVisible($0.id) }, projects: projects,
      project: projects.first { $0.id == searchProjectID }
        ?? projects.first { $0.sessions.contains { $0.id == model.selectedSession } }
        ?? (disconnected ? projects.first : nil),
      colors: colors, openSession: openSession,
      openProject: showProject, openMessage: { hit in
        guard await model.openSearchMessage(hit) else { return false }
        searchedSessionTitle = hit.title
        sessionNavigation += 1
        tab = .sessions
        conversation = true
        return true
      }, create: { text in
        guard let session = await model.create(firstMessage: text) else { return }
        tab = .sessions
        openCreatedSession(session)
      }, rowActions: rowActions, web: web, preview: disconnected, mutate: mutateRow,
      rowNotice: { AnyView(rowNotice) }
    )
  }

  @ViewBuilder private var projectScreen: some View {
    if let project = openProject {
      let current = projects.first { $0.id == project.id }
      ProjectOverviewView(
        project: project, current: current, colors: colors, origin: model.origin,
        preview: disconnected, connection: model.status,
        read: { try await projectOverview(project) },
        openThing: { openedThing = .init(workspace: project.id, row: $0) }
      ) {
        if disconnected, project.id == "webshop" {
          sessionRows(pinnedSessions, pinned: true, detail: { _ in "Using bash · 9 rounds" })
        }
        sessionRows(current?.sessions ?? [], detail: { session in
          disconnected && session.id == "checkout" ? "Asked you a question" : nil
        })
      } composer: {
        rowNotice
        startComposer(project: project.id)
      }
      .toolbar(.hidden, for: .tabBar)
      .id(project.id)
    }
  }

  func control(_ title: String, icon: String, radius: CGFloat = 12, size: CGFloat = 44, face: CGFloat? = nil, fill: Color? = nil, ink: Color? = nil, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: icon)
        .font(.system(size: face == nil ? 20 : 14, weight: .medium))
        .frame(minWidth: face ?? size, minHeight: face ?? size)
        .foregroundStyle(ink ?? colors?[\.text] ?? .primary)
        .shellControl(colors, radius: radius, fill: fill)
        .frame(minWidth: size, minHeight: size)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title)
  }

  func openSettings() {
    composerFocused = false
    tab = .settings
  }

  func composer<Action: View>(text: Binding<String>, mentions: Binding<[ComposerMention]>, focus: Binding<Bool>,
    place: String, fieldID: String, boundsID: String, target: ModelTarget, name: String?, usage: String?, @ViewBuilder action: @escaping () -> Action) -> some View {
    var seen = Set<String>()
    var candidates = (pinnedSessions + recentSessions + projects.flatMap(\.sessions)).filter { seen.insert($0.id).inserted }
    #if DEBUG
      if disconnected { candidates.append(fixture("cookie-audit", "Session cookie audit", minutes: 25, state: "none", project: "webshop")) }
    #endif
    return ComposerMentions(text: text, mentions: mentions, focus: focus, fieldID: fieldID, colors: colors, boundsID: boundsID,
      keyboardTop: keyboardTop, sessions: candidates, usage: usage,
      files: { try await web.mentionFiles($0, project: place) }, modelControl: {
        ComposerModelControl(model: model, web: web, target: target, fallback: name, colors: colors,
          canOpen: rowConnection == "Connected", resignComposer: { focus.wrappedValue = false })
      }, action: action)
    .id(fieldID == "conversationDraft" ? "\(place)/\(model.selectedConversation)" : place)
  }

  private var inboxSessions: [RoamSession] { model.pinned + model.sessions + model.projects.flatMap(\.sessions) }

  private func inboxWebURL(_ row: InboxRow) -> URL? {
    guard !disconnected, let origin = URL(string: model.origin), origin.host != nil else { return nil }
    return URL(string: row.webPath ?? "/-/~inbox?app=pi.coding.app", relativeTo: origin)?.absoluteURL
  }

  private func openInboxSession(_ row: InboxRow) {
    let navigation = sessionNavigation
    Task {
      guard let title = await model.openInboxSession(row), tab == .inbox,
        sessionNavigation == navigation else { return }
      sessionNavigation += 1
      searchedSessionTitle = title
      searchProjectID = nil
      conversation = true
    }
  }

  private func openNotification(_ tap: PushTap) async {
    if let row = await model.notificationRequest(tap) {
      sessionNavigation += 1
      searchedSessionTitle = nil
      searchProjectID = nil
      showingConversationSettings = false
      openProject = nil
      tab = .inbox
      conversation = false
      model.inboxInteraction.open(row)
      return
    }
    guard await model.openNotification(tap) else { return }
    let session = tap.payload.session
    sessionNavigation += 1
    searchedSessionTitle = nil
    searchProjectID = nil
    showingConversationSettings = false
    openProject = nil
    tab = session.isEmpty ? .inbox : .sessions
    conversation = !session.isEmpty
  }

}
