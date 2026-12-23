// What players' skills and spells do on a floor of the shared dungeon: the server rolls them, so
// no browser decides how hard its own Mystic Bolt hits. FloorRoom (floor-room.js) gets these as
// methods. The browser asks ('cast', 'caltrop', 'trap', 'pray'), draws what it is told, and keeps
// the parts that only touch its own hero (fatigue, healing itself).
import { felt } from '../src/bosses.js';
import { SPELLS, mysticBolts, flameSpurt, skillLevel, trapFor, isUnholy, lightRadius, markUse } from '../src/character.js';
import {
    castSpell, tooTiredFor, boltDamage, burnDamage, caltropHit, springTrap, trapLimit, firstInLine, prayToTurn,
    CALTROP_RANGE, CALTROP_COOLDOWN, CALTROP_FLIGHT, SNARE_HOLD_SECONDS, PRAYER_COOLDOWN, SPELL_COOLDOWN, CASTING_WINDOW, BOLT_FLIGHT,
} from '../src/ability-rules.js';
import { canSee } from '../src/combat.js';
import { canMove } from '../src/dungeon.js';

const SLACK = 0.1; // seconds of network jitter forgiven on cooldowns
const UNIT = new Set(['1,0', '-1,0', '0,1', '0,-1']);
const MIN_SIGHT = 8; // lit rooms show monsters further than a torch reaches (the browser's LIT_SIGHT)

