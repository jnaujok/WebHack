// Pure shop rules: what the merchant offers a DragonSpawn hero, and what each purchase does.
// `hero` is the character from character.js ({ money, scores, skills, armor, light, potions, ... }).
import {
    SKILLS,
    ARMORS,
    LIGHTS,
    HEALING_DRAUGHT,
    CALTROPS_BAG,
    ROPE,
    trainingCost,
    scoreShortfall,
    missingPrerequisites,
    skillState,
    skillSlots,
    slotsUsed,
    formatMoney,
    weaponOf,
    armorRank,
    hardeningPrice,
    MAX_ARMOR_ENCHANT,
} from './character.js';
import { POTIONS, potionCount, addPotion } from './potions.js';
import { ITEMS, MAX_ENCHANT } from './loot.js';
import { WEAPONS, COIN } from './character.js';
import { garbageValue, sellGarbage } from './inventory.js';

// The market's stalls (see market.js) and which offers each one makes; the Training Guild teaches.
const STALL_OF = (id) => {
    if (id === 'draught' || id.startsWith('potion-')) return 'apothecary';
    if (id === 'armor' || id === 'harden') return 'armorer';
    if (id === 'sharpen' || id.startsWith('weapon-')) return 'weaponsmith';
    if (id === 'caltrops' || id === 'rope') return 'trapper';
    if (id === 'light' || id.startsWith('clothing-')) return 'clothier';
    if (id.startsWith('train-')) return 'guild';
    return 'all';
};

// Clothing with a little magic in it, sold by the clothier: items from the loot table.
const CLOTHING = ['socks', 'ring', 'hood', 'earplugs', 'cape', 'vest', 'wick'];
const CLOTHING_PRICE = [3, 8, 20, 50, 120].map((ssp) => ssp * COIN.SSP); // by item tier

/** The key that buys the offer at `index` in a shop list: 1-9, then letters (never E: E leaves). */
export const OFFER_KEYS = [...'123456789ABCDFGHIJKLMNOPQRSTUVWXYZ'];
export function offerKey(index) {
    return OFFER_KEYS[index] ?? null;
}
export function offerIndex(key) {
    const index = OFFER_KEYS.indexOf(key.toUpperCase());
    return index >= 0 ? index : null;
}

/**
 * A travelling merchant only carries so much: armor up to two grades better per depth level
 * (studded leather at depth 1). The book leaves stock to the GM; this keeps a wealthy starting
 * character from buying full plate on the first floor.
 */
export function bestArmorInStock(depth) {
    return Math.min(ARMORS.length - 1, depth * 2);
}

/**
 * The merchant's offers for this hero right now (at this dungeon depth). Each offer is
 * { id, name, description, price, available, reason, buy(hero) -> message }.
 */
