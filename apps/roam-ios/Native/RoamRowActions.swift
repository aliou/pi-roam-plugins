import SwiftUI

extension EnvironmentValues {
  @Entry var rowConnection = "Starting"
  @Entry var rowColors: ShellTheme.Colors? = nil
}

enum RoamRowMutation: String { case pin, unpin, rename, read, archive, restore, delete, stop }

struct RoamRowPermissions: Decodable {
  let name: String
  let parent: String
  let canPin: Bool
  var pinned: Bool
  let canRename: Bool
  let canArchive: Bool
  let canMove: Bool
  var canStop: Bool
  var canRead: Bool
}

@MainActor @Observable
final class RoamRowActions {
  struct Target: Identifiable, Hashable {
    let id: String
    let name: String
    var project = false
    var working = false
    var pinned = false
    var revision: Double = 0
    var attention = ""
    var actionVersion: String? = nil
  }

  struct Archive {
    let target: Target
    let parent: String
  }

  var promptedRename: Target?
  var renameText = ""
  var promptedDelete: Target?
  var archive: Archive?
  var undoFailed = false
  var notice: String?
  var thingsTarget: Target?
  private(set) var busy: Set<String> = []
  private(set) var permissions: [String: RoamRowPermissions] = [:]
  private(set) var previewRemoved: Set<String> = []
  private(set) var renamed: [String: String] = [:]
  private var archiving = false
  private var generation = 0

  func reset() {
    generation += 1
    permissions = [:]
    archiving = false
    busy = []
    renamed = [:]
    previewRemoved = []
    archive = nil
    undoFailed = false
    notice = nil
    promptedRename = nil
    promptedDelete = nil
    thingsTarget = nil
  }

  func prepare(_ target: Target, web: RoamWebController, preview: Bool, connection: String) async {
    guard connection == "Connected" else { return }
    guard !busy.contains(target.id) else { return }
    let stamp = generation
    if preview {
      if permissions[target.id] == nil {
        permissions[target.id] = .init(name: target.name, parent: "preview", canPin: true, pinned: target.pinned,
          canRename: true, canArchive: true, canMove: true, canStop: target.working, canRead: !target.project)
      }
      return
    }
    do {
      let result = try await web.rowActions(target.id)
      guard !Task.isCancelled, stamp == generation, !busy.contains(target.id) else { return }
      permissions[target.id] = result
    } catch {
      guard !Task.isCancelled, stamp == generation, !busy.contains(target.id) else { return }
      permissions[target.id] = nil
    }
  }

  func rename(_ target: Target) {
    renameText = renamed[target.id] ?? target.name
    promptedRename = target
  }

  func mutate(_ action: RoamRowMutation, target: Target, value: String = "", web: RoamWebController,
              model: AppModel, preview: Bool, close: () -> Void) async {
    guard !busy.contains(target.id), action != .archive || (archive == nil && !archiving) else { return }
    let stamp = generation
    let connection = model.authenticationGeneration
    let parent = permissions[target.id]?.parent
    busy.insert(target.id)
    if action == .archive { archiving = true }
    notice = nil
    defer {
      if stamp == generation {
        busy.remove(target.id)
        if action == .archive { archiving = false }
      }
    }
    do {
      if !preview { try await web.mutateRow(target.id, action, value) }
      guard stamp == generation, connection == model.authenticationGeneration else { return }
      switch action {
      case .pin, .unpin: permissions[target.id]?.pinned = action == .pin
      case .rename: if preview { renamed[target.id] = value }
      case .read: permissions[target.id]?.canRead = false
      case .stop: permissions[target.id]?.canStop = false
      case .archive, .delete:
        if preview { previewRemoved.insert(target.id) }
        if model.selectedSession == target.id { close(); model.closeRemovedSession(target.id) }
        if action == .archive, let parent {
          archive = Archive(target: target, parent: parent)
          undoFailed = false
        } else {
          model.discardDraft(for: target.id)
        }
      case .restore:
        previewRemoved.remove(target.id)
        archive = nil
        undoFailed = false
      }
    } catch {
      guard stamp == generation, connection == model.authenticationGeneration else { return }
      if action == .restore { undoFailed = true }
      notice = error.localizedDescription
    }
  }

