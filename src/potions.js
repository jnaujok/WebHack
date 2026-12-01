// Potions. The healing draught is drunk with Q; any of them from the hot list (inventory.js, whose
// default slots follow each potion's `key` here) or the inventory page. Pure rules, so
// they can be tested in Node; the game (app.js) applies the timed effects.
//
// DragonSpawn fixes a character's health for life (1d12 + 6 + the stamina bonus). The Potion of
// Vigor and the Draught of the Ox are this game's magical exception: the only way to raise it.
// staminaHealthBonus is only used inside functions: character.js and this module import each
// other (through loot.js), so nothing from it may be used while the modules are still loading.
import { staminaHealthBonus } from './character.js';

const COIN = { SBP: 10, SSP: 500 }; // copper pieces, as in character.js's COIN

// `key` is the keyboard key that drinks it. `seconds`: how long a timed effect lasts.
// `minDepth`: the merchant stocks it from this floor. `glow`: the colour it glows on the floor
// (and its colour on the parchment map). `model`: a Fantasy Props bottle, at its real size.
export const POTIONS = {
    healing: {
        name: 'Healing draught', key: 'Q', price: 5 * COIN.SBP, glow: 0xff3020, model: 'fantasy-props/Potion_2.gltf',
        text: 'Restores 1d6+2 health.',
    },
    antidote: {
        name: 'Antidote', key: '1', price: 8 * COIN.SBP, glow: 0x40e060, model: 'fantasy-props/Potion_1.gltf', seconds: 60,
        text: 'Cures poison, and keeps venom out of you for a minute.',
    },
    tonic: {
        name: 'Restorative tonic', key: '2', price: 10 * COIN.SBP, glow: 0x40c0ff, model: 'fantasy-props/SmallBottle.gltf',
        text: 'Washes away all fatigue at once: cast again straight away.',
    },
    stoneskin: {
        name: 'Stoneskin elixir', key: '3', price: 25 * COIN.SBP, glow: 0xb0b0b8, model: 'fantasy-props/Potion_4.gltf', seconds: 45, armor: 5,
        text: '+5 armor rank for 45 seconds. Your skin goes grey and gravelly. It wears off. Mostly.',
    },
    freeAction: {
        name: 'Potion of free action', key: '4', price: 30 * COIN.SBP, glow: 0xffe040, model: 'fantasy-props/Potion_1.gltf', seconds: 45, minDepth: 2,
        text: 'For 45 seconds nothing can paralyse, stun or hold you.',
    },
    fireWard: {
        name: 'Fire resistance potion', key: '5', price: 20 * COIN.SBP, glow: 0xff8020, model: 'fantasy-props/Potion_4.gltf', seconds: 60, minDepth: 3,
        text: 'Halves fire damage for a minute (after any Fire skill protection).',
    },
    vigor: {
        name: 'Potion of vigor', key: '6', price: 2 * COIN.SSP, glow: 0xff40c0, model: 'fantasy-props/Potion_2.gltf', minDepth: 2, maxHealth: 2,
        text: 'Permanently raises your maximum health by 2 (and heals those 2).',
    },
    ox: {
        name: 'Draught of the ox', key: '7', price: 4 * COIN.SSP, glow: 0xd09040, model: 'fantasy-props/SmallBottle.gltf', minDepth: 4,
        text: 'Permanently raises your Stamina by 1 (up to 25), with whatever health the higher score brings.',
    },
};

export const POTION_MODEL_PATHS = [...new Set(Object.values(POTIONS).map((p) => p.model))];
export const MAX_STAMINA = 25; // above the human natural maximum (20): only magic gets you there

/** The potion type whose key was pressed ('1'..'7'), or null. */
export function potionForKey(key) {
    return Object.keys(POTIONS).find((type) => POTIONS[type].key === key && type !== 'healing') ?? null;
}

/** How many of a potion type the hero carries (healing draughts are hero.potions). */
export function potionCount(hero, type) {
    return type === 'healing' ? hero.potions : (hero.flasks?.[type] ?? 0);
}

export function addPotion(hero, type, count = 1) {
    if (type === 'healing') hero.potions += count;
    else (hero.flasks ??= {})[type] = (hero.flasks[type] ?? 0) + count;
}

export function removePotion(hero, type) {
    if (potionCount(hero, type) <= 0) return false;
    if (type === 'healing') hero.potions--;
    else hero.flasks[type]--;
    return true;
}

/** Permanent effects: Vigor (+2 maximum health) and the Ox (+1 Stamina). Returns a message. */
export function drinkPermanent(hero, type) {
    if (type === 'vigor') {
        hero.maxHealth += POTIONS.vigor.maxHealth;
        hero.health += POTIONS.vigor.maxHealth;
        return `Warmth floods your limbs. Your maximum health rises to ${hero.maxHealth}.`;
    }
    if (type === 'ox') {
        if (hero.scores.stamina >= MAX_STAMINA) return 'You feel no stronger. There is only so much ox a person can hold.';
        const before = staminaHealthBonus(hero.scores.stamina);
        hero.scores.stamina++;
        const gained = staminaHealthBonus(hero.scores.stamina) - before;
        hero.maxHealth += gained;
        hero.health += gained;
        return gained
            ? `Your Stamina rises to ${hero.scores.stamina}, and your maximum health to ${hero.maxHealth}.`
            : `Your Stamina rises to ${hero.scores.stamina}. (Another point or two and your health will follow.)`;
    }
    return null;
}

/** A random potion type for loot and drops: mostly the common ones, rarely the permanent ones. */
export function randomPotionType(depth, random = Math.random) {
    const table = [
        ['healing', 50], ['antidote', 12], ['tonic', 10], ['stoneskin', 7], ['freeAction', 6], ['fireWard', 6],
        ['vigor', depth >= 2 ? 6 : 0], ['ox', depth >= 4 ? 3 : 0],
    ];
    let roll = random() * table.reduce((sum, [, w]) => sum + w, 0);
    for (const [type, weight] of table) {
        roll -= weight;
        if (roll < 0) return type;
    }
    return 'healing';
}
