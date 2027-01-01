import SwiftUI

@main
struct RoamNativeApp: App {
  @State private var model = AppModel()

  var body: some Scene {
    WindowGroup {
      AppView(model: model)
    }
  }
}
