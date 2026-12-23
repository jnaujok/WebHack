// One floor of the shared dungeon on the server: the players on it, its monsters, and its clock.
// It knows nothing about sockets: it takes players' messages as plain objects and hands back the
// messages to send (see multiplayer.js for the wiring). Rooms live in memory while anyone is on
// the floor.
//
// The floor is built from the run's seed and the depth with the same code the browsers use
// (src/floor-plan.js), so every browser and the server agree on rooms, monsters and potions.
// The server runs the monster AI (src/monster-ai.js) for everyone and settles monster attacks
// (src/combat-rules.js); browsers draw and report their own hero's moves.
import { gazeAngle, presidentOf, seesBlow } from '../src/backstage-bosses.js';
import { planFloor } from '../src/floor-plan.js';
import { roomIndexGrid, canMove } from '../src/dungeon.js';
import { canReach, rollLoot } from '../src/combat.js';
import { runMonsters, canBreatheAt, revealMonster } from '../src/monster-ai.js';
import {
    monsterBlow, breathDamage, heroBlow, heroAsTarget, stealCoins, hideawaySquare, passiveDefence, SWORD_IMPACT_SECONDS,
    isParrying, parried, takeRiposte, PARRY_WINDOW, PARRY_COOLDOWN,
} from '../src/combat-rules.js';
import { createHeroState, isBuffed, giveBuff, recordHit, paralyse, snag, cutFree, WEB_SECONDS } from '../src/hero-state.js';
import { armorRank, rollDamage, swingCooldown } from '../src/character.js';
import { itemBonus, useRevive } from '../src/loot.js';
import { POTIONS, randomPotionType } from '../src/potions.js';
import { announce } from './announcer.js';
import { roomAbilities } from './room-abilities.js';
import { roomWater } from './room-water.js';
import { roomBoss } from './room-boss.js';
import { roomClimb } from './room-climb.js';
import { SWITCH } from '../src/climb.js';
import { BOSSES, felt, isBoss, isOpen, fallsDown, livingBoss, partnerOf } from '../src/bosses.js';
import { Waters } from '../src/water.js';
import { rollRemains, rollSearch, SEARCHABLE } from '../src/inventory.js';
import { keyFor, spendKey, rollPick, markUnlocked, chestLock, stashedKey, PICK_SECONDS } from '../src/locks.js';
import { pickLockChance } from '../src/character.js';
import { edgeKey } from '../src/dungeon.js';

export const MONSTER_SIGHT = 6; // as in the browser (src/shared.js)
export const TICK_SECONDS = 0.05; // the room's clock steps 20 times a second
export const NAME_LENGTH = 24;
// Every floor collapses a while after it opens: get down the stairs before it does.
export const FLOOR_SECONDS = 15 * 60;
export const TIMER_WARNINGS = [300, 60, 30, 10]; // seconds left when everyone is warned

