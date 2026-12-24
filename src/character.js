// DragonSpawn character rules, from "The Game Player's Guidebook" by Jeffrey R. Naujok.
// Pure functions and tables (no three.js / DOM), so they can be tested in Node.
//
// Adapted for a real-time game: the book's rules are followed where they apply to a lone human
// warrior with a long sword (ability scores, health, dodge, armor rank, skill bonuses, skill
// advancement by use, training costs, coinage). Where the book is turn-based or silent (attack
// speed, potions), the adaptation is noted in comments.
import { itemBonus } from './loot.js';

// ---- Ability scores (Chapter 1) ----

// Each score costs `divisor` Additional Points per +1 ("Ability Scores" table).
export const ABILITIES = [
    { key: 'brawn', name: 'Brawn', category: 'physical', divisor: 2 },
    { key: 'stamina', name: 'Stamina', category: 'physical', divisor: 2 },
    { key: 'agility', name: 'Agility', category: 'physical', divisor: 2 },
    { key: 'manualDexterity', name: 'Manual Dexterity', category: 'physical', divisor: 2 },
    { key: 'knowledge', name: 'Knowledge', category: 'mental', divisor: 2 },
    { key: 'thought', name: 'Thought', category: 'mental', divisor: 3 },
    { key: 'wisdom', name: 'Wisdom', category: 'mental', divisor: 2 },
    { key: 'willpower', name: 'Willpower', category: 'mental', divisor: 3 },
    { key: 'beauty', name: 'Beauty', category: 'social', divisor: 2 },
    { key: 'leadership', name: 'Leadership', category: 'social', divisor: 3 },
    { key: 'socialization', name: 'Socialization', category: 'social', divisor: 2 },
    { key: 'character', name: 'Character', category: 'social', divisor: 3 },
];
export const HUMAN_NATURAL_MAX = 20;

// Brawn: bonus to damage.
export function brawnDamageBonus(brawn) {
    const table = { 1: -10, 2: -8, 3: -6, 4: -4, 5: -2, 6: -1 };
    if (brawn <= 6) return table[Math.max(1, brawn)];
    if (brawn <= 12) return 0;
    if (brawn <= 20) return brawn - 12; // 13: +1 ... 20: +8
    return 8 + (brawn - 20) * 2; // 21: +10, 22: +12 ...
}

// Stamina: bonus to health.
export function staminaHealthBonus(stamina) {
    const table = { 1: -8, 2: -6, 3: -4, 4: -3, 5: -2, 6: -1 };
    if (stamina <= 6) return table[Math.max(1, stamina)];
    if (stamina <= 12) return 0;
    if (stamina <= 20) return stamina - 12;
    return 8 + (stamina - 20) * 2;
}

// Agility: bonus to Dodge and initiative.
export function agilityBonus(agility) {
    const table = { 1: -10, 2: -8, 3: -6, 4: -4, 5: -2, 6: -1 };
    if (agility <= 6) return table[Math.max(1, agility)];
    if (agility <= 12) return 0;
    if (agility <= 18) return agility - 12; // 13: +1 ... 18: +6
    return { 19: 8, 20: 10, 21: 12, 22: 14 }[agility] ?? 14 + (agility - 22) * 2;
}

// Thought: first-round initiative adjustment.
export function thoughtInitiativeBonus(thought) {
    const table = { 1: -10, 2: -8, 3: -6, 4: -5, 5: -4, 6: -3, 7: -2, 8: -1, 9: 0, 10: 0, 11: 0, 12: 1, 13: 1 };
    if (thought <= 13) return table[Math.max(1, thought)];
    if (thought <= 20) return thought - 12; // 14: +2 ... 20: +8
    return 8 + (thought - 20) * 2;
}

const d = (sides, random) => 1 + Math.floor(random() * sides);

/** Additional Points: 1d100, rolling again and adding while the roll is a double (11, 22, ...). */
export function rollAdditionalPoints(random = Math.random) {
    let total = 0;
    for (let rolls = 0; rolls < 10; rolls++) {
        const roll = d(100, random);
        total += roll;
        const isDouble = roll < 100 && roll % 11 === 0;
        if (!isDouble) break;
    }
    return total;
}

// Social class and starting money from the Additional Points ("Starting Money" table).
export function socialClass(additionalPoints) {
    if (additionalPoints < 10) return { name: 'Poor', money: (r) => d(10, r) * COIN.SBrP };
    if (additionalPoints < 20) return { name: 'Lower Class', money: (r) => (d(10, r) + 8) * COIN.SBrP };
    if (additionalPoints < 50) return { name: 'Lower Middle Class', money: (r) => d(10, r) * COIN.SBP };
    if (additionalPoints < 80) return { name: 'Upper Middle Class', money: (r) => d(10, r) * COIN.SSP };
    if (additionalPoints < 95) return { name: 'Upper Class', money: (r) => [1, 2, 3, 4, 5].reduce((s) => s + d(10, r), 0) * COIN.SSP };
    return { name: 'High Class', money: (r) => d(10, r) * COIN.SGP };
}

