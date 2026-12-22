// Water (src/water.js): pools soak whoever stands in them, Shock runs through a whole pool, frost
// freezes it and fire boils it off. Then the same on the shared dungeon's server (room-water.js),
// and the target banner's words for what a monster is doing.
import { Waters, waterSquares, lineSquares, isWet, WET_SECONDS, ICE_SECONDS, DRY_SECONDS } from '../src/water.js';
import { shockDamage } from '../src/ability-rules.js';
import { rollCharacter, FATIGUE } from '../src/character.js';
import { ROOM, EMPTY } from '../src/dungeon.js';
import { seededRandom } from '../src/random.js';
import { MONSTER_TYPES } from '../src/combat.js';
import { FloorRoom } from '../server/floor-room.js';
import { monsterStatus } from '../src/target-banner.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const key = (i, j) => `${i},${j}`;

// A 12 x 12 map with one room (1..10 x 1..5) and a wall down column i = 6 except at j = 1.
const grid = Array.from({ length: 12 }, (_, i) => Array.from({ length: 12 }, (_, j) => (i >= 1 && i <= 10 && j >= 1 && j <= 5 && !(i === 6 && j > 1) ? ROOM : EMPTY)));
const dungeon = { gridSize: 12, grid, doorEdges: new Set() };
const plan = { decor: { pools: [[2, 3], [3, 3], [4, 3], [5, 3], [7, 3]], props: [{ piece: 'puddle', i: 7, j: 4 }, { piece: 'barrel', i: 9, j: 4 }] } };

{ // Which squares hold water, and how they join up.
    const squares = waterSquares(plan);
    check(squares.size === 6 && squares.has('7,4') && !squares.has('9,4'), 'pools and puddles hold water, barrels do not');
    const waters = new Waters(dungeon, plan);
    check(waters.stateAt(2, 3, 0) === 'water' && waters.stateAt(1, 1, 0) === null, 'water, or no water');
    check(waters.pool(3, 3, 0).length === 4, 'a pool is every square joined to it');
    check(waters.pool(7, 3, 0).length === 2, 'the wall splits the water (and a puddle joins the pool beside it)');
}
{ // Wet: standing in water soaks you, and it lasts a while after you step out.
    const waters = new Waters(dungeon, plan);
    const orc = { i: 3, j: 3 };
    check(waters.soak(orc, orc.i, orc.j, 10) && isWet(orc, 10 + WET_SECONDS - 0.1) && !isWet(orc, 10 + WET_SECONDS + 0.1), 'wet for a while after the water');
    check(!waters.soak(orc, orc.i, orc.j, 11), 'already wet');
    check(!waters.soak({}, 1, 1, 0), 'dry ground soaks nobody');
}
{ // Frost freezes the whole pool it touches; ice is not water, and it thaws.
    const waters = new Waters(dungeon, plan);
    const changes = waters.freeze([[2, 3]], 0);
    check(changes.length === 4 && changes.every(([, , state, seconds]) => state === 'ice' && seconds === ICE_SECONDS), 'the cold runs through the pool');
    check(waters.stateAt(5, 3, 1) === 'ice' && !waters.isWater(5, 3, 1) && waters.stateAt(7, 3, 1) === 'water', 'ice there, water across the wall');
    check(waters.stateAt(5, 3, ICE_SECONDS + 1) === 'water', 'the ice thaws');
    check(waters.freeze([[1, 1]], 0).length === 0, 'frost on dry ground changes nothing');
    // Fire on ice melts it; fire on water boils off that square only, cutting the pool.
    check(waters.heat([[3, 3]], 2)[0][2] === 'water' && waters.isWater(3, 3, 2), 'fire melts ice');
    const fresh = new Waters(dungeon, plan);
    check(fresh.heat([[3, 3]], 0)[0][2] === 'dry' && fresh.stateAt(3, 3, 1) === 'dry', 'fire boils water off');
    check(fresh.pool(2, 3, 1).length === 1 && fresh.pool(4, 3, 1).length === 2, 'a boiled-off square cuts the pool in two');
    check(fresh.isWater(3, 3, DRY_SECONDS + 1), 'the water seeps back');
    // What a newcomer is told, and taking it.
    const copy = new Waters(dungeon, plan);
    copy.apply(waters.snapshot(2), 2);
    check(copy.stateAt(5, 3, 2) === 'ice' && copy.isWater(3, 3, 2) && copy.stateAt(5, 3, ICE_SECONDS + 1) === 'water', 'the changes travel to another browser');
}
{ // Shock: strikes the first creature or water in line, then runs through the pool.
    const waters = new Waters(dungeon, plan);
    const a = { i: 3, j: 3, name: 'a' };
    const b = { i: 5, j: 3, name: 'b' };
    const dry = { i: 4, j: 4, name: 'dry' };
    const across = { i: 7, j: 3, name: 'across' };
    const all = [a, b, dry, across];
    const at = (i, j) => all.find((c) => c.i === i && c.j === j);
    const strike = waters.shockStrike({ i: 1, j: 3 }, [1, 0], 6, at, 0);
    check(strike && strike.i === 2 && strike.j === 3 && !strike.creature, 'it strikes the first water');
    const { squares, victims } = waters.conduct(strike.i, strike.j, strike.creature, all, 0);
    check(squares.length === 4 && victims.length === 2 && victims.includes(a) && victims.includes(b), `it reaches everyone in the pool, nobody else (${victims.map((v) => v.name)})`);
    const direct = waters.shockStrike({ i: 4, j: 1 }, [0, 1], 6, at, 0);
    check(direct.creature === null && direct.j === 3, 'water before the dry target');
    const onDry = waters.shockStrike({ i: 4, j: 5 }, [0, -1], 6, at, 0);
    check(onDry.creature === dry && waters.conduct(onDry.i, onDry.j, dry, all, 0).victims.length === 1, 'a target on dry ground takes it alone');
    check(waters.shockStrike({ i: 1, j: 1 }, [0, 1], 1, at, 0) === null, 'nothing in reach');
    waters.freeze([[3, 3]], 0);
    check(waters.shockStrike({ i: 1, j: 3 }, [1, 0], 6, at, 1)?.creature === a, 'ice does not catch it: the bolt goes on to the first creature');
    check(waters.conduct(3, 3, a, all, 1).victims.length === 1, 'and ice does not carry it');
}
check(lineSquares({ i: 2, j: 3 }, { i: 5, j: 3 }).map(([i, j]) => key(i, j)).join(' ') === '3,3 4,3 5,3', 'a breath line');
check(lineSquares({ i: 2, j: 3 }, { i: 5, j: 4 }).length === 0, 'only straight lines');
{ // Shock damage: 1d6 + the Air level, a second d6 when wet.
    const hero = rollCharacter(seededRandom('storm'), 'mage');
    hero.skills.airControl = { level: 3, checks: 0 };
    const six = () => 0.999;
    check(shockDamage(hero, 0, false, six).total === 9 && shockDamage(hero, 0, true, six).total === 15 && shockDamage(hero, 4, true, six).afterArmor === 11, 'dice, wet and armor');
}

