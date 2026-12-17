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
import { runMonsters, canBreatheAt, revealMonster } from '../src/monster-ai.js';
import { monsterBlow, breathDamage, heroBlow, heroAsTarget, SWORD_IMPACT_SECONDS } from '../src/combat-rules.js';
import { createHeroState, isBuffed } from '../src/hero-state.js';
import { armorRank, rollDamage, swingCooldown } from '../src/character.js';
import { itemBonus, useRevive } from '../src/loot.js';
import { POTIONS } from '../src/potions.js';

export const MONSTER_SIGHT = 6; // as in the browser (src/shared.js)
export const TICK_SECONDS = 0.05; // the room's clock steps 20 times a second
export const NAME_LENGTH = 24;
export const MAX_SPELL_DAMAGE = 500; // a single spell, trap or caltrop reported by a browser

const UNIT_STEPS = new Set(['1,0', '-1,0', '0,1', '0,-1']);
const text = (value, fallback) => (typeof value === 'string' ? value.slice(0, 40) : fallback);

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
            if (!canReach(this.dungeon, monster, cell)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'reach' }]);
            if (this.isSafe(cell.i, cell.j)) return later.push([targetId, { t: 'missed', id: monster.id, why: 'safe' }]);
            const blow = monsterBlow(monster.type, target.hero, this.armorOf(target));
            if (blow.outcome !== 'hit') return later.push([targetId, { t: 'missed', id: monster.id, why: blow.outcome, total: blow.total, dodge: blow.dodge }]);
            this.hurt(target, blow.damage, { monster, kind: 'blow' }, later);
        });
    }

    windUpBreath(monster, targetId, out) {
        out.push(['all', { t: 'monster', ev: 'breath', id: monster.id, target: targetId }]);
        this.schedule(monster.type.windup, (later) => {
            const target = this.players.get(targetId);
            if (monster.dead || !target || target.state.dead) return;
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
        if (!player || player.state.dead || !UNIT_STEPS.has(`${di},${dj}`) || this.time < player.state.attackReadyAt) return [];
        player.state.attackReadyAt = this.time + swingCooldown(player.hero) - 0.05; // a little slack for the network
        player.state.facingDir = [di, dj];
        this.schedule(SWORD_IMPACT_SECONDS, (later) => this.landBlow(player, di, dj, later));
        return [[{ except: id }, { t: 'swing', id, di, dj }]];
    }

    landBlow(player, di, dj, out) {
        if (player.state.dead || !this.players.has(player.id)) return;
        const { cell } = player.state;
        const at = { i: cell.i + di, j: cell.j + dj };
        const monster = this.monsters.find((m) => !m.dead && m.i === at.i && m.j === at.j);
        if (monster) {
            if (!canReach(this.dungeon, cell, monster)) return;
            monster.awake = true;
            const blow = heroBlow(player.hero, monster.type);
            if (!blow.hit) return out.push([player.id, { t: 'struck', by: player.id, monster: monster.id, hit: false, roll: blow.roll, bonus: blow.bonus, dodge: blow.dodge }]);
            const { damage } = blow;
            out.push(['all', {
                t: 'struck', by: player.id, monster: monster.id, hit: true, damage: damage.afterArmor, total: damage.total,
                armor: monster.type.armor, openEnded: damage.openEnded > 0, hp: Math.max(0, monster.hp - damage.afterArmor),
            }]);
            if (damage.afterArmor > 0) this.woundMonster(monster, damage.afterArmor, player.id, 'weapon', out, false);
            return;
        }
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

    /**
     * Damage a player's browser settled itself: a spell, a trap, a caltrop, a burning square. The
     * server trusts the amount (up to MAX_SPELL_DAMAGE) for now; the kill is still the server's call.
     */
    damage(id, monsterId, amount, source) {
        const player = this.players.get(id);
        const monster = this.monsters.find((m) => m.id === monsterId && !m.dead);
        const hurt = Math.min(MAX_SPELL_DAMAGE, Math.trunc(Number(amount)));
        if (!player || !monster || !(hurt > 0)) return [];
        const out = [];
        this.woundMonster(monster, hurt, id, text(source, 'spell'), out);
        return out;
    }

    // Wounds a monster and kills it at 0. `by` is the player's id (null for the floor itself).
    woundMonster(monster, amount, by, source, out, announce = true) {
        monster.awake = true;
        if (monster.type.disguise && revealMonster(monster, this.time)) out.push(['all', { t: 'monster', ev: 'reveal', id: monster.id }]);
        monster.hp -= amount;
        if (announce) out.push(['all', { t: 'struck', by, monster: monster.id, hit: true, damage: amount, hp: Math.max(0, monster.hp), source }]);
        if (monster.hp <= 0) this.killMonster(monster, by, out);
    }

    killMonster(monster, by, out) {
        if (monster.dead) return;
        monster.dead = true;
        out.push(['all', { t: 'died', id: monster.id, by }]);
        if (monster.type.explodes) this.burst(monster, out);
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

    fall(player, by) {
        player.state.dead = true;
        return [['all', { t: 'fallen', id: player.id, by }]];
    }

    armorOf(player) {
        return armorRank(player.hero) + (isBuffed(player.state, 'stoneskin', this.time) ? POTIONS.stoneskin.armor : 0);
    }

    // The server keeps each hero's health while they are on the floor and tells them of every wound.
    // `from` is { monster } or { player }, and `kind` is 'blow', 'breath' or 'blast'.
    hurt(player, damage, { monster = null, player: attacker = null, kind }, out) {
        const { hero, state } = player;
        hero.health = Math.max(0, hero.health - damage.afterArmor);
        state.lastHitAt = this.time;
        // The Pendant of One More Try works here too: the browser spends its own copy the same way.
        const revived = hero.health === 0 ? useRevive(hero) : null;
        if (revived) hero.health = Math.ceil(hero.maxHealth / 2);
        out.push([player.id, {
            t: 'hurt', kind, damage: damage.afterArmor, absorbed: damage.absorbed ?? 0, health: hero.health, revived: revived ?? undefined,
            ...(monster ? { by: monster.id } : { player: attacker.id, name: attacker.name }),
        }]);
        if (hero.health === 0) out.push(...this.fall(player, monster ? monster.type.name : attacker.name));
    }

    // ---- Snapshots for newcomers ----

    describe(player) {
        const { hero, state } = player;
        return {
            id: player.id, name: player.name, i: state.cell.i, j: state.cell.j, dead: state.dead,
            calling: text(hero.calling, 'warrior'), weapon: text(hero.weapon, undefined),
        };
    }

    playerList() {
        return [...this.players.values()].map((p) => this.describe(p));
    }

    monsterList() {
        return this.monsters.map((m) => ({ id: m.id, type: m.type.key, i: m.i, j: m.j, hp: m.hp, awake: m.awake, dead: m.dead }));
    }
}
