import SwiftUI

struct PluginSettingsSnapshot: Decodable {
  struct Plugin: Decodable, Identifiable {
    let id: String
    let plugin: String
    let root: String
    let name: String
    let manifestName: String
    let description: String
    let version: String
    let builtIn: Bool
    var on: Bool?
    let canSwitch: Bool
    let state: String
    var update: String? = nil
    var source: String? = nil

    var signsOut: Bool { manifestName == "ad.tailscale-idp" || manifestName == "pi.sign-in" }
    var icon: String {
      switch manifestName {
      case "pi.canvas": "scribble"
      case "pi.git": "plusminus"
      case "pi.subagents": "point.3.connected.trianglepath.dotted"
      default: "puzzlepiece.extension"
      }
    }
    var detail: String? {
      switch state {
      case "changed": return "Changed"
      case "failed": return "Failed"
      case "off_pending", "on_pending": return "Changes pending"
      case "needs_install": return "Needs install"
      case "refused", "refused_running": return "Refused"
      case "shadowed": return "Shadowed"
      default: return version.isEmpty ? nil : version
      }
    }
  }
  var rows: [Plugin]
  let updates: Int
  let pending: Int
  let path: String
  let canManage: Bool
  var badge: String? { updates == 0 ? nil : "\(updates) \(updates == 1 ? "update" : "updates")" }
}

struct PluginSettingsView: View {
  struct Confirmation: Identifiable {
    let title: String
    let message: String
    let action: () async -> Void
    var id: String { title }
  }
  let model: AppModel
  let colors: ShellTheme.Colors?
  @State var snapshot: PluginSettingsSnapshot?
  let updated: (PluginSettingsSnapshot) -> Void
  @State private var showAll = false
  @State private var busy = false
  @State private var confirmation: Confirmation?
  @State private var changes: [String]?
  @State private var failure: String?

  private var canManage: Bool {
    snapshot?.canManage == true && !busy && (SettingsPreview.requested || model.status == "Connected")
  }

