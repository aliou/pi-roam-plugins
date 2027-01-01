import SwiftUI

struct RoamProjectOverview: Decodable {
  enum State: String, Decodable {
    case ready, archived, forbidden, unavailable, offline

    var title: String {
      switch self {
      case .ready: "Project"
      case .archived: "Project archived"
      case .forbidden: "You don’t have access to this project"
      case .unavailable: "Project not available"
      case .offline: "Roam is offline"
      }
    }
  }

  struct Row: Decodable, Identifiable {
    let id: String
    let name: String
    let icon: String
    var detail: String? = nil
    var caption: String? = nil
    var path: String? = nil
  }

  let state: State
  var canStart: Bool? = nil
  var name: String? = nil
  var location: String? = nil
  var machine: String? = nil
  var path: String? = nil
  var documents: [Row]? = nil
  var settings: [Row]? = nil
  var archived: [Row]? = nil
  var incomplete: Bool? = nil
}

struct ProjectOverviewView<Rows: View, Composer: View>: View {
  let project: RoamProject
  let current: RoamProject?
  let colors: ShellTheme.Colors?
  let origin: String
  let preview: Bool
  let connection: String
  let read: () async throws -> RoamProjectOverview
  let back: () -> Void
  @ViewBuilder let rows: () -> Rows
  @ViewBuilder let composer: () -> Composer
  @State private var overview: RoamProjectOverview?
  @State private var showArchive = false

  private var secondary: Color { colors?[\.secondary] ?? .secondary }
  private var raised: Color { colors?[\.raised] ?? .secondary.opacity(0.12) }
  private var state: RoamProjectOverview.State? {
    if connection == "Reconnecting…" { return .offline }
    return overview?.state
  }