// A warrior's priorities, for the "Warrior build" button: a sensible starting point the player can
// adjust. No more than half the points may go to any one category.
const WARRIOR_PRIORITY = {
    physical: ['agility', 'brawn', 'stamina', 'manualDexterity'],
    mental: ['thought', 'willpower', 'wisdom', 'knowledge'],
    social: ['character', 'leadership', 'socialization', 'beauty'],
};
// A mage needs Knowledge and Willpower (Magecraft) and Thought (Elemental Control - Fire).
const MAGE_PRIORITY = {
    physical: ['agility', 'manualDexterity', 'stamina', 'brawn'],
    mental: ['willpower', 'knowledge', 'thought', 'wisdom'],
    social: ['character', 'leadership', 'socialization', 'beauty'],
};
// A cleric needs Wisdom and Thought (Devotion: Prayer) and some Brawn for the war hammer.
const CLERIC_PRIORITY = {
    physical: ['brawn', 'agility', 'stamina', 'manualDexterity'],
    mental: ['wisdom', 'thought', 'willpower', 'knowledge'],
    social: ['character', 'leadership', 'socialization', 'beauty'],
};

// A rogue needs Manual Dexterity and Agility (Bladecraft, Trap Laying, Lock Picking) and Knowledge
// (Trap Laying).
const ROGUE_PRIORITY = {
    physical: ['manualDexterity', 'agility', 'stamina', 'brawn'],
    mental: ['knowledge', 'thought', 'willpower', 'wisdom'],
    social: ['character', 'socialization', 'leadership', 'beauty'],
};

/**
 * Spends Additional Points for a build: first raising scores to `targets` ({ score: value }, e.g.
 * a class skill's prerequisites) where the points allow, then round-robin by priority.
 */
export function distributePoints(base, points, priority = WARRIOR_PRIORITY, targets = {}) {
    const scores = { ...base };
    const capPerCategory = Math.floor(points / 2);
    let remaining = points;
    const spent = { physical: 0, mental: 0, social: 0 };
    for (const [key, target] of Object.entries(targets)) {
        const { divisor, category } = ABILITIES.find((a) => a.key === key);
        while (scores[key] < target && remaining >= divisor && spent[category] + divisor <= capPerCategory) {
            scores[key]++;
            remaining -= divisor;
            spent[category] += divisor;
        }
    }
    for (const category of ['physical', 'mental', 'social']) {
        let budget = Math.min(capPerCategory - spent[category], remaining);
        const keys = priority[category];
        let progress = true;
        // Round-robin, so every score in the category benefits, highest priority first.
        while (budget > 0 && progress) {
            progress = false;
            for (const key of keys) {
                const { divisor } = ABILITIES.find((a) => a.key === key);
                if (budget >= divisor && scores[key] < HUMAN_NATURAL_MAX) {
                    scores[key]++;
                    budget -= divisor;
                    remaining -= divisor;
                    progress = true;
                }
            }
        }
    }
    return scores;
}

const NAMES = {
    male: ['Rarg', 'Thorian', 'Pevrath', 'Garvan', 'Brannoc', 'Aldric', 'Kael', 'Torvin', 'Halvard', 'Dunstan', 'Evrik', 'Corwen'],
    female: ['Brenna', 'Isolde', 'Maren', 'Sigrid', 'Ysolt', 'Edda', 'Rowena', 'Kestrel', 'Alwen', 'Hild', 'Morwen', 'Tamsin'],
};

/** A hero is drawn in a male or a female body (only the model and the name differ). */
export const HERO_BODIES = ['male', 'female'];
// Each class's body before heroes came in both (its old one-body model fits that body).
const USUAL_BODY = { warrior: 'male', mage: 'female', cleric: 'male', rogue: 'female' };
export const defaultBody = (calling) => USUAL_BODY[calling] ?? 'male';

/** Gives a character a body and a new name to go with it. */
export function setBody(hero, body, random = Math.random) {
    hero.body = HERO_BODIES.includes(body) ? body : 'male';
    hero.name = NAMES[hero.body][Math.floor(random() * NAMES[hero.body].length)];
    return hero;
}

/**
 * Rolls a new human warrior: 1d6 + 6 for every score and the Additional Points (left for the
 * player to spend, see raiseScore / lowerScore), health of 1d12 + 6 (+ stamina bonus, fixed for
 * life once the adventure starts), and starting money by social class.
 */
export function rollCharacter(random = Math.random, calling = 'warrior', body = defaultBody(calling)) {
    const named = setBody({}, body, random); // the name is rolled first, as it always was
    const base = Object.fromEntries(ABILITIES.map((a) => [a.key, d(6, random) + 6]));
    const additionalPoints = rollAdditionalPoints(random);
    const klass = socialClass(additionalPoints);
    const hero = {
        ...named,
        base,
        scores: { ...base },
        additionalPoints,
        socialClass: klass.name,
        money: klass.money(random),
        healthRoll: d(12, random) + 6,
        skills: {},
        armor: 0, // index into ARMORS (soft leather)
        light: 0, // index into LIGHTS (simple torch)
        fatigue: FATIGUE.rested,
        casts: {}, // successful casts per spell (each one makes the next more reliable)
    };
    return setCalling(hero, calling);
}

/**
 * Chooses a character's starting path. DragonSpawn has no classes: a "class" here is only the
 * training and weapon a character starts with (and a matching way to spend the Additional
 * Points). Anything else can be learned later, by anyone.
 */
