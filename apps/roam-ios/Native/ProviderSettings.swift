import SwiftUI

struct ProviderSettingsSnapshot: Decodable {
  struct Provider: Decodable, Identifiable {
    let id: String
    let name: String
    let path: String
    let status: String?
    let count: Int?
    let remove: Bool
    let key: Bool
    let browser: Bool
    let type: String
  }

  struct Kind: Decodable, Identifiable {
    let id: String
    let name: String
    let compatible: Bool
    let key: Bool
    let browser: Bool
  }

  var providers: [Provider]
  let types: [Kind]
  let protocols: [String]
  var model: ModelChoice?
  let canChoose: Bool
}

struct ProviderSettingsView: View {
  let model: AppModel
  let colors: ShellTheme.Colors?
  @State var settings: ProviderSettingsSnapshot
  let webPath: String?
  let updated: (ProviderSettingsSnapshot) -> Void
  @State private var add = ProviderSettingsPreview.requested
  @State private var picker = false
  @State private var removal: ProviderSettingsSnapshot.Provider?
  @State private var resign: ProviderSettingsSnapshot.Provider?
  @State private var keyTarget: ProviderSettingsSnapshot.Provider?
  @State private var busy = false
  @State private var failure: String?
  @State private var watch = ""
  @State private var browser = ProviderBrowser()
  @Environment(\.openURL) private var openURL
  @Environment(\.scenePhase) private var phase

  private var catalog: ModelCatalog {
    #if DEBUG
      if SettingsPreview.requested { return ModelPickerPreview.gateway }
    #endif
    return model.models.catalog
  }
  private var selectedName: String? {
    guard let selected = settings.model else { return nil }
    return catalog.models.first { $0.id == selected.reference }?.name ?? selected.model
  }
  private var connected: Bool { SettingsPreview.requested || model.status == "Connected" }