  var body: some View {
    VStack(spacing: 0) {
      header
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          if state == .ready {
            section("Sessions") {
              if overview?.archived != nil {
                Button("Archived") { showArchive = true }
                  .foregroundStyle(colors?[\.accent] ?? .accentColor)
              }
            }
            if let current, current.count != nil {
              if current.sessions.isEmpty { note("No sessions in this project.") }
              else { rows().padding(.horizontal, 4) }
            } else {
              note("Sessions are unavailable.")
            }
            if let documents = overview?.documents {
              section("Documents and boards") { EmptyView() }
              if documents.isEmpty { note("No documents or boards to show.") }
              else { group(documents) }
            }
            if let settings = overview?.settings, !settings.isEmpty {
              section("Project settings") { EmptyView() }.padding(.top, 14)
              group(settings)
            }
            if overview?.incomplete == true { note("Some project details are unavailable.") }
            if overview?.canStart == false { note("You can’t start sessions in this project.") }
          } else if let state {
            ContentUnavailableView {
              Label(state.title, systemImage: state == .offline ? "wifi.slash" : "folder")
            } description: {
              if state == .unavailable { Text("It may have been removed or you may no longer have access.") }
            }
          } else {
            ProgressView("Loading project…").frame(maxWidth: .infinity).padding()
          }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
      }
      .scrollDismissesKeyboard(.interactively)
      if state == .ready, overview?.canStart == true, current != nil {
        composer()
      }
    }
    .padding(.top, -3)
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .task(id: "\(connection)/\(current?.id ?? "")") {
      guard connection != "Reconnecting…" else { overview = nil; return }
      overview = nil
      do {
        let value = try await read()
        if !Task.isCancelled { overview = value }
      } catch {
        if !Task.isCancelled { overview = .init(state: .unavailable) }
      }
    }
    .sheet(isPresented: $showArchive) {
      NavigationStack {
        if let archived = overview?.archived, !archived.isEmpty {
          List(archived) { row in Label(row.name, systemImage: row.icon) }
            .navigationTitle("Archived sessions")
        } else {
          ContentUnavailableView("No archived sessions to show", systemImage: "archivebox")
            .navigationTitle("Archived sessions")
        }
      }
    }
  }

  private var header: some View {
    let title = current?.name ?? overview?.name ?? project.name
    let location = state == .ready ? overview?.location : nil
    let machine = overview?.machine
    return HStack(spacing: 8) {
      Button(action: back) { glyph("chevron.left") }
        .accessibilityLabel("Back to Sessions")
        .accessibilityIdentifier("projectBack")
      VStack(spacing: 2) {
        Text(title)
          .font(.subheadline.weight(.semibold)).lineLimit(1)
          .accessibilityIdentifier("projectTitle")
        if let location { ProjectFolderLabel(folder: location, machine: machine).foregroundStyle(secondary) }
      }
      .padding(.horizontal, 12)
      .frame(maxWidth: 202, minHeight: 44)
      .shellControl(colors)
      .frame(maxWidth: .infinity)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel([title, machine, location].compactMap { $0 }.joined(separator: ", "))
      .accessibilityAddTraits(.isHeader)
      Menu {
        if let url = url(for: overview?.path) { Link("Open on the web", destination: url) }
        Button("Archived sessions", systemImage: "archivebox") { showArchive = true }
          .disabled(overview?.archived == nil)
      } label: { glyph("ellipsis") }
      .accessibilityLabel("Project options")
      .disabled(state != .ready)
    }
    .buttonStyle(.plain)
    .padding(.horizontal, 16)
    .frame(minHeight: 54)
  }

  private func glyph(_ icon: String) -> some View {
    (icon == "ellipsis" ? Image(uiImage: shellMoreSymbol) : Image(systemName: icon))
      .font(.system(size: 17, weight: .semibold))
      .frame(width: 44, height: 44)
      .shellControl(colors)
  }

  private func section<Action: View>(_ name: String, @ViewBuilder action: () -> Action) -> some View {
    HStack {
      Text(name).accessibilityAddTraits(.isHeader)
      Spacer()
      action()
    }
    .font(.footnote.weight(.semibold)).foregroundStyle(secondary)
    .padding(.horizontal, 4).frame(minHeight: 34)
  }

  private func note(_ text: String) -> some View {
    Text(text).font(.footnote).foregroundStyle(secondary).padding(.horizontal, 4).padding(.vertical, 8)
  }

  private func group(_ rows: [RoamProjectOverview.Row]) -> some View {
    VStack(spacing: 0) {
      ForEach(rows) { row in
        if row.id != rows.first?.id { Divider().padding(.leading, 54) }
        if let url = url(for: row.path) {
          Link(destination: url) { rowLabel(row, chevron: true) }.buttonStyle(.plain)
        } else {
          rowLabel(row, chevron: preview)
        }
      }
    }
    .background(raised, in: RoundedRectangle(cornerRadius: 14))
  }

  private func rowLabel(_ row: RoamProjectOverview.Row, chevron: Bool) -> some View {
    HStack(spacing: 12) {
      Group {
        switch row.icon {
        case "square.grid.2x2": Image(uiImage: .projectBoard)
        case "book": Image(uiImage: .projectInstructions)
        default: Image(systemName: row.icon)
        }
      }.foregroundStyle(secondary).frame(width: 26).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(row.name).font(.body)
        if let caption = row.caption { Text(caption).font(.footnote).foregroundStyle(secondary) }
      }
      Spacer()
      if let detail = row.detail { Text(detail).font(.subheadline).foregroundStyle(secondary).lineLimit(1) }
      if chevron { Image(systemName: "chevron.right").font(.footnote).foregroundStyle(secondary).accessibilityHidden(true) }
    }
    .padding(.horizontal, 16).frame(minHeight: row.caption == nil ? 52 : 58)
    .contentShape(Rectangle())
  }

  private func url(for path: String?) -> URL? {
    guard let path, let base = URL(string: origin) else { return nil }
    return URL(string: path, relativeTo: base)?.absoluteURL
  }
}

#if DEBUG
extension RoamProjectOverview {
  static func preview(_ project: String) -> Self {
    guard project == "webshop" else {
      return .init(state: .ready, canStart: true, documents: [], archived: [])
    }
    return .init(
      state: .ready, canStart: true, location: "~/code/webshop", machine: "This device",
      documents: [
        .init(id: "checklist", name: "Launch checklist", icon: "doc.text", caption: "Document"),
        .init(id: "flow", name: "Checkout flow", icon: "square.grid.2x2", caption: "Board")
      ],
      settings: [
        .init(id: "defaults", name: "Session defaults", icon: "slider.horizontal.3", detail: "Opus 5.5"),
        .init(id: "instructions", name: "Instructions", icon: "book", detail: "2")
      ], archived: []
    )
  }
}
#endif

private struct ProjectFolderLabel: View {
  let folder: String
  let machine: String?

  var body: some View {
    let separator = folder.contains("\\") ? "\\" : "/"
    let parts = folder.split(separator: Character(separator))
    let prefix = machine.map { "\($0) · " } ?? ""
    ViewThatFits(in: .horizontal) {
      Text(prefix + folder).fixedSize()
      if machine != nil { Text(folder).fixedSize() }
      ForEach(Array((2..<max(2, parts.count)).reversed().prefix(4)), id: \.self) { count in
        Text("…" + separator + parts.suffix(count).joined(separator: separator)).fixedSize()
      }
      Text(parts.last.map(String.init) ?? folder).lineLimit(1).truncationMode(.head)
    }
    .font(.caption).lineLimit(1)
  }
}
