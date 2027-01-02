import Foundation
import Observation
import UIKit

struct RoamSession: Codable, Hashable, Identifiable {
  let id: String
  var name: String
  let touchedAt: Double
  let working: Bool
  let attention: String
  var project: String? = nil
  var statusLine: String? = nil
  var shortTime: String? = nil
  var actionVersion: String? = nil
}

struct RoamProject: Decodable, Identifiable {
  let id: String
  let name: String
  let count: Int?
  let sessions: [RoamSession]
  var pinned: Bool? = nil
}

struct RoamTranscriptEntry: Codable, Hashable, Identifiable {
  let id: String
  let role: String
  let text: String
  let title: String?
  let status: String?
  let model: String?
  let timestamp: Double?
  let endedAt: Double?
  let tool: String?
  var mentions: [Mention]? = nil
  var review: Bool? = nil
  var runNote: Bool? = nil
  var runLabel: String? = nil
  var runDetail: String? = nil

  struct Mention: Codable, Hashable {
    struct File: Codable, Hashable {
      let machine: String
      let path: String
    }
    let label: String
    let at: Int
    let end: Int
    var session: String? = nil
    var file: File? = nil
    var opens: Bool { session != nil || file != nil }
  }
}

struct RoamRunSteps: Identifiable {
  var id: String { entries.first?.id ?? title }
  let title: String
  let detail: String
  let entries: [RoamTranscriptEntry]
}

struct RoamEvent: Decodable {
  let type: String
  let message: String?
  let session: String?
  var helpers: [RoamHelper]? = nil
  var stopHelpers: Bool? = nil
  var archiveHelpers: Bool? = nil
  var mainHelpers: Bool? = nil
  var helperDetail: String? = nil
  var file: RoamFile? = nil
  var conversation: String? = nil
  var composerUsage: String? = nil
  var composerModel: String? = nil
  var modelState: ComposerModelState? = nil
  var startModel: ComposerModelState? = nil
  var places: SessionPlaces? = nil
  var models: ModelCatalog? = nil
  var modelRequest: String? = nil
  var modelWorkspace: String? = nil
  var person: String? = nil
  let origin: String?
  let sessions: [RoamSession]?
  var searchSessions: [RoamSession]? = nil
  var pinned: [RoamSession]? = nil
  var projects: [RoamProject]? = nil
  let working: Bool?
  let entries: [RoamTranscriptEntry]?
  var order: [String]? = nil
  var reset: Bool? = nil
  var failure: String? = nil
  var moreMessages: Bool? = nil
  let theme: ShellTheme?
  var push: PushState? = nil
  var inbox: InboxState? = nil
  var detail: String? = nil
  var queued: [RoamQueuedMessage]? = nil
  var queueItem: Int? = nil
  var queueSource: RoamQueuedMessage.Source? = nil
  var editQueueItem: Bool? = nil
}

@MainActor
@Observable
final class AppModel {
  let notifications = Notifications()
  let models = ComposerModels()
  var changes = ChangesReview()
  var showingChanges = false
  let subagents = SubagentsState()
  var mentionedFile: RoamFile?
  @ObservationIgnored private var reviewCache: [[String]: ChangesReview] = [:]

