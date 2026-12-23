// Floor bosses (src/bosses.js, src/monster-ai.js, server/room-boss.js): one on every floor beside
// the sealed stairs, its entrance, slam, call for help and walk home, and what beating it is worth
// in the shared dungeon.
import { readFileSync } from 'node:fs';
import {
    ARENA_SIZE, BOSSES, CALM_SECONDS, RANKS, bossHealth, bossKeyFor, helpSquares, isBoss, livingBoss, rankFor, slamDamage, slamSquares,
} from '../src/bosses.js';
import { MONSTER_TYPES, distanceMap, monsterType } from '../src/combat.js';
import { EMPTY, ROOM, roomIndexGrid } from '../src/dungeon.js';
import { planFloor } from '../src/floor-plan.js';
import { runMonsters } from '../src/monster-ai.js';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { BOX_TYPES, rollBox } from '../src/loot.js';
import { FloorRoom } from '../server/floor-room.js';
import { Leaderboard } from '../server/leaderboard.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

// ---- The table ----
for (const [key, boss] of Object.entries(BOSSES)) {
    check(MONSTER_TYPES[key]?.weight === 0, `${key} is a monster that only appears as a boss`);
    check(boss.title && boss.intro, `${key} has an announcement`);
    if (boss.calls) check(!!MONSTER_TYPES[boss.calls.type], `${key} calls a real monster`);
}
check(bossKeyFor(1) === 'grubb' && bossKeyFor(2) === 'troll', 'Grubb has floor 1');
check([1, 3, 4, 6, 7, 9, 10, 15, 16, 21, 22, 40].map(rankFor).join() === '0,0,1,1,2,2,3,3,4,4,5,5', 'ranks by floor');
check(RANKS.length === 6 && BOX_TYPES.boss && Object.keys(rollBox({ type: 'boss', tier: 5 }, [], Math.random, 25)).length > 0, 'a Boss Box opens');
check(!!ACHIEVEMENTS.grubb, 'beating Grubb is an achievement');
check(bossHealth(50, 1) === 50 && bossHealth(50, 3) === 110, 'more health for more heroes');
check(slamDamage(BOSSES.grubb.slam, { maxHealth: 14 }).afterArmor === 5 && slamDamage(BOSSES.grubb.slam, { maxHealth: 5 }).afterArmor === 3, 'a slam takes a share of full health');

// ---- Every floor has one, alone in its room and never out of reach (the stairs are sealed) ----
let roomy = 0;
let floors = 0;
for (let s = 0; s < 60; s++) {
    for (const depth of [1, 2, 5, 8, 12, 25]) {
        const { dungeon, plan, monsters, cell } = planFloor(`boss-${s}`, depth);
        const at = `boss-${s}/${depth}`;
        const rooms = roomIndexGrid(dungeon);
        const bosses = monsters.filter((m) => isBoss(m.type));
        check(bosses.length === 1 && bosses[0].type.key === bossKeyFor(depth), `${at}: one boss, the right one`);
        const [boss] = bosses;
        if (!boss) continue;
        floors++;
        check(monsters.every((m) => (rooms[m.i][m.j] === plan.bossRoom) === (m === boss)), `${at}: the boss is alone in its room`);
        check(boss.i !== plan.stairs.i || boss.j !== plan.stairs.j, `${at}: not on the stairs`);
        check(plan.bossPost.i === boss.i && plan.bossPost.j === boss.j, `${at}: its post is remembered`);
        const reach = distanceMap(dungeon, cell);
        check(reach.has(`${boss.i},${boss.j}`) && reach.has(`${plan.stairs.i},${plan.stairs.j}`), `${at}: a hero can walk to it and to the stairs`);
        for (const m of monsters) check(!dungeon.blocked.has(`${m.i},${m.j}`), `${at}: nothing stands inside furniture`);
        const { width, height } = dungeon.rooms[plan.bossRoom];
        if (Math.min(width, height) >= ARENA_SIZE) roomy++;
    }
}
check(roomy / floors > 0.8, `most bosses have room to fight (${roomy} of ${floors})`);

