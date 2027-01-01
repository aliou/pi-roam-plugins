import SwiftUI

struct ChangesResponse: Decodable {
  struct File: Decodable, Identifiable {
    let path: String
    let previous: String?
    let status: String
    let additions: Int
    let deletions: Int
    var id: String { path }
  }

  struct Stack: Decodable {
    struct Base: Decodable { let name: String }
    struct Revision: Decodable { let kind: String }
    let branch: String
    var root: String? = nil
    let base: Base?
    let revisions: [Revision]
  }

  struct Comment: Decodable {
    struct Anchor: Decodable {
      let path: String
      let side: String
      let line: Int
      let endLine: Int
      let quote: [String]
    }
    let authorName: String
    var comment: String = ""
    var mine: Bool? = nil
    var state: String
    var body: String
    let anchor: Anchor
  }

  struct Folder: Decodable { let path: String; let files: Int }

  let kind: String
  var stack: Stack? = nil
  var files: [File]? = nil
  var folders: [Folder]? = nil
  var comments: [Comment]? = nil
  var additions: Int? = nil
  var deletions: Int? = nil
  var cut: Bool? = nil
  var text: String? = nil
  var machine: String? = nil

  var issue: String {
    switch kind {
    case "away": "The machine is unavailable."
    case "no-repository": "This folder is not in a repository."
    case "no-folder": "This conversation has no working folder."
    case "empty": "No changes in this range."
    case "binary": "Binary file. No text diff to show."
    case "large": "This diff is too large to display."
    default: "Could not read changes."
    }
  }
}

@MainActor @Observable
final class ChangesReview {
  typealias Read = (String, String) async throws -> ChangesResponse

  var result: ChangesResponse?
  var patch: ChangesResponse?
  var scope = "working"
  var path = ""
  var expanded: [String: ChangesResponse] = [:]
  var loading = false
  var presented = false
  var comments: [ChangesResponse.Comment] = []
  var commentIssue = false
  var writing = false
  var shelf: ChangesShelfCount?
  private var sendID = UUID().uuidString
  let preview = ChangesPreview()
  private(set) var viewed: Set<String> = []
  private var viewedKey: String?
  private var request = 0

  var files: [ChangesResponse.File] {
    ((result?.files ?? []) + expanded.values.flatMap { $0.files ?? [] }).sorted { $0.path < $1.path }
  }
  var file: ChangesResponse.File? { files.first { $0.path == path } }

  func restoreViewed(_ key: String) {
    guard !ChangesPreview.views, viewedKey != key else { return }
    viewedKey = key
    viewed = Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
  }

  func toggleViewed(_ path: String) {
    if !viewed.insert(path).inserted { viewed.remove(path) }
    if let viewedKey { UserDefaults.standard.set(viewed.sorted(), forKey: viewedKey) }
  }

  func load(showPatch: Bool, awakeOnly: Bool = false, _ read: Read) async {
    guard showPatch else {
      let response = try? await read(awakeOnly ? "summary-if-awake" : "summary", "working")
      updateShelf(response)
      return
    }
    request += 1
    let current = request
    let selectedScope = scope
    loading = true
    let response = (try? await read("read", selectedScope)) ?? .init(kind: "failed")
    guard request == current else { return }
    if selectedScope == "working" { updateShelf(response) }
    result = response
    expanded.removeAll()
    loading = false
    if showPatch {
      await select(file?.path ?? response.files?.first?.path ?? "", read)
      await updateComments("comments", "", read)
    }
  }

  private func updateShelf(_ result: ChangesResponse?) {
    guard let result else { return }
    switch result.kind {
    case "ready":
      shelf = ChangesShelfCount(additions: result.cut == true || result.folders?.isEmpty == false ? nil : result.additions,
        deletions: result.cut == true || result.folders?.isEmpty == false ? nil : result.deletions)
    case "empty", "no-repository", "no-folder": shelf = nil
    default: break
    }
  }

  var drafts: Int { comments.filter { $0.mine == true && $0.state == "draft" }.count }

