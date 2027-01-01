import SwiftUI
import WebKit

struct AuthenticationView: View {
  let origin: String
  let generation: Int
  let signOutUnconfirmed: Bool
  let theme: ShellTheme?
  let onToken: (String, String, Int) -> Void
  let editOrigin: () -> Void
  @Environment(\.colorScheme) private var scheme
  @State private var started = false
  @State private var failed = false
  @State private var attempt = 0

  static func clearSavedSession(origin: String) async {
    await AuthenticationStore.clear(origin: origin)
  }

  private var colors: ShellTheme.Colors? { scheme == .dark ? theme?.dark : theme?.light }

  var body: some View {
    if started { page } else { welcome }
  }

  private var welcome: some View {
    VStack(spacing: 12) {
      Text("Sign in to Roam")
        .font(.title2.weight(.semibold))
        .accessibilityAddTraits(.isHeader)
      Text(URL(string: origin)?.host ?? origin)
        .font(.subheadline)
        .foregroundStyle(colors?[\.secondary] ?? .secondary)
      if signOutUnconfirmed {
        Text("You’re signed out on this iPhone, but the Pi didn’t confirm it. You can end the old sign-in from your settings on the web.")
          .font(.footnote)
          .foregroundStyle(colors?[\.warning] ?? .orange)
          .padding(.top, 8)
      }
      Button { started = true } label: {
        Text("Sign in with Tailscale")
          .font(.body.weight(.semibold))
          .foregroundStyle(colors?[\.onAccent] ?? .white)
          .frame(maxWidth: .infinity, minHeight: 52)
          .background(colors?[\.accent] ?? .accentColor, in: RoundedRectangle(cornerRadius: 12))
      }
      .buttonStyle(.plain)
      .padding(.top, 20)
      .accessibilityIdentifier("signInButton")
      Button("Change Pi server", action: editOrigin)
        .font(.subheadline)
        .foregroundStyle(colors?[\.accent] ?? .accentColor)
        .frame(minHeight: 44)
    }
    .multilineTextAlignment(.center)
    .foregroundStyle(colors?[\.text] ?? .primary)
    .padding(.horizontal, 24)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
  }

  private var page: some View {
    NavigationStack {
      AuthenticationWebView(origin: origin, generation: generation, failed: $failed, onToken: onToken)
        .id(attempt)
        .navigationTitle("Sign in to Roam")
        .navigationBarTitleDisplayMode(.inline)
        .overlay(alignment: .bottom) {
          if failed {
            VStack(spacing: 12) {
              Label("Could not sign in to Roam. Check the Pi and try again.", systemImage: "exclamationmark.triangle")
              Button("Try again") {
                failed = false
                attempt += 1
              }
              Button("Change Pi server", action: editOrigin)
            }
            .font(.footnote)
            .padding()
          }
        }
    }
  }
}

private struct AuthenticationWebView: View {
  let origin: String
  @Binding var failed: Bool
  let onToken: (String, String, Int) -> Void
  @State private var controller: Controller

  init(
    origin: String,
    generation: Int,
    failed: Binding<Bool>,
    onToken: @escaping (String, String, Int) -> Void
  ) {
    self.origin = origin
    _failed = failed
    self.onToken = onToken
    _controller = State(initialValue: Controller(origin: origin, generation: generation))
  }

  var body: some View {
    Representable(controller: controller)
      .task {
        controller.failed = { failed = true }
        controller.onToken = onToken
        if let url = URL(string: origin + "/_pi-roam/sign-in/tailscale/") {
          controller.view.load(URLRequest(url: url))
        }
      }
  }

  #if os(iOS)
    private struct Representable: UIViewRepresentable {
      let controller: Controller

      func makeUIView(context: Context) -> WKWebView { controller.view }
      func updateUIView(_ view: WKWebView, context: Context) {}
    }
  #else
    private struct Representable: NSViewRepresentable {
      let controller: Controller

      func makeNSView(context: Context) -> WKWebView { controller.view }
      func updateNSView(_ view: WKWebView, context: Context) {}
    }
  #endif
}

@MainActor
private final class Controller: NSObject, WKNavigationDelegate {
  let view: WKWebView
  let origin: String
  let generation: Int
  var onToken: ((String, String, Int) -> Void)?
  var failed: (() -> Void)?

  init(origin: String, generation: Int) {
    self.origin = origin
    self.generation = generation
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = AuthenticationStore.store(for: origin)
    view = WKWebView(frame: .zero, configuration: configuration)
    super.init()
    view.navigationDelegate = self
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    print("Roam authentication failed: \(error.localizedDescription)")
    failed?()
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    print("Roam authentication failed before loading: \(error.localizedDescription)")
    failed?()
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard let expected = URLComponents(string: origin),
      let url = webView.url,
      let actual = URLComponents(url: url, resolvingAgainstBaseURL: false)
    else { return }
    let expectedScheme = expected.scheme?.lowercased()
    let actualScheme = actual.scheme?.lowercased()
    let expectedPort = expected.port ?? (expectedScheme == "https" ? 443 : 80)
    let actualPort = actual.port ?? (actualScheme == "https" ? 443 : 80)
    guard actualScheme == expectedScheme,
      actual.host?.lowercased() == expected.host?.lowercased(),
      actualPort == expectedPort
    else { return }
    Task { @MainActor in
      let script = "localStorage.getItem('pi.sign-in') ?? ''"
      if let token = try? await webView.evaluateJavaScript(script) as? String {
        if token.isEmpty {
          if webView.url?.path == "/" { failed?() }
        } else {
          onToken?(token, origin, generation)
        }
      }
    }
  }
}
