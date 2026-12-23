// A floor room on the server (server/floor-room.js): players join and leave, legal steps are
// relayed and illegal ones corrected, and the server's monsters hunt the players and hurt them.
import { FloorRoom } from '../server/floor-room.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';
import { canMove } from '../src/dungeon.js';
import { SEARCHABLE } from '../src/inventory.js';
import { monsterType } from '../src/combat.js';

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

// Nobody walks through anybody: a step onto another player is put back, and a bump is heard.
{
    const pa = room.players.get(a.id).state.cell;
    const pb = room.players.get(b.id);
    const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([di, dj]) => canMove(room.dungeon, pa.i, pa.j, di, dj) && !room.monsters.some((m) => !m.dead && m.i === pa.i + di && m.j === pa.j + dj));
    const was = { ...pb.state.cell };
    pb.state.cell = { i: pa.i + side[0], j: pa.j + side[1] };
    const blocked = room.move(a.id, pb.state.cell.i, pb.state.cell.j);
    check(to(blocked, a.id).some((m) => m.t === 'correct' && m.i === pa.i && m.j === pa.j), 'a step onto another player is refused');
    check(to(room.bump(a.id, b.id), b.id).some((m) => m.t === 'bumped' && m.by === a.id), 'the one walked into hears the oof');
    pb.state.cell = { i: pa.i + 5, j: pa.j };
    check(room.bump(a.id, b.id).length === 0, 'no bumping from across the room');
    pb.state.cell = was;
}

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
const realRandom = Math.random;
Math.random = seededRandom('blows'); // the blows' rolls are fixed, so the misses below don't depend on luck
for (let n = 0; n < 40; n++) {
    const out = run(1.3);
    struck.push(...to(out, p1).filter((m) => m.t === 'struck'));
    arena.attack(p1, 0, 1);
}
Math.random = realRandom;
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

// Spells, caltrops and traps: the server rolls them, and the kill is the server's.
const other = arena.monsters[1];
const caster = arena.players.get(p2);
Object.assign(caster.hero, { fatigue: 0, casts: { mysticBolt: 10 } }); // 100% after ten casts
caster.hero.skills.magecraft = { level: 2, checks: 0, ready: false };
const see = arena.sees;
arena.sees = () => true;
Object.assign(other, { dead: false, hp: 30, busyUntil: 1e9 });
other.type = { ...other.type, armor: 0 };
const cast = arena.cast(p2, { spell: 'mysticBolt', target: other.id });
check(to(cast, p2).some((m) => m.t === 'cast' && m.success && m.count === 4) && to(cast, p1).some((m) => m.t === 'bolt' && m.by === p2), 'a bolt is cast, and the others see it fly');
check(arena.cast(p2, { spell: 'mysticBolt', target: other.id })[0][1].refused === 'cooldown', 'no casting faster than the cooldown');
const bolt = run(0.5);
check(to(bolt, p1).some((m) => m.t === 'struck' && m.by === p2 && m.source === 'bolt' && m.damage >= 4 && m.hp === other.hp), 'the bolts land, rolled by the server');
caster.hero.fatigue = 1000;
run(1);
check(arena.cast(p2, { spell: 'mysticBolt', target: other.id })[0][1].refused === 'tired', 'an exhausted caster is refused');
caster.hero.fatigue = 0;
caster.hero.skills.magecraft = { level: 0, checks: 0, ready: false };
check(arena.cast(p2, { spell: 'mysticBolt', target: other.id })[0][1].refused === 'unknown', 'only a spell the hero knows');
arena.sees = see;
// Flame Spurt: the square ahead burns, and whatever stands in it.
caster.hero.skills.fireControl = { level: 3, checks: 0, ready: false };
caster.hero.casts.flameSpurt = 10;
const cell = caster.state.cell;
const ahead = [[0, 1], [1, 0], [0, -1], [-1, 0]].find(([di, dj]) => canMove(arena.dungeon, cell.i, cell.j, di, dj));
Object.assign(other, { i: cell.i + ahead[0], j: cell.j + ahead[1], hp: 1000 });
const flame = arena.cast(p2, { spell: 'flameSpurt', di: ahead[0], dj: ahead[1] });
check(to(flame, p1).some((m) => m.t === 'flame' && m.i === other.i && m.seconds === 4), 'a flame spurt is seen by all');
const burns = to(run(3), p2).filter((m) => m.t === 'struck' && m.source === 'flame');
check(burns.length >= 2 && other.hp < 1000, `the fire burns what stands in it (${burns.length} burns)`);
// A caltrop needs a target in line and a caltrop to throw.
caster.hero.caltrops = 1;
caster.hero.skills.caltrops = { level: 5, checks: 0, ready: false };
other.type = { ...other.type, dodge: -100 };
check(arena.caltrop(p2, { target: other.id, di: ahead[0], dj: ahead[1] }).length === 0 && caster.hero.caltrops === 0, 'a caltrop is thrown');
check(to(run(0.4), p2).some((m) => m.t === 'struck' && m.source === 'caltrop' && m.hit), 'and lands');
run(1);
check(to(arena.caltrop(p2, { target: other.id, di: ahead[0], dj: ahead[1] }), p2)[0].refused, 'no caltrops, no throw');
// A trap: set, then sprung by the first monster to step on it (its owner hears).
caster.hero.snares = 2;
caster.hero.skills.trapLaying = { level: 1, checks: 0, ready: false };
check(arena.trap(p2).length === 0 && arena.traps.length === 1 && caster.hero.snares === 1, 'a trap is set');
check(to(arena.trap(p2), p2)[0].refused, 'one trap per level at a time');
Object.assign(other, { i: cell.i, j: cell.j, hp: 1000, busyUntil: 0 });
const sprung = [];
arena.checkTrap(other, sprung);
sprung.push(...run(1));
check(to(sprung, p2).some((m) => m.t === 'sprung') && !to(sprung, p1).some((m) => m.t === 'sprung') && to(sprung, p2).some((m) => m.t === 'struck' && m.source === 'trap'), 'the trap springs, for its owner to hear of');
Object.assign(other, { hp: 30, busyUntil: 1e9, i: 0, j: 0 });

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