// ---- On the server ----
const to = (out, id) => out.filter(([who]) => who === 'all' || who === id || (typeof who === 'object' && who.except !== id)).map(([, m]) => m);
const room = new FloorRoom('water-test', 3);
room.dungeon.blocked = new Set();
// A room that is not safe, at least 7 squares wide and 3 deep.
const index = room.dungeon.rooms.findIndex((r, n) => r.width >= 7 && r.height >= 3 && !room.plan.safeRooms.includes(n));
const r = room.dungeon.rooms[index];
check(index >= 0, 'a room to test in');
const y = r.y + 1;
room.waters.squares = new Set([key(r.x + 2, y), key(r.x + 3, y), key(r.x + 4, y)]);
room.waters.changes.clear();
const tough = (name) => {
    const h = rollCharacter(seededRandom(name), 'mage');
    h.health = h.maxHealth = 1000;
    h.skills.magecraft = { level: 1, checks: 0, ready: false };
    h.skills.airControl = { level: 2, checks: 0, ready: false };
    h.casts = { shock: 10 }; // never fails
    h.fatigue = FATIGUE.rested;
    return h;
};
const caster = room.join('Volt', tough('volt'));
const victim = room.join('Puddle', tough('puddle'));
room.players.get(caster.id).state.cell = { i: r.x, j: y };
for (const m of room.monsters) m.dead = true;
const goblin = MONSTER_TYPES.goblin;
const spawn = (i, j) => {
    const m = { id: room.monsters.length, type: { ...goblin, armor: 0 }, hp: 500, i, j, awake: true, busyUntil: 1e9, attackReadyAt: 1e9, facing: 0, dead: false };
    room.monsters.push(m);
    return m;
};
const wading = [spawn(r.x + 3, y), spawn(r.x + 4, y)];
const dryOne = spawn(r.x + 3, y + 1);
room.players.get(victim.id).state.cell = { i: r.x + 2, j: y };
room.tick(0.05); // everyone in the water is soaked
check(isWet(wading[0], room.time) && !isWet(dryOne, room.time) && isWet(room.players.get(victim.id).state, room.time), 'the server soaks whoever stands in water');
for (const m of room.monsters) m.busyUntil = 0; // still from here on: no more ticks
const cast = room.cast(caster.id, { spell: 'shock', di: 1, dj: 0 });
const shock = to(cast, victim.id).find((m) => m.t === 'shock');
check(to(cast, caster.id).find((m) => m.t === 'cast')?.success, 'the cast succeeds');
check(shock && shock.squares.length === 3 && shock.monsters.length === 2 && shock.players.includes(victim.id), 'everyone hears where the lightning went');
check(wading.every((m) => m.hp < 500) && dryOne.hp === 500, 'both goblins in the water are hurt, the dry one is not');
check(wading.every((m) => m.busyUntil > room.time + 1) && shock.stunned?.length === 2, 'and locked up');
check(to(cast, victim.id).some((m) => m.t === 'hurt' && m.kind === 'shock' && m.player === caster.id), 'the other player in the pool is hurt');
check(to(cast, victim.id).some((m) => m.t === 'paralysed' && m.why === 'shock'), 'and locked up');
// Acid spat across a pool changes nothing.
const spitter = { ...spawn(r.x + 6, y), type: { ...goblin, breath: { element: 'acid' } } };
const spat = [];
room.breathOnWater(spitter, { i: r.x + 2, j: y }, spat);
check(spat.length === 0, 'acid leaves the water alone');
// Frost from a breath freezes the pool: nobody is in water any more, and the goblins are stuck.
const froster = { ...spawn(r.x + 6, y), type: { ...goblin, breath: { element: 'cold' } } };
const frost = [];
room.breathOnWater(froster, { i: r.x + 2, j: y }, frost);
check(frost.some(([, m]) => m.t === 'surface' && m.changes.length === 3) && room.waters.stateAt(r.x + 3, y, room.time) === 'ice', 'frost freezes the pool, for everyone');
check(to(frost, victim.id).some((m) => m.t === 'paralysed' && m.why === 'ice'), 'a player in it is stuck');
// Fire melts a square; a Shock into ice finds the first creature instead.
const fire = [];
room.fireOnWater(r.x + 2, y, fire);
check(fire[0][1].changes[0][2] === 'water', 'fire melts the ice');
// Your own Shock in your own pool: you are hit too, and it is not a betrayal.
room.waters.changes.clear();
room.players.get(caster.id).state.cell = { i: r.x + 2, j: y };
room.players.get(victim.id).state.cell = { i: r.x, j: y + 2 };
room.players.get(caster.id).state.spellReadyAt = 0;
room.time += 2;
const self = room.cast(caster.id, { spell: 'shock', di: 1, dj: 0 });
check(to(self, caster.id).some((m) => m.t === 'hurt' && m.kind === 'shock' && m.player === caster.id), 'you shock yourself in your own pool');
room.players.get(caster.id).hero.health = 1;
room.players.get(caster.id).state.spellReadyAt = 0;
room.time += 2;
const fell = room.cast(caster.id, { spell: 'shock', di: 1, dj: 0 });
check(to(fell, caster.id).some((m) => m.t === 'fallen' && m.id === caster.id) && !to(fell, caster.id).some((m) => m.t === 'award' && m.id === 'betrayal'), 'falling to your own lightning is no betrayal');
const late = room.join('Late', tough('late'));
const welcome = to(late.out, late.id).find((m) => m.t === 'welcome');
check(Array.isArray(welcome.surfaces), 'a newcomer is told how the water stands');

