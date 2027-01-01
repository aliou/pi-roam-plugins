import SwiftUI

extension ShellView {
  func openDrawer() {
    composerFocused = false
    model.showingSessions = true
  }

  var drawerButton: some View {
    control("Open drawer", icon: "sidebar.left", action: openDrawer)
  }

  var drawer: some View {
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

  func drawerHeading(_ title: String) -> some View {
    Text(title).font(.footnote.weight(.semibold))
      .foregroundStyle(colors?[\.secondary] ?? .secondary)
      .accessibilityAddTraits(.isHeader)
      .frame(minHeight: 34)
  }

  var projectsHeading: some View {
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
