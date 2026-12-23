// The floor boss's side of a FloorRoom (floor-room.js adds these methods to it): its slam, its call
// for help, more health for more heroes, the sealed stairs and the prizes. The rules it shares with
// the browser are in src/bosses.js and src/monster-ai.js.
import { BOSSES, ambush, bossHealth, isBoss, livingBoss, rankFor, runCharge, slamDamage } from '../src/bosses.js';
import { monsterType, scaleMonsterType } from '../src/combat.js';
import { isParrying, parried } from '../src/combat-rules.js';

export const roomBoss = {
    inArena(i, j) {
        return this.roomIndex[i]?.[j] === this.plan.bossRoom;
    },

    /** Whether player `id` may not take the stairs yet. The fallen may: they are starting over. */
    stairsSealedFor(id) {
        const player = this.players.get(id);
        return !!player && !player.state.dead && !this.collapsed && !!livingBoss(this.monsters);
    },

    heroesInArena() {
        return [...this.players.values()].filter((p) => !p.state.dead && this.inArena(p.state.cell.i, p.state.cell.j));
    },

    // A boss that is awake gains health for every hero beyond the first who joins the fight. It
    // keeps it if they fall or run, until it calms down.
    matchBossToHeroes(out) {
        const boss = this.monsters.find((m) => m.entered && !m.dead && isBoss(m.type));
        if (!boss) return;
        const heroes = this.heroesInArena().length;
        if (heroes <= (boss.foes ?? 1)) return;
        boss.foes = heroes;
        boss.baseHp ??= boss.type.maxHp;
        const maxHp = bossHealth(boss.baseHp, heroes);
        boss.hp += maxHp - boss.type.maxHp;
        boss.lastHp = boss.hp;
        boss.type = { ...boss.type, maxHp };
        out.push(['all', { t: 'monster', ev: 'health', id: boss.id, hp: boss.hp, maxHp }]);
    },

    calmBoss(boss, out) {
        boss.type = { ...boss.type, maxHp: boss.baseHp ?? boss.type.maxHp };
        boss.hp = boss.lastHp = boss.type.maxHp;
        boss.foes = 1;
        boss.fighters = new Set();
        out.push(['all', { t: 'monster', ev: 'calmed', id: boss.id, maxHp: boss.type.maxHp }]);
    },

    // Everyone sees the squares light up; whoever is still on one when it lands is hit.
    windUpSlam(boss, squares, out) {
        const { slam } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'slam', id: boss.id, squares: squares.map(({ i, j }) => [i, j]), facing: boss.facing }]);
        this.schedule(slam.windup, (later) => {
            if (boss.dead) return;
            boss.openUntil = this.time + slam.recover;
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (dead || !squares.some(({ i, j }) => i === cell.i && j === cell.j)) continue;
                if (isParrying(player.state, this.time)) {
                    parried(player.state, boss, this.time);
                    later.push([player.id, { t: 'missed', id: boss.id, why: 'parried' }], ['all', { t: 'monster', ev: 'staggered', id: boss.id }]);
                } else {
                    this.hurt(player, slamDamage(slam, player.hero), { monster: boss, kind: 'slam' }, later);
                }
            }
        });
    },

    // Everyone sees the line it will run down. The server runs it and tells them how it ended.
    windUpCharge(boss, { dir, squares, bounced }, out) {
        const { charge } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'charge', id: boss.id, squares: squares.map(({ i, j }) => [i, j]), facing: boss.facing, bounced: bounced || undefined }]);
        this.schedule(bounced ? charge.bounceWindup : charge.windup, (later) => {
            if (boss.dead) return;
            const heroes = [...this.players.values()].filter((p) => !p.state.dead).map((player) => ({ ...player.state.cell, player }));
            const solid = (i, j) => this.isMerchant(i, j) || this.isSafe(i, j) || this.monsters.some((m) => !m.dead && m !== boss && m.i === i && m.j === j);
            const { hit, crash, steps, bounces } = runCharge(boss, { dir, bounced }, heroes, this.dungeon, solid, this.time);
            later.push(['all', { t: 'monster', ev: 'charged', id: boss.id, i: boss.i, j: boss.j, hp: boss.hp, charge: { crash, steps, bounces } }]);
            if (!hit) return;
            const { player } = hit;
            if (isParrying(player.state, this.time)) {
                parried(player.state, boss, this.time);
                later.push([player.id, { t: 'missed', id: boss.id, why: 'parried' }], ['all', { t: 'monster', ev: 'staggered', id: boss.id }]);
            } else {
                this.hurt(player, slamDamage(charge, player.hero), { monster: boss, kind: 'charge' }, later);
            }
        });
    },

    // A blow found the boss in hiding. Returns the extra damage it does.
    findBoss(boss, out) {
        out.push(['all', { t: 'monster', ev: 'found', id: boss.id }]);
        return ambush(boss, this.time);
    },

    callHelp(boss, squares, gone, out) {
        const type = scaleMonsterType(monsterType(BOSSES[boss.type.key].calls.type), this.depth);
        const first = Math.max(...this.monsters.map((m) => m.id)) + 1;
        const arrived = squares.map(({ i, j }, n) => ({ id: first + n, type, hp: type.maxHp, i, j, awake: true, busyUntil: this.time + 0.5, attackReadyAt: 0, facing: 0, dead: false }));
        this.monsters.push(...arrived);
        out.push(
            ['all', { t: 'monster', ev: 'call', id: boss.id, gone: gone.length ? gone : undefined }],
            ['all', { t: 'spawned', monsters: arrived.map((m) => ({ id: m.id, type: m.type.key, i: m.i, j: m.j, hp: m.hp, awake: true })) }]
        );
    },

    // Everyone still alive who hurt the boss, or is there when it dies, has beaten it.
    rewardFighters(boss, out) {
        const winners = new Set(this.heroesInArena());
        for (const id of boss.fighters ?? []) {
            const player = this.players.get(id);
            if (player && !player.state.dead) winners.add(player);
        }
        for (const player of winners) {
            this.scores?.beatBoss(this.seed, player.token);
            out.push([player.id, { t: 'prize', box: { type: 'boss', tier: rankFor(this.depth) }, why: 'beating the boss' }]);
        }
    },
};
