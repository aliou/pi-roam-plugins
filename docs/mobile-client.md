# Native iPhone client

Use this document when changing the client's Chord transport, WebKit bridge, authentication, renderer or plugin-specific presentation.

The app is in `apps/roam-ios`. Setup and routine commands are in `apps/roam-ios/README.md`.

## Boards and documents

Open a project's **Documents and boards**, or choose **Things in here** from
a conversation's More menu or a session row menu. Documents open in the
read-only Markdown viewer. Other thing kinds open in Roam on the web.

A board updates while its sheet is open. Drag with the hand tool to pan and
pinch to zoom. With Draw permission, use the pen or add text. **Undo** removes
the last item you added in this sheet, not another person's work. **Send**
shares the visible region with the main agent when the board belongs to a
session and you can prompt that agent. A project board has no session agent
to send to. Roam 1.12's public board contract does not expose an image item;
the viewer marks unrecognized items with a labelled box.

Use `--board-preview` in a Debug build to open the sample project.

## Subagents

Open **More → Subagents**, or tap the helpers chip above the composer. The
chip names the only working helper or counts them when several are working.
The list shows each helper's state, current step, rounds, time, cost, and
latest reply when Roam has reported them.

The list's composer and Stop button belong to the main conversation. Tap a
helper to read its own conversation and open its steps. Roam permissions
determine whether you can write, stop, or archive. **Stop all helpers** asks
for confirmation and leaves the main run alone. Stopping a helper from its
conversation shows muted **Stopped**, just as it does in the main transcript.

The client follows the helper list only while the shelf or sheet is visible.
It reads helper transcripts and cost while the sheet is open in an already
open session. Launch a Debug build with `--subagents-preview` to try the
sheet without connecting to Roam.

## Session files

Open **More → Files** to browse the conversation's working folder. Tap a
breadcrumb to go back, or use **Find a file** to search under the working
folder. The browser reads names and sizes from Roam and shows change counts
when they are cached. Files attached to messages appear under **Added to this
session**. The browser does not upload files.

Files, Search, message file mentions, and Changes open the same read-only
viewer. Markdown can switch between preview and source. Tap one line number
or two for a range, then use **Quote** to add it to the active conversation
draft. Images and PDFs can preview natively. Files that cannot preview can
be downloaded and shared.

Launch a Debug build with `--files-preview` to open the Paper folder fixture
without connecting to Roam.

## Runtime ownership

```text
SwiftUI AppView
  → AppModel
    ├─ AuthenticationView: existing Tailscale IDP flow
    ├─ per-origin/per-session session preferences and in-memory drafts
    └─ RoamWebController
        → window.roam commands
        → bundled main.ts
        → Chord and official Roam contracts
          ├─ SelectionList: recent sessions
          ├─ AgentConversation: entries, submit and abort
          ├─ SessionSearch: messages across sessions
          ├─ RequestInbox: waiting requests and history
          └─ Files: project folder matches
        → messagesOf(EntryRecord[])
        → typed RoamEvent messages back to SwiftUI
    → TranscriptState.rows → TranscriptView (UICollectionView)
```

The app uses a system tab bar with one navigation stack per tab. It opens on Sessions and loads the remembered conversation without opening it. Opening a session pushes the conversation at once, with its last loaded messages if it was open before. A 1-point WebView behind the tabs owns the connection and draws nothing. Artifacts does not load data.

`@Observable` and shared Swift types own native state. `ShellView.swift` owns tab and navigation state and presents sheets. Its extensions in `ShellHome.swift` and `ShellConversation.swift` draw those parts. `WKWebView` hosts the custom browser bundle; there is no Node runtime on the phone. `web/src/main.ts` owns the connection and conversation selection. `board-commands.ts` and `settings-commands.ts` supply feature commands on that connection. `transcript.ts` turns records into transcript entries. Roam HTML and plugin React components are not downloaded or executed in the app.

`RoamWebController` uses WebKit's Promise-aware `callAsyncJavaScript` in `.page` content world. The bundled renderer retains the configured Pi origin for Chord admission but uses nonpersistent WebKit storage. Authentication uses a separate state-owned WebView with a persistent store isolated by configured origin. Sign-out asks the Pi to end the sign-in with `POST /_pi-roam/sign-out`, then removes only the selected backend's records, preserving the identity provider's cookies. If the Pi does not confirm within five seconds, the phone still signs out and says so. The identity provider can recognize the device without asking, so the Tailscale page opens only after a tap on **Sign in with Tailscale**. Origin changes and sign-out invalidate pending authentication callbacks. Connection generations govern WebSocket lifecycle callbacks and errors. Transcript reads ignore a superseded conversation. Asynchronous selection/session-list loading must preserve that same scoping when connection lifecycle code changes.

