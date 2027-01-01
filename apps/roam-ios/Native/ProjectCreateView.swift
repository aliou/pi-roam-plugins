import SwiftUI

struct ProjectFolders: Decodable {
  struct Folder: Decodable, Identifiable {
    let name: String
    let path: String
    var id: String { path }
  }

  let path: String
  let up: String?
  let rows: [Folder]
}

struct ProjectCreateView: View {
  @Environment(\.dismiss) private var dismiss
  let machines: [SessionPlaces.Machine]
  var initialMachine: String? = nil
  let web: RoamWebController
  let colors: ShellTheme.Colors?
  let created: (RoamProject, SessionPlaces.Machine, String) -> Void

  @State private var machine: String?
  @State private var folders: ProjectFolders?
  @State private var typedName: String?
  @State private var issue: String?
  @State private var loading = false
  @State private var saving = false
  @State private var editingPath = false
  @State private var typedPath = ""
  @FocusState private var editing: Bool
  @FocusState private var pathFocused: Bool

  private var chosen: SessionPlaces.Machine? { machines.first { $0.id == machine && $0.available } }
  private var name: String {
    typedName ?? folders?.path.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? ""
  }
  private var available: Bool { chosen != nil && folders != nil && !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  var body: some View {
    VStack(spacing: 8) {
      PlaceSheetHeader(title: "New project", colors: colors, close: { if !saving { dismiss() } })
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          TextField("Name", text: Binding(get: { name }, set: { typedName = $0 }))
            .focused($editing).padding(.horizontal, 16).frame(minHeight: 52).shellControl(colors)
            .accessibilityIdentifier("projectCreateName")
          Menu {
            ForEach(machines) { row in
              Button(row.available ? row.name : "\(row.name) · Unavailable") { Task { await select(row.id) } }
                .disabled(!row.available)
            }
          } label: {
            HStack {
              Label(chosen?.name ?? "Choose a machine", systemImage: chosen?.icon ?? "desktopcomputer")
              Spacer()
              Image(systemName: "chevron.down").font(.footnote)
            }.padding(.horizontal, 16).frame(minHeight: 52).shellControl(colors)
          }.disabled(saving || loading)
          if loading { ProgressView("Loading folders…") }
          if chosen != nil { pathControl }
          if let folders {
            VStack(spacing: 0) {
              if let up = folders.up { destination("Up a folder", icon: "arrow.up", path: up) }
              ForEach(folders.rows) { folder in
                if folder.id != folders.rows.first?.id || folders.up != nil { Divider().padding(.leading, 54) }
                destination(folder.name, icon: "folder", path: folder.path)
              }
            }.background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
          }
          if let issue {
            Text(issue).font(.footnote).foregroundStyle(colors?[\.negative] ?? .red)
              .accessibilityIdentifier("projectCreateIssue")
          }
        }.padding(.horizontal, 16)
      }
      Button {
        editing = false
        Task { await save() }
      } label: {
        Text(saving ? "Creating…" : "Create project").font(.headline)
          .frame(maxWidth: .infinity, minHeight: 48)
          .background(colors?[\.accent] ?? .accentColor, in: RoundedRectangle(cornerRadius: 12))
          .foregroundStyle(colors?[\.onAccent] ?? .black)
      }.buttonStyle(.plain).padding(.horizontal, 16).padding(.bottom, 8)
        .disabled(!available || loading || saving || editingPath).opacity(available ? 1 : 0.5)
        .accessibilityIdentifier("projectCreateSubmit")
    }
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .foregroundStyle(colors?[\.text] ?? .primary)
    .task {
      if let row = machines.first(where: { $0.id == initialMachine && $0.available }) ?? machines.first(where: \.available) {
        await select(row.id)
      }
    }
  }

  @ViewBuilder private var pathControl: some View {
    if editingPath {
      HStack(spacing: 8) {
        TextField("Folder path", text: $typedPath)
          .focused($pathFocused).textInputAutocapitalization(.never).autocorrectionDisabled()
          .submitLabel(.go).onSubmit(visitTypedPath).accessibilityIdentifier("projectCreatePathInput")
        Button(action: visitTypedPath) { Text("Go").frame(minWidth: 44, minHeight: 44).contentShape(Rectangle()) }
          .accessibilityIdentifier("projectVisitPath")
          .disabled(loading || typedPath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        Button {
          editingPath = false
          issue = nil
        } label: {
          Image(systemName: "xmark").frame(width: 44, height: 44).contentShape(Rectangle())
        }.accessibilityLabel("Cancel")
      }.padding(.horizontal, 12).shellControl(colors)
    } else {
      Button {
        typedPath = folders?.path ?? ""
        editingPath = true
        pathFocused = true
      } label: {
        HStack {
          Text(folders?.path ?? "Enter folder path").lineLimit(1).truncationMode(.head)
            .accessibilityIdentifier("projectCreateFolder")
          Spacer(minLength: 4)
          Image(systemName: "pencil").accessibilityHidden(true)
        }.font(.system(size: 14)).foregroundStyle(colors?[\.secondary] ?? .secondary)
          .frame(minHeight: 44).contentShape(Rectangle())
      }.buttonStyle(.plain).disabled(loading || saving).accessibilityIdentifier("projectEditPath")
    }
  }

  private func visitTypedPath() {
    let path = typedPath.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !path.isEmpty else { return }
    Task { await browse(path) }
  }

  private func destination(_ label: String, icon: String, path: String) -> some View {
    Button { Task { await browse(path) } } label: {
      HStack(spacing: 12) {
        Image(systemName: icon).foregroundStyle(colors?[\.secondary] ?? .secondary).frame(width: 26)
        Text(label).lineLimit(1).foregroundStyle(label.hasPrefix(".") ? colors?[\.secondary] ?? .secondary : colors?[\.text] ?? .primary)
        Spacer()
        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(colors?[\.secondary] ?? .secondary)
      }.padding(.horizontal, 16).frame(minHeight: 52).contentShape(Rectangle())
    }.buttonStyle(.plain).disabled(loading || saving).accessibilityIdentifier("projectFolder-\(label)")
  }

  private func select(_ id: String) async {
    machine = id
    folders = nil
    editingPath = false
    await browse("")
  }

  private func browse(_ path: String) async {
    guard let machine, !loading, !saving else { return }
    loading = true
    issue = nil
    defer { loading = false }
    do {
      folders = try await web.projectFolders(machine: machine, path: path)
      editingPath = false
      pathFocused = false
    }
    catch { issue = error.localizedDescription }
  }

  private func save() async {
    guard let chosen, let folder = folders?.path, available, !saving, !loading else { return }
    let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
    saving = true
    issue = nil
    defer { saving = false }
    do {
      let id = try await web.createProject(name: name, machine: chosen.id, folder: folder)
      created(RoamProject(id: id, name: name, count: 0, sessions: []), chosen, folder)
    } catch { issue = error.localizedDescription }
  }
}
