import XCTest

final class ShellTests: XCTestCase {
  @MainActor
  func testSettingsMachineOpensItsHomeInFiles() {
    let app = XCUIApplication()
    app.launchArguments = ["--settings-preview"]
    app.launch()
    let machines = app.buttons.containing(.staticText, identifier: "Machines").firstMatch
    XCTAssertTrue(machines.waitForExistence(timeout: 5))
    machines.tap()
    let atlas = app.buttons["machine-atlas"]
    XCTAssertTrue(atlas.waitForExistence(timeout: 5))
    atlas.tap()
    guard app.staticTexts["Forwarded ports"].waitForExistence(timeout: 5) else {
      XCTFail("Opening atlas did not show its forwarded ports.")
      return
    }
    let browse = app.descendants(matching: .any)["browseMachineFiles"].firstMatch
    XCTAssertTrue(browse.waitForExistence(timeout: 5))
    browse.tap()
    XCTAssertTrue(app.buttons["Close Files"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["fileCrumb-atlas"].waitForExistence(timeout: 5))
    let visible = app.buttons["sessionFile-Projects"]
    let hidden = app.buttons["sessionFile-.config"]
    XCTAssertTrue(visible.exists)
    XCTAssertTrue(hidden.exists)
    XCTAssertLessThan(visible.frame.minY, hidden.frame.minY)
  }

  @MainActor
  func testPluginSwitchOffAndOn() {
    let app = XCUIApplication()
    app.launchArguments = ["--plugins-preview"]
    app.launch()
    let toggle = app.switches["plugin-ad.layout"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 5))
    XCTAssertEqual(toggle.value as? String, "1")
    toggle.tap()
    app.buttons["Turn off"].tap()
    XCTAssertTrue(toggle.waitForExistence(timeout: 5))
    XCTAssertEqual(toggle.value as? String, "0")
    toggle.tap()
    XCTAssertEqual(toggle.value as? String, "1")
  }

  @MainActor
  func testBoardPreviewOpensPansAndOpensProjectDocument() {
    let app = XCUIApplication()
    app.launchArguments = ["--board-preview"]
    app.launch()
    let row = app.buttons["projectThing-Checkout flow"]
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    row.tap()
    let board = app.webViews["boardCanvas"]
    XCTAssertTrue(board.waitForExistence(timeout: 5))
    XCTAssertTrue(board.descendants(matching: .any)["Board canvas"].firstMatch.waitForExistence(timeout: 5))
    board.swipeLeft(velocity: .slow)
    let pen = app.buttons["Pen"]
    XCTAssertGreaterThanOrEqual(pen.frame.width, 44)
    XCTAssertGreaterThanOrEqual(pen.frame.height, 44)
    pen.tap()
    XCTAssertTrue(pen.isSelected)
    app.buttons["Close Board"].tap()
    let document = app.buttons["projectThing-Launch checklist"]
    XCTAssertTrue(document.waitForExistence(timeout: 5))
    document.tap()
    XCTAssertTrue(app.staticTexts["viewerFileName"].waitForExistence(timeout: 5))
  }

  @MainActor
  func testSubagentsOpensFromShelfAndReturnsFromHelper() {
    let app = XCUIApplication()
    app.launchArguments = ["--subagents-preview"]
    app.launch()
    let close = app.buttons["Close Subagents"]
    XCTAssertTrue(close.waitForExistence(timeout: 5))
    close.tap()
    let shelf = app.buttons["shelfSubagents"]
    XCTAssertTrue(shelf.waitForExistence(timeout: 5))
    XCTAssertTrue(shelf.label.contains("reviewer"))
    shelf.tap()
    let reviewer = app.buttons["helper-reviewer"]
    XCTAssertTrue(reviewer.waitForExistence(timeout: 5))
    reviewer.tap()
    let back = app.buttons["Back to Subagents"]
    XCTAssertTrue(back.waitForExistence(timeout: 5))
    let answer = app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Both edits look right.")).firstMatch
    XCTAssertTrue(answer.waitForExistence(timeout: 5))
    back.tap()
    XCTAssertTrue(reviewer.waitForExistence(timeout: 5))
  }

