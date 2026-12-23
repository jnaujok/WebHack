// Reruns (src/reruns.js): below the Warden earlier bosses return, each with one twist. Who and which
// follow from the seed, their rooms suit both, and the twists do what they say.
import { BOSSES, bossKeyFor, isBoss, livingBoss, slamOf } from '../src/bosses.js';
import { LAST_NEW_BOSS, TWISTS, bossOf, callsOf, isRerun, lostInTheDark, rerunFor, rerunType, slideFrom, twistedSlam } from '../src/reruns.js';
import { MONSTER_TYPES, distanceMap, monsterType, scaleMonsterType } from '../src/combat.js';
import { planFloor } from '../src/floor-plan.js';
import { roomIndexGrid } from '../src/dungeon.js';
import { runMonsters, strideTime } from '../src/monster-ai.js';
import { floorMonsterModelPaths } from '../src/monsters.js';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { FloorRoom } from '../server/floor-room.js';
import { rollCharacter } from '../src/character.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const cast = Array.from({ length: LAST_NEW_BOSS - 1 }, (_, n) => bossKeyFor(n + 1));

// ---- Who comes back ----
check(!isRerun(25) && isRerun(26) && rerunFor('a', 25) === null && bossOf('a', 25) === 'warden' && bossOf('a', 3) === 'motherClutter', 'the first 25 floors keep their own bosses');
for (const seed of ['a', 'b']) {
    const season = Array.from({ length: cast.length }, (_, n) => rerunFor(seed, 26 + n));
    check(new Set(season.map((r) => r.key)).size === cast.length && !season.some((r) => r.key === 'warden'), `${seed}: everyone but the Warden has a turn before anyone has two`);
    check(JSON.stringify(rerunFor(seed, 40)) === JSON.stringify(rerunFor(seed, 40)), `${seed}: always the same`);
}
check(rerunFor('a', 26).key !== rerunFor('b', 26).key || rerunFor('a', 27).key !== rerunFor('b', 27).key, 'another dungeon has another order');
for (const key of cast) check(Object.values(TWISTS).some((twist) => !twist.not.includes(key)), `${key} has a twist that suits it`);
for (const [name, twist] of Object.entries(TWISTS)) check(twist.not.every((key) => BOSSES[key]) && twist.words && twist.health > 0, `${name} is complete`);
for (const guest of TWISTS.guest.guests) check(MONSTER_TYPES[guest]?.fleeting && !isBoss(MONSTER_TYPES[guest]) && callsOf({ guest }).words, `${guest} can come in, and leaves with its host`);
for (const key of cast) if (!TWISTS.guest.not.includes(key)) check(!BOSSES[key].calls && !BOSSES[key].partner, `${key} calls nobody of its own`);
check(!!ACHIEVEMENTS.rerun, 'beating one is an achievement');

// ---- Their floors ----
const seen = new Set();
for (let s = 0; s < 25; s++) {
    for (let depth = 26; depth < 38; depth++) {
        const at = `rerun-${s}/${depth}`;
        const { dungeon, plan, monsters, cell } = planFloor(`rerun-${s}`, depth);
        const { key, twist, guest } = rerunFor(`rerun-${s}`, depth);
        seen.add(twist).add(key);
        const bosses = monsters.filter((m) => isBoss(m.type));
        const { partner, theme } = BOSSES[key];
        check(bosses.length === (partner ? 2 : 1) && bosses[0]?.type.key === key && bosses.every((m) => m.twist === twist && m.hp === m.type.maxHp) && bosses[0].guest === guest, `${at}: the boss that is due, with its twist`);
        const rooms = roomIndexGrid(dungeon);
        if (theme) check(plan.decor.themes[plan.bossRoom] === theme, `${at}: in a room like its own`);
        check(plan.litRooms.includes(plan.bossRoom) === (twist !== 'dark'), `${at}: torches, unless they are out`);
        check(!!plan.slick === (twist === 'ice'), `${at}: ice only in an ice show`);
        for (const square of plan.slick ?? []) {
            const [i, j] = square.split(',').map(Number);
            check(rooms[i][j] === plan.bossRoom && !dungeon.blocked.has(square) && (i !== plan.stairs.i || j !== plan.stairs.j), `${at}: the ice keeps to the arena's floor`);
        }
        const others = new Set([...dungeon.blocked, ...monsters.filter((m) => m !== bosses[0] && rooms[m.i][m.j] === plan.bossRoom).map((m) => `${m.i},${m.j}`)]);
        const reach = distanceMap({ ...dungeon, blocked: others }, cell);
        check(reach.has(`${bosses[0].i},${bosses[0].j}`) && reach.has(`${plan.stairs.i},${plan.stairs.j}`), `${at}: a hero can walk to it and to the stairs`);
    }
}
check(seen.size === cast.length + Object.keys(TWISTS).length, `every boss and every twist turns up (${seen.size})`);

