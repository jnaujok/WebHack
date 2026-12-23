// Floor bosses (src/bosses.js, src/monster-ai.js, server/room-boss.js): one on every floor beside
// the sealed stairs, its entrance, slam, call for help and walk home, and what beating it is worth
// in the shared dungeon.
import { readFileSync } from 'node:fs';
import {
    ARENA_SIZE, BOSSES, CALM_SECONDS, RANKS, bossHealth, bossKeyFor, helpSquares, isBoss, livingBoss, rankFor, slamDamage, slamSquares, ambush, chargePath, runCharge,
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
    if (boss.crowd) check(!!MONSTER_TYPES[boss.crowd.type], `${key} has a real crowd`);
    if (boss.calls) check(!!MONSTER_TYPES[boss.calls.type], `${key} calls a real monster`);
}
check([1, 2, 3, 4].map(bossKeyFor).join() === 'grubb,nibbles,motherClutter,troll', 'each floor has its own boss');
check([1, 3, 4, 6, 7, 9, 10, 15, 16, 21, 22, 40].map(rankFor).join() === '0,0,1,1,2,2,3,3,4,4,5,5', 'ranks by floor');
check(RANKS.length === 6 && BOX_TYPES.boss && Object.keys(rollBox({ type: 'boss', tier: 5 }, [], Math.random, 25)).length > 0, 'a Boss Box opens');
check(['grubb', 'nibbles', 'motherClutter'].every((key) => ACHIEVEMENTS[key]), 'beating each boss is an achievement');
check(bossHealth(50, 1) === 50 && bossHealth(50, 3) === 110, 'more health for more heroes');
check(slamDamage(BOSSES.grubb.slam, { maxHealth: 14 }).afterArmor === 5 && slamDamage(BOSSES.grubb.slam, { maxHealth: 5 }).afterArmor === 3, 'a slam takes a share of full health');