  @MainActor
  func testFilesBrowsesFindsOpensAndQuotesALine() {
    let app = XCUIApplication()
    app.launchArguments = ["--files-preview"]
    app.launch()
    let fixtures = app.buttons["sessionFile-fixtures"]
    XCTAssertTrue(fixtures.waitForExistence(timeout: 5))
    fixtures.tap()
    XCTAssertTrue(app.buttons["sessionFile-session.json"].waitForExistence(timeout: 5))
    app.buttons["fileCrumb-auth"].tap()
    XCTAssertTrue(fixtures.waitForExistence(timeout: 5))
    let find = app.textFields["findSessionFile"]
    find.tap()
    find.typeText("tokens")
    let result = app.buttons["sessionFile-tokens.ts"]
    XCTAssertTrue(result.waitForExistence(timeout: 5))
    result.tap()
    XCTAssertTrue(app.staticTexts["viewerFileName"].waitForExistence(timeout: 5))
    let line = app.webViews.buttons["Line 2"]
    XCTAssertTrue(line.waitForExistence(timeout: 5))
    line.tap()
    app.buttons["quoteFileLines"].tap()
    app.buttons["Close Files"].tap()
    let draft = app.textViews["filesPreviewDraft"]
    XCTAssertTrue(draft.waitForExistence(timeout: 5))
    XCTAssertTrue((draft.value as? String ?? "").contains("return 'webshop';"))
  }

  @MainActor
  func testChangesEditsAndSendsTwoDraftsTogether() {
    let app = XCUIApplication()
    app.launchArguments = ["--changes-preview"]
    app.launch()
    let path = app.staticTexts["changePath"]
    XCTAssertTrue(path.waitForExistence(timeout: 5))
    XCTAssertEqual(path.label, "src/auth/client.ts")
    let send = app.buttons["Send 2 comments to Pi"]
    XCTAssertTrue(send.waitForExistence(timeout: 5))
    app.buttons["Next file"].tap()
    XCTAssertEqual(path.label, "src/auth/session.ts")
    let card = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Use the injected clock here too.")).firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 5))
    card.tap()
    let input = app.descendants(matching: .any)["changeComment"].firstMatch
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.tap()
    app.typeText(" Keep this covered.")
    app.buttons["addChangeComment"].tap()
    let edited = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Keep this covered.")).firstMatch
    XCTAssertTrue(edited.waitForExistence(timeout: 5))
    send.tap()
    XCTAssertTrue(send.waitForNonExistence(timeout: 5))
    XCTAssertTrue(app.webViews.staticTexts["You · sent"].waitForExistence(timeout: 5))
    app.buttons["Previous file"].tap()
    XCTAssertEqual(path.label, "src/auth/client.ts")
    XCTAssertTrue(app.webViews.staticTexts["You · sent"].waitForExistence(timeout: 5))
  }

  @MainActor
  func testCreateProjectFromHomeOpensIt() {
    let app = XCUIApplication()
    app.launchArguments = ["--project-create-preview"]
    app.launch()
    let add = app.buttons["projectsNewProject"].firstMatch
    XCTAssertTrue(add.waitForExistence(timeout: 5))
    XCTAssertGreaterThanOrEqual(add.frame.width, 44)
    XCTAssertGreaterThanOrEqual(add.frame.height, 44)
    add.tap()
    chooseProjectFolder(app)
    app.buttons["projectCreateSubmit"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["projectComposer"].firstMatch.waitForExistence(timeout: 8))
    XCTAssertTrue(app.staticTexts["sample"].firstMatch.exists)
  }

  @MainActor
  private func chooseProjectFolder(_ app: XCUIApplication) {
    let folder = app.buttons["projectFolder-sample"]
    XCTAssertTrue(folder.waitForExistence(timeout: 5))
    folder.tap()
    XCTAssertTrue(app.buttons["projectFolder-Up a folder"].waitForExistence(timeout: 5))
    XCTAssertEqual(app.textFields["projectCreateName"].value as? String, "sample")
  }

