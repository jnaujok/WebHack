// The Warden of floor 25 and his house rules (src/warden.js), the Off Switch he guards, the climb out
// with it (src/climb.js) and winning, in the rules and on the shared dungeon's server.
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { RULES, didRight, runRules, wordsOf } from '../src/warden.js';
import { HOLD_SECONDS, HUNT, SWITCH, clearFloor, nextHunters, restingPlace, startSquare } from '../src/climb.js';
import { BOSSES, felt, isHard, livingBoss } from '../src/bosses.js';
import { MONSTER_TYPES, monsterType } from '../src/combat.js';
import { canMove } from '../src/dungeon.js';
import { planFloor } from '../src/floor-plan.js';
import { contextHint } from '../src/hints.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';
import { FloorRoom } from '../server/floor-room.js';
import { Leaderboard } from '../server/leaderboard.js';
import { attachMultiplayer } from '../server/multiplayer.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const hero = (name) => ({ ...rollCharacter(seededRandom(name), 'warrior'), name, health: 500, maxHealth: 500 });
const to = (out, id) => out.filter(([who]) => who === 'all' || who === id || who === 'run' || (typeof who === 'object' && who.except !== id)).map(([, message]) => message);

// ---- The house rules ----
const { rules } = BOSSES.warden;
// Plays one rule with a hero who does `act(hero, seconds since the rule began)`. Returns the verdict event.
function judged(key, polite, act, at = { i: 6, j: 5 }) {
    const boss = { id: 0, type: monsterType('warden'), i: 5, j: 5, busyUntil: 0, rule: { key, polite, from: 0, until: rules.holds, records: new Map() } };
    const me = { ...at, swings: 0 };
    const events = [];
    for (let now = 0; now < rules.holds + 0.1; now += 0.05) {
        act(me, now);
        runRules({ inArena: () => true }, boss, { rules }, [me], now, (event) => events.push(event));
    }
    return { verdict: events.find((e) => e.type === 'verdict'), boss };
}
const right = (...args) => judged(...args).verdict.right.length === 1;
const still = () => {};
const pacing = (me, now) => (me.i = 6 + (Math.floor(now) % 2));
const hitting = (me, now) => (me.swings = Math.floor(now / 0.6));
check(right('walk', false, pacing) && !right('walk', false, still), 'no standing still');
check(right('halt', false, still) && !right('halt', false, pacing), 'nobody moves');
check(right('close', false, still) && !right('close', false, still, { i: 9, j: 5 }), 'stay close');
check(right('back', false, still, { i: 8, j: 5 }) && !right('back', false, still), 'keep back');
check(right('hands', false, still) && !right('hands', false, hitting) && right('hands', false, (me, now) => (hitting(me, now), pacing(me, now * 2))), 'no hitting twice without a step in between');
check(right('walk', true, still) && !right('walk', true, pacing) && right('back', true, still) && right('halt', true, pacing), 'a polite rule is a lie: break it');
check(Object.entries(RULES).every(([key, rule]) => rule.says === wordsOf({ key, polite: false }) && (key === 'hands' ? !rule.asks : rule.asks === wordsOf({ key, polite: true }))), 'every rule has its words');
check(didRight({ key: 'close', polite: false }, { far: 2 }) && !didRight({ key: 'close', polite: true }, { far: 2 }), 'polite turns right into wrong');
{
    const { boss } = judged('halt', false, still);
    check(boss.softUntil > rules.holds + 4 && !isHard(boss, [boss], rules.holds + 1) && isHard(boss, [boss], rules.holds + rules.soft + 1), 'his shield comes down for whoever got it right');
    check(felt({ ...boss, hard: true }, 40) < 10, 'behind it he feels next to nothing');
    check(!(judged('halt', false, pacing).boss.softUntil > 0), 'and stays up for whoever did not');
}
check(contextHint({ rule: { words: 'NOBODY MOVES!', left: 2, on: true } }).urgent, 'the rule is on screen');

