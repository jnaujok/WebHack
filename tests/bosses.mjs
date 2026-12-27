// Floor bosses (src/bosses.js, src/monster-ai.js, server/room-boss.js): one on every floor beside
// the sealed stairs, its entrance, slam, call for help and walk home, and what beating it is worth
// in the shared dungeon.
import { readFileSync } from 'node:fs';
import {
    ARENA_SIZE, BOSSES, CALM_SECONDS, RANKS, bossHealth, bossKeyFor, helpSquares, isBoss, livingBoss, rankFor, slamDamage, slamSquares, slamOf, ambush, chargePath, runCharge,
    dropSquares, landDrop, drainSquares, floodSquares, healingRate, fallsDown, isFurious, bossName, felt, movesOf, booksLeft, boltSquares, isReady, turnBelts, settleMarked, isHard, feed, bulkOf, pilesLeft, cutRoot, clearMold, isOpen, monsterOn,
} from '../src/bosses.js';
import { firstInLine } from '../src/ability-rules.js';
import { MONSTER_TYPES, distanceMap, monsterType, scaleMonsterType } from '../src/combat.js';
import { createHeroState, giveBuff, isHeld, snag, cutFree } from '../src/hero-state.js';
import { monsterBlow } from '../src/combat-rules.js';
import { contextHint } from '../src/hints.js';
import { Waters, WET_SECONDS, ICE_SECONDS } from '../src/water.js';
import { EMPTY, ROOM, canMove, roomIndexGrid } from '../src/dungeon.js';
import { planFloor } from '../src/floor-plan.js';
import { runMonsters } from '../src/monster-ai.js';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { BOX_TYPES, rollBox } from '../src/loot.js';
import { fightingMethods as fighting } from '../src/fighting.js';
import { FloorRoom } from '../server/floor-room.js';
import { Leaderboard } from '../server/leaderboard.js';
import { rollCharacter } from '../src/character.js';
import { shiftBelts } from '../src/belts.js';
import { boardOver, crackFloor, flatsUp, footing, gazeReach, hasTheFloor, inView, isCracked, seesBlow, unionOf } from '../src/backstage-bosses.js';
import { dropMeat, feltColor, preyOf, shove, spikesUp } from '../src/country-bosses.js';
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
    for (const { guest, uses } of boss.rounds ?? []) check((!guest || MONSTER_TYPES[guest].fleeting) && uses.every((move) => boss[move]), `${key} has every move its rounds use`);
    if (boss.larder) check(MONSTER_TYPES[boss.larder.type]?.carries && MONSTER_TYPES[boss.crowd.type].food, `${key} has workers and something for them to carry`);
    if (boss.cages) check(boss.cages.types.every((kind) => MONSTER_TYPES[kind].hungry && MONSTER_TYPES[kind].fleeting) && MONSTER_TYPES[boss.crowd.type].cage, `${key} has cages, and beasts to put in them`);
    if (boss.crew) check(MONSTER_TYPES[boss.crew.type].shifts && MONSTER_TYPES[boss.crew.type].fleeting && MONSTER_TYPES[boss.crowd.type].flat, `${key} has scenery, and hands to carry it off`);
    if (boss.megaphone) check(boss.megaphone.officers.every((officer) => MONSTER_TYPES[officer].officer && MONSTER_TYPES[officer].fleeting), `${key} has officers`);
    if (boss.coffins) check(MONSTER_TYPES[boss.coffins.type]?.fleeting && MONSTER_TYPES[boss.crowd.type].lid, `${key} has coffins and something in them`);
    if (boss.partner) check(BOSSES[boss.partner].partner === key, `${key} and its partner belong together`);
}
check([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25].map(bossKeyFor).join() === 'grubb,nibbles,motherClutter,sexton,widow,lordLinen,blockage,oldRime,hrungk,vicar,professor,showrunner,foreman,unfinished,brassBertha,queenQuota,motherMildew,buttercup,understudy,croupier,ringmaster,eyeInTheRafters,demolitionCrew,unionPresident,warden', 'each floor has its own boss');
check([1, 3, 4, 6, 7, 9, 10, 15, 16, 21, 22, 40].map(rankFor).join() === '0,0,1,1,2,2,3,3,4,4,5,5', 'ranks by floor');
check(RANKS.length === 6 && BOX_TYPES.boss && Object.keys(rollBox({ type: 'boss', tier: 5 }, [], Math.random, 25)).length > 0, 'a Boss Box opens');
check(['grubb', 'nibbles', 'motherClutter', 'sexton', 'widow', 'lordLinen', 'blockage', 'oldRime', 'hrungk', 'vicar', 'professor', 'showrunner', 'foreman', 'unfinished', 'brassBertha', 'queenQuota', 'motherMildew', 'buttercup', 'understudy', 'croupier', 'ringmaster', 'eyeInTheRafters', 'demolitionCrew', 'unionPresident', 'warden'].every((key) => ACHIEVEMENTS[key]), 'beating each boss is an achievement');
check(bossHealth(50, 1) === 50 && bossHealth(50, 3) === 110, 'more health for more heroes');
check(slamDamage(BOSSES.grubb.slam, { maxHealth: 14 }).afterArmor === 5 && slamDamage(BOSSES.grubb.slam, { maxHealth: 5 }).afterArmor === 3, 'a slam takes a share of full health');

