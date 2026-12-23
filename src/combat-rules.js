// The rules of a melee blow and a breath attack, with no three.js or DOM: the browser uses them in
// single player, and the multiplayer server will use them to settle fights between monsters and
// heroes. Each takes the hero it is about, so several heroes can share a floor.
// They roll the dice and mark skill uses on the hero; the caller applies damage, sounds and messages.
import {
    SKILLS, weaponOf, weaponBonus, weaponSkillLevel, brawnDamageBonus, dodgeScore, rollToHit, rollDamage,
    skillLevel, markUse, divineBonus, isUnholy, armorRank, parryBonus,
} from './character.js';
import { itemBonus } from './loot.js';
import { ROOM } from './dungeon.js';

export const SWORD_IMPACT_SECONDS = 0.18; // delay from pressing attack to the blade landing
// Parry (GM's call, after Alderford): raise the weapon just before a telegraphed blow lands and it
// is turned aside, the attacker staggers, and your next swing at it is a riposte: a sure hit that
// adds your weapon's parry bonus (+2) to the damage.
export const PARRY_WINDOW = 0.4; // seconds the guard is up
export const PARRY_COOLDOWN = 1.2; // from raising the guard to the next try
export const RIPOSTE_SECONDS = 1.5; // how long the staggered attacker stays open
export const RIPOSTE_EXTRA = 2;

/** Whether a hero state's guard is up at `now` against a blow from `attacker` ({ i, j }) next to it. */
export function isParrying(state, now) {
    return now < (state.parryUntil ?? 0);
}

/** A blow is parried: the attacker staggers and the hero may riposte. Returns the stagger's end. */
export function parried(state, monster, now) {
    state.parryUntil = 0; // one blow per guard
    state.riposteUntil = now + RIPOSTE_SECONDS;
    state.riposteAt = monster.id;
    monster.busyUntil = Math.max(monster.busyUntil ?? 0, now + RIPOSTE_SECONDS);
    monster.staggeredUntil = now + RIPOSTE_SECONDS;
    return monster.staggeredUntil;
}

/** Whether the hero's swing at `monster` now is a riposte (and spends it if so). */
export function takeRiposte(state, monster, now) {
    if (state.riposteAt !== monster.id || now >= (state.riposteUntil ?? 0)) return false;
    state.riposteUntil = 0;
    return true;
}

/**
 * Another hero as the target of a weapon blow (heroBlow takes a monster type): their dodge against
 * the attacker's weapon, and their armor rank plus `extraArmor` (a stoneskin potion, say).
 */
export function heroAsTarget(defender, attacker, extraArmor = 0) {
    const blade = !!weaponOf(attacker).blade;
    return { name: defender.name, dodge: dodgeScore(defender, { blade }), armor: armorRank(defender) + extraArmor };
}

/**
 * A hero's weapon blow at a monster of `type`: d20 + attack bonus must beat its dodge (prayer's
 * divine bonus counts against the unholy), then damage, open-ended by weapon skill, less its armor.
 * Returns { hit: false, roll, bonus, dodge } or { hit: true, damage } (rollDamage's result).
 * A riposte never misses and adds the weapon's parry bonus + RIPOSTE_EXTRA to the damage.
 */
export function heroBlow(hero, type, random = Math.random, { riposte = false } = {}) {
    const weapon = weaponOf(hero);
    markUse(hero, weapon.skill); // a use of the skill: one check mark
    if (weapon.blade) markUse(hero, 'bladecraft');
    const unholy = isUnholy(type);
    const enchant = hero.enchant ?? 0;
    const bonus = weaponBonus(hero) + enchant + itemBonus(hero, 'toHit') + (unholy ? divineBonus(hero) : 0);
    const toHit = riposte ? { hit: true } : rollToHit(bonus, type.dodge, random);
    if (!toHit.hit) return { hit: false, roll: toHit.roll, bonus, dodge: type.dodge };
    const damageBonus = weaponBonus(hero) + enchant + brawnDamageBonus(hero.scores.brawn) + itemBonus(hero, 'damage') + (unholy ? itemBonus(hero, 'unholyDamage') : 0)
        + (riposte ? parryBonus(hero) + RIPOSTE_EXTRA : 0);
    const damage = rollDamage({ sides: weapon.sides, bonus: damageBonus, rerolls: weaponSkillLevel(hero) }, type.armor, random);
    return { hit: true, damage };
}

/**
 * A monster of `type` striking `hero`, whose armor rank (with any potion) is `armor`.
 * Acid halves the armor, and a type with `pierce` always gets that much past it (or, with `graze`, that
 * share of the time). Returns { outcome: 'dodged', total, dodge } | { outcome: 'absorbed' } |
 * { outcome: 'hit', damage }. A dodge is a use of the Dodging skill.
 */
export function monsterBlow(type, hero, armor, random = Math.random) {
    const dodge = dodgeScore(hero, type); // Bladecraft parries blades; prayer wards off the unholy
    const toHit = rollToHit(type.attack, dodge, random);
    if (!toHit.hit) {
        markUse(hero, 'dodging');
        return { outcome: 'dodged', total: toHit.total, dodge };
    }
    const damage = rollDamage(type.damage, type.acid ? Math.floor(armor / 2) : armor, random);
    if (type.pierce && damage.afterArmor < type.pierce && (type.graze === undefined || random() < type.graze)) damage.afterArmor = Math.max(damage.afterArmor, Math.min(type.pierce, damage.total));
    return damage.afterArmor === 0 ? { outcome: 'absorbed' } : { outcome: 'hit', damage };
}

/**
 * How each kind of breath is told: `begins` when it winds up, `label` in the wound's message (after
 * "The llama's"), `dodged` for what you step out of, `doing` in the target banner.
 */
