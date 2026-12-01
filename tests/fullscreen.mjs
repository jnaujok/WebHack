// Full screen on phones, and spotting the home-screen app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canGoFullscreen, enterFullscreen, isFullscreen, isInstalledApp, wantsFullscreenOnEnter } from '../src/fullscreen.js';

assert.equal(wantsFullscreenOnEnter({ touch: true, installed: false, supported: true }), true, 'phones in a browser go full screen');
assert.equal(wantsFullscreenOnEnter({ touch: false, installed: false, supported: true }), false, 'desktops keep their window');
assert.equal(wantsFullscreenOnEnter({ touch: true, installed: true, supported: true }), false, 'the home-screen app already has no bars');
assert.equal(wantsFullscreenOnEnter({ touch: true, installed: false, supported: false }), false, 'iPhone Safari cannot');

const media = (modes) => (q) => ({ matches: modes.some((m) => q.includes(m)) });
assert.equal(isInstalledApp({ navigator: { standalone: true }, matchMedia: media([]) }), true, 'iOS home-screen app');
assert.equal(isInstalledApp({ navigator: {}, matchMedia: media(['standalone']) }), true, 'installed app');
assert.equal(isInstalledApp({ navigator: {}, matchMedia: media(['fullscreen']) }), true);
assert.equal(isInstalledApp({ navigator: {}, matchMedia: media(['fullscreen']), document: { fullscreenElement: {} } }), false, 'a tab the game put in full screen');
assert.equal(isInstalledApp({ navigator: {}, matchMedia: media([]) }), false, 'a browser tab');
assert.equal(isInstalledApp(undefined), false);

let asked = 0;
const doc = (el, extra = {}) => ({ documentElement: el, ...extra });
const android = doc({ requestFullscreen: (opts) => (asked++, assert.equal(opts.navigationUI, 'hide'), Promise.resolve()) });
assert.equal(canGoFullscreen(android), true);
assert.equal(canGoFullscreen(doc({})), false, 'no Fullscreen API (iPhone Safari)');
assert.equal(canGoFullscreen(doc({ requestFullscreen() {} }, { fullscreenEnabled: false })), false, 'blocked by the page');
assert.equal(await enterFullscreen(android), true);
assert.equal(asked, 1);
assert.equal(await enterFullscreen(doc({ requestFullscreen: () => Promise.reject(new Error('no')) })), false, 'a refusal is not an error');
assert.equal(await enterFullscreen(doc({ requestFullscreen() { throw new Error('no'); } })), false);
assert.equal(await enterFullscreen(doc({})), false);
assert.equal(isFullscreen(doc({}, { fullscreenElement: {} })), true);
assert.equal(await enterFullscreen(doc({ requestFullscreen: () => (asked++, Promise.resolve()) }, { fullscreenElement: {} })), false, 'already full screen');
assert.equal(asked, 1);

// The home-screen app: a manifest that opens without bars, and the iOS tags.
const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
assert.ok(['fullscreen', 'standalone'].includes(manifest.display));
assert.ok(manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
for (const tag of ['rel="manifest"', 'apple-mobile-web-app-capable', 'rel="apple-touch-icon"', 'viewport-fit=cover']) assert.ok(html.includes(tag), tag);

// Load game on the creation screen opens the menu on top of the creation panel.
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
assert.match(css, /#menu\s*\{\s*z-index:\s*30;/, 'the menu sits above the other panels');

console.log('fullscreen ok');
