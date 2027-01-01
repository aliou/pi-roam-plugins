import SwiftUI

@main
struct RoamNativeApp: App {
  @UIApplicationDelegateAdaptor(NotificationsDelegate.self) private var notificationsDelegate
  @State private var model = AppModel()

  var body: some Scene {
    WindowGroup {
      #if DEBUG
        if FilesPreview.requested {
          FilesPreview()
        } else if ModelPickerPreview.requested {
          ModelPickerPreview()
        } else if SessionPlacePreview.first {
          WherePreview()
            .preferredColorScheme(.dark)
        } else {
          AppView(model: model)
        }
      #else
        AppView(model: model)
      #endif
    }
  }
}