// ---- Its turns, in an open hall whose first 11 columns are the arena ----
const ROOM_SIZE = 11;
const open = () => {
    const { dungeon } = planFloor('boss-0', 1);
    const grid = dungeon.grid.map((column, i) => column.map((_, j) => (i < ROOM_SIZE + 12 && j < ROOM_SIZE ? ROOM : EMPTY)));
    return { ...dungeon, grid, blocked: new Set(), locked: new Set() };
};
const arena = () => {
    const boss = { id: 0, type: monsterType('grubb'), hp: 50, i: 5, j: 5, awake: false, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false };
    const floor = { dungeon: open(), monsters: [boss], isSafe: () => false, isMerchant: () => false, inArena: (i) => i < ROOM_SIZE, bossPost: { i: 5, j: 5 } };
    const events = [];
    let time = 0;
    const run = (heroes, seconds) => {
        const until = time + seconds;
        for (; time < until; time += 0.05) runMonsters(floor, heroes, time, 0.05, (event) => events.push({ ...event, time }));
    };
    return { boss, floor, events, run, count: (type) => events.filter((e) => e.type === type).length, now: () => time };
};
{
    const { boss, events, run, count } = arena();
    const hero = { i: 5, j: 8, dead: false, sight: 6, id: 1 };
    run([hero], 12);
    check(count('entrance') === 1, `one entrance (${count('entrance')})`);
    const slams = events.filter((e) => e.type === 'slam');
    check(slams.length >= 2 && count('attack') > 0, `it slams between ordinary blows (${slams.length} slams, ${count('attack')} blows)`);
    check(slams.every((e) => e.squares.some((q) => q.i === hero.i && q.j === hero.j) && e.squares.length === 3), 'a slam covers the hero and the squares either side');
    check(slams.slice(1).every((e, n) => e.time - slams[n].time >= BOSSES.grubb.slam.cooldown - 0.1), 'slams are spaced out');
    const quiet = (e) => events.some((o) => (o.type === 'attack' || o.type === 'step') && o.time > e.time && o.time < e.time + BOSSES.grubb.slam.windup + BOSSES.grubb.slam.recover - 0.1);
    check(!slams.some(quiet), 'it does nothing else while it slams and recovers');

    // Half health: help, once.
    boss.hp = 25;
    run([hero], 8);
    check(count('call') === 1 && events.find((e) => e.type === 'call').squares.length === 2, 'at half health it calls two goblins, once');

    // The hero leaves: after a while it walks home, heals and sleeps. A blow on the way turns it back.
    boss.i = 9;
    const away = { ...hero, i: 21, j: 5 };
    run([away], CALM_SECONDS + 1);
    check(boss.returning, 'with everyone gone it turns for home');
    boss.hp -= 1;
    run([away], 0.1);
    check(!boss.returning && boss.awake, 'hurt on its way, it comes back for more');
    run([away], CALM_SECONDS + 20);
    check(count('calmed') === 1 && boss.i === 5 && boss.j === 5 && !boss.awake && boss.hp === boss.type.maxHp, 'it goes home, heals and sleeps');
    run([hero], 6);
    check(count('entrance') === 2, 'coming back wakes it again');
    boss.hp = 20;
    run([hero], 6);
    check(count('call') === 1, 'the goblins come only once');
}
{
    // With everyone dead it still goes home.
    const { boss, run, count } = arena();
    run([{ i: 5, j: 8, dead: false, sight: 6 }], 3);
    run([{ i: 5, j: 8, dead: true, sight: 6 }], CALM_SECONDS + 15);
    check(count('calmed') === 1 && !boss.awake, 'with every hero dead it goes back to sleep');
}
{
    // Walls.
    const dungeon = open();
    check(slamSquares(dungeon, { i: 0, j: 0 }, [1, 0]).length === 2, 'at the edge of the room a slam covers two squares');
    check(slamSquares(dungeon, { i: 0, j: 0 }, [-1, 0]).length === 0, 'no slam through a wall');
    check(helpSquares(dungeon, { i: 0, j: 0 }, 2, (i, j) => i === 1 && j === 0).every((q) => !(q.i === 1 && q.j === 0)), 'help never lands on someone');
}