const UNIT_STEPS = new Set(['1,0', '-1,0', '0,1', '0,-1']);
const NEIGHBOUR_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// A hero's chosen skin, hair and clothing colours: known regions, '#rrggbb' only.
const colours = (value) => Object.fromEntries(['skin', 'hair', 'cloth', 'cloth2']
    .filter((k) => typeof value?.[k] === 'string' && /^#[0-9a-f]{6}$/i.test(value[k])).map((k) => [k, value[k]]));
const text = (value, fallback) => (typeof value === 'string' ? value.slice(0, 40) : fallback);

const key = (i, j) => `${i},${j}`;

export class FloorRoom {
    constructor(seed, depth, { floorSeconds = FLOOR_SECONDS, scores = null, cleared = false } = {}) {
        const floor = planFloor(seed, depth);
        if (cleared) this.emptyOut(floor); // new, but reached from below
        this.seed = seed;
        this.depth = depth;
        this.dungeon = floor.dungeon;
        this.dungeon.blocked = new Set(floor.plan.decor.blocked.map(([i, j]) => key(i, j)));
        this.plan = floor.plan;
        this.start = floor.cell;
        this.roomIndex = roomIndexGrid(this.dungeon);
        this.merchants = new Set((floor.plan.market?.merchants ?? []).map((m) => key(m.i, m.j)));
        this.monsters = floor.monsters.map((m) => ({ ...m, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: !!m.dead }));
        // Loot is first come, first served: things on the floor, bodies to search, furniture searched.
        this.items = new Map(floor.potions.map(({ i, j, potionType }, id) => [id, { id, kind: 'potion', amount: 1, i, j, potionType }]));
        this.nextItemId = this.items.size;
        this.remains = new Map(); // id -> { id, i, j, name, find }
        this.nextRemainsId = 0;
        this.looted = new Set(floor.plan.looted); // indexes into plan.decor.props
        this.players = new Map(); // id -> { id, name, hero (character sheet), state (hero-state.js) }
        this.time = 0;
        this.collapseAt = floorSeconds;
        this.warned = this.warningsPast(floorSeconds);
        this.wayUp = false; // open once the Off Switch has been on this floor (room-climb.js)
        this.hunt = {}; // who has been sent after it
        this.collapsed = false;
        this.firsts = new Set(); // moments that happen once per floor: 'blood', 'down', 'last'
        this.mostPlayers = 0;
        this.events = []; // scheduled: { at, run }
        this.fires = []; // Flame Spurt's burning squares
        this.traps = []; // { i, j, owner }: each seen only by the player who set it
        this.waters = new Waters(this.dungeon, this.plan); // pools and puddles: wet, frozen or boiled off
        this.platform = new Set(this.plan.platform); // the squares of the boss's room no flood reaches
        this.nextId = 1;
        this.scores = scores; // the run's leaderboard (leaderboard.js), if the server keeps one
    }

    isSafe(i, j) {
        const room = this.roomIndex[i]?.[j] ?? -1;
        return room >= 0 && this.plan.safeRooms.includes(room);
    }

    isMerchant(i, j) {
        return this.merchants.has(key(i, j));
    }

    get empty() {
        return this.players.size === 0;
    }

    // ---- What players send ----

    /**
     * A player arrives with their character sheet (`hero`). Returns { id, out } where out is a list
     * of [recipient id | 'all' | { except: id }, message].
     */
    join(name, hero, token = null, { fromBelow = false, carries = false } = {}) {
        const id = this.nextId++;
        if (this.collapsed) throw new Error('a collapsed floor takes no one'); // Dungeon makes a new one
        const player = { id, name: String(name ?? 'Crawler').slice(0, NAME_LENGTH), hero, state: createHeroState(fromBelow ? this.plan.stairs : this.start), token: token ?? `${this.depth}:${id}:${Math.random()}` };
        this.players.set(id, player);
        const news = [];
        if (fromBelow) this.openWayUp(news, carries);
        if (carries) this.hunt = {};
        player.state.carries = carries;
        const leads = this.scores?.arrive(this.seed, player.token, { name: player.name, calling: text(hero?.calling, 'warrior'), depth: this.depth });
        const out = [
            ...news,
            [id, {
                t: 'welcome', id, seed: this.seed, depth: this.depth, start: this.start, collapseIn: this.collapseIn, players: this.playerList(), monsters: this.monsterList(),
                items: [...this.items.values()], remains: [...this.remains.values()].map(({ find, ...body }) => body), looted: [...this.looted],
                unlocked: this.plan.unlocked,
                surfaces: this.waters.snapshot(this.time),
                webs: this.plan.webs,
                wayUp: this.wayUp, carries,
            }],
            [{ except: id }, { t: 'joined', player: this.describe(player) }],
            fromBelow ? this.say(carries ? 'carrierUp' : 'climbs', { name: player.name }) : this.say('arrive', { name: player.name }),
        ];
        if (leads) out.push(this.say('newLeader', { name: player.name }));
        this.mostPlayers = Math.max(this.mostPlayers, this.players.size);
        return { id, out };
    }

    leave(id) {
        const player = this.players.get(id);
        if (!player) return [];
        const out = [['all', { t: 'left', id }]];
        this.dropSwitch(player, out);
        this.players.delete(id);
        return out;
    }

    /** A player stepped one square. Accepted if it is a legal step onto a free square; otherwise they are put back. */
    move(id, i, j) {
        const player = this.players.get(id);
        if (!player || player.state.dead) return [];
        const { cell } = player.state;
        const di = i - cell.i;
        const dj = j - cell.j;
        const legal = Math.abs(di) + Math.abs(dj) === 1 && canMove(this.dungeon, cell.i, cell.j, di, dj)
            && !this.isMerchant(i, j) && !this.monsters.some((m) => !m.dead && m.i === i && m.j === j)
            && !this.playerAt(i, j, player)
            && !(this.time < (player.state.heldUntil ?? 0));
        if (!legal) return [[id, { t: 'correct', i: cell.i, j: cell.j }]];
        player.state.cell = { i, j };
        player.state.facingDir = [di, dj];
        const out = [[{ except: id }, { t: 'moved', id, i, j }]];
        if (this.clearWeb(i, j, out)) snag(player.state, this.time, WEB_SECONDS - 0.15); // a little slack for the network
        return out;
    }

    /** The living player on square (i, j) other than `except`, if any: nobody walks through anybody. */
    playerAt(i, j, except = null) {
        return [...this.players.values()].find((p) => p !== except && !p.state.dead && p.state.cell.i === i && p.state.cell.j === j) ?? null;
    }

    /** A player walked into another one (`otherId`), next to them: the other hears the "oof". */
    bump(id, otherId) {
        const player = this.players.get(id);
        const other = this.players.get(otherId);
        if (!player || !other || player === other || player.state.dead || other.state.dead) return [];
        const { cell } = player.state;
        if (Math.abs(cell.i - other.state.cell.i) + Math.abs(cell.j - other.state.cell.j) !== 1) return [];
        return [[other.id, { t: 'bumped', by: id }]];
    }

    // ---- The clock ----

    /** Advances the room by dt seconds: monsters act, wind-ups land. Returns messages to send. */
    get collapseIn() {
        return Math.max(0, this.collapseAt - this.time);
    }

    tick(dt) {
        this.time += dt;
        const out = [];
        const now = this.time;
        if (this.collapsed) return out;
        this.checkTimer(out);
        if (this.collapsed) return out;
        for (const event of this.events.filter((e) => e.at <= now)) event.run(out);
        this.events = this.events.filter((e) => e.at > now);

        const heroes = [...this.players.values()].map((p) => ({
            i: p.state.cell.i, j: p.state.cell.j, dead: p.state.dead, id: p.id,
            sight: Math.max(1, MONSTER_SIGHT - itemBonus(p.hero, 'stealth')), meat: p.state.meat, swings: p.state.swings,
        }));
        const floor = { dungeon: this.dungeon, monsters: this.monsters, isSafe: (i, j) => this.isSafe(i, j), isMerchant: (i, j) => this.isMerchant(i, j), inArena: (i, j) => this.inArena(i, j), bossPost: this.plan.bossPost, stairs: this.plan.stairs, webs: this.plan.webs, waters: this.waters, platform: this.platform, belts: this.plan.belts, spikes: this.plan.spikes, bossRoom: this.plan.bossRoom };
        this.burnFires(out);
        this.soakEveryone();
        const steps = [];
        runMonsters(floor, heroes, now, dt, (event) => {
            const { type, monster: m } = event;
            if (type === 'step') {
                steps.push([m.id, m.i, m.j]);
                this.checkTrap(m, out);
            }
            else if (type === 'attack') this.windUpBlow(m, event.hero.id, out);
            else if (type === 'breath') this.windUpBreath(m, event.hero.id, out);
            else if (type === 'swell') this.windUpBurst(m, out);
            else if (type === 'slam') this.windUpSlam(m, event.squares, out);
            else if (type === 'call') this.callHelp(m, event.squares, event.gone, out);
            else if (type === 'charge') this.windUpCharge(m, event, out);
            else if (type === 'hide') out.push(['all', { t: 'monster', ev: 'hide', id: m.id, moves: event.moves }]);
            else if (type === 'raise') this.helpArrives(event.kind ?? (BOSSES[m.type.key].coffins ?? BOSSES[m.type.key].larder).type, event.squares, out);
            else if (type === 'spin') this.spinWebs(event.squares, out);
            else if (type === 'drop') this.windUpDrop(m, event.squares, out);
            else if (type === 'frost') this.windUpFrost(m, event.squares, out);
            else if (type === 'snuff') out.push(['all', { t: 'monster', ev: 'snuff', id: m.id }]);
            else if (type === 'bolt') this.windUpBolt(m, event.squares, out);
            else if (type === 'flit') out.push(['all', { t: 'monster', ev: 'flit', id: m.id, i: m.i, j: m.j }]);
            else if (type === 'round') this.beginRound(m, event, out);
            else if (type === 'flood') this.windUpFlood(m, event.squares, out);
            else if (type === 'belt') this.shiftRiders(m, event, out);
            else if (type === 'marked') this.windUpMarked(m, event.what, event.squares, out);
            else if (type === 'sear') this.scald(m, this.players.get(event.hero.id), (BOSSES[m.type.key].hurl ?? BOSSES[m.type.key].mold).sear, event.what, out);
            else if (type === 'fed' || type === 'thinner') this.reportMeal(m, event, out);
            else if (type === 'emptied') out.push(['all', { t: 'monster', ev: 'emptied', id: m.id }]);
            else if (type === 'mold') this.moldGrows(m, event.squares, out);
            else if (type === 'glare') out.push(['all', { t: 'monster', ev: 'glare', id: m.id, warn: event.warn, holds: event.holds }]);
            else if (type === 'gallop') this.windUpGallop(m, event.hero, out);
            else if (type === 'nuzzle') out.push(['all', { t: 'monster', ev: 'nuzzle', id: m.id, i: m.i, j: m.j }]);
            else if (type === 'copies') out.push(['all', { t: 'monster', ev: 'copies', id: m.id, target: event.hero.id }]);
            else if (type === 'pricked') this.prick(m, event, out);
            else if (type === 'called') out.push(['all', { t: 'monster', ev: 'called', id: m.id, color: event.color, seconds: event.seconds, squares: event.squares.map(({ i, j }) => [i, j]) }]);
            else if (type === 'payout') this.payOut(m, event, out);
            else if (type === 'maul') out.push(['all', { t: 'monster', ev: 'maul', id: m.id, target: event.boss.id, hp: event.boss.hp }]);
            else if (type === 'gaze') out.push(['all', { t: 'monster', ev: 'gaze', id: m.id, gaze: [m.gaze.angle, m.gaze.speed] }]);
            else if (type === 'gazed') this.caughtInGaze(m, event.hero.id, out);
            else if (type === 'haul') out.push(['all', { t: 'monster', ev: 'haul', id: m.id, target: event.flat.id }]);
            else if (type === 'cracks') out.push(['all', { t: 'monster', ev: 'cracks', id: m.id, squares: m.cracks.map((square) => square.split(',').map(Number)) }]);
            else if (type === 'gaveway') this.fallThrough(m, event.hero.id, out);
            else if (type === 'passed') out.push(['all', { t: 'monster', ev: 'passed', id: m.id, target: event.holder }]);
            else if (type === 'rule') out.push(['all', { t: 'monster', ev: 'rule', id: m.id, rule: event.rule, reads: event.reads, holds: event.holds }]);
            else if (type === 'verdict') this.settleRule(m, event, out);
            else if (type === 'calmed') this.calmBoss(m, out);
            else out.push(['all', { t: 'monster', ev: type, id: m.id }]);
        });
        if (steps.length) out.push(['all', { t: 'steps', m: steps }]);
        this.sendHunters(out);
        this.matchBossToHeroes(out);
        this.reportHealing(out);
        return out;
    }

    // The warnings that are too late to give with `left` seconds to go.
    warningsPast(left) {
        return new Set(TIMER_WARNINGS.filter((s) => s >= left));
    }

    // Warnings as the end nears, then the collapse: everyone still standing here is crushed, and
    // the fallen (who have been watching) may roll a new hero. The next to arrive finds a new floor.
    checkTimer(out) {
        const left = this.collapseIn;
        for (const mark of TIMER_WARNINGS) {
            if (left <= mark && !this.warned.has(mark)) {
                this.warned.add(mark);
                out.push(['all', { t: 'timer', left: mark }]);
            }
        }
        if (left > 0) return;
        this.collapsed = true;
        for (const player of this.players.values()) if (!player.state.dead) out.push(...this.fall(player, 'the collapsing floor', { quiet: true }));
        out.push(['all', { t: 'collapsed' }], this.say('collapse'));
    }

    schedule(delay, run) {
        this.events.push({ at: this.time + delay, run });
    }

    // A blow is telegraphed: it only lands if the target is still within reach after the wind-up.
    windUpBlow(monster, targetId, out) {
        out.push(['all', { t: 'monster', ev: 'attack', id: monster.id, target: targetId }]);
        this.schedule(monster.type.windup, (later) => {
            const target = this.players.get(targetId);
            if (monster.dead || monster.down || !target || target.state.dead) return;
            const { cell } = target.state;
            if (!canReach(this.dungeon, monster, cell)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'reach' }]);
            if (this.isSafe(cell.i, cell.j)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'safe' }]);
            if (isParrying(target.state, this.time)) {
                parried(target.state, monster, this.time);
                return later.push([targetId, { t: 'missed', id: monster.id, why: 'parried' }], ['all', { t: 'monster', ev: 'staggered', id: monster.id }]);
            }
            const blow = monsterBlow(monster.type, target.hero, this.armorOf(target));
            if (blow.outcome !== 'hit') return later.push([targetId, { t: 'missed', id: monster.id, why: blow.outcome, total: blow.total, dodge: blow.dodge }]);
            this.hurt(target, blow.damage, { monster, kind: 'blow' }, later);
            if (monster.type.steals && !target.state.dead) this.steal(monster, target, later);
        });
    }

    windUpBreath(monster, targetId, out) {
        out.push(['all', { t: 'monster', ev: 'breath', id: monster.id, target: targetId }]);
        const aimed = this.players.get(targetId)?.state.cell;
        const aim = aimed && { ...aimed }; // the breath runs down the line it was aimed at
        this.schedule(monster.type.windup, (later) => {
            const target = this.players.get(targetId);
            if (monster.dead) return;
            if (aim) this.breathOnWater(monster, aim, later); // frost freezes the water, fire boils it off
            if (!target || target.state.dead) return;
            if (!canBreatheAt(this.dungeon, monster, target.state.cell, this.time, true)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'breath' }]);
            const { damage } = breathDamage(monster.type.breath, target.hero, { fireWard: isBuffed(target.state, 'fireWard', this.time) });
            if (damage.afterArmor > 0) this.hurt(target, damage, { monster, kind: 'breath' }, later);
        });
    }

    // A gas spore swells, then bursts: everyone next to it is caught, monsters included.
    windUpBurst(spore, out) {
        out.push(['all', { t: 'monster', ev: 'swell', id: spore.id }]);
        this.schedule(spore.type.windup, (later) => !spore.dead && this.killMonster(spore, null, later));
    }

    burst(spore, out) {
        const near = (a) => Math.max(Math.abs(a.i - spore.i), Math.abs(a.j - spore.j)) <= 1;
        for (const player of this.players.values()) {
            if (!player.state.dead && near(player.state.cell)) this.hurt(player, rollDamage(spore.type.explodes, 0), { monster: spore, kind: 'blast' }, out);
        }
        for (const other of this.monsters) {
            if (other.dead || !near(other)) continue;
            const damage = rollDamage(spore.type.explodes, 0).afterArmor;
            this.woundMonster(other, damage, null, 'blast', out);
        }
    }

    // ---- Players' attacks ----

    /**
     * A player swings at the square they face (di, dj). Like the browser's own swing, the blow lands
     * a moment later on whatever is there then: a monster, or another player outside the safe rooms.
     */
    attack(id, di, dj) {
        const player = this.players.get(id);
        if (!player || player.state.dead || !UNIT_STEPS.has(`${di},${dj}`)) return [];
        cutFree(player.state, this.time); // any swing cuts the web around your feet
        if (this.time < player.state.attackReadyAt) return [];
        player.state.attackReadyAt = this.time + swingCooldown(player.hero) - 0.05; // a little slack for the network
        player.state.facingDir = [di, dj];
        player.state.swings++;
        this.schedule(SWORD_IMPACT_SECONDS, (later) => this.landBlow(player, di, dj, later));
        return [[{ except: id }, { t: 'swing', id, di, dj }]];
    }

    /** A player raised their guard: a monster's blow landing in the next moment is parried. */
    parry(id) {
        const player = this.players.get(id);
        if (!player || player.state.dead || this.time < (player.state.parryReadyAt ?? 0)) return [];
        player.state.parryReadyAt = this.time + PARRY_COOLDOWN - 0.1;
        player.state.parryUntil = this.time + PARRY_WINDOW + 0.1; // a little slack for the network
        return [];
    }

    landBlow(player, di, dj, out) {
        if (player.state.dead || !this.players.has(player.id)) return;
        const { cell } = player.state;
        const at = { i: cell.i + di, j: cell.j + dj };
        const monster = this.monsters.find((m) => !m.dead && m.i === at.i && m.j === at.j);
        if (monster) {
            if (!canReach(this.dungeon, cell, monster) || this.blowWasted(monster, player, out)) return;
            monster.awake = true;
            const riposte = takeRiposte(player.state, monster, this.time);
            const open = isBoss(monster.type) && isOpen(monster, this.time); // off balance after a slam
            const blow = heroBlow(player.hero, monster.type, Math.random, { riposte: riposte || open || monster.hidden });
            if (!blow.hit) return out.push([player.id, { t: 'struck', by: player.id, monster: monster.id, hit: false, roll: blow.roll, bonus: blow.bonus, dodge: blow.dodge }]);
            const { damage } = blow;
            damage.afterArmor = felt(monster, damage.afterArmor, seesBlow(monster, cell));
            if (monster.hidden) damage.afterArmor += this.findBoss(monster, out);
            out.push(['all', {
                t: 'struck', by: player.id, monster: monster.id, hit: true, damage: damage.afterArmor, total: damage.total,
                armor: monster.type.armor, openEnded: damage.openEnded > 0, hp: monster.type.officer ? monster.hp : Math.max(0, monster.hp - damage.afterArmor),
                riposte: riposte || undefined, open: open || undefined,
            }]);
            if (damage.afterArmor > 0) this.woundMonster(monster, damage.afterArmor, player.id, 'weapon', out, false);
            this.passive(player, monster, out);
            return;
        }
        if (canMove(this.dungeon, cell.i, cell.j, di, dj)) this.clearFloor(at.i, at.j, out);
        // Players can fight anywhere but in the safe rooms (the market and the stairwell rooms).
        const target = [...this.players.values()].find((p) => p !== player && !p.state.dead && p.state.cell.i === at.i && p.state.cell.j === at.j);
        if (!target || !canReach(this.dungeon, cell, at)) return;
        if (this.isSafe(cell.i, cell.j) || this.isSafe(at.i, at.j)) return out.push([player.id, { t: 'struck', by: player.id, player: target.id, hit: false, safe: true }]);
        const blow = heroBlow(player.hero, heroAsTarget(target.hero, player.hero, isBuffed(target.state, 'stoneskin', this.time) ? POTIONS.stoneskin.armor : 0));
        if (!blow.hit) {
            out.push([player.id, { t: 'struck', by: player.id, player: target.id, hit: false, roll: blow.roll, bonus: blow.bonus, dodge: blow.dodge }]);
            return out.push([target.id, { t: 'missed', player: player.id, why: 'dodged' }]);
        }
        out.push([player.id, { t: 'struck', by: player.id, player: target.id, hit: true, damage: blow.damage.afterArmor, total: blow.damage.total, openEnded: blow.damage.openEnded > 0 }]);
        if (blow.damage.afterArmor === 0) return out.push([target.id, { t: 'missed', player: player.id, why: 'absorbed' }]);
        this.hurt(target, blow.damage, { player, kind: 'blow' }, out);
    }

    // Touching some monsters hurts: acid splashes, a floating eye's gaze, a spore cloud.
    passive(player, monster, out) {
        const effect = passiveDefence(monster.type, this.armorOf(player), !monster.dead);
        if (!effect || player.state.dead) return;
        if (effect.damage?.afterArmor > 0) this.hurt(player, effect.damage, { monster, kind: effect.kind }, out);
        if (effect.seconds && !player.state.dead && paralyse(player.state, effect.seconds, this.time)) {
            out.push([player.id, { t: 'paralysed', seconds: effect.seconds, why: effect.kind, by: monster.id }]);
        }
    }

    // Wounds a monster and kills it at 0. `by` is the player's id (null for the floor itself).
    woundMonster(monster, amount, by, source, out, announce = true) {
        if (this.blowWasted(monster, this.players.get(by), out)) return;
        monster.awake = true;
        if (announce) amount = felt(monster, amount, seesBlow(monster, this.players.get(by)?.state.cell)); // otherwise the caller has seen to it
        if (monster.type.disguise && revealMonster(monster, this.time)) out.push(['all', { t: 'monster', ev: 'reveal', id: monster.id }]);
        if (monster.hidden) amount += this.findBoss(monster, out);
        const president = presidentOf(monster, this.monsters);
        if (president) {
            if (announce) out.push(['all', { t: 'struck', by, monster: monster.id, hit: true, damage: amount, hp: monster.hp, source }]);
            return this.woundUnion(president, amount, by, out);
        }
        monster.hp -= amount;
        if (monster.wheel && by !== null && monster.hp > 0) this.shoveBoss(monster, by, out);
        if (by !== null && isBoss(monster.type)) (monster.fighters ??= new Set()).add(by);
        if (announce) out.push(['all', { t: 'struck', by, monster: monster.id, hit: true, damage: amount, hp: Math.max(0, monster.hp), source }]);
        if (monster.hp > 0) return;
        if (isBoss(monster.type) && fallsDown(monster, this.monsters)) return out.push(['all', { t: 'monster', ev: 'fell', id: monster.id }]);
        this.killMonster(monster, by, out);
    }

    killMonster(monster, by, out) {
        if (monster.dead) return;
        monster.dead = true;
        out.push(['all', { t: 'died', id: monster.id, by }]);
        if (monster.type.prop) return; // only a chest: no score, no loot
        const killer = this.players.get(by);
        if (killer) this.scores?.kill(this.seed, killer.token);
        if (killer && this.once('blood')) out.push(this.say('firstBlood', { name: killer.name, monster: monster.type.name }), ...this.award(killer, 'openingAct'));
        if (!monster.type.fleeting) this.dropLoot(monster, out);
        const partner = partnerOf(monster, this.monsters);
        if (partner) this.killMonster(partner, by, out); // it was only waiting to be raised
        else if (isBoss(monster.type) && !livingBoss(this.monsters)) this.bossBeaten(out);
        if (monster.type.explodes) this.burst(monster, out);
    }

    // What a monster leaves: a body to search, or (a gas spore) its coin scattered on the floor.
    dropLoot(monster, out) {
        const loot = rollLoot(monster.type);
        loot.money += monster.stolen ?? 0; // a thief's body still has what it took
        const { i, j } = monster;
        if (monster.type.explodes) {
            const dropped = [this.addItem({ kind: 'gold', amount: loot.money, i, j })];
            if (loot.potion) dropped.push(this.addItem({ kind: 'potion', amount: 1, i, j, potionType: randomPotionType(this.depth) }));
            return out.push(['all', { t: 'items', items: dropped }]);
        }
        const body = { id: this.nextRemainsId++, i, j, name: monster.type.name, find: rollRemains(loot, this.depth) };
        this.remains.set(body.id, body);
        out.push(['all', { t: 'remains', id: body.id, i, j, name: body.name }]);
    }

    addItem(item) {
        const placed = { id: this.nextItemId++, ...item };
        this.items.set(placed.id, placed);
        return placed;
    }

    // A leprechaun's hit takes a share of the victim's coin, and it vanishes elsewhere on the floor.
    steal(thief, victim, out) {
        const taken = stealCoins(victim.hero, thief);
        if (!taken) return;
        const occupied = (i, j) => this.monsters.some((m) => !m.dead && m.i === i && m.j === j)
            || [...this.players.values()].some((p) => p.state.cell.i === i && p.state.cell.j === j);
        const square = hideawaySquare(this.dungeon, victim.state.cell, (i, j) => !occupied(i, j) && !this.isSafe(i, j));
        out.push([victim.id, { t: 'robbed', id: thief.id, amount: taken }]);
        if (!square) return;
        [thief.i, thief.j] = square;
        thief.awake = false;
        out.push(['all', { t: 'blink', id: thief.id, i: thief.i, j: thief.j }]);
    }

    // ---- What a player's abilities do on the server ----

    /** A potion with a lasting effect (stoneskin, fire resistance...) was drunk: the server's blows heed it. */
    buff(id, name, seconds) {
        const player = this.players.get(id);
        const potion = POTIONS[name];
        const length = Math.min(Number(seconds), potion?.seconds ?? 0);
        if (!player || player.state.dead || !(length > 0)) return [];
        giveBuff(player.state, name, length, this.time);
        return [];
    }

    // ---- Loot ----

    /** A player picks up everything on the square they stand on, if nobody beat them to it. */
    pickup(id) {
        const player = this.players.get(id);
        if (!player || player.state.dead) return [];
        const { i, j } = player.state.cell;
        const taken = [...this.items.values()].filter((item) => item.kind !== SWITCH && item.i === i && item.j === j);
        if (!taken.length) return [];
        for (const item of taken) this.items.delete(item.id);
        return [[id, { t: 'got', items: taken }], ['all', { t: 'gone', ids: taken.map((item) => item.id) }]];
    }

    /** A player searches a body (`body` id) or a piece of furniture (`prop`, its index) within reach. */
    search(id, { body, prop }) {
        const player = this.players.get(id);
        if (!player || player.state.dead) return [];
        const near = ({ i, j }) => {
            const { cell } = player.state;
            const di = i - cell.i;
            const dj = j - cell.j;
            return (di === 0 && dj === 0) || (Math.abs(di) + Math.abs(dj) === 1 && canMove({ ...this.dungeon, blocked: null }, cell.i, cell.j, di, dj));
        };
        if (body !== undefined) {
            const remains = this.remains.get(Math.trunc(Number(body)));
            if (!remains || !near(remains)) return [[id, { t: 'found', body, find: null }]];
            this.remains.delete(remains.id);
            return [[id, { t: 'found', body: remains.id, name: remains.name, find: remains.find }], [{ except: id }, { t: 'searched', body: remains.id }]];
        }
        const index = Math.trunc(Number(prop));
        const placed = this.plan.decor.props[index];
        if (!placed || !SEARCHABLE[placed.piece] || !near(placed) || this.looted.has(index)) return [[id, { t: 'found', prop: index, find: null }]];
        if (chestLock(this.plan, index)) return [[id, { t: 'found', prop: index, find: null, locked: true }]];
        this.looted.add(index);
        const wasLocked = this.plan.locks.chests.some((c) => c.prop === index);
        const find = rollSearch(placed.piece, this.depth, Math.random, { wasLocked, stash: stashedKey(this.plan, index) });
        return [[id, { t: 'found', prop: index, find }], [{ except: id }, { t: 'searched', prop: index }]];
    }

    /**
     * A player tries a lock within reach: a locked door (`door`, its edge key) on the edge of their
     * square, or a locked chest (`prop`, its index). `how` is 'key' (the server checks the sheet for
     * a key that fits, and takes it) or 'pick' (the server rolls the hero's Lock Picking odds, one
     * try every PICK_SECONDS). An opened lock is news for everyone ('unlocked').
     */
    unlock(id, { door, prop, how }) {
        const player = this.players.get(id);
        if (!player || player.state.dead) return [];
        const where = door !== undefined ? { door: String(door) } : { prop: Math.trunc(Number(prop)) };
        const refuse = (why) => [[id, { t: 'unlockFailed', ...where, why }]];
        const { cell } = player.state;
        let lock;
        if (where.door !== undefined) {
            lock = this.plan.locks.doors.find((d) => d.edge === where.door);
            const touches = lock && NEIGHBOUR_STEPS.some(([di, dj]) => edgeKey(cell.i, cell.j, cell.i + di, cell.j + dj) === where.door);
            if (!touches) return refuse('reach');
            if (!this.dungeon.locked.has(where.door)) return refuse('open');
        } else {
            const placed = this.plan.decor.props[where.prop];
            const di = (placed?.i ?? Infinity) - cell.i;
            const dj = (placed?.j ?? Infinity) - cell.j;
            const near = (di === 0 && dj === 0) || (Math.abs(di) + Math.abs(dj) === 1 && canMove({ ...this.dungeon, blocked: null }, cell.i, cell.j, di, dj));
            if (!placed || !near) return refuse('reach');
            lock = chestLock(this.plan, where.prop);
            if (!lock) return refuse('open');
        }
        if (this.time < (player.state.pickReadyAt ?? 0)) return refuse('busy');
        let key;
        if (how === 'key') {
            key = keyFor(player.hero, lock.grade);
            if (!key) return refuse('key');
            spendKey(player.hero, key); // the browser takes its own copy when it hears 'unlocked'
            player.state.pickReadyAt = this.time + 0.3;
        } else {
            const chance = pickLockChance(player.hero, lock.grade);
            if (!chance) return refuse('skill');
            player.state.pickReadyAt = this.time + PICK_SECONDS - 0.1; // a little slack for the network
            if (!rollPick(chance)) return refuse('pick');
        }
        markUnlocked(this.plan, where);
        if (where.door !== undefined) this.dungeon.locked.delete(where.door);
        return [['all', { t: 'unlocked', ...where, by: id, how: how === 'key' ? 'key' : 'pick', key }]];
    }

    // ---- What players report about themselves ----

    /** The browser's own count of its hero's health (potions, healing, regeneration, passive wounds). */
    health(id, value) {
        const player = this.players.get(id);
        const health = Math.trunc(Number(value));
        if (!player || player.state.dead || !Number.isFinite(health)) return [];
        player.hero.health = Math.max(0, Math.min(player.hero.maxHealth, health));
        return player.hero.health === 0 ? this.fall(player, 'their wounds') : [];
    }

    /** A fresh copy of the character sheet: level ups, new gear, spent coin. */
    sheet(id, hero) {
        const player = this.players.get(id);
        if (!player || player.state.dead || !hero || typeof hero !== 'object') return [];
        player.hero = hero;
        return this.health(id, hero.health);
    }

    // A player is out. `killer` is the player who did it, if one did; `quiet` skips the announcer
    // (the collapse has its own line).
    fall(player, by, { killer = null, monster = null, quiet = false } = {}) {
        player.state.dead = true;
        this.scores?.fall(this.seed, player.token, by);
        if (killer) this.scores?.betray(this.seed, killer.token);
        const out = [['all', { t: 'fallen', id: player.id, by }]];
        this.dropSwitch(player, out);
        if (!quiet) {
            if (killer) out.push(this.say('fellToPlayer', { name: player.name, other: killer.name }), ...this.award(killer, 'betrayal'));
            else if (monster) out.push(this.say('fellToMonster', { name: player.name, monster: monster.type.name }));
            else out.push(this.say('fellOtherwise', { name: player.name, monster: by }));
            const living = [...this.players.values()].filter((p) => !p.state.dead);
            if (living.length === 1 && this.mostPlayers > 1 && this.once('last')) {
                out.push(this.say('lastStanding', { name: living[0].name }), ...this.award(living[0], 'lastStanding'));
            }
        }
        return out;
    }

    /** A player took the stairs down (they join the next floor next). The first each floor wins a prize. */
    descend(id) {
        const player = this.players.get(id);
        if (!player || player.state.dead || !this.once('down')) return [];
        return [this.say('firstDown', { name: player.name }), ...this.award(player, 'earlyExit'), ...this.prize(player, 'first down the stairs')];
    }

    // ---- The announcer and the server's prizes ----

    say(moment, fill = {}) {
        return ['all', { t: 'announce', text: announce(moment, { depth: this.depth, ...fill }) }];
    }

    once(moment) {
        if (this.firsts.has(moment)) return false;
        this.firsts.add(moment);
        return true;
    }

    // An achievement (src/achievements.js) the browser records: once per character, box included.
    award(player, id) {
        return [[player.id, { t: 'award', id }]];
    }

    // A prize box on top: deeper floors give better boxes (tiers 0-5, Bronze to Celestial).
    prize(player, why) {
        const box = { type: 'adventurer', tier: Math.min(5, Math.floor(this.depth / 3)) };
        return [[player.id, { t: 'prize', box, why }]];
    }

    armorOf(player) {
        return armorRank(player.hero) + (isBuffed(player.state, 'stoneskin', this.time) ? POTIONS.stoneskin.armor : 0);
    }

    // The server keeps each hero's health while they are on the floor and tells them of every wound.
    // `from` is { monster } or { player }, and `kind` is 'blow', 'slam', 'charge', 'drop', 'frost', 'flood', 'bolt', 'breath' or 'blast'.
    hurt(player, damage, { monster = null, player: attacker = null, kind }, out) {
        const { hero, state } = player;
        hero.health = Math.max(0, hero.health - damage.afterArmor);
        recordHit(state, damage.afterArmor, this.time);
        // The Pendant of One More Try works here too: the browser spends its own copy the same way.
        const revived = hero.health === 0 ? useRevive(hero) : null;
        if (revived) hero.health = Math.ceil(hero.maxHealth / 2);
        out.push([player.id, {
            t: 'hurt', kind, damage: damage.afterArmor, absorbed: damage.absorbed ?? 0, health: hero.health, revived: revived ?? undefined,
            ...(monster ? { by: monster.id } : { player: attacker.id, name: attacker.name }),
        }]);
        // Your own Shock in your own puddle is no betrayal, just bad luck.
        const killer = attacker === player ? null : attacker;
        if (hero.health === 0) return out.push(...this.fall(player, monster ? monster.type.name : attacker === player ? 'their own lightning' : attacker.name, { killer, monster }));
        // Thorns bite back at a monster that struck in melee.
        const thorns = itemBonus(hero, 'thorns');
        if (thorns > 0 && monster && !monster.dead && kind === 'blow') this.woundMonster(monster, thorns, player.id, 'thorns', out);
    }

    // ---- Snapshots for newcomers ----

    describe(player) {
        const { hero, state } = player;
        return {
            id: player.id, name: player.name, i: state.cell.i, j: state.cell.j, dead: state.dead,
            calling: text(hero.calling, 'warrior'), weapon: text(hero.weapon, undefined), body: text(hero.body, undefined), colours: colours(hero.colours),
        };
    }

    playerList() {
        return [...this.players.values()].map((p) => this.describe(p));
    }

    monsterList() {
        return this.monsters.map((m) => ({ id: m.id, type: m.type.key, i: m.i, j: m.j, hp: m.hp, maxHp: m.type.maxHp, awake: m.awake, entered: m.entered || undefined, hidden: m.hidden || undefined, shut: m.shut || undefined, down: m.down || undefined, aloft: m.aloft || undefined, furious: m.furious || undefined, called: m.called || undefined, round: m.round || undefined, angered: m.angered || undefined, burst: m.burst || undefined, bulk: m.bulk, laden: m.laden || undefined, mold: m.mold, meat: m.meat && [m.meat.i, m.meat.j], gaze: m.gaze && [gazeAngle(m, this.time), m.gaze.speed], cracks: m.cracks, holder: m.holder, dead: m.dead }));
    }
}

Object.assign(FloorRoom.prototype, roomAbilities, roomWater, roomBoss);
Object.defineProperties(FloorRoom.prototype, Object.getOwnPropertyDescriptors(roomClimb)); // it has a getter