export function setCalling(hero, calling) {
    hero.calling = calling;
    hero.weapon = CALLINGS[calling].weapon;
    hero.caltrops = CALLINGS[calling].kit?.caltrops ?? 0; // the class's starting supplies
    hero.snares = CALLINGS[calling].kit?.snares ?? 0;
    hero.skills = Object.fromEntries(CALLINGS[calling].skills.map((key) => [key, { level: 0, checks: 0, ready: false }]));
    return applyScores(hero);
}

/**
 * Recomputes what depends on the ability scores at creation: maximum health (stamina bonus) and
 * the starting skills of the character's class, each at level 1 if the scores meet its level 1
 * prerequisites (in order, so Magecraft comes before the fire it is needed for).
 */
export function applyScores(hero) {
    hero.maxHealth = Math.max(1, hero.healthRoll + staminaHealthBonus(hero.scores.stamina));
    for (const key of CALLINGS[hero.calling ?? 'warrior'].skills) {
        hero.skills[key] ??= { level: 0, checks: 0, ready: false };
        hero.skills[key].level = 0;
        hero.skills[key].level = canLearn(hero, key, 1) ? 1 : 0;
    }
    return hero;
}

// ---- Spending Additional Points ----

const abilityOf = (key) => ABILITIES.find((a) => a.key === key);

/** Additional Points spent on one score (its increase times its divisor). */
export function pointsOn(hero, key) {
    return (hero.scores[key] - hero.base[key]) * abilityOf(key).divisor;
}

export function categorySpent(hero, category) {
    return ABILITIES.filter((a) => a.category === category).reduce((sum, a) => sum + pointsOn(hero, a.key), 0);
}

export function pointsSpent(hero) {
    return ABILITIES.reduce((sum, a) => sum + pointsOn(hero, a.key), 0);
}

export function pointsLeft(hero) {
    return hero.additionalPoints - pointsSpent(hero);
}

/** No more than half of the Additional Points may go to any one category. */
export function categoryCap(hero) {
    return Math.floor(hero.additionalPoints / 2);
}

/** Why a score can't be raised by one, or null if it can. */
export function raiseBlocker(hero, key) {
    const ability = abilityOf(key);
    if (hero.scores[key] >= HUMAN_NATURAL_MAX) return `${HUMAN_NATURAL_MAX} is the human natural maximum`;
    if (pointsLeft(hero) < ability.divisor) return `needs ${ability.divisor} points`;
    if (categorySpent(hero, ability.category) + ability.divisor > categoryCap(hero)) {
        return `at most half the points (${categoryCap(hero)}) may go to ${ability.category} scores`;
    }
    return null;
}

export function raiseScore(hero, key) {
    if (raiseBlocker(hero, key)) return false;
    hero.scores[key]++;
    applyScores(hero);
    return true;
}

/** Scores can be lowered back to (never below) their rolled value. */
export function lowerScore(hero, key) {
    if (hero.scores[key] <= hero.base[key]) return false;
    hero.scores[key]--;
    applyScores(hero);
    return true;
}

/** Replaces the current allocation with a sensible build for the character's class. */
export function applyClassBuild(hero) {
    const calling = CALLINGS[hero.calling ?? 'warrior'];
    // Aim first for the level 1 prerequisites of the class skills, in the order they are listed.
    const targets = {};
    for (const key of calling.skills) {
        for (const p of SKILLS[key].prerequisites) targets[p[0]] = Math.max(targets[p[0]] ?? 0, requirement(p, 1));
    }
    hero.scores = distributePoints(hero.base, hero.additionalPoints, calling.priority, targets);
    return applyScores(hero);
}
export const applyWarriorBuild = applyClassBuild;

export function clearPoints(hero) {
    hero.scores = { ...hero.base };
    return applyScores(hero);
}

/** Skill slots: the four mental scores added together, halved, rounded down. */
export function skillSlots(scores) {
    return Math.floor((scores.knowledge + scores.thought + scores.wisdom + scores.willpower) / 2);
}

// ---- Skills (Chapters 3, 4 and 7) ----