// ---- Every floor has one, alone in its room and never out of reach (the stairs are sealed) ----
let roomy = 0;
let floors = 0;
for (let s = 0; s < 60; s++) {
    for (const depth of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]) {
        const { dungeon, plan, monsters, cell } = planFloor(`boss-${s}`, depth);
        const at = `boss-${s}/${depth}`;
        const rooms = roomIndexGrid(dungeon);
        const bosses = monsters.filter((m) => isBoss(m.type));
        const { partner, spikes } = BOSSES[bossKeyFor(depth)];
        check(bosses.length === (partner ? 2 : 1) && (!partner || bosses[1].type.key === partner) && bosses[0].type.key === bossKeyFor(depth), `${at}: one boss, the right one`);
        const [boss] = bosses;
        if (!boss) continue;
        floors++;
        const { crowd, pool, platform } = BOSSES[boss.type.key];
        if (pool) check(plan.decor.pools.some(([i, j]) => rooms[i][j] === plan.bossRoom), `${at}: its room has a pool`);
        if (platform) {
            const dry = plan.platform.filter((k) => !dungeon.blocked.has(k));
            check(dry.length >= 4 && !dry.includes(`${boss.i},${boss.j}`) && dry.every((k) => plan.terrain.dais.some((q) => q.join() === k)), `${at}: its room has a platform to stand on, and it starts below`);
        }
        if (BOSSES[boss.type.key].belts) {
            const belts = plan.belts.flat();
            const clear = belts.every(([i, j]) => rooms[i][j] === plan.bossRoom && !dungeon.blocked.has(`${i},${j}`) && !monsters.some((m) => m.i === i && m.j === j) && (i !== plan.stairs.i || j !== plan.stairs.j));
            check(plan.belts.length > 0 && plan.belts.every((lane) => lane.length >= 4 && lane.slice(1).every(([i, j], n) => Math.abs(i - lane[n][0]) + Math.abs(j - lane[n][1]) === 1)) && clear, `${at}: belts cross its room, with nothing on them`);
        }
        if (spikes) check(plan.spikes.length === spikes.count && new Set(plan.spikes).size === spikes.count && plan.spikes.every((k) => { const [i, j] = k.split(',').map(Number); return rooms[i][j] === plan.bossRoom && !dungeon.blocked.has(k) && Math.abs(i - boss.i) + Math.abs(j - boss.j) > 1 && (i !== plan.stairs.i || j !== plan.stairs.j); }), `${at}: spike plates in its floor, none under it or on the stairs`);
        const company = monsters.filter((m) => !bosses.includes(m) && rooms[m.i][m.j] === plan.bossRoom);
        const { soul } = BOSSES[boss.type.key]; // a cramped library may have fewer shelves, but never a corner cut off by them
        check((soul ? company.length > 0 && company.length <= crowd.count : company.length === (crowd?.count ?? 0)) && company.every((m) => m.type.key === crowd.type), `${at}: only the boss and its crowd are in its room`);
        const lit = company.filter((m) => m.type.lit);
        check(lit.every((m) => m.shut) && company.filter((m) => m.book).length === Math.min(soul?.books ?? 0, company.length), `${at}: its candles are lit, and its books are on the shelves`);
        check(boss.i !== plan.stairs.i || boss.j !== plan.stairs.j, `${at}: not on the stairs`);
        check(plan.bossPost.i === boss.i && plan.bossPost.j === boss.j, `${at}: its post is remembered`);
        // Even with its crowd sitting still.
        const reach = distanceMap({ ...dungeon, blocked: new Set([...dungeon.blocked, ...[...company, ...bosses.slice(1)].map((m) => `${m.i},${m.j}`)]) }, cell);
        if (soul) check(reach.size === distanceMap(dungeon, cell).size - company.length, `${at}: its shelves cut nothing off`);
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

// ---- The Sexton: coffins ----
{
    const { boss, floor, events, run, count, now } = arena('sexton');
    const coffin = (id, i, j) => ({ id, type: monsterType('openCoffin'), hp: 1, i, j, awake: false, busyUntil: 0, attackReadyAt: 0, dead: false });
    const coffins = [coffin(1, 0, 2), coffin(2, 10, 2), coffin(3, 0, 8), coffin(4, 10, 8)];
    floor.monsters.push(...coffins);
    const far = { i: 5, j: 9, dead: false, sight: 6, id: 1 };
    const { every, most, first, apart } = BOSSES.sexton.coffins;
    run([far], first + 3 * apart + 0.5);
    check(count('raise') === 4 && events.filter((e) => e.type === 'raise').every((e) => e.squares.length === 1), `every open coffin sends one out (${count('raise')})`);
    const skeleton = (id) => ({ id, type: monsterType('graveSkeleton'), hp: 5, i: id, j: 0, awake: true, busyUntil: 1e9, attackReadyAt: 0, dead: false });
    const out = Array.from({ length: most }, (_, n) => skeleton(5 + n));
    floor.monsters.push(...out);
    run([far], every + 1);
    check(count('raise') === 4, 'never more than its share at a time');
    for (const s of out) s.dead = true;
    for (const c of coffins) c.shut = true;
    run([far], every + 1);
    check(count('raise') === 4 && count('pry') === 0, 'shut coffins send out nobody, and he leaves them alone while he is well');
    boss.hp = boss.type.maxHp / 2;
    run([far], 12);
    const pry = events.find((e) => e.type === 'pry');
    const opened = events.find((e) => e.type === 'opened');
    check(pry && opened?.monster === pry.coffin && !pry.coffin.shut && Math.abs(opened.time - pry.time - BOSSES.sexton.coffins.pry) < 0.2, 'at half health he pries one open again');
    check(boss.openUntil >= pry.time + BOSSES.sexton.coffins.pry - 0.1, 'with his back to you');
    coffins[0].shut = true;
    const last = skeleton(20);
    floor.monsters.push(last);
    run([{ ...far, i: 20 }], CALM_SECONDS + 20);
    check(count('calmed') === 1 && last.dead && coffins.every((c) => !c.shut), 'left alone, his skeletons crumble and the coffins stand open again');
    void now;
}
{
    // His claws numb: no slam at someone who can't move.
    const { events, run } = arena('sexton');
    run([{ i: 5, j: 7, dead: false, sight: 6, id: 1 }], 40);
    const blows = events.filter((e) => e.type === 'attack');
    check(blows.length > 3 && !events.some((e) => e.type === 'slam' && blows.some((b) => e.time > b.time && e.time < b.time + 1.5)), 'no slam right after a numbing blow');
}

// ---- The Widow: webs and drops ----
{
    const { boss, floor, events, run, count, now } = arena('widow');
    floor.webs = [];
    const hero = { i: 5, j: 8, dead: false, sight: 6, id: 1 };
    run([hero], 1);
    const spin = events.find((e) => e.type === 'spin');
    check(spin?.squares.length === BOSSES.widow.webs.first && spin.squares.every((q) => q.i < ROOM_SIZE && !(q.i === hero.i && q.j === hero.j)), 'she spins her webs when the fight begins');
    floor.webs = spin.squares.map(({ i, j }) => `${i},${j}`);
    const { climb, webs } = BOSSES.widow;
    run([hero], climb.ground + 1);
    check(count('climb') === 1 && boss.aloft && boss.i < 0, 'after a while she climbs out of reach');
    check(floor.webs.length + events.filter((e) => e.type === 'spin')[1].squares.length <= webs.most, 'and spins a few more, up to a limit');
    run([hero], climb.wait);
    const drop = events.find((e) => e.type === 'drop');
    check(drop?.squares[0].i === hero.i && drop.squares[0].j === hero.j && drop.squares.length === 5, 'then marks the hero and the squares around them');
    const free = (i, j) => i === hero.i && j === hero.j;
    const caught = { ...boss };
    check(landDrop(caught, drop.squares, [hero], floor.dungeon, free, now()).hits.length === 1 && !free(caught.i, caught.j) && !caught.aloft, 'whoever stays is hit, and she lands beside them');
    const landed = landDrop(boss, drop.squares, [{ i: 1, j: 1 }], floor.dungeon, () => false, now());
    check(!landed.hits.length && !landed.again && boss.i === hero.i && boss.openUntil >= now() + climb.recover, 'whoever moves is not, and she is open');
    const hurt = { ...boss, aloft: true, i: -99, hp: 10 };
    check(landDrop(hurt, drop.squares, [], floor.dungeon, () => false, now()).again && hurt.aloft, 'below half health she goes straight back up');
    check(!landDrop(hurt, drop.squares, [], floor.dungeon, () => false, now()).again && !hurt.aloft, 'for one more drop');
    check(dropSquares(floor.dungeon, { i: 0, j: 0 }).length === 3, 'the marked squares stop at the walls');
    boss.climbAt = 0;
    run([hero], climb.recover + 0.5);
    check(boss.aloft, 'up again');
    run([{ ...hero, i: 20 }], CALM_SECONDS + 5);
    check(count('calmed') === 1 && !boss.aloft && boss.i === 5 && boss.j === 5, 'if everyone leaves she comes down to sleep');
}
{
    const state = createHeroState();
    check(!cutFree(state, 0) && snag(state, 1) && isHeld(state, 2), 'a web holds your feet');
    check(cutFree(state, 2) && !isHeld(state, 2), 'a swing cuts you free');
    giveBuff(state, 'freeAction', 10, 3);
    check(!snag(state, 3) && !isHeld(state, 3), 'free action slips through');
}

// ---- Lord and Lady Linen: neither dies alone ----
{
    const { boss: lord, floor, events, run, count, now } = arena('lordLinen');
    const lady = { ...lord, id: 1, type: monsterType('ladyLinen'), hp: monsterType('ladyLinen').maxHp, i: 6 };
    floor.monsters.push(lady);
    const hero = { i: 5, j: 8, dead: false, sight: 6, id: 1 };
    run([hero], 15);
    check(count('entrance') === 1 && lord.awake && lady.awake && bossName(lord.type)[0] === 'Lord and Lady Linen', 'they wake and are announced together');
    const slams = events.filter((e) => e.type === 'slam');
    check(slams.length >= 2 && slams.slice(1).every((e, n) => e.monster === slams[n].monster || e.time - slams[n].time >= 1.9), 'they take turns slamming');
    lord.hp = lord.type.maxHp * 0.4;
    run([hero], 0.2);
    check(lady.furious && !lord.furious && slamOf(lady).share > slamOf(lord).share, 'the healthier one hits harder');
    lady.hp = lady.type.maxHp * 0.42;
    run([hero], 0.2);
    check(!lady.furious && count('cooled') === 1 && !isFurious(lady, lord), 'until they are even');
    check(fallsDown(lord, floor.monsters) && lord.down && !lord.dead, 'the first to fall only falls');
    run([hero], 9);
    check(lord.down && lady.furious, 'and the other is furious');
    run([hero], 1.5);
    check(count('rise') === 1 && !lord.down && lord.hp === Math.round(lord.type.maxHp * BOSSES.lordLinen.raise.share), 'ten seconds later it is raised');
    check(fallsDown(lady, floor.monsters) && !fallsDown(lord, floor.monsters), 'with one down, the other really dies');
    void now;
}

// ---- In a hallway with a safe room at its end, the Linens block it one behind the other ----
{
    // The hall is the arena (columns 0-10); a corridor one square wide leads out of it to a safe room.
    const hallway = () => {
        const set = arena('lordLinen');
        const { floor, boss: lord } = set;
        floor.dungeon.grid = floor.dungeon.grid.map((column, i) => column.map((_, j) => ((i < ROOM_SIZE && j < ROOM_SIZE) || (i < ROOM_SIZE + 12 && j === 5) ? ROOM : EMPTY)));
        floor.isSafe = (i) => i >= 20;
        const lady = { ...lord, id: 1, type: monsterType('ladyLinen'), hp: monsterType('ladyLinen').maxHp, i: 6 };
        floor.monsters.push(lady);
        const hero = { i: 8, j: 5, dead: false, sight: 6, id: 1 };
        set.run([hero], 0.1); // they wake where they sleep
        Object.assign(lord, { i: 18, j: 5, busyUntil: 0 });
        Object.assign(lady, { i: 17, j: 5, busyUntil: 0 });
        return { ...set, lord, lady, hero };
    };
    const asleepAtHome = (m, i) => m.i === i && m.j === 5 && !m.awake && m.hp === m.type.maxHp;
    {
        const { lord, lady, hero, run, count, events } = hallway();
        run([{ ...hero, i: 19 }], 3);
        check(lord.i === 18 && lady.i === 17 && !lord.returning, 'they stand one behind the other');
        lady.hp -= 20;
        run([{ ...hero, i: 20 }], 0.2);
        check(lord.returning && lady.returning, 'a hero in a safe room: they turn for home at once');
        run([{ ...hero, i: 20 }], 25);
        const steps = (m) => events.filter((e) => e.type === 'step' && e.monster === m).length;
        check(steps(lord) >= 13 && steps(lady) >= 11, 'on foot, one behind the other');
        check(asleepAtHome(lord, 5) && asleepAtHome(lady, 6) && count('calmed') === 2, `each goes back to where it slept (${lord.i},${lord.j} and ${lady.i},${lady.j})`);
    }
    {
        // Another hero still fighting them keeps them there; one far away doesn't.
        const { lord, lady, hero, run } = hallway();
        const safe = { ...hero, i: 20 };
        run([safe, { ...hero, id: 2, i: 14 }], 3);
        check(!lord.returning && !lady.returning, 'they stay for a second hero in the hallway');
        run([safe, { ...hero, id: 2, i: 22, j: 40 }], 0.1);
        check(lord.returning && lady.returning, 'but not for one far away');
    }
    {
        // One wounded in the hallway keeps the other from giving up.
        const { lord, lady, hero, run } = hallway();
        const outside = { ...hero, i: 19 };
        for (let n = 0; n < 4; n++) {
            run([outside], CALM_SECONDS / 2);
            lord.hp -= 1;
        }
        check(!lord.returning && !lady.returning && lady.awake, 'both stay in a fight that one of them is in');
    }
    {
        // The one in front falls: it can be stepped over, by a hero or by its partner.
        const { lord, lady, hero, floor, run, count } = hallway();
        fallsDown(lord, floor.monsters);
        run([{ ...hero, i: 19 }], 2);
        check(lord.down && lady.i === 18 && monsterOn(floor.monsters, 18, 5) === lady, 'she steps over him, and is the one a blow lands on');
        run([{ ...hero, i: 20 }], 40);
        check(count('rise') === 1 && asleepAtHome(lord, 5) && asleepAtHome(lady, 6), 'left alone, he gets up and they both go home');
    }
    {
        const { lord, lady, hero, floor, run, count } = hallway();
        fallsDown(lord, floor.monsters);
        lady.busyUntil = 99;
        run([{ ...hero, i: 18 }], 10.2);
        check(count('rise') === 1 && !lord.down && lord.i === 19, `with a hero standing on him he gets up beside them (${lord.i})`);
    }
    {
        // Something asleep in the corridor shuts them out: they are not left standing there.
        const { lord, lady, hero, floor, run } = hallway();
        floor.monsters.push({ id: 2, type: monsterType('yellowMold'), hp: 9, i: 13, j: 5, awake: false, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false });
        run([{ ...hero, i: 20 }], 25);
        check(asleepAtHome(lord, 5) && asleepAtHome(lady, 6), 'shut out of their room, they are put back in it');
    }
    // Bolts and caltrops go over the fallen one too, unless there is nobody behind him.
    const { lord, lady, floor } = hallway();
    lord.down = true;
    const aim = (range) => firstInLine(floor.dungeon, { i: 19, j: 5 }, [-1, 0], range, (i, j) => monsterOn(floor.monsters, i, j));
    check(aim(3) === lady && aim(1) === lord, 'a throw passes over him to her');
}

// ---- The Blockage: heals in its pool until the pool is drained ----
const pooled = (key, squares) => {
    const set = arena(key);
    set.floor.waters = new Waters(set.floor.dungeon, { decor: { pools: squares, props: [] } });
    return set;
};
const POOL = [[4, 5], [5, 5], [6, 5], [4, 6], [5, 6], [6, 6]];
{
    const { boss, floor, events, run, count, now } = pooled('blockage', POOL);
    const { waters } = floor;
    const { bath } = BOSSES.blockage;
    const far = { i: 10, j: 10, dead: false, sight: 12, id: 1 };
    boss.awake = true;
    boss.hp = 200;
    boss.busyUntil = 2;
    run([far], 1);
    check(Math.abs(boss.hp - 200 - boss.type.maxHp * bath.heal) < 2, 'it heals while it stands in the water');
    boss.busyUntil = 0;
    Object.assign(boss, { i: 9, j: 9, hp: 200 });
    run([far], 1);
    check(boss.hp === 200, 'and nowhere else');
    run([far], bath.out + 6);
    check(waters.isWater(boss.i, boss.j, now()), 'after a while it goes back to soak');
    run([far], bath.stay + 3);
    check(!waters.isWater(boss.i, boss.j, now()) || boss.hp === boss.type.maxHp, 'and comes out again');

    const levers = [2, 1, 0].map((left) => waters.drain(drainSquares(waters, floor.inArena, floor.bossPost, left), now()).length);
    check(levers.join() === '2,2,2' && !waters.openWater(now()).length, 'three levers empty the pool between them');
    check(!waters.isWater(5, 5, now() + 500), 'for good');
    boss.hp = 200;
    Object.assign(boss, { i: 5, j: 5 });
    run([far], bath.out + 5);
    check(boss.hp === 200, 'a drained pool heals nobody');
    check(waters.refill(POOL).length === 6 && waters.isWater(5, 5, now()), 'if it calms down the pool fills');
    boss.hp = 100;
    run([far], 3);
    check(count('call') === 1 && events.find((e) => e.type === 'call').squares.length === 1, 'at half health it comes apart in two');
}

// ---- Old Rime: freezes the pool, then slips on it ----
{
    const { boss, floor, events, run, now } = pooled('oldRime', POOL);
    const hero = { i: 1, j: 9, dead: false, sight: 12, id: 1 };
    run([hero], 6);
    const frost = events.find((e) => e.type === 'frost');
    check(frost?.squares.length === 6, 'she freezes all the water in her room');
    const { charge } = BOSSES.oldRime;
    const onIce = (i, j) => floor.waters.stateAt(i, j, now()) === 'ice';
    const none = () => false;
    const wolf = (over = {}) => ({ ...boss, i: 5, j: 2, hp: boss.type.maxHp, ...over });
    const before = wolf();
    const target = { i: 5, j: 8 };
    check(runCharge(before, { dir: [0, 1] }, [target], floor.dungeon, none, 0, onIce).hit === target, 'over open water her charge lands');
    floor.waters.freeze(POOL, now());
    const slipped = wolf();
    const result = runCharge(slipped, { dir: [0, 1] }, [target], floor.dungeon, none, 0, onIce);
    check(!result.hit && result.slips && slipped.j === 6, 'over ice she slides to its end and hits nobody');
    check(slipped.openUntil > charge.slip.stun && slipped.hp === boss.type.maxHp - Math.round(boss.type.maxHp * charge.slip.cost), 'which hurts, and leaves her open');
    check(runCharge(wolf(), { dir: [0, 1] }, [{ i: 5, j: 4 }], floor.dungeon, none, 0, onIce).hit, 'a hero on her side of the ice is hit all the same');
    const wall = wolf({ i: 2 });
    const stopped = runCharge(wall, { dir: [-1, 0] }, [], floor.dungeon, none, 0, onIce);
    check(!stopped.slips && !stopped.bounces && wall.hp === boss.type.maxHp && !(wall.openUntil > 1), 'walls do not trouble her');
    check(!onIce(5, 5) || floor.waters.stateAt(5, 5, now() + ICE_SECONDS + 1) === 'water', 'the ice thaws in the end');
}

// ---- Hrungk: heals while he is dry, and floods his room ----
{
    const { boss, floor, events, run, count, now } = pooled('hrungk', []);
    const { flood, heal } = BOSSES.hrungk;
    floor.dungeon.rooms = [{ x: 0, y: 0, width: ROOM_SIZE, height: ROOM_SIZE }];
    floor.bossRoom = 0;
    floor.platform = new Set(Array.from({ length: ROOM_SIZE }, (_, i) => [`${i},0`, `${i},1`]).flat());
    const up = { i: 5, j: 0, dead: false, sight: 12, id: 1 };
    boss.awake = true;
    boss.hp = 200;
    run([up], 1);
    check(Math.abs(boss.hp - 200 - boss.type.maxHp * heal) < 1, 'he heals all the time');
    run([up], flood.first + 1);
    const wave = events.find((e) => e.type === 'flood');
    check(wave?.squares.length === ROOM_SIZE * (ROOM_SIZE - 2) && !wave.squares.some((q) => q.j < 2), 'the flood reaches everywhere but the platform');
    check(boss.j === 2 && count('attack') === 0, 'he waits below it for a hero out of his reach');
    floor.waters.flood(wave.squares.map(({ i, j }) => [i, j]), flood.stands, now());
    check(floor.waters.isWater(5, 5, now()) && !floor.waters.isWater(5, 1, now()) && floor.waters.snapshot(now()).length === wave.squares.length, 'the water stands there');
    floor.waters.soak(boss, boss.i, boss.j, now());
    check(healingRate(boss, floor.waters, now()) === 0 && healingRate(boss, floor.waters, now() + WET_SECONDS + 1) === heal, 'soaked, he stops healing until he dries');
    check(!floor.waters.isWater(5, 5, now() + flood.stands + 0.1), 'and the water runs off');
    boss.hp = 120;
    run([up], 4);
    check(count('angered') === 1 && boss.j < 2 && count('attack') + count('slam') > 0, 'at half health he comes up after you');
    run([up], flood.every);
    const waves = events.filter((e) => e.type === 'flood');
    run([up], flood.angryEvery * 2);
    const later = events.filter((e) => e.type === 'flood').slice(waves.length);
    check(later.length === 2 && later[1].time - later[0].time < flood.angryEvery + 0.2, 'and the floods come faster');
    check(floodSquares(floor.dungeon, floor.dungeon.rooms[0], floor.inArena, null).length === ROOM_SIZE ** 2, 'with no platform it would reach everywhere');
}

// ---- The Vicar: heals and barely feels blows in the dark, and puts the candles out ----
const fixture = (id, type, i, j, over = {}) => ({ id, type: monsterType(type), hp: 1, i, j, awake: false, busyUntil: 0, attackReadyAt: 0, dead: false, ...over });
{
    const { boss, floor, events, run, count } = arena('vicar');
    const candles = [[1, 1], [9, 1], [1, 9], [9, 9]].map(([i, j], n) => fixture(n + 1, 'vigilCandle', i, j, { shut: true }));
    floor.monsters.push(...candles);
    const { dark, snuff, flit } = BOSSES.vicar;
    const far = { i: 10, j: 5, dead: false, sight: 12, id: 1 };
    Object.assign(boss, { awake: true, hp: 150, busyUntil: 3, snuffAt: 99 });
    run([far], 1);
    check(boss.inDark && Math.abs(boss.hp - 150 - boss.type.maxHp * dark.heal) < 1, 'out of the candlelight he heals');
    check(felt(boss, 20) === Math.round(20 * dark.felt) && felt(boss, 1) === 1 && felt(boss, 0) === 0, 'and barely feels a blow');
    Object.assign(boss, { i: 2, j: 2, hp: 150 });
    run([far], 1);
    check(!boss.inDark && boss.hp === 150 && felt(boss, 20) === 20, 'in the light he does neither');
    Object.assign(boss, { snuffAt: 0, busyUntil: 0 });
    run([far], snuff.windup + 0.3);
    check(count('snuff') === 1 && !candles[0].shut && candles.slice(1).every((c) => c.shut), 'he snuffs the nearest candle');
    Object.assign(boss, { hp: 60, snuffAt: 0, flitAt: 99, busyUntil: 0 });
    run([far], snuff.windup + 0.3);
    check(candles.filter((c) => c.shut).length === 1, 'two at a time from half health on');
    Object.assign(boss, { hp: 60, snuffAt: 99, flitAt: undefined, busyUntil: 0 });
    run([far], 1.5);
    const lit = candles.find((c) => c.shut);
    check(events.some((e) => e.type === 'flit') && Math.hypot(boss.i - lit.i, boss.j - lit.j) > 5 && flit.every > 1, 'and flies off to a dark corner');
    floor.monsters[0].awake = true;
    run([], 0.1);
    run([{ i: 20, j: 5, dead: false, sight: 0, id: 1 }], 40);
    check(count('calmed') === 1 && candles.every((c) => c.shut) && !boss.inDark, 'when he gives up the candles are lit again');
}

// ---- The Professor: bolts down the rows, and a soul in three books ----
{
    const { boss, floor, events, run, count, now } = arena('professor');
    const shelves = [[1, 1], [9, 1], [1, 9], [9, 9]].map(([i, j], n) => fixture(n + 1, 'soulShelf', i, j, { book: n < 3 || undefined }));
    floor.monsters.push(...shelves);
    const target = { i: 5, j: 9, dead: false, sight: 12, id: 1 };
    Object.assign(boss, { awake: true });
    run([target], 0.2);
    const bolt = events.find((e) => e.type === 'bolt');
    check(bolt?.squares.some((q) => q.i === 5 && q.j === 9) && bolt.squares.every((q) => q.i === 5), 'he casts down the column at a hero in it');
    const cover = fixture(9, 'soulShelf', 5, 7);
    floor.monsters.push(cover);
    check(!boltSquares(floor.dungeon, { i: 5, j: 5 }, [0, 1], 9, floor.monsters).some((q) => q.j >= 7), 'a bookcase stops it');
    const { raise } = BOSSES.professor;
    boss.hp = 0;
    check(fallsDown(boss, floor.monsters) && boss.down, 'he only falls while his soul is on the shelves');
    run([target], raise.after + 0.2);
    check(count('rise') === 1 && !boss.down && boss.hp >= boss.type.maxHp * raise.share, 'and gets up again');
    shelves[0].shut = shelves[1].shut = true;
    Object.assign(boss, { hp: 40, flitAt: undefined, busyUntil: 0 });
    const from = now();
    run([target], 3);
    const flit = events.find((e) => e.type === 'flit' && e.time >= from);
    check(!!flit && booksLeft(floor.monsters).length === 1, 'from half health on he goes to a book that is left');
    shelves[2].shut = true;
    check(!fallsDown(boss, floor.monsters), 'with all three burned he can die');
}

// ---- The Showrunner: three rounds, each with an old trick ----
{
    const { boss, floor, events, run, count } = arena('showrunner');
    floor.waters = new Waters(floor.dungeon, { decor: { pools: [], props: [] } });
    floor.dungeon.rooms = [{ x: 0, y: 0, width: ROOM_SIZE, height: ROOM_SIZE }];
    floor.bossRoom = 0;
    floor.platform = new Set(Array.from({ length: ROOM_SIZE }, (_, i) => [`${i},0`, `${i},1`]).flat());
    floor.monsters.push(fixture(1, 'vigilCandle', 9, 9, { shut: true }));
    const target = { i: 5, j: 10, dead: false, sight: 12, id: 1 };
    boss.awake = true;
    run([target], 1);
    check(count('charge') === 1 && movesOf(boss).slam && !movesOf(boss).flood && !movesOf(boss).dark && healingRate(boss, floor.waters, 0) === 0, 'round one: he charges, and nothing else');
    boss.hp = boss.type.maxHp * 0.3;
    boss.busyUntil = 0;
    run([target], 0.1);
    check(boss.round === 1 && count('round') === 1 && events.at(-1).squares.length === 1, 'round two comes first however hard he was hit, with a guest');
    check(movesOf(boss).flood && !movesOf(boss).charge && healingRate(boss, floor.waters, 0) > 0, 'he heals while he is dry');
    run([target], 1.5);
    check(boss.round === 2 && movesOf(boss).dark && !movesOf(boss).flood && count('round') === 2, 'round three: the dark');
    Object.assign(boss, { i: 1, j: 1 });
    check(healingRate(Object.assign(boss, { inDark: true }), floor.waters, 0) > 0 && healingRate({ ...boss, inDark: false }, floor.waters, 0) === 0, 'where only the candles stop him healing');
    run([target], 20);
    check(count('charge') === 1 && count('round') === 2, 'there is no round four');
}

// ---- Blows, saves and hints ----
{
    const armoured = Object.assign(rollCharacter(seededRandom('armour'), 'warrior'), { armor: 0 });
    let worst = Infinity;
    for (let n = 0; n < 300; n++) {
        const blow = monsterBlow(scaleMonsterType(monsterType('widow'), 5), armoured, 99);
        if (blow.outcome !== 'dodged') worst = Math.min(worst, blow.outcome === 'hit' ? blow.damage.afterArmor : 0);
    }
    check(worst === 1, 'some of a deep boss\'s blow gets past any armor');
    check(contextHint({ coffin: true, search: { name: 'urn' } }).text === 'E: shut the coffin', 'the hint says how to shut a coffin');
    check(contextHint({ lever: true }).text === 'E: pull the drain lever', 'and how to pull a lever');
    check(contextHint({ candle: true }).text === 'E: light the candles' && contextHint({ shelf: true, stairs: true, sealed: true }).text === 'E: search the glowing bookcase', 'and what to do with candles and bookcases, even from the sealed stairs');
}

// ---- The shared dungeon ----
// ---- The Foreman: belts that run into a furnace ----
{
    const { boss, floor, events, run, count, now } = arena('foreman');
    const { belts } = BOSSES.foreman;
    floor.belts = [[[2, 5], [3, 5], [4, 5], [5, 5], [6, 5], [7, 5]]];
    const lever = fixture(1, 'beltLever', 5, 8);
    floor.monsters.push(lever);
    const hero = { i: 3, j: 5, dead: false, sight: 12, id: 1 };
    Object.assign(boss, { awake: true, entered: true, busyUntil: 99, turnAt: 99 });
    run([hero], belts.step + 0.1);
    check(boss.i === 4 && events.find((e) => e.type === 'belt').carried[0].i === 2, 'the belts carry everyone on them away from the furnace');
    boss.i = 6;
    lever.shut = true;
    check(turnBelts(boss, floor.belts, belts.feeds, now()) && boss.riding, 'turned around under him, they take his feet away');
    const before = boss.hp;
    run([{ ...hero, i: 9, j: 9 }], belts.step * 2 + 0.2);
    check(boss.hp === before - Math.round(boss.type.maxHp * belts.burn) && boss.openUntil > now() && !boss.riding && !floor.belts[0].some(([i, j]) => i === boss.i && j === boss.j), 'the furnace burns him and spits him out, wide open');
    boss.busyUntil = 99;
    run([{ ...hero, i: 9, j: 9 }], belts.feeds);
    check(count('opened') === 1 && !lever.shut && !isReady(lever, now()) && isReady(lever, now() + belts.rest), 'then the lever springs back, and rests');
    Object.assign(boss, { i: 5, j: 8, turnAt: 0, angered: true, beltAt: undefined });
    events.length = 0;
    run([{ ...hero, i: 2, j: 5 }], 0.1);
    check(count('turn') === 1 && boss.feedUntil && !boss.riding, 'he turns them himself when a hero is on them and he is not');
    run([{ ...hero, i: 2, j: 5 }], belts.step + belts.angryStep * 2);
    check(count('belt') >= 2 && belts.angryStep * 2 === belts.step, 'and from half health on they run twice as fast');
    const [front, back] = [{ i: 4, j: 5 }, { i: 3, j: 5 }];
    const { moved } = shiftBelts(floor.dungeon, floor.belts, true, [back, front], (i, j) => [front, back].some((r) => r.i === i && r.j === j));
    check(moved.length === 2 && front.i === 5 && back.i === 4, 'two in a row both move');
    check(shiftBelts(floor.dungeon, floor.belts, true, [back], (i) => i === 5).moved.length === 0, 'nobody is carried onto somebody else');
}

// ---- The Unfinished: hard while it is cold ----
{
    const { boss, floor, events, run, count, now } = arena('unfinished');
    const { hard, forge, hurl } = BOSSES.unfinished;
    const oven = fixture(1, 'coldForge', 6, 6);
    floor.monsters.push(oven);
    const hero = { i: 9, j: 9, dead: false, sight: 12, id: 1 };
    Object.assign(boss, { awake: true, busyUntil: 99 });
    run([hero], 0.1);
    check(boss.hard && felt(boss, 50) === Math.round(50 * hard.felt), 'cold, it hardly feels a blow');
    oven.shut = true;
    run([hero], 0.1);
    check(!boss.hard && felt(boss, 50) === 50, 'beside a lit forge it does');
    Object.assign(boss, { i: 1, j: 1 });
    run([hero], forge.soft - 0.3);
    check(!boss.hard, 'and for a while after');
    run([hero], 0.6);
    check(boss.hard, 'but not for long');
    run([hero], forge.burns);
    check(!oven.shut && count('opened') === 1 && !isReady(oven, now()) && isReady(oven, now() + forge.cools), 'the forge burns out, and has to cool');
    Object.assign(boss, { hp: 60, lastHp: 60, busyUntil: 0 });
    run([hero], 0.1);
    const thrown = events.find((e) => e.type === 'marked');
    check(thrown?.what === 'hurl' && thrown.squares[0].i === hero.i && thrown.squares[0].j === hero.j, 'from half health on it throws molten metal at a hero');
    boss.busyUntil = 99;
    settleMarked(boss, 'hurl', thrown.squares, now());
    run([hero], 2.2);
    check(count('sear') === 3 || count('sear') === 2, 'which burns whoever stays on it once a second');
    run([hero], hurl.burns);
    check(boss.embers.length === 0, 'until it has cooled');
}

// ---- Brass Bertha: her shell is a boiler ----
{
    const { boss, floor, events, run, count, now } = arena('brassBertha');
    Object.assign(floor, { bossRoom: 0 });
    floor.dungeon.rooms = [{ x: 0, y: 0, width: ROOM_SIZE, height: ROOM_SIZE }];
    const { hard, steam, blast } = BOSSES.brassBertha;
    const vents = [[2, 2], [8, 2], [2, 8], [8, 8]].map(([i, j], n) => fixture(n + 1, 'steamVent', i, j));
    floor.monsters.push(...vents);
    const hero = { i: 9, j: 5, dead: false, sight: 12, id: 1 };
    Object.assign(boss, { awake: true, busyUntil: 99 });
    run([hero], steam.first + steam.apart * 3 + 0.2);
    check(events.filter((e) => e.what === 'steam').length >= 4 && events.find((e) => e.what === 'steam').squares.length === 4, 'every open vent blows over the squares beside it');
    check(boss.hard && felt(boss, 100) === Math.round(100 * hard.felt), 'her shell turns blows aside');
    for (const vent of vents) vent.shut = true;
    events.length = 0;
    run([hero], 0.1);
    const burst = events.find((e) => e.what === 'blast');
    check(burst && burst.squares.every((q) => Math.hypot(q.i - 5, q.j - 5) <= blast.radius) && burst.squares.length > 20, 'with every vent plugged she is about to burst');
    run([hero], 1);
    check(count('marked') === 1, 'once');
    settleMarked(boss, 'blast', burst.squares, now());
    run([hero], 0.1);
    check(boss.burst && !boss.hard && boss.hp === boss.type.maxHp - Math.round(boss.type.maxHp * blast.cost) && felt(boss, 100) === 135, 'without her shell every blow does more');
    Object.assign(boss, { busyUntil: 0, chargeReadyAt: 999 });
    run([hero], 0.05);
    check(Math.abs(boss.busyUntil - now() - boss.type.stepSeconds * blast.quick) < 0.11, 'and she is quicker on her feet');
    boss.busyUntil = 99;
    run([], 0.1);
    boss.busyUntil = 0;
    run([{ ...hero, i: 20, j: 5, sight: 0 }], 40);
    check(count('calmed') === 1 && !boss.burst && vents.every((vent) => !vent.shut), 'when she gives up she gets it back, and the vents open');
}
check(contextHint({ belts: true }).text === 'E: turn the belts toward the furnace' && contextHint({ stairs: true, sealed: true, forge: true }).text === 'E: light the forge' && contextHint({ vent: true }).text === 'E: plug the vent', 'hints for the levers, forges and vents');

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
    const earned = (id) => to(out, id).filter((m) => m.t === 'award' && m.id === 'grubb').length;
    check(earned(ana.id) === 1 && earned(bo.id) === 1 && earned(cy.id) === 0, 'and its achievement, whoever landed the last blow');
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

{
    // The Sexton on the server.
    const room = new FloorRoom('boss-room', 4);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    const [first, second] = room.monsters.filter((m) => m.type.lid);
    const beside = (m) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => ({ i: m.i + di, j: m.j + dj })).find((q) => room.dungeon.grid[q.i][q.j] === ROOM && !room.dungeon.blocked.has(`${q.i},${q.j}`));
    check(!room.shutCoffin(id, first.id).length && !first.shut, 'a coffin out of reach stays open');
    ana.state.cell = beside(first);
    check(room.shutCoffin(id, first.id).some(([to, m]) => to === 'all' && m.ev === 'shut') && first.shut, 'E shuts the one beside you');
    check(room.monsterList().find((m) => m.id === first.id).shut, 'and newcomers find it shut');
    const out = [];
    room.woundMonster(second, 50, id, 'flame', out);
    check(second.shut && !second.dead && to(out, id).length === 1, 'a blow shuts one too, and does nothing else to it');
    room.helpArrives('graveSkeleton', [ana.state.cell], out);
    const skeleton = room.monsters.find((m) => m.type.fleeting);
    const bodies = room.remains.size;
    room.woundMonster(skeleton, 999, id, 'weapon', out);
    check(skeleton.dead && room.remains.size === bodies, 'his skeletons leave nothing to search');
    room.helpArrives('graveSkeleton', [ana.state.cell], out);
    room.woundMonster(boss, 9999, id, 'weapon', out);
    check(room.monsters.every((m) => m.dead || (!m.type.lid && !m.type.fleeting)), 'everything of his goes with him');
}
{
    // The Widow on the server.
    const room = new FloorRoom('boss-room', 5);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    boss.busyUntil = 99;
    const out = [];
    const { cell } = ana.state;
    const [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => room.dungeon.grid[cell.i + a][cell.j + b] === ROOM && !room.dungeon.blocked.has(`${cell.i + a},${cell.j + b}`));
    const web = { i: cell.i + di, j: cell.j + dj };
    room.spinWebs([web], out);
    check(room.plan.webs.length === 1 && to(room.join('Bo', hero('Bo')).out, 2).some((m) => m.t === 'welcome' && m.webs.length === 1), 'newcomers are told of the webs');
    room.players.get(2).state.cell = { ...room.plan.stairs }; // out of the way
    const step = room.move(id, web.i, web.j);
    check(isHeld(ana.state, room.time) && !room.plan.webs.length && to(step, 2).some((m) => m.t === 'webs' && m.gone.length === 1), 'stepping into one holds you and tears it');
    check(room.move(id, cell.i, cell.j)[0][1].t === 'correct', 'no walking away');
    room.attack(id, di, dj);
    check(room.move(id, cell.i, cell.j)[0][1].t === 'moved', 'until you swing');
    room.spinWebs([web], out);
    const heard = [];
    for (let t = 0; t < 1; t += 0.05) heard.push(...room.tick(0.05));
    check(!room.plan.webs.length, 'a swing at a web cuts it down');
    ana.state.cell = { ...room.plan.bossPost };
    boss.aloft = true;
    heard.length = 0;
    room.windUpDrop(boss, dropSquares(room.dungeon, ana.state.cell), heard);
    for (let t = 0; t < BOSSES.widow.climb.windup + 0.1; t += 0.05) heard.push(...room.tick(0.05));
    check(to(heard, id).some((m) => m.ev === 'landed') && to(heard, id).some((m) => m.t === 'hurt' && m.kind === 'drop' && m.damage === 350) && !boss.aloft, 'her drop hurts whoever stays under it');
}
// Every boss gives its own achievement: to each hero who fought it online, and to a hero alone.
for (let depth = 1; depth <= 25; depth++) {
    const key = bossKeyFor(depth);
    const room = new FloorRoom('boss-awards', depth);
    const [ana, bo] = ['Ana', 'Bo'].map((name) => room.join(name, hero(name)).id);
    const guards = room.monsters.filter((m) => isBoss(m.type));
    for (const m of guards) m.fighters = new Set([ana, bo]);
    const out = [];
    room.killMonster(guards[0], ana, out);
    for (const id of [ana, bo]) check(to(out, id).filter((m) => m.t === 'award' && m.id === key).length === 1, `${key}: its achievement for both who fought it`);

    const solo = [];
    const game = { hero: { health: 10, stats: {} }, count: () => 1, achieve: (id) => solo.push(id) };
    for (const m of guards) fighting.killAchievements.call(game, m, 'weapon', false);
    check(solo.filter((id) => id === key).length === 1, `${key}: its achievement for a hero alone`);
}
{
    // The Linens on the server.
    const scores = new Leaderboard();
    const room = new FloorRoom('boss-room', 6, { scores });
    const { id } = room.join('Ana', hero('Ana'));
    const [lord, lady] = room.monsters.filter((m) => isBoss(m.type));
    const out = [];
    room.woundMonster(lord, 9999, id, 'weapon', out);
    check(!lord.dead && lord.down && to(out, id).some((m) => m.ev === 'fell') && !out.some(([, m]) => m.t === 'prize') && room.stairsSealedFor(id), 'one down: no prize, and the stairs stay shut');
    room.woundMonster(lord, 50, id, 'bolt', out);
    check(!lord.dead && to(out, id).at(-1).why === 'down', 'blows at the fallen one are wasted');
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => ({ i: lord.i + di, j: lord.j + dj, di, dj }))
        .find(({ i, j, di, dj }) => canMove(room.dungeon, i, j, -di, -dj) && (i !== lady.i || j !== lady.j));
    room.players.get(id).state.cell = { i: beside.i, j: beside.j };
    check(!to(room.move(id, lord.i, lord.j), id).some((m) => m.t === 'correct') && room.players.get(id).state.cell.i === lord.i && room.players.get(id).state.cell.j === lord.j, 'a player may step over the fallen one');
    room.time = 50;
    room.players.get(id).state.cell = { ...lady };
    const swung = [];
    lord.busyUntil = lady.busyUntil = 99;
    room.windUpSlam(lord, [lady], swung);
    for (let t = 0; t < 1.2; t += 0.05) swung.push(...room.tick(0.05));
    check(!to(swung, id).some((m) => m.t === 'hurt'), 'a slam dies with the one who fell');
    out.length = 0;
    room.woundMonster(lady, 9999, id, 'weapon', out);
    check(lord.dead && lady.dead && to(out, id).filter((m) => m.t === 'died').length === 2, 'both down: both dead');
    check(to(out, id).filter((m) => m.t === 'prize').length === 1 && scores.top('boss-room')[0].bosses === 1 && !room.stairsSealedFor(id), 'one prize, and the stairs open');
}

