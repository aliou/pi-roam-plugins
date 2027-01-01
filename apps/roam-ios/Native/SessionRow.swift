import SwiftUI

enum RoamRowTime {
  static func short(_ timestamp: Double) -> String {
    let date = Date(timeIntervalSince1970: timestamp / 1000)
    let elapsed = max(0, -date.timeIntervalSinceNow)
    if elapsed < 60 { return "now" }
    if elapsed < 3_600 { return "\(Int(elapsed / 60))m" }
    if elapsed < 86_400 { return "\(Int(elapsed / 3_600))h" }
    if elapsed < 604_800 { return date.formatted(.dateTime.weekday(.abbreviated)) }
    return date.formatted(.dateTime.month(.abbreviated).day())
  }

  static func history(_ timestamp: Double) -> String {
    let date = Date(timeIntervalSince1970: timestamp / 1000)
    if Calendar.current.isDateInYesterday(date) { return "yesterday" }
    if Calendar.current.isDateInToday(date) { return date.formatted(date: .omitted, time: .shortened) }
    if -date.timeIntervalSinceNow < 604_800 { return date.formatted(.dateTime.weekday(.wide)) }
    return date.formatted(date: .abbreviated, time: .omitted)
  }
}

struct SessionRow: View {
  let session: RoamSession
  let selected: Bool
  let colors: ShellTheme.Colors?
  var compact = false
  var pinned = false
  var detailOverride: String? = nil
  @ScaledMetric(relativeTo: .body) private var titleSize = 17.0
  @ScaledMetric(relativeTo: .subheadline) private var detailSize = 15.0
  @ScaledMetric(relativeTo: .footnote) private var timeSize = 13.0

  private var state: (detail: String, ink: Color, size: CGFloat) {
    switch session.attention {
    case "needs-you": ("Asked you a question", colors?[\.warning] ?? .orange, 12)
    case "failed": ("Run failed", colors?[\.negative] ?? .red, 8)
    case "stopped": ("Stopped", colors?[\.secondary] ?? .secondary, 4)
    case "unread": ("New answer", colors?[\.information] ?? .blue, 8)
    case "working": ("Working", colors?[\.accent] ?? .blue, 5)
    default: ("No project", colors?[\.border] ?? .secondary.opacity(0.4), 4)
    }
  }

  private var detail: String {
    if let detailOverride { return detailOverride }
    let status = session.statusLine ?? state.detail
    guard let project = session.project else { return state.detail }
    return session.attention == "none" ? project : "\(status) · \(project)"
  }

  private var time: String {
    session.shortTime ?? RoamRowTime.short(session.touchedAt)
  }

  var body: some View {
    HStack(alignment: compact ? .center : .top, spacing: 12) {
      ZStack {
        if session.attention == "working" {
          Rectangle().fill(state.ink).frame(width: 5, height: 5).offset(x: -2.5, y: -2.5)
          Rectangle().fill(state.ink).frame(width: 5, height: 5).offset(x: 2.5, y: 2.5)
        } else {
          Rectangle().fill(state.ink).frame(width: state.size, height: state.size)
        }
      }
      .frame(width: 12, height: max(22, titleSize + 5))
      .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 1) {
        Text(session.name)
          .font(.system(size: titleSize, weight: session.attention == "none" ? .regular : .semibold))
          .tracking(-0.02 * titleSize)
          .lineLimit(1)
          .frame(minHeight: 22, alignment: .leading)
        if !compact { Text(detail)
          .font(.system(size: detailSize))
          .tracking(-0.01 * detailSize)
          .foregroundStyle(session.attention == "needs-you" || session.attention == "failed" ? state.ink : colors?[\.secondary] ?? .secondary)
          .lineLimit(1)
          .frame(minHeight: 20, alignment: .leading)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      HStack(spacing: 12) {
        if pinned && !compact { Image(systemName: "pin.fill").accessibilityLabel("Pinned") }
        Text(time)
      }
        .font(.system(size: timeSize))
        .foregroundStyle(colors?[\.secondary] ?? .secondary)
        .lineLimit(1)
        .frame(minHeight: max(22, titleSize + 5))
    }
    .padding(.vertical, compact ? 0 : 10)
    .padding(.horizontal, compact ? 12 : 0)
    .frame(minHeight: 46)
    .background(compact && selected ? (colors?[\.accent] ?? .accentColor).opacity(0.14) : .clear,
                in: RoundedRectangle(cornerRadius: 12))
    .contentShape(Rectangle())
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}