// ---- Every floor has one, alone in its room and never out of reach (the stairs are sealed) ----
let roomy = 0;
let floors = 0;
for (let s = 0; s < 60; s++) {
    for (const depth of [1, 2, 3, 5, 12, 25]) {
        const { dungeon, plan, monsters, cell } = planFloor(`boss-${s}`, depth);
        const at = `boss-${s}/${depth}`;
        const rooms = roomIndexGrid(dungeon);
        const bosses = monsters.filter((m) => isBoss(m.type));
        check(bosses.length === 1 && bosses[0].type.key === bossKeyFor(depth), `${at}: one boss, the right one`);
        const [boss] = bosses;
        if (!boss) continue;
        floors++;
        const { crowd } = BOSSES[boss.type.key];
        const company = monsters.filter((m) => m !== boss && rooms[m.i][m.j] === plan.bossRoom);
        check(company.length === (crowd?.count ?? 0) && company.every((m) => m.type.key === crowd.type), `${at}: only the boss and its crowd are in its room`);
        check(boss.i !== plan.stairs.i || boss.j !== plan.stairs.j, `${at}: not on the stairs`);
        check(plan.bossPost.i === boss.i && plan.bossPost.j === boss.j, `${at}: its post is remembered`);
        // Even with its crowd sitting still.
        const reach = distanceMap({ ...dungeon, blocked: new Set([...dungeon.blocked, ...company.map((m) => `${m.i},${m.j}`)]) }, cell);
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
const arena = (key = 'grubb') => {
    const type = monsterType(key);
    const boss = { id: 0, type, hp: type.maxHp, i: 5, j: 5, awake: false, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false };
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

// ---- Nibbles: charges ----
{
    const { boss, floor, events, run, now } = arena('nibbles');
    const hero = { i: 5, j: 9, dead: false, sight: 9, id: 1 };
    boss.awake = true;
    run([hero], 0.1);
    const charge = events.find((e) => e.type === 'charge');
    check(charge && charge.dir.join() === '0,1' && charge.squares.some((q) => q.j === 9) && charge.squares.length === 5, 'it charges down the line, to the wall behind the hero');
    const solid = () => false;
    const struck = { ...boss };
    const into = runCharge(struck, charge, [hero], floor.dungeon, solid, now());
    check(into.hit === hero && struck.j === 8 && !into.crash && struck.hp === struck.type.maxHp, 'it stops in front of the hero it hits');
    const missed = runCharge(boss, charge, [{ ...hero, i: 6 }], floor.dungeon, solid, now());
    check(!missed.hit && missed.crash && boss.j === 10 && boss.hp < boss.type.maxHp && boss.openUntil > now() + BOSSES.nibbles.charge.stun - 0.1, 'when the hero steps aside it hits the wall, hurts itself and is stunned');
    check(chargePath(floor.dungeon, { i: 0, j: 0 }, [1, 0], 8, () => false).crash === false, 'with nothing in the way it just runs out of breath');

    // At half health it bounces once.
    const angry = arena('nibbles');
    angry.boss.awake = true;
    angry.boss.hp = 40;
    angry.boss.lastHp = 40;
    angry.run([hero], 0.1);
    const first = angry.events.find((e) => e.type === 'charge');
    const aside = { ...hero, i: 7 };
    const bounce = runCharge(angry.boss, first, [aside], angry.floor.dungeon, solid, angry.now());
    check(bounce.bounces, 'at half health it bounces off the wall');
    angry.run([aside], 0.5);
    const second = angry.events.filter((e) => e.type === 'charge')[1];
    check(second?.bounced && second.squares.length > 0, 'and charges again at once');
    check(!runCharge(angry.boss, second, [], angry.floor.dungeon, solid, angry.now()).bounces, 'but only once');
    angry.boss.hp = 2;
    runCharge(angry.boss, { dir: [1, 0], bounced: true }, [], angry.floor.dungeon, (i) => i > 8, angry.now());
    check(angry.boss.hp >= 1, 'it never kills itself: the last blow is a hero\'s');

    // Its audience sits still until hurt.
    const kobold = { id: 1, type: monsterType('kobold'), hp: 5, i: 0, j: 0, awake: false, watching: true, busyUntil: 0, attackReadyAt: 0, dead: false };
    const show = arena('nibbles');
    show.floor.monsters.push(kobold);
    show.run([{ ...hero, i: 1, j: 0 }], 3);
    check(!kobold.awake && kobold.i === 0, 'a watching kobold keeps its seat');
    kobold.awake = true;
    show.run([{ ...hero, i: 4, j: 0 }], 2);
    check(kobold.i > 0, 'until someone hurts it');
}

// ---- Mother Clutter: hiding ----
{
    const { boss, floor, events, run, count, now } = arena('motherClutter');
    boss.hidden = true;
    const chest = (id, i, j) => ({ id, type: monsterType('junkChest'), hp: 1, i, j, awake: false, busyUntil: 0, attackReadyAt: 0, dead: false });
    const chests = [chest(1, 2, 2), chest(2, 8, 2), chest(3, 2, 8), chest(4, 8, 8)];
    floor.monsters.push(...chests);
    const far = { i: 5, j: 9, dead: false, sight: 6, id: 1 };
    run([far], 3);
    check(count('entrance') === 1 && boss.hidden && boss.i === 5 && boss.j === 5, 'she is announced, and stays hidden');
    const extra = ambush(boss, now());
    check(extra === Math.round(boss.type.maxHp * BOSSES.motherClutter.hide.ambush) && !boss.hidden && boss.openUntil > now(), 'finding her does extra damage and leaves her open');
    run([{ ...far, j: 8 }], 14);
    const hid = events.find((e) => e.type === 'hide');
    check(hid?.moves.length === 5 && new Set(hid.moves.map(([, i, j]) => `${i},${j}`)).size === 5, 'after a while she hides and all five chests move');
    check(hid?.moves.every(([, i, j]) => i < ROOM_SIZE && Math.abs(i - far.i) + Math.abs(j - 8) > 1), 'inside the room, and not right beside a hero');
    run([{ i: boss.i > 1 ? boss.i - 1 : boss.i + 1, j: boss.j, dead: false, sight: 6 }], 2.5);
    check(count('emerge') === 1 && !boss.hidden, 'stand beside her too long and she springs');
    boss.hp = 40;
    run([far], 4);
    const call = events.find((e) => e.type === 'call');
    check(call?.gone.length === 2 && call.squares.length === 2 && chests.filter((c) => c.dead).length === 2, 'at half health two of the chests turn out to be her children');
    run([{ ...far, i: 20 }], CALM_SECONDS + 12);
    check(count('calmed') === 1 && boss.hidden && !boss.awake, 'left alone she hides and sleeps');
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

{
    // Nibbles and Mother Clutter on the server.
    const room = new FloorRoom('boss-room', 2);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    boss.busyUntil = 99;
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find((d) => chargePath(room.dungeon, boss, d, 8, () => false).squares.length > 1);
    const { squares } = chargePath(room.dungeon, boss, dir, 8, () => false);
    ana.state.cell = { ...squares[1] };
    const out = [];
    room.windUpCharge(boss, { dir, squares, bounced: false }, out);
    check(to(out, id).some((m) => m.ev === 'charge' && m.squares.length === squares.length), 'a charge is announced with its line');
    const heard = [];
    for (let t = 0; t < 1; t += 0.05) heard.push(...room.tick(0.05));
    const ran = to(heard, id).find((m) => m.ev === 'charged');
    check(ran?.i === squares[0].i && ran.j === squares[0].j && to(heard, id).some((m) => m.t === 'hurt' && m.kind === 'charge' && m.damage === 350), 'and hurts the hero in its way');
}
{
    const room = new FloorRoom('boss-room', 3);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const chest = room.monsters.find((m) => m.type.prop);
    check(boss.hidden && room.monsterList().find((m) => m.id === boss.id).hidden, 'she starts hidden, and newcomers are told');
    const out = [];
    room.woundMonster(chest, 5, id, 'weapon', out);
    check(chest.dead && to(out, id).some((m) => m.t === 'died') && !out.some(([, m]) => m.t === 'remains'), 'a chest is only a chest: no loot');
    room.woundMonster(boss, 5, id, 'weapon', out);
    check(boss.hp === boss.type.maxHp - 5 - Math.round(boss.type.maxHp * 0.15) && to(out, id).some((m) => m.ev === 'found'), 'the blow that finds her counts for more');
    room.woundMonster(boss, 9999, id, 'weapon', out);
    check(!room.monsters.some((m) => m.type.prop && !m.dead), 'her chests go with her');
}

// ---- The page ----
check(/#target-banner\.boss/.test(readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')), 'a boss has its own banner');

console.log({ fails, floors, roomy });
if (fails) process.exitCode = 1;