{
    // The Blockage on the server.
    const room = new FloorRoom('boss-room', 7);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const levers = room.monsters.filter((m) => m.type.lever);
    const water = () => room.waters.openWater(room.time, (i, j) => room.inArena(i, j)).length;
    const full = water();
    const out = [];
    levers.forEach((lever) => room.woundMonster(lever, 5, id, 'weapon', out));
    check(full > 0 && water() === 0 && to(out, id).filter((m) => m.t === 'surface').length === 3 && levers.every((m) => m.shut && !m.dead), 'the levers empty the pool for everyone');
    const late = to(room.join('Bo', hero('Bo')).out, 2).find((m) => m.t === 'welcome');
    const waters = new Waters(room.dungeon, room.plan);
    waters.apply(JSON.parse(JSON.stringify(late.surfaces)), 0);
    check(waters.openWater(500, (i, j) => room.inArena(i, j)).length === 0, 'newcomers find it empty, and it stays so');
    room.calmBoss(boss, out);
    check(water() === full, 'and it fills again if everyone leaves');
    boss.awake = true;
    boss.hp = 100;
    [boss.i, boss.j] = room.waters.openWater(room.time, (i, j) => room.inArena(i, j))[0];
    boss.busyUntil = 99;
    const heard = [];
    for (let t = 0; t < 1; t += 0.05) heard.push(...room.tick(0.05));
    check(to(heard, id).filter((m) => m.ev === 'health' && m.hp > 100).length >= 2, 'everyone hears that it is healing');
}
{
    // Old Rime and Hrungk on the server.
    const room = new FloorRoom('boss-room', 8);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    boss.busyUntil = 99;
    const squares = room.waters.openWater(room.time, (i, j) => room.inArena(i, j)).map(([i, j]) => ({ i, j }));
    ana.state.cell = { ...squares[0] };
    const heard = [];
    room.windUpFrost(boss, squares, heard);
    for (let t = 0; t < BOSSES.oldRime.frost.windup + 0.1; t += 0.05) heard.push(...room.tick(0.05));
    check(to(heard, id).some((m) => m.t === 'hurt' && m.kind === 'frost' && m.damage === 300) && to(heard, id).some((m) => m.t === 'paralysed' && m.why === 'ice'), 'frost hurts and holds whoever stands in the water');
    check(squares.every(({ i, j }) => room.waters.stateAt(i, j, room.time) === 'ice'), 'and the pool is ice');
}
{
    const room = new FloorRoom('boss-room', 9);
    const { id } = room.join('Ana', hero('Ana'));
    const bo = room.players.get(room.join('Bo', hero('Bo')).id);
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    room.monsters = [boss];
    boss.busyUntil = 99;
    boss.awake = true;
    const squares = floodSquares(room.dungeon, room.dungeon.rooms[room.plan.bossRoom], (i, j) => room.inArena(i, j), room.platform);
    ana.state.cell = { ...squares.find((q) => q.i !== boss.i || q.j !== boss.j) };
    const [i, j] = room.plan.platform.find((k) => !room.dungeon.blocked.has(k)).split(',').map(Number);
    bo.state.cell = { i, j };
    const heard = [];
    room.windUpFlood(boss, squares, heard);
    for (let t = 0; t < BOSSES.hrungk.flood.windup + 0.2; t += 0.05) heard.push(...room.tick(0.05));
    const drenched = (p) => to(heard, p.id).some((m) => m.t === 'hurt' && m.kind === 'flood' && m.damage === 400);
    check(drenched(ana) && !drenched(bo) && to(heard, bo.id).some((m) => m.ev === 'flooded'), 'the flood hits everyone who is not on the platform');
    check(healingRate(boss, room.waters, room.time) === 0, 'and soaks him');
}