// ---- Loot: first come, first served ----
const loot = new FloorRoom('loot-test', 2);
for (const m of loot.monsters) m.busyUntil = 1e9;
const l1 = loot.join('Ana', hero('ana')).id;
const l2 = loot.join('Bo', hero('bo')).id;
const welcomeLoot = loot.join('Cy', hero('cy')).out.find(([, m]) => m.t === 'welcome')[1];
check(welcomeLoot.items.length === loot.items.size && loot.items.size > 0, 'newcomers hear of the potions on the floor');
const potion = [...loot.items.values()][0];
loot.players.get(l1).state.cell = { i: potion.i, j: potion.j };
loot.players.get(l2).state.cell = { i: potion.i, j: potion.j };
const first = loot.pickup(l1);
check(to(first, l1).some((m) => m.t === 'got' && m.items[0].id === potion.id) && to(first, l2).some((m) => m.t === 'gone' && m.ids.includes(potion.id)), 'the first to pick up gets it, everyone hears it is gone');
check(loot.pickup(l2).length === 0, 'the second gets nothing');
// A kill leaves a body; one search gets it.
const prey = loot.monsters.find((m) => !m.type.explodes);
const killed = [];
loot.woundMonster(prey, prey.hp, l1, 'weapon', killed);
const bodyMsg = to(killed, l2).find((m) => m.t === 'remains');
check(bodyMsg && bodyMsg.find === undefined && bodyMsg.name === prey.type.name, 'a kill leaves a body for everyone, its contents hidden');
loot.players.get(l2).state.cell = { i: prey.i, j: prey.j };
loot.players.get(l1).state.cell = { i: prey.i, j: prey.j };
const searchOut = loot.search(l2, { body: bodyMsg.id });
check(to(searchOut, l2).some((m) => m.t === 'found' && m.find && typeof m.find.money === 'number') && to(searchOut, l1).some((m) => m.t === 'searched' && m.body === bodyMsg.id), 'the first searcher gets the body');
check(to(loot.search(l1, { body: bodyMsg.id }), l1).some((m) => m.t === 'found' && m.find === null), 'the second finds nothing');
// A gas spore scatters coin instead.
const spore = loot.monsters.find((m) => m.type.explodes && !m.dead);
if (spore) {
    const burst = [];
    loot.killMonster(spore, l1, burst);
    check(to(burst, l2).some((m) => m.t === 'items' && m.items.some((item) => item.kind === 'gold')), 'a gas spore scatters its coin on the floor');
}
// Furniture: once each, and only within reach.
const propIndex = loot.plan.decor.props.findIndex((p) => SEARCHABLE[p.piece]);
const prop = loot.plan.decor.props[propIndex];
loot.players.get(l1).state.cell = { i: prop.i, j: prop.j };
loot.players.get(l2).state.cell = { i: loot.start.i, j: loot.start.j };
check(to(loot.search(l2, { prop: propIndex }), l2).some((m) => m.find === null) || (prop.i === loot.start.i && prop.j === loot.start.j), 'out of reach finds nothing');
check(to(loot.search(l1, { prop: propIndex }), l1).some((m) => m.t === 'found' && m.find), 'furniture in reach can be searched');
check(loot.search(l1, { prop: propIndex }).some(([, m]) => m.find === null), 'but only once');

