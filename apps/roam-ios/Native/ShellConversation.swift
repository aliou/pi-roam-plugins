import SwiftUI

extension ShellView {
  var transcriptInteractive: Bool { conversation }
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

  var conversationScreen: some View {
    GeometryReader { area in
      TranscriptView(insets: area.safeAreaInsets, session: model.selectedSession,
        rows: model.transcript.rows(detail: conversationDetail),
        colors: colors, moreMessages: model.moreMessages, target: $model.scrollTarget,
        actions: TranscriptActions(
          quote: { model.quote($0); composerFocused = true },
          steps: { model.runSteps = RoamRunSteps(title: $0.title, detail: $0.detail(at: .now), entries: $0.entries) },
          mention: { mention in Task { await model.follow(mention) } },
          queue: { message, edit in Task { await model.takeQueueItem(message, edit: edit) } }),
        loadOlder: model.loadOlderMessages)
        .ignoresSafeArea()
    }
      .safeAreaInset(edge: .bottom, spacing: 0) { conversationComposer.background { composerFade } }
      .background(canvas.ignoresSafeArea())
      .navigationTitle(selectedName)
      .navigationSubtitle(selectedContext)
      .navigationBarTitleDisplayMode(.inline)
      .navigationBarBackButtonHidden(model.canReturnFromMention)
      .toolbar(.hidden, for: .tabBar)
      .toolbar {
        if model.canReturnFromMention {
          ToolbarItem(placement: .topBarLeading) {
            Button("Back to conversation", systemImage: "chevron.left") { Task { await model.returnFromMention() } }
              .disabled(model.openingMention)
          }
        }
        ToolbarItem(placement: .topBarTrailing) {
          ConversationMoreMenu(model: model, disconnected: disconnected, colors: colors,
            actions: rowActions, target: .init(id: model.selectedSession, name: selectedName, working: model.working),
            web: web, run: mutateRow, showSettings: { showingConversationSettings = true },
            detail: ["Answers only", "Standard", "With thinking", "Every step"][conversationDetail - 1])
        }
      }
      .sheet(isPresented: $model.showingOutline, onDismiss: {
        model.scrollTarget = outlineTarget
        outlineTarget = nil
      }) {
        TranscriptOutlineView(messages: model.messages) { outlineTarget = $0 }
      }
      .sheet(item: $model.runSteps) { run in stepsSheet(run) }
  }

  private func stepsSheet(_ run: RoamRunSteps) -> some View {
    NavigationStack {
      ScrollView { stepsList(run).padding(20) }
        .navigationTitle(run.title)
        .navigationSubtitle(run.detail)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Close steps", systemImage: "xmark") { model.runSteps = nil }
          }
          ToolbarItem(placement: .primaryAction) {
            Button("Copy steps", systemImage: "document.on.document") { copySteps(run) }
          }
        }
    }
    .foregroundStyle(colors?[\.text] ?? .primary)
    .presentationDetents([.medium, .large])
  }

  private func copySteps(_ run: RoamRunSteps) {
    UIPasteboard.general.string = run.entries.map { [$0.title, $0.text].compactMap { $0 }.joined(separator: "\n") }.joined(separator: "\n\n")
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
          copySteps(run)
        }
      }
      .padding(.horizontal, -4)
      ScrollView { stepsList(run).padding(.top, 10) }
    }
    .padding(.horizontal, 20)
    .padding(.top, 5)
    .foregroundStyle(colors?[\.text] ?? .primary)
  }

  private func stepsList(_ run: RoamRunSteps) -> some View {
    LazyVStack(alignment: .leading, spacing: 0) {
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
      .padding(.bottom, 8)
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
