/** React Native WebView bridge; browser listeners can observe kikoo:event. */
export function sendToKikoo(event, data = {}) {
  const message = { event, gameId: 'sled-surfers', timestamp: Date.now(), data };
  if (typeof window === 'undefined') return message;
  console.log('[KIKOO EVENT]', event, message);
  // A broken native bridge must never stop the game loop.
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(message));
  } catch (error) {
    console.warn('[KIKOO] Native callback failed', error);
  }
  try {
    window.dispatchEvent(new CustomEvent('kikoo:event', { detail: message }));
  } catch (error) {
    console.warn('[KIKOO] Browser callback failed', error);
  }
  return message;
}