{ // The banner's words.
    const orc = { type: { name: 'hill orc' }, awake: true };
    check(monsterStatus(orc, 0)[0] === 'Hunting', 'hunting');
    check(monsterStatus({ ...orc, awake: false }, 0)[0] === 'Asleep', 'asleep');
    check(monsterStatus({ ...orc, intent: { what: 'attack', until: 1 }, stunnedUntil: 2 }, 0.5)[0] === 'Winding up a blow', 'a wind-up comes first');
    check(monsterStatus({ ...orc, intent: { what: 'attack', until: 1 }, stunnedUntil: 2 }, 1.5)[0] === 'Stunned', 'then stunned');
    check(monsterStatus({ type: { name: 'lich', breath: { spell: true } }, intent: { what: 'breath', until: 1 } }, 0)[0] === 'Chanting a frost bolt', 'a frost bolt is chanted');
    check(monsterStatus({ ...orc, heldUntil: 1, heldBy: 'ice' }, 0)[0] === 'Frozen in the ice', 'frozen');
    check(monsterStatus({ ...orc, wetUntil: 5 }, 0).join(' · ') === 'Hunting · Wet', 'and wet');
}

console.log(fails ? `${fails} water checks failed` : 'all water checks passed');
process.exitCode = fails ? 1 : 0;