// prerequisites: [ability, base, per level]; the requirement for level L is base + perLevel*(L-1),
// fractions rounded up. table[L-1] gives the bonuses at level L.
export const SKILLS = {
    longSword: {
        name: 'Close Combat: Long Sword',
        short: 'Long Sword',
        maxLevel: 10,
        slots: 2,
        monthsPerLevel: 3,
        costMultiplier: 3,
        prerequisites: [['brawn', 7, 0.5], ['agility', 9, 1], ['manualDexterity', 7, 0.5]],
        // attack/damage bonus and parry bonus per level. (Levels 4-5 are unreadable in our copy
        // of the book; they are interpolated between 3 and 6.)
        attack: [1, 2, 3, 5, 7, 9, 11, 14, 17, 20],
        parry: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        use: 'every swing at a foe',
    },
    dodging: {
        name: 'Defense: Dodge',
        short: 'Dodging',
        maxLevel: 8,
        slots: 1,
        monthsPerLevel: 1,
        costMultiplier: 1,
        prerequisites: [['agility', 6, 2], ['thought', 6, 1]],
        dodge: [1, 2, 4, 6, 9, 12, 16, 20],
        use: 'every blow you avoid',
    },

    // ---- Skills the merchant can teach (learned at level 1 for the cost of skill slots) ----
    bladecraft: {
        name: 'Close Combat: Bladecraft',
        short: 'Bladecraft',
        learnable: true,
        maxLevel: 10,
        slots: 4,
        monthsPerLevel: 2,
        costMultiplier: 1,
        prerequisites: [['agility', 8, 1], ['manualDexterity', 10, 0.5]],
        // +1 attack/damage per level with any blade (not cumulative with Long Sword: the higher
        // bonus applies), and a parry bonus against other bladed weapons.
        attack: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        parry: [2, 4, 6, 8, 10, 11, 12, 13, 14, 15],
        use: 'every swing at a foe',
        summary: 'General blade training: its bonus replaces Long Sword\'s when higher, and it parries goblin and skeleton blades.',
    },
    caltrops: {
        name: 'Close Combat: Caltrops',
        short: 'Caltrops',
        learnable: true,
        maxLevel: 10,
        slots: 1,
        monthsPerLevel: 0.5, // two weeks per level
        costMultiplier: 0.5,
        prerequisites: [['manualDexterity', 5, 0.5]],
        attack: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], // to hit and damage, on a 1d2 caltrop
        use: 'every caltrop you throw',
        summary: 'Hurl caltrops (F) at the first foe in your line of sight: 1d2 damage, +1 to hit and damage per level.',
    },
    trapLaying: {
        name: 'Close Combat: Trap Laying',
        short: 'Trap Laying',
        learnable: true,
        maxLevel: 20,
        slots: 3,
        monthsPerLevel: 1,
        costMultiplier: 3,
        prerequisites: [['manualDexterity', 13, 0.5], ['knowledge', 12, 0.5]],
        // Trap type and damage dice by level (levels above 6 use the book's 6th-level trap; its
        // compound and mechanical traps take days to build, not seconds).
        traps: [
            { name: 'trip wire', count: 1, sides: 4 },
            { name: 'snare', count: 2, sides: 4, holds: true },
            { name: 'trigger trap', count: 3, sides: 4, holds: true },
            { name: 'poisoned trap', count: 3, sides: 6, holds: true },
            { name: 'man-trap', count: 4, sides: 6, holds: true },
            { name: 'trapdoor pit', count: 5, sides: 6, holds: true },
        ],
        use: 'every trap a monster springs',
        summary: 'Set snares for pursuing foes (T) from rope: trip wire 1d4 at level 1, up to a 5d6 pit at level 6. Snares hold a monster in place.',
    },
    lockPicking: {
        name: 'General Skills: Lock Picking',
        short: 'Lock Picking',
        learnable: true,
        maxLevel: 10,
        slots: 2,
        monthsPerLevel: 1,
        costMultiplier: 2,
        prerequisites: [['manualDexterity', 11, 0.5], ['thought', 8, 0.5]],
        // Chance in % to open a lock of each difficulty (simple, good, masterwork) by level. For the
        // locked chests and doors to come; nothing is locked yet.
        chance: [
            [50, 20, 5], [60, 30, 10], [70, 40, 15], [75, 50, 20], [80, 55, 25],
            [85, 60, 35], [90, 70, 45], [95, 75, 55], [95, 85, 65], [95, 90, 75],
        ],
        use: 'every lock you try',
        summary: 'Open locked chests and doors without the key: better odds, and harder locks, with each level.',
    },
    firstAid: {
        name: 'General Skills: First Aid',
        short: 'First Aid',
        learnable: true,
        maxLevel: 11,
        slots: 3,
        monthsPerLevel: 2,
        costMultiplier: 2,
        prerequisites: [['knowledge', 10, 1], ['wisdom', 10, 1]],
        use: 'every wound you bind',
        summary: 'Bind your wounds between fights: recovery starts sooner, and every two levels add a health point to each recovery.',
    },
    prayer: {
        name: 'Devotion: Prayer',
        short: 'Prayer',
        learnable: true,
        maxLevel: 8,
        slots: 2,
        monthsPerLevel: 1,
        costMultiplier: 2, // the book: "the clerics must pay what their god demands"
        prerequisites: [['wisdom', 13, 1], ['thought', 12, 0.5]],
        divine: [1, 2, 4, 6, 10, 15, 20, 25], // divine bonus against the undead (and fiends)
        use: 'every prayer',
        summary: 'Divine radiance: the divine bonus is added to your attacks and dodge against the undead and fiends, and to turning them away (P).',
    },

    // ---- Class skills: weapons (Chapter 4) ----
    staff: {
        name: 'Close Combat: Staff',
        short: 'Staff',
        weaponSkill: true,
        maxLevel: 10,
        slots: 2,
        monthsPerLevel: 1,
        costMultiplier: 1,
        prerequisites: [['agility', 8, 1], ['manualDexterity', 6, 1], ['brawn', 6, 0.5]],
        attack: [1, 2, 3, 4, 5, 6, 8, 10, 12, 14],
        parry: [1, 2, 3, 4, 5, 6, 8, 10, 12, 14],
        use: 'every swing at a foe',
    },
    warHammer: {
        name: 'Close Combat: War Hammer',
        short: 'War Hammer',
        weaponSkill: true,
        maxLevel: 10,
        slots: 2,
        monthsPerLevel: 1,
        costMultiplier: 2,
        prerequisites: [['agility', 9, 1], ['manualDexterity', 7, 0.5], ['brawn', 10, 0.5]],
        attack: [1, 2, 3, 5, 7, 9, 12, 15, 18, 21],
        parry: [1, 1, 2, 2, 2, 3, 3, 3, 4, 4], // "poor parrying abilities"
        use: 'every swing at a foe',
    },

    // ---- Magecraft (Chapter 11) and devotion (Chapter 12) ----
    magecraft: {
        name: 'Magecraft',
        short: 'Magecraft',
        learnable: true,
        maxLevel: 11,
        slots: 4,
        monthsPerLevel: 3,
        costMultiplier: 4,
        prerequisites: [['knowledge', 10, 1], ['willpower', 10, 1]],
        use: 'every Mystic Bolt you cast',
        summary: 'The basic skill of magic. Cast Mystic Bolt (Z): two bolts per level, 1d4 each, that never miss a foe in sight.',
    },
    fireControl: {
        name: 'Magecraft: Elemental Control - Fire',
        short: 'Fire',
        learnable: true,
        requires: 'magecraft',
        maxLevel: 8,
        slots: 2,
        monthsPerLevel: 3,
        costMultiplier: 5,
        prerequisites: [['willpower', 13, 1], ['thought', 12, 0.5]],
        protection: [1, 2, 4, 6, 10, 15, 20, 25], // subtracted from fire damage taken
        use: 'every Flame Spurt you cast',
        summary: 'Cast Flame Spurt (X): a jet of fire into the square ahead, 1d6+1 (+1 per level beyond the first), burning on for 1 second + 1 per level. Needs Magecraft.',
    },
    // The book names Elemental Control for each element but only fire made it into our copy; Air
    // (lightning) is the GM's call, modelled on Fire.
    airControl: {
        name: 'Magecraft: Elemental Control - Air',
        short: 'Air',
        learnable: true,
        requires: 'magecraft',
        maxLevel: 8,
        slots: 2,
        monthsPerLevel: 3,
        costMultiplier: 5,
        prerequisites: [['willpower', 13, 1], ['knowledge', 12, 0.5]],
        use: 'every Shock you cast',
        summary: 'Cast Shock (V): lightning down the line you face, 1d6 + your level, to the first foe or the first water. In water it runs through the whole pool and hits everyone standing in it (you too). Wet targets take an extra 1d6 and lock up for a moment. Needs Magecraft.',
    },
    divineHealing: {
        name: 'Devotion: Healing',
        short: 'Healing',
        learnable: true,
        requires: 'prayer',
        maxLevel: 8,
        slots: 2,
        monthsPerLevel: 1,
        costMultiplier: 2,
        // The book lists Devotion: Healing but leaves it blank; these numbers are the GM's call,
        // modelled on Devotion: Prayer.
        prerequisites: [['wisdom', 13, 1], ['thought', 12, 0.5]],
        use: 'every wound you heal',
        summary: 'Lay on hands (H): heal 1d6 + your level. The book leaves this devotion blank; this is the GM\'s call. Needs Prayer.',
    },
};