  @discardableResult
  func updateComments(_ action: String, _ value: String, _ read: Read) async -> Bool {
    guard !writing else { return false }
    writing = true
    defer { writing = false }
    let response = try? await read(action, value)
    guard let rows = response?.comments, response?.kind == "comments" else {
      commentIssue = true
      return false
    }
    comments = rows
    commentIssue = false
    return true
  }

  func send(_ read: Read) async {
    if await updateComments("send", payload(["requestId": sendID]), read) { sendID = UUID().uuidString }
  }

  func payload(_ fields: [String: Any]) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: fields) else { return "" }
    return String(decoding: data, as: UTF8.self)
  }

  func expand(_ folder: String, _ read: Read) async {
    let current = request
    let response = (try? await read("folder", folder)) ?? .init(kind: "failed")
    guard current == request else { return }
    expanded[folder] = response
  }

  func select(_ path: String, _ read: Read) async {
    guard !loading else { return }
    request += 1
    let current = request
    if self.path != path { patch = nil }
    self.path = path
    guard !path.isEmpty else { return }
    let response = (try? await read("patch", path)) ?? .init(kind: "failed")
    guard request == current else { return }
    patch = response
  }
}

struct ChangesView: View {
  @Environment(\.dismiss) private var dismiss
  @Bindable var review: ChangesReview
  let colors: ShellTheme.Colors?
  let refresh: () async -> Void
  let select: (String) async -> Void
  let expand: (String) async -> Void
  let read: ChangesReview.Read
  var workspace = ""
  var viewer: ((RoamFile) -> FileViewer)? = nil
  @State private var viewedFile: RoamFile?
  @State private var showsFiles = false
  @State private var selectedLine: DiffRow?
  @State private var editedDraft: ChangesResponse.Comment?
  @State private var comment = ""
  @State private var hideViewed = false

  private var subtitle: String {
    guard let stack = review.result?.stack else { return "" }
    let name = stack.branch.isEmpty ? "Detached" : stack.branch
    return stack.base.map { "\(name) → \($0.name)" } ?? name
  }

