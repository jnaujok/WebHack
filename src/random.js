// Seeded randomness: the same seed always gives the same numbers, in Node and in every browser.
// No three.js or DOM, so the server can build exactly the floors the browsers build.
//
// A run has one seed (a short string). Each floor, and each part of a floor (the rooms, the
// monsters, the decor...), draws from its own stream derived from that seed, so a change to how
// one part uses random numbers never reshuffles the others.

/** Hashes any number of strings or numbers into four 32-bit seeds (cyrb128). */
function hash128(text) {
    let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let k = 0; k < text.length; k++) {
        const c = text.charCodeAt(k);
        h1 = h2 ^ Math.imul(h1 ^ c, 597399067);
        h2 = h3 ^ Math.imul(h2 ^ c, 2869860233);
        h3 = h4 ^ Math.imul(h3 ^ c, 951274213);
        h4 = h1 ^ Math.imul(h4 ^ c, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= h2 ^ h3 ^ h4;
    h2 ^= h1;
    h3 ^= h1;
    h4 ^= h1;
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * A random() function seeded from `parts` (strings or numbers, joined with ':'): numbers in
 * [0, 1), like Math.random, from the sfc32 generator.
 */
export function seededRandom(...parts) {
    let [a, b, c, d] = hash128(parts.join(':'));
    const random = () => {
        a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
        let t = (a + b) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        d = (d + 1) | 0;
        t = (t + d) | 0;
        c = (c + t) | 0;
        return (t >>> 0) / 4294967296;
    };
    for (let k = 0; k < 12; k++) random(); // stir, so similar seeds start far apart
    return random;
}

const SEED_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o or 1/l/i, so a seed can be read aloud

/** A fresh seed for a new run: eight easy-to-read characters. */
export function newSeed(random = Math.random) {
    let seed = '';
    for (let k = 0; k < 8; k++) seed += SEED_LETTERS[Math.floor(random() * SEED_LETTERS.length)];
    return seed;
}

/** The seed everyone shares on a given day (UTC), e.g. "daily-2026-12-17". */
export function dailySeed(date = new Date()) {
    return `daily-${date.toISOString().slice(0, 10)}`;
}

/**
 * The seed a page asks for in its address: ?seed=anything picks that dungeon, ?daily picks
 * today's. Returns null when neither is given (then the run gets a fresh seed).
 */
export function seedFromSearch(search, date = new Date()) {
    const params = new URLSearchParams(search);
    if (params.has('daily')) return dailySeed(date);
    const seed = params.get('seed')?.trim();
    return seed ? seed.slice(0, 64) : null;
}

/** The random() stream for one part (`stream`) of floor `depth` of the run with `seed`. */
export function floorRandom(seed, depth, stream) {
    return seededRandom('floor', seed, depth, stream);
}

/** A shuffled copy of `list` (Fisher-Yates); sort(() => random() - 0.5) is biased and engine-dependent. */
export function shuffled(list, random) {
    const out = [...list];
    for (let k = out.length - 1; k > 0; k--) {
        const n = Math.floor(random() * (k + 1));
        [out[k], out[n]] = [out[n], out[k]];
    }
    return out;
}
