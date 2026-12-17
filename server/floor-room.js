// One floor of the shared dungeon on the server: the players on it, its monsters, and its clock.
// It knows nothing about sockets: it takes players' messages as plain objects and hands back the
// messages to send (see multiplayer.js for the wiring). Rooms live in memory while anyone is on
// the floor.
//
// The floor is built from the run's seed and the depth with the same code the browsers use
// (src/floor-plan.js), so every browser and the server agree on rooms, monsters and potions.
// The server runs the monster AI (src/monster-ai.js) for everyone and settles monster attacks
// (src/combat-rules.js); browsers draw and report their own hero's moves.
import { planFloor } from '../src/floor-plan.js';
import { roomIndexGrid, canMove } from '../src/dungeon.js';
import { canReach } from '../src/combat.js';
import { runMonsters, canBreatheAt } from '../src/monster-ai.js';
import { monsterBlow, breathDamage } from '../src/combat-rules.js';
import { createHeroState, isBuffed } from '../src/hero-state.js';
import { armorRank, rollDamage } from '../src/character.js';
import { itemBonus } from '../src/loot.js';
import { POTIONS } from '../src/potions.js';

export const MONSTER_SIGHT = 6; // as in the browser (src/shared.js)
export const TICK_SECONDS = 0.05; // the room's clock steps 20 times a second
export const NAME_LENGTH = 24;

const key = (i, j) => `${i},${j}`;

