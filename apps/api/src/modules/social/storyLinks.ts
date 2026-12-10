/**
 * S22b: link stickers. Only plain https links to public hosts are stored; everything that hides
 * where a link really goes (short links, IP addresses, logins in the URL, odd ports) is refused.
 * The app also shows the domain and asks before it opens a link.
 */

export const MAX_LINK_URL = 500;

/** Short-link services hide the destination, so they are refused. */
const SHORTENERS = new Set([
  'bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rebrand.ly',
  'shorturl.at', 'rb.gy', 'tiny.cc', 'v.gd', 'lnkd.in', 'shorte.st', 'adf.ly', 'bl.ink', 's.id', 't.ly',
  'qrco.de', 'linktr.ee', 'tr.ee', 'grabify.link', 'iplogger.org', 'iplogger.com', '2no.co', 'yip.su',
]);

/** Hosts of sites the community rules do not allow (adult, gambling, IP loggers). Matched with subdomains. */
const BLOCKED_HOSTS = [
  'pornhub.com', 'xvideos.com', 'xnxx.com', 'xhamster.com', 'onlyfans.com', 'fansly.com', 'chaturbate.com',
  'stake.com', 'bet365.com', 'tipico.de', 'bwin.com', 'pokerstars.com', 'grabify.link', 'iplogger.org',
];

const LOCAL_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp', '.test', '.example', '.invalid', '.onion'];

function matchesHost(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

export type LinkCheck = { ok: true; url: string; host: string } | { ok: false; reason: string };

/** Normalises a link (https only, lower-case host, no fragment) or says why it is refused. */
export function checkStoryLink(raw: string): LinkCheck {
  const value = `${raw ?? ''}`.trim();
  if (!value || value.length > MAX_LINK_URL) return { ok: false, reason: 'The link is empty or too long.' };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return { ok: false, reason: 'This is not a valid link.' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'Only https links are allowed.' };
  if (url.username || url.password) return { ok: false, reason: 'Links with a login are not allowed.' };
  if (url.port && url.port !== '443') return { ok: false, reason: 'Links with a port are not allowed.' };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host === 'localhost' || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, reason: 'Only links to public websites are allowed.' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return { ok: false, reason: 'Links to IP addresses are not allowed.' };
  if (SHORTENERS.has(host) || [...SHORTENERS].some((domain) => matchesHost(host, domain))) {
    return { ok: false, reason: 'Short links are not allowed. Please use the full link.' };
  }
  if (BLOCKED_HOSTS.some((domain) => matchesHost(host, domain))) return { ok: false, reason: 'Links to this website are not allowed.' };
  url.hash = '';
  const normalised = url.toString();
  if (normalised.length > MAX_LINK_URL) return { ok: false, reason: 'The link is empty or too long.' };
  return { ok: true, url: normalised, host };
}

/** The domain shown on the sticker and in the "leave Grow" question, without "www.". */
export function linkDisplayHost(host: string) {
  return host.replace(/^www\./, '');
}
