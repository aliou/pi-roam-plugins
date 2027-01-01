import Security
import UIKit
import UserNotifications

enum PushLevel: String, Codable, CaseIterable {
  case all, most, needsYou = "needs-you", off, custom

  var title: String {
    switch self {
    case .all: "All"
    case .most: "Most"
    case .needsYou: "Only when Pi needs me"
    case .off: "Off"
    case .custom: "Custom"
    }
  }
}

enum PushEvent: String, CaseIterable {
  case done, needsYou = "needs-you", blocked, stopped

  var text: (title: String, detail: String) {
    switch self {
    case .done: ("Done", "A new final answer")
    case .needsYou: ("Needs you", "A request in the Inbox")
    case .blocked: ("Blocked", "A run failed")
    case .stopped: ("Stopped", "A run was stopped before it finished")
    }
  }
}

struct PushDevice: Decodable {
  let name: String
  var level: PushLevel
  var events: [String: Bool]
  var previews: Bool

  func includes(_ event: PushEvent) -> Bool {
    switch level {
    case .all: true
    case .most: event != .stopped
    case .needsYou: event == .needsYou
    case .off: false
    case .custom: events[event.rawValue] == true
    }
  }
}

struct PushState: Decodable {
  var served = false
  var configured = false
  var device: PushDevice?
  var visible: Bool { (served && configured) || device != nil }
}

struct PushPayload: Equatable, Sendable {
  let session: String
  let request: String?
  let event: String
  let source: String

  init?(_ userInfo: [AnyHashable: Any]) {
    guard let roam = userInfo["roam"] as? [String: Any],
      let session = roam["session"] as? String, Self.validID(session),
      let source = roam["source"] as? String, Self.validSource(source),
      let event = roam["event"] as? String, event.utf8.count <= 16,
      event == "test" || PushEvent(rawValue: event) != nil else { return nil }
    if let raw = roam["request"] {
      guard let request = raw as? String, !request.isEmpty, Self.validID(request) else { return nil }
      self.request = request
    } else {
      request = nil
    }
    self.session = session
    self.event = event
    self.source = source
  }

  func matches(session visibleSession: String?, source activeSource: String?) -> Bool {
    source == activeSource && !session.isEmpty && session == visibleSession
  }

  private static func validSource(_ value: String) -> Bool {
    (1...64).contains(value.utf8.count) && value.utf8.allSatisfy {
      (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || $0 == 45
    }
  }

  private static func validID(_ value: String) -> Bool {
    value.utf8.count <= 128 && value.unicodeScalars.allSatisfy {
      !CharacterSet.controlCharacters.contains($0) && !CharacterSet.whitespacesAndNewlines.contains($0)
    }
  }
}

struct PushTap: Equatable, Sendable {
  let payload: PushPayload
  let received = ContinuousClock.now
  let id = UUID()

  func belongs(to source: String?, now: ContinuousClock.Instant = .now) -> Bool {
    payload.source == source && now < received.advanced(by: .seconds(60))
  }
}

@MainActor
final class NotificationsDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  static weak var receiver: Notifications?
  static var launchTap: PushTap?

  func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return true
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
    let payload = PushPayload(notification.request.content.userInfo)
    return await Self.receiver?.hides(payload) == true ? [] : [.banner, .list, .sound]
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
    guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
      let payload = PushPayload(response.notification.request.content.userInfo) else { return }
    let tap = PushTap(payload: payload)
    await MainActor.run {
      if let receiver = Self.receiver { receiver.receive(tap) }
      else { Self.launchTap = tap }
    }
  }

  func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    Self.receiver?.registered(deviceToken)
  }

  func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
    Self.receiver?.registrationFailed()
  }
}

@MainActor
@Observable
final class Notifications {
  private(set) var state = PushState()
  private(set) var denied = false
  private(set) var busy = false
  private(set) var notice: String?
  private weak var web: RoamWebController?
  private var generation = 0
  private var refreshing = false
  private var acceptsTokens = false
  private var leaving = false
  private var preview = false
  private var previewFailure = false
  private(set) var visibleSession: String?
  private var origin: String?
  private var source: String?
  private var connected = false
  private var pendingTap: PushTap?
  private var expiration: Task<Void, Never>?
  var readyTapID: UUID? { connected ? pendingTap?.id : nil }
  @ObservationIgnored private(set) lazy var installationID = Notifications.loadInstallationID()

  func reset() {
    generation += 1
    state = PushState()
    web = nil
    refreshing = false
    acceptsTokens = false
    busy = false
    notice = nil
    visibleSession = nil
    connected = false
  }

  func hides(_ payload: PushPayload?) -> Bool {
    payload?.matches(session: visibleSession, source: source) == true
  }

