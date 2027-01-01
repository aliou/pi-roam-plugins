import Foundation

struct ModelReference: Codable, Hashable {
  let provider: String
  let model: String
}

struct ModelChoice: Codable, Equatable {
  let provider: String
  let model: String
  let thinking: String
  var reference: ModelReference { ModelReference(provider: provider, model: model) }
}

struct ComposerModelState: Decodable {
  let name: String?
  let choice: ModelChoice?
  let thinking: String?
  let canChoose: Bool

  var label: String? {
    guard let name else { return canChoose ? "Choose a model" : nil }
    return [name, thinking?.capitalized].compactMap { $0 }.joined(separator: " · ")
  }
}

struct PickerModel: Decodable, Identifiable {
  let provider: String
  let model: String
  let name: String
  let source: String
  let thinkingLevels: [String]
  var id: ModelReference { ModelReference(provider: provider, model: model) }

  func visibleThinking(_ desired: String) -> String? {
    guard thinkingLevels.count > 1 else { return nil }
    let order = ["off", "minimal", "low", "medium", "high", "xhigh", "max"]
    guard let start = order.firstIndex(of: desired) else { return nil }
    return order[start...].first { thinkingLevels.contains($0) } ?? thinkingLevels.last
  }
}

struct ModelCatalog: Decodable {
  enum Status: String, Decodable { case loading, ready, failed }

  struct Source: Decodable, Identifiable {
    let id: String
    let name: String
    let issue: String?
    let models: [PickerModel]
  }

  let status: Status
  let issue: String?
  let recent: [PickerModel]
  let sources: [Source]

  var models: [PickerModel] {
    sources.flatMap(\.models)
  }
}

func rankModels(_ models: [PickerModel], query: String, recent: [PickerModel]) -> [PickerModel] {
  let terms = searchWords(query)
  guard !terms.isEmpty else { return [] }
  let recentOrder = recent.map(\.id)
  let matches = models.enumerated().compactMap { index, model -> (PickerModel, Int, Int, Int)? in
    let words = searchWords(model.name) + searchWords(model.source)
    guard terms.allSatisfy({ term in words.contains { $0.contains(term) } }) else { return nil }
    let prefix = terms.allSatisfy { term in words.contains { $0.hasPrefix(term) } }
    return (model, prefix ? 0 : 1, recentOrder.firstIndex(of: model.id) ?? recent.count, index)
  }
  return matches.sorted { ($0.1, $0.2, $0.3) < ($1.1, $1.2, $1.3) }.map(\.0)
}

private func searchWords(_ text: String) -> [Substring] {
  text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
    .split { !$0.isLetter && !$0.isNumber }
}
