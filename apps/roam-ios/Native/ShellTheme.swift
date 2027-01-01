import SwiftUI

let shellMoreSymbol = UIImage(systemName: "ellipsis", withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .medium))!

extension View {
  func shellControl(_ colors: ShellTheme.Colors?, radius: CGFloat = 12, fill: Color? = nil) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius)
    return background(fill ?? colors?[\.raised] ?? .secondary.opacity(0.12), in: shape)
      .overlay { shape.strokeBorder(colors?[\.border] ?? .primary.opacity(0.15), lineWidth: 0.5).allowsHitTesting(false) }
  }
}

struct ShellTheme: Codable {
  struct Option: Codable, Identifiable {
    let key: String
    let name: String
    var id: String { key }
  }

  struct Colors: Codable {
    let canvas: String
    let surface: String
    let raised: String
    let text: String
    let secondary: String
    let border: String
    let accent: String
    let information: String
    let positive: String
    let negative: String
    let warning: String
    let onAccent: String

    subscript(_ role: KeyPath<Self, String>) -> Color {
      let rgb = UInt32(self[keyPath: role].dropFirst(), radix: 16) ?? 0
      return Color(
        red: Double((rgb >> 16) & 255) / 255,
        green: Double((rgb >> 8) & 255) / 255,
        blue: Double(rgb & 255) / 255
      )
    }
  }

  let mode: String
  let darkVariant: String
  let lightVariant: String
  let hasSenzu: Bool
  let darkOptions: [Option]
  let lightOptions: [Option]
  let dark: Colors
  let light: Colors

  var scheme: ColorScheme? {
    switch mode {
    case "light": .light
    case "dark": .dark
    default: nil
    }
  }

  static let bundled: Self? = {
    guard let url = Bundle.main.url(forResource: "theme", withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else { return nil }
    return try? JSONDecoder().decode(Self.self, from: data)
  }()

  static func saved(for origin: String) -> Self? {
    guard let data = UserDefaults.standard.data(forKey: "theme.\(origin)") else { return bundled }
    return (try? JSONDecoder().decode(Self.self, from: data)) ?? bundled
  }

  func save(for origin: String) {
    guard let data = try? JSONEncoder().encode(self) else { return }
    UserDefaults.standard.set(data, forKey: "theme.\(origin)")
  }
}
