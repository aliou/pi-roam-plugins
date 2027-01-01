import SwiftUI

enum ShellTab: String, CaseIterable, Identifiable {
  case sessions = "Sessions"
  case inbox = "Inbox"
  case artifacts = "Artifacts"
  case settings = "Settings"

  var id: Self { self }

  var icon: String {
    switch self {
    case .sessions: "bubble.left"
    case .inbox: "tray"
    case .artifacts: "square.stack.3d.up"
    case .settings: "gearshape"
    }
  }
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
  @State var conversation = ChangesPreview.views
  @State var searching = false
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
  @State var homeScroll = ScrollPosition()
  @State var homeOffset: CGFloat = 0
  @Environment(\.scenePhase) var scenePhase
  @State var sessionNavigation = 0
  @State var projectDisclosureOverrides: Set<String> = []
  @State var startDrafts: [String: String] = [:]
  @State var creatingProject = false
  @State var conversationHeaderHeight: CGFloat = 54
  @State var conversationComposerHeight: CGFloat = 79
  @Environment(\.colorScheme) private var scheme
  @Environment(\.dynamicTypeSize) var typeSize
  @ScaledMetric(relativeTo: .title2) private var titleSize = 28.0
  @ScaledMetric(relativeTo: .title3) var emptyTitleSize = 20.0
  @ScaledMetric(relativeTo: .body) var emptyBodySize = 16.0
  @State var composerFocused = false
  @State var helperComposerFocused = false
  @State private var openedThing: RoamThingTarget?
  @State var projectComposerFocused = false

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

  private var shellContent: some View {
    NavigationStack { shell }
  }