The initial origin comes from the root `.env`, through XcodeGen and generated app metadata. An explicit server choice in native settings is preserved per origin. An absent or invalid configured origin opens the server's origin editor. Origins require HTTP(S) and a host; query strings, fragments and embedded URL credentials are rejected.

Runtime tokens are not build configuration. The app handles them in memory and uses a scope-specific Keychain account. Session identifiers and origin preferences are separate from token storage.

Incomplete drafts remain in memory, scoped to their origin and selected session. After `AgentConversation.submit` accepts a send, the composer removes the sent text and keeps any appended text. A draft that no longer starts with the submitted text is left alone. Send failures leave the draft alone.

With text, a composer tap submits with `whenBusy: "steer"`. While the agent is working, a press and hold or the VoiceOver queue action submits with `whenBusy: "followUp"`. With no text, the button stops a running agent and is disabled while idle.

The transcript shows the caller's pending inputs from the conversation view's `pi.inbox` document and the caller's returned inputs from `AgentConversation.returned` after Stop. The queue indicates when an input will steer this run rather than wait for the next run. Edit and Remove use `withdraw` for pending inputs and `take` for returned ones. Only a successful Edit puts the message back in the composer. If the composer already has a draft, sending or clearing the edited text restores the displaced draft. Inputs with structured mentions or attachments can be removed but not edited in the plain-text composer. Switching sessions, switching servers, and signing out clear displayed queue state.

The Home and project composers keep separate drafts and clear them when the signed-in account changes. `window.roam.create` calls `Workspace.makeWorkspace` at the chosen place, then the native client sends the first message to the session ID returned by creation. Only a successful send clears the draft; selecting another conversation does not redirect the message.

## Changes

Open **More → Changes** in a conversation, or tap **Changes** on its shelf. `window.roam.changes` resolves the conversation's working folder from its session agent and uses the public `Vcs` contract for the repository stack, changed files, patches, and review comments. **Uncommitted** compares the working copy with its parent. **Branch** shows the commits Roam lists against the base. Moving between files reads only the selected patch. Large generated folders load their entries when selected; a partial listing does not show a total line count.

The view distinguishes a conversation without a folder, a folder outside a repository, an empty range, an unavailable machine, and a failed read. A separate local WebView draws the selected text diff in the app's dark palette. Binary files and patches that exceed the drawing limit show a message instead. Native code owns the file list and review controls.

Tap a diff line and save a comment as a draft. Drafts are stored by `Vcs` and visible in the web review. Tap your draft to edit or delete it. An outdated draft stays visible when its quoted lines no longer match. **Send comments to Pi** sends your waiting drafts together through Roam; it does not use or clear the conversation composer. A failed send keeps the drafts available for retry. The file filter can hide files marked viewed.

The shelf can show Changes, working helpers, and ports forwarded by the conversation, in that order. Changes uses a cached count that can update after a run or when you open or refresh the review. There is no timer, and reading the count does not start a session. The shelf hides while the keyboard is open or when it has nothing to show.

Debug launch flags `--changes-preview` and `--shelf-preview` open the Paper review and shelf previews without a server.

## Session placement

The Home composer shows the selected project and machine while a draft has text or mentions. Either control opens **Where**. Inside a project, the controls show that project's location without offering a change. Choosing a project on Home uses its configured folder. Choosing another machine keeps the project choice and starts in a scratch folder on that machine. **Work without a project** clears both choices and starts in a scratch folder on This device. A failed start leaves the place selection and draft in the composer.

`web/src/places.ts` follows `RolePlaces` for places where the caller may create a `SessionWorkspace`, `useNearestDefaults` for each project's folder, and `Machines` for machine names, access, and status. An unavailable machine remains visible but cannot be chosen. The `SessionWorkspace` creation input includes a location only for an explicit machine choice or a scratch start without a project. It does not write project defaults.

Settings reads the Pi's machine list and forwarded ports through `Machines` and `ForwardsOn`. It does not connect to a machine to check its status. Browse files explicitly opens `Files` at that machine's home. Roam checks permissions for port changes, which the phone confirms before sending. Port links open in the system browser. The conversation shelf counts forwards opened by that conversation and opens the machine's port list in the session's workspace.