// ---- The floor timer ----
const doomed = new FloorRoom('timer-test', 1, { floorSeconds: 65 });
const d1 = doomed.join('Ana', hero('ana')).id;
check(doomed.join('Bo', hero('bo')).out.find(([, m]) => m.t === 'welcome')[1].collapseIn === 65, 'newcomers hear how long the floor lasts');
const timerOut = [];
for (let t = 0; t < 70; t += 0.05) timerOut.push(...doomed.tick(0.05));
const warnings = timerOut.filter(([, m]) => m.t === 'timer').map(([, m]) => m.left);
check(JSON.stringify(warnings) === JSON.stringify([60, 30, 10]), `warnings as the end nears (${warnings})`);
check(timerOut.some(([, m]) => m.t === 'collapsed') && doomed.collapsed, 'the floor collapses');
check(timerOut.filter(([, m]) => m.t === 'fallen' && m.by === 'the collapsing floor').length === 2 && doomed.players.get(d1).state.dead, 'everyone still on it falls');
check(doomed.tick(0.05).length === 0, 'a collapsed floor is quiet');

// ---- The announcer and the server's prizes ----
const show = new FloorRoom('announce-test', 4);
for (const m of show.monsters) m.busyUntil = 1e9;
const s1 = show.join('Ana', hero('ana'));
check(s1.out.some(([to, m]) => to === 'all' && m.t === 'announce' && m.text.includes('Ana') && m.text.includes('4')), 'arrivals are announced');
const s2 = show.join('Bo', hero('bo')).id;
const s3 = show.join('Cy', hero('cy')).id;
const kills = [];
show.woundMonster(show.monsters[0], 1e6, s1.id, 'weapon', kills);
check(kills.some(([, m]) => m.t === 'announce' && m.text.includes('Ana')) && to(kills, s1.id).some((m) => m.t === 'award' && m.id === 'openingAct'), 'first blood is announced and awarded');
const secondKill = [];
show.woundMonster(show.monsters[1], 1e6, s2, 'weapon', secondKill);
check(!secondKill.some(([, m]) => m.t === 'award' || m.t === 'announce'), 'only the first kill counts');
const murder = [];
show.hurt(show.players.get(s2), { afterArmor: 1e6 }, { player: show.players.get(s1.id), kind: 'blow' }, murder);
check(to(murder, s1.id).some((m) => m.t === 'award' && m.id === 'betrayal') && murder.some(([, m]) => m.t === 'announce' && m.text.includes('Bo')), 'killing a player is announced and awarded');
const last = show.health(s3, 0);
check(to(last, s1.id).some((m) => m.t === 'award' && m.id === 'lastStanding'), 'the last one standing gets a prize');
const down = show.descend(s1.id);
check(to(down, s1.id).some((m) => m.t === 'award' && m.id === 'earlyExit') && to(down, s1.id).some((m) => m.t === 'prize' && m.box.tier === 1), 'first down the stairs wins a prize');
check(show.descend(s1.id).length === 0, 'once per floor');

