// Depth bands: every few floors the dungeon changes character. A band sets which room themes a
// floor favours (decor.js), how many rooms have torches (floor-plan.js) and the colour of the dark
// (places.js) and what drifts in the air (atmosphere.js). Pure data, no three.js, so the server plans the same floors as every browser.
//
// The first band keeps the original weights and torch chance, so floors 1-3 of any seed are
// exactly what they were before bands existed.

export const BANDS = [
    {
        key: 'halls',
        name: 'The Upper Halls',
        from: 1,
        intro: 'Stone halls, storerooms and the odd flooded cellar. The easy part, allegedly.',
        weights: { hall: 2, cave: 2, crypt: 2, storeroom: 2, library: 1.5, dining: 1.5, barracks: 1.5, fountain: 1, flooded: 1.5 },
        torchChance: 0.45,
        dark: { sky: 0x8090b0, ground: 0x302820, intensity: 0.8 },
        lit: { sky: 0xffc488, ground: 0x5a3a20, intensity: 2.6 },
        motes: { color: 0xd8c8a8, count: 90, size: 0.06, rise: 0.04, sway: 0.15, opacity: 0.5 }, // dust in the torchlight
    },
    {
        key: 'crypts',
        name: 'The Crypts',
        from: 4,
        intro: 'Tombs and bone-dry caves. Fewer torches. Someone has been rearranging the dead.',
        weights: { hall: 1, cave: 2.5, crypt: 5, storeroom: 1, library: 0.5, dining: 0.3, barracks: 1, fountain: 0.3, flooded: 0.5 },
        torchChance: 0.3,
        dark: { sky: 0x7c6ca8, ground: 0x20182a, intensity: 0.7 },
        lit: { sky: 0xd8b0ff, ground: 0x3a2a48, intensity: 2.3 },
        motes: { color: 0xb8a0e8, count: 70, size: 0.08, rise: -0.06, sway: 0.25, opacity: 0.45 }, // grave dust, settling
    },
    {
        key: 'drowned',
        name: 'The Drowned Caves',
        from: 7,
        intro: 'Water everywhere. Mind your feet, and think twice before casting Shock.',
        weights: { hall: 0.5, cave: 4, crypt: 1, storeroom: 0.5, library: 0.3, dining: 0.3, barracks: 0.5, fountain: 2, flooded: 5 },
        torchChance: 0.35,
        dark: { sky: 0x5c9aa8, ground: 0x142a2c, intensity: 0.8 },
        lit: { sky: 0xa8f0e0, ground: 0x1e4a48, intensity: 2.4 },
        motes: { color: 0x9adfe0, count: 120, size: 0.05, rise: -1.6, sway: 0.03, opacity: 0.55 }, // drips from the roof
    },
    {
        key: 'cathedral',
        name: 'The Sunken Cathedral',
        from: 10,
        intro: 'Great halls and libraries, lit for a congregation that never left.',
        weights: { hall: 5, cave: 0.5, crypt: 2.5, storeroom: 0.5, library: 3, dining: 1, barracks: 1, fountain: 1.5, flooded: 0.5 },
        torchChance: 0.65,
        dark: { sky: 0xa09070, ground: 0x2c2418, intensity: 0.9 },
        lit: { sky: 0xffd890, ground: 0x6a4a20, intensity: 2.9 },
        motes: { color: 0xffd070, count: 80, size: 0.07, rise: 0.22, sway: 0.2, opacity: 0.6 }, // candle sparks drifting up
    },
    {
        key: 'foundry',
        name: 'The Foundry',
        from: 13,
        intro: 'Somebody down here is still making things. Mind the belts, the forges and the vents. Mind everything, really.',
        weights: { hall: 0.5, cave: 1, crypt: 0.3, storeroom: 3, library: 0.2, dining: 0.5, barracks: 2, fountain: 0.2, flooded: 0.5, foundry: 6 },
        torchChance: 0.5,
        dark: { sky: 0xa89080, ground: 0x2c221c, intensity: 0.9 },
        lit: { sky: 0xffcca0, ground: 0x5a3624, intensity: 3.1 },
        motes: { color: 0xff8a30, count: 110, size: 0.06, rise: 0.5, sway: 0.3, opacity: 0.7 }, // sparks off the forges
    },
];

const BY_KEY = Object.fromEntries(BANDS.map((band) => [band.key, band]));

/** The band floor `depth` belongs to (the deepest band starting at or above it). */
export function bandFor(depth) {
    let found = BANDS[0];
    for (const band of BANDS) if (depth >= band.from) found = band;
    return found;
}

/** A band by its key; an unknown or missing key (saves from before bands) is the first band. */
export function bandByKey(key) {
    return BY_KEY[key] ?? BANDS[0];
}

/** True when `depth` is the first floor of its band (and not the very first floor of the run). */
export function startsBand(depth) {
    return depth > 1 && bandFor(depth).from === depth;
}
