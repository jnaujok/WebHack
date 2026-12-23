// The inventory: every item a crawler carries, sorted into tabs; the hot list (number keys 1-9
// and 0); and what searching the dungeon's furniture and its fallen monsters turns up. Pure rules
// (no three.js / DOM), so they can be tested in Node.
//
// Most of what a hero carries keeps the store it has always had in a save, so old saves need no
// conversion: healing draughts are hero.potions, other potions hero.flasks, caltrops hero.caltrops,
// rope hero.snares (traps' worth), loot-box items hero.items and unopened boxes hero.boxes. The
// odds and ends found by searching (food, pills, garbage, clues) live in hero.bag ({ key: count }).
//
// Inventory ids name one kind of thing: 'potion:<type>', 'equip:<ITEMS key>', 'bag:<GOODS key>',
// 'tool:caltrops', 'tool:rope' and 'boxes' (all unopened loot boxes together).
//
// The tab names follow the Dungeon Crawler Carl books' inventory tabs (as listed on the fan
// wiki); every item name and description here is this game's own.
import { ITEMS } from './loot.js';
import { POTIONS, potionCount, addPotion, removePotion, randomPotionType } from './potions.js';
import { itemIcon, potionIcon } from './icons.js';
import { KEYS, lockGradeFor } from './locks.js';

export const CATEGORIES = [
    { key: 'equipment', name: 'Equipment', empty: 'Nothing worn but hope, and hope has no armor rank.' },
    { key: 'potions', name: 'Potions and Healing', empty: 'Not a drop. Somewhere, an apothecary weeps for your choices.' },
    { key: 'pharma', name: 'Pharmaceuticals', empty: 'No pills, no salts. You are tragically, boringly sober.' },
    { key: 'food', name: 'Food Items', empty: 'No food. Your stomach has filed a formal complaint.' },
    { key: 'crafting', name: 'Crafting Items', empty: 'No rope, no caltrops. The trapper would like a word.' },
    { key: 'garbage', name: 'Worthless Garbage', empty: 'No garbage. Somehow this is the saddest tab of all.' },
    { key: 'clues', name: 'Quest Clues', empty: 'Clueless. Officially.' },
    { key: 'awards', name: 'Awards and Boxes', empty: 'No unopened boxes. Do something worth rewarding.' },
];

const ICON_DIR = '/assets/models/rpg-items/icons/';
const icon = (name) => `${ICON_DIR}${name}.png`;

