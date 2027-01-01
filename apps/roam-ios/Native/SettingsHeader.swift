import SwiftUI

struct SettingsHeader: View {
  @Environment(\.dismiss) private var dismiss
  let title: String
  let parent: String
  let colors: ShellTheme.Colors?
  var subtitle: String? = nil
  var trailing: AnyView? = nil

  var body: some View {
    ZStack {
      VStack(spacing: 2) {
        Text(title).font(.headline).accessibilityAddTraits(.isHeader)
        if let subtitle { Text(subtitle).font(.caption).foregroundStyle(.secondary) }
      }.padding(.horizontal, 14).frame(height: 44).shellControl(colors)
      Button { dismiss() } label: {
        Image(systemName: "chevron.left").font(.body.weight(.semibold))
          .frame(width: 44, height: 44).shellControl(colors)
      }
      .buttonStyle(.plain).accessibilityLabel("Back to \(parent)")
      .frame(maxWidth: .infinity, alignment: .leading)
      trailing?.frame(maxWidth: .infinity, alignment: .trailing)
    }.padding(.horizontal, 16).frame(height: 54)
      .background(SettingsEdgeBack())
  }
}

private struct SettingsEdgeBack: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> Controller { Controller() }

  func updateUIViewController(_ controller: Controller, context: Context) {}

  final class Controller: UIViewController {
    private weak var configured: UIGestureRecognizer?
    private weak var previousDelegate: UIGestureRecognizerDelegate?
    private var wasEnabled = false

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      guard let navigationController, navigationController.viewControllers.count > 1,
        let gesture = navigationController.interactivePopGestureRecognizer, configured == nil else { return }
      configured = gesture
      previousDelegate = gesture.delegate
      wasEnabled = gesture.isEnabled
      gesture.delegate = nil
      gesture.isEnabled = true
    }

    override func viewDidDisappear(_ animated: Bool) {
      super.viewDidDisappear(animated)
      guard let configured else { return }
      if configured.delegate == nil {
        configured.delegate = previousDelegate
        configured.isEnabled = wasEnabled
      }
      self.configured = nil
    }
  }
}
