// The rules of a melee blow and a breath attack, with no three.js or DOM: the browser uses them in
// single player, and the multiplayer server will use them to settle fights between monsters and
// heroes. Each takes the hero it is about, so several heroes can share a floor.
// They roll the dice and mark skill uses on the hero; the caller applies damage, sounds and messages.
import {
    SKILLS, weaponOf, weaponBonus, weaponSkillLevel, brawnDamageBonus, dodgeScore, rollToHit, rollDamage,
    skillLevel, markUse, divineBonus, isUnholy,
} from './character.js';
import { itemBonus } from './loot.js';

/**
 * A hero's weapon blow at a monster of `type`: d20 + attack bonus must beat its dodge (prayer's
 * divine bonus counts against the unholy), then damage, open-ended by weapon skill, less its armor.
 * Returns { hit: false, roll, bonus, dodge } or { hit: true, damage } (rollDamage's result).
 */
export function heroBlow(hero, type, random = Math.random) {
    const weapon = weaponOf(hero);
    markUse(hero, weapon.skill); // a use of the skill: one check mark
    if (weapon.blade) markUse(hero, 'bladecraft');
    const unholy = isUnholy(type);
    const enchant = hero.enchant ?? 0;
    const bonus = weaponBonus(hero) + enchant + itemBonus(hero, 'toHit') + (unholy ? divineBonus(hero) : 0);
    const toHit = rollToHit(bonus, type.dodge, random);
    if (!toHit.hit) return { hit: false, roll: toHit.roll, bonus, dodge: type.dodge };
    const damageBonus = weaponBonus(hero) + enchant + brawnDamageBonus(hero.scores.brawn) + itemBonus(hero, 'damage') + (unholy ? itemBonus(hero, 'unholyDamage') : 0);
    const damage = rollDamage({ sides: weapon.sides, bonus: damageBonus, rerolls: weaponSkillLevel(hero) }, type.armor, random);
    return { hit: true, damage };
}

/**
 * A monster of `type` striking `hero`, whose armor rank (with any potion) is `armor`.
 * Acid halves the armor. Returns { outcome: 'dodged', total, dodge } | { outcome: 'absorbed' } |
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
    return damage.afterArmor === 0 ? { outcome: 'absorbed' } : { outcome: 'hit', damage };
}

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
