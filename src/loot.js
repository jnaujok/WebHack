// Loot boxes and the special items in them. Pure rules (no three.js / DOM), so they can be tested
// in Node. Boxes come in six quality tiers and many themed types; achievements award them, and
// they can only be opened in a safe room. All names and descriptions here are this game's own.

export const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Legendary', 'Celestial'];
export const TIER_COLORS = ['#c08850', '#c8ccd4', '#f0c850', '#9fe8f0', '#e080ff', '#ffffff'];

// Special items. `effects` are summed over everything the hero carries (see itemBonus):
//   dodge, toHit, damage, armor (rank), light (squares), regenDelay (seconds sooner),
//   goldPercent, fatigueDiscount, thorns (damage back to attackers), stealth (squares monsters
//   notice you from less), stunImmune, unholyDamage, startPotions (each new level), revive (once),
//   maxHealth (added to maximum health when the item is gained: magic, the one thing that can
//   raise DragonSpawn's lifelong health).
import { MAX_ARMOR_ENCHANT } from './character.js';
import { randomPotionType } from './potions.js';
export const ITEMS = {
    socks: { name: 'Lucky Socks (Unwashed)', tier: 0, effects: { toHit: 1 }, text: '+1 to hit. Nobody will stand close enough to argue.' },
    ring: { name: 'Ring of Mild Inconvenience Avoidance', tier: 0, effects: { dodge: 1 }, text: '+1 Dodge. Mostly against stubbed toes, but it counts.' },
    knuckles: { name: 'Brass Knuckles of Emphasis', tier: 0, effects: { damage: 1 }, text: '+1 damage. Every blow now comes with an exclamation mark.' },
    pouch: { name: 'Coin Purse With Ambitions', tier: 0, effects: { goldPercent: 20 }, text: '+20% coin picked up. It is saving for a bigger purse.' },
    wick: { name: 'Extra-Long Wick', tier: 1, effects: { light: 0.5 }, text: 'Your light reaches half a square further. Compensating for something?' },
    plaster: { name: 'Self-Applying Sticking Plaster', tier: 1, effects: { regenDelay: 2 }, text: 'You start recovering 2 seconds sooner after a hit. It applies itself, judgmentally.' },
    hood: { name: 'Hood of Plausible Deniability', tier: 1, effects: { stealth: 2 }, text: 'Monsters notice you 2 squares later. "Who, me?"' },
    earplugs: { name: 'Enchanted Earplugs', tier: 1, effects: { stunImmune: 1 }, text: 'Massive blows no longer stagger you. You can no longer hear the audience boo, either.' },
    battery: { name: 'Mana Battery (Mostly Charged)', tier: 2, effects: { fatigueDiscount: 2 }, text: 'Spells and prayers cost 2 less fatigue. Do not lick the terminals.' },
    thornRing: { name: 'Toe Ring of Petty Retribution', tier: 2, effects: { thorns: 2 }, text: 'Anything that hits you takes 2 damage. Spite, made jewellery.' },
    vest: { name: 'Padded Undershirt of Reassurance', tier: 2, effects: { armor: 2 }, text: '+2 armor rank. Smells faintly of a grandmother\'s cupboard.' },
    flask: { name: 'Hip Flask of Refills (Probably Safe)', tier: 2, effects: { startPotions: 1 }, text: 'A free healing draught on every new floor. Don\'t ask where it comes from.' },
    holyWater: { name: 'Holy Water Super Soaker', tier: 3, effects: { unholyDamage: 3 }, text: '+3 damage against the undead and fiends. Squirt responsibly.' },
    lantern: { name: 'Lantern of Overcompensation', tier: 3, effects: { light: 1.5 }, text: 'Your light reaches 1.5 squares further. The dark is now, frankly, embarrassed.' },
    cape: { name: 'Cape of Dramatic Swishing', tier: 3, effects: { dodge: 3 }, text: '+3 Dodge. Mostly by confusing everyone with all the swishing.' },
    goggles: { name: 'Bifocals of Critical Weakness', tier: 4, effects: { toHit: 3, damage: 2 }, text: '+3 to hit and +2 damage. Now you can see exactly where it hurts.' },
    pendant: { name: 'Pendant of One More Try', tier: 4, effects: { revive: 1 }, text: 'The first time you would die, you don\'t. The pendant crumbles, sighing.' },
    heartstone: { name: 'Heartstone Pendant', tier: 1, effects: { maxHealth: 4 }, text: '+4 maximum health. It beats, faintly. Try not to think about whose it was.' },
    girdle: { name: 'Girdle of Unreasonable Sturdiness', tier: 2, effects: { maxHealth: 8 }, text: '+8 maximum health. Also holds your trousers up, which is a bonus.' },
    mithril: { name: 'Mithril Undershirt (Slightly Used)', tier: 3, effects: { armor: 4 }, text: '+4 armor rank. Previous owner\'s name stitched inside. Don\'t look it up.' },
    trollHeart: { name: 'Troll-Heart Amulet', tier: 4, effects: { maxHealth: 15 }, text: '+15 maximum health. It is still regenerating. So, a little, are you.' },
    dragonscale: { name: 'Dragonscale Patchwork Vest', tier: 4, effects: { armor: 6 }, text: '+6 armor rank. Made of at least three different dragons. None of them consented.' },
    crown: { name: 'Paper Crown of Inexplicable Authority', tier: 5, effects: { dodge: 2, toHit: 2, damage: 2, armor: 2 }, text: '+2 to nearly everything. It is a paper crown. Nobody understands why it works.' },
};