// ---- Their strength: health grows with heroes' blows, and props stay props ----
const grown = (key, depth) => scaleMonsterType(monsterType(key), depth).maxHp / monsterType(key).maxHp;
check(grown('grubb', 26) > 6 && grown('grubb', 26) < 12 && grown('buttercup', 26) < 1.1, `an early boss grows most (${grown('grubb', 26).toFixed(1)}), a late one hardly (${grown('buttercup', 26).toFixed(1)})`);
check(grown('grubb', 40) > grown('grubb', 26) && scaleMonsterType(monsterType('grubb'), 40).attack > scaleMonsterType(monsterType('grubb'), 26).attack, 'deeper is harder');
check(rerunType(monsterType('vigilCandle'), 30) === monsterType('vigilCandle'), 'a candle is still a candle');
check(scaleMonsterType(monsterType('grubb'), 25).maxHp === Math.round(50 * (1 + 0.3 * 24)), 'nothing changes above floor 26');
const files = ['nibbles', 'grubb', 'sexton', 'widow', 'jackal'].map((n) => `generated/monsters/${n}.glb`);
const paths = Array.from({ length: 24 }, (_, n) => floorMonsterModelPaths(26 + n, files, 'a').join()).join();
check(paths.includes('nibbles') && paths.includes('sexton') && !paths.includes('jackal'), 'a rerun\'s floor loads its boss\'s model');

// ---- The twists themselves ----
const host = (key, twist, guest) => ({ id: 0, type: monsterType(key), hp: monsterType(key).maxHp, twist, guest, i: 5, j: 5 });
check(strideTime(host('grubb', 'fast'), false) === strideTime(host('grubb'), false) / 2, 'double speed: steps take half the time');
check(twistedSlam(host('grubb', 'ice')).recover > slamOf(host('grubb')).recover && twistedSlam(host('grubb')) === slamOf(host('grubb')), 'on ice a boss is longer finding its feet');
check(lostInTheDark(host('grubb', 'dark'), { i: 5, j: 9 }, 1) && !lostInTheDark(host('grubb', 'dark'), { i: 5, j: 7 }, 1), 'lights out: seen only from close by');
check(!lostInTheDark({ ...host('grubb', 'dark'), intent: { what: 'slam', until: 2 } }, { i: 5, j: 9 }, 1) && !lostInTheDark(host('grubb', 'ice'), { i: 5, j: 9 }, 1), 'or as it winds up');
check(lostInTheDark({ ...host('grubb', 'dark'), intent: { what: 'slam', until: 0.5 } }, { i: 5, j: 9 }, 1), 'and not once the blow has landed');
const slid = slideFrom(['3,4'], { i: 3, j: 4 }, [1, 0]);
check(slid.i === 4 && slid.j === 4 && slideFrom(['3,4'], { i: 3, j: 5 }, [1, 0]) === null && slideFrom(undefined, { i: 3, j: 4 }, [1, 0]) === null, 'a step on ice carries on in the same direction');

// ---- In the shared dungeon: the guest comes once, at half health, and goes with the host ----
{
    let n = 0;
    let depth = 26;
    const fits = () => rerunFor(`guest-${n}`, depth).twist === 'guest' && rerunFor(`guest-${n}`, depth).key === 'widow';
    while (!fits()) if (++depth > 37) [depth, n] = [26, n + 1];
    const room = new FloorRoom(`guest-${n}`, depth);
    const hero = rollCharacter(Math.random, 'warrior');
    hero.health = hero.maxHealth = 9999;
    const { id } = room.join('Tester', hero);
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    const [i, j] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => [boss.i + di, boss.j + dj]).find(([a, b]) => room.inArena(a, b) && !room.dungeon.blocked.has(`${a},${b}`));
    room.players.get(id).state.cell = { i, j };
    const sent = [];
    const play = (seconds) => { for (let t = 0; t < seconds; t += 0.05) sent.push(...room.tick(0.05).map(([, message]) => message)); };
    play(1);
    check(!sent.some((m) => m.ev === 'call'), 'nobody comes while the host is fresh');
    boss.hp = Math.floor(boss.type.maxHp * 0.45);
    play(8);
    const { guest } = rerunFor(`guest-${n}`, depth);
    const arrived = sent.filter((m) => m.t === 'spawned' && m.monsters.some((m2) => m2.type === guest));
    check(sent.filter((m) => m.ev === 'call').length === 1 && arrived.length === 1, 'the guest star arrives once');
    room.killMonster(boss, id, []);
    check(!livingBoss(room.monsters) && room.monsters.every((m) => m.dead), 'and leaves when the show is over');
}

// ---- At double speed a boss gets more done ----
const steps = (twist) => {
    const { dungeon } = planFloor('boss-0', 1);
    const grid = dungeon.grid.map((column, i) => column.map((_, j) => (i < 30 && j < 12 ? 1 : 0)));
    const boss = { ...host('grubb', twist), awake: true, entered: true, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false };
    const floor = { dungeon: { ...dungeon, grid, blocked: new Set(), locked: new Set() }, monsters: [boss], isSafe: () => false, isMerchant: () => false, inArena: () => true, bossPost: { i: 5, j: 5 } };
    let count = 0;
    for (let t = 0; t < 4; t += 0.05) runMonsters(floor, [{ i: 28, j: 5, dead: false, sight: 6 }], t, 0.05, ({ type }) => { if (type === 'step') count++; });
    return count;
};
check(steps('fast') >= steps() * 1.7, `it covers about twice the ground (${steps('fast')} steps for ${steps()})`);

if (fails) {
    console.log({ fails });
    process.exitCode = 1;
} else console.log('reruns ok');