  func moveReview(from old: [String], to current: [String]) {
    showingChanges = ChangesPreview.enabled && old[2].isEmpty && !current[2].isEmpty
    changes.presented = false
    if old.prefix(2) != current.prefix(2) { reviewCache.removeAll() }
    else { reviewCache[old] = changes }
    changes = reviewCache.removeValue(forKey: current) ?? ChangesReview()
  }
  var places = SessionPlaces()
  var startProject = ""
  var startMachine: String?
  private(set) var notificationNavigation = 0
  var origin: String
  var theme: ShellTheme?
  var selectedConversation = ""
  var composerUsage: String?
  var composerModel: String?
  var selectedSession: String {
    didSet {
      if selectedSession != oldValue {
        queued = []
        inputNotice = nil
        working = false
        failure = nil
        moreMessages = false
        composerUsage = nil
        composerModel = nil
        models.conversation = nil
      }
      restoreDraft()
    }
  }
  var inbox = InboxState(status: .loading)
  let inboxInteraction = InboxInteraction()
  var sessions: [RoamSession] = []
  var searchSessions: [RoamSession] = []
  var pinned: [RoamSession] = []
  var projects: [RoamProject] = []
  var working = false
  var sending = false
  private var changingQueue = false
  private(set) var queued: [RoamQueuedMessage] = []
  private(set) var queueEditCount = 0
  private(set) var inputNotice: String?
  var creatingSession = false
  var messages: [RoamTranscriptEntry] = []
  private(set) var failure: String?
  private(set) var loadingTranscript = false
  private(set) var moreMessages = false
  var scrollTarget: String?
  @ObservationIgnored private var entries: [String: RoamTranscriptEntry] = [:]
  @ObservationIgnored private var transcripts: [String: (conversation: String, messages: [RoamTranscriptEntry])] = [:]
  @ObservationIgnored private var pendingSelection: String?
  var transcript: TranscriptState {
    TranscriptState(entries: messages, queued: queued, working: working, failure: failure, loading: loadingTranscript)
  }
  var showingOutline = false
  var runSteps: RoamRunSteps?
  private var mentionTrail: [(session: String, conversation: String, title: String?)] = []
  private var mentionNavigationGeneration = 0
  private(set) var mentionTitle: String?
  private(set) var openingMention = false
  var canReturnFromMention: Bool { !mentionTrail.isEmpty }
  var status = "Starting"
  var error: String?
  var draft = "" {
    didSet { drafts[draftKey] = draft }
  }
  var hasToken: Bool
  var changingOrigin = false
  var signingOut = false
  private(set) var signOutUnconfirmed = false
  private var changingServer = false
  #if DEBUG
    var previewReady = false

