import Foundation

struct TranscriptActivity: Equatable {
  let entries: [RoamTranscriptEntry]
  let working: Bool
  let failure: String?
  let since: Double?

  private var stopped: Bool { failure == "aborted" }
  var failed: Bool { !working && !stopped && (failure != nil || entries.last?.status == "Error") }

  var title: String {
    if stopped { return "Stopped" }
    if let label = entries.first?.runLabel { return label }
    if working {
      return entries.last { $0.status == "Running" }.map { "Running \($0.title ?? "tool")" } ?? "Working"
    }
    if failed { return "Run failed" }
    let tools = entries.filter { $0.role == "tool" }
    if tools.count == 1 { return tools[0].title ?? "Used a tool" }
    return tools.isEmpty ? "Thought" : "Used \(tools.count) tools"
  }

  func detail(at now: Date) -> String {
    if let detail = entries.first?.runDetail { return detail }
    let times = entries.flatMap { [$0.timestamp, $0.endedAt].compactMap { $0 } }
    guard let start = times.min() ?? since else { return "" }
    let end = working ? now.timeIntervalSince1970 * 1000 : times.max() ?? start
    let seconds = max(0, Int((end - start) / 1000))
    let duration = seconds >= 60 ? "\(seconds / 60)m \(seconds % 60)s" : "\(seconds)s"
    guard !entries.isEmpty else { return duration }
    return "\(entries.count) \(entries.count == 1 ? "step" : "steps") · \(duration)"
  }
}

struct TranscriptRow: Identifiable, Equatable {
  enum Content: Equatable {
    case user(RoamTranscriptEntry)
    case answer(RoamTranscriptEntry, finished: Bool)
    case thought(RoamTranscriptEntry, open: Bool)
    case activity(TranscriptActivity)
    case queued(RoamQueuedMessage)
    case loading
    case empty
  }

  let id: String
  let content: Content

  func contains(_ message: String) -> Bool {
    if case .activity(let activity) = content { return activity.entries.contains { $0.id == message } }
    return id == message
  }
}

struct TranscriptState {
  var entries: [RoamTranscriptEntry] = []
  var queued: [RoamQueuedMessage] = []
  var working = false
  var failure: String?
  var loading = false

  func rows(detail: Int) -> [TranscriptRow] {
    if entries.isEmpty && queued.isEmpty && !working && failure == nil {
      return [TranscriptRow(id: loading ? "loading" : "empty", content: loading ? .loading : .empty)]
    }
    let lastUser = entries.lastIndex { $0.role == "user" } ?? -1
    let lastActivity = entries.lastIndex { isActivity($0, detail: detail) } ?? -1
    let since = lastUser >= 0 ? entries[lastUser].timestamp : nil
    let current = lastActivity > lastUser
    var rows: [TranscriptRow] = []
    var index = 0
    while index < entries.count {
      let entry = entries[index]
      guard isActivity(entry, detail: detail) else {
        let last = index == entries.count - 1
        rows.append(TranscriptRow(id: entry.id, content: entry.role == "user" ? .user(entry)
          : .answer(entry, finished: entry.runNote != true && !(working && last))))
        index += 1
        continue
      }
      let end = entries[index...].firstIndex { !isActivity($0, detail: detail) } ?? entries.count
      let latest = current && end - 1 == lastActivity
      rows += activityRows(Array(entries[index..<end]), detail: detail, working: working && latest,
        failure: !working && latest ? failure : nil, since: since)
      index = end
    }
    if !current && (working || failure != nil) {
      rows.append(activity([], working: working, failure: working ? nil : failure, since: since))
    }
    let steered = queued.filter { $0.steering == true }
    return rows + (steered + queued.filter { $0.steering != true }).map { TranscriptRow(id: "queued-\($0.id)", content: .queued($0)) }
  }

  private func isActivity(_ entry: RoamTranscriptEntry, detail: Int) -> Bool {
    entry.role == "tool" || entry.role == "reasoning" || (detail == 1 && entry.runNote == true)
  }

  private func activity(_ entries: [RoamTranscriptEntry], working: Bool, failure: String?, since: Double?) -> TranscriptRow {
    TranscriptRow(id: "run-\(entries.first?.id ?? "current")",
      content: .activity(.init(entries: entries, working: working, failure: failure, since: since)))
  }

  private func activityRows(_ steps: [RoamTranscriptEntry], detail: Int, working: Bool, failure: String?, since: Double?) -> [TranscriptRow] {
    guard detail >= 3 else { return [activity(steps, working: working, failure: failure, since: since)] }
    var rows: [TranscriptRow] = []
    var tools: [RoamTranscriptEntry] = []
    for step in steps {
      if step.role == "reasoning" {
        if !tools.isEmpty { rows.append(activity(tools, working: false, failure: nil, since: since)) }
        tools = []
        rows.append(TranscriptRow(id: step.id, content: .thought(step, open: detail == 4)))
        continue
      }
      if detail == 4, !tools.isEmpty {
        rows.append(activity(tools, working: false, failure: nil, since: since))
        tools = []
      }
      tools.append(step)
    }
    if !tools.isEmpty || working || failure != nil {
      rows.append(activity(tools, working: working, failure: failure, since: since))
    }
    return rows
  }
}
