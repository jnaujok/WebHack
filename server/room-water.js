// The water of a floor of the shared dungeon: who is wet, Shock running through a pool, frost
// freezing it and fire boiling it off. The rules are src/water.js, the same as in the browser;
// here the server decides, and tells everyone what changed ('surface') and who a Shock reached
// ('shock'). FloorRoom (floor-room.js) gets these as methods.
import { shockDamage, SHOCK_RANGE } from '../src/ability-rules.js';
import { isWet, lineSquares, SHOCK_STUN_SECONDS, FROZEN_FEET_SECONDS } from '../src/water.js';
import { monsterOn } from '../src/bosses.js';
import { paralyse } from '../src/hero-state.js';

export const roomWater = {
    // Every tick: whoever stands in water is soaked.
    soakEveryone() {
        for (const m of this.monsters) if (!m.dead) this.waters.soak(m, m.i, m.j, this.time);
        for (const p of this.players.values()) if (!p.state.dead) this.waters.soak(p.state, p.state.cell.i, p.state.cell.j, this.time);
    },

    // Tells everyone how the water changed ([[i, j, state, seconds]]).
    surfaceChanged(changes, out) {
        if (changes.length) out.push(['all', { t: 'surface', changes }]);
    },

    // A breath (or frost bolt) ran from `monster` down the line to `to`: cold freezes the water it
    // crosses, fire boils it off. Anyone standing in water as it freezes is stuck for a moment.
    breathOnWater(monster, to, out) {
        const { element } = monster.type.breath;
        if (element !== 'cold' && element !== 'fire') return; // acid and thoughts leave water alone
        const squares = lineSquares(monster, to);
        const cold = element === 'cold';
        const changes = cold ? this.waters.freeze(squares, this.time) : this.waters.heat(squares, this.time);
        this.surfaceChanged(changes, out);
        if (!cold || !changes.length) return;
        const frozen = new Set(changes.map(([i, j]) => `${i},${j}`));
        for (const m of this.monsters) {
            if (m.dead || !frozen.has(`${m.i},${m.j}`)) continue;
            m.busyUntil = Math.max(m.busyUntil ?? 0, this.time + FROZEN_FEET_SECONDS);
        }
        for (const p of this.players.values()) {
            if (p.state.dead || !frozen.has(`${p.state.cell.i},${p.state.cell.j}`)) continue;
            if (paralyse(p.state, FROZEN_FEET_SECONDS, this.time)) out.push([p.id, { t: 'paralysed', seconds: FROZEN_FEET_SECONDS, why: 'ice', by: monster.id }]);
        }
    },

    // Flame Spurt landed on (i, j): the water there boils away, or the ice melts.
    fireOnWater(i, j, out) {
        this.surfaceChanged(this.waters.heat([[i, j]], this.time), out);
    },

    /**
     * Shock from `player` along (di, dj), already cast and paid for: it strikes the first monster,
     * other player or water in line. Water carries it to everyone standing in the same pool (the
     * caster too); wet victims take an extra d6 and lock up. Players in safe rooms are untouched.
     */
    shock(player, [di, dj], out) {
        const now = this.time;
        const { cell } = player.state;
        const standingAt = (i, j) => [monsterOn(this.monsters, i, j)].find((m) => m && !m.down); // it passes over one that is down
        const exposed = (p) => !p.state.dead && !this.isSafe(p.state.cell.i, p.state.cell.j);
        const creatureAt = (i, j) => standingAt(i, j) ?? [...this.players.values()].find((p) => p !== player && exposed(p) && p.state.cell.i === i && p.state.cell.j === j);
        const strike = this.waters.shockStrike(cell, [di, dj], SHOCK_RANGE, creatureAt, now);
        const message = { t: 'shock', by: player.id, from: [cell.i, cell.j], di, dj, squares: [], monsters: [], players: [] };
        out.push(['all', message]);
        if (!strike) return;
        message.at = [strike.i, strike.j];
        // Everyone who could be standing in the water: monsters and exposed players, as { i, j, who }.
        const creatures = [
            ...this.monsters.filter((m) => !m.dead).map((m) => ({ i: m.i, j: m.j, monster: m })),
            ...[...this.players.values()].filter(exposed).map((p) => ({ i: p.state.cell.i, j: p.state.cell.j, player: p })),
        ];
        const struck = strike.creature && creatures.find((c) => c.monster === strike.creature || c.player === strike.creature);
        const { squares, victims } = this.waters.conduct(strike.i, strike.j, struck ?? null, creatures, now);
        message.squares = squares;
        const inWater = squares.length > 0;
        for (const victim of victims) {
            if (victim.monster) {
                const m = victim.monster;
                const wet = inWater || isWet(m, now);
                message.monsters.push(m.id);
                if (wet) {
                    m.busyUntil = Math.max(m.busyUntil ?? 0, now + SHOCK_STUN_SECONDS);
                    message.stunned = [...(message.stunned ?? []), m.id];
                }
                this.strike(player, m, shockDamage(player.hero, m.type.armor, wet), 'shock', out, { wet });
            } else {
                const p = victim.player;
                const wet = inWater || isWet(p.state, now);
                message.players.push(p.id);
                const damage = shockDamage(player.hero, this.armorOf(p), wet);
                if (damage.afterArmor > 0) this.hurt(p, damage, { player, kind: 'shock' }, out);
                if (wet && !p.state.dead && paralyse(p.state, SHOCK_STUN_SECONDS, now)) out.push([p.id, { t: 'paralysed', seconds: SHOCK_STUN_SECONDS, why: 'shock', by: player.id }]);
            }
        }
    },
};