  func finishArchive(model: AppModel) {
    guard let archive, !busy.contains(archive.target.id) else { return }
    model.discardDraft(for: archive.target.id)
    self.archive = nil
    undoFailed = false
  }
}

struct RoamRowInteraction: ViewModifier {
  @Environment(\.rowConnection) private var connection
  @Environment(\.rowColors) private var colors
  @State private var visible = false
  @State private var revealed = false
  @State private var rowWidth: CGFloat = 0
  let target: RoamRowActions.Target
  let actions: RoamRowActions
  let web: RoamWebController
  let preview: Bool
  let run: (RoamRowMutation, RoamRowActions.Target) -> Void
  var allowsSwipe = true
  var sessionPreview: SessionRow? = nil

  func body(content: Content) -> some View {
    let facts = actions.permissions[target.id]
    let swipe = allowsSwipe && connection == "Connected" && !target.project && (facts?.canPin == true || facts?.canArchive == true)
    HStack(spacing: 4) {
      menu(content)
        .tint(.primary)
        .gesture(RowSwipe(enabled: swipe) { left in
          withAnimation(.snappy) { revealed = left }
        })
      if swipe && revealed, let facts {
        HStack(spacing: 4) {
          if facts.canPin {
            swipeButton(facts.pinned ? "Unpin" : "Pin", icon: facts.pinned ? "pin.slash" : "pin.fill", fill: colors?[\.accent] ?? .accentColor) {
              run(facts.pinned ? .unpin : .pin, target)
            }
          }
          if facts.canArchive {
            swipeButton("Archive", icon: "archivebox", fill: colors?[\.warning] ?? .orange) { run(.archive, target) }
              .disabled(actions.archive != nil)
          }
        }
        .fixedSize()
        .disabled(actions.busy.contains(target.id))
      }
    }
    .clipped()
    .onScrollVisibilityChange(threshold: 0.1) { visible = $0 }
    .task(id: LoadKey(target: target, connection: connection, visible: visible)) {
      guard visible || preview else { return }
      await actions.prepare(target, web: web, preview: preview, connection: connection)
    }
  }

  @ViewBuilder private func menu(_ content: Content) -> some View {
    if let sessionPreview {
      content.onGeometryChange(for: CGFloat.self) { $0.size.width } action: { rowWidth = $0 }
        .contextMenu {
          RoamRowMenu(target: target, actions: actions, run: run)
        } preview: {
          sessionPreview
            .padding(.horizontal, 20).padding(.vertical, 4)
            .frame(width: rowWidth > 0 ? rowWidth : nil)
            .background(colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("sessionRowMenuPreview")
        }
    } else {
      content.contextMenu { RoamRowMenu(target: target, actions: actions, run: run) }
    }
  }

  private struct LoadKey: Hashable {
    let target: RoamRowActions.Target
    let connection: String
    let visible: Bool
  }

  private func swipeButton(_ title: String, icon: String, fill: Color, action: @escaping () -> Void) -> some View {
    Button {
      withAnimation(.snappy) { revealed = false }
      action()
    } label: {
      Image(systemName: icon).foregroundStyle(.black)
        .frame(width: 52, height: 52).background(fill, in: RoundedRectangle(cornerRadius: 12))
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title)
    .accessibilityIdentifier("swipe-\(title)")
  }
}

struct RowSwipe: UIGestureRecognizerRepresentable {
  let enabled: Bool
  let reveal: (Bool) -> Void

  final class Coordinator: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
      guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return false }
      let velocity = pan.velocity(in: pan.view)
      return abs(velocity.x) > abs(velocity.y) * 1.5
    }
  }

  func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

  func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
    let pan = UIPanGestureRecognizer()
    pan.delegate = context.coordinator
    return pan
  }

  func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) {
    pan.isEnabled = enabled
  }

  func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
    guard enabled, pan.state == .ended else { return }
    let x = pan.translation(in: pan.view).x
    if abs(x) > 24 { reveal(x < 0) }
  }
}