export const roomAbilities = {
    livingPlayer(id) {
        const player = this.players.get(id);
        return player && !player.state.dead ? player : null;
    },

    livingMonster(id) {
        return this.monsters.find((m) => m.id === id && !m.dead) ?? null;
    },

    // Whether a player could see a monster: their light, or a lit room's reach.
    sees(player, monster) {
        return canSee(this.dungeon, player.state.cell, monster, Math.max(MIN_SIGHT, lightRadius(player.hero)));
    },

    // A blow from a skill or spell lands: everyone hears it (and the monster's health), and it may die.
    strike(player, monster, damage, source, out, extra = {}) {
        if (this.blowWasted(monster, player, out)) return;
        damage = { ...damage, afterArmor: felt(monster, damage.afterArmor) };
        out.push(['all', {
            t: 'struck', by: player.id, monster: monster.id, hit: true, damage: damage.afterArmor, total: damage.total,
            armor: monster.type.armor, hp: Math.max(0, monster.hp - damage.afterArmor), source, ...extra,
        }]);
        if (damage.afterArmor > 0) this.woundMonster(monster, damage.afterArmor, player.id, source, out, false);
        else monster.awake = true;
    },

    /**
     * Mystic Bolt ({ spell: 'mysticBolt', target }), Flame Spurt ({ spell: 'flameSpurt', di, dj }) or
     * Shock ({ spell: 'shock', di, dj }; room-water.js). The server rolls the cast (fatigue, the
     * chance, damage taken while casting) and the damage.
     */
    cast(id, { spell: key, target, di, dj }) {
        const player = this.livingPlayer(id);
        const spell = SPELLS[key];
        const refuse = (why) => [[id, { t: 'cast', spell: key, refused: why }]];
        if (!player || !spell || !['mysticBolt', 'flameSpurt', 'shock'].includes(key)) return [];
        const { hero, state } = player;
        if (skillLevel(hero, spell.skill) === 0) return refuse('unknown');
        if (this.time < (state.spellReadyAt ?? 0)) return refuse('cooldown');
        if (tooTiredFor(hero, spell)) return refuse('tired');
        const monster = key === 'mysticBolt' ? this.livingMonster(target) : null;
        if (key === 'mysticBolt' && (!monster || !this.sees(player, monster))) return refuse('target');
        const { cell } = state;
        if (key !== 'mysticBolt' && (!UNIT.has(`${di},${dj}`) || !canMove(this.dungeon, cell.i, cell.j, di, dj))) return refuse('room');
        state.spellReadyAt = this.time + SPELL_COOLDOWN - SLACK;
        state.swings++;
        hero.casts ??= {};
        const hurt = (state.recentHits ?? []).filter((h) => this.time - h.at <= CASTING_WINDOW).reduce((sum, h) => sum + h.amount, 0);
        const result = castSpell(hero, key, spell, hurt);
        const out = [[id, { t: 'cast', spell: key, ...result, target, di, dj }]];
        if (!result.success) return out;
        if (key === 'mysticBolt') {
            const count = mysticBolts(hero);
            out[0][1].count = count;
            out.push([{ except: id }, { t: 'bolt', by: id, target, count }]);
            this.schedule(BOLT_FLIGHT, (later) => {
                if (monster.dead) return;
                this.strike(player, monster, boltDamage(count, monster.type), 'bolt', later, { count });
            });
        } else if (key === 'shock') {
            this.shock(player, [di, dj], out);
        } else {
            const fire = flameSpurt(hero);
            const i = cell.i + di;
            const j = cell.j + dj;
            this.fires.push({ i, j, until: this.time + fire.seconds, nextBurn: this.time + 0.15, fire, by: id });
            out.push([{ except: id }, { t: 'flame', by: id, i, j, seconds: fire.seconds }]);
            this.clearFloor(i, j, out);
            this.fireOnWater(i, j, out);
        }
        return out;
    },

    // Flame Spurt's fire burns whatever stands in it once a second.
    burnFires(out) {
        for (const flame of this.fires) {
            if (this.time < flame.nextBurn) continue;
            flame.nextBurn += 1;
            const monster = this.monsters.find((m) => !m.dead && m.i === flame.i && m.j === flame.j);
            const player = this.players.get(flame.by);
            if (monster && player) this.strike(player, monster, burnDamage(flame.fire, monster.type), 'flame', out);
        }
        this.fires = this.fires.filter((f) => this.time < f.until);
    },

    /** A caltrop hurled at `target`, the first monster in line in the direction (di, dj). */
    caltrop(id, { target, di, dj }) {
        const player = this.livingPlayer(id);
        if (!player || !UNIT.has(`${di},${dj}`)) return [];
        const { hero, state } = player;
        const monster = this.livingMonster(target);
        const inLine = firstInLine(this.dungeon, state.cell, [di, dj], CALTROP_RANGE, (i, j) => this.monsters.find((m) => !m.dead && m.i === i && m.j === j));
        if (!monster || inLine !== monster || !(hero.caltrops > 0) || this.time < (state.caltropReadyAt ?? 0)) return [[id, { t: 'struck', by: id, monster: target, hit: false, source: 'caltrop', refused: true }]];
        hero.caltrops--;
        markUse(hero, 'caltrops');
        state.caltropReadyAt = this.time + CALTROP_COOLDOWN - SLACK;
        state.swings++;
        this.schedule(CALTROP_FLIGHT, (later) => {
            if (monster.dead) return;
            monster.awake = true;
            const thrown = caltropHit(hero, monster.type);
            if (!thrown.hit) return later.push([id, { t: 'struck', by: id, monster: monster.id, hit: false, source: 'caltrop' }]);
            this.strike(player, monster, thrown.damage, 'caltrop', later);
        });
        return [];
    },

    /** A trap set on the player's square. Only its owner sees it; it springs on the first monster in. */
    trap(id) {
        const player = this.livingPlayer(id);
        if (!player) return [];
        const { hero, state } = player;
        const { i, j } = state.cell;
        const { stairs } = this.plan;
        const mine = this.traps.filter((t) => t.owner === id).length;
        const refused = !trapFor(hero) || !(hero.snares > 0) || mine >= trapLimit(hero)
            || this.traps.some((t) => t.i === i && t.j === j) || (stairs.i === i && stairs.j === j);
        if (refused) return [[id, { t: 'sprung', i, j, refused: true }]];
        hero.snares--;
        this.traps.push({ i, j, owner: id });
        return [];
    },

    // A monster stepped onto a trap: it springs a moment later, for its owner.
    checkTrap(monster, out) {
        const index = this.traps.findIndex((t) => t.i === monster.i && t.j === monster.j);
        if (index < 0) return;
        const [placed] = this.traps.splice(index, 1);
        const owner = this.players.get(placed.owner);
        if (!owner) return;
        out.push([owner.id, { t: 'sprung', i: placed.i, j: placed.j }]);
        this.schedule(monster.type.stepSeconds * 0.6, (later) => {
            if (monster.dead) return;
            const { trap, damage, holds } = springTrap(owner.hero);
            if (holds) monster.busyUntil = this.time + SNARE_HOLD_SECONDS;
            this.strike(owner, monster, damage, 'trap', later, { trap: trap.name, holds });
        });
    },

    /** A prayer to turn the unholy in sight. The server rolls it and makes them flee. */
    pray(id) {
        const player = this.livingPlayer(id);
        if (!player || skillLevel(player.hero, 'prayer') === 0 || this.time < (player.state.prayReadyAt ?? 0)) return [[id, { t: 'prayed', refused: true }]];
        player.state.prayReadyAt = this.time + PRAYER_COOLDOWN - SLACK;
        const unholy = this.monsters.filter((m) => !m.dead && isUnholy(m.type) && this.sees(player, m));
        const { answered, roll, bonus } = prayToTurn(player.hero, unholy, this.time);
        return [[id, { t: 'prayed', answered, roll, bonus, turned: answered ? unholy.map((m) => m.id) : [] }]];
    },
};
