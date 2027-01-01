import Foundation
import WebKit

@MainActor
enum AuthenticationStore {
  static func store(for origin: String) -> WKWebsiteDataStore {
    let preferenceKey = "PiAuthenticationStore.\(origin)"
    let identifier: UUID
    if let saved = UserDefaults.standard.string(forKey: preferenceKey), let uuid = UUID(uuidString: saved) {
      identifier = uuid
    } else {
      identifier = UUID()
      UserDefaults.standard.set(identifier.uuidString, forKey: preferenceKey)
    }
    return WKWebsiteDataStore(forIdentifier: identifier)
  }

  static func end(_ token: String, at origin: String) async -> Bool {
    guard let url = URL(string: origin + "/_pi-roam/sign-out") else { return false }
    var request = URLRequest(url: url, timeoutInterval: 5)
    request.httpMethod = "POST"
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    guard let (_, response) = try? await URLSession.shared.data(for: request),
      let status = (response as? HTTPURLResponse)?.statusCode
    else { return false }
    return (200..<300).contains(status) || status == 401
  }

  static func clear(origin: String) async {
    guard let host = URL(string: origin)?.host?.lowercased() else { return }
    let store = store(for: origin)
    let types = WKWebsiteDataStore.allWebsiteDataTypes()
    let records = await store.dataRecords(ofTypes: types)
    let matching = records.filter { record in
      let domain = record.displayName.lowercased()
      return host == domain || host.hasSuffix("." + domain)
    }
    await store.removeData(ofTypes: types, for: matching)
  }
}
