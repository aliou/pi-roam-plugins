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

  var artifacts: some View {
    ContentUnavailableView("Nothing here yet", systemImage: ShellTab.artifacts.icon,
      description: Text("Documents, boards and other things your sessions make will show up here."))
  }

  var composerFade: some View {
    LinearGradient(colors: [canvas.opacity(0), canvas.opacity(0.92), canvas], startPoint: .top, endPoint: .bottom)
      .ignoresSafeArea(edges: .bottom)
      .allowsHitTesting(false)
  }

  var sessions: some View {
    List {
      if model.creatingSession {
        HStack(spacing: 10) { ProgressView(); Text("Creating session…") }.listRowBackground(Color.clear)
      }
      if !pinnedSessions.isEmpty || !pinnedProjects.isEmpty {
        Section("Pinned") {
          sessionRows(pinnedSessions, pinned: true)
          projectRows(pinnedProjects)
        }
      }
      if !otherProjects.isEmpty || model.places.canCreateProject {
        Section {
          projectRows(otherProjects)
        } header: {
          HStack {
            Text("Projects")
            Spacer()
            if model.places.canCreateProject {
              Button("New project", systemImage: "plus") { creatingProject = true }
                .labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                .accessibilityIdentifier("projectsNewProject")
            }
          }
        }
      }
      if !recentSessions.isEmpty {
        Section("Recents") { sessionRows(recentSessions) }
      }
    }
    .listStyle(.plain)
    .scrollContentBackground(.hidden)
    .scrollDismissesKeyboard(.interactively)
    .overlay {
      if pinnedSessions.isEmpty && recentSessions.isEmpty && projects.isEmpty && !model.creatingSession {
        if rowConnection == "Connected" { ContentUnavailableView("No sessions", systemImage: "bubble.left") }
        else { ProgressView() }
      }
    }
    .safeAreaBar(edge: .bottom) {
      VStack(spacing: 0) {
        rowNotice
        startComposer()
      }
      .padding(.bottom, 8)
      .background { composerFade }
    }
  }

  private func projectRows(_ items: [RoamProject]) -> some View {
    ForEach(items) { project in
      Button { showProject(project) } label: {
        HStack(spacing: 12) {
          Image(systemName: "folder").foregroundStyle(colors?[\.secondary] ?? .secondary).accessibilityHidden(true)
          Text(project.name).foregroundStyle(colors?[\.text] ?? .primary).lineLimit(1)
          Spacer()
          Group {
            if let count = project.count { Text(count, format: .number).accessibilityLabel("\(count) sessions") }
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).accessibilityHidden(true)
          }
          .foregroundStyle(colors?[\.secondary] ?? .secondary)
        }
        .frame(minHeight: 32)
      }
      .accessibilityIdentifier("project-\(project.id)")
      .modifier(RoamRowInteraction(target: .init(id: project.id, name: project.name, project: true, pinned: isPinned(project)),
        actions: rowActions, web: web, preview: disconnected, run: mutateRow))
      .listRowBackground(Color.clear)
    }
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
      control("Start session", icon: "arrow.up", radius: 17, face: 34, fill: colors?[\.accent] ?? .accentColor, ink: colors?[\.onAccent] ?? canvas) {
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
          openCreatedSession(session)
        }
      }
      .opacity(canSend ? 1 : 0)
      .accessibilityHidden(!canSend)
      .allowsHitTesting(canSend)
      .disabled(!canSend || (!creationPreview && project.isEmpty && (disconnected || !model.hasToken)) || model.creatingSession)
      .accessibilityIdentifier(project.isEmpty ? "sessionsStartButton" : "projectStartButton")
      }
    }
    .padding(.horizontal, 16)
    .padding(.top, 4)
  }

  func openCreatedSession(_ id: String) {
    conversation = true
    Task { await model.select(id) }
  }

  func sessionRows(_ sessions: [RoamSession], pinned: Bool = false, detail: @escaping (RoamSession) -> String? = { _ in nil }) -> some View {
    ForEach(sessions.filter { rowVisible($0.id) }) { session in
      Button { openSession(session) } label: {
        SessionRow(session: displaySession(session), colors: colors, pinned: pinned, detailOverride: detail(session))
          .foregroundStyle(colors?[\.text] ?? .primary)
      }
      .modifier(RoamRowInteraction(target: .init(id: session.id, name: session.name, working: session.working,
        pinned: pinned || pinnedSessions.contains { $0.id == session.id }, revision: session.touchedAt, attention: session.attention,
        actionVersion: session.actionVersion),
        actions: rowActions, web: web, preview: disconnected, run: mutateRow))
      .listRowInsets(.init(top: 0, leading: 16, bottom: 0, trailing: 16))
      .listRowBackground(Color.clear)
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
    composerFocused = false
    tab = .sessions
    conversation = true
    Task { await model.select(session.id) }
  }
}
