import * as I from '../src/inventory.js';
import { ITEMS } from '../src/loot.js';
import { POTIONS } from '../src/potions.js';
import { PIECES } from '../src/decor.js';
import { rollCharacter } from '../src/character.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };

// Keys: 1-9 then 0, by key or key code
if (I.hotbarSlotForKey('1') !== 0 || I.hotbarSlotForKey('0') !== 9 || I.hotbarSlotForKey('Digit9') !== 8 || I.hotbarSlotForKey('Q') !== null) fail('keys');

// An old save (no bag, no hot list) gets the old key layout: 1-7 are still the same potions
const old = { money: 0, potions: 2, flasks: { antidote: 1, ox: 1 }, caltrops: 3, snares: 0, items: ['socks', 'pendant'], boxes: [{ type: 'goblin', tier: 0 }] };
I.normalizeInventory(old);
for (const [type, p] of Object.entries(POTIONS)) {
    if (type !== 'healing' && old.hotbar[I.hotbarSlotForKey(p.key)] !== `potion:${type}`) fail(`old key ${p.key}`);
}
if (old.hotbar.length !== 10 || !old.bag) fail('normalize shape');
// Corrupt hot lists are cleaned up rather than trusted
const odd = { hotbar: ['potion:nope', 'equip:socks', 'bag:ration', 42] };
I.normalizeInventory(odd);
if (odd.hotbar.length !== 10 || odd.hotbar[0] !== null || odd.hotbar[1] !== null || odd.hotbar[2] !== 'bag:ration' || odd.hotbar[3] !== null) fail(`clean ${odd.hotbar}`);

// Listing: everything carried, every row in a real category and in tab order, with icons
const rows = I.listInventory(old);
const ids = rows.map((r) => r.id);
for (const id of ['potion:healing', 'potion:antidote', 'potion:ox', 'equip:socks', 'equip:pendant', 'tool:caltrops', 'boxes']) if (!ids.includes(id)) fail(`missing ${id}`);
if (ids.includes('tool:rope')) fail('lists rope it does not have');
const order = I.CATEGORIES.map((c) => c.key);
for (let n = 1; n < rows.length; n++) if (order.indexOf(rows[n].category) < order.indexOf(rows[n - 1].category)) fail('tab order');
for (const r of rows) if (!r.icon || !order.includes(r.category) || !r.name) fail(`row ${r.id}`);
if (rows.find((r) => r.id === 'potion:healing').count !== 2) fail('count');
if (rows.find((r) => r.id === 'equip:socks').usable) fail('equipment is not usable');

// Every good has a category, a name, text and an icon; garbage has no use, clues and food do
for (const [key, g] of Object.entries(I.GOODS)) {
    if (!order.includes(g.category) || !g.name || !g.text || !g.icon) fail(`good ${key}`);
    if (g.category === 'garbage' && g.use) fail(`garbage ${key} is usable`);
    if ((g.category === 'food' || g.category === 'clues' || g.category === 'pharma') && !g.use) fail(`${key} has no use`);
    if (!I.describe(`bag:${key}`).icon.endsWith(`${g.icon}.png`)) fail(`icon ${key}`);
}
// Every equipment item and potion has an icon (icons.js covers them)
for (const key of Object.keys(ITEMS)) if (!I.describe(`equip:${key}`).icon) fail(`equip icon ${key}`);
for (const key of Object.keys(POTIONS)) if (!I.describe(`potion:${key}`).icon) fail(`potion icon ${key}`);

// Assigning: one thing in one slot only; equipment and garbage refuse; clearing works
const h = { money: 0, potions: 0, flasks: {}, items: ['cape'], boxes: [], bag: {} };
I.normalizeInventory(h);
if (!I.assignHotbar(h, 0, 'potion:healing') || h.hotbar[0] !== 'potion:healing' || h.hotbar[7] !== null) fail('assign moves');
if (I.assignHotbar(h, 1, 'equip:cape') || I.assignHotbar(h, 1, 'bag:pebble') || I.assignHotbar(h, 10, 'potion:tonic') || I.assignHotbar(h, 1, 'bag:nope')) fail('assign refuses');
I.clearHotbar(h, 0); if (h.hotbar[0] !== null) fail('clear');
if (I.hotbarKeyOf(h, 'potion:tonic') !== '2' || I.hotbarKeyOf(h, 'potion:antidote') !== null) fail('key of');

