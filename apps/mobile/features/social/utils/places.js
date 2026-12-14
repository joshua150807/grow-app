/**
 * S22e: a place (name + town, never coordinates) on stories and posts. Shared helpers so both
 * show and open it the same way.
 */
export const MAX_PLACE_LENGTH = 60;

export function placeLabel(place) {
  if (!place?.name) return '';
  return place.locality ? `${place.name}, ${place.locality}` : place.name;
}

/** Maps search for the place: Apple Maps on iOS, Google Maps elsewhere (both open in the browser if no app). */
export function mapsUrl(place, os) {
  const query = encodeURIComponent([place?.name, place?.locality].filter(Boolean).join(', '));
  return os === 'ios' ? `https://maps.apple.com/?q=${query}` : `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** Trims and caps a picked place; null when there is no name. */
export function cleanPlace(place) {
  const name = typeof place?.name === 'string' ? place.name.trim().slice(0, MAX_PLACE_LENGTH) : '';
  if (!name) return null;
  const locality = typeof place?.locality === 'string' ? place.locality.trim().slice(0, MAX_PLACE_LENGTH) : '';
  return { name, locality };
}

export function samePlace(a, b) {
  const left = cleanPlace(a);
  const right = cleanPlace(b);
  if (!left || !right) return left === right;
  return left.name === right.name && left.locality === right.locality;
}