  var body: some View {
    RoamBottomSheet(colors: colors, title: "Changes", handleID: "dismissChanges", locked: false) {
      VStack(spacing: 0) {
        header
        if review.result?.stack != nil { scopes; summary }
        if review.result == nil {
          ProgressView().frame(maxHeight: .infinity)
        } else {
          if showsFiles { fileList }
          if let file = review.file { fileHeader(file); diff(file) }
          else if let result = review.result {
            Text(result.kind == "ready" ? "Choose a file from the list." : result.issue).frame(maxHeight: .infinity)
          }
          if selectedLine != nil || editedDraft != nil { commentBar }
          if review.commentIssue { Text("Could not update review comments. Try again.").font(.footnote).foregroundStyle(colors?[\.negative] ?? .red) }
          if review.file != nil || review.drafts > 0 { reviewFooter }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .foregroundStyle(colors?[\.text] ?? .primary)
    }
    .sheet(item: $viewedFile) { viewer?($0) }
  }

  private var header: some View {
    HStack {
      button("Close Changes", "xmark") { dismiss() }
      Spacer()
      VStack(spacing: 2) {
        Text("Changes").font(.headline).accessibilityAddTraits(.isHeader)
        if !subtitle.isEmpty { Text(subtitle).font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary) }
      }
      Spacer()
      button("Refresh changes", "arrow.clockwise") { Task { await refresh() } }
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 8)
  }

  private var scopes: some View {
    let commits = review.result?.stack?.revisions.filter { $0.kind == "commit" }.count ?? 0
    return HStack(spacing: 0) {
      scope("Uncommitted", "working")
      scope("Branch · \(commits)", "branch")
    }
    .padding(3)
    .shellControl(colors, radius: 10)
    .padding(.horizontal, 16)
  }

  private func scope(_ title: String, _ value: String) -> some View {
    Button {
      guard review.scope != value else { return }
      review.scope = value
      selectedLine = nil
      Task { await refresh() }
    } label: {
      Text(title).font(.subheadline.weight(.semibold))
        .frame(maxWidth: .infinity, minHeight: 34)
        .foregroundStyle(review.scope == value ? colors?[\.canvas] ?? .black : colors?[\.secondary] ?? .secondary)
        .background(review.scope == value ? colors?[\.text] ?? .white : .clear, in: RoundedRectangle(cornerRadius: 8))
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(review.scope == value ? .isSelected : [])
  }

  private var summary: some View {
    let count = (review.result?.files?.count ?? 0) + (review.result?.folders ?? []).reduce(0) { $0 + $1.files }
    return Button { showsFiles.toggle() } label: {
      HStack(spacing: 8) {
        Text(count == 1 ? "1 file" : "\(count) files").font(.subheadline.weight(.medium))
        Spacer()
        if let result = review.result, !((result.folders?.isEmpty == false) || result.cut == true) {
          counts(result.additions ?? 0, result.deletions ?? 0)
        }
        Image(systemName: showsFiles ? "chevron.up" : "chevron.down").font(.caption2.weight(.semibold))
      }
      .padding(.horizontal, 20)
      .frame(height: 46)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityIdentifier("changedFiles")
  }

  private var fileList: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 0) {
        ForEach(review.files.filter { !hideViewed || !review.viewed.contains($0.path) }) { file in
          Button { open(file.path) } label: {
            HStack {
              VStack(alignment: .leading) {
                Text(file.path).font(.footnote.monospaced())
                Text(file.previous.map { "From \($0)" } ?? file.status.capitalized)
                  .font(.caption).foregroundStyle(colors?[\.secondary] ?? .secondary)
              }
              Spacer()
              counts(file.additions, file.deletions)
            }
            .padding(.horizontal, 16).frame(minHeight: 44).contentShape(Rectangle())
          }
          .buttonStyle(.plain)
        }
        let folders = (review.result?.folders ?? []) + review.expanded.values.flatMap { $0.folders ?? [] }
        ForEach(folders, id: \.path) { folder in
          if review.expanded[folder.path]?.kind != "ready" {
            Button { Task { await expand(folder.path) } } label: {
              Label("\(folder.path) · \(folder.files) files", systemImage: "folder")
                .font(.footnote).padding(.horizontal, 16).frame(minHeight: 44)
            }.buttonStyle(.plain)
            if let issue = review.expanded[folder.path]?.issue { Text(issue).font(.footnote).padding(.horizontal, 16) }
          }
        }
        if review.result?.cut == true { Text("More files changed than are listed.").padding(16) }
      }
    }
    .frame(maxHeight: 240)
    .background(colors?[\.canvas] ?? .black)
  }

  private func fileHeader(_ file: ChangesResponse.File) -> some View {
    let index = review.files.firstIndex { $0.path == file.path } ?? 0
    return fileHeader(file, index: index)
  }

  private func fileHeader(_ file: ChangesResponse.File, index: Int) -> some View {
    HStack(spacing: 8) {
      button("Previous file", "chevron.left") { open(review.files[index - 1].path) }.disabled(index == 0 || review.loading)
      if let root = review.result?.stack?.root, let machine = review.result?.machine, viewer != nil,
        file.status != "deleted" {
        Button {
          let separator = root.contains("\\") ? "\\" : "/"
          let relative = file.path.replacingOccurrences(of: "/", with: separator)
          let target = root.hasSuffix(separator) ? root + relative : root + separator + relative
          viewedFile = RoamFile(path: target, name: relative.components(separatedBy: separator).last ?? relative, kind: "file", machine: machine, workspace: workspace)
        } label: { fileTitle(file.path) }
        .buttonStyle(.plain).accessibilityHint("Opens the file")
      } else { fileTitle(file.path) }
      Spacer(minLength: 0)
      Text("+\(file.additions) −\(file.deletions)").font(.caption.monospaced())
      Button {
        review.toggleViewed(file.path)
      } label: {
        Image(systemName: review.viewed.contains(file.path) ? "checkmark.circle" : "circle")
          .frame(minWidth: 44, minHeight: 44)
      }
      .accessibilityLabel(review.viewed.contains(file.path) ? "Mark unviewed" : "Mark viewed")
      .buttonStyle(.plain)
      button("Next file", "chevron.right") { open(review.files[index + 1].path) }.disabled(index + 1 >= review.files.count || review.loading)
    }
    .padding(.leading, 16).padding(.trailing, 4)
    .background(colors?[\.raised] ?? .gray.opacity(0.2))
  }

