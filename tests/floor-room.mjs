// A floor room on the server (server/floor-room.js): players join and leave, legal steps are
// relayed and illegal ones corrected, and the server's monsters hunt the players and hurt them.
import { FloorRoom } from '../server/floor-room.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';
import { canMove } from '../src/dungeon.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const hero = (name) => {
    const h = rollCharacter(seededRandom(name), 'warrior');
    h.health = h.maxHealth = 1000; // tough enough to watch for a while
    return h;
};
const to = (out, id) => out.filter(([who]) => who === 'all' || who === id || (typeof who === 'object' && who.except !== id)).map(([, m]) => m);

const room = new FloorRoom('room-test', 2);
const a = room.join('Ana', hero('ana'));
const welcome = to(a.out, a.id).find((m) => m.t === 'welcome');
check(welcome && welcome.seed === 'room-test' && welcome.depth === 2 && welcome.players.length === 1 && welcome.monsters.length > 5, 'the first player is welcomed with the floor');
const b = room.join('Bo', hero('bo'));
check(to(b.out, a.id).some((m) => m.t === 'joined' && m.player.name === 'Bo'), 'the others hear of a newcomer');
check(!to(b.out, b.id).some((m) => m.t === 'joined'), 'a newcomer is not told of themselves');
check(to(b.out, b.id).find((m) => m.t === 'welcome').players.length === 2, 'the newcomer sees who is here');

// Steps: a legal one is relayed to the others; a jump or a wall is corrected.
const { start } = room;
const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([di, dj]) => canMove(room.dungeon, start.i, start.j, di, dj));
const step = room.move(a.id, start.i + open[0], start.j + open[1]);
check(to(step, b.id).some((m) => m.t === 'moved' && m.id === a.id) && !to(step, a.id).some((m) => m.t === 'moved'), 'a step is relayed to the others only');
const jump = room.move(a.id, start.i + 5, start.j);
check(to(jump, a.id).some((m) => m.t === 'correct' && m.i === start.i + open[0]), 'a jump is put back');
check(room.players.get(a.id).state.cell.i === start.i + open[0], 'the server keeps the legal square');

// Monsters: wake them all and bring them to the start room; they must come for the players.
for (const m of room.monsters) m.awake = true;
const seen = { steps: 0, attacks: 0, hurt: 0, targets: new Set() };
for (let t = 0; t < 60 && !(seen.hurt > 3 && seen.targets.size === 2); t += 0.05) {
    for (const [, message] of room.tick(0.05)) {
        if (message.t === 'steps') seen.steps += message.m.length;
        if (message.t === 'monster' && message.ev === 'attack') {
            seen.attacks++;
            seen.targets.add(message.target);
        }
        if (message.t === 'hurt') seen.hurt++;
    }
}
check(seen.steps > 20, `monsters walk (${seen.steps} steps)`);
check(seen.attacks > 0 && seen.hurt > 0, `monsters attack and wound (${seen.attacks} attacks, ${seen.hurt} wounds)`);
check(room.players.get(a.id).hero.health < 1000 || room.players.get(b.id).hero.health < 1000, 'the server keeps the wounds');

// Leaving.
const left = room.leave(a.id);
check(to(left, b.id).some((m) => m.t === 'left' && m.id === a.id) && room.players.size === 1, 'leaving is announced');
room.leave(b.id);
check(room.empty, 'the room is empty');

// Same seed and depth: the same floor as the browsers build.
const again = new FloorRoom('room-test', 2);
check(JSON.stringify(again.monsterList()) === JSON.stringify(new FloorRoom('room-test', 2).monsterList()), 'rooms of one seed and depth agree');

// ---- Players' attacks ----
// Two players and a monster side by side in an open spot; the clock runs only for the blows.
const arena = new FloorRoom('arena-test', 3);
for (const m of arena.monsters) m.dead = true; // nobody else interferes
const p1 = arena.join('Ana', hero('ana')).id;
const p2 = arena.join('Bo', hero('bo')).id;
const isOpen = (i, j) => canMove(arena.dungeon, i, j, 0, 1) && canMove(arena.dungeon, i, j + 1, 0, 1);
let spot = null;
for (let i = 1; i < arena.dungeon.gridSize - 1 && !spot; i++) {
    for (let j = 1; j < arena.dungeon.gridSize - 3 && !spot; j++) {
        if (isOpen(i, j) && !arena.isSafe(i, j) && !arena.isSafe(i, j + 1) && !arena.isSafe(i, j + 2)) spot = { i, j };
    }
}
check(spot, 'the arena has three open squares in a row');
const victim = arena.monsters[0];
Object.assign(victim, { i: spot.i, j: spot.j + 1, dead: false, awake: true, hp: 10000, busyUntil: 1e9 });
arena.players.get(p1).state.cell = { i: spot.i, j: spot.j };
const run = (seconds) => {
    const out = [];
    for (let t = 0; t < seconds; t += 0.05) out.push(...arena.tick(0.05));
    return out;
};
check(arena.attack(p1, 1, 1).length === 0 && arena.players.get(p1).state.attackReadyAt === 0, 'diagonal swings are ignored');
const swing = arena.attack(p1, 0, 1);
check(to(swing, p2).some((m) => m.t === 'swing' && m.id === p1), 'the others see the swing');
check(arena.attack(p1, 0, 1).length === 0, 'no second swing before the cooldown');
const struck = [];
for (let n = 0; n < 40; n++) {
    const out = run(1.3);
    struck.push(...to(out, p1).filter((m) => m.t === 'struck'));
    arena.attack(p1, 0, 1);
}
const hits = struck.filter((m) => m.hit && m.damage > 0);
check(struck.length >= 30, `blows land on the monster (${struck.length})`);
check(hits.length > 0 && victim.hp < 10000 && hits.at(-1).hp === victim.hp, 'hits wound it and report its health');
check(struck.some((m) => !m.hit), 'some blows miss');

