// Full screen on phones and tablets.
//
// Android (and other browsers with the Fullscreen API) can hide the browser bars, but only in answer
// to a tap, so the game asks when "Enter the Dungeon" is tapped, and the menu has a Full screen
// button for getting back into it after the player leaves (a swipe, or the back button).
// iPhone Safari has no Fullscreen API for pages: there the game goes bar-free by being added to the
// home screen and opened from its icon (see the manifest and the apple-mobile-web-app tags).

/** Whether the page is running as an installed app (opened from the home screen). */
export function isInstalledApp(win = globalThis.window) {
    if (!win) return false;
    if (win.navigator?.standalone === true) return true; // iOS Safari
    const mode = (name) => !!win.matchMedia?.(`(display-mode: ${name})`).matches;
    // A browser tab that went full screen also matches display-mode: fullscreen, so that alone only
    // counts when the page didn't ask for it.
    return mode('standalone') || (mode('fullscreen') && !isFullscreen(win.document));
}

/** Whether this browser can put the page in full screen. */
export function canGoFullscreen(doc = globalThis.document) {
    const el = doc?.documentElement;
    return !!(el && (el.requestFullscreen || el.webkitRequestFullscreen) && doc.fullscreenEnabled !== false);
}

/** Whether the page is in full screen right now. */
export function isFullscreen(doc = globalThis.document) {
    return !!(doc?.fullscreenElement || doc?.webkitFullscreenElement);
}

/** Asks for full screen. Must be called from a tap or click. Never throws: a refusal just leaves the bars. */
export function enterFullscreen(doc = globalThis.document) {
    if (!canGoFullscreen(doc) || isFullscreen(doc)) return Promise.resolve(false);
    const el = doc.documentElement;
    try {
        const request = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen();
        return Promise.resolve(request).then(() => true, () => false);
    } catch {
        return Promise.resolve(false);
    }
}

/** Whether tapping Enter the Dungeon should ask for full screen: touch screens not already running as an app. */
export function wantsFullscreenOnEnter({ touch, installed, supported }) {
    return !!(touch && supported && !installed);
}
