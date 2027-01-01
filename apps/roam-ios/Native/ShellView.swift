import SwiftUI

private enum ShellTab: String, CaseIterable, Identifiable {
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
  @State private var outlineTarget: String?
  @State private var inboxSessionToOpen: InboxRow?
  @State private var tab: ShellTab = {
    #if DEBUG
      if InboxState.previewRequested { return .inbox }
      if SettingsPreview.requested { return .settings }
    #endif
    return .sessions
  }()
  @State private var conversation = ChangesPreview.views
  @State private var searching = false
  @State private var searchedSessionTitle: String?
  @State private var searchProjectID: String?
  @State private var openProject: RoamProject?
  @State private var keyboardVisible = false
  @State private var previewRowConnection = "Connecting"
  @State private var showingConversationSettings = false
  @State private var conversationDetail = 2
  @State private var startMentions: [String: [ComposerMention]] = [:]
  @State private var defaultDetail = 2
  @State private var keyboardTop: CGFloat?
  @State private var rowActions = RoamRowActions()
  @State private var homeScroll = ScrollPosition()
  @State private var homeOffset: CGFloat = 0
  @Environment(\.scenePhase) private var scenePhase
  @State private var sessionNavigation = 0
  @State private var projectDisclosureOverrides: Set<String> = []
  @State private var startDrafts: [String: String] = [:]
  @State private var creatingProject = false
  @State private var conversationHeaderHeight: CGFloat = 54
  @State private var conversationComposerHeight: CGFloat = 79
  @Environment(\.colorScheme) private var scheme
  @Environment(\.dynamicTypeSize) private var typeSize
  @ScaledMetric(relativeTo: .title2) private var titleSize = 28.0
  @ScaledMetric(relativeTo: .title3) private var emptyTitleSize = 20.0
  @ScaledMetric(relativeTo: .body) private var emptyBodySize = 16.0
  @State private var composerFocused = false
  @State private var helperComposerFocused = false
  @State private var openedThing: RoamThingTarget?
  @State private var projectComposerFocused = false

  private var canvas: Color { colors?[\.canvas] ?? Color(uiColor: .systemBackground) }
  private var transcriptInteractive: Bool { conversation && !model.showingSessions && !searching }
  private var keyboardGap: CGFloat { keyboardVisible ? 10 : 0 }
  private var delayedRowsPreview: Bool {
    #if DEBUG
      disconnected && ProcessInfo.processInfo.arguments.contains("--delayed-row-connection")
    #else
      false
    #endif
  }
  private var rowConnection: String {
    disconnected ? (delayedRowsPreview ? previewRowConnection : "Connected") : model.status
  }
  private var shownSession: String { conversation ? model.selectedSession : "" }
  private var helpersMode: String {
    guard scenePhase == .active, !shownSession.isEmpty, rowConnection == "Connected",
      !disconnected || SubagentsPreview.requested else { return "off" }
    if model.subagents.showing { return "list" }
    return transcriptInteractive && !keyboardVisible && !composerFocused ? "shelf" : "off"
  }
  private var notificationSession: String? {
    guard (disconnected || (model.hasToken && model.status == "Connected")), transcriptInteractive, openProject == nil,
      !showingConversationSettings, !model.showingOutline, !model.changingOrigin,
      model.runSteps == nil else { return nil }
    return shownSession.isEmpty ? nil : shownSession
  }
  private var canOpenSession: Bool {
    #if DEBUG
      return !disconnected || model.previewReady
    #else
      return true
    #endif
  }
  private var conversationDetailKey: String {
    ["roam.detail", model.origin, model.selectedSession, model.selectedConversation].joined(separator: "\n")
  }
  private var creationPreview: Bool {
    #if DEBUG
      disconnected && (ProcessInfo.processInfo.arguments.contains("--creation-preview") || ModelPickerPreview.flowRequested || SessionPlacePreview.flow)
    #else
      false
    #endif
  }

  private var colors: ShellTheme.Colors? {
    (model.theme?.scheme ?? scheme) == .dark ? model.theme?.dark : model.theme?.light
  }

  private var modelProject: String? { tab == .sessions && !conversation ? openProject?.id ?? model.startProject : nil }
  private var conversationModelTarget: ModelTarget { .conversation(session: model.selectedSession, key: model.selectedConversation) }

