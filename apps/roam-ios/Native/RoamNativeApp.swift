import SwiftUI

@main
struct RoamNativeApp: App {
  @UIApplicationDelegateAdaptor(NotificationsDelegate.self) private var notificationsDelegate
  @State private var model = AppModel()

  var body: some Scene {
    WindowGroup {
      AppView(model: model)
    }
  }
}