{
    // The Vicar's candles, the Professor's bolts and books, and the Showrunner's rounds on the server.
    const room = new FloorRoom('boss-room', 10);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    boss.busyUntil = 99;
    const candle = room.monsters.find((m) => m.type.lit);
    candle.shut = false;
    const out = [];
    room.woundMonster(candle, 5, id, 'weapon', out);
    check(candle.shut && !candle.dead && to(out, id).some((m) => m.ev === 'shut' && m.id === candle.id), 'a blow lights a candle for everyone');
    boss.inDark = true;
    room.strike(room.players.get(id), boss, { total: 30, afterArmor: 20 }, 'bolt', out);
    check(boss.hp === boss.type.maxHp - 6 && to(out, id).at(-1).damage === 6, 'in the dark he feels less of a spell, and everyone hears how much');
    room.woundMonster(boss, 20, id, 'blast', out);
    check(boss.hp === boss.type.maxHp - 12, 'or of anything else');
}
{
    const room = new FloorRoom('boss-room', 11);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    boss.busyUntil = 99;
    const out = [];
    const line = [{ ...ana.state.cell }];
    room.windUpBolt(boss, line, out);
    for (let t = 0; t < BOSSES.professor.bolt.windup + 0.1; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, id).some((m) => m.t === 'hurt' && m.kind === 'bolt' && m.damage === 300), 'a bolt takes its share of whoever is in the line');
    room.woundMonster(boss, 9999, id, 'weapon', out);
    check(boss.down && !boss.dead, 'he falls');
    const books = room.monsters.filter((m) => m.book);
    books.forEach((shelf) => room.woundMonster(shelf, 5, id, 'weapon', out));
    check(boss.dead && to(out, id).filter((m) => m.t === 'prize').length === 1 && !room.stairsSealedFor(id), 'and burning his last book while he is down finishes him, with one prize');
}
{
    const room = new FloorRoom('boss-room', 12);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    Object.assign(boss, { awake: true, hp: 150, lastHp: 150 });
    const r = room.dungeon.rooms[room.plan.bossRoom];
    room.players.get(id).state.cell = { i: r.x, j: r.y };
    const out = [];
    for (let t = 0; t < 2; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, id).some((m) => m.ev === 'round' && m.round === 1) && to(out, id).some((m) => m.t === 'spawned' && m.monsters[0].type === 'pilotPup'), 'a new round is announced, and its guest arrives');
    const late = to(room.join('Bo', hero('Bo')).out, 2).find((m) => m.t === 'welcome');
    check(late.monsters.find((m) => m.type === 'showrunner').round === 1, 'newcomers hear which round it is');
}