Plugins reads the owner's inventory and source updates from `ControlPlugins`. When Roam does not admit the caller, the page has no inventory or controls. Before turning a plugin off, the phone checks which plugins require it and shows a native confirmation. Required plugins have no switch. Apply and source updates use Roam's own rollout methods. Adding a plugin opens the web Plugins page. Turning off Tailscale sign-in warns before signing the phone out. Use `--machine-preview` and `--plugins-preview` in debug builds to open the Paper examples without contacting Roam.

Debug launch arguments `--place-first-preview` and `--composer-grows-preview` show the Paper states without a server. `--place-flow-preview` starts the interactive flow with no text entered.

## Project creation

**New project** in Where and **+** beside Projects on Home open the same form. Roam's `Workspace.makes` controls whether these buttons appear. The form browses the selected machine from its home folder using `Files.home`, `Files.folder`, and `Files.complete`. **Up a folder** can go to the machine's root, subject to Roam's access checks. Tap the current path to type another one; Roam checks it before the form uses it. Hidden folders appear last. The name follows the selected folder until edited.

`web/src/project-create.ts` checks permission again and passes the name, machine, and folder to `Workspace.makeWorkspace` with `ProjectInput`. Roam validates the folder on that machine. A refusal leaves the form open with the selection and entered name. Creating from Where selects the project for the open draft without starting it. Creating from Home opens the project.

Use `--project-create-preview` for the offline form flow.

## Model selection

`web/src/models.ts` watches `SessionModels` for the session's own agents in a conversation and for a new session's agents on Home or in a project. The picker groups gateway model IDs by origin without merging provider accounts. When two accounts offer the same origin, it shows the account name beside the origin. It shows the account's catalog failure or sign-in status when Roam exposes it to the caller. The watch ends when the picker closes or the connection ends.

A conversation reads its model from `ConversationChoice`. The button is available only with `AgentKind.configure`; other readers see the choice as text. A pick sends the provider, model and thinking level to `AgentKind.setModel` for that conversation. A rejected change shows Roam's reason and leaves the displayed choice alone. During a run, the current model request finishes unchanged; the conversation uses the choice from its next model request, even within the same run.

Home and project composers read the nearest visible `SessionDefaultsKind`. A pick overrides that place's draft only. The override travels in the `SessionWorkspace` creation input and never writes to the place's defaults. If a level is not offered by the chosen model, Roam uses the next supported level, or the highest supported level if there is none above it.

Roam does not publish a personal model recents list. Its web picker records provider picks in the device-local `RecentProviders` page slot. The iPhone records model and provider pairs locally per server and signed-in person after accepted changes or sends and after session creation. The picker shows only recents that are still offered in its scope. The Debug flags `--models-preview` and `--model-search-preview` display the picker without a server.

## Projects

Home opens a project over its current scroll position. `window.roam.projectOverview` reads what the caller can see: `Workspace.info` and `Workspace.makes`, the folder and model from `SessionDefaultsKind`, the machine name from `Machines`, and the visible `DocumentKind`, `BoardKind` and `InstructionsKind` rows from `ThingsList`. Documents and boards open in native sheets; project settings open in Roam on the web. `ArchivedList` supplies the project's archived sessions; `ArchivedPlace` can confirm that a project is archived. Roam does not distinguish an absent workspace from one that the caller cannot see, so the app does not claim deletion or denied access in that case.

## Search

Search opens from the tab bar and starts with recent sessions. Both message and file queries run on the existing Chord connection. `SessionSearch` returns accessible message snippets and exact session, conversation, and entry IDs. The transcript loads a page around an older hit before scrolling to it. `Files.search` uses the real folder from the selected project's visible session defaults; if the project has no configured folder, no file section appears. Selecting a file copies its machine path. Session and project names are filtered from the current Roam lists. New session sends the query as its first message.

The search field debounces input, cancels superseded Chord requests, and discards results from an old query. Changing server or signing out dismisses the search and clears its state.

## Inbox

`web/src/inbox.ts` holds `RequestInbox` once per connection. It follows `revision` and reads all pages of `actionablePage` for waiting requests. History starts with the first `page({ closed: true })`; **Show all** loads the rest on demand. The same waiting rows drive the Inbox badge and the attention marks in session lists. Pull down to read both sections again. The watch ends on disconnect, and signing out or changing Pi clears the rows.

A waiting row uses the public `RequestView` and the built-in `Question` schemas. The source matches `conversation.session` to the session lists already loaded by the app. If the session is not listed, the row uses the visible `asker` and `place`. History opens a read-only sheet with the request, its visible response and settlement time. `RequestView` has no `yourAnsweredAt` or `yourDeclinedAt`, so the history date comes from `outcome.at`.

