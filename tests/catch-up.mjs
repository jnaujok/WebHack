// Catching up (src/catch-up.js): a new character joining the shared dungeon deep down gets the
// training, gear, coin and potions of the floors they skipped, and more for deeper floors.
import { catchUp } from '../src/catch-up.js';
import { rollCharacter, skillLevel, weaponOf, armorRank, CALLINGS, applyClassBuild } from '../src/character.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const fresh = (calling = 'warrior') => {
    const hero = rollCharacter(seededRandom('catch-up', calling), calling);
    applyClassBuild(hero); // the Additional Points spent, as players do before they start
    hero.health = hero.maxHealth;
    hero.potions = 1;
    return hero;
};

check(catchUp(fresh(), 1) === null, 'nothing on floor 1');

const before = fresh();
const after = fresh();
const summary = catchUp(after, 9);
const weapon = weaponOf(after).skill;
check(summary.floors === 8, 'eight floors skipped');
check(skillLevel(after, weapon) > skillLevel(before, weapon), `the weapon skill is trained (${skillLevel(before, weapon)} -> ${skillLevel(after, weapon)})`);
check(armorRank(after) > armorRank(before) && after.light > before.light, 'better armor and light');
check(after.money > before.money && after.potions > before.potions, 'coin and draughts');
check(after.maxHealth > before.maxHealth && after.health === after.maxHealth, 'tougher, and at full health');
check(after.boxes.length === 4 && after.caughtUpTo === 9, 'boxes from the achievements they missed');

const deeper = fresh();
catchUp(deeper, 20);
check(skillLevel(deeper, weapon) >= skillLevel(after, weapon) && deeper.armor >= after.armor && deeper.money > after.money, 'deeper floors give more');
check(Object.values(deeper.skills).every((s) => s.level <= 10 && s.checks === 0 && !s.ready), 'within the skills\' limits');

for (const calling of Object.keys(CALLINGS)) {
    const result = catchUp(fresh(calling), 12);
    check(result.skills.length > 0, `${calling}: some skills trained (${JSON.stringify(result.skills)})`);
}

console.log({ fails, summary });
if (fails) process.exitCode = 1;
