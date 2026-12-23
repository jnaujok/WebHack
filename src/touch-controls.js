// On-screen controls for phones and tablets: a movement pad on the left and action buttons on the
// right. They only appear on touch screens (or with ?touch=1 in the address; ?touch=0 hides them).
// Every button works by sending the game the same key the keyboard would, so the touch controls
// follow the keyboard rules exactly (menus, the shop, stuns and so on).

/** The arrow key for a touch at (dx, dy) from the pad's centre, or null inside the dead zone. */
export function padDirection(dx, dy, deadZone = 12) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < deadZone) return null;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'ArrowRight' : 'ArrowLeft';
    return dy > 0 ? 'ArrowDown' : 'ArrowUp';
}

/** Whether to show the touch controls: a touch screen, unless the address says otherwise. */
export function wantsTouchControls(search = '', coarsePointer = false) {
    const choice = new URLSearchParams(search).get('touch');
    if (choice === '1') return true;
    if (choice === '0') return false;
    return coarsePointer;
}

// The action buttons: [key code, key, label, title]. The first row is always shown; "More" shows
// the rest.
const MAIN_ACTIONS = [
    ['Space', ' ', 'Attack', 'Attack the square you are facing (Space)'],
    ['KeyE', 'e', 'Use', 'Search, trade, take the stairs (E)'],
    ['KeyQ', 'q', 'Drink', 'Drink a healing draught (Q)'],
];
const MENU_ACTIONS = [
    ['KeyI', 'i', 'Bag', 'Inventory (I)'],
    ['KeyC', 'c', 'Hero', 'Character sheet (C)'],
    ['Escape', 'Escape', 'Menu', 'Menu, save and load (Esc)'],
];
const MORE_ACTIONS = [
    ['KeyB', 'b', 'Parry', 'Parry a blow as it lands (B)'],
    ['KeyZ', 'z', 'Bolt', 'Mystic Bolt (Z)'],
    ['KeyX', 'x', 'Flame', 'Flame Spurt (X)'],
    ['KeyV', 'v', 'Shock', 'Shock (V)'],
    ['KeyH', 'h', 'Heal', 'Healing prayer (H)'],
    ['KeyP', 'p', 'Pray', 'Pray (P)'],
    ['KeyF', 'f', 'Caltrops', 'Throw caltrops (F)'],
    ['KeyT', 't', 'Trap', 'Set a trap (T)'],
    ['KeyO', 'o', 'Boxes', 'Open loot boxes (O)'],
    ['KeyM', 'm', 'Sound', 'Mute or unmute (M)'],
];

function button([code, key, label, title], className = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `touch-btn ${className}`.trim();
    b.dataset.code = code;
    b.dataset.key = key;
    b.textContent = label;
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
}

/** Whether a press on this element may select text (only typing fields). */
export function allowsSelection(target) {
    return !!target?.closest?.('input, textarea, [contenteditable="true"]');
}

// A game, not a page: stop the phone browser zooming, popping up long-press menus and selecting
// text. The CSS (touch-action, user-select) does most of it; this covers Safari, which ignores
// user-scalable=no and touch-action for pinches.
function blockBrowserGestures() {
    const stop = (e) => e.preventDefault();
    document.addEventListener('contextmenu', (e) => {
        if (!allowsSelection(e.target)) e.preventDefault();
    });
    document.addEventListener('selectstart', (e) => {
        if (!allowsSelection(e.target)) e.preventDefault();
    });
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
    document.addEventListener('dblclick', stop, { passive: false });
    document.addEventListener('touchmove', (e) => {
        if (e.touches.length > 1) e.preventDefault(); // pinch
    }, { passive: false });
}