  private var recentSessions: [RoamSession] {
    #if DEBUG
      if disconnected {
        if SessionPlacePreview.grows {
          return [fixture("vite", "Upgrade to Vite 9", minutes: 180, state: "unread", project: "webshop")]
        }
        let rows = rowActions.permissions[previewConversation.id]?.pinned == false
          ? [previewConversation] + previewSessions : previewSessions
        return rows.filter { session in
          rowActions.permissions[session.id]?.pinned != true &&
            !pinnedProjects.contains { $0.name == session.project }
        }
      }
    #endif
    return model.sessions
  }

  #if DEBUG
  private var previewPinnedProject: String? {
    ProcessInfo.processInfo.arguments.contains("--pinned-project-preview") ? "homelab" : nil
  }

  private var previewConversation: RoamSession {
    fixture("conversation", "Fix flaky auth test", minutes: 2, state: "working", project: "webshop")
  }

  private var previewSessions: [RoamSession] {
        if creationPreview { return model.sessions.filter { $0.id != "conversation" } }
        return model.sessions.filter { $0.id.hasPrefix("preview-created-") } + [
          fixture("checkout", "Checkout copy pass", minutes: 60, state: "needs-you", project: "webshop"),
          fixture("vite", "Upgrade to Vite 9", minutes: 180, state: "unread", project: "webshop"),
          fixture("dns", "Move DNS to atlas", minutes: 12, state: "working", project: "homelab"),
          fixture("cert", "Renew edge certificate", minutes: 1440, state: "failed", project: "homelab"),
          fixture("linkup", "What is the Linkup API", minutes: 540, state: "none"),
          fixture("magnet", "Magnet key fob designs", minutes: 600, state: "none")
        ]
  }
  #endif

  private var pinnedSessions: [RoamSession] {
    #if DEBUG
      if disconnected {
        let main = previewConversation
        if SessionPlacePreview.grows {
          return [main, fixture("dns", "Move DNS to atlas", minutes: 12, state: "working", project: "homelab")]
        }
        return (rowActions.permissions[main.id]?.pinned == false ? [] : [main]) +
          previewSessions.filter { rowActions.permissions[$0.id]?.pinned == true }
      }
    #endif
    return model.pinned
  }

  private var projects: [RoamProject] {
    #if DEBUG
      if disconnected {
        if SessionPlacePreview.grows { return [] }
        let projectSessions = model.sessions.filter { $0.id.hasPrefix("preview-created-") && $0.project == "webshop" }
        return model.projects + [
          RoamProject(id: "webshop", name: "webshop", count: 3 + projectSessions.count,
            sessions: projectSessions + previewSessions.filter { ["checkout", "vite"].contains($0.id) }
              + [fixture("sku", "Rename SKU column", minutes: 2880, state: "none", project: "webshop")]),
          RoamProject(id: "homelab", name: "homelab", count: 2, sessions: previewSessions.filter { ["dns", "cert"].contains($0.id) },
            pinned: previewPinnedProject == "homelab")
        ]
      }
    #endif
    return model.projects
  }

  private var pinnedProjects: [RoamProject] { projects.filter { isPinned($0) } }
  private var otherProjects: [RoamProject] { projects.filter { !isPinned($0) } }

  private func isPinned(_ project: RoamProject) -> Bool {
    (disconnected ? rowActions.permissions[project.id]?.pinned : nil) ?? (project.pinned == true)
  }

  #if DEBUG
    private func fixture(_ id: String, _ name: String, minutes: Double, state: String, project: String? = nil) -> RoamSession {
      RoamSession(id: id, name: name, touchedAt: (Date.now.timeIntervalSince1970 - minutes * 60) * 1000,
                  working: state == "working", attention: state, project: project,
                  statusLine: id == "conversation" ? "Using bash" : id == "dns" ? "Using read" : nil,
                  shortTime: id == "cert" ? "Sun" : id == "sku" ? "Mon" : nil)
    }
  #endif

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

  private var helpersObservationKey: [String] {
    [model.origin, shownSession, model.selectedConversation, helpersMode, model.subagents.selected?.id ?? ""]
  }

