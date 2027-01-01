import SwiftUI

typealias ProviderKeySubmission = (String, String, String, String, String, String) async -> Bool

struct AddProviderView: View {
  @Environment(\.dismiss) private var dismiss
  let types: [ProviderSettingsSnapshot.Kind]
  let protocols: [String]
  let colors: ShellTheme.Colors?
  let submit: ProviderKeySubmission
  let signIn: (ProviderSettingsSnapshot.Kind) async -> Void
  @State private var keyType: ProviderSettingsSnapshot.Kind?
  @State private var all = false
  @State private var query = ""

  private let account = [
    ("anthropic", "Sign in with Claude"), ("openai", "Sign in with ChatGPT"), ("github-copilot", "Sign in with a code")
  ]

  private var featured: [ProviderSettingsSnapshot.Kind] { ["openrouter", "google"].compactMap { kind($0, key: true) } }
  private var compatible: ProviderSettingsSnapshot.Kind? { types.first(where: \.compatible) }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Add a provider", handleID: "dismissAddProvider", locked: false) {
      form
    }
  }

  private var form: some View {
    NavigationStack {
      VStack(spacing: 0) {
        ZStack(alignment: .leading) {
          VStack(spacing: 3) {
            Text("Add a provider").font(.headline).accessibilityAddTraits(.isHeader)
            Text(SettingsPreview.requested ? "For every session on This device" : "For every session on this Pi")
              .font(.caption).foregroundStyle(.secondary)
          }.frame(maxWidth: .infinity)
          Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).shellControl(colors) }
            .accessibilityLabel("Close Add a provider")
          Button { all = true } label: { Image(systemName: "magnifyingglass").frame(width: 44, height: 44).shellControl(colors) }
            .accessibilityLabel("Search providers").frame(maxWidth: .infinity, alignment: .trailing)
        }.padding(.horizontal, 16).frame(height: 60)
        ScrollView {
          VStack(spacing: 14) {
            SettingsGroup(title: "With your account", colors: colors) {
              ForEach(account, id: \.0) { item in
                if let provider = kind(item.0, key: false) {
                  browserRow(provider, detail: item.1)
                  if item.0 != account.last?.0 { Divider().padding(.leading, 50) }
                }
              }
            }
            SettingsGroup(title: "With an API key", colors: colors) {
              ForEach(featured) { provider in
                keyRow(provider, title: provider.name)
                Divider().padding(.leading, 50)
              }
              Button { all = true } label: { ProviderRow(title: "All providers", detail: nil, icon: "key", navigates: true) }
            }
            if let compatible {
              SettingsGroup(title: "Your own", colors: colors) { keyRow(compatible, title: compatible.name) }
              Text("Any server that speaks the OpenAI, Anthropic or Google protocol.")
                .font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
            }
          }.padding(.horizontal, 16)
        }
      }
      .toolbar(.hidden, for: .navigationBar)
      .navigationDestination(isPresented: $all) {
        VStack(spacing: 0) {
          SettingsHeader(title: "All providers", parent: "Add a provider", colors: colors)
          TextField("Search providers", text: $query).padding(12).shellControl(colors).padding(.horizontal, 16)
          ScrollView {
            ForEach(types.filter { !$0.compatible }.sorted { $0.name < $1.name }) { provider in
              if query.isEmpty || provider.name.localizedCaseInsensitiveContains(query) {
                if provider.key { keyRow(provider, title: provider.name) }
                if provider.browser { browserRow(provider, detail: "Sign in with your account") }
              }
            }
          }.padding(.horizontal, 16)
        }.toolbar(.hidden, for: .navigationBar)
      }
      .sheet(item: $keyType) { kind in
        ProviderKeyForm(kind: kind, id: "", protocols: protocols, colors: colors) { type, id, key, name, api, address in
          await submit(type, id, key, name, api, address)
        }
      }
    }
    .buttonStyle(.plain)
  }

  private func kind(_ suffix: String, key: Bool) -> ProviderSettingsSnapshot.Kind? {
    types.first { $0.id == "pi.providers.\(suffix)" && (key ? $0.key : $0.browser) }
  }

  private func keyRow(_ provider: ProviderSettingsSnapshot.Kind, title: String) -> some View {
    Button { keyType = provider } label: { ProviderRow(title: title, detail: nil, icon: provider.compatible ? "link" : "key", navigates: true) }
      .accessibilityIdentifier("provider-add-\(provider.id)")
  }

  private func browserRow(_ provider: ProviderSettingsSnapshot.Kind, detail: String) -> some View {
    Button { Task { await signIn(provider) } } label: { ProviderRow(title: provider.name, detail: detail, icon: "globe", navigates: true) }
  }
}

