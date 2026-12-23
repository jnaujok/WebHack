// Depth bands: every few floors the dungeon changes character. A band sets which room themes a
// floor favours (decor.js), how many rooms have torches (floor-plan.js) and the colour of the dark
// (places.js) and what drifts in the air (atmosphere.js). `guests`: the only living wanderers that come
// here (combat.js, livesOn); the rest keep to the floors above and below. Pure data, no three.js, so the server plans the same floors as every browser.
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
        guests: ['sewerRat', 'bat', 'giantBat', 'vampireBat', 'raven', 'giantSpider', 'yellowMold', 'brindleGrub'], // what lives off the dead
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
    {
        key: 'steamworks',
        name: 'The Steamworks',
        from: 15,
        intro: 'Miles of pipe, all of it warm. Nobody knows what it runs. It has started to run faster.',
        weights: { hall: 0.5, cave: 0, crypt: 0, storeroom: 2, library: 0, dining: 0, barracks: 1, fountain: 0.5, flooded: 1.5, foundry: 1.5, steamworks: 6 },
        torchChance: 0.5,
        dark: { sky: 0x9c9480, ground: 0x2a241c, intensity: 0.9 },
        lit: { sky: 0xffdca8, ground: 0x58442c, intensity: 2.9 },
        motes: { color: 0xe8e8e8, count: 120, size: 0.09, rise: 0.7, sway: 0.2, opacity: 0.35 }, // steam
    },
    {
        key: 'hive',
        name: 'The Hive',
        from: 16,
        intro: 'Everyone here works very hard and nobody remembers applying. Try to look busy.',
        weights: { hall: 0, cave: 1.5, crypt: 0, storeroom: 1.5, library: 0.5, dining: 0.5, barracks: 1.5, fountain: 0, flooded: 0, hive: 7 },
        torchChance: 0.55,
        dark: { sky: 0xb89850, ground: 0x30240c, intensity: 0.85 },
        lit: { sky: 0xffd060, ground: 0x604410, intensity: 2.8 },
        motes: { color: 0xffd860, count: 110, size: 0.05, rise: 0.05, sway: 0.5, opacity: 0.65 }, // pollen
    },
    {
        key: 'overgrowth',
        name: 'The Overgrowth',
        from: 17,
        intro: 'The garden got out. Keep to the path, if you can find one, and do not smell the flowers.',
        weights: { hall: 0.5, cave: 3, crypt: 0.5, storeroom: 0, library: 0, dining: 0, barracks: 0, fountain: 1.5, flooded: 2.5, overgrown: 7 },
        torchChance: 0.35,
        dark: { sky: 0x6ca068, ground: 0x14280e, intensity: 0.9 },
        lit: { sky: 0xc8f0a0, ground: 0x2c4a1c, intensity: 2.5 },
        motes: { color: 0xb0ff80, count: 110, size: 0.07, rise: 0.08, sway: 0.4, opacity: 0.6 }, // spores and fireflies
    },
    {
        key: 'mirrors',
        name: 'The Hall of Mirrors',
        from: 19,
        intro: 'There are more of you in here than came in. Count them now and then.',
        weights: { hall: 2, cave: 0, crypt: 0, storeroom: 0, library: 0.5, dining: 1, barracks: 0, fountain: 1, flooded: 0, mirrors: 7 },
        torchChance: 0.7,
        dark: { sky: 0x98a8c8, ground: 0x20242e, intensity: 0.95 },
        lit: { sky: 0xe8f0ff, ground: 0x44485a, intensity: 2.9 },
        motes: { color: 0xffffff, count: 70, size: 0.05, rise: 0.02, sway: 0.3, opacity: 0.7 }, // glints
    },
    {
        key: 'midway',
        name: 'The Midway',
        from: 20,
        intro: 'Roll up! Every game is fair, every prize is real, and every exit is closed.',
        weights: { hall: 0, cave: 0, crypt: 0, storeroom: 1.5, library: 0, dining: 2, barracks: 0.5, fountain: 0.5, flooded: 0, mirrors: 0.7, midway: 7 },
        torchChance: 0.8,
        dark: { sky: 0xb080a0, ground: 0x2c1826, intensity: 0.95 },
        lit: { sky: 0xffc0a0, ground: 0x6a3040, intensity: 3.0 },
        motes: { color: 0xff80c0, count: 90, size: 0.08, rise: -0.15, sway: 0.45, opacity: 0.7 }, // confetti
    },
    {
        key: 'backstage',
        name: 'Backstage',
        from: 22,
        intro: 'The other side of the scenery. You were never supposed to see this part. They have noticed you seeing it.',
        weights: { hall: 1, cave: 0, crypt: 0, storeroom: 3, library: 0.5, dining: 0.5, barracks: 1.5, fountain: 0, flooded: 0, backstage: 7 },
        torchChance: 0.35,
        dark: { sky: 0x7880a0, ground: 0x181a24, intensity: 0.8 },
        lit: { sky: 0xfff0d0, ground: 0x4a4038, intensity: 2.9 },
        motes: { color: 0xd8d0c0, count: 80, size: 0.06, rise: -0.03, sway: 0.12, opacity: 0.5 }, // dust in the spotlights
    },
    {
        key: 'lockup',
        name: 'The Lockup',
        from: 25,
        intro: 'Everyone in here is innocent. Ask them. Ask the ones with teeth last.',
        weights: { hall: 1, cave: 0, crypt: 2, storeroom: 1, library: 0, dining: 0, barracks: 3, fountain: 0, flooded: 0.5, cells: 7 },
        torchChance: 0.3,
        dark: { sky: 0x8890a0, ground: 0x1c1e22, intensity: 0.75 },
        lit: { sky: 0xd8dce8, ground: 0x3c4048, intensity: 2.3 },
        motes: { color: 0xa8a8a8, count: 60, size: 0.06, rise: -0.04, sway: 0.1, opacity: 0.4 }, // grit from the ceiling
    },
    {
        key: 'glacier',
        name: 'The Glacier',
        from: 26,
        intro: 'The Warden is behind you and the real dungeon is not. It is cold, it is blue, and it is a long way down.',
        weights: { hall: 0.5, cave: 2, crypt: 1, storeroom: 0, library: 0, dining: 0, barracks: 0, fountain: 1, flooded: 1, glacier: 7 },
        torchChance: 0.3,
        dark: { sky: 0x90c0e8, ground: 0x1c3040, intensity: 1.0 },
        lit: { sky: 0xd8f0ff, ground: 0x3c5a70, intensity: 2.6 },
        motes: { color: 0xffffff, count: 150, size: 0.06, rise: -0.45, sway: 0.5, opacity: 0.8 }, // snow
    },
    {
        key: 'ember',
        name: 'The Ember Deep',
        from: 29,
        intro: 'So that is where the warmth went. The floor is mostly solid.',
        weights: { hall: 0.3, cave: 3, crypt: 0.7, storeroom: 0.3, library: 0, dining: 0, barracks: 0, fountain: 0, flooded: 0, foundry: 1.5, ember: 7 },
        torchChance: 0.45,
        dark: { sky: 0xc07050, ground: 0x3a1408, intensity: 0.95 },
        lit: { sky: 0xffa060, ground: 0x6a2410, intensity: 3.0 },
        motes: { color: 0xff6a20, count: 140, size: 0.07, rise: 0.8, sway: 0.35, opacity: 0.8 }, // embers
    },
    {
        key: 'abyss',
        name: 'The Abyss',
        from: 32,
        intro: 'The bottom of a sea that is not on any map. Something down here made its own light.',
        weights: { hall: 0, cave: 2, crypt: 0.5, storeroom: 0, library: 0, dining: 0, barracks: 0, fountain: 1, flooded: 3, abyss: 7 },
        torchChance: 0.25,
        dark: { sky: 0x3c6ca8, ground: 0x081428, intensity: 0.85 },
        lit: { sky: 0x80c8ff, ground: 0x183450, intensity: 2.3 },
        motes: { color: 0x60e0ff, count: 130, size: 0.06, rise: 0.12, sway: 0.2, opacity: 0.7 }, // drifting lights
    },
    {
        key: 'deadAir',
        name: 'Dead Air',
        from: 35,
        intro: 'The cameras are on, the seats are empty, and the show has not stopped. We will be right back.',
        weights: { hall: 1, cave: 0, crypt: 0, storeroom: 1, library: 0.5, dining: 0.5, barracks: 0, fountain: 0, flooded: 0, backstage: 1.5, studio: 7 },
        torchChance: 0.5,
        dark: { sky: 0x9090a0, ground: 0x1a1a22, intensity: 0.8 },
        lit: { sky: 0xd0e0ff, ground: 0x40405a, intensity: 2.7 },
        motes: { color: 0xe0e0e0, count: 140, size: 0.04, rise: 0, sway: 1.2, opacity: 0.6 }, // static
    },
];

const BY_KEY = Object.fromEntries(BANDS.map((band) => [band.key, band]));

// Below the last band the dungeon goes round again: floors 26 to 37 repeat, from the Glacier down.
export const LOOP = { from: 26, floors: 12 };

/** The band floor `depth` belongs to: the deepest starting at or above it, and past the last one the loop. */
export function bandFor(depth) {
    const floor = depth < LOOP.from ? depth : LOOP.from + ((depth - LOOP.from) % LOOP.floors);
    let found = BANDS[0];
    for (const band of BANDS) if (floor >= band.from) found = band;
    return found;
}

/** A band by its key; an unknown or missing key (saves from before bands) is the first band. */
export function bandByKey(key) {
    return BY_KEY[key] ?? BANDS[0];
}

/** True when `depth` is the first floor of its band (and not the very first floor of the run). */
export function startsBand(depth) {
    return depth > 1 && bandFor(depth) !== bandFor(depth - 1);
}
