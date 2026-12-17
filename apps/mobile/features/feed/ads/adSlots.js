// Werbe-Seeds im Feed (Monetarisierung M6/M7). Reine Funktionen, damit sie ohne Gerät testbar sind.
//
// Ablauf beim Laden des Feeds:
// 1. countAdSlots: wie viele Werbeplätze der Feed bekommt (nach `firstAfter` Videos, danach alle
//    `interval` Videos; nie als letztes Element).
// 2. planFeedAds: Plätze einfügen und belegen. Eigene Sponsor-Seeds haben Vorrang, AdMob füllt
//    den Rest. Bleibt ein Platz leer, fällt er weg (es gibt nie einen leeren Werbe-Seed).

export const AD_ITEM_TYPE = 'ad';

export function isAdItem(item) {
  return item?.type === AD_ITEM_TYPE;
}

function safeSettings({ interval, firstAfter } = {}) {
  const safeInterval = Number.isInteger(interval) && interval >= 3 ? interval : 7;
  const safeFirst = Number.isInteger(firstAfter) && firstAfter >= 1 ? firstAfter : 5;
  return { interval: safeInterval, firstAfter: safeFirst };
}

/** Video positions (count of videos before the slot) where a slot goes. */
function slotPositions(videoCount, settings) {
  const { interval, firstAfter } = safeSettings(settings);
  const positions = [];
  for (let afterVideos = firstAfter; afterVideos < videoCount; afterVideos += interval) {
    positions.push(afterVideos);
  }
  return positions;
}

export function countAdSlots(videoCount, settings) {
  return slotPositions(Math.max(0, Math.trunc(videoCount) || 0), settings).length;
}

/**
 * Inserts ad placeholders between the videos. Videos stay untouched (same object, same order).
 * `assign(slotNumber)` returns the ad payload for a slot or null to leave the slot out.
 */
export function insertAdSlots(videos, settings, assign = () => ({ kind: 'admob' })) {
  const list = Array.isArray(videos) ? videos : [];
  const positions = new Set(slotPositions(list.length, settings));
  const items = [];
  let slotNumber = 0;
  list.forEach((video, index) => {
    if (positions.has(index)) {
      slotNumber += 1;
      const ad = assign(slotNumber);
      if (ad) items.push({ id: `ad-${slotNumber}`, type: AD_ITEM_TYPE, slot: slotNumber, ad });
    }
    items.push(video);
  });
  return items;
}

/**
 * Plans the ads for one feed load.
 * config: the `ads` part of the monetization config. sponsored: campaigns from /v1/ads/sponsored.
 * Each campaign is used once per feed load, in the order the server returned them.
 */
export function planFeedAds(videos, config, sponsored = []) {
  if (!config?.enabled) return Array.isArray(videos) ? videos : [];
  const campaigns = config.sponsored && Array.isArray(sponsored) ? [...sponsored] : [];
  return insertAdSlots(videos, config, () => {
    const campaign = campaigns.shift();
    if (campaign) return { kind: 'sponsored', campaign };
    return config.admob ? { kind: 'admob' } : null;
  });
}

/**
 * Removes every ad (e.g. right after a Premium purchase) and tells where the user is now:
 * on the same video, or on the next video when an ad was on screen.
 */
export function removeAdItems(items, activeId) {
  const list = Array.isArray(items) ? items : [];
  const activePosition = list.findIndex((item) => item?.id === activeId);
  const videos = list.filter((item) => !isAdItem(item));
  if (activePosition < 0) return { items: videos, activeIndex: 0 };
  const nextVideo = list.slice(activePosition).find((item) => !isAdItem(item))
    ?? [...list.slice(0, activePosition)].reverse().find((item) => !isAdItem(item));
  const activeIndex = nextVideo ? videos.indexOf(nextVideo) : 0;
  return { items: videos, activeIndex: Math.max(0, activeIndex) };
}
