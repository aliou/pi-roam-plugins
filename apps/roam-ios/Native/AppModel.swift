import Foundation
import Observation

struct RoamSession: Codable, Hashable, Identifiable {
  let id: String
  let name: String
  let touchedAt: Double
  let working: Bool
  let attention: String
}

struct RoamTranscriptEntry: Codable, Hashable, Identifiable {
  let id: String
  let role: String
  let text: String
  let title: String?
  let status: String?
}

struct RoamEvent: Decodable {
  let type: String
  let message: String?
  let session: String?
  let origin: String?
  let sessions: [RoamSession]?
  let working: Bool?
  let atBottom: Bool?
  let entries: [RoamTranscriptEntry]?
  let theme: ShellTheme?
}

@MainActor
@Observable
final class AppModel {
  var origin: String
  var theme: ShellTheme?
  var selectedSession: String {
    didSet { restoreDraft() }
  }
  var sessions: [RoamSession] = []
  var working = false
  var sending = false
  var creatingSession = false
  var messages: [RoamTranscriptEntry] = []
  var atBottom = true
  var hasUnread = false
  var showingOutline = false
  var status = "Starting"
  var error: String?
  var draft = "" {
    didSet { drafts[draftKey] = draft }
  }
  var hasToken: Bool
  var showingSessions = false
  var changingOrigin = false
  var signingOut = false
  private(set) var signOutUnconfirmed = false
  #if DEBUG
    var previewPulse = ""

    func attachPreview(to web: RoamWebController) {
      self.web = web
      web.onMessage = { [weak self] event in
        guard let self else { return }
        switch event.type {
        case "preview-pulse": previewPulse = event.message ?? ""
        case "selected": selectedSession = event.session ?? ""
        case "transcript", "scroll": receive(event)
        default: break
        }
      }
      web.loadPreview()
    }
  #endif

  private let store = TokenStore()
  private(set) var authenticationGeneration = 0
  private var token: String?
  @ObservationIgnored private var drafts: [String: String] = [:]
  private var draftKey: String { "\(origin)\u{0}\(selectedSession)" }
  private weak var web: RoamWebController?

  init() {
    let configuredOrigin = UserDefaults.standard.string(forKey: "PiOrigin")
      ?? Bundle.main.object(forInfoDictionaryKey: "ROAMOrigin") as? String
      ?? ""
    let origin = AppModel.normalizedOrigin(configuredOrigin) ?? ""
    self.origin = origin
    theme = ShellTheme.saved(for: origin)
    selectedSession = origin.isEmpty
      ? ""
      : UserDefaults.standard.string(forKey: "selectedSession.\(origin)") ?? ""
    let saved = origin.isEmpty ? nil : store.read(origin: origin)
    token = saved
    hasToken = saved != nil
  }

  func attach(to web: RoamWebController) {
    self.web = web
    web.onReady = { [weak self] in
      Task { @MainActor in await self?.connect() }
    }
    web.onMessage = { [weak self] event in self?.receive(event) }
    web.load(origin: origin)
  }

  func saveConfiguration() async {
    UserDefaults.standard.set(origin, forKey: "PiOrigin")
    UserDefaults.standard.set(selectedSession, forKey: "selectedSession.\(origin)")
    guard let token else { hasToken = false; return }
    store.save(origin: origin, token: token)
    web?.load(origin: origin)
  }

  func select(_ session: RoamSession) async {
    guard selectedSession != session.id else {
      showingSessions = false
      return
    }
    guard let web else {
      error = "Roam is still connecting."
      return
    }
    showingSessions = false
    await run { try await web.select(session.id) }
  }

  func create() async {
    guard !creatingSession else { return }
    creatingSession = true
    defer { creatingSession = false }
    await run { try await self.web?.create() }
  }

  func submit() async {
    let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty, !sending, let web else { return }
    draft = ""
    sending = true
    defer { sending = false }
    let target = draftKey
    do {
      try await web.submit(text)
    } catch {
      if (drafts[target] ?? "").isEmpty { drafts[target] = text }
      if draftKey == target, draft.isEmpty { draft = text }
      self.error = error.localizedDescription
      status = "Send failed"
    }
  }