struct ProviderKeyForm: View {
  @Environment(\.dismiss) private var dismiss
  let kind: ProviderSettingsSnapshot.Kind
  let id: String
  let protocols: [String]
  let colors: ShellTheme.Colors?
  let submit: ProviderKeySubmission
  @State private var key = ""
  @State private var name = ""
  @State private var api = ""
  @State private var address = ""
  @State private var busy = false
  @State private var failed = false

  var body: some View {
    VStack(spacing: 0) {
      SettingsHeader(title: kind.name, parent: "Providers", colors: colors)
      Form {
        if kind.compatible {
          TextField("Name", text: $name)
          TextField("Server URL", text: $address).keyboardType(.URL).textInputAutocapitalization(.never)
          Picker("Protocol", selection: $api) {
            ForEach(protocols, id: \.self) { Text($0).tag($0) }
          }
        }
        SecureField("API key", text: $key)
          .textContentType(.none).textInputAutocapitalization(.never).autocorrectionDisabled()
          .accessibilityIdentifier("provider-key")
        Button(id.isEmpty ? "Add provider" : "Sign in") { send() }
          .disabled(busy || key.isEmpty || (kind.compatible && (name.isEmpty || address.isEmpty || api.isEmpty)))
          .accessibilityIdentifier("provider-submit")
        if failed {
          Text("Could not save this provider. Check the key and try again.")
            .font(.footnote).accessibilityIdentifier("provider-key-error")
        }
      }.disabled(busy)
    }
    .onAppear { api = protocols.first ?? "" }
    .onDisappear { key = "" }
    .interactiveDismissDisabled(busy)
  }

  private func send() {
    guard !busy, !key.isEmpty else { return }
    let value = key
    key = ""
    busy = true
    failed = false
    Task {
      let accepted = await submit(kind.id, id, value, name.isEmpty ? kind.name : name, api, address)
      busy = false
      if accepted { dismiss() }
      else { failed = true }
    }
  }
}

enum ProviderSettingsPreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--add-provider-preview")
    #else
      false
    #endif
  }

  static var snapshot: ProviderSettingsSnapshot? {
    #if DEBUG
      .init(providers: [.init(id: "gateway", name: "Gateway", path: "", status: "Available", count: 3,
        remove: false, key: false, browser: false, type: "gateway")], types: [
        .init(id: "pi.providers.anthropic", name: "Anthropic", compatible: false, key: true, browser: true),
        .init(id: "pi.providers.openai", name: "OpenAI", compatible: false, key: true, browser: true),
        .init(id: "pi.providers.github-copilot", name: "GitHub Copilot", compatible: false, key: true, browser: true),
        .init(id: "pi.providers.openrouter", name: "OpenRouter", compatible: false, key: true, browser: false),
        .init(id: "pi.providers.google", name: "Google Gemini", compatible: false, key: true, browser: false),
        .init(id: "pi.providers.compatible", name: "Compatible endpoint", compatible: true, key: true, browser: false),
      ], protocols: ["openai-completions", "anthropic-messages", "google-generative-ai"], model: nil, canChoose: true)
    #else
      nil
    #endif
  }
}