{
    // The Foreman's belts and furnace, and Bertha's shell, on the server.
    const room = new FloorRoom('boss-room', 13);
    const ana = room.players.get(room.join('Ana', hero('Ana')).id);
    const bo = room.players.get(room.join('Bo', hero('Bo')).id);
    const boss = livingBoss(room.monsters);
    const lane = room.plan.belts[0];
    const cell = ([i, j]) => ({ i, j });
    Object.assign(boss, cell(lane[1]), { awake: true, entered: true, busyUntil: 99, turnAt: 99 });
    ana.state.cell = cell(lane.at(-1));
    bo.state.cell = { ...room.plan.bossPost };
    const lever = room.monsters.find((m) => m.type.turnsBelts);
    const out = [];
    room.woundMonster(lever, 5, bo.id, 'weapon', out);
    check(lever.shut && boss.riding && to(out, bo.id).some((m) => m.ev === 'shut' && m.id === lever.id), 'a blow on a lever turns the belts, and he loses his feet');
    const { belts } = BOSSES.foreman;
    for (let t = 0; t < belts.step + 0.1; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, ana.id).some((m) => m.t === 'carried' && m.by === boss.id) && to(out, ana.id).some((m) => m.t === 'hurt' && m.kind === 'furnace' && m.damage === 300), 'the furnace burns a hero at its mouth');
    check(out.some(([who, m]) => who.except === ana.id && m.t === 'moved' && m.i === ana.state.cell.i && m.j === ana.state.cell.j) && !lane.some(([i, j]) => i === ana.state.cell.i && j === ana.state.cell.j), 'and throws them out beside the belt, where everyone sees them');
    check(boss.i === lane[2][0] && boss.j === lane[2][1] && to(out, bo.id).some((m) => m.ev === 'belt' && m.moves[0].join() === [boss.id, boss.i, boss.j].join()), 'the belt carries him a square');
    check(room.move(ana.id, 0, 0)[0][1].t === 'correct', 'a step from where the hero no longer is gets corrected');
}
{
    const room = new FloorRoom('boss-room', 15);
    const ana = room.players.get(room.join('Ana', hero('Ana')).id);
    const boss = livingBoss(room.monsters);
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0, hard: true });
    const out = [];
    for (const vent of room.monsters.filter((m) => m.type.vent)) room.woundMonster(vent, 5, ana.id, 'weapon', out);
    const [spot] = helpSquares(room.dungeon, boss, 1, () => false);
    ana.state.cell = spot;
    for (let t = 0; t < BOSSES.brassBertha.blast.windup + 0.2; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, ana.id).some((m) => m.ev === 'marked' && m.what === 'blast') && to(out, ana.id).some((m) => m.t === 'hurt' && m.kind === 'blast' && m.damage === 500), 'her bursting shell takes half the health of whoever is near');
    check(boss.burst && to(out, ana.id).some((m) => m.ev === 'health' && m.hp === boss.hp), 'and costs her health too');
    const late = to(room.join('Bo', hero('Bo')).out, 2).find((m) => m.t === 'welcome');
    check(late.monsters.find((m) => m.type === 'brassBertha').burst, 'newcomers see her without it');
}

