import SwiftUI
import WebKit

#if os(iOS)
  @MainActor
  private final class TranscriptWebView: WKWebView {
    var onQuoteSelection: ((String) -> Void)?

    override func buildMenu(with builder: any UIMenuBuilder) {
      super.buildMenu(with: builder)
      guard builder.system == .context, isUserInteractionEnabled else { return }
      let quote = UIAction(title: "Quote", image: UIImage(systemName: "quote.opening")) { [weak self] _ in
        guard let self, self.isUserInteractionEnabled else { return }
        Task { @MainActor in
          let script = """
            const selection = window.getSelection();
            const transcript = document.getElementById('transcript');
            return transcript?.contains(selection?.anchorNode) && transcript?.contains(selection?.focusNode)
              ? selection.toString() : '';
            """
          let value = try? await self.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .page)
          guard self.isUserInteractionEnabled, let text = value as? String, !text.isEmpty else { return }
          self.onQuoteSelection?(text)
        }
      }
      builder.insertSibling(UIMenu(options: .displayInline, children: [quote]), afterMenu: .standardEdit)
    }
  }
#endif

@MainActor
final class RoamWebController: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  private let webView: WKWebView
  #if os(iOS)
    private var interactive = false
  #endif
  var onReady: (() -> Void)?
  var onMessage: ((RoamEvent) -> Void)?
  var onQuoteSelection: ((String) -> Void)?

  override init() {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    #if os(iOS)
      let transcript = TranscriptWebView(frame: .zero, configuration: configuration)
      webView = transcript
    #else
      webView = WKWebView(frame: .zero, configuration: configuration)
    #endif
    super.init()
    webView.configuration.userContentController.add(self, name: "roam")
    webView.navigationDelegate = self
    webView.isOpaque = false
    webView.backgroundColor = .clear
    #if DEBUG
      webView.isInspectable = true
    #endif
    #if os(iOS)
      transcript.onQuoteSelection = { [weak self] text in self?.onQuoteSelection?(text) }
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
      let visual = SubagentsPreview.requested || ChangesPreview.views || ProcessInfo.processInfo.arguments.contains("--design-preview")
      let creation = ProcessInfo.processInfo.arguments.contains("--creation-preview")
      let queue = visual && ProcessInfo.processInfo.arguments.contains("--queue-preview")
      let slowInput = ProcessInfo.processInfo.arguments.contains("--slow-input-preview")
      let mentions = ProcessInfo.processInfo.arguments.contains("--mention-preview")
      let view = SubagentsPreview.requested ? "data-views-preview=\"subagents\"" : ChangesPreview.views ? "data-views-preview=\"\(ChangesPreview.shelf ? "shelf" : "review")\"" : ""
      let flags = [visual ? "data-design-preview" : "", creation ? "data-creation-preview" : "", queue ? "data-queue-preview" : "", slowInput ? "data-slow-input-preview" : "", mentions ? "data-mention-preview" : "", view]
        .filter { !$0.isEmpty }.joined(separator: " ")
      let htmlTag = "<html lang=\"en\" \(flags)>"
      loadDocument(script: "preview", base: url, htmlTag: htmlTag)
    }
  #endif

  private func loadDocument(script resource: String, base: URL, htmlTag: String = "<html lang=\"en\">") {
    guard let indexURL = Bundle.main.url(forResource: "index", withExtension: "html"),
      let scriptURL = Bundle.main.url(forResource: resource, withExtension: "js"),
      let styleURL = Bundle.main.url(forResource: "style", withExtension: "css"),
      let html = try? String(contentsOf: indexURL, encoding: .utf8),
      let script = try? String(contentsOf: scriptURL, encoding: .utf8),
      let style = try? String(contentsOf: styleURL, encoding: .utf8)
    else { return }
    let document = html
      .replacingOccurrences(of: "<html lang=\"en\">", with: htmlTag)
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

  func start(origin: String, token: String, session: String, device: String) async throws {
    try await call("connect", arguments: [origin, token, session, device])
  }

  func moreInboxHistory() async throws {
    try await call("moreInboxHistory", arguments: [])
  }

  func refreshInbox() async throws {
    try await call("refreshInbox", arguments: [])
  }

  func answerInboxRequest(_ id: String, text: String) async throws -> Bool {
    try await inboxReply("answerInboxRequest", arguments: [id, text])
  }

  func declineInboxRequest(_ id: String) async throws {
    _ = try await inboxReply("declineInboxRequest", arguments: [id])
  }

  private func inboxReply(_ method: String, arguments: [String]) async throws -> Bool {
    let value = try await call(method, arguments: arguments)
    switch value as? String {
    case "sent": return true
    case "closed": return false
    default:
      guard let message = (value as? [String: String])?["error"] else { throw URLError(.cannotParseResponse) }
      throw NSError(domain: "Inbox", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
  }

  func waitingInboxRequest(_ id: String) async throws -> InboxRow? {
    guard let value = try await call("waitingInboxRequest", arguments: [id]), !(value is NSNull) else { return nil }
    let data = try JSONSerialization.data(withJSONObject: value)
    return try JSONDecoder().decode(InboxRow.self, from: data)
  }

  @discardableResult
  func pushCommand(_ method: String, payload: [String: Any]? = nil) async throws -> Any? {
    if let payload {
      return try await webView.callAsyncJavaScript(
        "return await window.roam.\(method)(payload)", arguments: ["payload": payload], in: nil, contentWorld: .page
      )
    }
    return try await call(method, arguments: [])
  }

  func select(_ session: String) async throws {
    try await call("select", arguments: [session])
  }

  func openMention(_ session: String, conversation: String) async throws -> String {
    guard let name = try await call("openMention", arguments: [session, conversation]) as? String else {
      throw CocoaError(.coderInvalidValue)
    }
    return name
  }

  func search(_ query: String, project: String) async throws -> RoamSearchResults {
    guard let result = try await call("search", arguments: [query, project]) else {
      throw CocoaError(.coderInvalidValue)
    }
    let data = try JSONSerialization.data(withJSONObject: result)
    return try JSONDecoder().decode(RoamSearchResults.self, from: data)
  }

  func cancelSearch() async throws {
    try await call("cancelSearch", arguments: [])
  }

  func defaultDetail() async throws -> Int {
    (try await call("defaultDetail", arguments: [])) as? Int ?? 2
  }

  func setDetail(_ value: Int) async throws {
    try await call("setDetail", arguments: [String(value)])
  }

  func conversationPath() async throws -> String {
    (try await call("conversationPath", arguments: [])) as? String ?? ""
  }

  func rowActions(_ id: String) async throws -> RoamRowPermissions {
    guard let result = try await call("rowActions", arguments: [id]) else { throw CocoaError(.coderInvalidValue) }
    return try JSONDecoder().decode(RoamRowPermissions.self, from: JSONSerialization.data(withJSONObject: result))
  }

  func mutateRow(_ id: String, _ action: RoamRowMutation, _ value: String) async throws {
    try await call("mutateRow", arguments: [id, action.rawValue, value])
  }

  func settings() async throws -> RoamSettings {
    guard let result = try await call("settings", arguments: []) else { throw CocoaError(.coderInvalidValue) }
    return try JSONDecoder().decode(RoamSettings.self, from: JSONSerialization.data(withJSONObject: result))
  }

  func providerSettings() async throws -> ProviderSettingsSnapshot {
    guard let result = try await call("providerSettings", arguments: []) else { throw CocoaError(.coderInvalidValue) }
    return try JSONDecoder().decode(ProviderSettingsSnapshot.self, from: JSONSerialization.data(withJSONObject: result))
  }

  func machineSettings<T: Decodable>(_ command: String, _ workspace: String = "", _ machine: String = "", _ a: String = "", _ b: String = "", _ c: String = "") async throws -> T {
    guard let result = try await call("machineSettings", arguments: [command, workspace, machine, a, b, c]) else { throw CocoaError(.coderInvalidValue) }
    return try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: result, options: .fragmentsAllowed))
  }

  func pluginSettings<T: Decodable>(_ command: String, _ a: String = "", _ b: String = "") async throws -> T {
    guard let result = try await call("pluginSettings", arguments: [command, a, b]) else { throw CocoaError(.coderInvalidValue) }
    return try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: result, options: .fragmentsAllowed))
  }

  func saveDefaultModel(_ model: ModelChoice) async throws {
    let value = try String(decoding: JSONEncoder().encode(model), as: UTF8.self)
    try await call("providerAction", arguments: ["default", value])
  }

  func removeProvider(_ id: String) async throws {
    try await call("providerAction", arguments: ["remove", id])
  }

  func providerBrowser(_ action: String, kind: String, id: String, name: String, ticket: String, callback: String, origin: String) async -> ProviderBrowserStep? {
    guard let result = try? await webView.callAsyncJavaScript(
      "return await window.roam.providerBrowser(action, kind, id, name, ticket, callback, origin)",
      arguments: ["action": action, "kind": kind, "id": id, "name": name, "ticket": ticket, "callback": callback, "origin": origin],
      in: nil, contentWorld: .page
    ), let data = try? JSONSerialization.data(withJSONObject: result) else { return nil }
    return try? JSONDecoder().decode(ProviderBrowserStep.self, from: data)
  }

  func submitProviderKey(type: String, id: String, key: String, name: String, api: String, baseURL: String) async -> Bool {
    (try? await webView.callAsyncJavaScript(
      "return await window.roam.submitProviderKey(type, id, key, name, api, baseURL)",
      arguments: ["type": type, "id": id, "key": key, "name": name, "api": api, "baseURL": baseURL],
      in: nil, contentWorld: .page
    )) as? Bool == true
  }

  func openSearchMessage(_ hit: RoamSearchHit) async throws {
    try await call("openSearchMessage", arguments: [hit.session, hit.conversation, String(hit.entry)])
  }

  func projectOverview(_ project: String) async throws -> RoamProjectOverview {
    guard let result = try await call("projectOverview", arguments: [project]) else {
      throw CocoaError(.coderInvalidValue)
    }
    return try JSONDecoder().decode(RoamProjectOverview.self, from: JSONSerialization.data(withJSONObject: result))
  }

  func create(project: String, choice: ModelChoice?, machine: String?) async throws -> String {
    let encoded = try choice.map { String(decoding: try JSONEncoder().encode($0), as: UTF8.self) } ?? ""
    guard let session = try await call("create", arguments: [project, encoded, machine ?? ""]) as? String, !session.isEmpty else {
      throw CocoaError(.coderInvalidValue)
    }
    return session
  }

  func watchModels(_ target: ModelTarget, request: String, recent: [ModelReference]) async throws {
    _ = try await webView.callAsyncJavaScript(
      "window.roam.watchModels(workspace, agents, request, recent)",
      arguments: ["workspace": target.workspace, "agents": target.agents, "request": request,
        "recent": recent.map { ["provider": $0.provider, "model": $0.model] }], in: nil, contentWorld: .page)
  }

  func stopModels(_ request: String) async throws {
    try await call("stopModels", arguments: [request])
  }

  func watchStartModel(_ project: String?) async throws {
    if let project { try await call("watchStartModel", arguments: [project]) }
    else { try await call("stopStartModel", arguments: []) }
  }

  func projectFolders(machine: String, path: String) async throws -> ProjectFolders {
    guard let reply = try await call("projectFolders", arguments: [machine, path]) as? [String: Any] else { throw CocoaError(.coderInvalidValue) }
    if let issue = reply["error"] as? String { throw ModelChangeError(reason: issue) }
    return try JSONDecoder().decode(ProjectFolders.self, from: JSONSerialization.data(withJSONObject: reply))
  }

  func createProject(name: String, machine: String, folder: String) async throws -> String {
    let reply = try await call("createProject", arguments: [name, machine, folder]) as? [String: String]
    if let issue = reply?["error"] { throw ModelChangeError(reason: issue) }
    guard let id = reply?["id"] else { throw CocoaError(.coderInvalidValue) }
    return id
  }

  func changeModel(session: String, conversation: String, choice: ModelChoice) async throws {
    let encoded = String(decoding: try JSONEncoder().encode(choice), as: UTF8.self)
    let reply = try await call("changeModel", arguments: [session, conversation, encoded]) as? [String: String]
    if let issue = reply?["error"] { throw ModelChangeError(reason: issue) }
    if reply == nil { throw CocoaError(.coderInvalidValue) }
  }

  func showConversation(_ session: String) async throws {
    try await call("showConversation", arguments: [session])
  }

  func mentionFiles(_ query: String, project: String) async throws -> [RoamSearchFile] {
    guard let result = try await call("mentionFiles", arguments: [query, project]) else { return [] }
    return try JSONDecoder().decode([RoamSearchFile].self, from: JSONSerialization.data(withJSONObject: result))
  }

  func submit(_ text: String, to session: String, delivery: ConversationDelivery = .steer,
              mentions: [ComposerMention] = []) async throws {
    let encoded = try JSONEncoder().encode(mentions)
    try await call("submit", arguments: [text, session, delivery.rawValue, String(decoding: encoded, as: UTF8.self)])
  }

  func takeQueueItem(_ message: RoamQueuedMessage, in session: String) async throws -> Bool {
    guard let taken = try await call("takeQueueItem", arguments: [session, String(message.item), message.source.rawValue]) as? Bool else {
      throw CocoaError(.coderInvalidValue)
    }
    return taken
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

  func changes(_ session: String, _ conversation: String, _ command: String, _ value: String) async throws -> ChangesResponse {
    let response = try await call("changes", arguments: [session, conversation, command, value])
    return try JSONDecoder().decode(ChangesResponse.self, from: JSONSerialization.data(withJSONObject: response ?? NSNull(), options: .fragmentsAllowed))
  }

  func files(_ command: String, _ a: String, _ b: String, _ c: String) async throws -> RoamFilesResponse {
    let response = try await call("files", arguments: [command, a, b, c])
    return try JSONDecoder().decode(RoamFilesResponse.self, from: JSONSerialization.data(withJSONObject: response ?? NSNull(), options: .fragmentsAllowed))
  }

  func fileMarkdown(_ text: String) async throws -> String {
    try await call("fileMarkdown", arguments: [text]) as? String ?? ""
  }

  func watchHelpers(session: String, mode: String, selected: String, request: String) async throws {
    try await call("watchHelpers", arguments: [session, mode, selected, request])
  }

  func helperAction(session: String, key: String, command: String, text: String = "") async throws {
    try await call("helperAction", arguments: [session, key, command, text])
  }

  func loadHelper() {
    if let base = Bundle.main.resourceURL { loadDocument(script: "app", base: base) }
  }

  func renderHelper(_ json: String, theme: ShellTheme?) async throws {
    let style = try theme.map { String(decoding: try JSONEncoder().encode($0), as: UTF8.self) } ?? ""
    try await call("renderHelper", arguments: [json, style])
  }

  var onBoardState: ((RoamEvent) -> Void)?

  func thingsHere(_ workspace: String) async throws -> [RoamProjectOverview.Row] {
    let response = try await call("thingsHere", arguments: [workspace])
    let data = try JSONSerialization.data(withJSONObject: response ?? [])
    return try JSONDecoder().decode([RoamProjectOverview.Row].self, from: data)
  }

  func documentText(_ workspace: String, _ id: String) async throws -> String {
    try await call("documentText", arguments: [workspace, id]) as? String ?? ""
  }

  @discardableResult
  func board(_ command: String, _ a: String, _ b: String = "", _ c: String = "") async throws -> Any? {
    try await call("board", arguments: [command, a, b, c])
  }

  @discardableResult
  func boardCanvas(_ command: String, value: String = "", theme: ShellTheme? = nil) async throws -> String? {
    let style = try theme.map { String(decoding: try JSONEncoder().encode($0), as: UTF8.self) } ?? ""
    return try await call("boardCanvas", arguments: [command, value, style]) as? String
  }

  @discardableResult
  private func call(_ method: String, arguments: [String]) async throws -> Any? {
    let arguments = try arguments.map { try String(decoding: JSONEncoder().encode($0), as: UTF8.self) }
    return try await webView.callAsyncJavaScript(
      "return await window.roam.\(method)(\(arguments.joined(separator: ",")))",
      arguments: [:],
      in: nil,
      contentWorld: .page
    )
  }

  func userContentController(
    _ controller: WKUserContentController,
    didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, let data = try? JSONSerialization.data(withJSONObject: message.body),
      let event = try? JSONDecoder().decode(RoamEvent.self, from: data)
    else { return }
    #if os(iOS)
      if event.type == "copy", interactive, let text = event.message {
        UIPasteboard.general.string = text
        return
      }
      if (event.type == "quote" || event.type == "steps" || event.type == "queue-action" || event.type == "session-mention"), !interactive { return }
    #endif
    if event.type == "ready" { onReady?() }
    if event.type == "board-state" { onBoardState?(event); return }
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