export function shopOffers(hero, depth = 1, stall = 'all') {
    const offers = [];
    const affordable = (price) => hero.money >= price;

    // The weaponsmith: sharpening (+1 to hit and damage), and other weapons to swap to.
    if ((hero.enchant ?? 0) < MAX_ENCHANT) {
        const price = Math.round((1 + (hero.enchant ?? 0)) * 1.5 * COIN.SSP);
        offers.push({
            id: 'sharpen',
            name: `Weapon sharpening +${(hero.enchant ?? 0) + 1}`,
            description: `Hone and enchant your weapon: +1 to hit and damage (up to +${MAX_ENCHANT}). The smith reworks it into any weapon you buy later.`,
            price,
            available: affordable(price),
            reason: 'Not enough money',
            buy: (h) => {
                h.enchant = (h.enchant ?? 0) + 1;
                return `The smith hones your weapon to a wicked edge (+${h.enchant}).`;
            },
        });
    }
    for (const [key, weapon] of Object.entries(WEAPONS)) {
        if (key === hero.weapon) continue;
        offers.push({
            id: `weapon-${key}`,
            name: `${weapon.name} (1d${weapon.sides})`,
            description: `Trade in your ${WEAPONS[hero.weapon ?? 'longSword'].name.toLowerCase()} for a ${weapon.name.toLowerCase()}. It uses the ${SKILLS[weapon.skill].name} skill (yours: ${skillState(hero, weapon.skill).level}); the Training Guild teaches it.`,
            price: weapon.price,
            available: affordable(weapon.price),
            reason: 'Not enough money',
            buy: (h) => {
                h.weapon = key;
                return `You now carry a ${weapon.name.toLowerCase()}.`;
            },
        });
    }

    // The clothier: magical clothing from the loot table, better pieces deeper down.
    for (const key of CLOTHING) {
        const item = ITEMS[key];
        if ((hero.items ?? []).includes(key) || item.tier > Math.floor((depth + 1) / 2)) continue;
        const price = CLOTHING_PRICE[item.tier];
        offers.push({
            id: `clothing-${key}`,
            name: item.name,
            description: item.text,
            price,
            available: affordable(price),
            reason: 'Not enough money',
            buy: (h) => {
                h.items = [...(h.items ?? []), key];
                return `You buy the ${item.name}. It fits, more or less.`;
            },
        });
    }

    offers.push({
        id: 'draught',
        name: HEALING_DRAUGHT.name,
        description: `Restores 1d${HEALING_DRAUGHT.heal[0]}+${HEALING_DRAUGHT.heal[1]} health when drunk (Q).`,
        price: HEALING_DRAUGHT.price,
        available: affordable(HEALING_DRAUGHT.price),
        reason: 'Not enough money',
        buy: (h) => {
            h.potions++;
            return 'You buy a healing draught.';
        },
    });

    // The other potions, each from the floor the merchant starts carrying it.
    for (const [type, potion] of Object.entries(POTIONS)) {
        if (type === 'healing' || (potion.minDepth ?? 1) > depth) continue;
        offers.push({
            id: `potion-${type}`,
            name: potion.name,
            description: `${potion.text} (Drink it from the hot list or the inventory, I. You carry ${potionCount(hero, type)}.)`,
            price: potion.price,
            available: affordable(potion.price),
            reason: 'Not enough money',
            buy: (h) => {
                addPotion(h, type);
                return `You buy ${/^[aeiou]/i.test(potion.name) ? 'an' : 'a'} ${potion.name.toLowerCase()}.`;
            },
        });
    }

    // Armor hardening: a magical oil, +1 armor rank each time, on whatever armor you wear.
    if ((hero.armorEnchant ?? 0) < MAX_ARMOR_ENCHANT) {
        const price = hardeningPrice(hero);
        offers.push({
            id: 'harden',
            name: `Armor hardening +${(hero.armorEnchant ?? 0) + 1}`,
            description: `A magical oil worked into your armor: armor rank ${armorRank(hero)} → ${armorRank(hero) + 1}. Stays with you when you change armor. (Up to +${MAX_ARMOR_ENCHANT}.)`,
            price,
            available: affordable(price),
            reason: 'Not enough money',
            buy: (h) => {
                h.armorEnchant = (h.armorEnchant ?? 0) + 1;
                return `The merchant rubs a foul-smelling oil into your armor. It hardens to rank ${armorRank(h)}.`;
            },
        });
    }

    const nextArmor = ARMORS[hero.armor + 1];
    if (nextArmor) {
        offers.push({
            id: 'armor',
            name: nextArmor.name,
            description: `Armor rank ${ARMORS[hero.armor].rank} → ${nextArmor.rank}: stops that much damage from every blow.`,
            price: nextArmor.price,
            available: affordable(nextArmor.price) && hero.armor + 1 <= bestArmorInStock(depth),
            reason: hero.armor + 1 > bestArmorInStock(depth) ? 'Not in stock at this depth — look again further down' : 'Not enough money',
            buy: (h) => {
                h.armor++;
                return `You strap on ${nextArmor.name.toLowerCase()} (armor rank ${nextArmor.rank}).`;
            },
        });
    }

    const nextLight = LIGHTS[hero.light + 1];
    if (nextLight) {
        offers.push({
            id: 'light',
            name: nextLight.name,
            description: `Light reaches ${LIGHTS[hero.light].radius} → ${nextLight.radius} squares.`,
            price: nextLight.price,
            available: affordable(nextLight.price),
            reason: 'Not enough money',
            buy: (h) => {
                h.light++;
                return `You light a new ${nextLight.name.split(',')[0].toLowerCase()}.`;
            },
        });
    }

    offers.push({
        id: 'caltrops',
        name: CALTROPS_BAG.name,
        description: `${CALTROPS_BAG.count} caltrops to hurl at foes (F). Better with the Caltrops skill. You carry ${hero.caltrops ?? 0}.`,
        price: CALTROPS_BAG.price,
        available: affordable(CALTROPS_BAG.price),
        reason: 'Not enough money',
        buy: (h) => {
            h.caltrops = (h.caltrops ?? 0) + CALTROPS_BAG.count;
            return `You buy a bag of ${CALTROPS_BAG.count} caltrops.`;
        },
    });
    {
        const trained = skillState(hero, 'trapLaying').level > 0;
        offers.push({
            id: 'rope',
            name: ROPE.name,
            description: trained
                ? `Enough rope for ${ROPE.snares} traps (T). You have material for ${hero.snares ?? 0}.`
                : `Enough rope for ${ROPE.snares} snares, once you know Trap Laying (the Training Guild teaches it).`,
            price: ROPE.price,
            available: affordable(ROPE.price),
            reason: 'Not enough money',
            buy: (h) => {
                h.snares = (h.snares ?? 0) + ROPE.snares;
                return `You buy fifty feet of rope (${ROPE.snares} traps).`;
            },
        });
    }

    // Skills: learning a new one (level 1) costs skill slots; raising one needs readiness (by use).
    // Learning needs the skill's prerequisites; raising costs more when the scores fall short of them.
    const freeSlots = skillSlots(hero.scores) - slotsUsed(hero);
    // Weapon skills are only taught for the weapon the hero carries.
    const weaponSkills = new Set(['longSword', ...Object.keys(SKILLS).filter((k) => SKILLS[k].weaponSkill)]);
    for (const [key, skill] of Object.entries(SKILLS)) {
        const state = skillState(hero, key);
        const target = state.level + 1;
        if (target > skill.maxLevel) continue;
        if (weaponSkills.has(key) && state.level === 0 && weaponOf(hero).skill !== key) continue;
        const learning = state.level === 0;
        const missing = missingPrerequisites(skill, target, hero.scores, hero);
        const price = trainingCost(skill, target, learning ? 0 : scoreShortfall(skill, target, hero.scores));
        let reason = null;
        if (learning && freeSlots < skill.slots) reason = `Needs ${skill.slots} free skill slots (you have ${freeSlots})`;
        else if (!learning && !state.ready) reason = `Not ready — keep practising (${state.checks} uses so far)`;
        else if (learning && missing.length) reason = `Requires ${missing.join(', ')}`;
        else if (!affordable(price)) reason = 'Not enough money';
        const months = skill.monthsPerLevel * target;
        const study = months < 1 ? `${Math.round(months * 4)} weeks` : `${months} months`;
        offers.push({
            id: `train-${key}`,
            name: learning ? `Learn ${skill.short}` : `Train ${skill.short} to level ${target}`,
            description: learning
                ? `${skill.summary ?? skill.name} (${skill.slots} skill slot${skill.slots > 1 ? 's' : ''}, ${study} of instruction.)`
                : `${study} of instruction in ${skill.name}.${missing.length ? ` Dearer for you: it suits ${missing.join(', ')}.` : ''}`,
            price,
            available: reason === null,
            reason,
            training: key,
            buy: (h) => {
                h.skills[key] = { level: target, checks: 0, ready: false };
                return learning ? `You learn ${skill.name}!` : `Your ${skill.short} skill rises to level ${target}!`;
            },
        });
    }
    for (const offer of offers) offer.stall = STALL_OF(offer.id);
    return stall === 'all' ? offers : offers.filter((offer) => offer.stall === stall);
}

/**
 * Any merchant buys the hero's Worthless Garbage (inventory.js), all of it at once, for a pittance:
 * an offer like the others but with `sale` (coin in) instead of a price. Null when there is none.
 */
export function garbageOffer(hero) {
    const { value, count } = garbageValue(hero);
    if (!count) return null;
    return {
        id: 'sell-garbage',
        name: `Sell your garbage (${count} piece${count > 1 ? 's' : ''})`,
        description: value
            ? 'The merchant pinches each piece between two fingers, sighs, and makes an offer that is frankly an insult. To the garbage.'
            : 'The merchant will take it off your hands for nothing, as a public service.',
        price: 0,
        sale: value,
        available: true,
        stall: 'any',
        buy: (h) => {
            const got = sellGarbage(h);
            return got ? `You sell your garbage for ${formatMoney(got)}.` : 'The merchant takes your garbage away. You feel lighter, if no richer.';
        },
    };
}

/** Buys an offer if possible; returns the message, or null if it couldn't be bought. */
export function buyOffer(offer, hero) {
    if (!offer.available || hero.money < offer.price) return null;
    hero.money -= offer.price;
    return offer.buy(hero);
}

export { formatMoney };
