// Saved games, kept in the browser's localStorage (per browser and device).
// The game builds the snapshot (app.js: snapshot / restore); this module only stores it.

const PREFIX = 'dungeon-save-';
export const SAVE_VERSION = 1;
export const SLOTS = [
    { id: 'auto', name: 'Autosave', manual: false },
    { id: '1', name: 'Slot 1', manual: true },
    { id: '2', name: 'Slot 2', manual: true },
    { id: '3', name: 'Slot 3', manual: true },
];

/** Returns the saved snapshot in a slot, or null (empty, unreadable, or from another version). */
export function readSave(slotId) {
    try {
        const data = JSON.parse(localStorage.getItem(PREFIX + slotId));
        return data && data.version === SAVE_VERSION ? data : null;
    } catch {
        return null;
    }
}

/** Stores a snapshot; returns false if storage is unavailable or full. */
export function writeSave(slotId, snapshot) {
    try {
        localStorage.setItem(PREFIX + slotId, JSON.stringify({ ...snapshot, version: SAVE_VERSION, savedAt: Date.now() }));
        return true;
    } catch {
        return false;
    }
}

/** One line describing a save, for the menu. */
export function describeSave(data) {
    if (!data) return 'Empty';
    const when = new Date(data.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const { hero } = data;
    return `${hero.name} · depth ${data.depth} · health ${hero.health}/${hero.maxHealth} · ${when}`;
}
