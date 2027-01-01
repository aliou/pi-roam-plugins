#if DEBUG
import SwiftUI

struct ModelPickerPreview: View {
  static var requested: Bool {
    searchRequested || gatewayRequested || ProcessInfo.processInfo.arguments.contains("--models-preview")
  }

  static var flowRequested: Bool { ProcessInfo.processInfo.arguments.contains("--model-flow-preview") }
  static var failureRequested: Bool { ProcessInfo.processInfo.arguments.contains("--model-change-failure") }

  static var composer: ComposerModelState {
    ComposerModelState(name: "Opus 5.5", choice: ModelChoice(provider: "claude", model: "opus-5.5", thinking: "medium"),
      thinking: "medium", canChoose: !ProcessInfo.processInfo.arguments.contains("--model-read-only"))
  }

  private static var searchRequested: Bool {
    ProcessInfo.processInfo.arguments.contains("--model-search-preview")
  }

  private static var gatewayRequested: Bool { ProcessInfo.processInfo.arguments.contains("--gateway-search-preview") }

  private static let gateway = ModelCatalog(status: .ready, issue: nil, recent: [], sources: [
    ("neuralwatt/kimi-k3.1-pro", "Neuralwatt"),
    ("synthetic/hf:moonshotai/Kimi-K3.1-Pro", "Synthetic"),
    ("openrouter/moonshotai/kimi-k3.1-pro", "OpenRouter"),
  ].map { model, source in
    ModelCatalog.Source(id: "gateway-\(source)", name: source, issue: nil, models: [
      PickerModel(provider: "gateway", model: model, name: "Kimi K3.1 Pro", source: source, thinkingLevels: [])
    ])
  })

  private let counts = ["claude": 7, "chatgpt": 7, "neuralwatt": 26, "synthetic": 27, "openrouter": 16, "hetzner": 8]
  private static let recent = [
    PickerModel(provider: "claude", model: "opus", name: "Claude Opus 5.6", source: "Claude subscription",
      thinkingLevels: ["off", "low", "medium", "high", "max"]),
    PickerModel(provider: "neuralwatt", model: "kimi", name: "Kimi K3.1 Pro", source: "Neuralwatt", thinkingLevels: []),
    PickerModel(provider: "chatgpt", model: "astra", name: "GPT-6.3 Astra", source: "ChatGPT subscription", thinkingLevels: []),
  ]
  private static let searchRows = [
    PickerModel(provider: "neuralwatt", model: "glm", name: "GLM-5.3", source: "Neuralwatt", thinkingLevels: []),
    PickerModel(provider: "synthetic", model: "glm", name: "GLM-5.3", source: "Synthetic", thinkingLevels: []),
    PickerModel(provider: "hetzner", model: "glm", name: "GLM 5.3", source: "Hetzner Inference", thinkingLevels: []),
    PickerModel(provider: "neuralwatt", model: "glm-flex", name: "GLM 5.3 Flex", source: "Neuralwatt", thinkingLevels: []),
    PickerModel(provider: "neuralwatt", model: "glm-flash", name: "GLM-5.3-Flash", source: "Neuralwatt", thinkingLevels: []),
  ]
  @State private var showing = true
  @State private var choice: String?

  static var catalog: ModelCatalog {
    let rows = recent + searchRows
    let names = [("claude", "Claude subscription"), ("chatgpt", "ChatGPT subscription"), ("neuralwatt", "Neuralwatt"),
      ("synthetic", "Synthetic"), ("openrouter", "OpenRouter"), ("hetzner", "Hetzner Inference")]
    return ModelCatalog(status: .ready, issue: nil, recent: recent, sources: names.map { id, name in
      ModelCatalog.Source(id: id, name: name, issue: nil, models: rows.filter { $0.provider == id })
    })
  }

  var body: some View {
    let colors = ShellTheme.bundled?.dark
    ZStack {
      (colors?[\.canvas] ?? .black).ignoresSafeArea()
      if let choice { Text(choice).accessibilityIdentifier("modelPreviewChoice") }
    }
    .fullScreenCover(isPresented: $showing) {
      ModelPicker(query: Self.gatewayRequested ? "kimi" : Self.searchRequested ? "glm 5.3" : "", catalog: Self.gatewayRequested ? Self.gateway : Self.catalog,
        selected: Self.recent.first?.id, thinking: "medium", colors: colors, focusSearch: Self.searchRequested,
        previewCounts: counts, previewSearch: Self.searchRequested ? ("glm 5.3", Self.searchRows, 13,
          ["neuralwatt": "Neuralwatt 4", "synthetic": "Synthetic 4", "hetzner": "Hetzner 4"]) : nil) { model, level in
        choice = [model.name, model.source, level?.capitalized].compactMap { $0 }.joined(separator: " · ")
      }
    }
    .preferredColorScheme(.dark)
  }
}
#endif
