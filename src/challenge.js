// "Beat my time" links: the time travels in the address, so there's no server and no account.
// Anyone can type any number there, so treat it as a dare between friends, not proof.
const HOME = 'https://sanford.github.io/legendary-movement/';

/** The link for a time. Played from your own computer, it points to the public site, since a friend can't open yours. */
export function challengeLink(time, version, here) {
  const url = new URL(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(here.hostname) ? HOME : here.origin + here.pathname);
  url.searchParams.set('beat', time.toFixed(3));
  url.searchParams.set('course', version);
  return url.href;
}

export const challengeText = (time, link) => `I ran the Legendary Movement speed course in ${time.toFixed(3)} seconds. Beat my time: ${link}`;

/** The dare in an address: { time, current }, or null. current: false if it was set on another layout of the course. */
export function readChallenge(search, version) {
  const query = new URLSearchParams(search), beat = query.get('beat') ?? '';
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(beat) || +beat < 10 || +beat > 3600) return null;
  return { time: +beat, current: query.get('course') === String(version) };
}

/** Times are shown to the thousandth, so they're compared that way too. A tie doesn't beat it. */
export const beats = (time, dare) => Math.round(time * 1000) < Math.round(dare * 1000);