  var body: some View {
    VStack(spacing: 0) {
      SettingsHeader(title: "Plugins", parent: "Settings", colors: colors, trailing: add)
      ScrollView {
        VStack(spacing: 14) {
          if let snapshot {
            if snapshot.pending > 0 { ready(snapshot) }
            section("Yours", rows: snapshot.rows.filter { !$0.builtIn })
            let builtIn = snapshot.rows.filter(\.builtIn)
            section("Built in", rows: showAll ? builtIn : Array(builtIn.prefix(3)), expandable: builtIn.count > 3)
          } else {
            Text("Roam only shares plugin settings with the owner.")
              .font(.footnote).foregroundStyle(.secondary)
          }
          if let failure { Text(failure).font(.footnote).accessibilityIdentifier("pluginFailure") }
        }.padding(.horizontal, 16).padding(.top, 12)
      }
    }
    .buttonStyle(.plain)
    .toolbar(.hidden, for: .navigationBar)
    .confirmationDialog(confirmation?.title ?? "Plugins", isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }), titleVisibility: .visible, presenting: confirmation) { item in
      Button(item.title, role: item.title == "Turn off" ? .destructive : nil) { Task { await item.action() } }
    } message: { item in Text(item.message) }
    .sheet(isPresented: Binding(get: { changes != nil }, set: { if !$0 { changes = nil } })) {
      RoamBottomSheet(colors: colors, title: "What changed", handleID: "dismissPluginChanges", locked: false, height: 320) {
        VStack(alignment: .leading, spacing: 12) {
          Text("What changed").font(.headline)
          ScrollView {
            VStack(alignment: .leading, spacing: 8) {
              ForEach(changes ?? [], id: \.self) { Text($0) }
            }.frame(maxWidth: .infinity, alignment: .leading)
          }
        }.padding(16)
      }
    }
  }

  private var add: AnyView? {
    guard let snapshot, canManage, let base = URL(string: SettingsPreview.requested ? "https://studio.example" : model.origin),
      let url = URL(string: snapshot.path, relativeTo: base)?.absoluteURL else { return nil }
    return AnyView(Link(destination: url) {
      Image(systemName: "plus").frame(width: 44, height: 44).shellControl(colors)
    }.accessibilityLabel("Add plugin on the web"))
  }

  private func section(_ title: String, rows: [PluginSettingsSnapshot.Plugin], expandable: Bool = false) -> some View {
    SettingsGroup(title: title, colors: colors, action: expandable ? AnyView(
      Button(showAll ? "Show less" : "Show all") { showAll.toggle() }
        .font(.footnote).foregroundStyle(colors?[\.accent] ?? .accentColor)
        .padding(.vertical, 5).contentShape(Rectangle())
    ) : nil) {
        if rows.isEmpty { Text("No plugins").padding(14) }
        ForEach(rows) { row in
          HStack(spacing: 12) {
            Image(systemName: row.icon).font(.system(size: 17)).frame(width: 26)
              .foregroundStyle(colors?[\.secondary] ?? .secondary).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
              Text(row.name)
              if let update = row.update, let source = row.source {
                Button("Update to \(update)") {
                  confirmation = .init(title: "Update", message: "Roam will update and reload this source's plugins.") { await run("update", source) }
                }.font(.subheadline).foregroundStyle(colors?[\.secondary] ?? .secondary).disabled(!canManage)
              } else if let detail = row.detail {
                Text(detail).font(.subheadline).foregroundStyle(colors?[\.secondary] ?? .secondary)
              }
            }
            Spacer(minLength: 0)
            if let on = row.on {
              Toggle(row.name, isOn: Binding(get: { on }, set: { next in Task { await request(row, on: next) } }))
                .toggleStyle(RoamSwitchStyle(colors: colors, showsLabel: false)).disabled(!row.canSwitch || !canManage)
                .accessibilityLabel(row.name).accessibilityIdentifier("plugin-\(row.manifestName)")
            }
          }.padding(.horizontal, 16).frame(minHeight: row.detail == nil && row.update == nil ? 52 : 58)
          if row.id != rows.last?.id { Divider().padding(.leading, 54) }
        }
    }
  }

  private func ready(_ snapshot: PluginSettingsSnapshot) -> some View {
    let names = snapshot.rows.filter { $0.state == "changed" }.map(\.name)
    return VStack(alignment: .leading, spacing: 14) {
      VStack(alignment: .leading, spacing: 3) {
        Text(names.count == 1 && snapshot.pending == 1 ? "Changes ready in \(names[0])" : "Plugin changes ready").font(.headline)
        Text("Applying reloads \(snapshot.pending == 1 ? "this plugin" : "these plugins"). Running sessions keep going.")
          .font(.subheadline).foregroundStyle(colors?[\.secondary] ?? .secondary)
      }
      HStack(spacing: 8) {
        Button {
          confirmation = .init(title: "Apply", message: "Roam will reload the changed plugins. Running sessions keep going.") { await run("apply") }
        } label: {
          HStack(spacing: 4) {
            Image(systemName: "checkmark").frame(width: 20).accessibilityHidden(true)
            Text("Apply")
          }
            .padding(.leading, 8).padding(.trailing, 14).frame(height: 34)
            .foregroundStyle(colors?[\.canvas] ?? Color(uiColor: .systemBackground))
            .background(colors?[\.text] ?? .primary, in: RoundedRectangle(cornerRadius: 9))
            .frame(minHeight: 44).contentShape(Rectangle())
        }.disabled(!canManage)
        Button { Task { await showChanges() } } label: {
          Text("What changed").padding(.horizontal, 14).frame(height: 34)
            .background(colors?[\.raised] ?? .secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 9))
            .frame(minHeight: 44).contentShape(Rectangle())
        }
      }.font(.subheadline.weight(.medium)).padding(.vertical, -5)
    }.frame(maxWidth: .infinity, alignment: .leading).padding(18)
      .background((colors?[\.accent] ?? .accentColor).opacity(0.14), in: RoundedRectangle(cornerRadius: 14))
  }

  private func request(_ row: PluginSettingsSnapshot.Plugin, on: Bool) async {
    guard canManage else { return }
    if on { await set(row, on: true); return }
    let dependants: [String]
    if SettingsPreview.requested { dependants = [] }
    else {
      busy = true
      let result: [String]? = try? await model.web?.pluginSettings("impact", row.plugin, row.root)
      busy = false
      guard let result else { failure = "Could not check what turning off \(row.name) affects."; return }
      dependants = result
    }
    var message = "\(row.name) will stop running."
    if !row.description.isEmpty { message += "\n\n\(row.description)" }
    if !dependants.isEmpty { message += "\n\nRequired by: \(dependants.joined(separator: ", "))." }
    if row.signsOut { message += "\n\nThis signs this iPhone out of Roam." }
    confirmation = .init(title: "Turn off", message: message) { await set(row, on: false) }
  }

  private func set(_ row: PluginSettingsSnapshot.Plugin, on: Bool) async {
    guard canManage, let index = snapshot?.rows.firstIndex(where: { $0.id == row.id }) else { return }
    busy = true
    defer { busy = false }
    failure = nil
    snapshot?.rows[index].on = on
    let outcome: String?
    if SettingsPreview.requested { outcome = "delivered" }
    else { outcome = try? await model.web?.pluginSettings("switch", row.manifestName, on ? "on" : "off") }
    if outcome != "delivered" {
      snapshot?.rows[index].on = row.on
      failure = outcome == "owed" ? "Roam saved the switch, but did not finish applying it." : "Could not change \(row.name)."
    }
    if !SettingsPreview.requested && !on && row.signsOut && outcome == "delivered" { model.signOut(); return }
    await refresh()
  }

  private func run(_ command: String, _ key: String = "") async {
    guard canManage else { return }
    busy = true
    defer { busy = false }
    if SettingsPreview.requested { return }
    let result: Bool? = try? await model.web?.pluginSettings(command, key)
    failure = result == true ? nil : "Roam could not finish this change."
    await refresh()
  }

  private func showChanges() async {
    if SettingsPreview.requested { changes = ["Layout"]; return }
    changes = try? await model.web?.pluginSettings("changes")
    if changes == nil { failure = "Could not read the changes from Roam." }
  }

  private func refresh() async {
    if SettingsPreview.requested { return }
    if let current: PluginSettingsSnapshot = try? await model.web?.pluginSettings("list") {
      snapshot = current
      updated(current)
    }
  }
}

enum PluginPreview {
  static var requested: Bool {
    #if DEBUG
      ProcessInfo.processInfo.arguments.contains("--plugins-preview")
    #else
      false
    #endif
  }
  static let snapshot = PluginSettingsSnapshot(rows: [
    row("Layout", "ad.layout", state: "changed"),
    row("Tailscale sign-in", "ad.tailscale-idp", version: "0.4.1"),
    row("Senzu", "ad.senzu", update: "0.7.0"),
    row("Canvas", "pi.canvas", builtIn: true),
    row("Git", "pi.git", builtIn: true),
    row("Subagents", "pi.subagents", builtIn: true),
    row("Sign-in", "pi.sign-in", builtIn: true, required: true),
  ], updates: 1, pending: 1, path: "/", canManage: true)

  private static func row(_ title: String, _ name: String, version: String = "", state: String = "loaded", builtIn: Bool = false, required: Bool = false, update: String? = nil) -> PluginSettingsSnapshot.Plugin {
    .init(id: name, plugin: name, root: "", name: title, manifestName: name, description: "", version: version,
      builtIn: builtIn, on: required ? nil : true, canSwitch: !required, state: state, update: update, source: update == nil ? nil : name)
  }
}