// ---- Classes (starting paths) and weapons ----

// The weapons a class starts with; damage dice from the Chapter 19 weapon list.
// Prices from the Chapter 18 equipment list, in copper (COIN is defined further down):
// long sword 20 SBP, staff 5 SBP, war hammer 8 SBP.
export const WEAPONS = {
    longSword: { name: 'Long sword', skill: 'longSword', sides: 12, blade: true, price: 200 },
    staff: { name: 'Staff', skill: 'staff', sides: 10, price: 50 }, // 72", used two-handed
    warHammer: { name: 'War hammer', skill: 'warHammer', sides: 8, price: 80 },
    // The Rogue's: a light blade, trained by Bladecraft (no weapon skill of its own). Its price is
    // half the long sword's (not in the Chapter 18 list).
    shortSword: { name: 'Short sword', skill: 'bladecraft', sides: 6, blade: true, price: 100 },
};

export const CALLINGS = {
    warrior: {
        name: 'Warrior',
        weapon: 'longSword',
        skills: ['longSword', 'dodging'],
        priority: WARRIOR_PRIORITY,
        summary: 'Long sword and Dodge. Hits hard and gets out of the way.',
    },
    mage: {
        name: 'Mage',
        weapon: 'staff',
        skills: ['magecraft', 'fireControl', 'staff'],
        priority: MAGE_PRIORITY,
        summary: 'Magecraft and Elemental Control - Fire, with a staff. Mystic Bolt (Z) and Flame Spurt (X); spells tire you.',
    },
    cleric: {
        name: 'Cleric',
        weapon: 'warHammer',
        skills: ['prayer', 'divineHealing', 'warHammer'],
        priority: CLERIC_PRIORITY,
        summary: 'Devotion: Prayer and Healing, with a war hammer. Turns the unholy (P) and heals (H).',
    },
    rogue: {
        name: 'Rogue',
        weapon: 'shortSword',
        skills: ['bladecraft', 'caltrops', 'trapLaying', 'lockPicking'],
        priority: ROGUE_PRIORITY,
        kit: { caltrops: 10, snares: 5 }, // a bag of caltrops and 50' of rope (CALTROPS_BAG, ROPE)
        summary: 'Bladecraft with a short sword, Caltrops, Trap Laying and Lock Picking. Hurls caltrops (F) and lays traps (T); starts with a bag of caltrops and rope.',
    },
};

