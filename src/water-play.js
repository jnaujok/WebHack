// Water in play: who is wet, what the pools look like (water, ice or boiled dry), the Shock spell,
// and what frost and fire do to the water they touch. The rules are in water.js; these are
// FloorMap methods (app.js adds them to the class), so `this` is the game. In the shared dungeon
// the server decides what happens to the water and who a Shock reaches, and we draw its answers.
import * as THREE from 'three';
import { canMove } from './dungeon.js';
import { SPELLS, skillLevel } from './character.js';
import { shockDamage, SHOCK_RANGE } from './ability-rules.js';
import { Waters, isWet, lineSquares, SHOCK_STUN_SECONDS, FROZEN_FEET_SECONDS } from './water.js';
import { createLightning, createSteam, createFrostFlash } from './effects.js';
import { SPELL_COOLDOWN, SQUARE_SIZE } from './shared.js';
import { POOL_DEPTH } from './terrain.js';
import { Rings } from './render/water.js';

const RING_STRIDE = 0.95; // metres a wading hero goes between rings
const ICE_LOOK = { color: 0x6f9fb8, emissive: 0x16303c, opacity: 0.9 }; // pale blue, not lit to sand by the torches

export const waterMethods = {
    // Called when a floor is built: the water and the meshes that show each wet square.
    setupWater() {
        this.waters = new Waters(this.dungeon, this.plan);
        this.waterLooks = new Map(); // "i,j" -> [mesh], filled as the pools and puddles are built
        this.shownSurface = new Map(); // "i,j" -> the state last drawn
        this.nextSurfaceCheck = 0;
        this.rings = new Rings();
        this.wakes = new WeakMap(); // a hero's model -> where it last left a ring
    },

    // A mesh showing the water on square (i, j) (a pool's surface or a puddle).
    addWaterLook(i, j, mesh) {
        const looks = this.waterLooks.get(`${i},${j}`) ?? [];
        mesh.userData.base = { color: mesh.material.color.getHex(), emissive: mesh.material.emissive?.getHex(), opacity: mesh.material.opacity };
        looks.push(mesh);
        this.waterLooks.set(`${i},${j}`, looks);
    },

    // Water, ice, or nothing (boiled dry).
    showSurface(i, j, state) {
        for (const mesh of this.waterLooks?.get(`${i},${j}`) ?? []) {
            const { material } = mesh;
            const look = state === 'ice' ? ICE_LOOK : mesh.userData.base;
            mesh.visible = state !== 'dry';
            material.userData.ice = state === 'ice'; // the pool's ripple leaves ice alone
            material.color.setHex(look.color);
            if (material.emissive && look.emissive !== undefined) material.emissive.setHex(look.emissive);
            material.opacity = look.opacity;
        }
        this.shownSurface.set(`${i},${j}`, state);
    },

    // The water's surface on square (i, j), in the world.
    waterSurface(i, j) {
        const at = this.cellToWorld(i, j);
        if (this.pools.has(`${i},${j}`)) at.y += POOL_DEPTH - 0.06; // a sunken pool's surface
        return at.add(new THREE.Vector3(0, 0.05, 0));
    },

    // Each frame: who is wet, and changes to the water wearing off (ice thaws, pools seep back).
    updateWater() {
        if (!this.waters) return;
        const now = this.time;
        if (!this.dead) {
            const wasWet = isWet(this.me, now);
            if (this.waters.soak(this.me, this.cell.i, this.cell.j, now) && !this.wetToldAt) {
                this.wetToldAt = now;
                this.log('You are soaked. Wet things conduct lightning nicely...');
            }
            if (wasWet !== isWet(this.me, now)) this.updateHud();
        }
        this.ripple();
        for (const m of this.monsters) if (!m.dead) this.waters.soak(m, m.i, m.j, now);
        for (const other of this.others?.values() ?? []) this.waters.soak(other, other.cell.i, other.cell.j, now);
        if (now < this.nextSurfaceCheck) return;
        this.nextSurfaceCheck = now + 0.25;
        for (const [k, shown] of this.shownSurface) {
            const [i, j] = k.split(',').map(Number);
            const state = this.waters.stateAt(i, j, now);
            if (state !== shown) this.showSurface(i, j, state);
        }
    },

    // Coloured rings on the water, spreading from the legs of every hero who walks in it.
    ripple() {
        const heroes = [this.player, ...[...(this.others?.values() ?? [])].map((other) => other.warrior.group)];
        for (const group of heroes) {
            const { x, z } = group.position;
            const i = Math.floor((x - this.toWorld(0)) / SQUARE_SIZE);
            const j = Math.floor((z - this.toWorld(0)) / SQUARE_SIZE);
            if (!group.visible || !this.waters.isWater(i, j, this.time)) {
                this.wakes.delete(group);
                continue;
            }
            const last = this.wakes.get(group);
            if (last && Math.hypot(x - last.x, z - last.z) < RING_STRIDE) continue;
            this.wakes.set(group, { x, z });
            this.rings.add(x, z, this.time);
        }
        this.rings.update(this.time);
    },

    // Draws changes to the water ([[i, j, state]]): frost spreading, steam rising, ice melting.
    showWaterChanges(changes) {
        let froze = false;
        let boiled = false;
        changes.forEach(([i, j, state], k) => {
            this.showSurface(i, j, state);
            if (!this.isVisible(i, j)) return;
            if (state === 'ice') {
                froze = true;
                this.addEffect(createFrostFlash(this.waterSurface(i, j), Math.min(k * 0.03, 0.4)));
            } else if (state === 'dry' || state === 'water') {
                boiled = true;
                this.addEffect(createSteam(this.waterSurface(i, j)));
            }
        });
        if (froze) this.audio.play('freeze');
        if (boiled) this.audio.play('steam');
    },

    // A monster's breath (or frost bolt) along the squares from it to `to`: cold freezes the water it
    // crosses and fire boils it off. Anyone standing in water as it freezes is stuck for a moment.
    breathOnWater(m, to) {
        const { element } = m.type.breath;
        if (!this.waters || (element !== 'cold' && element !== 'fire')) return; // acid and thoughts leave water alone
        const squares = lineSquares(m, to);
        const changes = element === 'cold' ? this.waters.freeze(squares, this.time) : this.waters.heat(squares, this.time);
        if (!changes.length) return;
        this.showWaterChanges(changes);
        if (element !== 'cold') return;
        const frozen = new Set(changes.map(([i, j]) => `${i},${j}`));
        for (const victim of this.monsters) {
            if (!victim.dead && frozen.has(`${victim.i},${victim.j}`)) this.freezeFeet(victim);
        }
        if (!this.dead && frozen.has(`${this.cell.i},${this.cell.j}`)) {
            this.achieve('iceSkater');
            this.paralyze(FROZEN_FEET_SECONDS, 'The water freezes around your boots!');
        }
    },

    freezeFeet(monster) {
        monster.busyUntil = Math.max(monster.busyUntil ?? 0, this.time + FROZEN_FEET_SECONDS);
        monster.heldUntil = this.time + FROZEN_FEET_SECONDS;
        monster.heldBy = 'ice';
    },

    // Flame Spurt landing on (i, j): water there boils away, ice melts.
    fireOnWater(i, j) {
        const changes = this.waters?.heat([[i, j]], this.time) ?? [];
        if (changes.length) this.showWaterChanges(changes);
    },

    // V: Shock. Lightning down the line you face, to the first foe or the first water. Water carries
    // it to everyone standing in the same pool, you included; wet victims take more and lock up.
    castShock() {
        const spell = this.readySpell('shock', this.spellReadyAt);
        if (!spell) return;
        const [di, dj] = this.facingDir;
        if (!canMove(this.dungeon, this.cell.i, this.cell.j, di, dj)) return this.log('There is no room for the lightning there.');
        this.spellReadyAt = this.time + SPELL_COOLDOWN;
        this.me.swings++;
        if (this.net) return this.askToCast('shock', { di, dj });
        if (!this.castSucceeds('shock')) return;
        const now = this.time;
        const strike = this.waters.shockStrike(this.cell, [di, dj], SHOCK_RANGE, (i, j) => this.standingAt(i, j), now);
        if (!strike) {
            this.drawShock(this.player.position, this.lineEnd(this.cell, [di, dj], SHOCK_RANGE), [], []);
            this.log('Your Shock crackles off into the dark.');
            return this.updateHud();
        }
        const me = { i: this.cell.i, j: this.cell.j, hero: true };
        const creatures = [...this.monsters.filter((m) => !m.dead), me];
        const { squares, victims } = this.waters.conduct(strike.i, strike.j, strike.creature, creatures, now);
        this.drawShock(this.player.position, strike, squares, victims.map((v) => (v.hero ? this.player.position : v.model.group.position)));
        if (!victims.length) this.log('Lightning dances across the water. Nobody was standing in it.');
        if (victims.filter((v) => !v.hero).length >= 3) this.achieve('conductor');
        for (const victim of victims) {
            const inWater = squares.length > 0;
            if (victim.hero) {
                const wet = inWater || isWet(this.me, now);
                this.achieve('selfShock');
                this.damagePlayer(shockDamage(this.hero, this.heroArmor(), wet), { name: 'Your own Shock', proper: true });
                if (wet && !this.dead) this.paralyze(SHOCK_STUN_SECONDS, 'The current locks every muscle you have!');
                continue;
            }
            const wet = inWater || isWet(victim, now);
            const damage = shockDamage(this.hero, victim.type.armor, wet);
            if (wet) this.stunMonster(victim, SHOCK_STUN_SECONDS);
            const how = wet ? ' The water carries it' : '';
            const message = damage.afterArmor
                ? `Lightning strikes the ${victim.type.name} for ${damage.afterArmor}.${wet ? ' It locks up!' : ''}`
                : `The ${victim.type.name}'s armor grounds the lightning.${how}`;
            this.damageMonster(victim, damage.afterArmor, message, 'shock');
        }
        this.updateHud();
    },

    stunMonster(monster, seconds) {
        monster.busyUntil = Math.max(monster.busyUntil ?? 0, this.time + seconds);
        monster.stunnedUntil = this.time + seconds;
    },

    // The farthest square a bolt along (di, dj) reaches before a wall, within `range`.
    lineEnd(from, [di, dj], range) {
        let { i, j } = from;
        for (let n = 0; n < range && canMove(this.dungeon, i, j, di, dj); n++) {
            i += di;
            j += dj;
        }
        return { i, j };
    },

    // The lightning: from a caster's position to square `at`, over the wet `squares`, into `victims`
    // (world positions of the creatures it reached).
    drawShock(from, at, squares, victims) {
        this.audio.play('shock');
        const hand = from.clone().add(new THREE.Vector3(0, 1.35, 0));
        const to = squares.length ? this.waterSurface(at.i, at.j) : this.cellToWorld(at.i, at.j).add(new THREE.Vector3(0, 1, 0));
        const pool = squares.map(([i, j]) => this.waterSurface(i, j));
        this.addEffect(createLightning(hand, to, { pool, victims: victims.map((p) => p.clone().add(new THREE.Vector3(0, 1, 0))) }));
    },

    // How wet the hero is, for the HUD.
    wetLabel() {
        return isWet(this.me, this.time) ? 'Wet' : null;
    },

    knowsShock(hero = this.hero) {
        return skillLevel(hero, SPELLS.shock.skill) > 0;
    },
};