// Box types: which item pool they draw from, and what else is inside.
export const BOX_TYPES = {
    adventurer: { name: 'Adventurer', pool: Object.keys(ITEMS), extras: ['money', 'potions'] },
    weapon: { name: 'Weapon', pool: ['knuckles', 'socks', 'goggles', 'holyWater'], extras: ['enchant'] },
    apparel: { name: 'Apparel', pool: ['ring', 'hood', 'vest', 'cape', 'earplugs', 'mithril', 'dragonscale'], extras: ['armor'] },
    trinket: { name: 'Trinket', pool: ['pouch', 'wick', 'plaster', 'battery', 'thornRing', 'flask', 'lantern', 'pendant', 'heartstone', 'girdle', 'trollHeart', 'crown'], extras: ['money'] },
    apothecary: { name: 'Apothecary', pool: ['heartstone', 'girdle', 'plaster', 'flask', 'trollHeart'], extras: ['potions', 'potions'] },
    goblin: { name: 'Goblin', pool: ['pouch', 'socks', 'knuckles', 'hood'], extras: ['money', 'caltrops'] },
    bone: { name: 'Bone', pool: ['holyWater', 'ring', 'vest', 'plaster', 'heartstone'], extras: ['potions'] },
    slime: { name: 'Slime', pool: ['plaster', 'flask', 'earplugs'], extras: ['potions'] },
    fiend: { name: 'Fiend', pool: ['holyWater', 'thornRing', 'battery', 'pendant'], extras: ['money'] },
    troll: { name: 'Troll Slayer', pool: Object.keys(ITEMS), extras: ['money', 'potions', 'enchant', 'armor'] },
    boss: { name: 'Boss', pool: Object.keys(ITEMS), extras: ['money', 'potions', 'enchant', 'armor'] },
    spendthrift: { name: 'Spendthrift', pool: ['pouch', 'flask'], extras: ['money'] },
    sympathy: { name: 'Sympathy', pool: ['plaster', 'pendant', 'flask', 'earplugs', 'heartstone', 'girdle'], extras: ['potions'] },
};

export const MAX_ENCHANT = 5;

const pick = (list, random) => list[Math.floor(random() * list.length)];

export function boxName({ type, tier }) {
    return `${TIERS[tier]} ${BOX_TYPES[type].name} Box`;
}

/**
 * Rolls what is in a box (money in copper pieces). Better tiers hold more and roll better
 * items: the item drawn is from the box's pool, at most one tier above the box's own.
 * Items the hero already owns are swapped for something else (or coin, if nothing is left).
 */