Tap a waiting request to open its sheet. A choice sends immediately. A written reply uses the public answer limit and keeps its draft for that request until a confirmed send. Answers use `Request.answer`. A failed attempt leaves the sheet open, and an external settlement prevents another answer. Sign-in, access and new thing requests keep their own wording and open in Roam on the web instead of offering a native answer.

A sheet or a row swipe can queue a decline when Roam allows it. **Undo** cancels the unsent decline for five seconds. Leaving Inbox or backgrounding the app ends the undo window and sends the decline. A failed send stays queued; retry first reads the request so it does not repeat a decline already recorded by Roam. Signing out or changing Pi drops the local decline and drafts.

**Open in session** is available only when the server supplies a conversation. Back returns to Inbox. In Debug, `--inbox-preview`, `--inbox-choices-preview` and `--inbox-question-preview` open the dark list or the corresponding sheet without connecting to a Pi.

## Settings

Settings groups changes by who they affect: **Your account**, **This Pi**,
and **This iPhone**. `window.roam.settings` reads the caller from `Me`,
the Pi's Settings address from `Workspace`, and archived sessions from
`ArchivedList`. **Everything else** opens that address in the browser.
**Archive** offers Restore where the parent workspace grants Move. After
Roam accepts a restore, the app reads the archive again.

**Conversation detail** writes `pi.transcript.detail`, the same default as
**Use for all conversations** in a conversation. It does not erase choices
saved for individual conversations. **Appearance** contains the Senzu
variants when available. **Pi server** contains connection status, reconnect,
and the server address editor. **Notifications** appears when the service is
available or the phone is registered.

In Debug, `--settings-preview` opens Settings with sample values and an
offline archive. Restoring a sample session does not contact Roam.

### Models and providers

**Models** lists the Pi's visible model provider things. Built-in providers
show their sign-in and catalog status from Roam. For providers from other
plugins, the phone uses `SessionModels` to show availability and the models
offered to new sessions. Open those accounts in Roam on the web to manage
them. Choosing the **Default model** uses the same picker as the composer
but writes to the Pi's `SessionDefaultsKind` through its Edit tick. Project
defaults and session-specific choices are not changed. If the Pi has no
defaults yet, it creates them only when Roam allows Make.

**Add a provider** offers the methods in `CredentialSignIn.flows` for kinds
that `Workspace.makes` allows. An API key goes from a secure field to Roam's
sign-in attempt once. The field clears at submission, and the phone gets only
success or failure, not the credential or the provider's error text. Roam
adopts the completed attempt when it makes the thing or signs it in again.
Browser flows use the iOS authentication sheet when Roam supplies a matching
HTTPS callback on the configured Pi that can be sent back to its attempt.
Other flows, including device codes, open Roam's settings on the web. Removing
a provider or signing in again asks for confirmation. Roam checks permissions
again on each write.

Use `--add-provider-preview` in Debug to open the dark Paper form without a Pi.
Its API-key submission fails without sending or saving the key.

## Theme interface

The browser bridge follows `MyPreferences.current` for `ad.senzu.dark-variant`, `ad.senzu.light-variant` and `pi.chrome.theme` within the active connection generation. It maps the selected variants through Senzu’s `colorsOf`, applies CSS variables to the transcript and sends the resolved `theme` event to SwiftUI. The app caches the event by origin for launch, and the build bundles a fallback for missing or unknown variants. Settings writes changes through `window.roam.setPreference`, using the version advertised by the server.

## Notifications

`Native/Notifications.swift` keeps a device-only installation ID in Keychain and passes it to `window.roam.connect`. `web/src/push.ts` holds `MyDevices` on the signed-in connection. Its `push` event carries availability, configuration and the matching device's preferences; it does not carry the APNs token. The watch ends when the connection closes.

Settings shows **Notifications** when push is served and configured or this installation is registered. Turning notifications on requests iOS permission, then registers with APNs. Registered installations refresh the APNs registration without asking for permission at launch. Xcode's `ROAM_APNS_ENVIRONMENT` sets both the entitlement and the environment the app reports, defaulting to `development` (`sandbox` on the Pi). A token callback sends the token in memory through `registerDevice`; the app does not persist or display it. Changes use `setPushPreferences` and display the server's published values. **Send a test** uses `testPush`; Apple accepting a request does not prove it appeared on the phone.

In Debug, `--notifications-preview` opens the disconnected shell with the Notifications row and sample settings. This does not ask iOS for permission or contact a Pi. See `docs/notifications.md` for server setup.

First registration generates a random source for the server address and stores it in Keychain. Signing out keeps that source. An existing installation refreshes its registration when it connects, supplying the source along with the APNs token.