  private var shell: some View {
    GeometryReader { geometry in
      ZStack(alignment: .leading) {
        ZStack {
          content
            .allowsHitTesting(transcriptInteractive)
            .accessibilityHidden(!transcriptInteractive)
          if !conversation && openProject == nil {
            VStack(spacing: 0) {
              header
              Group {
                switch tab {
                case .sessions: sessions
                case .inbox: InboxView(state: model.inbox, colors: colors, refresh: model.refreshInbox,
                  moreHistory: model.moreInboxHistory, sessions: inboxSessions, open: model.inboxInteraction.open,
                  decline: model.scheduleInboxDecline, pending: model.inboxInteraction.pendingDecline)
                case .artifacts: artifacts
                case .settings: ShellSettings(model: model, colors: colors, disconnected: disconnected)
                }
              }
              .frame(maxWidth: .infinity, maxHeight: .infinity)
              if let pending = model.inboxInteraction.pendingDecline {
                InboxDeclineNotice(pending: pending, colors: colors, undo: model.undoInboxDecline,
                  retry: { model.flushInboxDecline(retry: true) })
              }
              if tab == .sessions {
                rowNotice
                startComposer().padding(.bottom, keyboardGap).offset(y: composerFocused ? 0 : -7)
              }
              if tab != .sessions || (!keyboardVisible && !composerFocused) { tabBar }
            }
            .background(canvas.ignoresSafeArea())
          }
          if let project = openProject, !conversation {
            let current = projects.first { $0.id == project.id }
            ProjectOverviewView(
              project: project, current: current, colors: colors, origin: model.origin,
              preview: disconnected, connection: model.status,
              read: { try await projectOverview(project) }, back: { openProject = nil },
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
              startComposer(project: project.id).padding(.bottom, keyboardVisible ? keyboardGap : -4)
            }
            .id(project.id)
          }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .contain)
        .accessibilityHidden(model.showingSessions || searching || showingConversationSettings)
        .opacity(model.showingSessions || searching ? 0 : 1)
        .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { drag in
          if drag.startLocation.x < 24, drag.translation.width > 48,
            drag.translation.width > abs(drag.translation.height) {
            openDrawer()
          }
        })

        if model.showingSessions {
          (colors?[\.surface] ?? Color(uiColor: .secondarySystemBackground)).ignoresSafeArea()
            .onTapGesture { model.showingSessions = false }
            .accessibilityHidden(true)
          drawer.frame(width: min(338, geometry.size.width - 44))
            .transition(.move(edge: .leading))
          control("Close drawer", icon: "sidebar.left", ink: colors?[\.secondary] ?? .secondary) { model.showingSessions = false }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.top, 5)
            .padding(.trailing, 4)
        }
      }
      .animation(.easeInOut(duration: 0.2), value: model.showingSessions)
    }
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
    .tint(colors?[\.accent] ?? .accentColor)
    .toolbar(.hidden, for: .navigationBar)
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardVisible = true }
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillChangeFrameNotification)) { notification in
      keyboardTop = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect)?.minY
    }
    .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidHideNotification)) { _ in keyboardVisible = false }
    .onChange(of: model.origin) {
      searching = false
      conversation = false
      tab = .sessions
      projectDisclosureOverrides = []
      searchProjectID = nil
      openProject = nil
      homeOffset = 0
    }
    .onChange(of: model.authenticationGeneration) {
      model.subagents.reset()
      searching = false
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
    .onChange(of: shownSession) { _, session in
      model.subagents.reset()
      if !disconnected { Task { await model.showConversation(session) } }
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
    .fullScreenCover(isPresented: $searching) {
      RoamSearchView(
        model: model, recent: recentSessions.filter { rowVisible($0.id) }, projects: projects,
        project: projects.first { $0.id == searchProjectID }
          ?? projects.first { $0.sessions.contains { $0.id == model.selectedSession } }
          ?? (disconnected ? projects.first : nil),
        colors: colors, close: { searching = false }, openSession: openSession,
        openProject: { project in
          searching = false
          searchProjectID = project.id
          showProject(project)
        }, openMessage: { hit in
          guard await model.openSearchMessage(hit) else { return false }
          searchedSessionTitle = hit.title
          sessionNavigation += 1
          tab = .sessions
          conversation = true
          searching = false
          return true
        }, create: { text in
          guard let session = await model.create(firstMessage: text) else { return }
          tab = .sessions
          await openCreatedSession(session)
          searching = false
        }, rowActions: rowActions, web: web, preview: disconnected, mutate: mutateRow,
        rename: { runRow(.rename, $0, value: $1) }, rowNotice: { AnyView(rowNotice) }
      )
    }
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
      try? await web.setDetail(conversationDetail)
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
        Task { try? await web.setDetail(value) }
      }, useForAll: { value in
        let key = conversationDetailKey
        try await web.setPreference("pi.transcript.detail", String(value))
        UserDefaults.standard.removeObject(forKey: key)
        guard key == conversationDetailKey else { return }
        defaultDetail = value
      })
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
    model.showingSessions = false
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

  private var header: some View {
    HStack(spacing: 12) {
      drawerButton
        .accessibilityIdentifier("sessionsButton")
      tabTitle.fixedSize(horizontal: false, vertical: true)
        .onTapGesture { composerFocused = false }
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 16)
    .padding(.top, 5)
    .padding(.bottom, 8)
    .accessibilityElement(children: .contain)
  }

  private var tabTitle: some View {
    Text(tab.rawValue).font(.system(size: titleSize, weight: .bold))
      .tracking(-0.015 * titleSize)
      .accessibilityAddTraits(.isHeader)
      .accessibilityIdentifier("shellTitle")
  }

  private var tabBar: some View {
    tabs.padding(.trailing, 74)
    .overlay(alignment: .trailing) {
      Button(action: openSearch) {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 20, weight: .medium))
          .frame(width: 62)
          .frame(maxHeight: .infinity)
          .shellControl(colors, radius: 16)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Search sessions")
    }
    .padding(.horizontal, 21)
    .padding(.vertical, 6)
    .padding(.bottom, -19)
    .background(alignment: .top) {
      if tab != .sessions { listFade.frame(height: 32).offset(y: -24) }
    }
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
    .shellControl(colors, radius: 16)
  }

  private func tabButton(_ item: ShellTab) -> some View {
    Button {
      tab = item
    } label: {
      VStack(spacing: 1) {
        Image(systemName: item.icon).font(.system(size: 19, weight: .medium))
          .frame(width: 24, height: 24)
          .overlay(alignment: .topTrailing) {
            if item == .inbox && !model.inbox.waiting.isEmpty {
              Rectangle().fill(colors?[\.warning] ?? .orange).frame(width: 8, height: 8)
                .offset(x: 5)
                .accessibilityHidden(true)
            }
          }
        Text(item.rawValue).font(.caption2.weight(.semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      }
      .frame(maxWidth: .infinity, minHeight: 48)
      .foregroundStyle(tab == item ? (colors?[\.accent] ?? .accentColor) : (colors?[\.text] ?? .primary))
      .background(tab == item ? (colors?[\.text] ?? .primary).opacity(0.12) : .clear,
                  in: RoundedRectangle(cornerRadius: 12))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(item.rawValue)
    .accessibilityValue(item == .inbox && !model.inbox.waiting.isEmpty ? "\(model.inbox.waiting.count) waiting" : "")
    .accessibilityAddTraits(tab == item ? .isSelected : [])
    .accessibilityIdentifier("tab-\(item.rawValue)")
  }

  func openSearch() {
    model.showingSessions = false
    composerFocused = false
    searching = true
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
    conversation = false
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
      searching = false
      showingConversationSettings = false
      model.showingSessions = false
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
    searching = false
    showingConversationSettings = false
    openProject = nil
    tab = session.isEmpty ? .inbox : .sessions
    conversation = !session.isEmpty
  }

}
