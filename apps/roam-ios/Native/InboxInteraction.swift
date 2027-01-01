import Foundation
import Observation

@MainActor
@Observable
final class InboxInteraction {
  struct Decline {
    enum Phase { case undo, sending, retry }
    let token = UUID()
    let row: InboxRow
    var phase: Phase = .undo
    var notice: String?
  }

  var selected: InboxRow?
  var drafts: [String: String] = [:]
  var selectedChoice: String?
  var sending = false
  var issue: String?
  var settledElsewhere = false
  var pendingDecline: Decline?
  var declineTimer: Task<Void, Never>?

  func open(_ row: InboxRow) {
    guard !sending else { return }
    selectedChoice = nil
    issue = nil
    settledElsewhere = false
    selected = row
  }

  func reconcile(_ state: InboxState) {
    guard let selected, selected.outcome == nil, !sending, state.status == .ready,
      !state.waiting.contains(where: { $0.id == selected.id }) else { return }
    markSettled(state.history.first(where: { $0.id == selected.id }))
  }

  func markSettled(_ row: InboxRow? = nil) {
    settledElsewhere = true
    issue = "This request is no longer waiting. It may have been answered elsewhere."
    if let row { selected = row }
  }

  func reset() {
    declineTimer?.cancel()
    declineTimer = nil
    pendingDecline = nil
    selected = nil
    drafts = [:]
    sending = false
    issue = nil
    selectedChoice = nil
    settledElsewhere = false
  }
}
