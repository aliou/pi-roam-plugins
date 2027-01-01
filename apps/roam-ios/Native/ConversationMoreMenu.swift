import SwiftUI

struct ConversationMoreMenu: View {
  @Environment(\.rowConnection) private var connection
  @State private var showingFiles = false
  @Bindable var model: AppModel
  let disconnected: Bool
  let colors: ShellTheme.Colors?
  let actions: RoamRowActions
  let target: RoamRowActions.Target
  let web: RoamWebController
  let run: (RoamRowMutation, RoamRowActions.Target) -> Void
  let showSettings: () -> Void
  let detail: String
  private var changes: ChangesReview { model.changes }

  var body: some View {
    ConversationMenuButton(menu: { menu })
      .frame(width: 44, height: 44)
      .shellControl(colors)
      .task(id: [target.id, target.name, String(target.working), connection]) {
        if !target.id.isEmpty { await actions.prepare(target, web: web, preview: disconnected, connection: connection) }
      }
      .sheet(isPresented: $model.showingChanges, onDismiss: { changes.presented = false }) {
        ChangesView(review: changes, colors: (model.theme ?? .bundled)?.dark, refresh: refreshChanges, select: selectChange, expand: expandChanges, read: readChanges,
          workspace: target.id, viewer: { model.fileViewer($0) })
        .preferredColorScheme(.dark)
        .task {
          changes.restoreViewed("changes.viewed.\(model.origin)\n\(target.id)\n\(model.selectedConversation)")
          changes.presented = true
          await refreshChanges()
        }
      }
      .sheet(isPresented: $showingFiles) {
        FilesView(colors: (model.theme ?? .bundled)?.dark, read: { folder, query, pages in
          try await web.files("browse", folder, query, String(pages))
        }, open: { model.fileViewer($0) }).preferredColorScheme(.dark)
      }
  }

  private func refreshChanges() async {
    await changes.load(showPatch: true, readChanges)
  }

  private func selectChange(_ path: String) async {
    await changes.select(path, readChanges)
  }

  private func expandChanges(_ folder: String) async {
    await changes.expand(folder, readChanges)
  }

  private func readChanges(_ command: String, _ value: String) async throws -> ChangesResponse {
    if ChangesPreview.views { return changes.preview.response(command, value) }
    return try await web.changes(target.id, model.selectedConversation, command, value)
  }

  private var menu: UIMenu {
    let settings = action("Conversation settings", icon: "slider.horizontal.3", perform: showSettings)
    settings.subtitle = detail
    var sessionActions: [UIAction] = []
    if actions.permissions[target.id]?.canRename == true {
      sessionActions.append(action("Rename", icon: "pencil", disabled: actions.busy.contains(target.id)) { actions.rename(target) })
    }
    sessionActions.append(action("Open on the web", icon: "globe", perform: openOnWeb))
    if actions.permissions[target.id]?.canArchive == true {
      sessionActions.append(action("Archive", icon: "archivebox", disabled: actions.archive != nil || actions.busy.contains(target.id)) {
        run(.archive, target)
      })
    }
    return UIMenu(children: [
      UIMenu(title: "", options: .displayInline, children: [
        action("Changes", icon: "plus.forwardslash.minus", disabled: target.id.isEmpty || (disconnected && !ChangesPreview.views)) {
          model.showingChanges = true
        },
        action("Files", icon: "folder", disabled: target.id.isEmpty || disconnected) { showingFiles = true },
        action("Subagents", icon: "point.3.connected.trianglepath.dotted", disabled: target.id.isEmpty || (disconnected && !SubagentsPreview.requested)) {
          model.subagents.showing = true
        },
        action("Things in here", icon: "doc", disabled: target.id.isEmpty || disconnected) { actions.thingsTarget = target }
      ]),
      UIMenu(title: "", options: .displayInline, children: [
        settings,
        unavailable("Context and cost", icon: "gauge.with.dots.needle.33percent"),
        action("Outline", icon: "list.bullet.indent", disabled: !model.messages.contains { $0.role == "user" }) {
          model.showingOutline = true
        }
      ]),
      UIMenu(title: "", options: .displayInline, children: sessionActions)
    ])
  }

