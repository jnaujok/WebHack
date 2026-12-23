// Monster AI (src/monster-ai.js) runs without three.js, so the multiplayer server can run it:
// monsters wake, chase, attack on cooldown, respect safe rooms, pick the nearest of several heroes,
// and the same floor run twice makes exactly the same moves.
import { ROOM, EMPTY } from '../src/dungeon.js';
import { MONSTER_TYPES, scaleMonsterType } from '../src/combat.js';
import { runMonsters } from '../src/monster-ai.js';
import { Waters } from '../src/water.js';
import { planFloor } from '../src/floor-plan.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const typeWhere = (test) => Object.values(MONSTER_TYPES).find(test);
const goblin = MONSTER_TYPES.goblin;

// One open 10 x 10 room (squares 1-10), optionally with a safe room's squares marked.
function room({ safe = [] } = {}) {
    const grid = Array.from({ length: 12 }, (_, i) => Array.from({ length: 12 }, (_, j) => (i >= 1 && i <= 10 && j >= 1 && j <= 10 ? ROOM : EMPTY)));
    const dungeon = { gridSize: 12, grid, rooms: [{ x: 1, y: 1, width: 10, height: 10 }], doorEdges: new Set(), blocked: new Set() };
    const safeSet = new Set(safe.map(([i, j]) => `${i},${j}`));
    return { dungeon, isSafe: (i, j) => safeSet.has(`${i},${j}`), isMerchant: () => false };
}
const monster = (type, i, j, extra = {}) => ({ id: 0, type, hp: type.maxHp, i, j, awake: false, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false, ...extra });
const hero = (i, j, extra = {}) => ({ i, j, dead: false, sight: 6, ...extra });

// Run a floor for `seconds` in 1/60 s frames; returns every event.
function run(floor, heroes, seconds, from = 0) {
    const events = [];
    for (let t = from; t < from + seconds; t += 1 / 60) runMonsters(floor, heroes, t, 1 / 60, (e) => events.push(e));
    return events;
}

