import SwiftUI
import WebKit

@MainActor
final class RoamWebController: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  private let webView: WKWebView
  #if os(iOS)
    private var interactive = false
  #endif
  var onReady: (() -> Void)?
  var onMessage: ((RoamEvent) -> Void)?

  override init() {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    webView = WKWebView(frame: .zero, configuration: configuration)
    super.init()
    webView.configuration.userContentController.add(self, name: "roam")
    webView.navigationDelegate = self
    webView.isOpaque = false
    webView.backgroundColor = .clear
    #if DEBUG
      webView.isInspectable = true
    #endif
    #if os(iOS)
      webView.scrollView.contentInsetAdjustmentBehavior = .never
      webView.scrollView.keyboardDismissMode = .interactive
      webView.scrollView.maximumZoomScale = 5
    #else
      webView.setValue(false, forKey: "drawsBackground")
    #endif
  }

  #if os(iOS)
  func setInteractive(_ interactive: Bool) {
    guard self.interactive != interactive || webView.isUserInteractionEnabled != interactive else { return }
    self.interactive = interactive
    webView.isUserInteractionEnabled = interactive
    webView.accessibilityElementsHidden = !interactive
    updateDocumentInteraction()
  }

  private func updateDocumentInteraction() {
    webView.evaluateJavaScript("document.documentElement.inert = \(!interactive)", completionHandler: nil)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    updateDocumentInteraction()
  }

  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url {
      UIApplication.shared.open(url)
      decisionHandler(.cancel)
    } else {
      decisionHandler(.allow)
    }
  }
  #endif

  func load(origin: String) {
    #if DEBUG
      print("Roam loading document")
    #endif
    guard let url = URL(string: origin) else { return }
    loadDocument(script: "app", base: url)
  }

  #if DEBUG
    func loadPreview() {
      guard let url = Bundle.main.resourceURL else { return }
      loadDocument(script: "preview", base: url)
    }
  #endif

  private func loadDocument(script resource: String, base: URL) {
    guard let indexURL = Bundle.main.url(forResource: "index", withExtension: "html"),
      let scriptURL = Bundle.main.url(forResource: resource, withExtension: "js"),
      let styleURL = Bundle.main.url(forResource: "style", withExtension: "css"),
      let html = try? String(contentsOf: indexURL, encoding: .utf8),
      let script = try? String(contentsOf: scriptURL, encoding: .utf8),
      let style = try? String(contentsOf: styleURL, encoding: .utf8)
    else { return }
    let document = html
      .replacingOccurrences(
        of: "<link rel=\"stylesheet\" href=\"style.css\">",
        with: "<style>" + style + "</style>"
      )
      .replacingOccurrences(
        of: "<script defer src=\"app.js\"></script>",
        with: "<script>" + script + "</script>"
      )
      .replacingOccurrences(
        of: "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self'; connect-src https: wss: ws:; img-src https: data:; font-src data:\">",
        with: "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https: wss: ws:; img-src https: data:; font-src data:\">"
      )
    webView.loadHTMLString(document, baseURL: base)
  }

  func start(origin: String, token: String, session: String) async throws {
    try await call("connect", arguments: [origin, token, session])
  }

  func select(_ session: String) async throws {
    try await call("select", arguments: [session])
  }

  func create() async throws {
    try await call("create", arguments: [])
  }

  func submit(_ text: String) async throws {
    try await call("submit", arguments: [text])
  }

  func abort() async throws {
    try await call("abort", arguments: [])
  }

  func setPreference(_ key: String, _ value: String) async throws {
    try await call("setPreference", arguments: [key, value])
  }

  func scrollToMessage(_ message: String) async throws {
    try await call("scrollToMessage", arguments: [message])
  }

  func scrollToBottom() async throws {
    try await call("scrollToBottom", arguments: [])
  }

  private func call(_ method: String, arguments: [String]) async throws {
    let arguments = try arguments.map { try String(decoding: JSONEncoder().encode($0), as: UTF8.self) }
    do {
      _ = try await webView.callAsyncJavaScript(
        "return await window.roam.\(method)(\(arguments.joined(separator: ",")))",
        arguments: [:],
        in: nil,
        contentWorld: .page
      )
    } catch {
      print("Roam JavaScript action failed: \(error.localizedDescription)")
      onMessage?(RoamEvent(
        type: "error",
        message: error.localizedDescription,
        session: nil,
        origin: nil,
        sessions: nil,
        working: nil,
        atBottom: nil,
        entries: nil,
        theme: nil
      ))
      throw error
    }
  }

  func userContentController(
    _ controller: WKUserContentController,
    didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, let data = try? JSONSerialization.data(withJSONObject: message.body),
      let event = try? JSONDecoder().decode(RoamEvent.self, from: data)
    else { return }
    #if DEBUG && os(iOS)
      if event.type == "preview-pulse", webView.window == nil { return }
    #endif
    if event.type == "ready" { onReady?() }
    onMessage?(event)
  }
}

struct RoamWebView: View {
  let controller: RoamWebController
  var interactive = true

  var body: some View {
    #if os(iOS)
      Representable(controller: controller, interactive: interactive)
    #else
      Representable(controller: controller)
    #endif
  }

  #if os(iOS)
    private struct Representable: UIViewRepresentable {
      let controller: RoamWebController
      let interactive: Bool

      func makeUIView(context: Context) -> WKWebView {
        controller.view
      }

      func updateUIView(_ view: WKWebView, context: Context) {
        controller.setInteractive(interactive)
      }
    }
  #else
    private struct Representable: NSViewRepresentable {
      let controller: RoamWebController

      func makeNSView(context: Context) -> WKWebView {
        controller.view
      }

      func updateNSView(_ view: WKWebView, context: Context) {}
    }
  #endif
}

private extension RoamWebController {
  var view: WKWebView { webView }
}
