import SwiftUI

struct SessionPlaces: Decodable {
  struct Project: Decodable, Identifiable {
    let id: String
    let name: String
    let folder: String?
    let machine: String?
    let machineName: String?
    let available: Bool
  }

  struct Machine: Decodable, Identifiable {
    let id: String
    let name: String
    let available: Bool
    var detail: String? = nil
    var icon: String? = nil
  }

  var projects: [Project] = []
  var machines: [Machine] = []
  var withoutProject = false
  var canCreateProject = false
  var creationMachines: [Machine] = []
}

struct SessionPlaceSheet: View {
  @Environment(\.dismiss) private var dismiss
  let places: SessionPlaces
  let project: String
  let machine: String?
  let colors: ShellTheme.Colors?
  let pickProject: (String) -> Void
  let pickMachine: (String) -> Void
  var addProject: (() -> Void)? = nil

  var body: some View {
    VStack(spacing: 8) {
      PlaceSheetHeader(title: "Where", colors: colors, close: { dismiss() }, addProject: addProject)
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          if !places.projects.isEmpty {
            section("Projects") {
              ForEach(places.projects) { item in
                row(item.name, icon: "folder", detail: [item.machineName, item.folder].compactMap { $0 }.joined(separator: " · "), status: item.available ? nil : "Unavailable", selected: item.id == project, enabled: item.available, last: item.id == places.projects.last?.id) { pickProject(item.id) }
              }
            }
          }
          if !places.machines.isEmpty {
            section("Machines") {
              ForEach(places.machines) { item in
                row(item.name, icon: item.icon ?? "server.rack", detail: item.detail, status: item.available ? "Ready" : "Unavailable", selected: item.id == machine, enabled: item.available, last: item.id == places.machines.last?.id) { pickMachine(item.id) }
              }
            }
            if !project.isEmpty {
              Text("Choosing another machine starts in an empty folder there.")
                .font(.system(size: 13)).foregroundStyle(colors?[\.secondary] ?? .secondary).padding(.horizontal, 16)
            }
          }
          if places.withoutProject {
            VStack(alignment: .leading, spacing: 8) {
              section(nil) {
                row("Work without a project", icon: "bubble.left", detail: nil, status: nil, selected: false, enabled: true) { pickProject("") }
              }
              Text("Pi makes an empty folder for this session.")
                .font(.system(size: 13)).foregroundStyle(colors?[\.secondary] ?? .secondary).padding(.horizontal, 16)
            }
          }
        }.padding(.horizontal, 16)
      }
    }
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
  }

  private func section<Content: View>(_ title: String?, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      if let title {
        Text(title).font(.system(size: 13, weight: .semibold)).foregroundStyle(colors?[\.secondary] ?? .secondary)
          .frame(height: 34).padding(.horizontal, 4).accessibilityAddTraits(.isHeader)
      }
      VStack(spacing: 0, content: content)
        .background(colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
    }
  }

  private func row(_ title: String, icon: String, detail: String?, status: String?, selected: Bool, enabled: Bool, last: Bool = true, action: @escaping () -> Void) -> some View {
    let muted = colors?[\.secondary] ?? .secondary
    let tone = enabled ? muted : colors?[\.warning] ?? .orange
    return Button { action(); dismiss() } label: {
      HStack(spacing: 12) {
        Image(systemName: icon).font(.system(size: 18, weight: .medium)).frame(width: 26).foregroundStyle(tone).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 0) {
          Text(title).font(.system(size: 17)).lineLimit(1).frame(minHeight: 22)
          if let detail, !detail.isEmpty { Text(detail).font(.system(size: 14)).foregroundStyle(muted).lineLimit(1).frame(minHeight: 18) }
        }
        Spacer()
        if let status { Text(status).font(.system(size: 16)).foregroundStyle(tone) }
        Image(systemName: selected ? "checkmark" : "chevron.right").font(.system(size: 13, weight: .semibold))
          .foregroundStyle(selected ? colors?[\.accent] ?? .accentColor : muted).frame(width: 12).accessibilityHidden(true)
      }.padding(.horizontal, 16).padding(.vertical, 9).frame(minHeight: 52).contentShape(Rectangle())
        .overlay(alignment: .bottom) {
          if !last { Rectangle().fill(colors?[\.border] ?? muted.opacity(0.3)).frame(height: 0.5).padding(.leading, 54) }
        }
    }
    .buttonStyle(PlaceRowStyle()).disabled(!enabled).accessibilityIdentifier("placeRow-\(title)")
  }
}

struct PlaceSheetHeader: View {
  let title: String
  let colors: ShellTheme.Colors?
  let close: () -> Void
  var addProject: (() -> Void)? = nil

