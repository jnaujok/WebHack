// The Rogues' Gallery's grid (src/gallery.js): every monster once, under the first floor it is met on.
import { monstersByFloor, floorsText, healthText } from '../src/gallery.js';
import { MONSTER_TYPES, spawnDepths } from '../src/combat.js';
import { BOSSES, bossKeyFor } from '../src/bosses.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

const floors = monstersByFloor();
const shown = floors.flatMap(({ depth, monsters }) => monsters.map((m) => ({ ...m, depth })));
const keys = shown.map((m) => m.type.key);
const expected = Object.values(MONSTER_TYPES).filter((t) => !t.prop && t.key !== 'troll').map((t) => t.key);
check(new Set(keys).size === keys.length, 'no monster is listed twice');
check(expected.every((k) => keys.includes(k)) && keys.length === expected.length, 'every monster is listed, and no furniture');
check(floors.every((f, n) => f.monsters.length && (!n || f.depth > floors[n - 1].depth)), 'floors go down in order, none empty');
for (const m of shown) {
    if (m.role === 'wild') check(m.depth === spawnDepths(m.type).min && m.max === spawnDepths(m.type).max, `${m.type.key} is under its first floor`);
    if (m.role === 'boss') check([bossKeyFor(m.depth), BOSSES[bossKeyFor(m.depth)].partner].includes(m.type.key), `${m.type.key} is under the floor it guards`);
    if (m.role === 'helper' && !m.type.key.startsWith('guest')) check(!!BOSSES[m.boss], `${m.type.key} has the boss it helps`);
}
const under = (key) => shown.find((m) => m.type.key === key);
check(under('graveSkeleton').depth === 4 && under('graveSkeleton').boss === 'sexton', 'grave skeletons are the Sexton\'s');
check(!under('troll') && under('guestGerbil').depth === 26 && under('guestGerbil').max === Infinity, 'no more stand-in troll, and the guest stars come in with the reruns');
check(floorsText({ min: 1, max: Infinity }) === 'Every floor', 'every floor');
check(floorsText({ min: 10, max: Infinity }) === 'Floors 10 and below', 'from a floor down');
check(floorsText({ min: 4, max: 4 }) === 'Floor 4' && floorsText({ min: 2, max: 17 }) === 'Floors 2 to 17', 'one floor, and a range');

check(floorsText(under('hillOrc')) === 'Floors 2 to 3 and 7 to 12' && floorsText(under('sewerRat')) === 'Floors 1 to 8', 'the Crypts leave a gap in the living creatures\' floors');
const orc = healthText(under('hillOrc'));
check(/^10 health, \d+ by floor 12$/.test(orc) && Number(orc.match(/, (\d+)/)[1]) >= 30, `an orc's card says it grows with the floors (${orc})`);
check(healthText(under('sexton')) === `${MONSTER_TYPES.sexton.maxHp} health`, 'a boss has one figure');

if (fails) process.exitCode = 1;
else console.log('gallery ok');