  func abort() async {
    await run { try await self.web?.abort() }
  }

  func reconnect() {
    web?.load(origin: origin)
  }

  func setPreference(_ key: String, _ value: String) async {
    await run { try await self.web?.setPreference(key, value) }
  }

  func scrollToLatest() {
    Task { await run { try await self.web?.scrollToBottom() } }
  }

  func scrollToMessage(_ message: String) {
    Task { await run { try await self.web?.scrollToMessage(message) } }
  }

  func updateOrigin(_ value: String) {
    let oldOrigin = origin
    guard let normalized = AppModel.normalizedOrigin(value) else {
      error = "Enter a valid HTTP or HTTPS Pi address."
      return
    }
    guard normalized != oldOrigin else {
      changingOrigin = false
      return
    }
    origin = normalized
    theme = ShellTheme.saved(for: origin)
    authenticationGeneration += 1
    changingOrigin = false
    signOutUnconfirmed = false
    selectedSession = UserDefaults.standard.string(forKey: "selectedSession.\(origin)") ?? ""
    token = store.read(origin: origin)
    hasToken = token != nil
    Task { await saveConfiguration() }
  }

  func authenticated(_ token: String, for origin: String, generation: Int) {
    guard self.origin == origin, authenticationGeneration == generation, !signingOut else { return }
    guard !hasToken || self.token != token else { return }
    self.token = token
    hasToken = true
    signOutUnconfirmed = false
    store.save(origin: origin, token: token)
    UserDefaults.standard.set(origin, forKey: "PiOrigin")
    UserDefaults.standard.set(selectedSession, forKey: "selectedSession.\(origin)")
    error = nil
    status = "Starting"
    web?.load(origin: origin)
  }

  func signOut() {
    authenticationGeneration += 1
    signingOut = true
    let ending = token
    store.remove(origin: origin)
    token = nil
    hasToken = false
    sessions = []
    error = nil
    web?.load(origin: origin)
    Task {
      if let ending { signOutUnconfirmed = await !AuthenticationStore.end(ending, at: origin) }
      await AuthenticationView.clearSavedSession(origin: origin)
      signingOut = false
    }
  }

  private func restoreDraft() {
    draft = drafts[draftKey] ?? ""
  }

  private static func normalizedOrigin(_ value: String) -> String? {
    let input = value.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    guard var components = URLComponents(string: input),
      let scheme = components.scheme?.lowercased(), ["http", "https"].contains(scheme),
      let host = components.host, !host.isEmpty,
      components.user == nil, components.password == nil,
      components.query == nil, components.fragment == nil
    else { return nil }
    components.scheme = scheme
    return components.url?.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
  }

  private func connect() async {
    sessions = []
    error = nil
    guard let token, hasToken else { return }
    await run { try await self.web?.start(origin: self.origin, token: token, session: self.selectedSession) }
  }

  private func run(_ operation: @escaping () async throws -> Void) async {
    do {
      try await operation()
    } catch {
      self.error = error.localizedDescription
      status = "Action failed"
    }
  }

  private func receive(_ event: RoamEvent) {
    switch event.type {
    case "connecting":
      status = "Connecting"
      messages = []
      atBottom = true
      hasUnread = false
      working = false
    case "connected":
      status = "Connected"
      error = nil
    case "theme":
      guard hasToken, event.origin == origin, let theme = event.theme else { return }
      self.theme = theme
      theme.save(for: origin)
    case "socket-open":
      status = "WebSocket open"
    case "reconnecting":
      status = "Reconnecting…"
    case "sessions":
      sessions = event.sessions ?? []
    case "selected":
      if let session = event.session {
        selectedSession = session
        UserDefaults.standard.set(session, forKey: "selectedSession.\(origin)")
      }
    case "transcript":
      if let session = event.session, session != selectedSession { return }
      working = event.working ?? false
      messages = event.entries ?? []
      if !atBottom { hasUnread = true }
    case "scroll":
      atBottom = event.atBottom ?? true
      if atBottom { hasUnread = false }
    case "error":
      error = event.message ?? "Unknown Roam error"
      status = "Connection error"
    default:
      break
    }
  }
}