export const weaponOf = (hero) => WEAPONS[hero.weapon ?? 'longSword'];

/** A skill's state, or an unlearned placeholder. */
export function skillState(hero, key) {
    return hero.skills[key] ?? { level: 0, checks: 0, ready: false };
}

export function skillLevel(hero, key) {
    return skillState(hero, key).level;
}

/** Skill slots taken by every skill known at level 1 or above. */
export function slotsUsed(hero) {
    return Object.entries(SKILLS).reduce((sum, [key, skill]) => sum + (skillLevel(hero, key) > 0 ? skill.slots : 0), 0);
}

/** Records a use of a known skill (a check mark on the character sheet). */
export function markUse(hero, key) {
    const state = hero.skills[key];
    if (state && state.level > 0) state.checks++;
}

export function requirement([, base, perLevel], level) {
    return base + Math.ceil(perLevel * (level - 1));
}

export function prerequisitesMet(skill, level, scores) {
    return skill.prerequisites.every((p) => scores[p[0]] >= requirement(p, level));
}

/** Score requirements not met for a level, plus (given the hero) a required skill not yet known. */
export function missingPrerequisites(skill, level, scores, hero = null) {
    const missing = skill.prerequisites
        .filter((p) => scores[p[0]] < requirement(p, level))
        .map((p) => `${ABILITIES.find((a) => a.key === p[0]).name} ${requirement(p, level)}`);
    if (hero && skill.requires && skillLevel(hero, skill.requires) === 0) missing.unshift(SKILLS[skill.requires].short);
    return missing;
}

/** How many points in all the scores fall short of a level's prerequisites (0: they meet them). */
export function scoreShortfall(skill, level, scores) {
    return skill.prerequisites.reduce((sum, p) => sum + Math.max(0, requirement(p, level) - scores[p[0]]), 0);
}

/** Whether a hero meets everything a skill level needs (scores, and any required skill). */
export function canLearn(hero, key, level) {
    return missingPrerequisites(SKILLS[key], level, hero.scores, hero).length === 0;
}

/**
 * Advancement (Chapter 21): after an adventure, floor(check marks / level^2) is compared with a
 * d20; a roll lower than that value means the character is ready to train for the next level.
 * An untrained (level 0) skill uses a divisor of 1.
 * Adaptation: a floor is a shorter adventure than the book's, so each check mark counts
 * PRACTICE_RATE times.
 */
export const PRACTICE_RATE = 2;
export function advancementRoll(skillState, random = Math.random) {
    const divisor = Math.max(1, skillState.level) ** 2;
    const value = Math.floor((skillState.checks * PRACTICE_RATE) / divisor);
    const roll = d(20, random);
    return { value, roll, ready: roll < value };
}

/**
 * Training cost: the base rate of ten standard brass pieces per month, times the skill's monetary
 * multiplier, times the months of study (months per level x the level being trained for).
 * Adaptation: scores hardly ever rise in play, so the book's prerequisites would shut a hero out of
 * a skill's higher levels for good. Scores still decide who can learn a skill, but once it is known
 * each point they fall `short` of a level (scoreShortfall) only adds half the price again.
 */
export const SHORTFALL_SURCHARGE = 0.5;
export function trainingCost(skill, targetLevel, short = 0) {
    return Math.round(10 * COIN.SBP * skill.costMultiplier * skill.monthsPerLevel * targetLevel * (1 + SHORTFALL_SURCHARGE * short));
}

// ---- Derived combat numbers (Chapter 20) ----

export const LONG_SWORD_DAMAGE = 12; // 1d12

const tableValue = (hero, key, table) => {
    const level = skillLevel(hero, key);
    return level > 0 ? SKILLS[key][table][level - 1] : 0;
};

/** Attack and damage bonus with the weapon in hand: its skill, or Bladecraft for a blade if higher. */
export function weaponBonus(hero) {
    const weapon = weaponOf(hero);
    const own = tableValue(hero, weapon.skill, 'attack');
    return weapon.blade ? Math.max(own, tableValue(hero, 'bladecraft', 'attack')) : own;
}
export const swordBonus = weaponBonus;

/** The skill level that counts for the weapon in hand (open-ended damage, attacks per turn). */
export function weaponSkillLevel(hero) {
    const weapon = weaponOf(hero);
    const own = skillLevel(hero, weapon.skill);
    return weapon.blade ? Math.max(own, skillLevel(hero, 'bladecraft')) : own;
}

/** Lock grades, easiest first: the columns of SKILLS.lockPicking.chance. */
export const LOCK_GRADES = ['simple', 'good', 'masterwork'];
/** The % chance to pick a lock of `grade` (a LOCK_GRADES name): 0 without Lock Picking. */
export function pickLockChance(hero, grade) {
    const level = skillLevel(hero, 'lockPicking');
    const column = LOCK_GRADES.indexOf(grade);
    return level > 0 && column >= 0 ? SKILLS.lockPicking.chance[level - 1][column] : 0;
}

