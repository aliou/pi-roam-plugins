import SwiftUI

extension ShellView {
  var recentSessions: [RoamSession] {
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

  var pinnedSessions: [RoamSession] {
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

  var projects: [RoamProject] {
    #if DEBUG
      if disconnected {
        if SessionPlacePreview.grows { return [] }
        let projectSessions = model.sessions.filter { $0.id.hasPrefix("preview-created-") && $0.project == "webshop" }
        return model.projects + [
          RoamProject(id: "webshop", name: "webshop", count: 3 + projectSessions.count,
            sessions: projectSessions + previewSessions.filter { ["checkout", "vite"].contains($0.id) }
              + [fixture("sku", "Rename SKU column", minutes: 2880, state: "none", project: "webshop")]),
          RoamProject(id: "homelab", name: "homelab", count: 2, sessions: previewSessions.filter { ["dns", "cert"].contains($0.id) })
        ]
      }
    #endif
    return model.projects
  }

  var pinnedProjects: [RoamProject] { projects.filter { isPinned($0) } }
  var otherProjects: [RoamProject] { projects.filter { !isPinned($0) } }

  func isPinned(_ project: RoamProject) -> Bool {
    (disconnected ? rowActions.permissions[project.id]?.pinned : nil) ?? (project.pinned == true)
  }

  #if DEBUG
    func fixture(_ id: String, _ name: String, minutes: Double, state: String, project: String? = nil) -> RoamSession {
      RoamSession(id: id, name: name, touchedAt: (Date.now.timeIntervalSince1970 - minutes * 60) * 1000,
                  working: state == "working", attention: state, project: project,
                  statusLine: id == "conversation" ? "Using bash" : id == "dns" ? "Using read" : nil,
                  shortTime: id == "cert" ? "Sun" : id == "sku" ? "Mon" : nil)
    }
  #endif

  var listFade: some View {
    LinearGradient(colors: [canvas.opacity(0), canvas], startPoint: .top, endPoint: .bottom)
      .allowsHitTesting(false)
      .accessibilityHidden(true)
  }

  var newSessionButton: some View {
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

  var artifacts: some View {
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

  var sessions: some View {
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

  func startComposer(project: String = "") -> some View {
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

  func openCreatedSession(_ id: String) async {
    await model.select(id)
    if tab == .sessions, model.selectedSession == id { conversation = true }
  }

  func sessionRows(_ sessions: [RoamSession], compact: Bool = false, pinned: Bool = false, detail: @escaping (RoamSession) -> String? = { _ in nil }) -> some View {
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

  func openSession(_ session: RoamSession) {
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
}
