const BASE_RECONNECT_DELAY_MS = 3_000;
const MAX_RECONNECT_DELAY_MS = 60_000;

export function getReconnectDelay(attempt) {
  const normalizedAttempt = Number.isFinite(Number(attempt))
    ? Math.max(0, Math.floor(Number(attempt)))
    : 0;
  const exponent = Math.min(normalizedAttempt, 10);
  return Math.min(BASE_RECONNECT_DELAY_MS * (2 ** exponent), MAX_RECONNECT_DELAY_MS);
}