  var body: some View {
    Text(title).font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 54)
      .overlay(alignment: .leading) { button("Close", icon: "xmark", action: close) }
      .overlay(alignment: .trailing) {
        if let addProject { button("New project", icon: "folder.badge.plus", action: addProject).accessibilityIdentifier("placeNewProject") }
      }
      .padding(.horizontal, 16)
  }

  private func button(_ title: String, icon: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: icon).font(.system(size: 18, weight: .medium))
        .frame(width: 44, height: 44).shellControl(colors).contentShape(Rectangle())
    }.accessibilityLabel(title).buttonStyle(.plain)
  }
}

private struct PlaceRowStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.opacity(configuration.isPressed ? 0.75 : 1)
  }
}

#if DEBUG
  struct WherePreview: View {
    @State private var web = RoamWebController()
    @State private var adding = false
    private let colors = ShellTheme.bundled?.dark

    var body: some View {
      SessionPlaceSheet(places: SessionPlacePreview.places, project: "", machine: nil, colors: colors,
        pickProject: { _ in }, pickMachine: { _ in }, addProject: { adding = true })
        .background { RoamWebView(controller: web, interactive: false).frame(width: 0, height: 0).accessibilityHidden(true) }
        .task { web.loadPreview() }
        .fullScreenCover(isPresented: $adding) {
          ProjectCreateView(machines: SessionPlacePreview.machines, web: web, colors: colors) { _, _, _ in adding = false }
        }
    }
  }

  enum SessionPlacePreview {
    static var first: Bool { ProcessInfo.processInfo.arguments.contains("--place-first-preview") }
    static var grows: Bool { ProcessInfo.processInfo.arguments.contains("--composer-grows-preview") }
    static var creating: Bool { ProcessInfo.processInfo.arguments.contains("--project-create-preview") }
    static var flow: Bool { grows || creating || ProcessInfo.processInfo.arguments.contains("--place-flow-preview") }
    static let draft = "Add a dark version of the order emails. Keep the logo readable."

    static let machines: [SessionPlaces.Machine] = [
      .init(id: "device", name: "This device", available: true, detail: "Where Pi runs", icon: "desktopcomputer"),
      .init(id: "atlas", name: "atlas", available: true, detail: "SSH", icon: "server.rack"),
      .init(id: "travel", name: "Travel laptop", available: false, detail: "SSH", icon: "laptopcomputer"),
    ]

    static let places = SessionPlaces(projects: [
      .init(id: "webshop", name: "webshop", folder: "~/code/webshop", machine: "device", machineName: "This device", available: true),
      .init(id: "homelab", name: "homelab", folder: "/srv/homelab", machine: "atlas", machineName: "atlas", available: true),
      .init(id: "roam-plugins", name: "roam-plugins", folder: "~/code/roam-plugins", machine: "device", machineName: "This device", available: true),
    ], machines: machines, withoutProject: true, canCreateProject: creating, creationMachines: machines)
  }
#endif

struct SessionPlaceControls: View {
  let model: AppModel
  let web: RoamWebController
  let fixedProject: String
  let fixedName: String?
  let colors: ShellTheme.Colors?
  @State private var showing = false
  @State private var adding = false

  private var project: String { fixedProject.isEmpty ? model.startProject : fixedProject }
  private var selected: SessionPlaces.Project? { model.places.projects.first { $0.id == project } }
  private var machine: String? { fixedProject.isEmpty ? model.startMachine ?? selected?.machine : selected?.machine }

  var body: some View {
    HStack(spacing: 8) {
      chip(selected?.name ?? fixedName ?? "Without a project", icon: "folder", id: "startProject")
      chip(model.places.machines.first { $0.id == machine }?.name ?? selected?.machineName ?? "This device", icon: "desktopcomputer", id: "startMachine")
      Spacer(minLength: 0)
    }
    .fullScreenCover(isPresented: $showing) {
      SessionPlaceSheet(places: model.places, project: project, machine: machine, colors: colors, pickProject: { project in
        model.startProject = project
        model.startMachine = nil
      }, pickMachine: { machine in
        model.startMachine = machine == selected?.machine ? nil : machine
      }, addProject: model.places.canCreateProject ? { adding = true } : nil)
        .fullScreenCover(isPresented: $adding) {
          ProjectCreateView(machines: model.places.creationMachines, initialMachine: machine, web: web, colors: colors) { project, location, folder in
            model.places.projects.append(.init(id: project.id, name: project.name, folder: folder, machine: location.id, machineName: location.name, available: true))
            model.startProject = project.id
            model.startMachine = nil
            adding = false
            showing = false
          }
        }
    }
  }

  private func chip(_ title: String, icon: String, id: String) -> some View {
    Button { showing = true } label: {
      HStack(spacing: 5) {
        Image(systemName: icon)
        Text(title).lineLimit(1)
        if fixedProject.isEmpty { Image(systemName: "chevron.down").font(.caption2) }
      }.font(.subheadline).padding(.horizontal, 10).frame(height: 32)
        .shellControl(colors).frame(minHeight: 44).contentShape(Rectangle())
    }
    .buttonStyle(.plain).disabled(!fixedProject.isEmpty).accessibilityIdentifier(id)
  }
}