/** Whether a monster is unholy (undead, or a fiend such as an imp): prayer works against it. */
export const isUnholy = (type) => !!(type.undead || type.fiend);

/** Divine bonus from Devotion: Prayer, applied against the undead and fiends. */
export function divineBonus(hero) {
    const level = skillLevel(hero, 'prayer');
    return level > 0 ? SKILLS.prayer.divine[level - 1] : 0;
}

/**
 * Dodge: agility bonus + Defense: Dodge skill + the parry bonus of the weapon in hand (min 1).
 * Against a bladed weapon Bladecraft's parry bonus is used if higher; against the undead the
 * divine bonus of prayer is added.
 */
export function dodgeScore(hero, attacker = {}) {
    const weapon = weaponOf(hero);
    const skill = tableValue(hero, 'dodging', 'dodge');
    let parry = tableValue(hero, weapon.skill, 'parry');
    if (attacker.blade && weapon.blade) parry = Math.max(parry, tableValue(hero, 'bladecraft', 'parry'));
    const divine = isUnholy(attacker) ? divineBonus(hero) : 0;
    return Math.max(1, agilityBonus(hero.scores.agility) + skill + parry + divine + itemBonus(hero, 'dodge'));
}

/** The parry bonus of the weapon in hand (Bladecraft's for a blade, if higher): a riposte adds it to the damage. */
export function parryBonus(hero) {
    const weapon = weaponOf(hero);
    const own = tableValue(hero, weapon.skill, 'parry');
    return weapon.blade ? Math.max(own, tableValue(hero, 'bladecraft', 'parry')) : own;
}

/** The trap this hero sets with Trap Laying (null if untrained). */
export function trapFor(hero) {
    const level = skillLevel(hero, 'trapLaying');
    if (level === 0) return null;
    const { traps } = SKILLS.trapLaying;
    return traps[Math.min(level, traps.length) - 1];
}

/** First Aid: recovery starts sooner (seconds of rest needed) and heals more per tick. */
export function firstAidRecovery(hero, baseDelay) {
    const level = skillLevel(hero, 'firstAid');
    return { delay: Math.max(1, Math.max(3, baseDelay - level) - itemBonus(hero, 'regenDelay')), amount: 1 + Math.floor(level / 2) };
}

/** Armor rank: the armor worn, plus hardening (the merchant's oils) and special items. */
export function armorRank(hero) {
    return ARMORS[hero.armor].rank + (hero.armorEnchant ?? 0) + itemBonus(hero, 'armor');
}

// Armor hardening: a magical oil the merchant works into your armor, +1 rank per application.
export const MAX_ARMOR_ENCHANT = 6;
export function hardeningPrice(hero) {
    return (2 + 2 * (hero.armorEnchant ?? 0)) * COIN.SSP;
}

/** How far the hero's light reaches, in squares (light source plus special items). */
export function lightRadius(hero) {
    return LIGHTS[hero.light].radius + itemBonus(hero, 'light');
}

/**
 * Real-time adaptation of initiative and attacks per turn: higher initiative (agility, thought,
 * weapon skill) swings sooner, and every two skill levels add an attack per turn, which here
 * shortens the time between swings.
 */
export function swingCooldown(hero) {
    const level = weaponSkillLevel(hero);
    const initiative = agilityBonus(hero.scores.agility) + thoughtInitiativeBonus(hero.scores.thought) + level;
    const attacksPerTurn = Math.max(1, Math.ceil(level / 2));
    const seconds = (0.9 - 0.02 * initiative) / (1 + 0.3 * (attacksPerTurn - 1));
    return Math.min(1.2, Math.max(0.28, seconds));
}

/** To hit: d20 + attack bonus must be greater than the target's Dodge. */
export function rollToHit(attackBonus, targetDodge, random = Math.random) {
    const roll = d(20, random);
    return { roll, total: roll + attackBonus, hit: roll + attackBonus > targetDodge };
}

/**
 * Damage with the optional open-ended rule: a maximum roll is re-rolled and added, up to
 * `rerolls` times (the weapon skill level). Bonuses are added, then armor rank subtracted.
 */
export function rollDamage({ sides, count = 1, bonus = 0, rerolls = 0 }, armor, random = Math.random) {
    let rolled = 0;
    let openEnded = 0;
    for (let n = 0; n < count; n++) {
        let roll = d(sides, random);
        rolled += roll;
        while (roll === sides && openEnded < rerolls) {
            openEnded++;
            roll = d(sides, random);
            rolled += roll;
        }
    }
    const total = Math.max(0, rolled + bonus);
    return { total, afterArmor: Math.max(0, total - armor), absorbed: Math.min(total, armor), openEnded };
}

// ---- Spells (Chapter 22) and fatigue ----

// Fatigue points: a rested character has about 14, and around 66 means exhaustion ("awake for
// almost 24 hours"). Casting adds fatigue; in this real-time game it wears off with a short rest
// instead of a night's sleep. First circle spells cost 6, as when the book's mage speed-casts one.
export const FATIGUE = { rested: 14, exhausted: 66, recoveryDelay: 3, perSecond: 2.5 };

