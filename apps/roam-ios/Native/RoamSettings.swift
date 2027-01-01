import Foundation

struct RoamSettings: Decodable {
  struct Account: Decodable {
    let name: String
    let owner: Bool
  }

  struct ArchivedSession: Decodable, Identifiable {
    let id: String
    let name: String
    let canRestore: Bool
  }

  let account: Account?
  let path: String
  var archive: [ArchivedSession]
}

enum SettingsPreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--settings-preview") || ProviderSettingsPreview.requested || MachinePreview.requested || PluginPreview.requested
    #else
      false
    #endif
  }

  static var content: RoamSettings? {
    #if DEBUG
      RoamSettings(account: .init(name: "Aliou", owner: true), path: "", archive: [
        "Review checkout", "Launch checklist", "Fix empty state", "Check onboarding", "Update search", "Review alerts"
      ].enumerated().map { .init(id: "archive-\($0.offset)", name: $0.element, canRestore: true) })
    #else
      nil
    #endif
  }
}
