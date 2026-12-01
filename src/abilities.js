// Learned skills (caltrops, traps, prayer) and the spells of Magecraft and the healing devotion.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { canMove } from './dungeon.js';
import { createMysticBolt, createFlameJet, createHealGlow, createFizzle } from './effects.js';
import { itemBonus } from './loot.js';
import {
    SKILLS, SPELLS, FATIGUE, spellChance, mysticBolts, flameSpurt, rollHealing, rollToHit, rollDamage,
    skillLevel, markUse, divineBonus, isUnholy, trapFor,
} from './character.js';
import { createTrapModel, createCaltropModel } from './props.js';
import {
    CALTROP_RANGE, CALTROP_COOLDOWN, CALTROP_FLIGHT, SNARE_HOLD_SECONDS, PRAYER_COOLDOWN,
    SPELL_COOLDOWN, HEAL_COOLDOWN, CASTING_WINDOW, BOLT_FLIGHT, TURN_UNDEAD_TARGET, HIT_SOUNDS, signed,
} from './shared.js';

export const abilityMethods = {
    // ---- Learned skills: caltrops, traps and prayer ----

    // The first monster along the facing direction within range, if the hero can see it.
    targetInLine(range) {
        const [di, dj] = this.facingDir;
        let { i, j } = this.cell;
        for (let step = 0; step < range; step++) {
            const monster = this.monsterAt(i + di, j + dj);
            if (monster) return this.heroSees(monster) ? monster : null;
            if (!canMove(this.dungeon, i, j, di, dj)) return null;
            i += di;
            j += dj;
        }
        return null;
    },

    throwCaltrop() {
        const { hero } = this;
        if (this.dead || this.time < (this.caltropReadyAt ?? 0)) return;
        if (!hero.caltrops) return this.log('You have no caltrops. The trapper sells them.');
        const target = this.targetInLine(CALTROP_RANGE);
        if (!target) return this.log('No foe in sight to hurl a caltrop at.');
        hero.caltrops--;
        this.caltropReadyAt = this.time + CALTROP_COOLDOWN;
        markUse(hero, 'caltrops');
        this.warrior.attack();
        this.audio.play('throw');

        const model = createCaltropModel();
        const from = this.player.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        const to = target.model.group.position.clone().add(new THREE.Vector3(0, 0.8, 0));
        model.group.position.copy(from);
        this.levelGroup.add(model.group);
        this.projectiles.push({ model, from, to, t: 0 });

        this.schedule(CALTROP_FLIGHT, () => {
            if (target.dead) return;
            const level = skillLevel(hero, 'caltrops');
            const bonus = level > 0 ? SKILLS.caltrops.attack[level - 1] : 0;
            const { type } = target;
            target.awake = true;
            const toHit = rollToHit(bonus, type.dodge);
            if (!toHit.hit) return this.log(`Your caltrop misses the ${type.name}.`);
            const damage = rollDamage({ sides: 2, bonus }, type.armor);
            this.audio.play('caltropHit');
            if (damage.afterArmor === 0) return this.log(`The caltrop bounces off the ${type.name}.`);
            this.damageMonster(target, damage.afterArmor, `Your caltrop strikes the ${type.name} for ${damage.afterArmor}.`, 'caltrop');
        });
        this.updateHud();
    },

    updateProjectiles(dt) {
        for (const p of this.projectiles) {
            p.t = Math.min(p.t + dt / CALTROP_FLIGHT, 1);
            p.model.group.position.lerpVectors(p.from, p.to, p.t);
            p.model.group.position.y += Math.sin(Math.PI * p.t) * 0.6; // a small arc
            p.model.group.rotation.x += dt * 20;
            p.model.group.rotation.y += dt * 13;
        }
        for (const p of this.projectiles.filter((p) => p.t === 1)) this.levelGroup.remove(p.model.group);
        this.projectiles = this.projectiles.filter((p) => p.t < 1);
    },

    setTrap() {
        const { hero } = this;
        const trap = trapFor(hero);
        if (this.dead || this.move) return;
        if (!trap) return this.log('You need the Trap Laying skill to set traps.');
        if (!hero.snares) return this.log('You have no rope left for traps. The trapper sells it.');
        const { i, j } = this.cell;
        const { stairs } = this.plan;
        if (this.traps.some((t) => t.i === i && t.j === j) || (stairs.i === i && stairs.j === j)) {
            return this.log("You can't set a trap here.");
        }
        const limit = Math.max(1, Math.ceil(skillLevel(hero, 'trapLaying') / 2));
        if (this.traps.length >= limit) return this.log(`You can only keep ${limit} trap${limit > 1 ? 's' : ''} set at your skill level.`);
        hero.snares--;
        this.addTrap(i, j);
        this.audio.play('trapSet');
        this.log(`You set a ${trap.name} (${trap.count}d${trap.sides}). Lure something onto it.`);
        this.updateHud();
    },

    addTrap(i, j) {
        const model = createTrapModel();
        model.group.position.copy(this.cellToWorld(i, j));
        this.levelGroup.add(model.group);
        this.traps.push({ i, j, model });
    },

    // Traps need no attack roll (as the book says). It doesn't say whether armor stops them; a
    // snare takes the legs rather than the breastplate, so here armor is ignored. Snares and
    // worse also hold the monster in place for a moment.
    checkTrap(monster) {
        const trapIndex = this.traps.findIndex((t) => t.i === monster.i && t.j === monster.j);
        if (trapIndex < 0) return;
        const [placed] = this.traps.splice(trapIndex, 1);
        const trap = trapFor(this.hero) ?? SKILLS.trapLaying.traps[0];
        this.schedule(monster.type.stepSeconds * 0.6, () => {
            this.levelGroup.remove(placed.model.group);
            if (monster.dead) return;
            markUse(this.hero, 'trapLaying');
            this.audio.play('snap');
            if (trap.holds) monster.busyUntil = this.time + SNARE_HOLD_SECONDS;
            const damage = rollDamage({ sides: trap.sides, count: trap.count }, 0);
            const held = trap.holds ? ' and holds it fast' : '';
            this.damageMonster(monster, damage.afterArmor, `Your ${trap.name} springs on the ${monster.type.name} for ${damage.afterArmor}${held}!`, 'trap');
        });
    },

    // ---- Spells (Magecraft) and the healing devotion ----

    hasSpells(hero = this.hero) {
        return Object.values(SPELLS).some((spell) => skillLevel(hero, spell.skill) > 0);
    },

    // Common checks before casting: knows it, not too soon, not exhausted. Returns the spell or null.
    readySpell(key, readyAt) {
        const { hero } = this;
        const spell = SPELLS[key];
        if (this.dead) return null;
        if (skillLevel(hero, spell.skill) === 0) {
            this.log(`You don't know ${spell.name}. The Training Guild can teach ${SKILLS[spell.skill].name}.`);
            return null;
        }
        if (this.time < (readyAt ?? 0)) return null;
        if (hero.fatigue + this.spellFatigue(spell) > FATIGUE.exhausted) {
            this.achieve('exhausted');
            this.audio.play('denied');
            this.log('You are too exhausted. Rest a moment to recover.', 'bad');
            return null;
        }
        return spell;
    },

    // Spends the fatigue and rolls for success (devotions never fail). Damage taken while casting
    // spoils the spell, and every success makes the next cast of it more reliable.
    castSucceeds(key) {
        const { hero } = this;
        const spell = SPELLS[key];
        hero.fatigue += this.spellFatigue(spell);
        this.lastCastAt = this.time;
        this.warrior.cast();
        if (spell.devotion) return true;
        const hurt = (this.recentHits ?? []).filter((h) => this.time - h.at <= CASTING_WINDOW).reduce((sum, h) => sum + h.amount, 0);
        const chance = spellChance(hero.casts[key] ?? 0, hurt);
        const roll = 1 + Math.floor(Math.random() * 100);
        if (roll > chance) {
            if (this.count('fizzles') === 3) this.achieve('fizzles3');
            this.audio.play('fizzle');
            this.addEffect(createFizzle(this.player.position.clone().add(new THREE.Vector3(0, 1.4, 0))));
            this.log(`${spell.name} fizzles (${roll} vs ${chance}%${hurt ? `, spoiled by ${hurt} damage` : ''}).`, 'bad');
            this.updateHud();
            return false;
        }
        hero.casts[key] = (hero.casts[key] ?? 0) + 1;
        markUse(hero, spell.skill);
        return true;
    },

    spellFatigue(spell) {
        return Math.max(1, spell.fatigue - itemBonus(this.hero, 'fatigueDiscount'));
    },

    addEffect(effect) {
        this.levelGroup.add(effect.group);
        this.effects.push(effect);
    },

    // Z: Mystic Bolt. The bolts never miss a foe in sight; they strike as a single attack (the sum
    // of their dice against the target's armor). The nearest visible foe is the target.
    castMysticBolt() {
        const spell = this.readySpell('mysticBolt', this.spellReadyAt);
        if (!spell) return;
        const target = this.monsters
            .filter((m) => !m.dead && this.heroSees(m))
            .sort((a, b) => Math.hypot(a.i - this.cell.i, a.j - this.cell.j) - Math.hypot(b.i - this.cell.i, b.j - this.cell.j))[0];
        if (!target) return this.log('No foe in sight for your Mystic Bolt.');
        this.spellReadyAt = this.time + SPELL_COOLDOWN;
        this.facing = Math.atan2(target.i - this.cell.i, target.j - this.cell.j);
        if (!this.castSucceeds('mysticBolt')) return;
        this.audio.play('castBolt');
        const count = mysticBolts(this.hero);
        const from = this.player.position.clone().add(new THREE.Vector3(0, 1.35, 0));
        const aim = () => target.model.group.position.clone().add(new THREE.Vector3(0, 1, 0));
        for (let k = 0; k < count; k++) {
            this.schedule(k * 0.05, () => {
                const curve = (k % 2 ? 1 : -1) * (0.3 + 0.15 * Math.floor(k / 2));
                this.addEffect(createMysticBolt(from, aim(), { seconds: BOLT_FLIGHT, curve }));
            });
        }
        this.schedule(BOLT_FLIGHT, () => {
            if (target.dead) return;
            const { type } = target;
            const damage = rollDamage({ sides: 4, count }, type.armor);
            this.audio.play('boltHit');
            if (damage.afterArmor === 0) return this.damageMonster(target, 0, `Your ${count} bolts splash off the ${type.name}'s armor (${damage.total} vs ${type.armor}).`);
            this.audio.play((HIT_SOUNDS[type.key] ?? 'hitFlesh'));
            this.damageMonster(target, damage.afterArmor, `${count} mystic bolts strike the ${type.name} for ${damage.afterArmor}.`, 'bolt');
        });
        this.updateHud();
    },

    // X: Flame Spurt. A jet of fire into the square ahead, which burns on for a while: anything
    // standing in it is burned once a second (1d6 + level, less armor).
    castFlameSpurt() {
        const spell = this.readySpell('flameSpurt', this.spellReadyAt);
        if (!spell) return;
        const [di, dj] = this.facingDir;
        if (!canMove(this.dungeon, this.cell.i, this.cell.j, di, dj)) return this.log('There is no room for the flame there.');
        this.spellReadyAt = this.time + SPELL_COOLDOWN;
        if (!this.castSucceeds('flameSpurt')) return;
        this.audio.play('flame');
        const fire = flameSpurt(this.hero);
        const i = this.cell.i + di;
        const j = this.cell.j + dj;
        const from = this.player.position.clone().add(new THREE.Vector3(di * 0.4, 1.3, dj * 0.4));
        const to = this.cellToWorld(i, j).add(new THREE.Vector3(0, 0.5, 0));
        this.addEffect(createFlameJet(from, to, fire.seconds));
        this.fires.push({ i, j, until: this.time + fire.seconds, nextBurn: this.time + 0.15, fire });
        this.updateHud();
    },

    burnFires() {
        for (const flame of this.fires) {
            if (this.time < flame.nextBurn) continue;
            flame.nextBurn += 1;
            const target = this.monsterAt(flame.i, flame.j);
            if (!target) continue;
            const { type } = target;
            const damage = rollDamage({ sides: flame.fire.sides, bonus: flame.fire.bonus }, type.armor);
            this.audio.play('burn');
            this.damageMonster(target, damage.afterArmor, damage.afterArmor ? `The flames burn the ${type.name} for ${damage.afterArmor}.` : `The ${type.name}'s armor shrugs off the flames.`, 'flame');
        }
        this.fires = this.fires.filter((f) => this.time < f.until);
    },

    // H: the healing devotion (the GM's call: the book leaves Devotion: Healing blank).
    layOnHands() {
        const { hero } = this;
        if (hero.health >= hero.maxHealth && skillLevel(hero, 'divineHealing')) return this.log('You are not wounded.');
        const spell = this.readySpell('layOnHands', this.healReadyAt);
        if (!spell) return;
        this.healReadyAt = this.time + HEAL_COOLDOWN;
        this.castSucceeds('layOnHands');
        markUse(hero, 'divineHealing');
        const healed = Math.min(rollHealing(hero), hero.maxHealth - hero.health);
        hero.health += healed;
        this.audio.play('heal');
        this.pulse(this.dom.healFlash);
        this.addEffect(createHealGlow(this.player));
        this.log(`You pray for healing, and ${healed} health returns.`, 'good');
        this.achieve('healed');
        this.updateHud();
    },

    updateEffects(dt) {
        this.burnFires();
        for (const effect of this.effects) effect.alive = effect.update(dt);
        for (const effect of this.effects.filter((e) => !e.alive)) this.levelGroup.remove(effect.group);
        this.effects = this.effects.filter((e) => e.alive);
    },

    // Fatigue wears off once you stop casting for a few seconds.
    updateFatigue(dt) {
        const { hero } = this;
        if (hero.fatigue <= FATIGUE.rested || this.time - (this.lastCastAt ?? -Infinity) < FATIGUE.recoveryDelay) return;
        const before = Math.round(hero.fatigue);
        hero.fatigue = Math.max(FATIGUE.rested, hero.fatigue - FATIGUE.perSecond * dt);
        if (Math.round(hero.fatigue) !== before) this.updateHud();
    },

    pray() {
        const { hero } = this;
        if (this.dead) return;
        const level = skillLevel(hero, 'prayer');
        if (level === 0) return this.log('You know no prayers. The Training Guild can teach Devotion: Prayer.');
        if (this.time < (this.prayReadyAt ?? 0)) return this.log('You have prayed too recently.');
        this.prayReadyAt = this.time + PRAYER_COOLDOWN;
        markUse(hero, 'prayer');
        this.audio.play('pray');
        const bonus = divineBonus(hero);
        const roll = 1 + Math.floor(Math.random() * 20);
        const undead = this.monsters.filter((m) => !m.dead && isUnholy(m.type) && this.heroSees(m));
        if (roll + bonus < TURN_UNDEAD_TARGET) {
            return this.log(`Your prayer goes unanswered (${roll}${signed(bonus)} vs ${TURN_UNDEAD_TARGET}).`);
        }
        if (!undead.length) return this.log('Your prayer is heard, and you feel at peace. Nothing unholy is near.', 'good');
        for (const m of undead) {
            m.fleeUntil = this.time + 3 + level;
            m.awake = true;
        }
        const fled = undead.length === 1 ? `The ${undead[0].type.name} flees` : `${undead.length} unholy foes flee`;
        this.log(`Divine radiance! ${fled} from you (${roll}${signed(bonus)}).`, 'good');
        this.achieve('turned');
    },
};
