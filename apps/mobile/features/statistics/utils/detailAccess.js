// Defensive readers for the tool-specific `data` of the statistics detail API. A missing or unexpected field
// yields the given fallback instead of crashing, so older app builds keep working when the backend grows.

export function asNumber(value, fallback = null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function asCount(value, fallback = 0) {
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function asString(value, fallback = null) {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

export function asArray(value) {
  return Array.isArray(value) ? value.filter((entry) => entry !== null && typeof entry === 'object') : [];
}

export function asObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