  private func fileTitle(_ path: String) -> some View {
    Text(path).font(.system(size: 14, weight: .medium, design: .monospaced)).lineLimit(1).truncationMode(.middle)
      .accessibilityIdentifier("changePath")
  }

  @ViewBuilder private func diff(_ file: ChangesResponse.File) -> some View {
    if let patch = review.patch {
      if let text = patch.text {
        ChangesDiffWebView(rows: DiffRow.parse(text), comments: review.comments.filter { $0.anchor.path == file.path }, colors: colors, select: {
          editedDraft = nil
          comment = ""
          selectedLine = $0
        }, edit: {
          selectedLine = nil
          editedDraft = $0
          comment = $0.body
        })
        .id(file.path)
      } else {
        Text(patch.issue).frame(maxHeight: .infinity)
      }
    } else {
      ProgressView().frame(maxHeight: .infinity)
    }
  }

  private var reviewFooter: some View {
    VStack(spacing: 8) {
      HStack(spacing: 10) {
        Menu {
          Toggle("Hide viewed files", isOn: $hideViewed)
          Button("Show changed files") { showsFiles = true }
        } label: {
          Image(systemName: "slider.horizontal.3").frame(width: 44, height: 44).shellControl(colors)
        }.accessibilityLabel("Filter changes")
        if review.drafts > 0 {
          Button {
            Task { await review.send(read); clearEditor() }
          } label: {
            Text(review.drafts == 1 ? "Send 1 comment to Pi" : "Send \(review.drafts) comments to Pi")
              .font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 50)
              .foregroundStyle(colors?[\.onAccent] ?? .black)
              .shellControl(colors, fill: colors?[\.accent])
          }.buttonStyle(.plain).disabled(review.writing)
        } else { Spacer() }
      }
    }.padding(16)
  }

  private var commentBar: some View {
    HStack(spacing: 10) {
      button("Cancel comment", "xmark", action: clearEditor)
      if let editedDraft {
        button("Delete draft", "trash") {
          Task { if await review.updateComments("remove", review.payload(["comment": editedDraft.comment]), read) { clearEditor() } }
        }
      }
      TextField("Comment on line \(selectedLine?.number ?? editedDraft?.anchor.line ?? 0)", text: $comment, axis: .vertical)
        .accessibilityIdentifier("changeComment")
      Button("Save draft") {
        Task {
          if let editedDraft {
            if await review.updateComments("edit", review.payload(["comment": editedDraft.comment, "body": comment]), read) { clearEditor() }
          } else if let line = selectedLine {
            let anchor: [String: Any] = ["path": review.path, "line": line.number, "endLine": line.number, "side": line.side, "quote": [String(line.text.prefix(4000))]]
            if await review.updateComments("comment", review.payload(["body": comment, "anchor": anchor]), read) { clearEditor() }
          }
        }
      }
      .disabled(review.writing || comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      .accessibilityIdentifier("addChangeComment")
    }.padding(16)
  }

  private func open(_ path: String) {
    showsFiles = false
    clearEditor()
    Task { await select(path) }
  }

  private func clearEditor() {
    selectedLine = nil
    editedDraft = nil
    comment = ""
  }

  private func button(_ label: String, _ icon: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: icon).frame(width: 44, height: 44).shellControl(colors)
    }.buttonStyle(.plain).accessibilityLabel(label)
  }

  private func counts(_ additions: Int, _ deletions: Int) -> some View {
    HStack(spacing: 8) {
      Text("+\(additions)").foregroundStyle(colors?[\.positive] ?? .green)
      Text("−\(deletions)").foregroundStyle(colors?[\.negative] ?? .red)
    }.font(.footnote.monospaced())
  }
}