export function rollBox({ type, tier }, owned = [], random = Math.random, depth = 1) {
    const box = BOX_TYPES[type];
    const contents = { money: 0, potions: 0, potionTypes: {}, caltrops: 0, enchant: 0, armor: 0, items: [] };
    const scale = [1, 3, 8, 20, 50, 120][tier];
    for (const extra of box.extras) {
        if (extra === 'money') contents.money += Math.round(scale * (20 + random() * 40));
        if (extra === 'potions') {
            // A mix of potion types; better boxes reach the deeper, rarer brews sooner.
            for (let n = 0; n < 1 + Math.floor(tier / 2); n++) {
                const kind = randomPotionType(depth + tier, random);
                contents.potionTypes[kind] = (contents.potionTypes[kind] ?? 0) + 1;
                contents.potions++;
            }
        }
        if (extra === 'caltrops') contents.caltrops += 5 * (1 + tier);
        if (extra === 'enchant') contents.enchant += tier >= 2 ? 2 : 1;
        if (extra === 'armor') contents.armor += tier >= 3 ? 2 : 1;
    }
    // Bronze boxes only sometimes hold an item; Gold and better always do; Celestial holds two.
    const itemChance = [0.4, 0.7, 1, 1, 1, 1][tier];
    const count = tier === 5 ? 2 : random() < itemChance ? 1 : 0;
    const taken = new Set(owned);
    for (let n = 0; n < count; n++) {
        const choices = box.pool.filter((key) => !taken.has(key) && ITEMS[key].tier <= tier + 1);
        if (!choices.length) {
            contents.money += scale * 50; // compensation, grudgingly given
            continue;
        }
        // Lean towards the best items the tier allows.
        choices.sort((a, b) => ITEMS[b].tier - ITEMS[a].tier);
        const key = random() < 0.5 ? choices[0] : pick(choices, random);
        taken.add(key);
        contents.items.push(key);
    }
    return contents;
}

/**
 * Adds a box's contents to the hero. `maxArmor` caps armor upgrades (the last armor index); past
 * that, upgrades harden the armor instead. Potions come as { type: count } in contents.potionTypes
 * when given (else they are healing draughts). Items that add maximum health add it now.
 */
export function applyBox(hero, contents, maxArmor) {
    hero.money += contents.money;
    if (contents.potionTypes) {
        hero.flasks ??= {};
        for (const [type, count] of Object.entries(contents.potionTypes)) {
            if (type === 'healing') hero.potions += count;
            else hero.flasks[type] = (hero.flasks[type] ?? 0) + count;
        }
    } else {
        hero.potions += contents.potions;
    }
    hero.caltrops = (hero.caltrops ?? 0) + contents.caltrops;
    hero.enchant = Math.min(MAX_ENCHANT, (hero.enchant ?? 0) + contents.enchant);
    const upgrade = Math.min(contents.armor, maxArmor - hero.armor);
    hero.armor += upgrade;
    contents.hardened = Math.min(contents.armor - upgrade, MAX_ARMOR_ENCHANT - (hero.armorEnchant ?? 0));
    hero.armorEnchant = (hero.armorEnchant ?? 0) + contents.hardened;
    for (const key of contents.items) {
        const extra = ITEMS[key].effects.maxHealth ?? 0;
        hero.maxHealth += extra;
        hero.health += extra;
    }
    hero.items = [...(hero.items ?? []), ...contents.items];
    return hero;
}

/** The sum of one effect over all the special items a hero carries. */
export function itemBonus(hero, effect) {
    return (hero.items ?? []).reduce((sum, key) => sum + (ITEMS[key]?.effects[effect] ?? 0), 0);
}

/** Uses up the hero's revive item, if any (returns its name, or null). */
export function useRevive(hero) {
    const index = (hero.items ?? []).findIndex((key) => ITEMS[key]?.effects.revive);
    if (index < 0) return null;
    const [key] = hero.items.splice(index, 1);
    return ITEMS[key].name;
}