// ---- Queen Quota, Mother Mildew and Buttercup ----

// Their arena on an open 9 by 9 floor, with `others` standing about. Returns what they do when run().
const arenaOf = (key, others, heroes) => {
    const SIZE = 9;
    const grid = Array.from({ length: SIZE + 2 }, (_, i) => Array.from({ length: SIZE + 2 }, (_, j) => (i > 0 && j > 0 && i <= SIZE && j <= SIZE ? ROOM : EMPTY)));
    const dungeon = { grid, gridSize: SIZE + 2, rooms: [{ x: 1, y: 1, width: SIZE, height: SIZE }], doorEdges: new Set(), blocked: new Set() };
    const inArena = (i, j) => grid[i]?.[j] === ROOM;
    const type = scaleMonsterType(monsterType(key), monsterType(key).minDepth);
    const boss = { id: 0, type, hp: type.maxHp, i: 5, j: 5, awake: true, entered: true, busyUntil: 0, attackReadyAt: 0, slamReadyAt: 999, chargeReadyAt: 999, hurlAt: 999 };
    const monsters = [boss, ...others.map(([kind, i, j], n) => ({ id: n + 1, type: monsterType(kind), hp: monsterType(kind).maxHp, i, j, awake: false, busyUntil: 0, attackReadyAt: 0 }))];
    const floor = { dungeon, monsters, isSafe: () => false, isMerchant: () => false, inArena, bossPost: { i: 5, j: 5 }, stairs: { i: 4, j: 5 }, bossRoom: 0 };
    const events = [];
    let now = 0;
    const run = (seconds, each = () => {}) => {
        const from = events.length;
        for (let t = 0; t < seconds; t += 0.05) {
            now += 0.05;
            runMonsters(floor, heroes, now, 0.05, (event) => {
                events.push({ ...event, at: now });
                if (event.type === 'raise') monsters.push({ id: monsters.length, type: monsterType(event.kind ?? BOSSES[key].larder.type), hp: 26, ...event.squares[0], awake: true, busyUntil: 0, attackReadyAt: 0 });
            });
            each(now);
        }
        return events.slice(from);
    };
    return { boss, floor, monsters, run, clock: () => now };
};
const someone = (i, j) => ({ i, j, dead: false, sight: 6 });
{
    const { boss, monsters, run } = arenaOf('queenQuota', [['crumbPile', 1, 1], ['crumbPile', 9, 9]], [someone(9, 1)]);
    const start = bulkOf(boss);
    const events = run(25);
    const fed = events.filter((e) => e.type === 'fed');
    check(fed.length > 0 && fed.every((e) => e.by.type.carries) && events.some((e) => e.type === 'load') && boss.i === 5 && boss.j === 5, 'workers carry crumbs to the queen, who stays on her nest');
    check(events.filter((e) => e.type === 'emptied').length === 2 && !pilesLeft(monsters).length, 'and a pile runs out');
    run(40);
    check(bulkOf(boss) === 0 && start === 3, 'without food she starves');
    check(felt(boss, 20) > 20, 'and then feels every blow');
    feed(boss, 99);
    check(bulkOf(boss) === BOSSES.queenQuota.larder.most && felt(boss, 20) < 5 && slamOf(boss).share > BOSSES.queenQuota.slam.share, 'stuffed, she barely does, and hits harder');
}
{
    const { boss, monsters, run } = arenaOf('queenQuota', [['crumbPile', 1, 1]], [someone(9, 1)]);
    monsters[1].crumbs = 3;
    Object.assign(boss, { hp: 60, lastHp: 60, workerAt: 999 });
    const events = run(12);
    check(events.some((e) => e.type === 'angered') && events.some((e) => e.type === 'fed' && e.by === monsters[1]) && monsters[1].shut, 'at half health she leaves the nest and eats a pile whole');
}
{
    const hero = someone(9, 1);
    const { boss, monsters, run } = arenaOf('motherMildew', [['rootKnot', 1, 1], ['rootKnot', 9, 9]], [hero]);
    run(1);
    const early = boss.mold.length;
    check(early >= 9 && boss.mold.includes('1,1'), 'the mold starts from her and her roots');
    run(60);
    check(boss.mold.length > early && boss.mold.length <= 81 * BOSSES.motherMildew.mold.most && !boss.mold.includes('9,1') && boss.i === 5, 'it spreads, but not everywhere, and not under a hero');
    check(boss.hard && felt(boss, 100) === 12, 'she is hard while her roots are whole');
    const [i, j] = boss.mold[0].split(',').map(Number);
    check(clearMold(boss, i, j) && !boss.mold.includes(`${i},${j}`) && !clearMold(boss, i, j), 'a blow clears a square');
    boss.mold.push('9,1');
    check(run(2.5).some((e) => e.type === 'sear' && e.what === 'mold' && e.hero === hero), 'standing still on it hurts');
    const pacing = run(4, (now) => (hero.j = 1 + (Math.floor(now / 0.4) % 2), boss.mold = [...new Set([...boss.mold, '9,1', '9,2'])]));
    check(pacing.filter((e) => e.type === 'sear').length < 4, 'walking over it is kinder');
    for (const root of monsters.slice(1)) {
        root.shut = true;
        cutRoot(boss);
    }
    check(boss.hp === boss.type.maxHp - 2 * Math.round(boss.type.maxHp * 0.1) && !isHard(boss, monsters, 0), 'cutting them costs her, and leaves her soft');
}
{
    const { glare } = BOSSES.buttercup;
    const still = arenaOf('buttercup', [], [someone(1, 1)]);
    const calm = still.run(glare.first + glare.warn + glare.holds + 1);
    check(calm.some((e) => e.type === 'glare') && calm.some((e) => e.type === 'nuzzle') && !calm.some((e) => e.type === 'gallop'), 'nobody moves: she comes up to them');
    check(Math.abs(still.boss.i - 1) + Math.abs(still.boss.j - 1) === 1 && still.boss.openUntil > still.clock(), 'and stands there wide open');
    const hero = someone(1, 1);
    const fidget = arenaOf('buttercup', [], [hero]);
    let from = Infinity;
    const events = fidget.run(glare.first + glare.warn + glare.holds, (now) => {
        if (fidget.boss.glaring) from = Math.min(from, fidget.boss.glaring.from);
        if (now > from + 0.3) hero.i = 2;
        else if (now > from - 0.5) hero.j = 2; // before she looks it is still allowed
    });
    const gallop = events.find((e) => e.type === 'gallop');
    check(gallop?.hero === hero && gallop.at > from + 0.3 && !events.some((e) => e.type === 'nuzzle'), 'somebody moves while it is lit: she is on them, but not for a step before that');
}
check(contextHint({ still: true, threat: 'unicorn' }).text === 'Stand still!' && contextHint({ stairs: true, sealed: true, root: true }).text.includes('root') && contextHint({ crumbs: true }).text.includes('crumbs'), 'hints for all three');
{
    // On the server.
    const room = new FloorRoom('boss-room', 17);
    const { id } = room.join('Ana', hero('Ana'));
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    Object.assign(boss, { awake: true, entered: true, busyUntil: 99 });
    const [spot] = helpSquares(room.dungeon, boss, 1, (i, j) => !room.inArena(i, j) || room.monsters.some((m) => m.i === i && m.j === j));
    ana.state.cell = spot;
    const out = [];
    for (let t = 0; t < 2.5; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, id).some((m) => m.ev === 'mold' && m.squares.length) && to(out, id).some((m) => m.t === 'hurt' && m.kind === 'mold' && m.damage === 80), 'the mold grows for everyone, and hurts');
    out.length = 0;
    room.clearFloor(spot.i, spot.j, out);
    check(to(out, id).some((m) => m.ev === 'scrubbed') && !boss.mold.includes(`${spot.i},${spot.j}`), 'a blow scrubs a square for everyone');
    const late = to(room.join('Bo', hero('Bo')).out, 2).find((m) => m.t === 'welcome');
    check(late.monsters.find((m) => m.type === 'motherMildew').mold.length === boss.mold.length, 'newcomers see the mold');
    const root = room.monsters.find((m) => m.type.root);
    room.woundMonster(root, 5, id, 'weapon', out);
    check(root.shut && boss.hp === boss.type.maxHp - Math.round(boss.type.maxHp * 0.1) && to(out, id).some((m) => m.ev === 'health' && m.hp === boss.hp), 'a cut root costs her health');
}
{
    const room = new FloorRoom('boss-room', 18);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const out = [];
    room.windUpGallop(boss, { id }, out);
    for (let t = 0; t < 0.6; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, id).some((m) => m.ev === 'gallop' && m.target === id) && to(out, id).some((m) => m.t === 'hurt' && m.kind === 'gallop' && m.damage === 450), 'her horn takes its share of whoever moved');
}

