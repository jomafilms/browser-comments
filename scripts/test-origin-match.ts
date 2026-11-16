// Unit checks for lib/origin-match.ts — run: npx tsx scripts/test-origin-match.ts
import assert from 'node:assert/strict';
import { originMatchesEntry as m, originMatchesList, bestOriginMatch, normalizeUrlList, firstLoadableUrl } from '../lib/origin-match';

const cases: [entry: string, origin: string, expected: boolean][] = [
  // Existing behaviour (must not regress)
  ['example.com', 'https://example.com', true],
  ['https://example.com/', 'https://example.com', true],
  ['localhost:3000', 'http://localhost:3000', true],
  ['https://example.com', 'https://example.com/page', true],
  ['https://example.com/app', 'https://example.com', true],
  ['example.com', 'https://example.com.evil.io', false],
  ['example.com', 'https://sub.example.com', false],
  // Wildcards
  ['*.jomapreview.com', 'https://foo.jomapreview.com', true],
  ['*.jomapreview.com', 'https://a.b.jomapreview.com', true],
  ['*.jomapreview.com', 'http://foo.jomapreview.com', true],
  ['*.JomaPreview.com/', 'https://FOO.jomapreview.com', true],
  ['*.jomapreview.com', 'https://foo.jomapreview.com:8080', true],
  ['*.jomapreview.com', 'https://foo.jomapreview.com/some/page', true],
  ['*.jomapreview.com', 'https://jomapreview.com', false], // apex not included
  ['*.jomapreview.com', 'https://evil-jomapreview.com', false],
  ['*.jomapreview.com', 'https://jomapreview.com.evil.io', false],
  ['*.jomapreview.com', 'https://foo.jomapreview.com.evil.io', false],
  ['*.jomapreview.com', 'not a url', false],
  ['https://*.jomapreview.com', 'https://foo.jomapreview.com', true],
  ['https://*.jomapreview.com', 'http://foo.jomapreview.com', true], // save path adds https:// — scheme ignored
  ['https://*.jomapreview.com/app', 'https://foo.jomapreview.com/other', true], // path ignored
  ['*.jomapreview.com', 'https://foo.jomapreview.com@evil.io', false],
  ['*.jomapreview.com', 'evil.io\\.jomapreview.com', false],
  ['*.localhost:3000', 'http://app.localhost:3000', true],
  ['*.localhost:3000', 'http://app.localhost:4000', false],
  ['*.', 'https://foo.com', false],
  ['*.*.com', 'https://foo.bar.com', false],
  ['', 'https://foo.com', false],
];

for (const [entry, origin, expected] of cases) {
  assert.equal(m(entry, origin), expected, `${JSON.stringify(entry)} vs ${origin} → expected ${expected}`);
}
let extra = 0;
const check = (actual: unknown, expected: unknown, msg: string) => {
  assert.deepEqual(actual, expected, msg);
  extra++;
};

check(originMatchesList('staging.joma.film, *.jomapreview.com', 'https://pr-12.jomapreview.com'), true, 'list');
check(originMatchesList(null, 'https://foo.com'), false, 'null list');

// Ports: default ports count as explicit
check(m('*.example.com:443', 'https://foo.example.com'), true, ':443 default');
check(m('*.example.com:80', 'http://foo.example.com'), true, ':80 default');
check(m('*.example.com:443', 'http://foo.example.com'), false, ':443 vs http');
// Internationalized domains compare in punycode
check(m('*.bücher.de', 'https://shop.xn--bcher-kva.de'), true, 'IDN suffix');
// Too broad / malformed wildcards never match
check(m('*.com', 'https://foo.com'), false, '*.com too broad');

// Specificity: exact beats wildcard, longer wildcard beats shorter, regardless of order
const projects = [
  { id: 1, url: 'https://*.example.com' },
  { id: 2, url: 'https://staging.example.com' },
  { id: 3, url: 'https://*.preview.example.com' },
];
check(bestOriginMatch(projects, 'https://staging.example.com')?.id, 2, 'exact wins');
check(bestOriginMatch(projects, 'https://pr-1.preview.example.com')?.id, 3, 'longer wildcard wins');
check(bestOriginMatch(projects, 'https://other.example.com')?.id, 1, 'wildcard fallback');
check(bestOriginMatch(projects, 'https://nope.io'), null, 'no match');

// Save-time normalization + validation
check(normalizeUrlList(' *.jomapreview.com/ , joma.film '), { url: 'https://*.jomapreview.com, https://joma.film' }, 'normalize');
check(normalizeUrlList('http://localhost:3000'), { url: 'http://localhost:3000' }, 'keeps http');
for (const bad of ['*example.com', 'example.*', '*.*.example.com', '*.com', '*.', 'a.*.example.com']) {
  check('error' in normalizeUrlList(bad), true, `rejects ${bad}`);
}

// Capture page iframe source skips wildcards
check(firstLoadableUrl('https://*.jomapreview.com, https://joma.film'), 'https://joma.film', 'loadable');
check(firstLoadableUrl('https://*.jomapreview.com'), '', 'none loadable');

console.log(`origin-match: ${cases.length + extra} assertions passed`);
