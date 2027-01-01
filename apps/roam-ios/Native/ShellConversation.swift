import SwiftUI

extension ShellView {
  var transcriptInteractive: Bool { conversation && !model.showingSessions && !searching }
  var keyboardGap: CGFloat { keyboardVisible ? 10 : 0 }
  var helpersMode: String {
    guard scenePhase == .active, !shownSession.isEmpty, rowConnection == "Connected",
      !disconnected || SubagentsPreview.requested else { return "off" }
    if model.subagents.showing { return "list" }
    return transcriptInteractive && !keyboardVisible && !composerFocused ? "shelf" : "off"
  }
  var conversationDetailKey: String {
    ["roam.detail", model.origin, model.selectedSession, model.selectedConversation].joined(separator: "\n")
  }
  private var conversationModelTarget: ModelTarget { .conversation(session: model.selectedSession, key: model.selectedConversation) }

  var helpersObservationKey: [String] {
    [model.origin, shownSession, model.selectedConversation, helpersMode, model.subagents.selected?.id ?? ""]
  }

  var subagentsSheet: some View {
    SubagentsSheet(state: model.subagents, web: web, session: shownSession, theme: model.theme) {
      conversationInput(focus: $helperComposerFocused)
    } steps: { run, close in
      runSteps(run, close: close)
    }
  }