/** Adds the touch controls for a FloorMap game, if this is a touch screen. Returns whether it did. */
export function setupTouchControls(game) {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (!wantsTouchControls(location.search, coarse)) return false;
    document.body.classList.add('touch');
    game.touchUi = true; // achievements wait in the folder (rewards.js)
    document.documentElement.classList.add('touch');
    blockBrowserGestures();

    const press = (code, key) => game.onKeyDown({ code, key, preventDefault() {}, synthetic: true });
    const release = (code) => (game.heldKeys = game.heldKeys.filter((c) => c !== code));

    const root = document.createElement('div');
    root.id = 'touch-controls';

    // The movement pad: hold to keep walking, slide the thumb to change direction.
    const pad = document.createElement('div');
    pad.id = 'touch-pad';
    pad.setAttribute('aria-hidden', 'true');
    for (const dir of ['up', 'down', 'left', 'right']) {
        const arrow = document.createElement('span');
        arrow.className = `pad-arrow pad-${dir}`;
        pad.append(arrow);
    }
    const knob = document.createElement('span');
    knob.className = 'pad-knob';
    pad.append(knob);
    let padPointer = null;
    let padCode = null;
    const setPad = (code) => {
        if (code === padCode) return;
        if (padCode) release(padCode);
        padCode = code;
        pad.dataset.dir = code ?? '';
        if (code) press(code, code);
    };
    const followPad = (e) => {
        const box = pad.getBoundingClientRect();
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const reach = box.width / 2 - 18;
        const scale = Math.min(1, reach / Math.max(1, Math.hypot(dx, dy)));
        knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
        setPad(padDirection(dx, dy, box.width * 0.12));
    };
    const endPad = (e) => {
        if (e.pointerId !== padPointer) return;
        padPointer = null;
        knob.style.transform = '';
        setPad(null);
    };
    pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        game.audio?.unlock();
        padPointer = e.pointerId;
        pad.setPointerCapture?.(e.pointerId);
        followPad(e);
    });
    pad.addEventListener('pointermove', (e) => {
        if (e.pointerId === padPointer) followPad(e);
    });
    pad.addEventListener('pointerup', endPad);
    pad.addEventListener('pointercancel', endPad);
    pad.addEventListener('lostpointercapture', endPad);

    // The action buttons.
    const actions = document.createElement('div');
    actions.id = 'touch-actions';
    const main = document.createElement('div');
    main.className = 'touch-main';
    MAIN_ACTIONS.forEach((a, i) => main.append(button(a, i === 0 ? 'big' : '')));
    const menus = document.createElement('div');
    menus.className = 'touch-row';
    MENU_ACTIONS.forEach((a) => menus.append(button(a, 'small')));
    const moreToggle = document.createElement('button');
    moreToggle.type = 'button';
    moreToggle.className = 'touch-btn small';
    moreToggle.textContent = 'More';
    moreToggle.setAttribute('aria-expanded', 'false');
    menus.append(moreToggle);
    const more = document.createElement('div');
    more.className = 'touch-more';
    more.hidden = true;
    MORE_ACTIONS.forEach((a) => more.append(button(a, 'small')));
    const showMore = (show) => {
        more.hidden = !show;
        moreToggle.setAttribute('aria-expanded', String(show));
        document.body.classList.toggle('touch-more-open', show);
    };
    moreToggle.addEventListener('click', () => showMore(more.hidden));
    actions.append(more, menus, main);

    // Taps act on pointerdown, for speed. Screen readers (and anything else that clicks without a
    // pointer) act on click instead; a click just after a tap is the tap's own and is skipped.
    let lastTap = -Infinity;
    const activate = (b) => {
        // After dying, Attack starts a new character, as R does on a keyboard.
        if ((game.dead || game.won) && b.dataset.code === 'Space') return press('KeyR', 'r');
        press(b.dataset.code, b.dataset.key);
        if (b.dataset.code === 'KeyO' || b.dataset.code === 'KeyM') showMore(false);
    };
    actions.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('button[data-code]');
        if (!b) return;
        e.preventDefault(); // no focus, no double-tap zoom, no click delay
        b.classList.add('pressed');
        lastTap = performance.now();
        activate(b);
    });
    actions.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-code]');
        if (!b || performance.now() - lastTap < 1000) return;
        activate(b);
    });
    // Enter or Space on a focused button clicks it; don't let the game also read the key.
    root.addEventListener('keydown', (e) => {
        if (e.target.closest('button') && (e.code === 'Enter' || e.code === 'Space')) e.stopPropagation();
    });
    const unpress = (e) => e.target.closest?.('button')?.classList.remove('pressed');
    actions.addEventListener('pointerup', unpress);
    actions.addEventListener('pointercancel', unpress);
    actions.addEventListener('pointerout', unpress);
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    // The achievements folder plays back what's new; tapping an announcement skips to the next.
    game.dom.achFolder?.addEventListener('click', () => {
        game.audio?.unlock();
        game.playAchievements();
    });
    game.dom.achievement?.addEventListener('click', () => game.skipAnnouncement());

    // The banner after dying can be tapped too.
    game.dom.banner.addEventListener('click', () => {
        if (game.dead || game.won) press('KeyR', 'r');
    });

    root.append(pad, actions);
    document.body.append(root);

    // The log and hot list sit just above the controls, however tall they are ("More" grows them).
    const syncHeight = () => document.body.style.setProperty('--touch-controls-h', `${root.offsetHeight}px`);
    if (typeof ResizeObserver === 'function') new ResizeObserver(syncHeight).observe(root);
    syncHeight();

    // Hide the controls while a panel (creation, menu, shop, sheet, inventory, loot boxes) is open:
    // those have buttons of their own. Let go of the pad if one opens mid-step.
    const watch = () => {
        const busy = !!(game.creating || game.menuOpen || game.shopOpen || game.sheetOpen || game.inventoryOpen || game.boxesOpen);
        if (busy !== root.classList.contains('hidden')) {
            root.classList.toggle('hidden', busy);
            document.body.classList.toggle('touch-paused', busy);
            if (busy) {
                showMore(false);
                if (padPointer !== null) endPad({ pointerId: padPointer });
            }
        }
        // A stun or paralysis lets go of every held key; keep walking once it wears off if the thumb
        // is still on the pad (onKeyDown ignores the press until then).
        if (!busy && padCode && !game.heldKeys.includes(padCode)) press(padCode, padCode);
        game.dom.banner.classList.toggle('tappable', !!(game.dead || game.won));
        requestAnimationFrame(watch);
    };
    watch();
    return true;
}