// ---- The climb ----
for (let s = 0; s < 40; s++) {
    const depth = 1 + (s % 25);
    const floor = planFloor(`climb-${s}`, depth);
    const { dungeon, plan } = floor;
    const start = startSquare(dungeon);
    check(start.i === floor.cell.i && start.j === floor.cell.j, `${s}: the way up is where you start`);
    clearFloor(floor);
    dungeon.blocked = new Set(plan.decor.blocked.map(([i, j]) => `${i},${j}`));
    const merchants = new Set((plan.market?.merchants ?? []).map((m) => `${m.i},${m.j}`));
    const seen = new Set([`${plan.stairs.i},${plan.stairs.j}`]);
    const queue = [plan.stairs];
    for (const { i, j } of queue) {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const square = `${i + di},${j + dj}`;
            if (seen.has(square) || merchants.has(square) || !canMove(dungeon, i, j, di, dj)) continue;
            seen.add(square);
            queue.push({ i: i + di, j: j + dj });
        }
    }
    check(seen.has(`${start.i},${start.j}`), `${s}: it can be reached from the stairs`);
    check(!floor.monsters.length && !floor.potions.length && !dungeon.locked.size, `${s}: the floor is as they left it`);
    const rest = restingPlace(dungeon, plan.stairs, plan.stairs);
    check(rest.i !== plan.stairs.i || rest.j !== plan.stairs.j, `${s}: the switch never lies on the stairs`);
    const hunt = {};
    const none = (i, j) => merchants.has(`${i},${j}`); // the game keeps them off a merchant's square too
    check(!nextHunters({ dungeon, monsters: [] }, depth, plan.stairs, hunt, 0, none), `${s}: a moment's peace`);
    const wave = nextHunters({ dungeon, monsters: [] }, depth, plan.stairs, hunt, HUNT.first, none);
    check(wave && MONSTER_TYPES[wave.type] && wave.squares.every((q) => seen.has(`${q.i},${q.j}`)), `${s}: then they come`);
    const crowd = Array.from({ length: 3 }, () => ({ awake: true, type: monsterType('jailHound') }));
    check(!nextHunters({ dungeon, monsters: crowd }, depth, plan.stairs, { at: 0 }, 1, none), `${s}: but not without end`);
    check(!nextHunters({ dungeon, monsters: [] }, depth, null, { at: 0 }, 1, none), `${s}: nor to a safe room`);
}

// ---- The server ----
const wardenRoom = (scores) => {
    const room = new FloorRoom('warden-room', 25, { scores });
    const [ana, bo] = ['Ana', 'Bo'].map((name) => room.join(name, hero(name), `token-${name}`).id);
    return { room, ana, bo, boss: livingBoss(room.monsters) };
};
{
    const { room, ana, bo, boss } = wardenRoom();
    const post = room.plan.bossPost;
    const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => ({ i: post.i + di, j: post.j + dj, di, dj })).find(({ di, dj }) => canMove(room.dungeon, post.i, post.j, di, dj));
    room.players.get(ana).state.cell = { i: spot.i, j: spot.j };
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0, slamReadyAt: 999, attackReadyAt: 999, ruleAt: 0 });
    const out = [];
    for (let t = 0; t < 0.2; t += 0.05) out.push(...room.tick(0.05));
    const called = to(out, ana).find((m) => m.ev === 'rule');
    check(called && RULES[called.rule.key] && !called.rule.polite && called.holds === rules.holds, 'everyone hears the rule');
    boss.rule.key = 'halt';
    out.length = 0;
    for (let t = 0; t < rules.reads + rules.holds + 0.2; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, ana).find((m) => m.ev === 'verdict')?.right.join() === String(ana) && !to(out, ana).some((m) => m.kind === 'rule'), 'and who kept it (nobody asks those outside)');
    boss.rule = { key: 'walk', polite: false, from: 0, until: room.time + 0.1, records: new Map([[ana, { at: `${spot.i},${spot.j}`, since: 0, swings: 0, moves: 0, stood: 9, near: 1, far: 1, row: 0 }]]) };
    out.length = 0;
    for (let t = 0; t < 0.3; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, ana).some((m) => m.t === 'hurt' && m.kind === 'rule' && m.damage === 150) && !to(out, bo).some((m) => m.t === 'hurt'), 'whoever broke it pays');

    // The switch.
    out.length = 0;
    room.killMonster(boss, ana, out);
    const item = to(out, bo).find((m) => m.t === 'items')?.items.find((it) => it.kind === SWITCH);
    check(item && !room.pickup(ana).length, 'he drops the Off Switch, and walking over it does not take it');
    check(!room.takeSwitch(bo).length, 'it has to be within reach');
    room.players.get(ana).state.cell = { i: item.i, j: item.j };
    room.collapseAt = room.time + 20;
    const taken = room.takeSwitch(ana);
    check(room.carrier.id === ana && to(taken, bo).some((m) => m.t === 'switch' && m.by === ana) && taken.some(([who]) => who === 'run'), 'whoever takes it has it, and the whole run hears');
    check(room.wayUp && room.collapseIn === HOLD_SECONDS && !room.warned.has(60), 'the way up opens, and the floor holds long enough');
    check(!room.mayClimb(ana), 'the way up is where the floor starts');
    out.length = 0;
    for (let t = 0; t < HUNT.first + 0.2; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, ana).some((m) => m.t === 'spawned') && to(out, ana).some((m) => m.t === 'hunters') && !to(out, bo).some((m) => m.t === 'hunters'), 'the staff come after the carrier');
    const fell = room.fall(room.players.get(ana), 'a turnkey');
    check(!room.carrier && to(fell, bo).some((m) => m.t === 'items' && m.items[0].kind === SWITCH), 'whoever falls drops it');
    room.players.get(bo).state.cell = { ...to(fell, bo).find((m) => m.t === 'items').items[0] };
    room.takeSwitch(bo);
    check(room.carrier.id === bo && !room.holdsSwitch(), 'and a friend can carry on');
    const left = room.leave(bo);
    check(left.some(([, m]) => m.t === 'items') && room.holdsSwitch(), 'whoever leaves drops it too');
}
{
    const room = new FloorRoom('warden-room', 9, { cleared: true });
    const { id, out } = room.join('Ana', hero('Ana'), null, { fromBelow: true, carries: true });
    const welcome = to(out, id).find((m) => m.t === 'welcome');
    check(welcome.carries && welcome.wayUp && welcome.monsters.length && welcome.monsters.every((m) => m.dead) && !welcome.items.length && welcome.looted.length, 'a floor reached from below is empty');
    const { cell } = room.players.get(id).state;
    check(cell.i === room.plan.stairs.i && cell.j === room.plan.stairs.j && !room.stairsSealedFor(id), 'and they arrive on the stairs');
}
{
    const scores = new Leaderboard();
    scores.arrive('warden-room', 'deep', { name: 'Deep', calling: 'mage', depth: 40 });
    const room = new FloorRoom('warden-room', 1, { cleared: true, scores });
    const { id: ana } = room.join('Ana', hero('Ana'), 'token-Ana', { fromBelow: true, carries: true });
    const { id: bo } = room.join('Bo', hero('Bo'), 'token-Bo', { fromBelow: true });
    check(!room.walkOut(ana).length, 'not from here');
    for (const id of [ana, bo]) room.players.get(id).state.cell = { ...room.start };
    check(!room.walkOut(bo).length, 'not without the switch');
    const won = to(room.walkOut(ana), bo).find((m) => m.t === 'won');
    check(won?.by === ana && won.winners.join() === `${ana},${bo}`, 'the carrier wins it for everyone beside them');
    const top = scores.top('warden-room');
    check(top.map((r) => r.name).join() === 'Ana,Bo,Deep' && top[0].won && !top[2].won, 'winners lead the board');
}