// ---- The Understudy, the Croupier and the Ringmaster ----
{
    const hero = someone(5, 8);
    const { boss, floor, run, clock } = arenaOf('understudy', [], [hero]);
    const { spikes, mirror } = BOSSES.understudy;
    floor.spikes = ['3,5', '7,8'];
    check(run(2).some((e) => e.type === 'copies' && e.hero === hero) && boss.i === 5 && boss.j === 5, 'it copies the hero in its room, and stands still while they do');
    check(boss.hard && felt(boss, 100) === 8, 'blows do nothing to a reflection');
    hero.i++;
    run(0.1);
    check(boss.i === 4 && boss.j === 5, 'a step to the right takes it to the left');
    hero.j++;
    run(0.1);
    hero.j--;
    run(0.1);
    check(boss.i === 4 && boss.j === 5, 'up is still up, and down is down');
    const hp = boss.hp;
    hero.i++;
    const events = run(0.1);
    const pricked = events.filter((e) => e.type === 'pricked');
    check(boss.i === 3 && pricked.some((e) => !e.hero && e.square === '3,5') && boss.hp === hp - Math.round(boss.type.maxHp * spikes.cost) && isOpen(boss, clock()), 'it follows its hero onto the spikes, which costs it dear');
    check(pricked.some((e) => e.hero === hero && e.square === '7,8') && !spikesUp(boss, '3,5', clock()) && spikesUp(boss, '3,5', clock() + spikes.resets), 'a hero can step on them too, and they stay flat for a while');
    run(0.1);
    check(!boss.hard && felt(boss, 100) === 100, 'blows count while it reels');
    hero.i--;
    run(0.1);
    check(boss.i === 3, 'it copies nothing meanwhile');
    run(spikes.stun);
    check(boss.hard, 'and then it is a reflection again');
    Object.assign(boss, { hp: 60, lastHp: 60 });
    const late = run(mirror.holds + 2);
    const from = late.find((e) => e.type === 'improvises');
    check(late.some((e) => e.type === 'angered') && from && late.some((e) => e.type === 'step' && e.at > from.at), 'from half health on it stops copying now and then, and comes for its hero');
    run(0.2);
    check(boss.hard, 'and goes back to copying');
}
{
    const hero = someone(5, 7);
    const { boss, floor, run, clock } = arenaOf('croupier', [], [hero]);
    const { wheel } = BOSSES.croupier;
    check([[1, 0], [0, 1]].every(([di, dj]) => feltColor(3, 4) !== feltColor(3 + di, 4 + dj)) && new Set([feltColor(1, 1), feltColor(2, 1), feltColor(3, 1)]).size === 3, 'no two squares side by side share a color');
    Object.assign(boss, { attackReadyAt: 999 });
    const spin = run(wheel.first + wheel.lead + 0.2);
    const called = spin.find((e) => e.type === 'called');
    check(spin.some((e) => e.type === 'wheel') && called.color === feltColor(boss.i, boss.j) && !called.squares.some((q) => feltColor(q.i, q.j) === called.color) && called.squares.length === 54, 'the color under his own feet wins, and the rest of the floor loses');
    const lucky = run(wheel.spins).find((e) => e.type === 'payout');
    check(lucky && !lucky.burnt && boss.hp === boss.type.maxHp && boss.hard, 'left alone, the house wins');
    check(!shove(boss, hero, floor.dungeon, () => false), 'nobody shoves him while the wheel stands still');
    run(wheel.every + wheel.lead + 0.6);
    const { color } = boss.wheel;
    const from = { i: boss.i, j: boss.j };
    check(shove(boss, { i: from.i, j: from.j + 1 }, floor.dungeon, () => false) && boss.j === from.j - 1 && feltColor(boss.i, boss.j) !== color, 'a blow knocks him off it');
    const burnt = run(wheel.spins).find((e) => e.type === 'payout');
    run(0.1);
    check(burnt.burnt && boss.hp < boss.type.maxHp && isOpen(boss, clock()) && !boss.hard, 'and then he pays, and is out of luck for a while');
    const wall = { type: boss.type, wheel: {}, i: 1, j: 5 };
    check(shove(wall, { i: 2, j: 5 }, floor.dungeon, () => false) && wall.i === 1 && wall.j !== 5, 'against a wall he is knocked aside');
    boss.angered = true;
    const leads = [1, 2, 3, 4, 5, 6].map(() => {
        boss.wheel = undefined;
        Object.assign(boss, { wheelAt: 0, busyUntil: 0, hp: 100, lastHp: 100 });
        run(0.1);
        return boss.lead;
    });
    check(leads[1] > leads[0] && leads.at(-1) === wheel.latest && wheel.spins - wheel.latest > 1.5, 'from half health on he calls it later each time, but never too late to move');
}
{
    const hero = someone(9, 9);
    const { boss, floor, monsters, run, clock } = arenaOf('ringmaster', [['beastCage', 1, 1], ['beastCage', 9, 1]], [hero]);
    const { cages } = BOSSES.ringmaster;
    const beasts = () => monsters.filter((m) => m.type.hungry && !m.dead);
    Object.assign(boss, { attackReadyAt: 999 });
    run(cages.first + cages.every + 1);
    check(beasts().length === cages.most && new Set(beasts().map((m) => m.type.key)).size === 2, 'his cages let out two beasts');
    check(boss.hard && preyOf(boss, [hero]) === null, 'which hunt heroes as any beast would, while his whip keeps blows off him');
    const friend = { ...someone(1, 5), meat: true };
    check(preyOf(boss, [hero, friend]) === friend, 'one who carries meat comes first');
    Object.assign(boss, { i: 5, j: 5 });
    const at = dropMeat(boss, { i: boss.i, j: boss.j + 2 }, [0, -1], floor.dungeon, () => true, clock());
    check(at.i === boss.i && at.j === boss.j + 1 && preyOf(boss, [{ ...hero, i: 9, j: 9 }]) === boss, 'meat lands in front of whoever throws it, and whoever is nearest to it is prey, the boss included');
    Object.assign(hero, { i: 1, j: 9 });
    const events = run(cages.lasts + 0.2);
    const bites = events.filter((e) => e.type === 'maul').length;
    check(bites > 0 && boss.hp === boss.type.maxHp - bites * Math.round(boss.type.maxHp * cages.cost) && !boss.hard, 'his own beasts go for him, and his whip is no use');
    check(events.some((e) => e.type === 'eaten') && !boss.meat, 'and the meat is gone after a while');
    monsters[1].shut = true;
    check(run(cages.refills + 0.2).some((e) => e.type === 'opened' && e.monster === monsters[1]) && !monsters[1].shut, 'fresh meat goes on the hook');
    Object.assign(boss, { hp: 60, lastHp: 60 });
    run(3);
    check(beasts().length === cages.angryMost, 'at half health every cage opens');
}
{
    // On the server.
    const room = new FloorRoom('boss-room', 21);
    const { id } = room.join('Ana', hero('Ana'));
    const bo = room.join('Bo', hero('Bo')).id;
    const ana = room.players.get(id);
    const boss = livingBoss(room.monsters);
    const cages = room.monsters.filter((m) => m.type.cage);
    const [spot] = helpSquares(room.dungeon, cages[0], 1, () => false);
    ana.state.cell = spot;
    const took = room.shutCoffin(id, cages[0].id);
    check(ana.state.meat && to(took, bo).some((m) => m.ev === 'shut' && m.by === id), 'a hero takes the meat, and everyone sees who has it');
    ana.state.cell = helpSquares(room.dungeon, cages[1], 1, () => false)[0];
    check(!room.shutCoffin(id, cages[1].id).length && !cages[1].shut, 'one piece at a time');
    const thrown = to(room.throwMeat(id, 1, 0), bo).find((m) => m.ev === 'meat');
    check(thrown && boss.meat.i === thrown.i && boss.meat.j === thrown.j && !ana.state.meat && !room.throwMeat(id, 1, 0).length, 'and throws it once');
    const late = to(room.join('Cy', hero('Cy')).out, 3).find((m) => m.t === 'welcome');
    check(late.monsters.find((m) => m.type === 'ringmaster').meat.join() === `${thrown.i},${thrown.j}`, 'newcomers see where it lies');
}
{
    const room = new FloorRoom('boss-room', 20);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const { wheel } = BOSSES.croupier;
    const [spot] = helpSquares(room.dungeon, boss, 1, () => false);
    const ana = room.players.get(id);
    ana.state.cell = spot;
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0, wheelAt: 0, slamReadyAt: 99, attackReadyAt: 99 });
    const out = [];
    const tick = (seconds) => { for (let t = 0; t < seconds; t += 0.05) out.push(...room.tick(0.05)); };
    tick(wheel.lead + 0.2);
    const from = `${boss.i},${boss.j}`;
    room.woundMonster(boss, 10, id, 'weapon', out);
    check(to(out, id).some((m) => m.ev === 'called') && to(out, id).some((m) => m.ev === 'shoved' && m.i === boss.i && m.j === boss.j) && `${boss.i},${boss.j}` !== from, 'a blow on the server knocks him back too');
    tick(wheel.spins);
    check(to(out, id).some((m) => m.ev === 'payout' && m.burnt && m.hp === boss.hp) && to(out, id).some((m) => m.t === 'hurt' && m.kind === 'wheel' && m.damage === 350), 'the losing squares burn him, and the hero on one');
}
{
    const room = new FloorRoom('boss-room', 19);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const [i, j] = room.plan.spikes[0].split(',').map(Number);
    room.players.get(id).state.cell = { i, j };
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0 });
    const out = room.tick(0.05);
    check(to(out, id).some((m) => m.ev === 'copies' && m.target === id) && to(out, id).some((m) => m.ev === 'pricked' && m.target === id) && to(out, id).some((m) => m.t === 'hurt' && m.kind === 'spikes' && m.damage === 150), 'spikes hurt a hero on the server');
}