// The odds and ends in hero.bag. `use`: what using one does (the game carries it out):
//   heal (health), rest (fatigue removed), clearStun, clue ('stairs' | 'monsters'),
//   unlock (a key: the lock faced or in reach is tried, see locks.js).
// `value`: what a merchant pays for one (copper pieces). `anyTime`: usable while stunned or held.
export const GOODS = {
    // Food Items
    ration: { name: "Adventurer's Ration Pack", category: 'food', icon: 'Backpack', value: 8, use: { heal: 4 }, text: 'Restores 4 health. Hardtack, a raisin and a leaflet on positive thinking.' },
    drumstick: { name: 'Drumstick of Unknown Bird', category: 'food', icon: 'ChickenLeg', value: 4, use: { heal: 3 }, text: 'Restores 3 health. It was a bird. Probably. It had wings, at least two.' },
    driedFish: { name: 'Suspiciously Dry Fish', category: 'food', icon: 'Fishbone', value: 2, use: { heal: 2 }, text: 'Restores 2 health. Mostly bones now. The bones are the tasty part, you tell yourself.' },
    soupBone: { name: 'Soup Bone, Pre-Gnawed', category: 'food', icon: 'Bone', value: 1, use: { heal: 1 }, text: 'Restores 1 health. Someone has already had the good bits. Possibly you, last week.' },
    // Pharmaceuticals
    smellingSalts: { name: 'Smelling Salts (Extra Pungent)', category: 'pharma', icon: 'Crystal4', value: 15, anyTime: true, use: { clearStun: true }, text: 'Snaps you out of a stun or a paralysing hold at once. Usable even while you are held. Your nose will never forgive you.' },
    pepPills: { name: 'Pep Pills (Off-Brand)', category: 'pharma', icon: 'Potion8_Filled', value: 12, use: { rest: 10 }, text: 'Takes 10 off your fatigue. Side effects include jaw clenching and opinions about cryptocurrency.' },
    // Worthless Garbage (merchants buy it, for the price of a shrug)
    spareSkull: { name: 'A Spare Skull', category: 'garbage', icon: 'Skull2', value: 3, text: 'Not yours. Keep it that way.' },
    brokenHeart: { name: 'Broken Heart (Literal)', category: 'garbage', icon: 'Heart_Broken', value: 2, text: 'Someone left it behind. They seemed like they were over it.' },
    rustyKey: { name: 'Key to Nothing in Particular', category: 'garbage', icon: 'Key3', value: 2, text: 'Opens no lock on this floor. Or the next. You will keep it anyway, just in case.' },
    crackedGem: { name: 'Cracked Gemstone', category: 'garbage', icon: 'Crystal1_Damaged', value: 12, text: 'It was worth a fortune before the crack. Now it is worth a small paragraph of regret.' },
    loneGlove: { name: 'One Glove (Left)', category: 'garbage', icon: 'Glove', value: 1, text: 'The right one is out there somewhere, living its best life.' },
    padlock: { name: 'Padlock, Keyless', category: 'garbage', icon: 'Padlock', value: 3, text: 'Locked. Forever. Like your potential.' },
    tinChalice: { name: 'Dented Tin Chalice', category: 'garbage', icon: 'Chalice', value: 6, text: 'Gold-coloured. Not gold. The difference has ruined many a crawler.' },
    ogrePoetry: { name: 'Collected Poems of an Ogre', category: 'garbage', icon: 'Book2_Closed', value: 1, text: 'Every poem is about rocks. Some are written on rocks.' },
    pebble: { name: 'Interesting Pebble', category: 'garbage', icon: 'Mineral', value: 0, text: 'It is not interesting.' },
    skullCoin: { name: 'Foreign Skull Coin', category: 'garbage', icon: 'Coin_Skull', value: 5, text: 'Currency of a kingdom that no longer exists. They took the exchange rate with them.' },
    // Quest Clues
    scrawledMap: { name: 'Scrawled Directions', category: 'clues', icon: 'Parchment', value: 0, use: { clue: 'stairs' }, text: 'A dead crawler\'s notes on the way down. Read it to learn which way the stairs lie. One reading, then it crumbles. Dramatic.' },
    // Keys (locks.js): each opens one lock of its grade or lower, and stays in it.
    ironKey: { name: 'Iron Key', category: 'clues', icon: 'Key1', value: 10, use: { unlock: 'simple' }, text: 'Opens one simple lock, door or chest. It stays in the lock. Locks are greedy like that. Walk into the lock, or press E at it.' },
    brassKey: { name: 'Brass Key', category: 'clues', icon: 'Key2', value: 25, use: { unlock: 'good' }, text: 'Opens one good lock, or a simple one. Polished by a thousand nervous thumbs.' },
    masterKey: { name: 'Master Key', category: 'clues', icon: 'Key4', value: 60, use: { unlock: 'masterwork' }, text: 'Opens any one lock on any floor, masterwork included. Somebody, somewhere, is very upset about losing this.' },
    fieldNotes: { name: 'Field Notes of a Nervous Scout', category: 'clues', icon: 'Book1_Open', value: 0, use: { clue: 'monsters' }, text: 'Tallies of everything still alive on this floor, and where the nearest of it lurks. Read once; the ink is mostly tears.' },
};

/** Every slot of the hot list, in keyboard order: keys 1-9, then 0. */
export const HOTBAR_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
// Where the old fixed keys were (1-7 the potions), so a returning crawler's fingers still work.
export const DEFAULT_HOTBAR = [
    'potion:antidote', 'potion:tonic', 'potion:stoneskin', 'potion:freeAction', 'potion:fireWard', 'potion:vigor', 'potion:ox',
    'potion:healing', 'tool:caltrops', 'tool:rope',
];

/** The hot list slot (0-9) a key ('1'..'9', '0') or key code ('Digit1'..'Digit0') uses, or null. */
export function hotbarSlotForKey(key) {
    const k = /^Digit\d$/.test(key) ? key.slice(5) : key;
    const slot = HOTBAR_KEYS.indexOf(k);
    return slot >= 0 ? slot : null;
}

