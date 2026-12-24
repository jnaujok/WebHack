// Catching up: a new character who joins the shared dungeon on a deep floor gets what the floors
// above would have given them, so they don't arrive as a level 1 snack for the dragons. No
// three.js or DOM, so the tests (and the server, one day) can use it.
import { SKILLS, ARMORS, LIGHTS, COIN, canLearn, weaponOf } from './character.js';
import { addPotion, drinkPermanent } from './potions.js';

// What one floor is worth, roughly: what a careful player brings out of it.
const COIN_PER_FLOOR = 20 * COIN.SBP; // grows with depth, below
const MAX_HEALING_DRAUGHTS = 6;

/**
 * Gives `hero` the training, gear, coin, potions and boxes of the `depth - 1` floors they skipped.
 * Returns a summary ({ floors, skills: [{ key, from, to }], armor, light, money, potions, vigor,
 * boxes }), or null on floor 1.
 */
export function catchUp(hero, depth) {
    const floors = Math.max(0, Math.trunc(depth) - 1);
    if (!floors) return null;
    const summary = { floors, skills: [], armor: null, light: null, money: 0, potions: 0, vigor: 0, boxes: 0 };

    // Training: the weapon and dodging come on fastest (a level every two floors), anything else
    // the hero knows a level every three, as far as their scores allow without the Training Guild's dearer lessons.
    const weaponSkill = weaponOf(hero).skill;
    if (!hero.skills.dodging && floors >= 2 && canLearn(hero, 'dodging', 1)) hero.skills.dodging = { level: 0, checks: 0, ready: false };
    for (const [key, state] of Object.entries(hero.skills)) {
        const fast = key === weaponSkill || key === 'dodging';
        const gain = Math.floor(floors / (fast ? 2 : 3)) + (fast && state.level === 0 ? 1 : 0);
        const from = state.level;
        if (from === 0 && !fast) continue; // skills the hero never learned stay unlearned
        let level = from;
        while (level < from + gain && level < SKILLS[key].maxLevel && canLearn(hero, key, level + 1)) level++;
        if (level === from) continue;
        Object.assign(state, { level, checks: 0, ready: false });
        summary.skills.push({ key, from, to: level });
    }

    // Gear bought along the way: better armor and a better light.
    const armor = Math.min(ARMORS.length - 1, Math.max(hero.armor, Math.floor(floors * 0.8)));
    if (armor > hero.armor) summary.armor = ARMORS[(hero.armor = armor)].name;
    const light = Math.min(LIGHTS.length - 1, Math.max(hero.light, Math.floor(floors / 2)));
    if (light > hero.light) summary.light = LIGHTS[(hero.light = light)].name;

    // Coin, draughts and the odd permanent potion found on the way down.
    for (let floor = 1; floor <= floors; floor++) summary.money += COIN_PER_FLOOR * (1 + floor / 2);
    summary.money = Math.round(summary.money);
    hero.money += summary.money;
    summary.potions = Math.max(0, Math.min(MAX_HEALING_DRAUGHTS - hero.potions, floors));
    addPotion(hero, 'healing', summary.potions);
    if (floors >= 3) addPotion(hero, 'antidote', Math.floor(floors / 3));
    if (floors >= 4) addPotion(hero, 'stoneskin', Math.floor(floors / 4));
    summary.vigor = Math.floor(floors / 3);
    for (let n = 0; n < summary.vigor; n++) drinkPermanent(hero, 'vigor');

    // The boxes the achievements on those floors would have handed out.
    hero.boxes ??= [];
    summary.boxes = Math.ceil(floors / 2);
    for (let n = 0; n < summary.boxes; n++) hero.boxes.push({ type: 'adventurer', tier: Math.min(5, Math.floor((2 * n + 1) / 3)) });

    hero.health = hero.maxHealth;
    hero.caughtUpTo = depth;
    return summary;
}