// ---- The shared dungeon ----
const to = (out, id) => out.filter(([who]) => who === 'all' || who === id).map(([, m]) => m);
const hero = (name) => Object.assign(rollCharacter(seededRandom(name), 'warrior'), { health: 1000, maxHealth: 1000 });
{
    const scores = new Leaderboard();
    const room = new FloorRoom('boss-room', 1, { scores });
    const ids = ['Ana', 'Bo', 'Cy'].map((name) => room.join(name, hero(name)).id);
    const [ana, bo, cy] = ids.map((id) => room.players.get(id));
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    const base = boss.type.maxHp;
    check(room.stairsSealedFor(ana.id), 'the stairs are sealed');
    const { x, y, width, height } = room.dungeon.rooms[room.plan.bossRoom];
    const free = [];
    for (let i = x; i < x + width; i++) for (let j = y; j < y + height; j++) if (!room.dungeon.blocked.has(`${i},${j}`) && (i !== boss.i || j !== boss.j)) free.push({ i, j });
    free.sort((a, b) => Math.abs(a.i - boss.i) + Math.abs(a.j - boss.j) - Math.abs(b.i - boss.i) - Math.abs(b.j - boss.j));
    ana.state.cell = { ...free[0] };
    bo.state.cell = { ...free[free.length - 1] };
    const heard = [];
    const run = (seconds) => {
        for (let t = 0; t < seconds; t += 0.05) heard.push(...room.tick(0.05));
    };
    boss.awake = true;
    run(8);
    check(to(heard, ana.id).some((m) => m.t === 'monster' && m.ev === 'entrance'), 'everyone hears the entrance');
    check(boss.type.maxHp === bossHealth(base, 2) && to(heard, cy.id).some((m) => m.ev === 'health' && m.maxHp === boss.type.maxHp), 'two heroes in the arena: more health');
    check(room.monsterList()[0].maxHp === boss.type.maxHp && room.monsterList()[0].entered, 'a newcomer is told how the fight stands');
    const slam = to(heard, cy.id).find((m) => m.ev === 'slam');
    check(slam?.squares.length >= 1, 'the slam is announced with its squares');
    check(to(heard, ana.id).some((m) => m.t === 'hurt' && m.kind === 'slam' && m.damage === 300), 'whoever stays on them loses a share of full health');

    // Parrying a slam staggers it.
    const parryOut = [];
    room.windUpSlam(boss, [ana.state.cell], parryOut);
    ana.state.parryUntil = room.time + 5;
    const before = ana.hero.health;
    boss.busyUntil = room.time + 5;
    heard.length = 0;
    run(1);
    check(ana.hero.health === before && to(heard, ana.id).some((m) => m.t === 'missed' && m.why === 'parried'), 'a slam can be parried');
    check(boss.openUntil > room.time, 'after a slam it is open');

    // Half health: goblins arrive for everyone.
    boss.busyUntil = 0;
    ana.state.parryUntil = 0;
    boss.hp = Math.floor(boss.type.maxHp / 2);
    heard.length = 0;
    run(3);
    const spawned = to(heard, cy.id).find((m) => m.t === 'spawned');
    check(spawned?.monsters.length === 2 && room.monsters.length === 3 && new Set(room.monsters.map((m) => m.id)).size === 3, 'its goblins arrive with ids of their own');

    // Its death: prizes for those who fought, none for the one who didn't come, open stairs for all.
    const out = [];
    room.woundMonster(boss, 9999, ana.id, 'weapon', out);
    const won = (id) => to(out, id).some((m) => m.t === 'prize' && m.box.type === 'boss' && m.box.tier === 0);
    check(won(ana.id) && won(bo.id) && !won(cy.id), 'a Boss Box for each hero in the fight');
    check(!room.stairsSealedFor(ana.id) && !room.stairsSealedFor(cy.id), 'the stairs open');
    check(scores.top('boss-room').find((r) => r.name === 'Ana').bosses === 1 && scores.top('boss-room').find((r) => r.name === 'Cy').bosses === 0, 'the leaderboard counts it');
}

// ---- The page ----
check(/#target-banner\.boss/.test(readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')), 'a boss has its own banner');

console.log({ fails, floors, roomy });
if (fails) process.exitCode = 1;
