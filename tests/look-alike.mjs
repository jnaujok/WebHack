import { looksAlike, coloursToShow, colourDistance, CLOTH_CHOICES } from '../src/look-alike.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
const regions = { skin: '#c08060', hair: '#302010', cloth: '#1f4e9c', cloth2: '#c0a040' };
const me = { calling: 'warrior', body: 'male', colours: {} };
// The same class, body and colours (chosen or the model's own) look alike
if (!looksAlike(me, { calling: 'warrior', body: 'male', colours: {} }, regions)) fail('both in the original colours');
if (!looksAlike(me, { calling: 'warrior', body: 'male', colours: { cloth: '#1F4E9C' } }, regions)) fail('a chosen colour equal to the model\'s own');
if (looksAlike(me, { calling: 'mage', body: 'male', colours: {} }, regions)) fail('another class');
if (looksAlike(me, { calling: 'warrior', body: 'female', colours: {} }, regions)) fail('another body');
if (looksAlike(me, { calling: 'warrior', body: 'male', colours: { hair: '#ffffff' } }, regions)) fail('other hair');
if (looksAlike(me, { calling: 'warrior', body: 'male', colours: {} }, {})) fail('a model without colour regions');
// Someone else is drawn in their own colours
const other = { calling: 'warrior', body: 'male', colours: { cloth: '#ff0000' } };
if (coloursToShow(me, other, regions) !== other.colours) fail('a different hero keeps their colours');
// A look-alike gets a clothing colour far from ours, and keeps the rest
const mine = { ...me, colours: { skin: '#a07050' } };
const twin = { calling: 'warrior', body: 'male', colours: { skin: '#a07050' } };
const seen = new Set();
for (let n = 0; n < 200; n++) {
    const shown = coloursToShow(mine, twin, regions);
    seen.add(shown.cloth);
    if (!CLOTH_CHOICES.includes(shown.cloth)) fail(`unknown colour ${shown.cloth}`);
    if (colourDistance(shown.cloth, regions.cloth) < 120) fail(`too close to ours: ${shown.cloth}`);
    if (shown.skin !== '#a07050' || shown.hair || shown.cloth2) fail('only the clothes change');
    if (!looksAlike(mine, twin, regions) || looksAlike(mine, { ...twin, colours: shown }, regions)) fail('no longer alike once recoloured');
}
if (seen.size < 3) fail('the colour is random');
if (twin.colours.cloth) fail('their own colours are left alone');
// The pick follows `random`, and a model with only trim recolours the trim
if (coloursToShow(me, { ...me }, regions, () => 0).cloth !== coloursToShow(me, { ...me }, regions, () => 0).cloth) fail('seeded pick');
const trimOnly = { skin: '#c08060', cloth2: '#b22222' };
if (!coloursToShow(me, { ...me }, trimOnly).cloth2 || coloursToShow(me, { ...me }, trimOnly).cloth) fail('trim-only model');