struct RoamRowPrompts: ViewModifier {
  @Bindable var actions: RoamRowActions
  let rename: (RoamRowActions.Target, String) -> Void
  let delete: (RoamRowActions.Target) -> Void

  func body(content: Content) -> some View {
    content
      .alert("Rename session", isPresented: Binding(get: { actions.promptedRename != nil }, set: {
        if !$0 { actions.promptedRename = nil }
      }), presenting: actions.promptedRename) { target in
        TextField("Name", text: $actions.renameText)
        Button("Save") { rename(target, actions.renameText.trimmingCharacters(in: .whitespacesAndNewlines)) }
          .disabled(actions.renameText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        Button("Cancel", role: .cancel) {}
      }
      .alert("Delete session?", isPresented: Binding(get: { actions.promptedDelete != nil }, set: {
        if !$0 { actions.promptedDelete = nil }
      }), presenting: actions.promptedDelete) { target in
        Button("Delete", role: .destructive) { delete(target) }
        Button("Cancel", role: .cancel) {}
      } message: { target in Text("Delete “\(target.name)” and its contents? This can’t be undone.") }
  }
}

struct RoamRowNotice: View {
  @Bindable var actions: RoamRowActions
  let colors: ShellTheme.Colors?
  let undo: (RoamRowActions.Archive) -> Void
  let finish: () -> Void

  var body: some View {
    if actions.archive != nil || actions.notice != nil {
      HStack(spacing: 12) {
        Text(actions.notice ?? "Session archived.").font(.footnote)
          .accessibilityAddTraits(.updatesFrequently)
        if let archive = actions.archive {
          Button("Undo") { undo(archive) }.disabled(actions.busy.contains(archive.target.id))
          if actions.undoFailed { Button("Keep archived", action: finish) }
        } else {
          Button("Dismiss") { actions.notice = nil }
        }
      }
      .foregroundStyle(colors?[\.text] ?? .primary)
      .tint(colors?[\.accent] ?? .primary)
      .padding(12).background(colors?[\.raised] ?? Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
      .padding(.horizontal, 12).padding(.top, 4)
    }
  }
}

struct RoamRowMenu: View {
  @Environment(\.rowConnection) private var connection
  let target: RoamRowActions.Target
  let actions: RoamRowActions
  let run: (RoamRowMutation, RoamRowActions.Target) -> Void

  var body: some View {
    if connection == "Connected", let facts = actions.permissions[target.id] {
      Section {
        if facts.canPin {
          Button(facts.pinned ? "Unpin" : "Pin", systemImage: facts.pinned ? "pin.slash" : "pin.fill") {
            run(facts.pinned ? .unpin : .pin, target)
          }.disabled(actions.busy.contains(target.id))
        }
        if !target.project {
          if facts.canRename { Button("Rename", systemImage: "pencil") { actions.rename(target) }.disabled(actions.busy.contains(target.id)) }
          if facts.canMove { unavailable("Move…", icon: "folder") }
          if facts.canRead { Button("Mark read", systemImage: "envelope.open") { run(.read, target) } }
        }
      }
      if !target.project {
        Section {
          Button("Things in here", systemImage: "square.stack.3d.up") { actions.thingsTarget = target }
          unavailable("Settings", icon: "gearshape")
          if facts.canStop { Button("Stop run", systemImage: "stop.circle") { run(.stop, target) } }
        }
        if facts.canArchive {
          Section {
            Button("Archive", systemImage: "archivebox") { run(.archive, target) }
              .disabled(actions.archive != nil || actions.busy.contains(target.id))
            Button("Delete…", systemImage: "trash", role: .destructive) { actions.promptedDelete = target }
              .disabled(actions.busy.contains(target.id))
          }
        }
      }
    } else {
      unavailable("Actions not loaded", icon: "ellipsis")
    }
  }

  private func unavailable(_ title: String, icon: String) -> some View {
    Button(title, systemImage: icon) {}.disabled(true)
  }
}
