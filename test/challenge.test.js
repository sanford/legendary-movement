import test from 'node:test';
import assert from 'node:assert/strict';
import { beats, challengeLink, challengeText, readChallenge } from '../src/challenge.js';

const site = new URL('https://example.com/game/?beat=70.000&course=1#practice-3');

test('a copied link opens with the same time to beat', () => {
  const link = challengeLink(65.7614, 2, site);
  assert.equal(link, 'https://example.com/game/?beat=65.761&course=2');
  assert.deepEqual(readChallenge(new URL(link).search, 2), { time: 65.761, current: true });
  assert.equal(readChallenge(new URL(link).search, 3).current, false);
  assert.ok(challengeText(65.7614, link).includes('65.761 seconds') && challengeText(65.7614, link).endsWith(link));
});

test('from your own computer, the link goes to the public site', () => {
  for (const at of ['http://localhost:5173/', 'http://127.0.0.1:8080/'])
    assert.ok(challengeLink(60, 2, new URL(at)).startsWith('https://sanford.github.io/legendary-movement/?beat=60.000'));
});

test('anything that is not a sensible time is ignored', () => {
  for (const bad of ['', 'abc', '-5', '0', '9.9', '1e3', 'Infinity', 'NaN', '99999', '65.7614', '<b>60</b>', ' 60'])
    assert.equal(readChallenge(`?course=2&beat=${encodeURIComponent(bad)}`, 2), null, bad);
  assert.equal(readChallenge('', 2), null);
});

test('a tie does not beat the time, a thousandth does', () => {
  assert.equal(beats(65.7612, 65.761), false);
  assert.equal(beats(65.76, 65.761), true);
});