/** Adds what older saves lack: the bag and the hot list. */
export function normalizeInventory(hero) {
    hero.bag ??= {};
    hero.lootStats ??= { searched: 0 };
    if (!Array.isArray(hero.hotbar)) hero.hotbar = [...DEFAULT_HOTBAR];
    hero.hotbar = HOTBAR_KEYS.map((_, n) => (isKnownId(hero.hotbar[n]) && canHotbar(hero.hotbar[n]) ? hero.hotbar[n] : null));
    return hero;
}

function parse(id) {
    if (typeof id !== 'string') return [null, null];
    const at = id.indexOf(':');
    return at < 0 ? [id, null] : [id.slice(0, at), id.slice(at + 1)];
}

function isKnownId(id) {
    const [kind, key] = parse(id);
    if (kind === 'potion') return !!POTIONS[key];
    if (kind === 'equip') return !!ITEMS[key];
    if (kind === 'bag') return !!GOODS[key];
    if (kind === 'tool') return key === 'caltrops' || key === 'rope';
    return kind === 'boxes' && key === null;
}

/** How many of one kind of thing the hero carries. */
export function countOf(hero, id) {
    const [kind, key] = parse(id);
    if (kind === 'potion') return potionCount(hero, key);
    if (kind === 'equip') return (hero.items ?? []).filter((k) => k === key).length;
    if (kind === 'bag') return hero.bag?.[key] ?? 0;
    if (kind === 'tool') return key === 'caltrops' ? (hero.caltrops ?? 0) : (hero.snares ?? 0);
    if (kind === 'boxes') return (hero.boxes ?? []).length;
    return 0;
}

/** The category (CATEGORIES key) an id belongs to. */
export function categoryOf(id) {
    const [kind, key] = parse(id);
    if (kind === 'potion') return 'potions';
    if (kind === 'equip') return 'equipment';
    if (kind === 'bag') return GOODS[key]?.category ?? null;
    if (kind === 'tool') return 'crafting';
    if (kind === 'boxes') return 'awards';
    return null;
}

/** Whether a thing can be used from the inventory or the hot list (worn equipment and garbage can't). */
export function canHotbar(id) {
    const [kind, key] = parse(id);
    if (kind === 'potion' || kind === 'tool' || kind === 'boxes') return true;
    if (kind === 'bag') return !!GOODS[key]?.use;
    return false;
}

/** Name, description and icon of one kind of thing. */
export function describe(id) {
    const [kind, key] = parse(id);
    if (kind === 'potion') return { name: POTIONS[key].name, text: POTIONS[key].text, icon: potionIcon(key) };
    if (kind === 'equip') return { name: ITEMS[key].name, text: ITEMS[key].text, icon: itemIcon(key) };
    if (kind === 'bag') return { name: GOODS[key].name, text: GOODS[key].text, icon: icon(GOODS[key].icon) };
    if (key === 'caltrops') return { name: 'Caltrops', text: 'Little iron jacks, all points. Hurled at a foe in sight (also F). Better with the Caltrops skill.', icon: icon('Dart') };
    if (key === 'rope') return { name: 'Coil of Rope (one trap each)', text: 'Enough for one snare per count. Lay a trap on your square (also T) once you know Trap Laying.', icon: icon('Bag') };
    if (kind === 'boxes') return { name: 'Unopened Loot Boxes', text: 'Rewards from the System AI, with its compliments, which it does not mean. Open them in a safe room (also O).', icon: icon('Chest_Closed') };
    return { name: id, text: '', icon: null };
}

/**
 * Everything the hero carries, as rows grouped by category in CATEGORIES order:
 * [{ id, category, name, text, icon, count, usable, slot (hot list slot or -1) }].
 */
