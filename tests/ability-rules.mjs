// Skills and spells (src/ability-rules.js) run without three.js, so the server can settle them for
// any hero: caltrops, traps, spell casting and fatigue, bolts, fire, healing and turning the unholy.
import {
    firstInLine, caltropHit, trapLimit, springTrap, spellFatigue, tooTiredFor, castSpell, boltDamage, burnDamage,
    prayForHealing, prayToTurn, TURN_UNDEAD_TARGET,
} from '../src/ability-rules.js';
import { rollCharacter, SPELLS, FATIGUE } from '../src/character.js';
import { MONSTER_TYPES } from '../src/combat.js';
import { ROOM, EMPTY } from '../src/dungeon.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const dice = (...values) => {
    let k = 0;
    return () => values[k++ % values.length];
};
const hero = (skills = {}) => {
    const h = rollCharacter(seededRandom('caster'), 'warrior');
    for (const [key, level] of Object.entries(skills)) h.skills[key] = { level, checks: 0 };
    h.casts ??= {};
    h.fatigue = FATIGUE.rested;
    return h;
};
const { goblin } = MONSTER_TYPES;

{ // Line of sight down a corridor, stopping at walls.
    const grid = Array.from({ length: 10 }, (_, i) => Array.from({ length: 10 }, (_, j) => (j === 5 && i > 0 && i < 9 ? ROOM : EMPTY)));
    const dungeon = { gridSize: 10, grid, doorEdges: new Set() };
    const at = (i, j) => (i === 6 && j === 5 ? 'm' : null);
    check(firstInLine(dungeon, { i: 2, j: 5 }, [1, 0], 5, at) === 'm', 'finds a monster down the line');
    check(firstInLine(dungeon, { i: 2, j: 5 }, [1, 0], 3, at) === null, 'out of range');
    check(firstInLine(dungeon, { i: 2, j: 5 }, [0, 1], 5, at) === null, 'a wall stops it');
}
{ // Caltrops and traps.
    check(!caltropHit(hero(), goblin, dice(0)).hit, 'a 1 misses');
    const hit = caltropHit(hero({ caltrops: 3 }), goblin, dice(0.999));
    check(hit.hit && hit.damage.afterArmor >= 0, 'a 20 hits');
    check(trapLimit(hero()) === 1 && trapLimit(hero({ trapLaying: 5 })) === 3, 'trap limit grows with skill');
    const setter = hero({ trapLaying: 1 });
    const sprung = springTrap(setter, dice(0.999));
    check(sprung.damage.afterArmor === sprung.trap.sides * sprung.trap.count && setter.skills.trapLaying.checks === 1, 'a trap ignores armor and trains Trap Laying');
}
{ // Casting: fatigue, success and failure, devotions never fail.
    const mage = hero({ magecraft: 1 });
    const bolt = SPELLS.mysticBolt;
    const before = mage.fatigue;
    const ok = castSpell(mage, 'mysticBolt', bolt, 0, dice(0));
    check(ok.success && mage.casts.mysticBolt === 1 && mage.fatigue === before + spellFatigue(mage, bolt), 'a low roll casts, counts and tires');
    const fizz = castSpell(mage, 'mysticBolt', bolt, 0, dice(0.999));
    check(!fizz.success && fizz.roll === 100 && mage.casts.mysticBolt === 1, 'a 100 fizzles and does not count');
    const hurtChance = castSpell(hero({ magecraft: 1 }), 'mysticBolt', bolt, 10, dice(0)).chance;
    const calmChance = castSpell(hero({ magecraft: 1 }), 'mysticBolt', bolt, 0, dice(0)).chance;
    check(hurtChance < calmChance, `damage while casting lowers the chance (${hurtChance} < ${calmChance})`);
    check(castSpell(hero(), 'layOnHands', SPELLS.layOnHands, 50, dice(0.999)).success, 'devotions never fail');
    const tired = hero();
    tired.fatigue = FATIGUE.exhausted;
    check(tooTiredFor(tired, bolt) && !tooTiredFor(hero(), bolt), 'exhaustion stops casting');
}
{ // Damage spells and healing.
    check(boltDamage(3, { armor: 2 }, dice(0.999)).afterArmor === 10, 'three bolts: 3d4 less armor');
    check(burnDamage({ sides: 6, bonus: 2 }, { armor: 1 }, dice(0.999)).afterArmor === 7, 'fire: 1d6 + level less armor');
    const healer = hero({ divineHealing: 2 });
    healer.health = healer.maxHealth - 1;
    check(prayForHealing(healer, dice(0.999)) === 1 && healer.skills.divineHealing.checks === 1, 'healing stops at full health');
}
{ // Turning the unholy.
    const priest = hero({ prayer: 2 });
    const undead = [{ awake: false }, { awake: false }];
    const fail = prayToTurn(priest, undead, 10, dice(0));
    check(!fail.answered && undead.every((m) => !m.fleeUntil), 'an unanswered prayer turns nothing');
    const win = prayToTurn(priest, undead, 10, dice(0.999));
    check(win.answered && win.roll + win.bonus >= TURN_UNDEAD_TARGET && undead.every((m) => m.fleeUntil === 15 && m.awake), 'an answered prayer turns them for 3 s + level');
    check(priest.skills.prayer.checks === 2, 'every prayer trains Prayer');
}

console.log({ fails });
if (fails) process.exitCode = 1;
