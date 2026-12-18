// The shared dungeon's leaderboard (server/leaderboard.js) and the rooms that feed it.
import { Leaderboard, MAX_RUNS } from '../server/leaderboard.js';
import { Dungeon } from '../server/multiplayer.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

const board = new Leaderboard();
check(!board.arrive('run', 'a', { name: 'Ana', calling: 'warrior', depth: 1 }), 'the first arrival takes no lead from anyone');
board.arrive('run', 'b', { name: 'Bo', calling: 'mage', depth: 1 });
board.kill('run', 'b');
check(board.top('run').map((r) => r.name).join() === 'Bo,Ana', 'same floor: more kills ranks higher');
check(board.arrive('run', 'a', { name: 'Ana', calling: 'warrior', depth: 2 }), 'going deeper takes the lead');
check(board.top('run')[0].name === 'Ana' && board.top('run')[0].rank === 1, 'the deepest leads');
board.fall('run', 'a', 'a troll');
check(board.top('run')[0].fallen === 'a troll', 'a fall is remembered');
board.arrive('run', 'c', { name: 'Cy', calling: 'priest', depth: 2 });
check(board.top('run').map((r) => r.name).join() === 'Ana,Cy,Bo', 'ties go to whoever got there first');
check(board.top('other').length === 0, 'each run has its own board');
for (let n = 0; n < MAX_RUNS + 5; n++) board.arrive(`old${n}`, 'x', { name: 'X', calling: 'warrior', depth: 1 });
check(board.runs.size === MAX_RUNS && !board.runs.has('run'), 'old runs are forgotten');

// Rooms feed it: arrivals, kills and falls; a browser sees its own row, never anyone's token.
const dungeon = new Dungeon();
const hero = (name) => {
    const h = rollCharacter(seededRandom(name), 'warrior');
    h.health = h.maxHealth = 1000;
    return h;
};
const top = dungeon.room('feed', 1);
const ana = top.join('Ana', hero('ana'), 'token-ana');
const bo = top.join('Bo', hero('bo'), 'token-bo');
const out = [];
top.killMonster(top.monsters[0], ana.id, out);
top.killMonster(top.monsters[1], bo.id, out);
top.killMonster(top.monsters[2], bo.id, out); // Bo leads floor 1
const deeper = dungeon.room('feed', 2);
const anaDown = deeper.join('Ana', hero('ana'), 'token-ana');
check(anaDown.out.some(([, m]) => m.t === 'announce' && m.text.includes('Ana') && /lead/i.test(m.text)), 'the announcer calls a new leader');
top.fall(top.players.get(bo.id), 'Ana', { killer: top.players.get(ana.id) });
const rows = dungeon.leaderboard('feed', 'token-bo');
check(rows[0].name === 'Ana' && rows[0].depth === 2 && rows[0].kills === 1 && rows[0].crawlers === 1, `kills and betrayals count (${JSON.stringify(rows[0])})`);
check(rows[1].you && !rows[0].you && rows.every((r) => !('token' in r)), 'your own row is marked, and no tokens are sent');
check(rows[1].fallen === 'Ana', 'who killed you is on the board');

console.log({ fails });
if (fails) process.exitCode = 1;
