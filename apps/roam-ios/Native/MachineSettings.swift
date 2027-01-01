import SwiftUI

struct RoamMachine: Decodable, Hashable, Identifiable {
  let machine: String
  let name: String
  let status: String
  let access: String
  var id: String { machine }
  var ready: Bool { status == "ready" }
}

struct RoamMachinePorts: Decodable {
  struct Port: Decodable, Identifiable {
    let forward: String
    let port: Int
    let name: String
    let `public`: Bool
    let url: String?
    let publicUrl: String?
    var id: String { forward }
    var title: String { name.isEmpty ? "Port \(port)" : "\(name) · \(port)" }
    var address: URL? {
      guard let url = (publicUrl ?? url).flatMap(URL.init(string:)), let scheme = url.scheme, ["https", "http"].contains(scheme) else { return nil }
      return url
    }
  }
  let status: String
  let canManage: Bool
  let ports: [Port]
}

struct MachineSettingsList: View {
  let machines: [RoamMachine]
  let model: AppModel
  let colors: ShellTheme.Colors?
  let webURL: URL?

  var body: some View {
    VStack(spacing: 0) {
      SettingsHeader(title: "Machines", parent: "Settings", colors: colors)
      ScrollView {
        VStack(spacing: 12) {
          SettingsGroup(title: "Machines", colors: colors) {
            if machines.isEmpty { Text("No machines").padding(14) }
            ForEach(machines) { machine in
              NavigationLink {
                MachineSettingsDetail(machine: machine, model: model, colors: colors, webURL: webURL)
              } label: {
                ProviderRow(title: machine.name, detail: machine.ready ? "Ready" : "Unavailable", icon: "desktopcomputer", navigates: true)
              }.accessibilityIdentifier("machine-\(machine.id)")
              if machine.id != machines.last?.id { Divider().padding(.leading, 50) }
            }
          }
          if let webURL { Link("Add a machine on the web", destination: webURL) }
        }.padding(.horizontal, 16)
      }
    }
    .buttonStyle(.plain)
    .toolbar(.hidden, for: .navigationBar)
  }
}

struct MachineSettingsDetail: View {
  struct Change: Identifiable {
    let port: RoamMachinePorts.Port
    let action: String
    var id: String { port.id }
    var title: String { action == "close" ? "Close port" : action == "public" ? "Make public" : "Make private" }
  }
  let machine: RoamMachine
  let model: AppModel
  let colors: ShellTheme.Colors?
  let webURL: URL?
  var workspace = ""
  @State private var ports: RoamMachinePorts?
  @State private var files = false
  @State private var change: Change?
  @State private var failure: String?
  @State private var loadingPorts = true