export class FloorRoom {
    constructor(seed, depth) {
        const floor = planFloor(seed, depth);
        this.seed = seed;
        this.depth = depth;
        this.dungeon = floor.dungeon;
        this.dungeon.blocked = new Set(floor.plan.decor.blocked.map(([i, j]) => key(i, j)));
        this.plan = floor.plan;
        this.start = floor.cell;
        this.roomIndex = roomIndexGrid(this.dungeon);
        this.merchants = new Set((floor.plan.market?.merchants ?? []).map((m) => key(m.i, m.j)));
        this.monsters = floor.monsters.map((m) => ({ ...m, busyUntil: 0, attackReadyAt: 0, facing: 0, dead: false }));
        this.players = new Map(); // id -> { id, name, hero (character sheet), state (hero-state.js) }
        this.time = 0;
        this.events = []; // scheduled: { at, run }
        this.nextId = 1;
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
    join(name, hero) {
        const id = this.nextId++;
        const player = { id, name: String(name ?? 'Crawler').slice(0, NAME_LENGTH), hero, state: createHeroState(this.start) };
        this.players.set(id, player);
        const out = [
            [id, { t: 'welcome', id, seed: this.seed, depth: this.depth, start: this.start, players: this.playerList(), monsters: this.monsterList() }],
            [{ except: id }, { t: 'joined', player: this.describe(player) }],
        ];
        return { id, out };
    }

    leave(id) {
        if (!this.players.delete(id)) return [];
        return [['all', { t: 'left', id }]];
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
            && !(this.time < (player.state.heldUntil ?? 0));
        if (!legal) return [[id, { t: 'correct', i: cell.i, j: cell.j }]];
        player.state.cell = { i, j };
        player.state.facingDir = [di, dj];
        return [[{ except: id }, { t: 'moved', id, i, j }]];
    }

    // ---- The clock ----

    /** Advances the room by dt seconds: monsters act, wind-ups land. Returns messages to send. */
    tick(dt) {
        this.time += dt;
        const out = [];
        const now = this.time;
        for (const event of this.events.filter((e) => e.at <= now)) event.run(out);
        this.events = this.events.filter((e) => e.at > now);

        const heroes = [...this.players.values()].map((p) => ({
            i: p.state.cell.i, j: p.state.cell.j, dead: p.state.dead, id: p.id,
            sight: Math.max(1, MONSTER_SIGHT - itemBonus(p.hero, 'stealth')),
        }));
        const floor = { dungeon: this.dungeon, monsters: this.monsters, isSafe: (i, j) => this.isSafe(i, j), isMerchant: (i, j) => this.isMerchant(i, j) };
        const steps = [];
        runMonsters(floor, heroes, now, dt, (event) => {
            const { type, monster: m } = event;
            if (type === 'step') steps.push([m.id, m.i, m.j]);
            else if (type === 'attack') this.windUpBlow(m, event.hero.id, out);
            else if (type === 'breath') this.windUpBreath(m, event.hero.id, out);
            else if (type === 'swell') this.windUpBurst(m, out);
            else out.push(['all', { t: 'monster', ev: type, id: m.id }]);
        });
        if (steps.length) out.push(['all', { t: 'steps', m: steps }]);
        return out;
    }

    schedule(delay, run) {
        this.events.push({ at: this.time + delay, run });
    }

    // A blow is telegraphed: it only lands if the target is still within reach after the wind-up.
    windUpBlow(monster, targetId, out) {
        out.push(['all', { t: 'monster', ev: 'attack', id: monster.id, target: targetId }]);
        this.schedule(monster.type.windup, (later) => {
            const target = this.players.get(targetId);
            if (monster.dead || !target || target.state.dead) return;
            const { cell } = target.state;
            if (!canReach(this.dungeon, monster, cell) || this.isSafe(cell.i, cell.j)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'reach' }]);
            const blow = monsterBlow(monster.type, target.hero, this.armorOf(target));
            if (blow.outcome !== 'hit') return later.push([targetId, { t: 'missed', id: monster.id, why: blow.outcome, total: blow.total, dodge: blow.dodge }]);
            this.hurt(target, blow.damage, monster, later);
        });
    }

    windUpBreath(monster, targetId, out) {
        out.push(['all', { t: 'monster', ev: 'breath', id: monster.id, target: targetId }]);
        this.schedule(monster.type.windup, (later) => {
            const target = this.players.get(targetId);
            if (monster.dead || !target || target.state.dead) return;
            if (!canBreatheAt(this.dungeon, monster, target.state.cell, this.time, true)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'breath' }]);
            const { damage } = breathDamage(monster.type.breath, target.hero, { fireWard: isBuffed(target.state, 'fireWard', this.time) });
            if (damage.afterArmor > 0) this.hurt(target, damage, monster, later);
        });
    }

    // A gas spore swells, then bursts: everyone next to it is caught, monsters included.
    windUpBurst(spore, out) {
        out.push(['all', { t: 'monster', ev: 'swell', id: spore.id }]);
        this.schedule(spore.type.windup, (later) => {
            if (spore.dead) return;
            spore.dead = true;
            later.push(['all', { t: 'died', id: spore.id }]);
            const near = (a) => Math.max(Math.abs(a.i - spore.i), Math.abs(a.j - spore.j)) <= 1;
            for (const player of this.players.values()) {
                if (!player.state.dead && near(player.state.cell)) this.hurt(player, rollDamage(spore.type.explodes, 0), spore, later);
            }
            for (const other of this.monsters) {
                if (other.dead || !near(other)) continue;
                other.hp -= rollDamage(spore.type.explodes, 0).afterArmor;
                if (other.hp <= 0) {
                    other.dead = true;
                    later.push(['all', { t: 'died', id: other.id }]);
                }
            }
        });
    }

    armorOf(player) {
        return armorRank(player.hero) + (isBuffed(player.state, 'stoneskin', this.time) ? POTIONS.stoneskin.armor : 0);
    }

    // The server keeps each hero's health while they are on the floor and tells them of every wound.
    hurt(player, damage, monster, out) {
        const { hero, state } = player;
        hero.health = Math.max(0, hero.health - damage.afterArmor);
        state.lastHitAt = this.time;
        out.push([player.id, { t: 'hurt', by: monster.id, damage: damage.afterArmor, absorbed: damage.absorbed ?? 0, health: hero.health }]);
        if (hero.health === 0) {
            state.dead = true;
            out.push(['all', { t: 'fallen', id: player.id, by: monster.type.name }]);
        }
    }

    // ---- Snapshots for newcomers ----

    describe(player) {
        return { id: player.id, name: player.name, i: player.state.cell.i, j: player.state.cell.j, dead: player.state.dead };
    }

    playerList() {
        return [...this.players.values()].map((p) => this.describe(p));
    }

    monsterList() {
        return this.monsters.map((m) => ({ id: m.id, i: m.i, j: m.j, hp: m.hp, awake: m.awake, dead: m.dead }));
    }
}
