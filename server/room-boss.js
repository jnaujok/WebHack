// The floor boss's side of a FloorRoom (floor-room.js adds these methods to it): its slam, its call
// for help, more health for more heroes, the sealed stairs and the prizes. The rules it shares with
// the browser are in src/bosses.js and src/monster-ai.js.
import { ACHIEVEMENTS } from '../src/achievements.js';
import { callsOf, twistedSlam } from '../src/reruns.js';
import { BOSSES, ambush, booksLeft, bossHealth, clearMold, cutRoot, drainSquares, healingRate, isBoss, isReady, landDrop, livingBoss, rankFor, runCharge, settleMarked, slamDamage, turnBelts } from '../src/bosses.js';
import { dropMeat, shove } from '../src/country-bosses.js';
import { boardOver, crackFloor, footing } from '../src/backstage-bosses.js';
import { canReach, monsterType, scaleMonsterType } from '../src/combat.js';
import { isParrying, parried } from '../src/combat-rules.js';
import { paralyse } from '../src/hero-state.js';
import { FROZEN_FEET_SECONDS } from '../src/water.js';

const PARRIED = ['hurl', 'spores', 'shards', 'stomp', 'squeal']; // marked attacks a player can parry
const HEALING_NEWS_SECONDS = 0.5; // how often everyone hears of a boss gaining health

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
        for (const boss of this.monsters) if (boss.entered && !boss.dead && !boss.down && isBoss(boss.type)) this.matchToHeroes(boss, out);
    },

    matchToHeroes(boss, out) {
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
        this.surfaceChanged(this.waters.refill([...this.waters.squares].map((k) => k.split(',').map(Number)).filter(([i, j]) => this.inArena(i, j))), out);
        out.push(['all', { t: 'monster', ev: 'calmed', id: boss.id, i: boss.i, j: boss.j, maxHp: boss.type.maxHp }]);
    },

    // Everyone sees the squares light up; whoever is still on one when it lands is hit.
    windUpSlam(boss, squares, out) {
        const slam = twistedSlam(boss);
        out.push(['all', { t: 'monster', ev: 'slam', id: boss.id, squares: squares.map(({ i, j }) => [i, j]), facing: boss.facing }]);
        this.schedule(slam.windup, (later) => {
            if (boss.dead || boss.down) return;
            boss.openUntil = this.time + slam.recover;
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (dead || !squares.some(({ i, j }) => i === cell.i && j === cell.j)) continue;
                this.bigHit(boss, player, slam, 'slam', later);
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
            const { hit, crash, steps, bounces, slips } = runCharge(boss, { dir, bounced }, heroes, this.dungeon, solid, this.time, footing(boss, this.waters, this.time));
            if (slips) boardOver(boss, boss.i, boss.j);
            later.push(['all', { t: 'monster', ev: 'charged', id: boss.id, i: boss.i, j: boss.j, hp: boss.hp, charge: { crash, steps, bounces, slips } }]);
            if (hit) this.bigHit(boss, hit.player, charge, 'charge', later);
        });
    },

    // A blow found the boss in hiding. Returns the extra damage it does.
    findBoss(boss, out) {
        out.push(['all', { t: 'monster', ev: 'found', id: boss.id }]);
        return ambush(boss, this.time);
    },

    callHelp(boss, squares, gone, out) {
        out.push(['all', { t: 'monster', ev: 'call', id: boss.id, gone: gone.length ? gone : undefined }]);
        this.helpArrives(callsOf(boss).type, squares, out);
    },

    helpArrives(key, squares, out) {
        const type = scaleMonsterType(monsterType(key), this.depth);
        const first = Math.max(...this.monsters.map((m) => m.id)) + 1;
        const arrived = squares.map(({ i, j }, n) => ({ id: first + n, type, hp: type.maxHp, i, j, awake: true, busyUntil: this.time + 0.5, attackReadyAt: 0, facing: 0, dead: false }));
        this.monsters.push(...arrived);
        out.push(['all', { t: 'spawned', monsters: arrived.map((m) => ({ id: m.id, type: m.type.key, i: m.i, j: m.j, hp: m.hp, awake: true })) }]);
    },

    // Whether a blow at `monster` is no blow at all: it sees to a coffin, a lever, a
    // candle or a bookcase, lands on a boss that is down, or arrives when its target has gone up the wall.
    blowWasted(monster, player, out) {
        if (monster.type.lid) this.shutLid(monster, out, player?.id ?? null);
        else if (monster.down && player) out.push([player.id, { t: 'missed', id: monster.id, why: 'down' }]);
        return !!monster.type.lid || !!monster.down || !!monster.aloft;
    },

    /** A player shuts an open coffin next to them ('lid'), or sees to one of the other things that work like it. */
    shutCoffin(id, coffinId) {
        const player = this.players.get(id);
        const coffin = this.monsters.find((m) => m.id === coffinId && m.type.lid && !m.dead);
        if (!player || player.state.dead || !coffin || this.time < player.state.stunnedUntil || !canReach(this.dungeon, player.state.cell, coffin)) return [];
        const out = [];
        this.shutLid(coffin, out, id);
        return out;
    },

    shutLid(coffin, out, by) {
        if (!isReady(coffin, this.time)) return;
        const player = coffin.type.cage ? this.players.get(by) : null;
        if (coffin.type.cage && (!player || player.state.meat)) return; // only a hero with a hand free takes the meat
        if (player) player.state.meat = true;
        coffin.shut = true;
        out.push(['all', { t: 'monster', ev: 'shut', id: coffin.id, by: player ? by : undefined }]);
        if (coffin.book && !booksLeft(this.monsters).length) {
            const fallen = this.monsters.find((m) => m.down && !m.dead && BOSSES[m.type.key].soul);
            if (fallen) this.killMonster(fallen, by, out); // nothing left to get up with
        }
        if (coffin.type.turnsBelts) {
            const boss = this.monsters.find((m) => !m.dead && BOSSES[m.type.key]?.belts);
            if (boss) turnBelts(boss, this.plan.belts, BOSSES[boss.type.key].belts.feeds, this.time);
        }
        if (coffin.type.root) {
            const boss = this.monsters.find((m) => !m.dead && BOSSES[m.type.key]?.roots);
            if (boss) {
                cutRoot(boss);
                out.push(['all', { t: 'monster', ev: 'health', id: boss.id, hp: boss.hp, maxHp: boss.type.maxHp }]);
            }
        }
        if (!coffin.type.lever) return;
        const left = this.monsters.filter((m) => m.type.lever && !m.dead && !m.shut).length;
        this.surfaceChanged(this.waters.drain(drainSquares(this.waters, (i, j) => this.inArena(i, j), this.plan.bossPost, left), this.time), out);
    },

    // ---- Frost, floods and healing ----

    // Everyone sees the water that will freeze. Whoever is still in it then is hurt, and stuck.
    windUpFrost(boss, squares, out) {
        const { frost } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'frost', id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
        this.schedule(frost.windup, (later) => {
            if (boss.dead) return;
            const frozen = this.waters.freeze(squares.map(({ i, j }) => [i, j]), this.time);
            this.surfaceChanged(frozen, later);
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (dead || !frozen.some(([i, j]) => i === cell.i && j === cell.j)) continue;
                if (this.bigHit(boss, player, frost, 'frost', later) && !player.state.dead && paralyse(player.state, FROZEN_FEET_SECONDS, this.time)) {
                    later.push([player.id, { t: 'paralysed', seconds: FROZEN_FEET_SECONDS, why: 'ice', by: boss.id }]);
                }
            }
        });
    },

    // Everyone sees the squares the flood will reach. The water stands there for a while after it.
    windUpFlood(boss, squares, out) {
        const { flood } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'flood', id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
        this.schedule(flood.windup, (later) => {
            if (boss.dead || !boss.awake) return;
            this.waters.flood(squares.map(({ i, j }) => [i, j]), flood.stands, this.time);
            later.push(['all', { t: 'monster', ev: 'flooded', id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (!dead && squares.some(({ i, j }) => i === cell.i && j === cell.j)) this.bigHit(boss, player, flood, 'flood', later);
            }
        });
    },

    // Everyone sees the line a bolt will fly down.
    windUpBolt(boss, squares, out) {
        const { bolt } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'bolt', id: boss.id, facing: boss.facing, squares: squares.map(({ i, j }) => [i, j]) }]);
        this.schedule(bolt.windup, (later) => {
            if (boss.dead || boss.down) return;
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (!dead && squares.some(({ i, j }) => i === cell.i && j === cell.j)) this.bigHit(boss, player, bolt, 'bolt', later);
            }
        });
    },

    // ---- Belts, molten metal and steam ----

    // The belts moved a square. The monsters are there already; the players are told where they are now.
    shiftRiders(boss, { moves, carried, burnt }, out) {
        if (moves.length) out.push(['all', { t: 'monster', ev: 'belt', id: boss.id, moves, hp: burnt ? boss.hp : undefined, burnt: burnt || undefined }]);
        for (const { hero, i, j, burnt: roasted } of carried) {
            const player = this.players.get(hero.id);
            player.state.cell = { i, j };
            out.push([player.id, { t: 'carried', i, j, by: roasted ? boss.id : undefined }], [{ except: player.id }, { t: 'moved', id: player.id, i, j }]);
            if (roasted) this.scald(boss, player, BOSSES[boss.type.key].belts.share, 'furnace', out);
        }
    },

    // Heat from a boss's room rather than a blow: there is nothing to parry.
    scald(boss, player, share, kind, out) {
        if (player && !player.state.dead) this.hurt(player, slamDamage({ share, least: 1 }, player.hero), { monster: boss, kind }, out);
    },

    // Everyone sees the squares that molten metal, steam, spores or a bursting shell will hit.
    windUpMarked(boss, what, squares, out) {
        const attack = BOSSES[boss.type.key][what];
        out.push(['all', { t: 'monster', ev: 'marked', what, id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
        this.schedule(attack.windup, (later) => {
            if (boss.dead || !boss.awake) return;
            settleMarked(boss, what, squares, this.time);
            if (what === 'stomp') crackFloor(boss, squares, this.time);
            if (what === 'spores') this.moldGrows(boss, squares, later);
            if (what === 'blast') later.push(['all', { t: 'monster', ev: 'health', id: boss.id, hp: boss.hp, maxHp: boss.type.maxHp }]);
            for (const player of this.players.values()) {
                const { cell, dead } = player.state;
                if (dead || !squares.some(({ i, j }) => i === cell.i && j === cell.j)) continue;
                if (PARRIED.includes(what)) this.bigHit(boss, player, attack, what, later);
                else this.scald(boss, player, attack.share, what, later);
            }
        });
    },

    // ---- Queen Quota's meals, Mother Mildew's mold and Buttercup's horn ----

    reportMeal(boss, { type, by }, out) {
        out.push(['all', { t: 'monster', ev: type, id: boss.id, by: by?.id, bulk: boss.bulk, hp: boss.hp }]);
    },

    moldGrows(boss, squares, out) {
        out.push(['all', { t: 'monster', ev: 'mold', id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
    },

    /** A blow or a fire on the bare square (i, j) takes what lies on it: a web, or mold. */
    clearFloor(i, j, out) {
        this.clearWeb(i, j, out);
        const boss = this.monsters.find((m) => m.mold && !m.dead);
        if (clearMold(boss, i, j)) out.push(['all', { t: 'monster', ev: 'scrubbed', id: boss.id, squares: [[i, j]] }]);
    },

    // Somebody moved while her horn was lit. She is on them a moment later, wherever they are by then.
    windUpGallop(boss, { id }, out) {
        const { glare } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'gallop', id: boss.id, i: boss.i, j: boss.j, target: id }]);
        this.schedule(glare.runs, (later) => {
            const player = this.players.get(id);
            if (!boss.dead && player && !player.state.dead) this.bigHit(boss, player, glare, 'gallop', later);
        });
    },

    // ---- The Understudy's spikes, the Croupier's wheel and the Ringmaster's meat ----

    prick(boss, { hero, square }, out) {
        out.push(['all', { t: 'monster', ev: 'pricked', id: boss.id, target: hero?.id, squares: [square.split(',').map(Number)], hp: boss.hp }]);
        if (hero) this.scald(boss, this.players.get(hero.id), BOSSES[boss.type.key].spikes.share, 'spikes', out);
    },

    // A blow landed while his wheel was turning.
    shoveBoss(boss, by, out) {
        const from = this.players.get(by)?.state.cell;
        const blocked = (i, j) => !this.inArena(i, j) || !!this.playerAt(i, j) || this.isMerchant(i, j) || this.monsters.some((m) => !m.dead && m.i === i && m.j === j);
        if (shove(boss, from, this.dungeon, blocked)) out.push(['all', { t: 'monster', ev: 'shoved', id: boss.id, i: boss.i, j: boss.j }]);
    },

    payOut(boss, { squares, burnt }, out) {
        out.push(['all', { t: 'monster', ev: 'payout', id: boss.id, squares: squares.map(({ i, j }) => [i, j]), burnt: burnt || undefined, hp: boss.hp }]);
        for (const player of this.players.values()) {
            const { i, j } = player.state.cell;
            if (squares.some((q) => q.i === i && q.j === j)) this.scald(boss, player, BOSSES[boss.type.key].wheel.share, 'wheel', out);
        }
    },

    /** A player throws the meat they carry onto the square they face ('meat'). */
    throwMeat(id, di, dj) {
        const player = this.players.get(id);
        if (!player?.state.meat || player.state.dead || Math.abs(di) + Math.abs(dj) !== 1) return [];
        player.state.meat = false;
        const boss = this.monsters.find((m) => !m.dead && BOSSES[m.type.key]?.cages);
        if (!boss) return [];
        const { i, j } = dropMeat(boss, player.state.cell, [di, dj], this.dungeon, (x, y) => this.inArena(x, y), this.time);
        return [['all', { t: 'monster', ev: 'meat', id: boss.id, i, j, target: id }]];
    },

    // ---- The Eye's gaze, the Demolition Crew's cracks and the union's shared health ----

    caughtInGaze(boss, id, out) {
        const { gaze } = BOSSES[boss.type.key];
        const player = this.players.get(id);
        this.scald(boss, player, gaze.share, 'gaze', out);
        if (player && !player.state.dead && paralyse(player.state, gaze.holds, this.time)) out.push([id, { t: 'paralysed', seconds: gaze.holds, why: 'gaze', by: boss.id }]);
    },

    // The floor gave way under a player who stood too long on a crack.
    fallThrough(boss, id, out) {
        const { drop, holds } = BOSSES[boss.type.key].stomp;
        const player = this.players.get(id);
        out.push(['all', { t: 'monster', ev: 'gaveway', id: boss.id, target: id }]);
        this.scald(boss, player, drop, 'hole', out);
        if (player && !player.state.dead) player.state.stunnedUntil = Math.max(player.state.stunnedUntil, this.time + holds);
    },

    // A blow landed on an officer: it is the president's health that pays.
    woundUnion(president, amount, by, out) {
        president.hp -= amount;
        if (by !== null) (president.fighters ??= new Set()).add(by);
        if (president.hp <= 0) return this.killMonster(president, by, out);
        out.push(['all', { t: 'monster', ev: 'health', id: president.id, hp: president.hp, maxHp: president.type.maxHp }]);
    },

    // Time is up for one of the Warden's rules: everyone hears who got it right, and the others pay.
    settleRule(boss, { rule, right, wrong }, out) {
        out.push(['all', { t: 'monster', ev: 'verdict', id: boss.id, rule, right: right.map((h) => h.id), wrong: wrong.map((h) => h.id) }]);
        for (const { id } of wrong) this.scald(boss, this.players.get(id), BOSSES[boss.type.key].rules.share, 'rule', out);
    },

    beginRound(boss, { round, squares }, out) {
        out.push(['all', { t: 'monster', ev: 'round', id: boss.id, round }]);
        this.helpArrives(BOSSES[boss.type.key].rounds[round].guest, squares, out);
    },

    // The browsers don't work out a boss's healing themselves: they are told now and then.
    reportHealing(out) {
        if (this.time < (this.healingNewsAt ?? 0)) return;
        this.healingNewsAt = this.time + HEALING_NEWS_SECONDS;
        for (const m of this.monsters) {
            if (m.dead || !m.awake || !isBoss(m.type) || m.hp >= m.type.maxHp || !healingRate(m, this.waters, this.time)) continue;
            out.push(['all', { t: 'monster', ev: 'health', id: m.id, hp: m.hp, maxHp: m.type.maxHp }]);
        }
    },

    // ---- Webs and drops ----

    spinWebs(squares, out) {
        const added = squares.map(({ i, j }) => `${i},${j}`);
        this.plan.webs = [...(this.plan.webs ?? []), ...added];
        out.push(['all', { t: 'webs', spun: squares.map(({ i, j }) => [i, j]) }]);
    },

    /** Takes down the web on (i, j), if there is one. Returns whether there was. */
    clearWeb(i, j, out) {
        const { webs } = this.plan;
        if (!webs?.includes(`${i},${j}`)) return false;
        this.plan.webs = webs.filter((square) => square !== `${i},${j}`);
        out.push(['all', { t: 'webs', gone: [[i, j]] }]);
        return true;
    },

    // Everyone sees the squares it will land on; whoever is still there when it does is hit.
    windUpDrop(boss, squares, out) {
        const { climb } = BOSSES[boss.type.key];
        out.push(['all', { t: 'monster', ev: 'drop', id: boss.id, squares: squares.map(({ i, j }) => [i, j]) }]);
        this.schedule(climb.windup, (later) => {
            if (boss.dead || !boss.aloft) return;
            const heroes = [...this.players.values()].filter((p) => !p.state.dead).map((player) => ({ ...player.state.cell, player }));
            const blocked = (i, j) => heroes.some((h) => h.i === i && h.j === j) || !this.inArena(i, j) || this.isMerchant(i, j)
                || this.monsters.some((m) => !m.dead && m.i === i && m.j === j);
            const { hits, again } = landDrop(boss, squares, heroes, this.dungeon, blocked, this.time);
            later.push(['all', { t: 'monster', ev: 'landed', id: boss.id, i: boss.i, j: boss.j, squares: squares.map(({ i, j }) => [i, j]), again: again || undefined }]);
            for (const { player } of hits) this.bigHit(boss, player, climb, 'drop', later);
        });
    },

    // One of a boss's marked attacks lands on a player, who may have parried it. Returns whether it hurt.
    bigHit(boss, player, attack, kind, out) {
        if (isParrying(player.state, this.time)) {
            parried(player.state, boss, this.time);
            out.push([player.id, { t: 'missed', id: boss.id, why: 'parried' }], ['all', { t: 'monster', ev: 'staggered', id: boss.id }]);
            return false;
        }
        this.hurt(player, slamDamage(attack, player.hero), { monster: boss, kind }, out);
        return true;
    },

    // The floor's last boss is dead: what belonged to it goes too (the browsers clear up the same).
    bossBeaten(out) {
        for (const m of this.monsters) if (m.type.prop || m.type.fleeting) m.dead = true;
        this.plan.webs = [];
        for (const player of this.players.values()) player.state.meat = false;
        this.rewardFighters(out);
        const warden = this.monsters.find((m) => m.type.warden);
        if (warden) this.layDownSwitch(warden, out);
    },

    // Everyone still alive who hurt a boss of this floor, or is there when it dies, has beaten it:
    // a Boss Box and the boss's own achievement each, whoever landed the last blow.
    rewardFighters(out) {
        const boss = this.monsters.find((m) => isBoss(m.type) && ACHIEVEMENTS[m.type.key]);
        const winners = new Set(this.heroesInArena());
        for (const id of this.monsters.flatMap((m) => [...(m.fighters ?? [])])) {
            const player = this.players.get(id);
            if (player && !player.state.dead) winners.add(player);
        }
        for (const player of winners) {
            this.scores?.beatBoss(this.seed, player.token);
            out.push([player.id, { t: 'prize', box: { type: 'boss', tier: rankFor(this.depth) }, why: 'beating the boss' }]);
            if (boss) out.push(...this.award(player, boss.type.key));
        }
    },
};