// A kill: the server says who made it.
victim.hp = 1;
victim.type = { ...victim.type, dodge: -100, armor: 0 };
arena.attack(p1, 0, 1);
const kill = run(1.3);
check(to(kill, p2).some((m) => m.t === 'died' && m.id === victim.id && m.by === p1), 'everyone hears who killed it');

// Spells and traps the browser settled: trusted up to a limit, the kill is the server's.
const other = arena.monsters[1];
Object.assign(other, { dead: false, hp: 30 });
check(to(arena.damage(p2, other.id, 12, 'bolt'), p1).some((m) => m.t === 'struck' && m.hp === 18 && m.source === 'bolt'), 'reported damage wounds a monster');
check(arena.damage(p2, other.id, -5, 'bolt').length === 0 && other.hp === 18, 'no healing by negative damage');
check(to(arena.damage(p2, other.id, 1e9, 'bolt'), p1).some((m) => m.t === 'died' && m.by === p2), 'a huge report is capped but still kills this one');

// PvP: outside the safe rooms a blow lands on another player.
arena.players.get(p2).state.cell = { i: spot.i, j: spot.j + 1 };
const pvp = [];
for (let n = 0; n < 30 && !pvp.some((m) => m.t === 'hurt'); n++) {
    arena.attack(p1, 0, 1);
    pvp.push(...to(run(1.3), p2));
}
const wound = pvp.find((m) => m.t === 'hurt');
check(wound && wound.player === p1 && wound.name === 'Ana' && wound.health === arena.players.get(p2).hero.health, 'players can wound each other outside safe rooms');
// ...but not in a safe room.
const safeRoom = arena.plan.safeRooms[0];
const safeCells = [];
for (let i = 0; i < arena.dungeon.gridSize; i++) for (let j = 0; j < arena.dungeon.gridSize; j++) if (arena.roomIndex[i][j] === safeRoom) safeCells.push({ i, j });
const pair = safeCells.find((c) => safeCells.some((d) => d.i === c.i && d.j === c.j + 1) && canMove(arena.dungeon, c.i, c.j, 0, 1) && !arena.isMerchant(c.i, c.j + 1));
check(pair, 'the safe room has two squares side by side');
arena.players.get(p1).state.cell = { ...pair };
arena.players.get(p2).state.cell = { i: pair.i, j: pair.j + 1 };
const before = arena.players.get(p2).hero.health;
let refused = false;
for (let n = 0; n < 10; n++) {
    arena.attack(p1, 0, 1);
    const out = run(1.3);
    refused ||= to(out, p1).some((m) => m.t === 'struck' && m.safe);
}
check(refused && arena.players.get(p2).hero.health === before, 'no fighting in safe rooms');

// What a browser reports about its own hero.
check(arena.health(p2, 5).length === 0 && arena.players.get(p2).hero.health === 5, 'reported health is kept');
check(arena.health(p2, 1e6).length === 0 && arena.players.get(p2).hero.health === arena.players.get(p2).hero.maxHealth, 'health is capped at the maximum');
check(arena.health(p2, 0).some(([, m]) => m.t === 'fallen' && m.id === p2) && arena.players.get(p2).state.dead, 'reporting 0 health is falling');
check(arena.health(p2, 50).length === 0 && arena.players.get(p2).state.dead, 'the fallen stay fallen');
const newSheet = { ...hero('ana'), name: 'Ana', health: 77 };
arena.sheet(p1, newSheet);
check(arena.players.get(p1).hero === newSheet && arena.players.get(p1).hero.health === 77, 'a new character sheet replaces the old one');
check(to(arena.join('Cy', hero('cy')).out, p1).find((m) => m.t === 'joined').player.calling === 'warrior', 'newcomers are described with their calling');

console.log({ fails, ...seen, targets: seen.targets.size });
if (fails) process.exitCode = 1;