  var content: some View {
    VStack(spacing: 0) {
    ZStack {
      (colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea()
      RoamWebView(controller: web, interactive: transcriptInteractive)

      if conversation, model.selectedSession.isEmpty, model.status == "Connected" {
        colors?[\.canvas] ?? Color(uiColor: .systemBackground)
        ContentUnavailableView {
          Label("Choose a session", systemImage: "bubble.left.and.text.bubble.right")
        } description: {
          Text("Pick up an existing conversation or start a new one.")
        } actions: {
          Button("New session") {
            Task { if let session = await model.create() { await openCreatedSession(session) } }
          }
            .buttonStyle(.borderedProminent)
          Button("Browse sessions") { model.showingSessions = true }
            .buttonStyle(.bordered)
        }
      }

      if conversation, model.creatingSession {
        Label("Creating session…", systemImage: "square.and.pencil")
          .font(.subheadline.weight(.medium))
          .padding(.horizontal, 18)
          .padding(.vertical, 14)
          .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
      }

      if conversation, !model.atBottom, !model.selectedSession.isEmpty {
        VStack {
          Spacer()
          HStack {
            Spacer()
            Button(action: model.scrollToLatest) {
              Image(systemName: "arrow.down")
                .font(.system(size: 16, weight: .semibold))
                .frame(width: 44, height: 44)
                .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                .overlay {
                  RoundedRectangle(cornerRadius: 12).strokeBorder(Color.primary.opacity(0.1))
                  if model.hasUnread {
                    Circle()
                      .fill(.blue)
                      .frame(width: 9, height: 9)
                      .overlay(Circle().stroke(.background, lineWidth: 2))
                      .offset(x: 15, y: -15)
                  }
                }
                .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
            }
            .accessibilityLabel("Jump to latest messages")
          }
        }
        .padding(14)
      }
    }
    .safeAreaInset(edge: .top, spacing: 0) {
      if conversation {
        conversationHeader
          .accessibilityHidden(!transcriptInteractive)
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { conversationHeaderHeight = $0 }
      } else {
        Color.clear.frame(height: conversationHeaderHeight).accessibilityHidden(true)
      }
    }
      if conversation {
        conversationComposer
          .accessibilityHidden(!transcriptInteractive)
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { conversationComposerHeight = $0 }
      } else {
        Color.clear.frame(height: conversationComposerHeight).accessibilityHidden(true)
      }
    }
    .sheet(isPresented: $model.showingOutline, onDismiss: {
      if let outlineTarget { model.scrollToMessage(outlineTarget) }
      outlineTarget = nil
    }) {
      TranscriptOutlineView(messages: model.messages) { outlineTarget = $0 }
        .presentationCornerRadius(20)
    }
    .fullScreenCover(item: $model.runSteps) { run in
      ZStack(alignment: .bottom) {
        Color.black.opacity(0.65).ignoresSafeArea().onTapGesture { model.runSteps = nil }
          .accessibilityHidden(true)
        runSteps(run) { model.runSteps = nil }
          .frame(maxWidth: .infinity)
          .background {
            UnevenRoundedRectangle(topLeadingRadius: 20, topTrailingRadius: 20)
              .fill(colors?[\.surface] ?? Color(uiColor: .secondarySystemBackground))
              .ignoresSafeArea(edges: .bottom)
          }
          .padding(.top, 60)
      }
        .presentationBackground(.clear)
      .accessibilityAction(.escape) { model.runSteps = nil }
    }
  }

  func runSteps(_ run: RoamRunSteps, close: @escaping () -> Void) -> some View {
    VStack(spacing: 8) {
      Capsule().fill((colors?[\.secondary] ?? .secondary).opacity(0.55))
        .frame(width: 36, height: 5)
        .accessibilityHidden(true)
      HStack(spacing: 12) {
        control("Close steps", icon: "xmark", action: close)
        VStack(spacing: 2) {
          Text(run.title).font(.body.weight(.semibold)).accessibilityAddTraits(.isHeader)
          Text(run.detail).font(.footnote)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        control("Copy steps", icon: "document.on.document") {
          UIPasteboard.general.string = run.entries.map { [$0.title, $0.text].compactMap { $0 }.joined(separator: "\n") }.joined(separator: "\n\n")
        }
      }
      .padding(.horizontal, -4)
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(run.entries) { entry in
            HStack(alignment: .top, spacing: 12) {
              let failed = entry.status == "Error"
              let secondary = colors?[\.secondary] ?? .secondary
              let ink = failed ? colors?[\.negative] ?? .red : secondary
              Image(systemName: stepIcon(entry)).font(.system(size: 15, weight: .medium))
                .frame(width: 24, height: 22).foregroundStyle(ink)
                .accessibilityHidden(true)
              VStack(alignment: .leading, spacing: entry.role == "reasoning" ? 16 : 4) {
                HStack {
                  Text(entry.title ?? "Step").font(.subheadline)
                  Spacer()
                  if let start = entry.timestamp, let end = entry.endedAt, end >= start {
                    Text("\(Int((end - start) / 1000))s").font(.footnote).foregroundStyle(secondary)
                  }
                }
                .frame(minHeight: 22)
                if !entry.text.isEmpty {
                  Text(entry.text)
                    .font(entry.role == "reasoning" ? .subheadline : .footnote.monospaced())
                    .foregroundStyle(ink)
                    .lineSpacing(3)
                    .textSelection(.enabled)
                }
              }
              .padding(.bottom, 16)
            }
            .background(alignment: .topLeading) {
              if entry.id != run.entries.last?.id {
                Rectangle().fill((colors?[\.secondary] ?? .secondary).opacity(0.28))
                  .frame(width: 1).padding(.leading, 11.5).padding(.top, 26)
              }
            }
          }
        }
        .padding(.top, 10)
      }
    }
    .padding(.horizontal, 20)
    .padding(.top, 5)
    .foregroundStyle(colors?[\.text] ?? .primary)
  }

  private func stepIcon(_ entry: RoamTranscriptEntry) -> String {
    if entry.role == "reasoning" { return "brain" }
    switch entry.tool?.lowercased() {
    case "search", "grep", "find": return "magnifyingglass"
    case "read": return "doc.text"
    case "edit", "write": return "pencil"
    case "subagent": return "point.3.connected.trianglepath.dotted"
    default: return "terminal"
    }
  }