export function listInventory(hero) {
    const ids = [];
    for (const type of Object.keys(POTIONS)) if (potionCount(hero, type) > 0) ids.push(`potion:${type}`);
    for (const key of new Set(hero.items ?? [])) if (ITEMS[key]) ids.push(`equip:${key}`);
    for (const [key, count] of Object.entries(hero.bag ?? {})) if (count > 0 && GOODS[key]) ids.push(`bag:${key}`);
    if (hero.caltrops > 0) ids.push('tool:caltrops');
    if (hero.snares > 0) ids.push('tool:rope');
    if ((hero.boxes ?? []).length) ids.push('boxes');
    const order = CATEGORIES.map((c) => c.key);
    return ids
        .map((id) => ({ id, category: categoryOf(id), ...describe(id), count: countOf(hero, id), usable: canHotbar(id), slot: (hero.hotbar ?? []).indexOf(id) }))
        .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
}

/** Puts a thing in a hot list slot (moving it there if it was in another). Returns whether it could. */
export function assignHotbar(hero, slot, id) {
    if (!(slot >= 0 && slot < HOTBAR_KEYS.length) || !isKnownId(id) || !canHotbar(id)) return false;
    hero.hotbar = hero.hotbar.map((other) => (other === id ? null : other));
    hero.hotbar[slot] = id;
    return true;
}

export function clearHotbar(hero, slot) {
    if (slot >= 0 && slot < HOTBAR_KEYS.length) hero.hotbar[slot] = null;
}

/**
 * A newly found usable thing goes on the hot list, unless it is there already: in the first empty
 * slot, or else over the last slot (0 first, then 9, ...) holding something the hero has none of.
 * Returns the slot, or -1.
 */
export function autoSlot(hero, id) {
    if (!canHotbar(id) || hero.hotbar.includes(id)) return -1;
    let slot = hero.hotbar.indexOf(null);
    if (slot < 0) {
        for (let n = hero.hotbar.length - 1; n >= 0 && slot < 0; n--) if (countOf(hero, hero.hotbar[n]) <= 0) slot = n;
    }
    if (slot >= 0) hero.hotbar[slot] = id;
    return slot;
}

/** The key (as text) of the hot list slot holding a thing, or null. */
export function hotbarKeyOf(hero, id) {
    const slot = (hero.hotbar ?? []).indexOf(id);
    return slot >= 0 ? HOTBAR_KEYS[slot] : null;
}

export function addGood(hero, key, count = 1) {
    hero.bag ??= {};
    hero.bag[key] = (hero.bag[key] ?? 0) + count;
}

/** Takes one of a bag item or potion (the game's own code handles caltrops, rope and boxes). */
export function takeOne(hero, id) {
    const [kind, key] = parse(id);
    if (kind === 'potion') return removePotion(hero, key);
    if (kind === 'bag' && (hero.bag?.[key] ?? 0) > 0) {
        hero.bag[key]--;
        if (!hero.bag[key]) delete hero.bag[key];
        return true;
    }
    return false;
}

/** What a merchant pays for all the hero's garbage (copper pieces), and how many pieces that is. */
export function garbageValue(hero) {
    let value = 0;
    let count = 0;
    for (const [key, n] of Object.entries(hero.bag ?? {})) {
        if (GOODS[key]?.category !== 'garbage') continue;
        value += GOODS[key].value * n;
        count += n;
    }
    return { value, count };
}

/** Sells every piece of garbage; returns the coin it fetched. */
export function sellGarbage(hero) {
    const { value } = garbageValue(hero);
    for (const key of Object.keys(hero.bag ?? {})) if (GOODS[key]?.category === 'garbage') delete hero.bag[key];
    hero.money += value;
    return value;
}

// ---- Searching things ----

