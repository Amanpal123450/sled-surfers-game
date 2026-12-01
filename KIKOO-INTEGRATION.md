# Kikoo callbacks

The game sends JSON strings to `window.ReactNativeWebView.postMessage` when the
React Native WebView bridge is available. Kikoo must parse `onMessage`'s
`event.nativeEvent.data` as JSON. Other app frameworks need their own adapter;
no native Kikoo app changes or hosting deployment are included here.

Envelope: `{ event, gameId: "sled-surfers", timestamp, data }`.
Data: `sessionId`, `mode`, `seed`, `score`, `distance`, `distanceUnit: "m"`,
`bonusScore`, and `coins`. Score matches the existing distance-based HUD;
bonusScore is the game's separate internal coin/air-time bonus counter.

- `game_start`: once when play actually begins (after GO in race mode).
- `milestone_reached`: once per 100m per session, including skipped thresholds.
  Extra fields: `milestone` (100, 200, ...), `milestoneType: "distance"`.
- `game_over`: once when a run is final. Extra `outcome` is `won`, `lost`,
  `restarted`, or `abandoned`. A crash with an available continue is not final
  until the continue expires, the player chooses replay/menu, or the continued
  run ends. Continuing preserves the session ID and milestone history.

Browser testing (DevTools console, before pressing Play):

```js
window.addEventListener('kikoo:event', ({detail}) => console.log(detail));
```

Run automated checks with `node --test tests/kikoo.test.js` and build with
`npm run build`. Tests exercise actual Game lifecycle methods with stubbed
render/audio/DOM and simulate the React Native bridge; they do not prove
delivery inside the real Kikoo app. There is no persistence/acknowledgement
queue: a WebView process exit or page close may prevent final event delivery.
Register the native bridge before starting play. Treat scores as client data,
not server-verified rewards.