  private func openOnWeb() {
    guard !disconnected else { return }
    Task {
      do {
        let path = try await web.conversationPath()
        guard !path.isEmpty, let origin = URL(string: model.origin),
          let url = URL(string: path, relativeTo: origin)?.absoluteURL,
          await UIApplication.shared.open(url) else {
          actions.notice = "Could not open this conversation on the web."
          return
        }
      } catch {
        actions.notice = "Could not open this conversation on the web."
      }
    }
  }

  private func unavailable(_ title: String, icon: String) -> UIAction {
    action(title, icon: icon, disabled: true) {}
  }

  private func action(_ title: String, icon: String, disabled: Bool = false, perform: @escaping () -> Void) -> UIAction {
    UIAction(title: title, image: UIImage(systemName: icon), attributes: disabled ? .disabled : []) { _ in perform() }
  }
}

private struct ConversationMenuButton: UIViewRepresentable {
  let menu: () -> UIMenu

  final class Coordinator {
    var menu: () -> UIMenu
    init(menu: @escaping () -> UIMenu) { self.menu = menu }
  }

  func makeCoordinator() -> Coordinator { Coordinator(menu: menu) }

  func makeUIView(context: Context) -> UIButton {
    let button = UIButton(type: .system)
    button.setImage(shellMoreSymbol, for: .normal)
    button.tintColor = .label
    button.showsMenuAsPrimaryAction = true
    let coordinator = context.coordinator
    button.menu = UIMenu(children: [UIDeferredMenuElement.uncached { complete in
      complete(coordinator.menu().children)
    }])
    button.accessibilityLabel = "More"
    button.accessibilityIdentifier = "settingsButton"
    return button
  }

  func updateUIView(_ button: UIButton, context: Context) {
    context.coordinator.menu = menu
  }
}


struct RoamFile: Decodable, Identifiable {
  let path: String
  let name: String
  let kind: String
  var size: Int?
  var additions: Int?
  var deletions: Int?
  let machine: String
  let workspace: String
  var hidden: Bool? = nil
  var id: String { "\(workspace)\n\(machine)\n\(path)" }
  var isHidden: Bool { hidden == true || name.hasPrefix(".") }

  var icon: String {
    if kind == "directory" { return "folder" }
    switch URL(filePath: path).pathExtension.lowercased() {
    case "png", "jpg", "jpeg", "heic", "gif", "webp": return "photo"
    default: return "doc.text"
    }
  }
}

struct RoamFilesResponse: Decodable {
  struct Step: Decodable, Identifiable {
    let path: String
    let name: String
    var id: String { path }
  }

  let kind: String
  var crumbs: [Step]? = nil
  var machineName: String? = nil
  var rows: [RoamFile]? = nil
  var added: [RoamFile]? = nil
  var more: Bool? = nil
  var partial: Bool? = nil
  var size: Int? = nil
  var text: String? = nil
  var name: String? = nil
  var url: String? = nil
}