  private var subagentsSheet: some View {
    SubagentsSheet(state: model.subagents, web: web, session: shownSession, theme: model.theme) {
      conversationInput(focus: $helperComposerFocused)
    } steps: { run, close in
      runSteps(run, close: close)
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
        if disconnected, Notifications.systemPreviewRequested, !conversation {
          Button("Allow simulator alerts") { Task { await model.notifications.allowSimulatorAlerts() } }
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
    .task {
      guard delayedRowsPreview else { return }
      do { try await Task.sleep(for: .seconds(10)) } catch { return }
      previewRowConnection = "Connected"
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
        if ChangesPreview.shelf && !ChangesPreview.running {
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

  private var rowNotice: some View {
    RoamRowNotice(actions: rowActions, colors: colors, undo: { archive in
      runRow(.restore, archive.target, value: archive.parent)
    }, finish: { rowActions.finishArchive(model: model) })
  }

  private func mutateRow(_ action: RoamRowMutation, _ target: RoamRowActions.Target) {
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

  private func rowVisible(_ id: String) -> Bool {
    !rowActions.previewRemoved.contains(id) && rowActions.archive?.target.id != id
  }

  private func openDrawer() {
    composerFocused = false
    model.showingSessions = true
  }

  private func showProject(_ project: RoamProject) {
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

  private var drawerButton: some View {
    control("Open drawer", icon: "sidebar.left", action: openDrawer)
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

  private var listFade: some View {
    LinearGradient(colors: [canvas.opacity(0), canvas], startPoint: .top, endPoint: .bottom)
      .allowsHitTesting(false)
      .accessibilityHidden(true)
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

  private func openSearch() {
    model.showingSessions = false
    composerFocused = false
    searching = true
  }

  private func control(_ title: String, icon: String, radius: CGFloat = 12, size: CGFloat = 44, face: CGFloat? = nil, fill: Color? = nil, ink: Color? = nil, action: @escaping () -> Void) -> some View {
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

  private var newSessionButton: some View {
    control("New session", icon: "square.and.pencil", fill: colors?[\.accent] ?? .accentColor, ink: canvas) {
      tab = .sessions
      model.showingSessions = false
      let origin = model.origin
      let navigation = sessionNavigation
      Task {
        guard let session = await model.create(), model.origin == origin,
              tab == .sessions, sessionNavigation == navigation else { return }
        await openCreatedSession(session)
      }
    }
    .disabled(model.creatingSession || (!disconnected && !model.hasToken))
  }

  private var artifacts: some View {
    GeometryReader { area in
      ScrollView {
        VStack(spacing: 8) {
          Image(systemName: ShellTab.artifacts.icon)
            .font(.system(size: 34))
            .frame(minHeight: 48)
            .padding(.bottom, 6)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
            .accessibilityHidden(true)
          Text("Nothing here yet").font(.system(size: emptyTitleSize, weight: .semibold))
          Text("Documents, boards and other things your sessions make will show up here.")
            .font(.system(size: emptyBodySize))
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
            .padding(.top, 3)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, typeSize.isAccessibilitySize ? 24 : 48)
        .padding(.top, typeSize.isAccessibilitySize ? 24 : min(205, area.size.height * 0.3) - 6)
        .frame(maxWidth: .infinity)
      }
    }
  }

  private var drawer: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 10) {
          Button(action: openSearch) {
            Label("Search", systemImage: "magnifyingglass")
              .font(.body)
              .foregroundStyle(colors?[\.secondary] ?? .secondary)
              .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
              .padding(.horizontal, 12)
              .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
          }
          .buttonStyle(.plain)
          newSessionButton
        }
        .padding(.horizontal, 8)
        .padding(.top, 5)
        .padding(.bottom, 8)
        if !pinnedSessions.isEmpty || !pinnedProjects.isEmpty {
          drawerHeading("Pinned").padding(.leading, 12)
          sessionRows(pinnedSessions, compact: true)
          ForEach(pinnedProjects) { project in drawerProject(project) }
        }
        if !otherProjects.isEmpty || model.places.canCreateProject {
          projectsHeading.padding(.leading, 12)
          ForEach(disconnected ? otherProjects + [RoamProject(id: "roam-plugins", name: "roam-plugins", count: 0, sessions: [])] : otherProjects) { project in
            drawerProject(project)
          }
        }
        let recents = disconnected ? recentSessions.filter { ["checkout", "dns", "linkup"].contains($0.id) } : recentSessions
        if !recents.isEmpty {
          drawerHeading("Recents").padding(.leading, 12)
          sessionRows(recents, compact: true)
        }
      }
      .padding(.horizontal, 8)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .background(canvas.ignoresSafeArea(edges: [.top, .bottom]))
    .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { drag in
      if drag.translation.width < -48, -drag.translation.width > abs(drag.translation.height) {
        model.showingSessions = false
      }
    })
    .accessibilityIdentifier("sessionDrawer")
    .accessibilityAction(.escape) { model.showingSessions = false }
    .accessibilityAction(named: Text("Close drawer")) { model.showingSessions = false }
  }

  private func drawerHeading(_ title: String) -> some View {
    Text(title).font(.footnote.weight(.semibold))
      .foregroundStyle(colors?[\.secondary] ?? .secondary)
      .accessibilityAddTraits(.isHeader)
      .frame(minHeight: 34)
  }

  private var projectsHeading: some View {
    HStack {
      drawerHeading("Projects")
      Spacer()
      if model.places.canCreateProject {
        Button { creatingProject = true } label: {
          Image(systemName: "plus").font(.subheadline).frame(width: 44, height: 44).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel("New project").accessibilityIdentifier("projectsNewProject")
      }
    }
  }

  private func drawerProject(_ project: RoamProject) -> some View {
    let target = RoamRowActions.Target(id: project.id, name: project.name, project: true, pinned: isPinned(project))
    return DrawerProjectDisclosure(
      name: project.name,
      isExpanded: projectExpanded(project.id),
      secondary: colors?[\.secondary] ?? .secondary,
      toggle: { toggleProject(project.id) },
      interaction: RoamRowInteraction(target: target, actions: rowActions, web: web, preview: disconnected, run: mutateRow)
    ) { sessionRows(project.sessions, compact: true) }
  }

  private var content: some View {
    VStack(spacing: 0) {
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
          Button("New session") {
            Task { if let session = await model.create() { await openCreatedSession(session) } }
          }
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
    .fullScreenCover(item: $model.runSteps) { run in
      ZStack(alignment: .bottom) {
        Color.black.opacity(0.65).ignoresSafeArea().onTapGesture { model.runSteps = nil }
          .accessibilityHidden(true)
        runSteps(run) { model.runSteps = nil }
          .frame(maxWidth: .infinity)
          .background {
            UnevenRoundedRectangle(topLeadingRadius: 20, topTrailingRadius: 20)
              .fill(colors?[\.surface] ?? Color(uiColor: .secondarySystemBackground))
              .ignoresSafeArea(edges: .bottom)
          }
          .padding(.top, 60)
      }
        .presentationBackground(.clear)
      .accessibilityAction(.escape) { model.runSteps = nil }
    }
  }

  private func runSteps(_ run: RoamRunSteps, close: @escaping () -> Void) -> some View {
    VStack(spacing: 8) {
      Capsule().fill((colors?[\.secondary] ?? .secondary).opacity(0.55))
        .frame(width: 36, height: 5)
        .accessibilityHidden(true)
      HStack(spacing: 12) {
        control("Close steps", icon: "xmark", action: close)
        VStack(spacing: 2) {
          Text(run.title).font(.body.weight(.semibold)).accessibilityAddTraits(.isHeader)
          Text(run.detail).font(.footnote)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        control("Copy steps", icon: "document.on.document") {
          UIPasteboard.general.string = run.entries.map { [$0.title, $0.text].compactMap { $0 }.joined(separator: "\n") }.joined(separator: "\n\n")
        }
      }
      .padding(.horizontal, -4)
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(run.entries) { entry in
            HStack(alignment: .top, spacing: 12) {
              let failed = entry.status == "Error"
              let secondary = colors?[\.secondary] ?? .secondary
              let ink = failed ? colors?[\.negative] ?? .red : secondary
              Image(systemName: stepIcon(entry)).font(.system(size: 15, weight: .medium))
                .frame(width: 24, height: 22).foregroundStyle(ink)
                .accessibilityHidden(true)
              VStack(alignment: .leading, spacing: entry.role == "reasoning" ? 16 : 4) {
                HStack {
                  Text(entry.title ?? "Step").font(.subheadline)
                  Spacer()
                  if let start = entry.timestamp, let end = entry.endedAt, end >= start {
                    Text("\(Int((end - start) / 1000))s").font(.footnote).foregroundStyle(secondary)
                  }
                }
                .frame(minHeight: 22)
                if !entry.text.isEmpty {
                  Text(entry.text)
                    .font(entry.role == "reasoning" ? .subheadline : .footnote.monospaced())
                    .foregroundStyle(ink)
                    .lineSpacing(3)
                    .textSelection(.enabled)
                }
              }
              .padding(.bottom, 16)
            }
            .background(alignment: .topLeading) {
              if entry.id != run.entries.last?.id {
                Rectangle().fill((colors?[\.secondary] ?? .secondary).opacity(0.28))
                  .frame(width: 1).padding(.leading, 11.5).padding(.top, 26)
              }
            }
          }
        }
        .padding(.top, 10)
      }
    }
    .padding(.horizontal, 20)
    .padding(.top, 5)
    .foregroundStyle(colors?[\.text] ?? .primary)
  }

  private func stepIcon(_ entry: RoamTranscriptEntry) -> String {
    if entry.role == "reasoning" { return "brain" }
    switch entry.tool?.lowercased() {
    case "search", "grep", "find": return "magnifyingglass"
    case "read": return "doc.text"
    case "edit", "write": return "pencil"
    case "subagent": return "point.3.connected.trianglepath.dotted"
    default: return "terminal"
    }
  }

  private var conversationComposer: some View {
      VStack(spacing: 0) {
        if !keyboardVisible && !composerFocused {
          ConversationShelf(changes: model.changes.shelf, colors: colors, openChanges: { model.showingChanges = true },
            helpers: model.subagents.label, openHelpers: { model.subagents.showing = true }, portsModel: model)
        }
        rowNotice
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
        if let notice = model.inputNotice {
          Text(notice)
            .font(.footnote)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .accessibilityAddTraits(.updatesFrequently)
        }
        conversationInput(focus: $composerFocused)
      }
      .padding(.bottom, keyboardVisible ? keyboardGap : -4)
      .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
  }

  private func conversationInput(focus: Binding<Bool>) -> some View {
    VStack(spacing: 0) {
        ComposerModelNotice(issue: model.models.issues[conversationModelTarget], colors: colors)
        composer(text: Binding(get: { model.draft }, set: model.updateDraft), mentions: $model.draftMentions,
          focus: focus, place: model.selectedSession, fieldID: "conversationDraft", boundsID: "conversationComposerBounds",
          target: conversationModelTarget, name: model.composerModel, usage: model.composerUsage) {
          ConversationSendButton(
            working: model.working,
            hasText: model.hasDraft,
            disabled: model.inputBusy || model.selectedSession.isEmpty || (!model.working && !model.hasDraft),
            ink: canvas,
            fill: model.working && model.hasDraft ? colors?[\.accent] ?? .accentColor : colors?[\.text] ?? .primary,
            tap: { Task { await composerTap() } },
            queue: { Task { await model.submit(delivery: .followUp) } }
          )
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
      }
  }

  private func composerTap() async {
    if model.hasDraft {
      await model.submit()
    } else if model.working {
      await model.abort()
    }
  }

  private var conversationHeader: some View {
    HStack(spacing: 8) {
      control(model.canReturnFromMention ? "Back to conversation" : "Back to \(openProject?.name ?? tab.rawValue)", icon: "chevron.left") {
        composerFocused = false
        if model.canReturnFromMention { Task { await model.returnFromMention() } }
        else { conversation = false }
      }
      .disabled(model.openingMention)
      drawerButton
        .accessibilityIdentifier("conversationDrawerButton")
      VStack(spacing: 0) {
        Text(selectedName).font(.subheadline.weight(.semibold))
          .tracking(-0.15)
          .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
          .accessibilityAddTraits(.isHeader)
        if !selectedContext.isEmpty {
          Text(selectedContext)
            .font(.caption)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
            .lineLimit(1)
            #if DEBUG
              .accessibilityValue(disconnected ? model.previewPulse : "")
              .accessibilityIdentifier("previewPulse")
            #endif
        }
      }
      .padding(.horizontal, 16)
      .frame(minHeight: 44)
      .shellControl(colors)
      .frame(maxWidth: .infinity)
      ConversationMoreMenu(model: model, disconnected: disconnected, colors: colors,
        actions: rowActions, target: .init(id: model.selectedSession, name: selectedName, working: model.working),
        web: web, run: mutateRow, showSettings: { showingConversationSettings = true },
        detail: ["Answers only", "Standard", "With thinking", "Every step"][conversationDetail - 1])
    }
    .padding(.horizontal, 16)
    .padding(.top, 2)
    .padding(.bottom, 4)
    .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
  }

  private func openSettings() {
    composerFocused = false
    conversation = false
    tab = .settings
  }

  private var sessions: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        if model.creatingSession {
          ProgressView("Creating session…")
        }
        if pinnedSessions.isEmpty && recentSessions.isEmpty && projects.isEmpty && !model.places.canCreateProject {
          ContentUnavailableView("No sessions", systemImage: "bubble.left")
        } else {
          sessionSections
        }
      }
      .padding(.horizontal, 20)
      .padding(.bottom, 24)
    }
    .contentShape(Rectangle())
    .simultaneousGesture(TapGesture().onEnded { composerFocused = false })
    .scrollDismissesKeyboard(.interactively)
    .scrollPosition($homeScroll)
    .onAppear { homeScroll.scrollTo(y: homeOffset) }
    .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y + $0.contentInsets.top } action: { _, offset in
      if openProject == nil, !conversation { homeOffset = max(0, offset) }
    }
    .overlay(alignment: .bottom) {
      listFade.frame(height: 12)
    }
  }

  private var sessionSections: some View {
    VStack(alignment: .leading, spacing: 0) {
      if !pinnedSessions.isEmpty || !pinnedProjects.isEmpty {
        VStack(alignment: .leading, spacing: 0) {
          drawerHeading("Pinned")
          sessionRows(pinnedSessions, pinned: true)
          projectRows(pinnedProjects)
        }
      }
      if !otherProjects.isEmpty || model.places.canCreateProject {
        VStack(alignment: .leading, spacing: 0) {
          projectsHeading
          projectRows(otherProjects)
        }
        .padding(.top, -5)
      }
      if !recentSessions.isEmpty {
        VStack(alignment: .leading, spacing: 0) {
          drawerHeading("Recents")
          sessionRows(recentSessions)
        }
      }
    }
  }

  private func projectRows(_ items: [RoamProject]) -> some View {
    VStack(spacing: 0) {
      ForEach(items) { project in
        if project.id != items.first?.id { Divider().padding(.leading, 50) }
        Button { showProject(project) } label: {
          HStack(spacing: 12) {
            Image(systemName: "folder").frame(width: 26).accessibilityHidden(true)
            Text(project.name).font(.body)
              .foregroundStyle(colors?[\.text] ?? .primary).lineLimit(1)
            Spacer()
            if isPinned(project) { Image(systemName: "pin.fill").accessibilityHidden(true) }
            if let count = project.count {
              Text(count, format: .number).font(.body).accessibilityLabel("\(count) sessions")
            }
            Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).accessibilityHidden(true)
          }
          .foregroundStyle(colors?[\.secondary] ?? .secondary)
          .padding(.horizontal, 16).frame(minHeight: 52)
          .contentShape(Rectangle()).accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain).accessibilityIdentifier("project-\(project.id)")
        .modifier(RoamRowInteraction(target: .init(id: project.id, name: project.name, project: true, pinned: isPinned(project)),
          actions: rowActions, web: web, preview: disconnected, run: mutateRow))
      }
    }
    .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
    .padding(.horizontal, -4)
    .padding(.bottom, 5)
  }

  private func startComposer(project: String = "") -> some View {
    let origin = model.origin
    let key = "\(origin)\n\(project)"
    let field = Binding(get: { startDrafts[key] ?? "" }, set: { startDrafts[key] = $0 })
    let mentions = Binding(get: { startMentions[key] ?? [] }, set: { startMentions[key] = $0 })
    let focus = project.isEmpty ? $composerFocused : $projectComposerFocused
    let snapshot = field.wrappedValue
    let message = snapshot.trimmingCharacters(in: .whitespacesAndNewlines)
    let canSend = !message.isEmpty || !mentions.wrappedValue.isEmpty
    let destination = project.isEmpty ? model.startProject : project
    let machine = project.isEmpty ? model.startMachine : nil
    let target = ModelTarget.start(project: destination)
    return VStack(spacing: 0) {
      if canSend && (!model.places.machines.isEmpty || !model.places.projects.isEmpty) {
        SessionPlaceControls(model: model, web: web, fixedProject: project, fixedName: openProject?.name, colors: colors)
          .padding(.bottom, 10)
      }
      ComposerModelNotice(issue: model.models.issues[target], colors: colors)
      composer(text: field, mentions: mentions, focus: focus, place: destination,
      fieldID: project.isEmpty ? "sessionsComposer" : "projectComposer",
      boundsID: project.isEmpty ? "homeComposerBounds" : "projectComposerBounds", target: target, name: nil, usage: nil) {
      control("Start session", icon: "arrow.up", radius: 9, face: 34, fill: colors?[\.accent] ?? .accentColor, ink: colors?[\.onAccent] ?? canvas) {
        let navigation = sessionNavigation
        let selectedMentions = mentions.wrappedValue
        focus.wrappedValue = false
        Task { @MainActor in
          guard canSend, field.wrappedValue == snapshot else { return }
          guard let session = await model.create(firstMessage: snapshot, project: destination, machine: machine, mentions: selectedMentions) else { return }
          if field.wrappedValue.hasPrefix(snapshot) {
            ComposerTextView.replace(text: field, mentions: mentions, range: NSRange(location: 0, length: snapshot.utf16.count), with: "")
          }
          guard model.origin == origin, (openProject?.id ?? "") == project,
            tab == .sessions, !conversation, sessionNavigation == navigation else { return }
          await openCreatedSession(session)
        }
      }
      .opacity(canSend ? 1 : 0)
      .accessibilityHidden(!canSend)
      .allowsHitTesting(canSend)
      .disabled(!canSend || (!creationPreview && project.isEmpty && (disconnected || !model.hasToken)) || model.creatingSession)
      .accessibilityIdentifier(project.isEmpty ? "sessionsStartButton" : "projectStartButton")
      }
    }
    .padding(.horizontal, 20)
    .padding(.top, 4)
  }

  private func composer<Action: View>(text: Binding<String>, mentions: Binding<[ComposerMention]>, focus: Binding<Bool>,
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

  private func openCreatedSession(_ id: String) async {
    await model.select(id)
    if tab == .sessions, model.selectedSession == id { conversation = true }
  }

  private func sessionRows(_ sessions: [RoamSession], compact: Bool = false, pinned: Bool = false, detail: @escaping (RoamSession) -> String? = { _ in nil }) -> some View {
    ForEach(sessions.filter { rowVisible($0.id) }) { session in
      let row = SessionRow(session: displaySession(session), selected: session.id == model.selectedSession, colors: colors,
        compact: compact, pinned: pinned, detailOverride: detail(session))
      Button { openSession(session) } label: {
        row
          .frame(maxWidth: .infinity, alignment: .leading)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .modifier(RoamRowInteraction(target: .init(id: session.id, name: session.name, working: session.working,
        pinned: pinned || pinnedSessions.contains { $0.id == session.id }, revision: session.touchedAt, attention: session.attention,
        actionVersion: session.actionVersion),
        actions: rowActions, web: web, preview: disconnected, run: mutateRow, sessionPreview: row))
      .disabled(!canOpenSession)
    }
  }

  private func displaySession(_ session: RoamSession) -> RoamSession {
    var session = session
    if let name = rowActions.renamed[session.id] { session.name = name }
    return session
  }

  private func openSession(_ session: RoamSession) {
    model.clearMentionTrail()
    sessionNavigation += 1
    searchedSessionTitle = nil
    searchProjectID = projects.first { $0.sessions.contains { $0.id == session.id } }?.id
    searching = false
    model.showingSessions = false
    tab = .sessions
    if session.id == model.selectedSession {
      conversation = true
    } else {
      let origin = model.origin
      Task {
        await model.select(session.id)
        if model.origin == origin, tab == .sessions, model.selectedSession == session.id {
          conversation = true
        }
      }
    }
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

  private var selectedName: String {
    if let name = rowActions.renamed[model.selectedSession] { return name }
    return selectedRow?.name ?? model.mentionTitle ?? searchedSessionTitle ?? "Roam"
  }

  private var selectedRow: RoamSession? {
    (pinnedSessions + recentSessions + projects.flatMap(\.sessions)).first { $0.id == model.selectedSession }
  }

  private var selectedContext: String {
    let project = selectedRow?.project
    let agent = model.composerModel ?? (disconnected ? "Opus 5.6" : nil)
    return [project, agent].compactMap { $0 }.joined(separator: " · ")
  }

  private func projectExpanded(_ id: String) -> Bool {
    let initiallyExpanded = disconnected && id == "webshop"
    return projectDisclosureOverrides.contains(id) != initiallyExpanded
  }

  private func toggleProject(_ id: String) {
    if !projectExpanded(id) { searchProjectID = id }
    if projectDisclosureOverrides.remove(id) == nil {
      projectDisclosureOverrides.insert(id)
    }
  }
}