// ---- Potions, prayers and thieves on the server ----
const gaps = new FloorRoom('gaps-test', 3);
for (const m of gaps.monsters) m.busyUntil = 1e9;
const g1 = gaps.join('Ana', hero('ana')).id;
const ana = gaps.players.get(g1);
const bareArmor = gaps.armorOf(ana);
gaps.buff(g1, 'stoneskin', 1e6);
check(gaps.armorOf(ana) > bareArmor && ana.state.buffs.stoneskin <= gaps.time + 45, 'stoneskin counts on the server, for no longer than the potion lasts');
gaps.buff(g1, 'nonsense', 10);
check(!('nonsense' in ana.state.buffs), 'only real potions');
const ghoul = gaps.monsters[0];
ghoul.type = { ...ghoul.type, undead: true };
Object.assign(ghoul, { i: ana.state.cell.i, j: ana.state.cell.j + 2, dead: false });
const plain = gaps.monsters[1];
plain.type = { ...plain.type, undead: false, fiend: false };
ana.hero.skills.prayer = { level: 3, checks: 0, ready: false };
let prayer;
for (let n = 0; n < 40 && !prayer?.answered; n++) {
    gaps.time += 20; // past the prayer's cooldown
    prayer = to(gaps.pray(g1), g1)[0];
}
check(prayer?.answered && prayer.turned.includes(ghoul.id) && !prayer.turned.includes(plain.id) && ghoul.fleeUntil === gaps.time + 6 && plain.fleeUntil === undefined, 'a prayer turns the unholy only, for 3 s + level');
check(to(gaps.pray(g1), g1)[0].refused, 'no praying again at once');
// Touching an acid blob burns; a floating eye's gaze freezes; a toe ring of thorns bites back.
const blob = Object.assign(gaps.monsters[2], { hidden: false }); // it may be the boss, lying among its chests
const touch = [];
blob.type = { ...blob.type, passive: { kind: 'acid', sides: 1000 } };
gaps.passive(ana, blob, touch);
check(to(touch, g1).some((m) => m.t === 'hurt' && m.kind === 'acid' && m.damage > 0), 'acid splashes the attacker');
blob.type = { ...blob.type, passive: { kind: 'paralyze', seconds: 3 } };
gaps.passive(ana, blob, touch);
check(to(touch, g1).some((m) => m.t === 'paralysed' && m.why === 'gaze' && m.seconds === 3) && ana.state.stunnedUntil >= gaps.time + 3, 'a gaze paralyses');
const thornHits = [];
Object.assign(blob, { hp: 100, dead: false });
ana.hero.items = [];
gaps.hurt(ana, { afterArmor: 1 }, { monster: blob, kind: 'blow' }, thornHits);
check(!thornHits.some(([, m]) => m.source === 'thorns'), 'no thorns without the ring');
ana.hero.items = ['thornRing'];
gaps.hurt(ana, { afterArmor: 1 }, { monster: blob, kind: 'blow' }, thornHits);
check(thornHits.some(([, m]) => m.t === 'struck' && m.source === 'thorns' && m.by === g1 && m.damage === 2) && blob.hp === 98, 'the toe ring stings the attacker');
ana.hero.items = [];
// A leprechaun's hit takes coin, and the thief vanishes; its body gives the coin back.
const thief = gaps.monsters[2];
thief.type = { ...monsterType('leprechaun'), attack: 100, damage: { sides: 1, bonus: 50 } };
ana.hero.money = 1000;
ana.hero.health = ana.hero.maxHealth = 1000;
Object.assign(thief, { i: ana.state.cell.i, j: ana.state.cell.j, dead: false });
const robbery = [];
const near = [[0, 1], [1, 0], [0, -1], [-1, 0]].find(([di, dj]) => canMove(gaps.dungeon, ana.state.cell.i, ana.state.cell.j, di, dj));
[thief.i, thief.j] = [ana.state.cell.i + near[0], ana.state.cell.j + near[1]];
ana.state.buffs = {};
gaps.windUpBlow(thief, g1, robbery);
for (let t = 0; t < 3; t += 0.05) robbery.push(...gaps.tick(0.05));
const robbed = to(robbery, g1).find((m) => m.t === 'robbed');
check(robbed && robbed.amount === 300 && ana.hero.money === 700 && thief.stolen === 300, 'a leprechaun takes 30% of the coin');
check(robbery.some(([, m]) => m.t === 'blink' && m.id === thief.id) && Math.abs(thief.i - ana.state.cell.i) + Math.abs(thief.j - ana.state.cell.j) > 8, 'and vanishes far away');
const thiefDeath = [];
gaps.woundMonster(thief, 1e6, g1, 'weapon', thiefDeath);
const thiefBody = [...gaps.remains.values()].at(-1);
check(thiefBody.find.money >= 300, 'its body still has the coin');

console.log({ fails, ...seen, targets: seen.targets.size });
if (fails) process.exitCode = 1;