struct FilesView: View {
  @Environment(\.dismiss) private var dismiss
  @State private var response: RoamFilesResponse?
  @State private var folder = ""
  @State private var query = ""
  @State private var pages = 1
  @State private var selectedFile: RoamFile?
  let colors: ShellTheme.Colors?
  let read: (String, String, Int) async throws -> RoamFilesResponse
  var open: ((RoamFile) -> FileViewer)? = nil
  var hiddenLast = false

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Files", handleID: "dismissFiles", locked: false) {
      VStack(spacing: 0) {
        header
        if let crumbs = response?.crumbs { breadcrumbs(crumbs) }
        ScrollView {
          VStack(alignment: .leading, spacing: 16) {
            if let response { contents(response) }
            else { ProgressView().frame(maxWidth: .infinity) }
          }
          .padding(.horizontal, 16)
        }.defaultScrollAnchor(.top)
        HStack(spacing: 6) {
          Image(systemName: "magnifyingglass").foregroundStyle(colors?[\.secondary] ?? .secondary)
          TextField("Find a file", text: $query).autocorrectionDisabled().textInputAutocapitalization(.never)
            .accessibilityIdentifier("findSessionFile")
        }
        .padding(.horizontal, 14).frame(minHeight: 48).shellControl(colors)
        .padding(16)
      }
      .foregroundStyle(colors?[\.text] ?? .primary)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .sheet(item: $selectedFile) { file in open?(file) }
    .task(id: [folder, query, String(pages)]) {
      do {
        if !query.isEmpty { try await Task.sleep(for: .milliseconds(200)) }
        let result = try await read(folder, query, pages)
        guard !Task.isCancelled else { return }
        response = result
      } catch {
        if !Task.isCancelled { response = .init(kind: "failed") }
      }
    }
  }

  private var header: some View {
    HStack {
      Button { dismiss() } label: {
        Image(systemName: "xmark").frame(width: 44, height: 44).shellControl(colors)
      }.buttonStyle(.plain).accessibilityLabel("Close Files")
      Spacer()
      VStack(spacing: 2) {
        Text("Files").font(.headline).accessibilityAddTraits(.isHeader)
        if let machine = response?.machineName, !machine.isEmpty {
          Text(machine).font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
        }
      }
      Spacer()
      Color.clear.frame(width: 44, height: 44)
    }
    .padding(.horizontal, 16).frame(minHeight: 60)
  }

  private func breadcrumbs(_ crumbs: [RoamFilesResponse.Step]) -> some View {
    ScrollView(.horizontal) {
      HStack(spacing: 6) {
        ForEach(crumbs) { step in
          if step.id != crumbs.first?.id {
            Image(systemName: "chevron.right").font(.caption2).foregroundStyle(colors?[\.secondary] ?? .secondary)
          }
          Button { visit(step.path) } label: {
            Text(step.name).font(.system(size: 14, weight: .medium, design: .monospaced))
              .frame(minHeight: 44)
              .foregroundStyle(step.id == crumbs.last?.id ? colors?[\.text] ?? .primary : colors?[\.accent] ?? .accentColor)
          }.buttonStyle(.plain).accessibilityIdentifier("fileCrumb-\(step.name)")
        }
      }.padding(.horizontal, 20)
    }.scrollIndicators(.hidden)
  }

  @ViewBuilder private func contents(_ response: RoamFilesResponse) -> some View {
    switch response.kind {
    case "no-folder": Text("This conversation has no working folder.")
    case "away": Text("The machine is unavailable.")
    case "folder":
      let rows = response.rows ?? []
      if rows.isEmpty { Text(query.isEmpty ? "This folder is empty." : "No matching files.") }
      else if hiddenLast {
        group(rows.filter { !$0.isHidden } + rows.filter(\.isHidden), uploaded: false)
      } else { group(rows, uploaded: false) }
      if response.more == true { Button("Show more files") { pages += 1 }.frame(minHeight: 44) }
      if response.partial == true { Text("More matches may be available.").font(.footnote) }
      if let added = response.added, !added.isEmpty {
        Text("Added to this session").font(.caption.weight(.semibold))
          .foregroundStyle(colors?[\.secondary] ?? .secondary).accessibilityAddTraits(.isHeader)
        group(added, uploaded: true)
      }
    default: Text("Could not read files.")
    }
  }

  private func group(_ rows: [RoamFile], uploaded: Bool) -> some View {
    LazyVStack(spacing: 0) {
      ForEach(rows) { file in
        Button {
          if file.kind == "directory" { visit(file.path) }
          else { selectedFile = file }
        } label: {
          HStack(spacing: 10) {
            Image(systemName: file.icon).font(.system(size: 17)).foregroundStyle(colors?[\.secondary] ?? .secondary).frame(width: 24)
            VStack(alignment: .leading, spacing: 2) {
              Text(file.name).font(uploaded ? .body : .body.monospaced()).lineLimit(1).truncationMode(.middle)
                .foregroundStyle(hiddenLast && file.isHidden ? colors?[\.secondary] ?? .secondary : colors?[\.text] ?? .primary)
              if uploaded { Text("In this session’s uploads").font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary) }
            }
            Spacer()
            if let additions = file.additions, let deletions = file.deletions {
              Text("+\(additions)").foregroundStyle(colors?[\.positive] ?? .green)
              Text("−\(deletions)").foregroundStyle(colors?[\.negative] ?? .red)
            } else if file.kind == "directory" {
              Image(systemName: "chevron.right").font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
            } else if let size = file.size {
              Text(ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)).foregroundStyle(colors?[\.secondary] ?? .secondary)
            }
          }.font(.subheadline.monospaced()).padding(.horizontal, 14).frame(minHeight: 52).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("sessionFile-\(file.name)")
        if file.id != rows.last?.id { Divider().overlay(colors?[\.border] ?? .secondary.opacity(0.1)).padding(.leading, 44) }
      }
    }.shellControl(colors, radius: 14)
  }

  private func visit(_ path: String) {
    folder = path
    pages = 1
    query = ""
  }
}