  private var conversationComposer: some View {
      VStack(spacing: 0) {
        if !keyboardVisible && !composerFocused {
          ConversationShelf(changes: model.changes.shelf, colors: colors, openChanges: { model.showingChanges = true },
            helpers: model.subagents.label, openHelpers: { model.subagents.showing = true }, portsModel: model)
        }
        rowNotice
        if let error = model.error {
          Label(error, systemImage: "exclamationmark.triangle.fill")
            .font(.footnote)
            .lineLimit(3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .foregroundStyle(.orange)
            .onTapGesture { openSettings() }
        }
        if let notice = model.inputNotice {
          Text(notice)
            .font(.footnote)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .accessibilityAddTraits(.updatesFrequently)
        }
        conversationInput(focus: $composerFocused)
      }
      .padding(.bottom, keyboardVisible ? keyboardGap : -4)
      .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
  }

  private func conversationInput(focus: Binding<Bool>) -> some View {
    VStack(spacing: 0) {
        ComposerModelNotice(issue: model.models.issues[conversationModelTarget], colors: colors)
        composer(text: Binding(get: { model.draft }, set: model.updateDraft), mentions: $model.draftMentions,
          focus: focus, place: model.selectedSession, fieldID: "conversationDraft", boundsID: "conversationComposerBounds",
          target: conversationModelTarget, name: model.composerModel, usage: model.composerUsage) {
          ConversationSendButton(
            working: model.working,
            hasText: model.hasDraft,
            disabled: model.inputBusy || model.selectedSession.isEmpty || (!model.working && !model.hasDraft),
            ink: canvas,
            fill: model.working && model.hasDraft ? colors?[\.accent] ?? .accentColor : colors?[\.text] ?? .primary,
            tap: { Task { await composerTap() } },
            queue: { Task { await model.submit(delivery: .followUp) } }
          )
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
      }
  }

  private func composerTap() async {
    if model.hasDraft {
      await model.submit()
    } else if model.working {
      await model.abort()
    }
  }

  private var conversationHeader: some View {
    HStack(spacing: 8) {
      control(model.canReturnFromMention ? "Back to conversation" : "Back to \(openProject?.name ?? tab.rawValue)", icon: "chevron.left") {
        composerFocused = false
        if model.canReturnFromMention { Task { await model.returnFromMention() } }
        else { conversation = false }
      }
      .disabled(model.openingMention)
      drawerButton
        .accessibilityIdentifier("conversationDrawerButton")
      VStack(spacing: 0) {
        Text(selectedName).font(.subheadline.weight(.semibold))
          .tracking(-0.15)
          .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
          .accessibilityAddTraits(.isHeader)
        if !selectedContext.isEmpty {
          Text(selectedContext)
            .font(.caption)
            .foregroundStyle(colors?[\.secondary] ?? .secondary)
            .lineLimit(1)
        }
      }
      .padding(.horizontal, 16)
      .frame(minHeight: 44)
      .shellControl(colors)
      .frame(maxWidth: .infinity)
      ConversationMoreMenu(model: model, disconnected: disconnected, colors: colors,
        actions: rowActions, target: .init(id: model.selectedSession, name: selectedName, working: model.working),
        web: web, run: mutateRow, showSettings: { showingConversationSettings = true },
        detail: ["Answers only", "Standard", "With thinking", "Every step"][conversationDetail - 1])
    }
    .padding(.horizontal, 16)
    .padding(.top, 2)
    .padding(.bottom, 4)
    .background(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
  }

  private var selectedName: String {
    if let name = rowActions.renamed[model.selectedSession] { return name }
    return selectedRow?.name ?? model.mentionTitle ?? searchedSessionTitle ?? "Roam"
  }

  private var selectedRow: RoamSession? {
    (pinnedSessions + recentSessions + projects.flatMap(\.sessions)).first { $0.id == model.selectedSession }
  }

  private var selectedContext: String {
    let project = selectedRow?.project
    let agent = model.composerModel ?? (disconnected ? "Opus 5.6" : nil)
    return [project, agent].compactMap { $0 }.joined(separator: " · ")
  }
}
