import AuthenticationServices
import SwiftUI

struct ProviderBrowserStep: Decodable {
  let kind: String
  let attempt: String?
  let url: URL?
  let host: String?
  let path: String?
}

@MainActor
final class ProviderBrowser: NSObject, ASWebAuthenticationPresentationContextProviding {
  enum Result { case callback(URL), cancelled, unavailable }

  private var session: ASWebAuthenticationSession?

  func open(_ url: URL, host: String, path: String) async -> Result {
    await withCheckedContinuation { continuation in
      let session = ASWebAuthenticationSession(url: url, callback: .https(host: host, path: path)) { url, error in
        if let url { continuation.resume(returning: .callback(url)) }
        else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { continuation.resume(returning: .cancelled) }
        else { continuation.resume(returning: .unavailable) }
      }
      session.presentationContextProvider = self
      self.session = session
      if !session.start() { continuation.resume(returning: .unavailable) }
    }
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
  }
}