// What can be searched, by decor piece (decor.js PIECES), and which table it draws from.
// Wall hangings, puddles, cobwebs, fountains and lighting are left alone.
export const SEARCHABLE = {
    barrel: { name: 'barrel', table: 'pantry' },
    appleBarrel: { name: 'apple barrel', table: 'pantry' },
    barrelRack: { name: 'barrel rack', table: 'pantry' },
    carrots: { name: 'crate of carrots', table: 'pantry' },
    apples: { name: 'crate of apples', table: 'pantry' },
    sack: { name: 'sack', table: 'pantry' },
    crate: { name: 'crate', table: 'storage' },
    workbench: { name: 'workbench', table: 'storage' },
    cauldron: { name: 'cauldron', table: 'rubbish' },
    metalBucket: { name: 'bucket', table: 'rubbish' },
    metalCrate: { name: 'iron-bound crate', table: 'storage' },
    cabinet: { name: 'cabinet', table: 'storage' },
    pot: { name: 'pot', table: 'storage' },
    bucket: { name: 'bucket', table: 'rubbish' },
    chest: { name: 'chest', table: 'treasure' },
    bookcase: { name: 'bookcase', table: 'books' },
    wallShelf: { name: 'shelf', table: 'books' },
    books: { name: 'pile of books', table: 'books' },
    bookStack: { name: 'stack of books', table: 'books' },
    scroll: { name: 'scroll', table: 'books' },
    table: { name: 'table', table: 'table' },
    plate: { name: 'plate', table: 'table' },
    mug: { name: 'mug', table: 'table' },
    chair: { name: 'chair', table: 'rubbish' },
    stool: { name: 'stool', table: 'rubbish' },
    bed: { name: 'bed', table: 'bed' },
    weaponRack: { name: 'weapon rack', table: 'armory' },
    urn: { name: 'urn', table: 'grave' },
    vase: { name: 'vase', table: 'grave' },
    coffin: { name: 'coffin', table: 'grave' },
    skull: { name: 'skull', table: 'grave' },
    bones: { name: 'pile of bones', table: 'grave' },
    rubble: { name: 'rubble', table: 'rubbish' },
    rocks: { name: 'rocks', table: 'rubbish' },
    stalagmite: { name: 'stalagmite', table: 'rubbish' },
};

// Loot tables: [weight, what]. What is 'nothing', 'money' (copper, x depth), 'potion', 'caltrops',
// 'rope' (one trap's worth each), 'key' (a key for a lock of this depth's usual grade), or a GOODS key. `rolls`: how many draws.
const TABLES = {
    pantry: { rolls: 1, entries: [[5, 'nothing'], [4, 'ration'], [3, 'drumstick'], [3, 'driedFish'], [1, 'soupBone'], [1, 'money'], [1, 'pebble']] },
    storage: { rolls: 2, entries: [[6, 'nothing'], [3, 'money'], [2, 'potion'], [2, 'rope'], [2, 'caltrops'], [1, 'ration'], [1, 'padlock'], [1, 'rustyKey'], [1, 'loneGlove'], [1, 'pepPills'], [1, 'key']] },
    treasure: { rolls: 3, entries: [[2, 'nothing'], [5, 'money'], [3, 'potion'], [1, 'crackedGem'], [1, 'tinChalice'], [1, 'skullCoin'], [1, 'smellingSalts'], [1, 'scrawledMap'], [1, 'key']] },
    // A chest that was locked: the lock kept the last crawler out, so there is more left in it.
    lockedTreasure: { rolls: 4, entries: [[1, 'nothing'], [6, 'money'], [4, 'potion'], [2, 'crackedGem'], [1, 'tinChalice'], [1, 'skullCoin'], [1, 'smellingSalts'], [1, 'pepPills'], [1, 'key']] },
    books: { rolls: 1, entries: [[6, 'nothing'], [2, 'ogrePoetry'], [2, 'scrawledMap'], [2, 'fieldNotes'], [1, 'money']] },
    table: { rolls: 1, entries: [[5, 'nothing'], [3, 'drumstick'], [2, 'soupBone'], [1, 'driedFish'], [1, 'tinChalice'], [1, 'money']] },
    bed: { rolls: 1, entries: [[5, 'nothing'], [3, 'money'], [1, 'loneGlove'], [1, 'pepPills'], [1, 'smellingSalts'], [1, 'fieldNotes']] },
    armory: { rolls: 1, entries: [[3, 'nothing'], [4, 'caltrops'], [3, 'rope'], [1, 'loneGlove']] },
    grave: { rolls: 1, entries: [[5, 'nothing'], [3, 'money'], [2, 'spareSkull'], [1, 'brokenHeart'], [1, 'skullCoin'], [1, 'potion'], [1, 'scrawledMap'], [1, 'key']] },
    rubbish: { rolls: 1, entries: [[7, 'nothing'], [3, 'pebble'], [1, 'loneGlove'], [1, 'rustyKey'], [1, 'money']] },
    remains: { rolls: 1, entries: [[6, 'nothing'], [2, 'drumstick'], [1, 'soupBone'], [2, 'spareSkull'], [1, 'brokenHeart'], [1, 'skullCoin'], [1, 'rustyKey'], [1, 'smellingSalts'], [1, 'fieldNotes'], [1, 'key']] },
};

