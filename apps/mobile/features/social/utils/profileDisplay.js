/** Pure helpers of the profile redesign (testable without React Native). */

/** Which cards are shown, in order. Empty cards are left out. */
export function getShowcaseCards(showcase) {
  if (!showcase?.visible) return [];
  const cards = [];
  if (showcase.goal) {
    cards.push({ key: 'goal', icon: 'bullseye-arrow', title: 'Mein Ziel', subtitle: showcase.goal.title, extra: 0 });
  }
  if (showcase.achievements?.length) {
    cards.push({
      key: 'achievements',
      icon: 'trophy-outline',
      title: 'Meine Erfolge',
      subtitle: showcase.achievements[0].title,
      extra: showcase.achievements.length - 1,
    });
  }
  if (showcase.recommendations?.length) {
    cards.push({
      key: 'recommendations',
      icon: 'book-open-variant',
      title: `Meine Top ${showcase.recommendations.length}`,
      subtitle: 'Empfehlungen',
      extra: 0,
    });
  }
  return cards;
}

/** „…“ around the bio, unless the person already wrote quotes. */
export function formatQuote(bio) {
  const text = String(bio ?? '').trim();
  if (!text) return '';
  if (/^[„"“«»‚']/.test(text)) return text;
  return `„${text}“`;
}

/** Host name shown before an external link opens ("youtube.com"). */
export function linkHost(link) {
  const match = /^https:\/\/([^/?#:@]+)/i.exec(String(link ?? ''));
  return match ? match[1].toLowerCase().replace(/^www\./, '') : '';
}

/** The big hero name: the username without "@", first letter capitalised. */
export function formatHeroName(username) {
  const name = String(username || '').trim().replace(/^@+/, '');
  if (!name) return '';
  return name.charAt(0).toLocaleUpperCase('de-DE') + name.slice(1);
}
