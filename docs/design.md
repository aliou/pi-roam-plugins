# iPhone client design

- Paper: [Roam iPhone](https://app.paper.design/file/01MB36J5E4HZ5H1AX4ZPAQE852). Read its Start here page first.
- Agreed designs: every flow page. Rejected options are in Archive.
- Surfaces: iPhone boards are 402 × 874, drawn dark. The Light page holds the main screens in light.
- Shared UI: build from the file's components. Colors come from the Senzu theme.
- Corners: 12 pt for buttons, fields and the selected tab; 16 pt for the tab bar container and adjacent search button; 14 pt for groups; 9 pt for Send and Stop; 20 pt for sheets. Controls keep at least 44 pt tap targets.
- Live Senzu colors take precedence over Paper swatches. Raised surfaces start with Senzu’s secondary hover fill in dark appearance and a halfway blend from canvas to white in light appearance. If that fill blends into the canvas, derive it from the canvas and foreground instead. Every bundled variant must meet 1.1:1 between the raised fill and canvas and 4.5:1 for text on the raised fill.
- Yellow is reserved for things waiting on a person. The Pi logo is not used in the app.

## Checking the app

Use the Debug preview for the relevant Paper screen, then use a connected Pi to check real data and permissions. Preview data is local and is not a fallback for unavailable live data. The [iPhone client guide](mobile-client.md) lists the preview arguments by screen.

Sessions and the conversation use system tabs, navigation bars, lists, menus and sheets, with Roam’s colors and content. The message box is glass with a 22 pt corner; Send and Stop are circles. The corner sizes above apply to screens that still use custom controls.
