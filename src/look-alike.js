// Telling yourself apart in a shared dungeon. When another player has our class, body and every
// colour (skin, hair, clothes, trim), this browser draws their clothes in a random other colour so we
// always know which hero is ours. Only the drawing changes: they keep their own colours on the server
// and in their own browser. Pure (no three.js), so it runs in Node for the tests.

// Clothing colours to pick from: far apart from each other, all readable in torchlight.
export const CLOTH_CHOICES = [
    '#b22222', '#1f4e9c', '#2e7d32', '#e0a800', '#6a1b9a', '#e65100',
    '#00838f', '#ad1457', '#f5f5f5', '#3e2723', '#7cb342', '#212121',
];

const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
/** Distance between two '#rrggbb' colours (0 to about 441). */
export const colourDistance = (a, b) => Math.hypot(...rgb(a).map((v, k) => v - rgb(b)[k]));
const MIN_DISTANCE = 120; // a new clothing colour at least this far from ours

// A hero's colours as drawn: the chosen one per region, else the model's own (`regions`).
const shown = (colours, regions) => Object.fromEntries(Object.entries(regions).map(([k, own]) => [k, (colours?.[k] ?? own).toLowerCase()]));

/**
 * Whether another hero would look just like ours: the same class, the same body and every colour the
 * model can show the same. `regions` is our model's recolourable regions with their own colours
 * (colourRegions from player.js); a model without any cannot be told apart by colour, so never matches.
 */
export function looksAlike(mine, theirs, regions) {
    if (!Object.keys(regions ?? {}).length) return false;
    if (mine.calling !== theirs.calling || mine.body !== theirs.body) return false;
    const a = shown(mine.colours, regions);
    const b = shown(theirs.colours, regions);
    return Object.keys(a).every((k) => a[k] === b[k]);
}

/**
 * The colours to draw another hero in: their own, or, when they look just like us, the same with a
 * random clothing colour far from ours (`random` is Math.random or a seeded stand-in).
 */
export function coloursToShow(mine, theirs, regions, random = Math.random) {
    const region = regions?.cloth ? 'cloth' : regions?.cloth2 ? 'cloth2' : null; // clothes to recolour
    if (!region || !looksAlike(mine, theirs, regions)) return theirs.colours ?? {};
    const own = shown(mine.colours, regions);
    const far = CLOTH_CHOICES.filter((c) => colourDistance(c, own[region]) >= MIN_DISTANCE);
    const choices = far.length ? far : CLOTH_CHOICES.filter((c) => c !== own[region]);
    return { ...theirs.colours, [region]: choices[Math.floor(random() * choices.length)] };
}