// What the System AI says when a search turns up nothing. Original lines, shuffled per search.
export const NOTHING_LINES = [
    'Nothing. The previous crawler was thorough. Or this is just a {name}.',
    'You find dust, a spider and a deep sense of disappointment. Only the disappointment is portable.',
    'Empty. The audience boos. Not at the {name}. At you.',
    'Nothing but splinters and existential dread.',
    'You rummage through the {name} with real commitment. It does not reciprocate.',
];

const emptyFind = () => ({ money: 0, potions: {}, goods: {}, caltrops: 0, snares: 0 });

function drawFrom(table, random) {
    let roll = random() * table.reduce((sum, [w]) => sum + w, 0);
    for (const [weight, what] of table) if ((roll -= weight) < 0) return what;
    return 'nothing';
}

function addOutcome(find, what, depth, random) {
    if (what === 'nothing') return;
    if (what === 'money') find.money += Math.round((5 + random() * 25) * depth);
    else if (what === 'potion') {
        const type = randomPotionType(depth, random);
        find.potions[type] = (find.potions[type] ?? 0) + 1;
    } else if (what === 'caltrops') find.caltrops += 2 + Math.floor(random() * 3);
    else if (what === 'rope') find.snares += 1;
    else if (what === 'key') addOutcome(find, KEYS[lockGradeFor(depth, random)], depth, random);
    else if (GOODS[what]) find.goods[what] = (find.goods[what] ?? 0) + 1;
}

/**
 * What searching a decor piece turns up at this depth (null if it can't be searched). `wasLocked`:
 * a chest whose lock was opened (it holds more); `stash`: the grade of a key hidden in it for a
 * locked door (locks.js), which is always found.
 */
export function rollSearch(piece, depth = 1, random = Math.random, { wasLocked = false, stash = null } = {}) {
    const spot = SEARCHABLE[piece];
    if (!spot) return null;
    const table = TABLES[wasLocked ? 'lockedTreasure' : spot.table];
    const find = emptyFind();
    for (let n = 0; n < table.rolls; n++) addOutcome(find, drawFrom(table.entries, random), depth, random);
    if (stash && KEYS[stash]) addOutcome(find, KEYS[stash], depth, random);
    return find;
}

/**
 * What a slain monster's body holds: its coin (`money`, plus anything it stole) and potion from
 * combat.js rollLoot, and maybe an odd personal effect.
 */
export function rollRemains(loot, depth = 1, random = Math.random) {
    const find = emptyFind();
    find.money = loot.money;
    if (loot.potion) addOutcome(find, 'potion', depth, random);
    addOutcome(find, drawFrom(TABLES.remains.entries, random), depth, random);
    return find;
}

export function isEmptyFind(find) {
    return !find.money && !find.caltrops && !find.snares && !Object.keys(find.potions).length && !Object.keys(find.goods).length;
}

/**
 * Puts a find in the hero's pack (money already scaled by any purse bonus) and slots new usable
 * kinds into empty hot list slots. Returns the ids gained, as [{ id, count }].
 */
export function takeFind(hero, find) {
    const gained = [];
    hero.money += find.money;
    for (const [type, count] of Object.entries(find.potions)) {
        addPotion(hero, type, count);
        gained.push({ id: `potion:${type}`, count });
    }
    for (const [key, count] of Object.entries(find.goods)) {
        addGood(hero, key, count);
        gained.push({ id: `bag:${key}`, count });
    }
    if (find.caltrops) {
        hero.caltrops = (hero.caltrops ?? 0) + find.caltrops;
        gained.push({ id: 'tool:caltrops', count: find.caltrops });
    }
    if (find.snares) {
        hero.snares = (hero.snares ?? 0) + find.snares;
        gained.push({ id: 'tool:rope', count: find.snares });
    }
    for (const { id } of gained) autoSlot(hero, id);
    return gained;
}