// Auto-slotting new finds: into the first empty slot, never twice
h.hotbar = [...I.DEFAULT_HOTBAR]; h.hotbar[4] = null; h.hotbar[6] = null;
if (I.autoSlot(h, 'bag:ration') !== 4 || I.autoSlot(h, 'bag:ration') !== -1 || I.autoSlot(h, 'bag:pebble') !== -1) fail('auto slot');
// A full hot list gives up a slot whose thing the hero has none of (from the right), never one in use
h.hotbar = [...I.DEFAULT_HOTBAR]; h.potions = 1; h.caltrops = 0; h.snares = 2;
if (I.autoSlot(h, 'bag:fieldNotes') !== 8 || h.hotbar[9] !== 'tool:rope' || h.hotbar[7] !== 'potion:healing') fail(`full auto slot ${h.hotbar}`);

// Taking and garbage
I.addGood(h, 'ration', 2); I.addGood(h, 'crackedGem', 2); I.addGood(h, 'pebble');
if (!I.takeOne(h, 'bag:ration') || I.countOf(h, 'bag:ration') !== 1 || !I.takeOne(h, 'bag:ration') || I.takeOne(h, 'bag:ration') || 'ration' in h.bag) fail('take bag');
const { value, count } = I.garbageValue(h);
if (count !== 3 || value !== 2 * I.GOODS.crackedGem.value) fail('garbage value');
if (I.sellGarbage(h) !== value || h.money !== value || I.garbageValue(h).count !== 0) fail('sell');

// Searching: every searchable piece is a real decor piece and rolls a well-formed find
for (const piece of Object.keys(I.SEARCHABLE)) if (!PIECES[piece]) fail(`searchable ${piece} is not a piece`);
if (I.rollSearch('banner') !== null || I.rollSearch('puddle') !== null) fail('banners are not searchable');
let found = 0, total = 0;
for (let n = 0; n < 3000; n++) {
    const piece = Object.keys(I.SEARCHABLE)[n % Object.keys(I.SEARCHABLE).length];
    const find = I.rollSearch(piece, 3);
    total++;
    if (!I.isEmptyFind(find)) found++;
    for (const key of Object.keys(find.goods)) if (!I.GOODS[key]) fail(`unknown good ${key}`);
    for (const type of Object.keys(find.potions)) if (!POTIONS[type]) fail(`unknown potion ${type}`);
}
if (found / total < 0.25 || found / total > 0.9) fail(`find rate ${found / total}`);
// Treasure chests are better than rubbish, on average
const avgMoney = (piece) => { let m = 0; for (let n = 0; n < 2000; n++) m += I.rollSearch(piece, 2).money; return m / 2000; };
if (avgMoney('chest') <= avgMoney('rocks')) fail('chests no richer than rocks');

// Remains keep the monster's coin and potion
const r = I.rollRemains({ money: 37, potion: true }, 1, () => 0.99);
if (r.money !== 37 || Object.values(r.potions).reduce((a, b) => a + b, 0) !== 1) fail('remains');

// Taking a find adds it all and slots new usable things
const hero = rollCharacter(); hero.potions = 0; hero.flasks = {}; hero.caltrops = 0; hero.snares = 0; hero.money = 0; hero.items = []; hero.boxes = [];
I.normalizeInventory(hero);
hero.hotbar[9] = null;
const gained = I.takeFind(hero, { money: 12, potions: { tonic: 1 }, goods: { fieldNotes: 1, pebble: 2 }, caltrops: 3, snares: 1 });
if (hero.money !== 12 || hero.flasks.tonic !== 1 || hero.bag.fieldNotes !== 1 || hero.bag.pebble !== 2 || hero.caltrops !== 3 || hero.snares !== 1) fail('take find');
if (gained.length !== 5 || hero.hotbar[9] !== 'bag:fieldNotes') fail(`take find slots ${hero.hotbar}`);
// A save round trip keeps it all
const copy = I.normalizeInventory(JSON.parse(JSON.stringify(hero)));
if (JSON.stringify(copy.hotbar) !== JSON.stringify(hero.hotbar) || copy.bag.pebble !== 2) fail('round trip');

console.log(process.exitCode ? 'some failed' : 'all inventory checks passed', Object.keys(I.GOODS).length, 'goods', Object.keys(I.SEARCHABLE).length, 'searchable pieces');