  @MainActor
  func testModelChoiceAppliesToOpenConversation() {
    let app = XCUIApplication()
    app.launchArguments = ["--model-flow-preview"]
    app.launch()
    openFixtureConversation(app)
    let field = app.descendants(matching: .any)["conversationDraft"].firstMatch
    field.tap()
    let button = app.buttons["composerModelButton"]
    XCTAssertTrue(button.waitForExistence(timeout: 5))
    XCTAssertEqual(button.label, "Opus 5.5 · Medium")
    button.tap()
    let choice = app.buttons["model-neuralwatt-kimi"]
    XCTAssertTrue(choice.waitForExistence(timeout: 5))
    choice.tap()
    XCTAssertTrue(choice.waitForNonExistence(timeout: 5))
    field.tap()
    XCTAssertEqual(button.label, "Kimi K3.1 Pro")
  }

  @MainActor
  func testInboxWrittenAnswerKeepsDraftAcrossDismissalAndSends() {
    let app = XCUIApplication()
    app.launchArguments = ["--inbox-question-preview"]
    app.launch()
    let editor = app.textViews["inboxWrittenAnswer"]
    XCTAssertTrue(editor.waitForExistence(timeout: 8))
    editor.tap()
    editor.typeText("x")
    let draft = editor.value as? String
    XCTAssertTrue(draft?.contains("x") == true)
    app.buttons["Close"].tap()
    let written = app.descendants(matching: .any)["inbox-request-written"].firstMatch
    XCTAssertTrue(written.waitForExistence(timeout: 5))
    written.tap()
    XCTAssertTrue(editor.waitForExistence(timeout: 5))
    XCTAssertEqual(editor.value as? String, draft)
    app.buttons["Send answer"].tap()
    XCTAssertTrue(app.buttons["inbox-history-written"].waitForExistence(timeout: 8))
  }

  @MainActor
  func testInboxSwipeDeclineCanBeUndoneAndOtherKindOpensWithoutAnswers() {
    let app = XCUIApplication()
    app.launchArguments = ["--inbox-preview"]
    app.launch()
    let signIn = app.descendants(matching: .any)["inbox-request-sign-in"].firstMatch
    XCTAssertTrue(signIn.waitForExistence(timeout: 8))
    signIn.swipeLeft()
    let swipe = app.buttons["swipe-Decline"]
    XCTAssertTrue(swipe.waitForExistence(timeout: 5))
    swipe.tap()
    let undo = app.buttons["Undo"]
    XCTAssertTrue(undo.waitForExistence(timeout: 3))
    undo.tap()
    XCTAssertTrue(signIn.waitForExistence(timeout: 5))
    signIn.tap()
    XCTAssertTrue(app.buttons["Open on the web"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["Send answer"].exists)
    app.buttons["Decline"].tap()
    XCTAssertTrue(undo.waitForExistence(timeout: 3))
    app.tabBars.buttons["Sessions"].tap()
    app.tabBars.buttons["Inbox"].tap()
    XCTAssertTrue(app.buttons["inbox-history-sign-in"].waitForExistence(timeout: 8))
  }

  @MainActor
  func testNotificationFromAnotherPiDoesNotNavigate() {
    let app = launchNotificationTap("other")
    app.buttons["Tap test alert"].tap()
    XCTAssertFalse(app.buttons["BackButton"].waitForExistence(timeout: 2))
    XCTAssertFalse(app.alerts.firstMatch.exists)
  }

  @MainActor
  private func launchNotificationTap(_ fixture: String) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["--notifications-preview", "--notification-tap-warm", fixture]
    app.launch()
    XCTAssertTrue(app.buttons["Tap test alert"].waitForExistence(timeout: 5))
    return app
  }

