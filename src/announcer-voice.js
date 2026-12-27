// The System AI reading an achievement aloud, when its card in the folder is clicked. The
// recordings are made ahead of time (tools/announcer) and each is fetched only when it is asked for.
import { SPOKEN } from './spoken-lines.js';

/** A short fingerprint of an achievement's wording, so a recording of older words is never played. */
export function wordingKey({ title, text }) {
    let hash = 0x811c9dc5; // FNV-1a
    for (const char of `${title}\n${text}`) hash = Math.imul(hash ^ char.codePointAt(0), 0x01000193);
    return (hash >>> 0).toString(36);
}

/** Where the achievement's recording is, or null if its present wording hasn't been recorded. */
export function spokenUrl(achievement, spoken = SPOKEN) {
    const version = spoken[achievement.id]; // the wording's fingerprint, then the sound file's
    if (version?.split('.')[0] !== wordingKey(achievement)) return null;
    // The version in the address gets a new recording past the browser's cache.
    return `/assets/voice/${achievement.id}.mp3?v=${version}`;
}
