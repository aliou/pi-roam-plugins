import SwiftUI

enum ConversationDelivery: String {
  case steer, followUp
}

struct RoamQueuedMessage: Decodable, Identifiable, Equatable {
  var draftText: String? = nil
  var mentions: [ComposerMention]? = nil
  enum Source: String, Decodable {
    case queued, returned
  }

  let item: Int
  let source: Source
  let text: String
  let canEdit: Bool
  var steering: Bool? = nil
  var id: String { "\(source.rawValue)-\(item)" }
}

struct ConversationSendButton: View {
  let working: Bool
  let hasText: Bool
  let disabled: Bool
  let ink: Color
  let fill: Color
  let tap: () -> Void
  let queue: () -> Void

  private var stopping: Bool { working && !hasText }
  private var queueing: Bool { working && hasText }
  private var label: String { stopping ? "Stop" : queueing ? "Steer" : "Send" }

  var body: some View {
    Image(systemName: stopping ? "stop.fill" : "arrow.up")
      .font(.system(size: stopping ? 13 : 17, weight: .semibold))
      .foregroundStyle(ink)
      .frame(width: 34, height: 34)
      .background(fill, in: Circle())
      .frame(width: 44, height: 44)
      .opacity(disabled ? 0.4 : 1)
      .contentShape(Rectangle())
      .gesture(LongPressGesture(minimumDuration: 0.45).exclusively(before: TapGesture()).onEnded { result in
        guard !disabled else { return }
        switch result {
        case .first: if queueing { queue() }
        case .second: tap()
        }
      })
      .accessibilityRepresentation {
        if queueing {
          accessibleButton.accessibilityAction(named: Text("Queue for after the run"), queue)
        } else {
          accessibleButton
        }
      }
  }

  private var accessibleButton: some View {
    Button(label, action: tap)
      .disabled(disabled)
      .accessibilityIdentifier("conversationSendButton")
  }
}
