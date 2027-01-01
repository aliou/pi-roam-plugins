import Foundation
import Security

struct TokenStore {
  private let service = Bundle.main.bundleIdentifier ?? "Roam"

  func read(origin: String) -> String? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account(origin),
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    #if DEBUG
      print("Roam Keychain read: \(status)")
    #endif
    guard status == errSecSuccess, let data = item as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }

  func save(origin: String, token: String) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account(origin),
    ]
    let attributes = [kSecValueData as String: Data(token.utf8)]
    let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
    #if DEBUG
      print("Roam Keychain update: \(status)")
    #endif
    if status == errSecItemNotFound {
      var item = query
      item[kSecValueData as String] = Data(token.utf8)
      item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
      let added = SecItemAdd(item as CFDictionary, nil)
      #if DEBUG
        print("Roam Keychain add: \(added)")
      #endif
    }
  }

  func remove(origin: String) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account(origin),
    ]
    SecItemDelete(query as CFDictionary)
  }

  private func account(_ origin: String) -> String {
    Data(origin.utf8).base64EncodedString()
  }
}