  var body: some View {
    VStack(spacing: 0) {
      SettingsHeader(title: machine.name, parent: "Machines", colors: colors,
        subtitle: SettingsPreview.requested && machine == MachinePreview.atlas ? "SSH · 10.0.0.12" : nil,
        trailing: webURL.map { url in AnyView(Menu {
          Link("Manage on the web", destination: url)
        } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44).shellControl(colors) }
          .accessibilityLabel("Machine options")) })
      ScrollView {
        VStack(spacing: 14) {
          stateCard
          if !loadingPorts && ports?.status != "none" {
            SettingsGroup(title: "Forwarded ports", colors: colors) {
              if let ports, !ports.ports.isEmpty {
                ForEach(ports.ports) { port in
                  HStack {
                    if let url = port.address {
                      Link(destination: url) { portRow(port) }
                    } else { portRow(port) }
                    if ports.canManage && model.status == "Connected" {
                      Menu {
                        Button(port.public ? "Make private" : "Make public") { change = .init(port: port, action: port.public ? "private" : "public") }
                        Button("Close port", role: .destructive) { change = .init(port: port, action: "close") }
                      } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44) }
                        .accessibilityLabel("Options for port \(port.port)")
                    }
                  }
                  if port.id != ports.ports.last?.id { Divider().padding(.leading, 50) }
                }
              } else {
                Text(ports?.status == "ready" ? "No forwarded ports" : "Forwarded ports unavailable")
                  .foregroundStyle(colors?[\.secondary] ?? .secondary)
                  .frame(maxWidth: .infinity, alignment: .leading).padding(14)
              }
            }
          }
          if machine.access != "none" {
            Button { files = true } label: { machineRow("Browse files", icon: "folder", chevron: true) }
              .accessibilityIdentifier("browseMachineFiles")
              .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
          }
          if let failure { Text(failure).font(.footnote) }
        }.padding(.horizontal, 16).padding(.top, 12)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background((colors?[\.canvas] ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    .buttonStyle(.plain)
    .toolbar(.hidden, for: .navigationBar)
    .sheet(isPresented: $files) {
      FilesView(colors: colors, read: { path, query, pages in
        if SettingsPreview.requested {
          return .init(kind: "folder", crumbs: [.init(path: "/home/\(machine.id)", name: machine.id)], machineName: machine.name, rows: MachinePreview.files(machine))
        }
        guard let web = model.web else { return .init(kind: "away") }
        var result: RoamFilesResponse = try await web.machineSettings("files", workspace, machine.id, path, query, String(pages))
        result.machineName = machine.name
        return result
      }, open: { file in
        FileViewer(file: file, colors: colors, read: { download in
          guard let web = model.web else { return .init(kind: "away") }
          return try await web.files(download ? "download" : "open", file.workspace, file.machine, file.path)
        }, markdown: { text in try await model.web?.fileMarkdown(text) ?? "" }, quote: nil)
      }, hiddenLast: true)
    }
    .confirmationDialog(change?.title ?? "Change port", isPresented: Binding(get: { change != nil }, set: { if !$0 { change = nil } }), titleVisibility: .visible, presenting: change) { action in
      Button(action.title, role: action.action == "close" ? .destructive : nil) { Task { await update(action) } }
    } message: { action in
      Text(action.action == "public" ? "Anyone with the link will be able to open port \(action.port.port)." : "This changes access to port \(action.port.port).")
    }
    .task { await load() }
  }

  private func portRow(_ port: RoamMachinePorts.Port) -> some View {
    machineRow(port.title, detail: port.public ? "Anyone with the link" : "Private to you", icon: "globe",
      value: port.public ? "Public" : port.address == nil ? nil : "Open", warning: port.public, chevron: port.address != nil)
  }

  private var stateCard: some View {
    let statusColor = machine.ready ? colors?[\.positive] ?? .green : colors?[\.negative] ?? .red
    return HStack(spacing: 12) {
      Image(systemName: machine.ready ? "server.rack" : "exclamationmark.circle")
        .font(.system(size: 22, weight: .medium)).frame(width: 30).foregroundStyle(statusColor)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 3) {
        Text(machine.ready ? "Ready" : "Unavailable").font(.system(size: 18, weight: .semibold)).foregroundStyle(statusColor)
        if SettingsPreview.requested && machine == MachinePreview.atlas { Text("SSH host").font(.subheadline) }
      }
      Spacer(minLength: 0)
    }.padding(.horizontal, 18).padding(.vertical, 16).frame(minHeight: 79)
      .background(statusColor.opacity(0.13), in: RoundedRectangle(cornerRadius: 14))
  }

  private func machineRow(_ title: String, detail: String? = nil, icon: String, value: String? = nil, warning: Bool = false, chevron: Bool) -> some View {
    let secondary = colors?[\.secondary] ?? .secondary
    let ink = warning ? colors?[\.warning] ?? .orange : secondary
    return HStack(spacing: 12) {
      Image(systemName: icon).font(.system(size: 17)).frame(width: 26).foregroundStyle(ink).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
        if let detail { Text(detail).font(.subheadline).foregroundStyle(secondary) }
      }
      Spacer(minLength: 0)
      if let value { Text(value).foregroundStyle(ink) }
      if chevron { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(secondary).accessibilityHidden(true) }
    }.padding(.horizontal, 16).frame(minHeight: detail == nil ? 52 : 58)
      .contentShape(Rectangle()).accessibilityElement(children: .combine)
  }

  private func load() async {
    defer { loadingPorts = false }
    if SettingsPreview.requested { ports = machine == MachinePreview.atlas ? MachinePreview.ports : nil; return }
    ports = try? await model.web?.machineSettings("ports", workspace, machine.id)
  }

  private func update(_ change: Change) async {
    let succeeded: Bool? = try? await model.web?.machineSettings("change", workspace, machine.id, change.port.id, change.action)
    failure = succeeded == true ? nil : "Could not change the port."
    await load()
  }
}

struct ConversationPorts: Decodable {
  let count: Int
  let machine: RoamMachine
  let workspace: String
}

private struct ConversationPortsChip: View {
  let model: AppModel
  let colors: ShellTheme.Colors?
  @State private var ports: ConversationPorts?
  @State private var showing = false

  var body: some View {
    Group {
      if let ports {
        Button { showing = true } label: {
          Label("\(ports.count) \(ports.count == 1 ? "port" : "ports")", systemImage: "network")
            .font(.footnote.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 44).shellControl(colors)
        }.buttonStyle(.plain).accessibilityIdentifier("shelfPorts")
          .sheet(isPresented: $showing) {
            NavigationStack {
              MachineSettingsDetail(machine: ports.machine, model: model, colors: colors, webURL: nil, workspace: ports.workspace)
            }
          }
      }
    }
    .task(id: [model.selectedSession, model.selectedConversation, model.status]) {
      ports = nil
      guard model.status == "Connected", !model.selectedSession.isEmpty else { return }
      while !Task.isCancelled {
        let next: ConversationPorts? = try? await model.web?.machineSettings("conversation")
        guard !Task.isCancelled else { return }
        ports = next
        try? await Task.sleep(for: .seconds(5))
      }
    }
  }
}

extension ConversationShelf {
  @ViewBuilder var portsChip: some View {
    if let portsModel { ConversationPortsChip(model: portsModel, colors: colors) }
  }
}

enum MachinePreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--machine-preview")
    #else
      false
    #endif
  }
  static let atlas = RoamMachine(machine: "atlas", name: "atlas", status: "ready", access: "use")
  static func files(_ machine: RoamMachine) -> [RoamFile] {
    [".config", "Projects"].map { name in
      RoamFile(path: "/home/\(machine.id)/\(name)", name: name, kind: "directory", machine: machine.id, workspace: "")
    }
  }
  static let machines = [atlas,
    RoamMachine(machine: "local", name: "This device", status: "ready", access: "use"),
    RoamMachine(machine: "build", name: "Build machine", status: "unavailable", access: "read"),
  ]
  static let ports = RoamMachinePorts(status: "ready", canManage: false, ports: [
    .init(forward: "web", port: 8080, name: "", public: false, url: "https://example.invalid", publicUrl: nil),
    .init(forward: "app", port: 3000, name: "", public: true, url: nil, publicUrl: "https://example.invalid"),
  ])
}
