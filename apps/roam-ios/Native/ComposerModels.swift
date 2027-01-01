import SwiftUI

struct ModelChangeError: LocalizedError {
  let reason: String
  var errorDescription: String? { reason }
}

enum ModelTarget: Hashable {
  case conversation(session: String, key: String)
  case start(project: String)

  var workspace: String {
    switch self {
    case .conversation(let session, _): session
    case .start(let project): project
    }
  }

  var agents: String {
    switch self {
    case .conversation: "own"
    case .start: "new"
    }
  }
}

@MainActor @Observable
final class ComposerModels {
  var person: String?
  var conversation: ComposerModelState?
  var defaults: [String: ComposerModelState] = [:]
  var drafts: [String: ComposerModelState] = [:]
  var issues: [ModelTarget: String] = [:]
  var changing: Set<ModelTarget> = []
  var catalog = ModelCatalog(status: .loading, issue: nil, recent: [], sources: [])
  var request: String?
  #if DEBUG
    var previewCreated: [String: ComposerModelState] = [:]
  #endif

  func state(_ target: ModelTarget) -> ComposerModelState? {
    switch target {
    case .conversation: conversation
    case .start(let project): drafts[project] ?? defaults[project]
    }
  }

  func resetConnection() {
    request = nil
    conversation = nil
    defaults = [:]
    catalog = ModelCatalog(status: .loading, issue: nil, recent: [], sources: [])
    changing = []
    issues = [:]
  }

  func resetAccount() {
    resetConnection()
    person = nil
    drafts = [:]
  }

  func open(_ request: String) {
    self.request = request
    catalog = ModelCatalog(status: .loading, issue: nil, recent: [], sources: [])
  }

  func recents(origin: String) -> [ModelReference] {
    guard let person, let data = UserDefaults.standard.data(forKey: key(origin, person)) else { return [] }
    return (try? JSONDecoder().decode([ModelReference].self, from: data)) ?? []
  }

  func remember(_ model: ModelReference, origin: String) {
    guard let person else { return }
    let rows = [model] + recents(origin: origin).filter { $0 != model }
    guard let encoded = try? JSONEncoder().encode(Array(rows.prefix(12))) else { return }
    UserDefaults.standard.set(encoded, forKey: key(origin, person))
  }

  private func key(_ origin: String, _ person: String) -> String {
    ["roam.models.recent", origin, person].joined(separator: "\n")
  }
}

struct ComposerModelControl: View {
  let model: AppModel
  let web: RoamWebController
  let target: ModelTarget
  let fallback: String?
  let colors: ShellTheme.Colors?
  let canOpen: Bool
  let resignComposer: () -> Void
  @State private var request: String?

  private var state: ComposerModelState? { model.models.state(target) }

  var body: some View {
    if let label = state?.label ?? fallback {
      Group {
        if state?.canChoose == true && canOpen {
          Button {
            resignComposer()
            let id = UUID().uuidString
            model.models.open(id)
            request = id
          } label: {
            HStack(spacing: 5) {
              Text(label)
              Image(systemName: "chevron.down").font(.caption2.weight(.semibold)).accessibilityHidden(true)
            }
            .padding(.horizontal, 8)
            .frame(minHeight: 30)
            .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
            .frame(minHeight: 44)
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .disabled(model.models.changing.contains(target))
          .accessibilityIdentifier("composerModelButton")
        } else {
          Text(label).accessibilityIdentifier("composerModelLabel")
        }
      }
      .font(.subheadline)
      .fullScreenCover(isPresented: Binding(get: { request != nil }, set: { if !$0 { request = nil } })) {
        let id = request ?? ""
        ModelPicker(catalog: model.models.catalog, selected: state?.choice?.reference,
          thinking: state?.thinking, colors: colors) { picked, thinking in
          let level = thinking ?? state?.choice?.thinking ?? "medium"
          Task { await model.chooseModel(picked, thinking: level, target: target) }
        }
        .task { await model.loadModels(target, request: id) }
        .onDisappear { Task { try? await web.stopModels(id) } }
      }
    }
  }
}

struct ComposerModelNotice: View {
  let issue: String?
  let colors: ShellTheme.Colors?

  var body: some View {
    if let issue {
      Text(issue)
        .font(.footnote)
        .foregroundStyle(colors?[\.negative] ?? .red)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .accessibilityAddTraits(.updatesFrequently)
        .accessibilityIdentifier("composerModelIssue")
    }
  }
}

extension AppModel {
  func showStartModel(_ project: String?) async {
    #if DEBUG
      if ModelPickerPreview.flowRequested {
        if let project { models.defaults[project] = ModelPickerPreview.composer }
        return
      }
    #endif
    try? await web?.watchStartModel(project)
  }

  func loadModels(_ target: ModelTarget, request: String) async {
    guard models.request == request, let web else { return }
    #if DEBUG
      if ModelPickerPreview.flowRequested {
        models.catalog = ModelPickerPreview.catalog
        return
      }
    #endif
    do {
      try await web.watchModels(target, request: request, recent: models.recents(origin: origin))
    } catch {
      guard models.request == request else { return }
      models.catalog = ModelCatalog(status: .failed, issue: error.localizedDescription, recent: [], sources: [])
    }
  }

  func chooseModel(_ picked: PickerModel, thinking: String, target: ModelTarget) async {
    guard models.state(target)?.canChoose == true, !models.changing.contains(target), let web else { return }
    let choice = ModelChoice(provider: picked.provider, model: picked.model, thinking: thinking)
    let next = ComposerModelState(name: picked.name, choice: choice, thinking: picked.visibleThinking(thinking), canChoose: true)
    models.issues[target] = nil
    switch target {
    case .start(let project): models.drafts[project] = next
    case .conversation(let session, let key):
      guard selectedSession == session, selectedConversation == key else { return }
      guard choice != models.conversation?.choice else { return }
      #if DEBUG
        if ModelPickerPreview.flowRequested {
          models.conversation = next
          return
        }
      #endif
      let generation = authenticationGeneration
      models.changing.insert(target)
      do {
        try await web.changeModel(session: session, conversation: key, choice: choice)
        guard generation == authenticationGeneration else { return }
        models.remember(choice.reference, origin: origin)
      } catch {
        guard generation == authenticationGeneration else { return }
        models.issues[target] = "Model not changed. \(error.localizedDescription)"
      }
      if generation == authenticationGeneration { models.changing.remove(target) }
    }
  }
}
