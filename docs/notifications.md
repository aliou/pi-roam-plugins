# Push notifications

`ad.push` sends alerts from a Pi to registered iPhone installations through Apple Push Notification service (APNs). It does nothing until the Pi owner configures an APNs key and a person registers a device. Device registration and notification taps require a client that implements the contract below.

## Set up the Pi

1. Enable Push Notifications for the app identifier in Apple Developer. The build's signing entitlements determine whether it uses sandbox or production APNs.
2. Obtain a push key that can send to the build's environment and topic. Keep the `.p8` file private. An App Store Connect key is not a push key.
3. Add **Push Notifications** to Global settings in Roam. Enter the Team ID, Key ID and `.p8` key. Register the phone in the app, then send a test from the plugin's settings or the app.

Roam stores the private key in its Secrets vault. A restored Pi needs the matching vault key to open it; otherwise it reports push as unconfigured until the owner enters a usable key. The key is never sent to the app. Device tokens are stored in the Pi's database and never returned to the app. Remove the settings thing to turn delivery off, or unregister a device to stop delivery to that installation.

## What sends an alert

| Event | When it sends |
| --- | --- |
| `done` | A final answer is still current and unread after five seconds, and the main run is idle. If that run is still busy, the alert waits for it to go idle. Work in other conversations does not delay it. |
| `needs-you` | A request is still actionable for that person three seconds after it appears in their Inbox. Requests without a conversation use the workspace path as the title and have no session to open. |
| `blocked` | The session's main run fails. |
| `stopped` | The session's main run stops. |

Levels are per device. `all` sends all four events; `most` (the default) omits `stopped`; `needs-you` sends only requests; `off` sends none; `custom` uses the four event switches. A test notification ignores the level.

On the first watch for a person, the plugin records existing activity without sending. On restart it ignores activity older than 15 minutes. It records observations before scheduling sends so a server restart does not resend them. An alert that was waiting or retrying when the server stopped can be lost. APNs may accept a request without the Pi receiving the response. Retries reuse the same collapse ID and expiry, but this does not guarantee exactly-once presentation on the phone.

The Pi sends the session name or workspace path, applicable session and request IDs, the event, and the failure kind or question preview to Apple. It never sends answer text or failure details. Turn off previews for a device to replace question text with “Asked you a question.” Other request types say “Needs your answer.” Neither setting hides the title. A sleeping Pi cannot deliver alerts.

## Client contract

Import `MyDevices` from `@aliou/pi-roam-push/contract`. Hold it as the signed-in person with `{}`. Hide the notifications settings if the remote is unavailable or `configured` is false. `devices` is a Roam list; its rows contain `device`, `name`, `topic`, `environment`, `level`, `events`, and `previews`.

| Method | Arguments |
| --- | --- |
| `register` | `{ device, name, topic, environment, token, source }`. Use a stable installation ID from Keychain, the build's bundle ID for `topic`, `sandbox` or `production` for `environment`, and the APNs token encoded as hex. Choose a stable random `source` per server address: 1–64 ASCII letters, digits or dashes. Re-registering updates the token and source and keeps preferences. |
| `setPreferences` | `{ device, level, events, previews }`. `events` contains a boolean for each of `done`, `needs-you`, `blocked`, and `stopped`. |
| `unregister` | `{ device }`. Call before signing out or switching servers. |
| `test` | `{ device }`. Returns `sent`, `not-configured`, `no-device`, `rejected`, or `failed`. `sent` means APNs accepted the request, not that the phone displayed it. |

An invalidated token is removed only if it still belongs to the registration that APNs rejected. Every payload includes the device registration's `roam.source`, including tests. Match it against the current signed-in server's stored source before routing, suppressing, or clearing an alert. The source is not returned in device rows. A request alert also has `roam.request`. Test alerts and requests without a conversation have an empty `roam.session` and route to Inbox.
