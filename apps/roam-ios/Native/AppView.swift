import SwiftUI

struct AppView: View {
  @Bindable var model: AppModel
  @State private var web = RoamWebController()
  @State private var originDraft = ""
  private var shellPreview: Bool {
    #if DEBUG
      SettingsPreview.requested || BoardPreview.requested || SubagentsPreview.requested || ChangesPreview.views || Notifications.previewRequested || InboxState.previewRequested || ModelPickerPreview.flowRequested || SessionPlacePreview.flow || !Set(ProcessInfo.processInfo.arguments).isDisjoint(with: ["--shell-preview", "--design-preview", "--creation-preview"])
    #else
      false
    #endif
  }

  private var scheme: ColorScheme? {
    #if DEBUG
      if SettingsPreview.requested || BoardPreview.requested || SubagentsPreview.requested || ChangesPreview.views || Notifications.previewRequested || InboxState.previewRequested || ModelPickerPreview.flowRequested || SessionPlacePreview.flow { return .dark }
    #endif
    return model.theme?.scheme
  }

  var body: some View {
    Group {
      if shellPreview {
        ShellView(model: model, web: web, disconnected: shellPreview)
      } else if model.hasToken {
        ShellView(model: model, web: web, disconnected: shellPreview)
          .sheet(isPresented: $model.changingOrigin) { NavigationStack { originEditor } }
          .sheet(item: $model.mentionedFile) { model.fileViewer($0) }
      } else if model.origin.isEmpty || model.changingOrigin {
        NavigationStack { originEditor }
      } else if model.signingOut {
        ProgressView("Signing out…")
      } else {
        AuthenticationView(
          origin: model.origin,
          generation: model.authenticationGeneration,
          signOutUnconfirmed: model.signOutUnconfirmed,
          theme: model.theme,
          onToken: model.authenticated,
          editOrigin: { model.changingOrigin = true }
        )
        .id(model.origin)
      }
    }
    .task {
      #if DEBUG
        if shellPreview {
          model.attachPreview(to: web)
          return
        }
      #endif
      model.attach(to: web)
    }
    .preferredColorScheme(scheme)
    .onChange(of: [model.origin, String(model.authenticationGeneration), model.selectedSession, model.selectedConversation]) { old, current in
      model.moveReview(from: old, to: current)
    }
    .alert("Roam error", isPresented: Binding(
      get: { model.error != nil },
      set: { if !$0 { model.error = nil } }
    )) {
      Button("Dismiss") { model.error = nil }
      if model.hasToken, !model.changingOrigin {
        Button("Reconnect") { model.reconnect() }
      }
    } message: {
      Text(model.error ?? "")
    }
  }

  private var originEditor: some View {
    Form {
      Section("Tailnet Pi") {
        TextField("https://pi.example", text: $originDraft)
          .keyboardType(.URL)
          .textContentType(.URL)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
        Text("The Pi needs the Tailscale IDP plugin and a linked identity.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
      Button("Continue") { model.updateOrigin(originDraft) }
        .disabled(originDraft.isEmpty)
    }
    .navigationTitle("Connect to Roam")
    .toolbar {
      if model.hasToken {
        Button("Cancel") { model.changingOrigin = false }
      }
    }
    .onAppear { originDraft = model.origin }
  }
}
