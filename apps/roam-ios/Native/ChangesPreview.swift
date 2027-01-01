import Foundation
import SwiftUI

@MainActor final class ChangesPreview {
  static var enabled: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--changes-preview")
    #else
      false
    #endif
  }

  static var shelf: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--shelf-preview")
    #else
      false
    #endif
  }

  static var views: Bool { enabled || shelf }

  func response(_ command: String, _ value: String) -> ChangesResponse {
    #if DEBUG
      switch command {
      case "comment", "edit", "remove", "send", "comments":
        return commentResponse(command, value)
      default: break
      }
      if command == "patch" {
        return .init(kind: "patch", text: value == "src/auth/client.ts" ? Self.client : Self.session)
      }
      return .init(kind: "ready", stack: .init(branch: "fix-clock", base: .init(name: "main"), revisions: [
        .init(kind: "working"), .init(kind: "commit"), .init(kind: "commit"), .init(kind: "commit")
      ]), files: [
        .init(path: "src/auth/client.ts", previous: nil, status: "modified", additions: 12, deletions: 4),
        .init(path: "src/auth/session.ts", previous: nil, status: "modified", additions: 8, deletions: 6),
        .init(path: "src/auth/token.ts", previous: nil, status: "modified", additions: 7, deletions: 2),
        .init(path: "test/client.test.ts", previous: nil, status: "modified", additions: 8, deletions: 3),
        .init(path: "test/session.test.ts", previous: nil, status: "modified", additions: 6, deletions: 3)
      ], additions: 41, deletions: 18)
    #else
      .init(kind: "failed")
    #endif
  }

  #if DEBUG
    private var comments: [ChangesResponse.Comment] = [
      .init(authorName: "You", comment: "a", mine: true, state: "draft", body: "Default this to the system clock so callers outside tests don’t change.",
        anchor: .init(path: "src/auth/client.ts", side: "new", line: 21, endLine: 21, quote: ["  const now = () => clock.now();"])),
      .init(authorName: "You", comment: "b", mine: true, state: "draft", body: "Use the injected clock here too.",
        anchor: .init(path: "src/auth/session.ts", side: "new", line: 1, endLine: 1, quote: ["const now = clock.now();"]))
    ]

    private func commentResponse(_ command: String, _ value: String) -> ChangesResponse {
      let data = Data(value.utf8)
      let fields = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
      let id = fields?["comment"] as? String
      switch command {
      case "send":
        for index in comments.indices { comments[index].state = "open" }
      case "remove":
        comments.removeAll { $0.comment == id }
      case "edit":
        if let index = comments.firstIndex(where: { $0.comment == id }), let body = fields?["body"] as? String {
          comments[index].body = body
        }
      case "comment":
        struct Input: Decodable { let anchor: ChangesResponse.Comment.Anchor; let body: String }
        if let input = try? JSONDecoder().decode(Input.self, from: data) {
          comments.append(.init(authorName: "You", comment: UUID().uuidString, mine: true, state: "draft", body: input.body, anchor: input.anchor))
        }
      default: break
      }
      return .init(kind: "comments", comments: comments)
    }

    private static let client = """
    @@ -18,7 +18,8 @@ createClient
     export function createClient(
    -  options: Options,
    +  { clock, ...options }: Options,
     ) {
    -  const now = Date.now();
    +  const now = () => clock.now();
       return {
    +    expired: () => token.exp < now(),
         refresh,
       };
    """

    private static let session = """
    @@ -1 +1 @@ createSession
    -const now = Date.now();
    +const now = clock.now();
    """
  #endif
}

#if DEBUG

struct FilesPreview: View {
  static var requested: Bool { ProcessInfo.processInfo.arguments.contains("--files-preview") }
  @State private var visible = true
  @State private var draft = ""
  private let root = "/webshop"
  private let preferred = "/webshop/src/auth"
  private let colors = ShellTheme.bundled?.dark

  var body: some View {
    VStack {
      Button("Files") { visible = true }
      TextEditor(text: $draft).accessibilityIdentifier("filesPreviewDraft")
    }
    .padding()
    .preferredColorScheme(.dark)
    .sheet(isPresented: $visible) {
      FilesView(colors: colors, read: { folder, query, _ in listing(folder, query) }, open: { file in
        FileViewer(file: file, colors: colors, read: { _ in content(file) }, markdown: { _ in "<h1>Auth</h1><p>Session helpers for the webshop.</p>" }, quote: {
          draft += $0.split(separator: "\n", omittingEmptySubsequences: false).map { "> \($0)" }.joined(separator: "\n")
        })
      })
    }
  }

  private func file(_ path: String, kind: String = "file", size: Int? = nil, additions: Int? = nil, deletions: Int? = nil) -> RoamFile {
    RoamFile(path: path, name: URL(filePath: path).lastPathComponent, kind: kind, size: size, additions: additions, deletions: deletions, machine: "preview", workspace: "preview")
  }

  private func listing(_ requested: String, _ query: String) -> RoamFilesResponse {
    let folder = requested.isEmpty ? preferred : requested
    let parents = [root, root + "/src", preferred, preferred + "/fixtures"]
    let crumbs: [RoamFilesResponse.Step] = parents.filter { folder == $0 || folder.hasPrefix($0 + "/") }
      .map { .init(path: $0, name: URL(filePath: $0).lastPathComponent) }
    let auth = [file(preferred + "/fixtures", kind: "directory"),
      file(preferred + "/client.ts", additions: 12, deletions: 4),
      file(preferred + "/session.ts", additions: 8, deletions: 6),
      file(preferred + "/session.test.ts", additions: 3, deletions: 1),
      file(preferred + "/tokens.ts", size: 4000), file(preferred + "/README.md", size: 2000), file(preferred + "/flow.png", size: 180000)]
    let fixture = file(preferred + "/fixtures/session.json", size: 41)
    let rows: [RoamFile]
    if !query.isEmpty { rows = (auth + [fixture]).filter { $0.name.localizedCaseInsensitiveContains(query) } }
    else if folder == preferred { rows = auth }
    else if folder == root { rows = [file(root + "/src", kind: "directory")] }
    else if folder == root + "/src" { rows = [file(preferred, kind: "directory")] }
    else { rows = [fixture] }
    return .init(kind: "folder", crumbs: crumbs, machineName: "This device", rows: rows,
      added: requested.isEmpty && query.isEmpty ? [file("/uploads/IMG_2041.heic")] : [])
  }

  private func content(_ file: RoamFile) -> RoamFilesResponse {
    switch file.name {
    case "README.md": .init(kind: "text", text: "# Auth\n\nSession helpers for the webshop.")
    case "session.json": .init(kind: "text", text: "{\n  \"session\": \"webshop\"\n}")
    case "flow.png", "IMG_2041.heic": .init(kind: "download", size: file.size)
    default: .init(kind: "text", text: "export function session() {\n  return 'webshop';\n}\n")
    }
  }
}
#endif