// ---- Over the wire ----
{
    const server = createServer();
    const mp = attachMultiplayer(server);
    await new Promise((resolve) => server.listen(0, resolve));
    const socket = new WebSocket(`ws://localhost:${server.address().port}/play`);
    const heard = [];
    socket.on('message', (data) => heard.push(JSON.parse(data)));
    await new Promise((resolve) => socket.on('open', resolve));
    const until = async (test) => {
        for (let n = 0; n < 100; n++) {
            const found = heard.find(test);
            if (found) return found;
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return null;
    };
    const send = (message) => socket.send(JSON.stringify(message));
    const join = (depth, up) => send({ t: 'join', seed: 'wire', depth, name: 'Ana', hero: hero('Ana'), token: 'token-Ana', up });
    join(3);
    const { id } = await until((m) => m.t === 'welcome');
    join(2, true);
    check(await until((m) => m.t === 'error' && /way up/.test(m.error)), 'the way up is shut without the switch');
    const room = mp.dungeon.room('wire', 3);
    for (const m of room.monsters) m.dead = true;
    room.wayUp = true;
    Object.assign(room.players.get(id).state, { carries: true, cell: { ...room.start } });
    join(4);
    check(await until((m) => m.t === 'error' && /only goes up/.test(m.error)), 'the switch does not go down');
    join(2, true);
    const up = await until((m) => m.t === 'welcome' && m.depth === 2);
    check(up?.carries && up.monsters.every((m) => m.dead), 'it goes up with whoever has it');
    socket.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    check(mp.dungeon.rooms.has('wire:2'), 'a dropped switch waits for somebody to come back');
    mp.dungeon.room('wire', 2).collapseAt = 0;
    await new Promise((resolve) => setTimeout(resolve, 200));
    check(!mp.dungeon.rooms.has('wire:2'), 'until the floor collapses');
    mp.stop();
    server.close();
}

console.log({ fails });
if (fails) process.exitCode = 1;