  func receive(_ tap: PushTap) {
    guard !leaving, tap.belongs(to: source) else { return }
    pendingTap = tap
    expiration?.cancel()
    expiration = Task { [weak self] in
      do { try await ContinuousClock().sleep(until: tap.received.advanced(by: .seconds(60))) } catch { return }
      if self?.pendingTap?.id == tap.id { self?.pendingTap = nil }
    }
  }

  func takeTap() -> PushTap? {
    guard connected, let tap = pendingTap else { return nil }
    dropTap()
    return tap.belongs(to: source) ? tap : nil
  }

  func allows(_ tap: PushTap) -> Bool { connected && !leaving && tap.belongs(to: source) }

  private func dropTap() {
    pendingTap = nil
    expiration?.cancel()
    expiration = nil
  }

  func setConnected() { connected = true }

  func showSession(_ session: String?) {
    visibleSession = session
    guard let session, !session.isEmpty, let source else { return }
    let active = generation
    Task {
      let center = UNUserNotificationCenter.current()
      let delivered = await center.deliveredNotifications()
      guard active == generation else { return }
      let identifiers = delivered.compactMap { notification in
        PushPayload(notification.request.content.userInfo)?.matches(session: session, source: source) == true
          ? notification.request.identifier : nil
      }
      center.removeDeliveredNotifications(withIdentifiers: identifiers)
    }
  }

  func prepareToLeave() async {
    leaving = true
    acceptsTokens = false
    dropTap()
    source = nil
    origin = nil
    generation += 1
    guard let web else { return }
    let (results, result) = AsyncStream<Void>.makeStream()
    let unregister = Task {
      try? await web.pushCommand("unregisterDevice")
      result.finish()
    }
    let timeout = Task {
      try? await Task.sleep(for: .seconds(3))
      result.finish()
    }
    for await _ in results {}
    unregister.cancel()
    timeout.cancel()
  }

  func attach(origin: String?) {
    if self.origin != origin { dropTap() }
    self.origin = origin
    source = origin.flatMap { Self.installationValue(account: "push-source:\($0)", create: false) }
    leaving = false
    NotificationsDelegate.receiver = self
    if let tap = NotificationsDelegate.launchTap {
      NotificationsDelegate.launchTap = nil
      receive(tap)
    }
  }

  func update(_ state: PushState, web: RoamWebController) {
    guard !leaving else { return }
    self.state = state
    self.web = web
    guard state.configured, state.device != nil, !refreshing else { return }
    refreshing = true
    let active = generation
    Task {
      await checkPermission()
      guard active == generation, !denied, self.state.configured else { return }
      let permission = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
      guard active == generation, permission == .authorized || permission == .provisional || permission == .ephemeral else { return }
      requestToken()
    }
  }

  func checkPermission() async {
    guard !preview else { return }
    denied = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .denied
  }

  func enable() async {
    guard !leaving, !busy, state.configured else { return }
    if preview { return }
    guard installationID != nil else {
      notice = "Couldn’t save this iPhone’s notification ID."
      return
    }
    let active = generation
    notice = nil
    busy = true
    do {
      let center = UNUserNotificationCenter.current()
      let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
      guard active == generation else { return }
      denied = !granted
      if granted { requestToken() } else { busy = false }
    } catch {
      guard active == generation else { return }
      notice = "Couldn’t ask iOS for notification permission."
      busy = false
    }
  }

  private func requestToken() {
    refreshing = true
    acceptsTokens = true
    NotificationsDelegate.receiver = self
    UIApplication.shared.registerForRemoteNotifications()
  }

  func registered(_ data: Data) {
    guard acceptsTokens, state.configured, let web, let origin, let topic = Bundle.main.bundleIdentifier else { return }
    guard let source = Self.installationValue(account: "push-source:\(origin)", create: true) else {
      registrationFailed()
      return
    }
    self.source = source
    let environment: String
    switch Bundle.main.object(forInfoDictionaryKey: "ROAMAPNsEnvironment") as? String {
    case "development": environment = "sandbox"
    case "production": environment = "production"
    default:
      registrationFailed()
      return
    }
    let active = generation
    let token = data.map { String(format: "%02x", $0) }.joined()
    let name = UIDevice.current.name
    busy = true
    Task {
      defer { if active == generation { busy = false } }
      guard active == generation, acceptsTokens else { return }
      do {
        try await web.pushCommand("registerDevice", payload: ["name": name, "topic": topic, "environment": environment, "token": token, "source": source])
        if active == generation { notice = nil }
      } catch {
        if active == generation { notice = "Couldn’t register this iPhone with your Pi." }
      }
    }
  }

  func registrationFailed() {
    guard acceptsTokens else { return }
    busy = false
    notice = "iOS couldn’t register this iPhone for notifications."
  }