export const BREATHS = {
    fire: { begins: 'draws a deep breath', label: 'fiery breath', dodged: 'flames', doing: 'Drawing a deep breath' },
    cold: { begins: 'draws a deep breath', label: 'freezing breath', dodged: 'frost', doing: 'Drawing a deep breath' },
    frostBolt: { begins: 'begins a chilling incantation', label: 'frost bolt', dodged: 'frost', doing: 'Chanting a frost bolt' },
    lava: { begins: 'gargles something molten', label: 'gob of lava', dodged: 'path of the lava', doing: 'Gargling lava' },
    acid: { begins: 'rears back to spit', label: 'acid spit', dodged: 'path of the acid', doing: 'About to spit acid' },
    mind: { begins: 'pulses and fixes its mind on you', label: 'psychic shriek', dodged: 'line of its thoughts', doing: 'Gathering its thoughts' },
    wail: { begins: 'draws in a breath it does not need', label: 'wail', dodged: 'path of the wail', doing: 'About to wail' },
    graveLight: { begins: 'burns low and very blue', label: 'grave cold', dodged: 'grave cold', doing: 'Burning low and blue' },
    hymn: { begins: 'opens its empty hood to sing', label: 'hymn', dodged: 'reach of the hymn', doing: 'About to sing' },
    bellows: { begins: 'sucks in air, and its ribs glow', label: 'blast of forge fire', dodged: 'forge fire', doing: 'Filling its bellows' },
    steam: { begins: 'rattles as its gauge climbs', label: 'jet of steam', dodged: 'steam', doing: 'Building up steam' },
    spotlight: { begins: 'swings round to put you in the limelight', label: 'burning beam', dodged: 'limelight', doing: 'Finding its mark' },
    flurry: { begins: 'spins itself tighter and whiter', label: 'flurry of ice', dodged: 'path of the flurry', doing: 'Gathering a flurry' },
    static: { begins: 'crackles and loses its picture', label: 'burst of static', dodged: 'path of the static', doing: 'Losing its picture' },
    incense: { begins: 'whirls its censer', label: 'burning incense', dodged: 'burning smoke', doing: 'Whirling its censer' },
};
export const breathWords = (breath) => (breath.spell ? BREATHS.frostBolt : BREATHS[breath.style ?? breath.element] ?? BREATHS.fire);

/**
 * Damage from a monster's breath (or frost bolt) on `hero`. Fire Control turns aside some fire
 * (the book's protection table) and a fire resistance potion (`fireWard`) halves what is left.
 * Returns { damage, ward (amount turned aside, 0 if none), halved }.
 */
export function breathDamage(breath, hero, { fireWard = false } = {}, random = Math.random) {
    const damage = rollDamage({ count: breath.count, sides: breath.sides }, 0, random);
    const fire = breath.element === 'fire';
    const level = fire ? skillLevel(hero, 'fireControl') : 0;
    const ward = level ? SKILLS.fireControl.protection[level - 1] : 0;
    if (ward) damage.afterArmor = Math.max(0, damage.afterArmor - ward);
    const halved = fire && fireWard;
    if (halved) damage.afterArmor = Math.floor(damage.afterArmor / 2);
    return { damage, ward, halved };
}

/**
 * What hitting a monster of `type` in melee does back to `hero` (NetHack's passive defences), whose
 * armor rank is `armor`: { kind: 'acid', damage } (acid eats through half the armor),
 * { kind: 'gaze', seconds } (a floating eye's paralysing gaze, only while it lives),
 * { kind: 'spores', damage, seconds }, or null. The caller applies damage and paralysis.
 */
export function passiveDefence(type, armor, alive, random = Math.random) {
    const { passive } = type;
    if (!passive) return null;
    if (passive.kind === 'acid') return { kind: 'acid', damage: rollDamage({ sides: passive.sides }, Math.floor(armor / 2), random) };
    if (passive.kind === 'paralyze') return alive ? { kind: 'gaze', seconds: passive.seconds } : null;
    if (passive.kind === 'spores') return { kind: 'spores', damage: rollDamage({ sides: passive.sides }, 0, random), seconds: passive.seconds };
    return null;
}

/**
 * A draining touch. DragonSpawn has no experience levels to drain, so it takes half the uses
 * (progress towards the next training) of the hero's most-practised skill.
 * Returns { key, lost } or null when no skill has any uses yet.
 */
export function drainSkill(hero) {
    const entries = Object.entries(hero.skills).filter(([, state]) => state.checks > 0);
    if (!entries.length) return null;
    const [key, state] = entries.sort((a, b) => b[1].checks - a[1].checks)[0];
    const lost = Math.ceil(state.checks / 2);
    state.checks -= lost;
    return { key, lost };
}

/** A thief's hit takes its share of the hero's coin onto `monster.stolen`. Returns the amount taken. */
export function stealCoins(hero, monster) {
    const taken = Math.floor(hero.money * monster.type.steals);
    if (taken <= 0) return 0;
    hero.money -= taken;
    monster.stolen = (monster.stolen ?? 0) + taken;
    return taken;
}

/**
 * Where a thief vanishes to: a random room square more than 8 steps from `from` (the robbed hero)
 * that `isFree(i, j)` allows. Returns [i, j], or null if there is none.
 */
export function hideawaySquare(dungeon, from, isFree, random = Math.random) {
    const free = [];
    dungeon.grid.forEach((col, i) => col.forEach((tile, j) => {
        if (tile === ROOM && !dungeon.blocked?.has(`${i},${j}`) && isFree(i, j) && Math.abs(i - from.i) + Math.abs(j - from.j) > 8) free.push([i, j]);
    }));
    return free.length ? free[Math.floor(random() * free.length)] : null;
}