export const SPELLS = {
    mysticBolt: { name: 'Mystic Bolt', circle: 1, skill: 'magecraft', fatigue: 6 },
    flameSpurt: { name: 'Flame Spurt', circle: 1, skill: 'fireControl', fatigue: 6 },
    shock: { name: 'Shock', circle: 1, skill: 'airControl', fatigue: 7 },
    // A devotion, not a spell: it never fails, but praying for healing is still tiring (GM's call).
    layOnHands: { name: 'Healing', skill: 'divineHealing', fatigue: 8, devotion: true },
};

/**
 * Chance (%) that a spell works: 50% plus 5% per earlier successful cast (100% after ten), less
 * 10% for every point of damage taken while casting.
 */
export function spellChance(successes, damageWhileCasting = 0) {
    return Math.max(0, Math.min(100, 50 + 5 * successes) - 10 * damageWhileCasting);
}

/** Mystic Bolt: two bolts per level of Magecraft, 1d4 each, struck as a single attack. */
export function mysticBolts(hero) {
    return 2 * skillLevel(hero, 'magecraft');
}

/** Flame Spurt: 1d6+1, +1 per level beyond the first; burns for 1 turn + 1 per level. */
export function flameSpurt(hero) {
    const level = skillLevel(hero, 'fireControl');
    return { sides: 6, bonus: level, seconds: 1 + level };
}

/** Shock (GM's call): 1d6 + the Air level; a wet target takes a second d6. */
export function shockDice(hero, wet = false) {
    return { sides: 6, count: wet ? 2 : 1, bonus: skillLevel(hero, 'airControl') };
}

/** Devotion: Healing (GM's call): 1d6 + level. */
export function rollHealing(hero, random = Math.random) {
    return d(6, random) + skillLevel(hero, 'divineHealing');
}

/** Massive damage: losing more than half of the remaining health needs a willpower check (d20). */
export function shockCheck(damage, healthBefore, willpower, random = Math.random) {
    if (damage <= healthBefore / 2) return { needed: false, stunned: false };
    const roll = d(20, random);
    return { needed: true, roll, stunned: roll > willpower };
}

// ---- Equipment (Chapter 18 prices; armor ranks from Chapter 20) ----

// Money is counted in standard copper pieces: 1 SGP = 20 SSP, 1 SSP = 50 SBP, 1 SBP = 5 SBrP,
// 1 SBrP = 2 SCP.
export const COIN = { SCP: 1, SBrP: 2, SBP: 10, SSP: 500, SGP: 10000 };

export function formatMoney(copper) {
    if (copper <= 0) return '0 SBP';
    const parts = [];
    let left = copper;
    for (const unit of ['SGP', 'SSP', 'SBP', 'SBrP', 'SCP']) {
        const count = Math.floor(left / COIN[unit]);
        if (count) parts.push(`${count} ${unit}`);
        left -= count * COIN[unit];
    }
    return parts.slice(0, 3).join(' ');
}

export const ARMORS = [
    { name: 'Soft Leather', rank: 3, price: 12 * COIN.SBP },
    { name: 'Leather Armor', rank: 5, price: 15 * COIN.SBP },
    { name: 'Studded Leather', rank: 8, price: 20 * COIN.SBP },
    { name: 'Banded Mail', rank: 10, price: 25 * COIN.SBP },
    { name: 'Stripped Plate', rank: 12, price: 35 * COIN.SBP },
    { name: 'Ring Mail', rank: 14, price: 45 * COIN.SBP },
    { name: 'Scale Mail', rank: 16, price: 1 * COIN.SSP },
    { name: 'Chain Mail', rank: 17, price: 5 * COIN.SSP },
    { name: 'Chain Plate', rank: 19, price: 10 * COIN.SSP },
    { name: 'Combat Plate', rank: 21, price: 15 * COIN.SSP },
    { name: 'Full Plate', rank: 24, price: 1 * COIN.SGP },
];

// Light sources (game adaptation: better light reaches further, in squares).
export const LIGHTS = [
    { name: 'Torch, wood, simple', radius: 3.5, price: 1 },
    { name: 'Torch, wood, wrapped', radius: 4, price: 1 },
    { name: 'Torch, metal based, layered', radius: 4.5, price: 2 * COIN.SCP },
    { name: 'Lantern, hooded', radius: 5, price: 3 * COIN.SBP },
    { name: 'Lantern, metal, shaded', radius: 5.5, price: 8 * COIN.SBP },
];

// Consumables from the equipment list: caltrops come ten to a bag; trap snares are made from rope.
export const CALTROPS_BAG = { name: 'Caltrops, 10', price: 1 * COIN.SBP, count: 10 };
export const ROPE = { name: "Rope, 50'", price: 2 * COIN.SBP, snares: 5 };

// Not in the book's equipment list (healing there is skill-based); priced like a good meal.
export const HEALING_DRAUGHT = { name: 'Healing draught', price: 5 * COIN.SBP, heal: [6, 2] }; // 1d6 + 2

export function rollHeal(random = Math.random) {
    return d(HEALING_DRAUGHT.heal[0], random) + HEALING_DRAUGHT.heal[1];
}