  func choose(_ level: PushLevel) async {
    guard var device = state.device else { return }
    device.level = level
    await save(device)
  }

  func choose(_ event: PushEvent, enabled: Bool) async {
    guard var device = state.device else { return }
    device.events = Dictionary(uniqueKeysWithValues: PushEvent.allCases.map { ($0.rawValue, device.includes($0)) })
    device.level = .custom
    device.events[event.rawValue] = enabled
    await save(device)
  }

  func showQuestion(_ visible: Bool) async {
    guard var device = state.device else { return }
    device.previews = visible
    await save(device)
  }

  private func save(_ device: PushDevice) async {
    guard !busy else { return }
    let failure = "Couldn’t save the change. Showing the last settings from your Pi."
    notice = nil
    if preview {
      if previewFailure { notice = failure } else { state.device = device }
      return
    }
    let active = generation
    busy = true
    defer { if active == generation { busy = false } }
    do {
      guard let web else { throw URLError(.notConnectedToInternet) }
      try await web.pushCommand("setPushPreferences", payload: ["level": device.level.rawValue, "events": device.events, "previews": device.previews])
    } catch {
      if active == generation { notice = failure }
    }
  }

  func sendTest() async {
    guard !busy else { return }
    if preview { notice = "Apple accepted the test notification."; return }
    let active = generation
    busy = true
    defer { if active == generation { busy = false } }
    let result = try? await web?.pushCommand("testPush") as? String
    guard active == generation else { return }
    notice = switch result {
    case "sent": "Apple accepted the test notification."
    case "not-configured": "Your Pi isn’t set up to send notifications."
    case "no-device": "This iPhone isn’t registered on your Pi."
    case "rejected": "Apple rejected this iPhone’s registration."
    default: "Couldn’t send the test notification."
    }
  }

  #if DEBUG
    static var previewRequested: Bool { ProcessInfo.processInfo.arguments.contains("--notifications-preview") }
    static var systemPreviewRequested: Bool {
      #if targetEnvironment(simulator)
        previewRequested && ProcessInfo.processInfo.arguments.contains("--notification-system-preview")
      #else
        false
      #endif
    }
    var warmTapFixture: String? { preview ? previewArgument("--notification-tap-warm") : nil }

    func allowSimulatorAlerts() async {
      guard preview, Self.systemPreviewRequested else { return }
      _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }

    func loadPreview() {
      preview = true
      source = "preview-pi"
      NotificationsDelegate.receiver = self
      let arguments = ProcessInfo.processInfo.arguments
      denied = arguments.contains("--notifications-refused")
      previewFailure = arguments.contains("--notifications-failed-change")
      state = PushState(served: true, configured: true, device: denied ? nil : PushDevice(
        name: "This iPhone", level: .most,
        events: ["done": true, "needs-you": true, "blocked": true, "stopped": false], previews: true
      ))
      if let cold = previewArgument("--notification-tap-cold") { receivePreviewTap(cold) }
    }

    func previewConnected() { if preview { setConnected() } }

    func receivePreviewTap(_ fixture: String) {
      let payload = switch fixture {
      case "empty": ["session": "", "event": "test", "source": "preview-pi"]
      case "other": ["session": "conversation", "event": "done", "source": "another-pi"]
      case "legacy": ["session": "conversation", "event": "done"]
      case "malformed": ["session": "conversation", "event": "done", "source": "invalid source"]
      default: ["session": fixture, "event": "done", "source": "preview-pi"]
      }
      if let parsed = PushPayload(["roam": payload]) { receive(PushTap(payload: parsed)) }
    }

    private func previewArgument(_ name: String) -> String? {
      let arguments = ProcessInfo.processInfo.arguments
      guard let index = arguments.firstIndex(of: name), arguments.indices.contains(index + 1) else { return nil }
      return arguments[index + 1]
    }
  #endif

  private static func loadInstallationID() -> String? {
    installationValue(account: "push-installation", create: true)
  }

  private static func installationValue(account: String, create: Bool) -> String? {
    let key: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: Bundle.main.bundleIdentifier ?? "Roam",
      kSecAttrAccount as String: account,
    ]
    let read = key.merging([kSecReturnData as String: true]) { _, new in new }
    var item: CFTypeRef?
    let status = SecItemCopyMatching(read as CFDictionary, &item)
    if status == errSecSuccess, let data = item as? Data { return String(data: data, encoding: .utf8) }
    guard create, status == errSecItemNotFound else { return nil }
    let id = UUID().uuidString
    let record = key.merging([
      kSecValueData as String: Data(id.utf8),
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]) { _, new in new }
    return SecItemAdd(record as CFDictionary, nil) == errSecSuccess ? id : nil
  }
}