  @MainActor
  func testAddProviderFailureClearsSecureKeyAndDoesNotSaveIt() {
    let app = XCUIApplication()
    app.launchArguments = ["--add-provider-preview"]
    let secret = "made-up-test-key"
    let open = app.buttons["provider-add-pi.providers.openrouter"]
    let field = app.secureTextFields["provider-key"]
    app.launch()
    XCTAssertTrue(open.waitForExistence(timeout: 5))
    open.tap()
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    field.typeText(secret)
    XCTAssertFalse(app.debugDescription.contains(secret))
    app.buttons["provider-submit"].tap()
    let error = app.staticTexts["provider-key-error"]
    XCTAssertTrue(error.waitForExistence(timeout: 5))
    XCTAssertFalse(error.label.contains(secret))
    XCTAssertFalse(app.buttons["provider-submit"].isEnabled)
    app.terminate()
    app.launch()
    XCTAssertTrue(open.waitForExistence(timeout: 5))
    open.tap()
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["provider-submit"].isEnabled)
    XCTAssertFalse(app.debugDescription.contains(secret))
  }

  @MainActor
  func testSessionRowPinsRenamesAndUndoesArchive() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview"]
    app.launch()
    let title = "Checkout copy pass"
    let row = app.buttons.containing(.staticText, identifier: title).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    row.press(forDuration: 0.8)
    app.buttons["Pin"].tap()
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    row.press(forDuration: 0.8)
    XCTAssertTrue(app.buttons["Unpin"].exists)
    app.buttons["Rename"].tap()
    let name = app.alerts.textFields.firstMatch
    XCTAssertTrue(name.waitForExistence(timeout: 5))
    name.typeText(" edited")
    app.alerts.buttons["Save"].tap()
    let renamed = app.buttons.containing(.staticText, identifier: title + " edited").firstMatch
    XCTAssertTrue(renamed.waitForExistence(timeout: 5))
    renamed.press(forDuration: 0.8)
    app.buttons["Archive"].tap()
    XCTAssertTrue(renamed.waitForNonExistence(timeout: 4))
    XCTAssertTrue(app.buttons["Undo"].waitForExistence(timeout: 4))
    app.buttons["Undo"].tap()
    XCTAssertTrue(renamed.waitForExistence(timeout: 5))
  }

  @MainActor
  func testProjectOpensStartsSessionAndReturnsHome() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview"]
    app.launch()
    let project = app.buttons["project-webshop"]
    XCTAssertTrue(project.waitForExistence(timeout: 5))
    app.descendants(matching: .any)["sessionsComposer"].firstMatch.tap()
    assertKeyboardGap(app, composer: "homeComposerBounds")
    app.typeText("Draft")
    assertKeyboardGap(app, composer: "homeComposerBounds")
    app.navigationBars["Sessions"].tap()
    project.tap()
    let back = app.buttons["BackButton"]
    XCTAssertTrue(back.waitForExistence(timeout: 5))
    XCTAssertFalse(app.tabBars.buttons["Sessions"].exists)
    XCTAssertTrue(app.staticTexts["Launch checklist"].exists)
    back.tap()
    XCTAssertTrue(project.waitForExistence(timeout: 5))
    project.tap()
    let field = app.descendants(matching: .any)["projectComposer"].firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    assertKeyboardGap(app, composer: "projectComposerBounds")
    app.typeText("Project first message")
    assertKeyboardGap(app, composer: "projectComposerBounds")
    app.buttons["projectStartButton"].tap()
    XCTAssertTrue(transcriptText(app, "Project first message").waitForExistence(timeout: 8))
    let keyboard = app.keyboards.firstMatch
    let hidden = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      !keyboard.exists || keyboard.frame.minY >= app.frame.maxY
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 5), .completed)
    app.descendants(matching: .any)["conversationDraft"].firstMatch.tap()
    assertKeyboardGap(app, composer: "conversationComposerBounds")
    app.typeText("Draft")
    assertKeyboardGap(app, composer: "conversationComposerBounds")
    app.buttons["BackButton"].tap()
    XCTAssertTrue(back.waitForExistence(timeout: 5))
    XCTAssertTrue(app.staticTexts["New session"].waitForExistence(timeout: 5))
    back.tap()
    XCTAssertTrue(project.waitForExistence(timeout: 5))
  }

  @MainActor
  private func assertKeyboardGap(_ app: XCUIApplication, composer id: String) {
    let keyboard = app.keyboards.firstMatch
    XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
    let composer = app.descendants(matching: .any).matching(identifier: id).firstMatch
    XCTAssertTrue(composer.exists)
    let gap = NSPredicate { _, _ in
      guard keyboard.frame.intersects(app.frame),
        let value = composer.value as? String, let points = Double(value) else { return false }
      return (4...14).contains(points)
    }
    let expectation = XCTNSPredicateExpectation(predicate: gap, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 4), .completed,
      "\(id) gap was \(composer.value ?? "unavailable")pt (composer \(composer.frame), keyboards \(app.keyboards.allElementsBoundByIndex.map(\.frame)))")
  }

  @MainActor
  func testFirstMessageGoesToCreatedSessionWhenAnotherOpens() {
    let app = XCUIApplication()
    app.launchArguments = ["--creation-preview"]
    app.launch()
    let message = "First-message-marker"
    let composer = app.descendants(matching: .any)["sessionsComposer"].firstMatch
    XCTAssertTrue(composer.waitForExistence(timeout: 3))
    composer.tap()
    app.typeText(message)
    XCTAssertEqual(composer.value as? String, message)
    app.buttons["Start session"].tap()
    XCTAssertTrue(app.staticTexts["Creating session…"].waitForExistence(timeout: 3))
    app.buttons.containing(.staticText, identifier: "Live activity preview").firstMatch.tap()
    let back = app.buttons["BackButton"]
    XCTAssertTrue(back.waitForExistence(timeout: 3))
    XCTAssertTrue(app.staticTexts["Live activity preview"].exists)
    XCTAssertFalse(transcriptText(app, message).exists)
    back.tap()
    let created = app.buttons.containing(.staticText, identifier: "New session").firstMatch
    XCTAssertTrue(created.waitForExistence(timeout: 3))
    created.tap()
    XCTAssertTrue(app.staticTexts["New session"].waitForExistence(timeout: 3))
    XCTAssertTrue(transcriptText(app, message).waitForExistence(timeout: 3))
  }

  @MainActor
  func testSwipingFromTheEdgeReturnsToSessions() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview"]
    app.launch()
    openFixtureConversation(app)
    XCTAssertTrue(transcriptText(app, "Everywhere please").waitForExistence(timeout: 5))
    let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
    edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
    XCTAssertTrue(app.tabBars.buttons["Sessions"].waitForExistence(timeout: 5))
    XCTAssertTrue(fixtureConversationRow(app).isHittable)
  }

  @MainActor
  func testKeyboardLiftsTheConversationAndDraggingDismissesIt() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview"]
    app.launch()
    openFixtureConversation(app)
    app.textViews["conversationDraft"].tap()
    assertKeyboardGap(app, composer: "conversationComposerBounds")
    let transcript = app.collectionViews["transcript"]
    transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
    XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5))
    XCTAssertTrue(app.textViews["conversationDraft"].isHittable)
  }

  @MainActor
  func testComposerSendsSteersQueuesAndStops() {
    let app = XCUIApplication()
    app.launchArguments = ["--shell-preview"]
    app.launch()
    openFixtureConversation(app)
    let send = app.buttons["conversationSendButton"]
    let field = app.descendants(matching: .any)["conversationDraft"].firstMatch
    XCTAssertTrue(send.waitForExistence(timeout: 5))
    XCTAssertEqual(send.label, "Send")
    XCTAssertFalse(send.isEnabled)

    field.tap()
    app.typeText("Initial input")
    XCTAssertTrue(send.isEnabled)
    send.tap()
    XCTAssertTrue(transcriptText(app, "Initial input").waitForExistence(timeout: 5))
    XCTAssertEqual(send.label, "Stop")

    field.tap()
    app.typeText("Steering input")
    XCTAssertEqual(send.label, "Steer")
    send.tap()
    XCTAssertTrue(transcriptText(app, "Steering input").waitForExistence(timeout: 5))
    XCTAssertEqual(send.label, "Stop")

    field.tap()
    app.typeText("Queued input")
    send.press(forDuration: 0.7)
    XCTAssertTrue(transcriptText(app, "Queued input").waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Edit queued message"].exists)
    XCTAssertEqual(send.label, "Stop")
    send.tap()
    XCTAssertTrue(app.buttons["Edit returned message"].waitForExistence(timeout: 5))
    XCTAssertEqual(send.label, "Send")
    XCTAssertFalse(send.isEnabled)
  }

  @MainActor
  func testAcceptedSendKeepsWhatWasAddedWhileWaiting() {
    let app = XCUIApplication()
    app.launchArguments = ["--shell-preview", "--slow-input-preview"]
    app.launch()
    openFixtureConversation(app)
    let field = app.descendants(matching: .any)["conversationDraft"].firstMatch
    field.tap()
    app.typeText("Send this.")
    app.buttons["conversationSendButton"].tap()
    field.tap()
    app.typeText("Keep this.")
    expectation(for: NSPredicate(format: "value == %@", "Keep this."), evaluatedWith: field)
    waitForExpectations(timeout: 8)
    XCTAssertTrue(transcriptText(app, "Send this.").exists)
    app.typeKey("z", modifierFlags: .command)
    XCTAssertEqual(field.value as? String, "Keep this.")
  }

  @MainActor
  func testTakingBackQueueItemPreservesOtherDraft() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview", "--queue-preview"]
    app.launch()
    openFixtureConversation(app)
    let field = app.descendants(matching: .any)["conversationDraft"].firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    app.typeText("Keep this draft")
    app.buttons["Edit queued message"].tap()
    let restored = NSPredicate(format: "value == %@", "Then open a pull request")
    expectation(for: restored, evaluatedWith: field)
    waitForExpectations(timeout: 5)
    XCTAssertEqual(field.value as? String, "Then open a pull request")
    app.buttons["conversationSendButton"].tap()
    expectation(for: NSPredicate(format: "value == %@", "Keep this draft"), evaluatedWith: field)
    waitForExpectations(timeout: 5)
  }

  @MainActor
  func testSearchTypesAndOpensMessageResult() {
    let app = XCUIApplication()
    app.launchArguments = ["--design-preview"]
    app.launch()
    app.tabBars.buttons["Artifacts"].tap()
    app.tabBars.buttons["Search"].tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    XCTAssertTrue(app.staticTexts["Recent sessions"].exists)
    field.tap()
    app.typeText("clock")
    let message = app.buttons.matching(identifier: "searchMessageResult").firstMatch
    XCTAssertTrue(message.waitForExistence(timeout: 5))
    XCTAssertTrue(message.staticTexts["Fix flaky auth test"].exists)
    message.tap()
    XCTAssertTrue(app.buttons["BackButton"].waitForExistence(timeout: 5))
    XCTAssertTrue(transcriptText(app, "The client reads the clock").exists)
  }

  @MainActor
  private func transcriptText(_ app: XCUIApplication, _ text: String) -> XCUIElement {
    app.collectionViews["transcript"].descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch
  }

  @MainActor
  private func openFixtureConversation(_ app: XCUIApplication) {
    let row = fixtureConversationRow(app)
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    let enabled = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: row)
    XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 8), .completed)
    row.tap()
    XCTAssertTrue(app.buttons["BackButton"].waitForExistence(timeout: 5), app.debugDescription)
  }

  @MainActor
  private func fixtureConversationRow(_ app: XCUIApplication) -> XCUIElement {
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Fix flaky auth test")).firstMatch
  }

  @MainActor
  private func assertControl(_ control: XCUIElement, named name: String, file: StaticString = #filePath, line: UInt = #line) {
    XCTAssertEqual(control.label, name, file: file, line: line)
    let frame = control.frame
    XCTAssertGreaterThanOrEqual(frame.width, 44, "\(name) frame \(frame)", file: file, line: line)
    XCTAssertGreaterThanOrEqual(frame.height, 44, "\(name) frame \(frame)", file: file, line: line)
  }
}
