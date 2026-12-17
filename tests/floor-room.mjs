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

console.log({ fails, ...seen, targets: seen.targets.size });
if (fails) process.exitCode = 1;