  var body: some View {
    VStack(spacing: 0) {
      SettingsHeader(title: "Models", parent: "Settings", colors: colors)
      ScrollView {
        VStack(spacing: 12) {
          SettingsGroup(title: "New sessions", colors: colors) {
            if settings.canChoose && connected {
              Button { picker = true } label: { ProviderRow(title: "Default model", detail: selectedName, icon: "cpu", navigates: true) }
                .accessibilityIdentifier("settings-default-model")
            } else {
              ProviderRow(title: "Default model", detail: selectedName, icon: "cpu")
            }
          }
          SettingsGroup(title: "Providers", colors: colors) {
            ForEach(settings.providers) { provider in
              providerRow(provider)
              if provider.id != settings.providers.last?.id || !settings.types.isEmpty { Divider().padding(.leading, 50) }
            }
            if !settings.types.isEmpty && connected {
              Button { add = true } label: { ProviderRow(title: "Add a provider", detail: nil, icon: "plus", navigates: true) }
                .accessibilityIdentifier("settings-add-provider")
            } else if settings.providers.isEmpty {
              ProviderRow(title: "No providers", detail: nil, icon: "cpu")
            }
          }
          if let failure { Text(failure).font(.footnote).accessibilityIdentifier("provider-settings-error") }
        }.padding(.horizontal, 16)
      }
    }
    .buttonStyle(.plain).toolbar(.hidden, for: .navigationBar)
    .fullScreenCover(isPresented: $picker) {
      ModelPicker(catalog: catalog, selected: settings.model?.reference, thinking: nil, colors: colors) { picked, thinking in
        let choice = ModelChoice(provider: picked.provider, model: picked.model, thinking: thinking ?? settings.model?.thinking ?? "medium")
        Task { await save(choice) }
      }
    }
    .sheet(isPresented: $add) {
      AddProviderView(types: settings.types, protocols: settings.protocols, colors: colors,
        submit: submit) { kind in
          await signIn(kind: kind.id, id: "", name: kind.name, fallback: webPath)
        }
        .preferredColorScheme(.dark)
    }
    .sheet(item: $keyTarget) { provider in
      ProviderKeyForm(kind: .init(id: provider.type, name: provider.name, compatible: false, key: true, browser: false),
        id: provider.id, protocols: [], colors: colors, submit: submit)
        .preferredColorScheme(.dark)
    }
    .confirmationDialog("Remove provider?", isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } })) {
      if let removal { Button("Remove", role: .destructive) { Task { await remove(removal) } } }
    }
    .confirmationDialog("Sign in again?", isPresented: Binding(get: { resign != nil }, set: { if !$0 { resign = nil } })) {
      if let resign {
        Button("Sign in again") {
          if resign.key { keyTarget = resign }
          else { Task { await signIn(kind: resign.type, id: resign.id, name: resign.name, fallback: resign.path) } }
        }
      }
    }
    .task {
      guard !SettingsPreview.requested else { return }
      let id = UUID().uuidString
      watch = id
      model.models.open(id)
      await model.loadModels(.start(project: ""), request: id)
    }
    .onDisappear {
      if !watch.isEmpty { let id = watch; Task { try? await model.web?.stopModels(id) } }
    }
    .onChange(of: phase) { if phase == .active { Task { try? await refresh() } } }
  }

  private func providerRow(_ provider: ProviderSettingsSnapshot.Provider) -> some View {
    let sources = catalog.sources.filter { $0.id == provider.id || $0.models.contains { $0.provider == provider.id } }
    let count = provider.count ?? (catalog.status == .ready && !sources.isEmpty ? sources.flatMap(\.models).count : nil)
    let status = provider.status ?? (catalog.status == .ready ? (sources.isEmpty ? "Not offered for new sessions" : sources.compactMap(\.issue).first ?? "Available") : nil)
    let detail = [status, count.map { "\($0) \($0 == 1 ? "model" : "models")" }].compactMap { $0 }.joined(separator: " · ")
    return HStack {
      if let url = url(provider.path) {
        Link(destination: url) { ProviderRow(title: provider.name, detail: detail, icon: "cpu") }
      } else {
        ProviderRow(title: provider.name, detail: detail, icon: "cpu")
      }
      if connected && (provider.remove || provider.key || provider.browser) {
        Menu {
          if provider.key || provider.browser { Button("Sign in again") { resign = provider } }
          if provider.remove { Button("Remove", role: .destructive) { removal = provider } }
        } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44) }.accessibilityLabel("Manage \(provider.name)")
      }
    }
  }

  private func url(_ path: String) -> URL? {
    guard !path.isEmpty, let base = URL(string: model.origin) else { return nil }
    return URL(string: path, relativeTo: base)?.absoluteURL
  }

  private func refresh() async throws {
    guard !SettingsPreview.requested, let web = model.web else { return }
    settings = try await web.providerSettings()
    updated(settings)
  }

  private func save(_ choice: ModelChoice) async {
    if SettingsPreview.requested { settings.model = choice; return }
    guard let web = model.web, connected, !busy else { return }
    busy = true
    defer { busy = false }
    do { try await web.saveDefaultModel(choice); try await refresh() }
    catch { failure = "Could not change the default model." }
  }

  private func remove(_ provider: ProviderSettingsSnapshot.Provider) async {
    guard let web = model.web, connected, !busy else { return }
    busy = true
    defer { busy = false }
    do { try await web.removeProvider(provider.id); try await refresh() }
    catch { failure = "Could not remove this provider." }
  }

  private func submit(_ kind: String, _ id: String, _ key: String, _ name: String, _ api: String, _ address: String) async -> Bool {
    guard !SettingsPreview.requested, connected, let web = model.web else { return false }
    let accepted = await web.submitProviderKey(type: kind, id: id, key: key, name: name, api: api, baseURL: address)
    if accepted { try? await refresh() }
    return accepted
  }

  private func signIn(kind: String, id: String, name: String, fallback: String?) async {
    guard !SettingsPreview.requested, connected, !busy, let web = model.web else { return }
    busy = true
    defer { busy = false }
    let origin = model.origin
    let next = await web.providerBrowser("start", kind: kind, id: id, name: name, ticket: "", callback: "", origin: origin)
    guard origin == model.origin else { return }
    guard let next, let ticket = next.attempt, let address = next.url, let host = next.host, let path = next.path else {
      if let fallback, let address = url(fallback) { openURL(address) }
      return
    }
    let result = await browser.open(address, host: host, path: path)
    if case .callback(let callback) = result, origin == model.origin {
      let completed = await web.providerBrowser("finish", kind: kind, id: id, name: name,
        ticket: ticket, callback: callback.absoluteString, origin: origin)
      if completed?.kind == "done" { try? await refresh(); add = false; return }
      failure = "Could not sign in to this provider."
    }
    _ = await web.providerBrowser("cancel", kind: kind, id: id, name: name, ticket: ticket, callback: "", origin: origin)
    if case .unavailable = result, origin == model.origin, let fallback, let address = url(fallback) { openURL(address) }
  }
}

struct SettingsGroup<Content: View>: View {
  let title: String
  let colors: ShellTheme.Colors?
  var action: AnyView? = nil
  @ViewBuilder let content: () -> Content

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if !title.isEmpty {
        HStack {
          Text(title).font(.footnote.weight(.semibold)).foregroundStyle(colors?[\.secondary] ?? .secondary)
            .accessibilityAddTraits(.isHeader)
          Spacer()
          action
        }.padding(.horizontal, 4).frame(minHeight: 34)
      }
      VStack(spacing: 0, content: content)
        .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
    }
  }
}

struct ProviderRow: View {
  let title: String
  let detail: String?
  let icon: String
  var navigates = false

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: icon).frame(width: 26).foregroundStyle(.secondary).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
        if let detail, !detail.isEmpty { Text(detail).font(.subheadline).foregroundStyle(.secondary) }
      }
      Spacer(minLength: 0)
      if navigates { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.secondary).accessibilityHidden(true) }
    }.padding(.horizontal, 14).frame(minHeight: detail == nil ? 52 : 58)
      .contentShape(Rectangle()).accessibilityElement(children: .combine)
  }
}