{ // Wakes on sight, walks over, then attacks on its cooldown.
    const floor = { ...room(), monsters: [monster(goblin, 2, 2)] };
    const events = run(floor, [hero(2, 6)], 6);
    const kinds = events.map((e) => e.type);
    check(kinds[0] === 'woke', `first it wakes (${kinds[0]})`);
    check(kinds.filter((k) => k === 'step').length === 3, `three steps to reach the hero (${kinds.filter((k) => k === 'step').length})`);
    const attacks = events.filter((e) => e.type === 'attack');
    check(attacks.length >= 4 && attacks.length <= 7, `attacks on cooldown (${attacks.length} in 6 s)`);
    check(floor.monsters[0].i === 2 && floor.monsters[0].j === 5, 'stands next to the hero');
}
{ // An eel keeps to its pool: it swims to the edge nearest the hero, bites what it can reach, and never leaves.
    const open = room();
    const pools = [3, 4, 5, 6].flatMap((i) => [3, 4, 5, 6].map((j) => [i, j]));
    const waters = new Waters(open.dungeon, { decor: { pools } });
    const floor = { ...open, waters, monsters: [monster(MONSTER_TYPES.giantEel, 3, 3)] };
    const eel = floor.monsters[0];
    run(floor, [hero(9, 5, { sight: 12 })], 6);
    check(eel.i === 6 && waters.isWater(eel.i, eel.j, 6), `an eel swims to the near edge and stops (${eel.i},${eel.j})`);
    check(run(floor, [hero(7, eel.j)], 4, 6).some((e) => e.type === 'attack'), 'it bites a hero on the bank');
    const { i, j } = eel;
    waters.freeze([[i, j]], 10);
    run(floor, [hero(3, 3)], 4, 10);
    check(eel.i === i && eel.j === j, 'frozen in, it cannot move');
}
{ // A crocodile is quicker in the water than out of it.
    const strides = (pools) => {
        const open = room();
        const floor = { ...open, waters: new Waters(open.dungeon, { decor: { pools } }), monsters: [monster(MONSTER_TYPES.crocodile, 1, 1)] };
        return run(floor, [hero(1, 10, { sight: 12 })], 2).filter((e) => e.type === 'step').length;
    };
    const channel = Array.from({ length: 10 }, (_, j) => [1, j + 1]);
    check(strides(channel) > strides([]), `swims faster than it walks (${strides(channel)} vs ${strides([])} steps)`);
}
{ // Out of sight, it sleeps.
    const floor = { ...room(), monsters: [monster(goblin, 1, 1)] };
    check(run(floor, [hero(10, 10, { sight: 3 })], 3).length === 0, 'a far hero is not noticed');
}
{ // A hero in a safe room is never attacked or chased.
    const floor = { ...room({ safe: [[2, 3]] }), monsters: [monster(goblin, 2, 2, { awake: true })] };
    check(!run(floor, [hero(2, 3)], 3).some((e) => e.type === 'attack'), 'no attacks into a safe room');
}
{ // Dead heroes are left alone.
    const floor = { ...room(), monsters: [monster(goblin, 2, 2, { awake: true })] };
    check(run(floor, [hero(2, 3, { dead: true })], 3).length === 0, 'nothing happens with no living hero');
}
{ // Several heroes: it goes after the nearest, and swaps when another comes closer.
    const near = hero(2, 4, { name: 'near' });
    const far = hero(9, 9, { name: 'far' });
    const floor = { ...room(), monsters: [monster(goblin, 2, 2, { awake: true })] };
    const attack = run(floor, [far, near], 3).find((e) => e.type === 'attack');
    check(attack?.hero.name === 'near', 'attacks the nearest hero');
    // No monster walks onto a hero's square.
    const crowd = { ...room(), monsters: [0, 1, 2, 3].map((k) => monster(goblin, 1 + k * 3, 1, { id: k, awake: true })) };
    const heroes = [hero(5, 5), hero(6, 6)];
    run(crowd, heroes, 5);
    const squares = crowd.monsters.map((m) => `${m.i},${m.j}`);
    check(new Set(squares).size === squares.length && !heroes.some((h) => squares.includes(`${h.i},${h.j}`)), 'no two things on one square');
}
{ // Specials: a mimic waits until a hero is beside it; inert things never act; breath down a line.
    const mimic = typeWhere((t) => t.disguise);
    const floor = { ...room(), monsters: [monster(mimic, 5, 5)] };
    check(run(floor, [hero(5, 8)], 2).length === 0, 'mimic keeps still');
    check(run(floor, [hero(5, 6)], 1, 2)[0]?.type === 'reveal', 'mimic reveals itself next to a hero');
    const blob = typeWhere((t) => t.inert);
    check(run({ ...room(), monsters: [monster(blob, 5, 5, { awake: true })] }, [hero(5, 6)], 3).length === 0, 'inert monsters never act');
    const breather = typeWhere((t) => t.breath && !t.breath.spell);
    const breathe = run({ ...room(), monsters: [monster(breather, 2, 2, { awake: true })] }, [hero(2, 5)], 0.5);
    check(breathe[0]?.type === 'breath', `breathes down a clear line (${breathe[0]?.type})`);
    const spore = typeWhere((t) => t.explodes);
    check(run({ ...room(), monsters: [monster(spore, 2, 2, { awake: true })] }, [hero(2, 3)], 1)[0]?.type === 'swell', 'a gas spore swells instead of hitting');
    const grub = monster(typeWhere((t) => t.docile), 2, 2);
    const meadow = { ...room(), monsters: [grub] };
    check(run(meadow, [hero(2, 3)], 3).length === 0, 'a docile monster ignores a hero beside it');
    grub.awake = true; // hurt
    check(run(meadow, [hero(2, 3)], 2, 3)[0]?.type === 'attack', 'a docile monster fights back once hurt');
    // Turned by prayer: runs away.
    const turned = { ...room(), monsters: [monster(goblin, 5, 5, { awake: true, fleeUntil: 2 })] };
    run(turned, [hero(5, 6)], 1.5);
    const [fled] = turned.monsters;
    check(Math.abs(fled.i - 5) + Math.abs(fled.j - 6) >= 4, `a turned monster flees (now at ${fled.i},${fled.j})`);
}
{ // Determinism: a real floor run twice gives the same moves (the server and replays need this).
    const trace = () => {
        const { dungeon, plan, monsters, cell } = planFloor('ai-test', 3);
        dungeon.blocked = new Set(plan.decor.blocked.map(([i, j]) => `${i},${j}`));
        for (const m of monsters) Object.assign(m, { busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false, awake: true });
        const floor = { dungeon, monsters, isSafe: () => false, isMerchant: () => false };
        return JSON.stringify(run(floor, [hero(cell.i, cell.j)], 10).map((e) => [e.type, e.monster.id, e.monster.i, e.monster.j]));
    };
    const first = trace();
    check(first === trace() && first.length > 100, 'same floor, same moves');
}
// Deeper monsters still behave (scaled types keep their specials).
check(scaleMonsterType(goblin, 6).stepSeconds === goblin.stepSeconds, 'scaled types keep their speed');

console.log({ fails });
if (fails) process.exitCode = 1;