    func attachPreview(to web: RoamWebController) {
      if SessionPlacePreview.flow {
        places = SessionPlacePreview.places
        if SessionPlacePreview.grows {
          startProject = "webshop"
          models.defaults["webshop"] = ModelPickerPreview.composer
        }
      }
      if Notifications.previewRequested { notifications.loadPreview() }
      inbox = InboxState.previewRequested ? .preview : InboxState(status: .offline)
      if let row = inbox.waiting.first(where: { $0.id == InboxState.previewSheet }) {
        if row.written == true { inboxInteraction.drafts[row.id] = "300 seconds for now. Raise it to an hour once the move has settled." }
        inboxInteraction.open(row)
      }
      self.web = web
      web.onQuoteSelection = { [weak self] text in self?.quote(text) }
      web.onMessage = { [weak self] event in
        guard let self else { return }
        switch event.type {
        case "ready":
          previewReady = true
          notifications.previewConnected()
        case "selected":
          selectedConversation = event.conversation ?? ""
          selectedSession = event.session ?? ""
          if ModelPickerPreview.flowRequested {
            models.conversation = models.previewCreated[selectedSession] ?? ModelPickerPreview.composer
          }
        case "sessions": sessions = event.sessions ?? []
        case "transcript", "scroll-to": receive(event)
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
  private var parkedDrafts: [String: [(text: String, mentions: [ComposerMention])]] = [:]
  private var mentionsByDraft: [String: [ComposerMention]] = [:]
  var draftMentions: [ComposerMention] {
    get { mentionsByDraft[draftKey] ?? [] }
    set { mentionsByDraft[draftKey] = newValue }
  }
  private var draftKey: String { "\(origin)\u{0}\(selectedSession)" }

  func closeRemovedSession(_ id: String) {
    guard selectedSession == id else { return }
    selectedSession = ""
    UserDefaults.standard.removeObject(forKey: "selectedSession.\(origin)")
    messages = []
  }

  func discardDraft(for session: String) {
    let key = "\(origin)\u{0}\(session)"
    drafts.removeValue(forKey: key)
    mentionsByDraft.removeValue(forKey: key)
    parkedDrafts.removeValue(forKey: key)
    if selectedSession == session { restoreDraft() }
  }
  private(set) weak var web: RoamWebController?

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
    notifications.attach(origin: hasToken ? origin : nil)
    self.web = web
    web.onQuoteSelection = { [weak self] text in self?.quote(text) }
    web.onReady = { [weak self] in
      Task { @MainActor in await self?.connect() }
    }
    web.onMessage = { [weak self] event in
      guard let self else { return }
      switch event.type {
      case "selected", "transcript":
        guard hasToken, event.origin == origin else { return }
      default: break
      }
      receive(event)
    }
    web.load(origin: origin)
  }

  func select(_ session: String) async {
    clearMentionTrail()
    guard selectedSession != session || pendingSelection != nil else { return }
    guard let web else {
      error = "Roam is still connecting."
      return
    }
    pendingSelection = session
    selectedConversation = ""
    selectedSession = session
    messages = transcripts[session]?.messages ?? []
    loadingTranscript = messages.isEmpty
    guard !["Connecting", "WebSocket open", "Reconnecting…"].contains(status) else { return }
    await load(session, from: web)
  }

  private func load(_ session: String, from web: RoamWebController) async {
    await run { try await web.select(session) }
    guard pendingSelection == session else { return }
    pendingSelection = nil
    loadingTranscript = false
  }

  func loadOlderMessages() async {
    await run { try await self.web?.olderMessages() }
  }

  func clearMentionTrail() {
    mentionNavigationGeneration += 1
    mentionTrail.removeAll()
    mentionTitle = nil
  }

  func follow(_ mention: RoamTranscriptEntry.Mention) async {
    if let file = mention.file {
      mentionedFile = RoamFile(path: file.path, name: mention.label, kind: "file", machine: file.machine, workspace: selectedSession)
      return
    }
    guard !openingMention, let target = mention.session, target != selectedSession else { return }
    let source = (selectedSession, selectedConversation, mentionTitle)
    if let name = await openMention(target, conversation: "") {
      mentionTrail.append(source)
      mentionTitle = name
    }
  }

  func returnFromMention() async {
    guard let previous = mentionTrail.last, !openingMention else { return }
    if await openMention(previous.session, conversation: previous.conversation) != nil {
      mentionTrail.removeLast()
      mentionTitle = previous.title
    }
  }

  private func openMention(_ session: String, conversation: String) async -> String? {
    guard let web else { return nil }
    openingMention = true
    defer { openingMention = false }
    let generation = authenticationGeneration
    let navigation = mentionNavigationGeneration
    do {
      let name = try await web.openMention(session, conversation: conversation)
      guard generation == authenticationGeneration, navigation == mentionNavigationGeneration, selectedSession == session else { return nil }
      error = nil
      return name
    } catch {
      if generation == authenticationGeneration, navigation == mentionNavigationGeneration {
        self.error = "This session is no longer available or you don’t have access."
      }
      return nil
    }
  }

  func create(firstMessage: String? = nil, project: String = "", machine: String? = nil, mentions: [ComposerMention] = []) async -> String? {
    guard !creatingSession, let web else { return nil }
    creatingSession = true
    defer { creatingSession = false }
    let generation = authenticationGeneration
    let target = ModelTarget.start(project: project)
    let override = models.drafts[project]
    let used = models.state(target)?.choice
    models.issues[target] = nil
    do {
      let session = try await web.create(project: project, choice: override?.choice, machine: machine)
      guard generation == authenticationGeneration else { return nil }
      models.drafts[project] = nil
      if let firstMessage { try await web.submit(firstMessage, to: session, mentions: mentions) }
      guard generation == authenticationGeneration else { return nil }
      if let used { models.remember(used.reference, origin: origin) }
      #if DEBUG
        if ModelPickerPreview.flowRequested { models.previewCreated[session] = override }
      #endif
      return session
    } catch {
      if generation == authenticationGeneration {
        if override != nil || machine != nil || !project.isEmpty || places.withoutProject { models.issues[target] = "Session not started. \(error.localizedDescription)" }
        else { self.error = error.localizedDescription }
      }
      return nil
    }
  }

  var hasDraft: Bool { !draftMentions.isEmpty || !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  var inputBusy: Bool { sending || changingQueue }

  func updateDraft(_ text: String) {
    draft = text.isEmpty && draftMentions.isEmpty ? nextDraft(for: draftKey) : text
  }

  private func nextDraft(for key: String) -> String {
    guard let next = parkedDrafts[key]?.first else { return "" }
    parkedDrafts[key]?.removeFirst()
    mentionsByDraft[key] = next.mentions
    return next.text
  }

  func submit(delivery: ConversationDelivery = .steer) async {
    guard hasDraft, !inputBusy, let web, !selectedSession.isEmpty else { return }
    let snapshot = draft
    let sentMentions = draftMentions
    sending = true
    inputNotice = nil
    defer { sending = false }
    let target = draftKey
    let session = selectedSession
    let generation = authenticationGeneration
    let model = models.conversation?.choice
    do {
      try await web.submit(snapshot, to: session, delivery: delivery, mentions: sentMentions)
      if generation == authenticationGeneration, let model { models.remember(model.reference, origin: origin) }
      guard generation == authenticationGeneration,
        let current = drafts[target], current.hasPrefix(snapshot) else { return }
      let suffix = String(current.dropFirst(snapshot.count))
      let length = snapshot.utf16.count
      let currentMentions = mentionsByDraft[target] ?? []
      guard currentMentions.filter({ $0.at < length }) == sentMentions else { return }
      mentionsByDraft[target] = currentMentions.filter { $0.at >= length }.map {
        var mention = $0
        mention.at -= length
        mention.end -= length
        return mention
      }
      drafts[target] = suffix.isEmpty ? nextDraft(for: target) : suffix
      if draftKey == target { restoreDraft() }
    } catch {
      guard generation == authenticationGeneration, target == draftKey else { return }
      inputNotice = "Message not sent. \(error.localizedDescription)"
    }
  }

  func takeQueueItem(_ message: RoamQueuedMessage, edit: Bool) async {
    guard !inputBusy, let web else { return }
    let target = draftKey
    let generation = authenticationGeneration
    changingQueue = true
    inputNotice = nil
    defer { changingQueue = false }
    do {
      let taken = try await web.takeQueueItem(message, in: selectedSession)
      guard generation == authenticationGeneration else { return }
      if target == draftKey { queued.removeAll { $0.id == message.id } }
      guard taken else {
        if target == draftKey { inputNotice = "This message is no longer in the queue." }
        return
      }
      guard edit else { return }
      let saved = drafts[target] ?? ""
      let mentions = mentionsByDraft[target] ?? []
      if !saved.isEmpty || !mentions.isEmpty { parkedDrafts[target, default: []].append((saved, mentions)) }
      drafts[target] = message.draftText ?? message.text
      mentionsByDraft[target] = message.mentions ?? []
      if target == draftKey {
        restoreDraft()
        queueEditCount += 1
      }
    } catch {
      if generation == authenticationGeneration, target == draftKey { inputNotice = error.localizedDescription }
    }
  }

  func abort() async {
    await run { try await self.web?.abort() }
  }

  func reconnect() {
    guard !signingOut, !changingServer else { return }
    clearSessionLists()
    web?.load(origin: origin)
  }

  func showConversation(_ session: String) async {
    await run { try await self.web?.showConversation(session) }
    guard session == selectedSession else { return }
    await refreshReview(awakeOnly: true)
  }

  private func refreshReview(awakeOnly: Bool) async {
    let session = selectedSession
    let conversation = selectedConversation
    let review = changes
    guard !session.isEmpty, let web else { return }
    let read: ChangesReview.Read = { command, value in
      return try await web.changes(session, conversation, command, value)
    }
    if !awakeOnly && review.presented && review.scope == "branch" { await review.load(showPatch: false, read) }
    await review.load(showPatch: !awakeOnly && review.presented, awakeOnly: awakeOnly, read)
  }

  func moreInboxHistory() async {
    guard hasToken, !signingOut, !changingServer, let web else { return }
    try? await web.moreInboxHistory()
  }

  func refreshInbox() async {
    guard hasToken, !signingOut, !changingServer, let web else { return }
    try? await web.refreshInbox()
  }

  func answerInbox(_ row: InboxRow, text: String) async {
    let interaction = inboxInteraction
    guard interaction.selected?.id == row.id, !interaction.sending, !interaction.settledElsewhere, row.canAnswer else { return }
    let generation = authenticationGeneration
    interaction.sending = true
    interaction.issue = nil
    if row.choices != nil { interaction.selectedChoice = text }
    defer { if generation == authenticationGeneration { interaction.sending = false } }
    do {
      let sent = try await sendInboxAnswer(row, text: text)
      guard generation == authenticationGeneration, interaction.selected?.id == row.id else { return }
      if sent {
        interaction.drafts.removeValue(forKey: row.id)
        interaction.selected = nil
      } else {
        interaction.markSettled(inbox.history.first(where: { $0.id == row.id }))
      }
    } catch {
      guard generation == authenticationGeneration, interaction.selected?.id == row.id else { return }
      interaction.issue = "Answer not sent. \(error.localizedDescription)"
    }
  }

  private func sendInboxAnswer(_ row: InboxRow, text: String) async throws -> Bool {
    #if DEBUG
      if InboxState.previewRequested {
        var closed = row
        closed.outcome = "resolved"
        closed.youAnswered = true
        closed.answerText = text
        closed.previewTime = "now"
        inbox.waiting.removeAll { $0.id == row.id }
        inbox.history.insert(closed, at: 0)
        return true
      }
    #endif
    guard hasToken, !signingOut, !changingServer, status == "Connected", let web else { throw URLError(.notConnectedToInternet) }
    return try await web.answerInboxRequest(row.id, text: text)
  }

  func scheduleInboxDecline(_ row: InboxRow) {
    let interaction = inboxInteraction
    guard row.canDecline == true, interaction.pendingDecline == nil, !signingOut, !changingServer else { return }
    let pending = InboxInteraction.Decline(row: row)
    interaction.pendingDecline = pending
    interaction.selected = nil
    interaction.declineTimer = Task { [weak self] in
      do { try await Task.sleep(for: .seconds(5)) } catch { return }
      guard let self, inboxInteraction.pendingDecline?.token == pending.token else { return }
      flushInboxDecline()
    }
  }

  func undoInboxDecline() {
    guard inboxInteraction.pendingDecline?.phase == .undo else { return }
    inboxInteraction.declineTimer?.cancel()
    inboxInteraction.pendingDecline = nil
  }

  func flushInboxDecline(retry: Bool = false) {
    let interaction = inboxInteraction
    guard let pending = interaction.pendingDecline, !signingOut, !changingServer,
      pending.phase == .undo || (retry && pending.phase == .retry) else { return }
    interaction.declineTimer?.cancel()
    interaction.pendingDecline?.phase = .sending
    let generation = authenticationGeneration
    Task {
      let background = UIApplication.shared.beginBackgroundTask(withName: "Decline inbox request")
      defer { if background != .invalid { UIApplication.shared.endBackgroundTask(background) } }
      do {
        try await sendInboxDecline(pending.row)
        guard generation == authenticationGeneration, interaction.pendingDecline?.token == pending.token else { return }
        interaction.pendingDecline = nil
      } catch {
        guard generation == authenticationGeneration, interaction.pendingDecline?.token == pending.token else { return }
        interaction.pendingDecline?.phase = .retry
        interaction.pendingDecline?.notice = status == "Connected"
          ? "Decline not confirmed. \(error.localizedDescription)"
          : "Inbox is offline. The decline is still waiting to send."
      }
    }
  }

  private func sendInboxDecline(_ row: InboxRow) async throws {
    #if DEBUG
      if InboxState.previewRequested {
        var closed = row
        closed.outcome = "declined"
        closed.youDeclined = true
        closed.canDecline = false
        closed.previewTime = "now"
        inbox.waiting.removeAll { $0.id == row.id }
        inbox.history.insert(closed, at: 0)
        return
      }
    #endif
    guard hasToken, !signingOut, !changingServer, status == "Connected", let web else { throw URLError(.notConnectedToInternet) }
    try await web.declineInboxRequest(row.id)
  }

  func openInboxSession(_ row: InboxRow) async -> String? {
    guard let session = row.session else { return nil }
    clearMentionTrail()
    return await openMention(session, conversation: row.conversation ?? "")
  }

  func notificationRequest(_ tap: PushTap) async -> InboxRow? {
    guard let id = tap.payload.request, notifications.allows(tap) else { return nil }
    #if DEBUG
      if InboxState.previewRequested { return inbox.waiting.first(where: { $0.id == id }) }
    #endif
    let active = authenticationGeneration
    guard let web, let row = try? await web.waitingInboxRequest(id),
      active == authenticationGeneration, notifications.allows(tap) else { return nil }
    return row
  }

  func openNotification(_ tap: PushTap) async -> Bool {
    let active = authenticationGeneration
    guard notifications.allows(tap), let web else { return false }
    let session = tap.payload.session
    if !session.isEmpty {
      do {
        _ = try await web.openMention(session, conversation: "")
      } catch {
        if active == authenticationGeneration, notifications.allows(tap) {
          self.error = "This session is no longer available or you don’t have access."
        }
        return false
      }
    }
    guard active == authenticationGeneration, notifications.allows(tap) else { return false }
    clearMentionTrail()
    changingOrigin = false
    showingOutline = false
    runSteps = nil
    notificationNavigation += 1
    return true
  }

  func setPreference(_ key: String, _ value: String) async {
    await run { try await self.connectedWeb().setPreference(key, value) }
  }

  func search(_ query: String, project: String) async throws -> RoamSearchResults {
    guard let web else { throw URLError(.notConnectedToInternet) }
    return try await web.search(query, project: project)
  }

  func cancelSearch() async {
    try? await web?.cancelSearch()
  }

  func openSearchMessage(_ hit: RoamSearchHit) async -> Bool {
    guard let web else { return false }
    let generation = authenticationGeneration
    do {
      try await web.openSearchMessage(hit)
      if generation == authenticationGeneration, selectedSession == hit.session { clearMentionTrail() }
      return generation == authenticationGeneration && selectedSession == hit.session
    } catch {
      if generation == authenticationGeneration { self.error = error.localizedDescription }
      return false
    }
  }

  func updateOrigin(_ value: String) {
    guard !changingServer, !signingOut else { return }
    let oldOrigin = origin
    guard let normalized = AppModel.normalizedOrigin(value) else {
      error = "Enter a valid HTTP or HTTPS Pi address."
      return
    }
    guard normalized != oldOrigin else {
      changingOrigin = false
      return
    }
    changingServer = true
    Task {
      await notifications.prepareToLeave()
      switchOrigin(to: normalized)
      changingServer = false
    }
  }

  private func switchOrigin(to normalized: String) {
    clearTranscripts()
    inboxInteraction.reset()
    models.resetAccount()
    clearSessionLists()
    origin = normalized
    theme = ShellTheme.saved(for: origin)
    authenticationGeneration += 1
    changingOrigin = false
    signOutUnconfirmed = false
    selectedSession = UserDefaults.standard.string(forKey: "selectedSession.\(origin)") ?? ""
    token = store.read(origin: origin)
    hasToken = token != nil
    UserDefaults.standard.set(origin, forKey: "PiOrigin")
    web?.load(origin: origin)
  }

  func authenticated(_ token: String, for origin: String, generation: Int) {
    guard self.origin == origin, authenticationGeneration == generation, !signingOut, !changingServer else { return }
    guard !hasToken || self.token != token else { return }
    models.resetAccount()
    self.token = token
    hasToken = true
    signOutUnconfirmed = false
    store.save(origin: origin, token: token)
    UserDefaults.standard.set(origin, forKey: "PiOrigin")
    UserDefaults.standard.set(selectedSession, forKey: "selectedSession.\(origin)")
    error = nil
    status = "Starting"
    clearSessionLists()
    web?.load(origin: origin)
  }

  func signOut() {
    guard !signingOut, !changingServer else { return }
    inboxInteraction.reset()
    models.resetAccount()
    inbox = InboxState(status: .loading)
    authenticationGeneration += 1
    signingOut = true
    let ending = token
    Task {
      await notifications.prepareToLeave()
      finishSignOut()
      if let ending { signOutUnconfirmed = await !AuthenticationStore.end(ending, at: origin) }
      await AuthenticationView.clearSavedSession(origin: origin)
      signingOut = false
    }
  }

  private func clearTranscripts() {
    messages = []
    entries = [:]
    transcripts = [:]
    pendingSelection = nil
    scrollTarget = nil
  }

  private func finishSignOut() {
    clearTranscripts()
    store.remove(origin: origin)
    token = nil
    hasToken = false
    clearSessionLists()
    error = nil
    web?.load(origin: origin)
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

  private func clearSessionLists() {
    inbox = InboxState(status: .loading)
    notifications.reset()
    sessions = []
    searchSessions = []
    pinned = []
    projects = []
    queued = []
    inputNotice = nil
  }

  private func connect() async {
    guard !signingOut, !changingServer else { return }
    clearSessionLists()
    error = nil
    guard let token, hasToken else { return }
    notifications.attach(origin: origin)
    await run {
      try await self.web?.start(origin: self.origin, token: token, session: self.selectedSession,
                                device: self.notifications.installationID ?? "")
    }
  }

  private func run(_ operation: @escaping () async throws -> Void) async {
    do {
      try await operation()
    } catch {
      self.error = error.localizedDescription
      status = "Action failed"
    }
  }

  private func connectedWeb() throws -> RoamWebController {
    guard let web else { throw URLError(.notConnectedToInternet) }
    return web
  }

  private func receive(_ event: RoamEvent) {
    switch event.type {
    case "connecting":
      subagents.reset()
      clearSessionLists()
      models.resetConnection()
      status = "Connecting"
      loadingTranscript = messages.isEmpty
      working = false
    case "connected":
      status = "Connected"
      error = nil
      if let pendingSelection, let web { Task { await load(pendingSelection, from: web) } }
      else { loadingTranscript = false }
      if event.origin == origin, models.person != event.person {
        models.drafts = [:]
        models.person = event.person
      }
      if hasToken, event.origin == origin { notifications.setConnected() }
      if hasToken, event.origin == origin, inboxInteraction.pendingDecline?.phase == .retry { flushInboxDecline(retry: true) }
    case "theme":
      guard hasToken, event.origin == origin, let theme = event.theme else { return }
      self.theme = theme
      theme.save(for: origin)
    case "push":
      guard hasToken, event.origin == origin, let state = event.push, let web else { return }
      notifications.update(state, web: web)
    case "socket-open":
      status = "WebSocket open"
    case "inbox":
      guard hasToken, !signingOut, !changingServer, event.origin == origin, let inbox = event.inbox else { return }
      self.inbox = inbox
      inboxInteraction.reconcile(inbox)
    case "models":
      guard hasToken, event.origin == origin, let request = event.modelRequest,
        request == models.request, let catalog = event.models else { return }
      models.catalog = catalog
    case "places":
      guard hasToken, event.origin == origin, let places = event.places else { return }
      self.places = places
    case "start-model":
      guard hasToken, event.origin == origin, let project = event.modelWorkspace,
        let state = event.startModel else { return }
      models.defaults[project] = state
    case "reconnecting":
      inbox.status = .offline
      notifications.reset()
      models.resetConnection()
      status = "Reconnecting…"
    case "sessions":
      guard hasToken, event.origin == origin else { return }
      sessions = event.sessions ?? []
      searchSessions = event.searchSessions ?? []
      pinned = event.pinned ?? []
      projects = event.projects ?? []
    case "selected":
      if let session = event.session {
        guard pendingSelection == nil || pendingSelection == session else { return }
        pendingSelection = nil
        if transcripts[session]?.conversation != event.conversation { messages = [] }
        if selectedConversation != event.conversation { models.conversation = nil }
        selectedConversation = event.conversation ?? ""
        selectedSession = session
        UserDefaults.standard.set(session, forKey: "selectedSession.\(origin)")
      }
    case "transcript":
      if let session = event.session, session != selectedSession { return }
      if let key = event.conversation, key != selectedConversation { return }
      composerUsage = event.composerUsage
      composerModel = event.composerModel
      #if DEBUG
        if !ModelPickerPreview.flowRequested { models.conversation = event.modelState }
      #else
        models.conversation = event.modelState
      #endif
      let ended = working && event.working == false
      working = event.working ?? false
      if ended && !ChangesPreview.views {
        Task { await refreshReview(awakeOnly: false) }
      }
      queued = event.queued ?? []
      failure = event.failure
      moreMessages = event.moreMessages ?? false
      receiveEntries(event)
    case "subagents", "helper-detail":
      guard event.origin == origin, event.session == selectedSession else { return }
      subagents.receive(event)
    case "scroll-to":
      if event.session == selectedSession { scrollTarget = event.message }
    case "error":
      if inbox.status == .loading { inbox.status = .offline }
      error = event.message ?? "Unknown Roam error"
      status = "Connection error"
    default:
      break
    }
  }

  private func receiveEntries(_ event: RoamEvent) {
    loadingTranscript = false
    let received = event.entries ?? []
    guard let order = event.order else {
      messages = received
      return
    }
    if event.reset == true { entries = [:] }
    for entry in received { entries[entry.id] = entry }
    messages = order.compactMap { entries[$0] }
    transcripts[selectedSession] = (selectedConversation, messages)
  }

  func quote(_ text: String) {
    let quotation = text.split(separator: "\n", omittingEmptySubsequences: false).map { "> \($0)" }.joined(separator: "\n")
    draft = draft.isEmpty ? quotation + "\n\n" : draft + "\n\n" + quotation + "\n\n"
  }

  func fileViewer(_ file: RoamFile) -> FileViewer {
    let session = selectedSession
    let generation = authenticationGeneration
    let quoteInSession: ((String) -> Void)? = session.isEmpty ? nil : { text in
      guard self.selectedSession == session, self.authenticationGeneration == generation else { return }
      self.quote(text)
    }
    return FileViewer(file: file, colors: (theme ?? .bundled)?.dark, read: { download in
      guard self.authenticationGeneration == generation, let web = self.web else { return .init(kind: "failed") }
      return try await web.files(download ? "download" : "open", file.workspace, file.machine, file.path)
    }, markdown: { text in try await self.web?.fileMarkdown(text) ?? "" }, quote: quoteInSession)
  }
}