A tap is accepted only for the signed-in server's source. A cold tap waits up to one minute for the connection and is consumed once. Signing out or switching servers drops it. If `roam.request` still identifies a waiting request, the tap opens its Inbox sheet. Otherwise it follows the session; a tap with no session opens Inbox, and an unavailable session leaves the current screen in place. The same source check applies to foreground banner suppression and delivered-notification cleanup for the session on screen.

Signing out or changing Pi stops accepting APNs token callbacks and tries to unregister the installation on the old connection, waiting at most three seconds. If the operation fails or times out, the old Pi may retain its registration. An alert from that Pi cannot open a session on the new Pi.

## Transcript

```text
readonly EntryRecord[]
  → messagesOf()
    ├─ user and assistant Markdown
    ├─ reasoning
    ├─ tool calls paired with results/status
    └─ readable fallback for unrecognized records
  → TranscriptEntry[]
  → transcript event: changed entries and the full order
  → TranscriptState.rows(detail)
  → TranscriptView
```

`messagesOf` in `web/src/transcript.ts` owns sequencing, tool/result pairing, outline identifiers, primary tool labels and readable unknown-record representation. It also adds the unfinished answer from `pi.live.generation.message`, so text appears while Pi writes it. `main.ts` checks the conversation view every 80 ms and sends only entries that changed.

`TranscriptRows.swift` groups tool and reasoning entries into run lines. `Markdown.swift` parses answers with Foundation into text, quotes, code and tables, and `TranscriptBlocks.swift` draws them with UIKit. `TranscriptView.swift` keeps the newest message in view until the person scrolls away, keeps their place while text arrives, and asks for older messages near the top. Links and selection use the system text view; Quote is added to its menu. Helper transcripts and file previews still use `web/src/render.ts`.

Both main and helper transcripts use `pi.live.runFailure.reason` to distinguish a stop from a failure. Session rows use `SessionSummary`.

Unknown plugin data stays readable as plain data, not an invented plugin-specific card. In web views, security-sensitive content is sanitized with DOMPurify before insertion; scripts, event handlers and unsupported link protocols cannot become executable UI.

## Browser preview and live integration

The development server produces three entry points:

- Native: `main.ts`, bundled into `Native/Resources/Web/app.js`.
- Preview frame: `preview.ts`, using the same `messagesOf` and `TranscriptView`.
- Preview controls: `studio.ts`, handling the development phone shell.

Preview HTML and `fixtures.ts` supply synthetic records and delivery states. The preview frame has no network permission and no Chord connection. Preview-only submitting or stopping modifies fixture presentation; it does not demonstrate server behavior.

The browser preview shows the web renderer used for helpers. Check the main conversation in the simulator. Use targeted native integration checks for real WebKit behavior, authentication, Chord permissions and session mutations. Passing the fixture preview is never evidence of those integration properties.

## Plugin-specific presentation

A custom view starts with a real contract in the corresponding plugin. Add its mobile renderer and synthetic cases together, while preserving the fallback for unknown data. Do not infer a custom entry type from existing plugin layouts or settings, and do not load a plugin's React/HTML into the client.

`web/src/session-list.ts` watches `ad.ui.pinned` for session and project pins, falling back to `pi.coding.pinned-sessions` when the mixed selection is absent. Recents leaves out pinned sessions and sessions directly inside pinned projects. The bridge also watches direct project children, `ad.ui.recent-sessions` and the request inbox revision. A watched change invalidates the session snapshot; refresh ticks skip rebuilding when nothing changed. Session rows use summaries, stored `ReadAt` marks and actionable requests for the matching conversation. A missing `ReadAt` mark is not unread. Opening a conversation writes a rising `ReadAt` mark; mounting the remembered conversation behind Sessions does not.

Home uses the live `Locate` workspace path to decide which places belong in the coding lists. It ignores Global's app and uses the deepest `opensWith` app on the project's path or on the path to the session's parent. The phone does not load the web page's registered-app list, so it treats an explicit app assignment as authoritative even if that app is no longer installed. This affects the lists, not access: session name search keeps those sessions as candidates, and message search still uses `SessionSearch` without an app filter.

## Verification

Run the FlowDeck shell suite for native interaction paths and safeguards for drafts, queued messages, provider keys, and cross-Pi notification taps. The shell uses disconnected fixtures, so it does not verify authentication or permissions. The web integration tests run Chord operations against Roam; renderer checks cover Markdown sanitization and the stopped state separately.

Use a configured Pi for live authentication and server integration checks. Simulator Keychain checks do not replace persistence checks on a signed physical device. Physical-device installation and app distribution are outside the development setup.