// ---- The Eye in the Rafters, the Demolition Crew and the Whole Union ----
{
    const eye = { i: 5, j: 5 };
    const flats = [{ i: 5, j: 7 }];
    check(!inView(eye, { i: 5, j: 9 }, flats) && inView(eye, { i: 5, j: 6 }, flats) && inView(eye, { i: 9, j: 9 }, flats) && inView(eye, { i: 5, j: 7 }, flats), 'scenery hides what is behind it, and nothing else');
    const hero = someone(5, 9);
    const { boss, floor, monsters, run, clock } = arenaOf('eyeInTheRafters', [['sceneryFlat', 5, 7], ['sceneryFlat', 2, 2], ['sceneryFlat', 8, 2]], [hero]);
    const { gaze, stare } = BOSSES.eyeInTheRafters;
    const turnTo = (at) => Object.assign(boss, { gaze: { angle: Math.atan2(at.i - boss.i, at.j - boss.j), speed: 0, at: clock() }, turnAt: 999, eyed: undefined });
    run(0.1);
    turnTo(hero);
    check(!run(1).some((e) => e.type === 'gazed'), 'its gaze stops at the scenery');
    Object.assign(hero, { i: 9, j: 5 });
    turnTo(hero);
    const caught = run(1.5).filter((e) => e.type === 'gazed');
    check(caught.length === 1 && caught[0].hero === hero, 'and catches a hero in the open once, not again at once');
    check(gazeReach(boss, 0, flats, floor.inArena) < 2 && gazeReach(boss, Math.PI / 2, flats, floor.inArena) > 3.5, 'its light on the floor ends where the gaze does');
    check(seesBlow(boss, { i: 6, j: 5 }) && !seesBlow(boss, { i: 4, j: 5 }) && felt(boss, 100, true) === Math.round(100 * gaze.felt) && felt(boss, 100, false) === 100, 'it shuts its lid on a blow it sees coming, not on one from behind');
    const marked = run(stare.first).find((e) => e.type === 'marked');
    check(marked?.what === 'stare' && marked.squares.some((q) => q.i === 9 && q.j === 5) && !marked.squares.some((q) => q.i === 5 && q.j === 9) && seesBlow(boss, { i: 4, j: 5 }), 'its stare reaches every square but those behind scenery');
    settleMarked(boss, 'stare', marked.squares, clock());
    check(isOpen(boss, clock()) && !seesBlow(boss, { i: 6, j: 5 }), 'and leaves it open from every side');
    Object.assign(boss, { hp: 100, lastHp: 100, stareAt: 999 });
    Object.assign(hero, { i: 1, j: 9 });
    const strike = run(6);
    const haul = strike.find((e) => e.type === 'haul');
    check(haul && haul.flat.dead && flatsUp(monsters).length === 2, 'at half health a stagehand takes a piece of scenery');
    if (haul.monster.laden) {
        haul.monster.dead = true;
        run(0.1);
        check(flatsUp(monsters).length === 3, 'and drops it when it dies');
    }
    run(30);
    check(flatsUp(monsters).length >= BOSSES.eyeInTheRafters.crew.leaves, 'they never take the last of it');
}
{
    const hero = someone(5, 9);
    const { boss, floor, run, clock } = arenaOf('demolitionCrew', [], [hero]);
    const { stomp, charge } = BOSSES.demolitionCrew;
    boss.hurlAt = 0;
    const marked = run(0.1).find((e) => e.type === 'marked');
    check(marked?.what === 'stomp' && marked.squares.some((q) => q.i === 5 && q.j === 9), 'it stomps at its hero');
    crackFloor(boss, [{ i: 5, j: 7 }, { i: 5, j: 8 }], clock());
    boss.hurlAt = 999;
    boss.busyUntil = clock() + 99;
    check(run(0.1).some((e) => e.type === 'cracks') && isCracked(boss, 5, 7) && boss.hard && felt(boss, 100) === 15, 'the floor cracks, and its hide is thick');
    Object.assign(hero, { i: 5, j: 8 });
    const fell = run(stomp.gives + 0.2).find((e) => e.type === 'gaveway');
    check(fell?.hero === hero && !isCracked(boss, 5, 8) && isCracked(boss, 5, 7), 'a crack gives way under a hero who lingers, and is boarded over');
    const result = runCharge(boss, { dir: [0, 1] }, [{ i: 5, j: 9 }], floor.dungeon, () => false, clock(), footing(boss, null, clock()));
    check(result.slips && !result.hit && boss.j === 7 && boss.hp === boss.type.maxHp - Math.round(boss.type.maxHp * charge.slip.cost), 'its charge ends in the first crack');
    boardOver(boss, boss.i, boss.j);
    run(0.1);
    check(!boss.hard && !boss.cracks.length && isOpen(boss, clock()), 'where it is stuck, and soft');
    crackFloor(boss, [{ i: 1, j: 1 }], clock());
    run(stomp.lasts + 0.1);
    check(!isCracked(boss, 1, 1), 'cracks are mended after a while');
    Object.assign(boss, { hp: 100, lastHp: 100, hurlAt: 0, busyUntil: 0, chargeReadyAt: 999, slamReadyAt: 999, attackReadyAt: 999 });
    const twice = run(stomp.windup + stomp.again + 1).filter((e) => e.type === 'marked');
    check(twice.length === 2, 'from half health on it stomps twice');
    crackFloor(boss, [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ i: boss.i + x, j: boss.j + y })), clock());
    boss.hurlAt = 999;
    check(!run(4).some((e) => e.type === 'step'), 'it does not walk onto its own cracks');
}
{
    const hero = someone(9, 9);
    const { boss, monsters, run, clock } = arenaOf('unionPresident', [], [hero]);
    const { megaphone } = BOSSES.unionPresident;
    run(0.2);
    const all = unionOf(boss, monsters);
    check(all.length === 3 && !boss.hard && all[1].hard && all[2].hard && felt(all[1], 100) === 5, 'both officers come in, and only the president, who has the megaphone, can be hurt');
    const passed = run(megaphone.every).filter((e) => e.type === 'passed');
    check(passed.length === 1 && boss.holder !== boss.id && boss.hard && !all.find((o) => o.id === boss.holder).hard && all.filter((o) => hasTheFloor(boss, o, clock())).length === 1, 'it goes to one of the others after a while');
    check(run(4).some((e) => e.type === 'marked' && e.what === 'squeal') || run(8).some((e) => e.what === 'squeal'), 'whoever has it shouts at a hero who is near');
    Object.assign(boss, { hp: 100, lastHp: 100, busyUntil: 0 });
    const strike = run(1);
    check(strike.some((e) => e.type === 'strike') && all.every((o) => !o.hard && isOpen(o, clock())), 'at half health they all go on strike, and anyone can be hit');
    const works = run(megaphone.strike + 0.2);
    check(works.some((e) => e.type === 'backtowork') && all.filter((o) => !o.hard).length === 1 && unionOf(boss, monsters).length === 3, 'for five seconds');
}
{
    // On the server.
    const room = new FloorRoom('boss-room', 24);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    room.players.get(id).state.cell = helpSquares(room.dungeon, boss, 1, () => false)[0];
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0 });
    let out = [...room.tick(0.05), ...room.tick(0.05)];
    const officers = room.monsters.filter((m) => m.type.officer);
    check(officers.length === 2 && to(out, id).filter((m) => m.t === 'spawned').length === 2, 'the officers arrive on the server too');
    boss.holder = officers[0].id;
    room.tick(0.05);
    const before = boss.hp;
    out = [];
    room.woundMonster(officers[0], 40, id, 'bolt', out);
    check(boss.hp === before - 40 && officers[0].hp === officers[0].type.maxHp && to(out, id).some((m) => m.ev === 'health' && m.id === boss.id && m.hp === boss.hp), 'what hurts the one with the megaphone comes off the president');
    room.woundMonster(officers[1], 40, id, 'bolt', out);
    check(boss.hp === before - 42, 'and a blow at anyone else does next to nothing');
    room.woundMonster(officers[0], 9999, id, 'bolt', out);
    check(boss.dead && officers.every((m) => m.dead) && to(out, id).some((m) => m.t === 'prize'), 'the union falls together');
}
{
    const room = new FloorRoom('boss-room', 22);
    const { id } = room.join('Ana', hero('Ana'));
    const boss = livingBoss(room.monsters);
    const [spot] = helpSquares(room.dungeon, boss, 1, () => false);
    room.players.get(id).state.cell = spot;
    Object.assign(boss, { awake: true, entered: true, busyUntil: 0, facing: Math.atan2(spot.i - boss.i, spot.j - boss.j) });
    const out = [];
    for (let t = 0; t < 0.5; t += 0.05) out.push(...room.tick(0.05));
    check(to(out, id).some((m) => m.ev === 'gaze' && m.gaze.length === 2) && to(out, id).some((m) => m.t === 'hurt' && m.kind === 'gaze' && m.damage === 150) && to(out, id).some((m) => m.t === 'paralysed' && m.why === 'gaze'), 'the gaze freezes a hero on the server');
    const late = to(room.join('Cy', hero('Cy')).out, 2).find((m) => m.t === 'welcome');
    check(late.monsters.find((m) => m.type === 'eyeInTheRafters').gaze.length === 2, 'newcomers see where it looks');
    for (let s = 0; s < 40; s++) {
        const { dungeon, plan, monsters } = planFloor(`boss-${s}`, 22);
        const eye = monsters.find((m) => m.type.gaze || m.type.key === 'eyeInTheRafters');
        const flats = flatsUp(monsters);
        const rooms = roomIndexGrid(dungeon);
        const hidden = floodSquares(dungeon, dungeon.rooms[plan.bossRoom], (i, j) => rooms[i]?.[j] === plan.bossRoom).filter((q) => !inView(eye, q, flats) && !flats.some((o) => o.i === q.i && o.j === q.j));
        check(flats.length >= 3 && hidden.length >= 3, `boss-${s}/22: enough scenery to hide behind (${flats.length}, ${hidden.length})`);
    }
}

// ---- The page ----
check(/#target-banner\.boss/.test(readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')), 'a boss has its own banner');

console.log({ fails, floors, roomy });
if (fails) process.exitCode = 1;
