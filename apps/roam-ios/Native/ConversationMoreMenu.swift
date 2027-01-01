import SwiftUI

struct ConversationMoreMenu: View {
  @Environment(\.rowConnection) private var connection
  let model: AppModel
  let disconnected: Bool
  let colors: ShellTheme.Colors?
  let actions: RoamRowActions
  let target: RoamRowActions.Target
  let web: RoamWebController
  let run: (RoamRowMutation, RoamRowActions.Target) -> Void
  let showSettings: () -> Void
  let detail: String

  var body: some View {
    ConversationMenuButton(menu: { menu })
      .frame(width: 44, height: 44)
      .shellControl(colors)
      .task(id: [target.id, target.name, String(target.working), connection]) {
        if !target.id.isEmpty { await actions.prepare(target, web: web, preview: disconnected, connection: connection) }
      }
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
        unavailable("Changes", icon: "plus.forwardslash.minus"),
        unavailable("Files", icon: "folder"),
        unavailable("Subagents", icon: "point.3.connected.trianglepath.dotted"),
        unavailable("Things in here", icon: "doc")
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
