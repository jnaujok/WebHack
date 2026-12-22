// Seeded floors: the same run seed and depth must build exactly the same floor, every time and in
// every process (two browsers, or a browser and the server, must agree), while different seeds
// and depths must differ.
import { spawnSync } from 'node:child_process';
import { planFloor } from '../src/floor-plan.js';
import { isBoss } from '../src/bosses.js';
import { seededRandom, newSeed, dailySeed, seedFromSearch, floorRandom, shuffled } from '../src/random.js';
import { roomIndexGrid, EMPTY } from '../src/dungeon.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const fingerprint = (floor) => JSON.stringify(floor, (k, v) => (v instanceof Set ? [...v].sort() : v));

// The generator itself.
const a = seededRandom('x', 1);
const b = seededRandom('x', 1);
const first = Array.from({ length: 1000 }, a);
check(first.every((v) => v === b()), 'same seed, same numbers');
check(first.every((v) => v >= 0 && v < 1), 'numbers in [0, 1)');
check(seededRandom('x', 2)() !== seededRandom('x', 1)(), 'different seeds differ');
const mean = first.reduce((s, v) => s + v, 0) / first.length;
check(Math.abs(mean - 0.5) < 0.05, `mean near 0.5 (${mean})`);
const buckets = new Array(10).fill(0);
const r = seededRandom('spread');
for (let k = 0; k < 100000; k++) buckets[Math.floor(r() * 10)]++;
check(buckets.every((n) => n > 9500 && n < 10500), `even spread ${buckets}`);
check(floorRandom('s', 1, 'rooms')() !== floorRandom('s', 1, 'monsters')(), 'streams are independent');

// Seeds from the address bar and the daily seed.
const day = new Date('2026-12-17T23:59:00Z');
check(dailySeed(day) === 'daily-2026-12-17', 'daily seed');
check(seedFromSearch('?daily', day) === 'daily-2026-12-17', '?daily');
check(seedFromSearch('?seed=abc', day) === 'abc', '?seed=');
check(seedFromSearch('?touch=1', day) === null, 'no seed asked for');
check(seedFromSearch('?seed=', day) === null, 'empty seed ignored');
check(/^[a-z2-9]{8}$/.test(newSeed()), 'fresh seeds are 8 readable characters');
const list = Array.from({ length: 20 }, (_, k) => k);
const mixed = shuffled(list, seededRandom('shuffle'));
check(mixed.length === 20 && [...mixed].sort((p, q) => p - q).every((v, k) => v === k) && mixed.some((v, k) => v !== k), 'shuffle is a permutation');

// Whole floors.
const seen = new Set();
for (let s = 0; s < 60; s++) {
    const seed = `test-${s}`;
    for (const depth of [1, 3, 7]) {
        const floor = planFloor(seed, depth);
        const print = fingerprint(floor);
        check(print === fingerprint(planFloor(seed, depth)), `${seed} depth ${depth} rebuilds the same`);
        seen.add(print);
        const { dungeon, plan, monsters, potions, cell } = floor;
        const rooms = roomIndexGrid(dungeon);
        check(dungeon.grid[cell.i][cell.j] !== EMPTY, `${seed}/${depth}: hero starts on floor`);
        check(monsters.length > 0 && monsters.filter((m) => isBoss(m.type)).length === 1, `${seed}/${depth}: monsters and one boss`);
        for (const m of monsters) check(!plan.safeRooms.includes(rooms[m.i][m.j]), `${seed}/${depth}: monster in a safe room`);
        check(monsters.every((m, id) => m.id === id), `${seed}/${depth}: monster ids are their order`);
        check(potions.length >= 2 && potions.every((p) => typeof p.potionType === 'string'), `${seed}/${depth}: potions`);
        check(plan.terrain && plan.decor && plan.litRooms && plan.safeRooms, `${seed}/${depth}: plan complete`);
    }
}
check(seen.size === 180, `every seed and depth gives its own floor (${seen.size} of 180)`);

// Another process (another browser, or the server) builds the same floor.
const script = `import { planFloor } from './src/floor-plan.js';
process.stdout.write(JSON.stringify(planFloor('cross-process', 4), (k, v) => (v instanceof Set ? [...v].sort() : v)));`;
const other = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
check(other.status === 0 && other.stdout === fingerprint(planFloor('cross-process', 4)), `same floor in another process ${other.stderr}`);

console.log({ fails, floors: seen.size });
if (fails) process.exitCode = 1;
