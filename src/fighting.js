// Monsters and combat in real time: spawning, the sword, monster attacks and their special
// powers, wounds, deaths and loot.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { canMove, ROOM } from './dungeon.js';
import { createMonsterModel } from './monsters.js';
import { createFlameJet, createExplosion } from './effects.js';
import { itemBonus, useRevive } from './loot.js';
import { randomPotionType } from './potions.js';
import {
    monsterType, spawnMonsters, scaleMonsterType, monsterDecision, canSee, canReach, rollLoot,
} from './combat.js';
import {
    SKILLS, weaponOf, weaponBonus, weaponSkillLevel, brawnDamageBonus, dodgeScore, swingCooldown,
    rollToHit, rollDamage, shockCheck, formatMoney, skillLevel, markUse, divineBonus, isUnholy,
    firstAidRecovery,
} from './character.js';
import { rollRemains } from './inventory.js';
import {
    MONSTER_SIGHT, SWORD_IMPACT_SECONDS, STUN_SECONDS, REGEN_DELAY, REGEN_SECONDS, DEATH_SOUNDS,
    HIT_SOUNDS, NEIGHBOURS, signed, cellKey,
} from './shared.js';

export const fightingMethods = {
    // ---- Monsters and combat (real time) ----

    // New monsters for the level, or the saved survivors ({ type, i, j, hp, awake }) when loading.
    createMonsters(saved = null) {
        const list = saved
            ? saved.map((m, id) => ({ ...m, id, type: scaleMonsterType(monsterType(m.type), this.depth) }))
            : spawnMonsters(this.dungeon, this.plan, this.cell, this.depth).filter((m) => !this.isSafe(m.i, m.j));
        this.monsters = list.map((m) => {
            const model = createMonsterModel(m.type.key, m.type.stepSeconds);
            model.group.position.copy(this.cellToWorld(m.i, m.j));
            model.group.rotation.y = Math.random() * Math.PI * 2;
            model.group.visible = false;
            this.levelGroup.add(model.group);
            return {
                ...m,
                model,
                facing: model.group.rotation.y,
                move: null,
                busyUntil: this.time + Math.random(), // stagger first decisions
                attackReadyAt: 0,
                dead: false,
            };
        });
    },

    monsterAt(i, j) {
        return this.monsters.find((m) => !m.dead && m.i === i && m.j === j);
    },

    schedule(delay, run) {
        this.events.push({ at: this.time + delay, run });
    },

    playerAttack() {
        if (this.dead || this.time < this.attackReadyAt || this.time < this.stunnedUntil) return;
        const { hero } = this;
        this.attackReadyAt = this.time + swingCooldown(hero);
        this.warrior.attack();
        this.audio.play('swing');

        // The blow lands a moment later, on whatever is in the faced square at that point.
        this.schedule(SWORD_IMPACT_SECONDS, () => {
            if (this.dead) return;
            const [di, dj] = this.facingDir;
            const target = this.monsterAt(this.cell.i + di, this.cell.j + dj);
            if (!target || !canReach(this.dungeon, this.cell, target)) return;
            const { type } = target;
            target.awake = true;
            const weapon = weaponOf(hero);
            markUse(hero, weapon.skill); // a use of the skill: one check mark
            if (weapon.blade) markUse(hero, 'bladecraft');

            // Simplified combat: d20 + attack bonus must beat the target's dodge. Against the
            // undead, the divine bonus of prayer is added.
            const unholy = isUnholy(type);
            const enchant = hero.enchant ?? 0;
            const bonus = weaponBonus(hero) + enchant + itemBonus(hero, 'toHit') + (unholy ? divineBonus(hero) : 0);
            const toHit = rollToHit(bonus, type.dodge);
            if (!toHit.hit) {
                this.audio.play('whiff');
                this.log(`You miss the ${type.name} (${toHit.roll}${signed(bonus)} vs dodge ${type.dodge}).`);
                return;
            }
            const damage = rollDamage(
                {
                    sides: weapon.sides,
                    bonus:
                        weaponBonus(hero) + enchant + brawnDamageBonus(hero.scores.brawn) + itemBonus(hero, 'damage') + (unholy ? itemBonus(hero, 'unholyDamage') : 0),
                    rerolls: weaponSkillLevel(hero), // open-ended damage
                },
                type.armor
            );
            if (damage.openEnded) {
                this.audio.play('critical');
                this.achieve('critical');
            }
            if (damage.afterArmor === 0) {
                this.audio.play('clank');
                this.log(`Your blow glances off the ${type.name}'s hide (${damage.total} vs armor ${type.armor}).`);
                this.touched(target);
                return;
            }
            this.audio.play((HIT_SOUNDS[type.key] ?? 'hitFlesh'));
            const flourish = damage.openEnded ? ' A tremendous blow!' : '';
            this.damageMonster(target, damage.afterArmor, `You hit the ${type.name} for ${damage.afterArmor}.${flourish}`);
            this.touched(target);
        });
    },

    // What happens to you for hitting certain monsters in melee (NetHack's passive defenses).
    touched(target) {
        const { passive, name } = target.type;
        if (!passive || this.dead) return;
        const { hero } = this;
        if (passive.kind === 'acid') {
            // Acid eats through half your armor.
            const damage = rollDamage({ sides: passive.sides }, Math.floor(this.heroArmor() / 2));
            if (this.count('acidSplashes') === 5) this.achieve('acidBath');
            if (damage.afterArmor === 0) return this.log(`The ${name} splashes you with acid, but your armor takes it.`);
            this.damagePlayer(damage, { name: `${name}'s acid` });
        } else if (passive.kind === 'paralyze' && !target.dead) {
            this.paralyze(passive.seconds, `You meet the ${name}'s gaze... and cannot move!`);
            this.achieve('frozenByEye');
        } else if (passive.kind === 'spores') {
            const damage = rollDamage({ sides: passive.sides }, 0);
            this.damagePlayer(damage, { name: `cloud of ${name} spores` });
            if (!this.dead) this.paralyze(passive.seconds, 'The spores make your head spin!');
        }
    },

    // Frozen in place: no moving, attacking or casting (unlike a stun from a heavy blow, earplugs don't help).
    paralyze(seconds, message) {
        if (this.buffed('freeAction')) return this.log('Your potion of free action keeps you moving!', 'good');
        this.stunnedUntil = Math.max(this.stunnedUntil, this.time + seconds);
        this.move = null;
        this.heldKeys = [];
        this.audio.play('stun');
        this.log(message, 'bad');
    },

    // A gas spore bursts: its dice hit everything next to it, the hero included.
    explode(spore) {
        const { explodes, name } = spore.type;
        this.audio.play('explosion');
        this.addEffect(createExplosion(spore.model.group.position.clone().add(new THREE.Vector3(0, 1, 0))));
        this.pulse(this.dom.damageFlash);
        const near = (a) => Math.max(Math.abs(a.i - spore.i), Math.abs(a.j - spore.j)) <= 1;
        if (!this.dead && near(this.cell)) {
            const damage = rollDamage(explodes, 0);
            this.log(`The ${name} explodes!`, 'bad');
            this.achieve('gasLeak');
            this.damagePlayer(damage, { name: `${name}'s blast` });
        } else {
            this.log(`The ${name} explodes at a safe distance.`, 'good');
            this.achieve('bombDisposal');
        }
        for (const other of this.monsters) {
            if (other === spore || other.dead || !near(other)) continue;
            const damage = rollDamage(explodes, 0);
            this.damageMonster(other, damage.afterArmor, `The blast catches the ${other.type.name} for ${damage.afterArmor}.`, 'blast');
        }
    },

    monsterAttack(monster) {
        const { type } = monster;
        if (type.explodes) {
            // A gas spore swells, then bursts on its own.
            monster.busyUntil = this.time + 10;
            this.log(`The ${type.name} swells alarmingly!`, 'bad');
            monster.model.attack(type.windup);
            this.schedule(type.windup, () => !monster.dead && this.damageMonster(monster, monster.hp, `The ${type.name} bursts.`, 'self'));
            return;
        }
        monster.attackReadyAt = this.time + type.attackCooldown;
        monster.busyUntil = this.time + type.windup + 0.25;
        monster.model.attack(type.windup);
        if (type.name === 'troll') this.audio.play('windup');

        // Telegraphed: the blow only lands if the player is still within reach after the wind-up.
        this.schedule(type.windup, () => {
            if (monster.dead || this.dead) return;
            if (!canReach(this.dungeon, monster, this.cell)) {
                this.log(`You step out of the ${type.name}'s reach.`);
                return;
            }
            if (this.isSafe(this.cell.i, this.cell.j)) {
                this.log(`The ${type.name}'s blow stops dead at the safe room's threshold.`);
                return;
            }
            const { hero } = this;
            const dodge = dodgeScore(hero, type); // Bladecraft parries blades; prayer wards off the unholy
            const toHit = rollToHit(type.attack, dodge);
            if (!toHit.hit) {
                markUse(hero, 'dodging'); // avoiding a blow is a use of Dodging
                this.audio.play('dodge');
                this.log(`You dodge the ${type.name} (${toHit.total} vs dodge ${dodge}).`);
                return;
            }
            const armor = type.acid ? Math.floor(this.heroArmor() / 2) : this.heroArmor();
            const damage = rollDamage(type.damage, armor);
            if (damage.afterArmor === 0) {
                this.audio.play('clank');
                this.log(`Your armor turns the ${type.name}'s blow.`);
                return;
            }
            this.damagePlayer(damage, type, monster);
            if (this.dead) return;
            if (type.poison) this.poisonHero(type);
            if (type.paralyze && !this.dead) this.paralyze(type.paralyze, `The ${type.name}'s claws numb you. You can't move!`);
            if (type.drain && !this.dead) this.drainSkill(type);
            if (type.steals && !this.dead) this.stealCoin(monster);
            if (type.hold && !this.dead && this.buffed('freeAction')) {
                this.log(`The ${type.name} grabs for you, but you slip free.`, 'good');
            } else if (type.hold && !this.dead) {
                this.heldUntil = this.time + type.hold;
                this.log(`The ${type.name} crushes you in a hug! You can't break free yet.`, 'bad');
                this.achieve('bearHug');
            }
        });
    },

    damagePlayer(damage, type, attacker = null) {
        const { hero } = this;
        const before = hero.health;
        hero.health = Math.max(0, hero.health - damage.afterArmor);
        this.levelDamage += damage.afterArmor;
        // The Pendant of One More Try: the first killing blow leaves you on half health instead.
        if (hero.health === 0) {
            const saved = useRevive(hero);
            if (saved) {
                hero.health = Math.ceil(hero.maxHealth / 2);
                this.log(`The ${type.name} should have killed you, but your ${saved} crumbles to dust instead.`, 'good');
                this.achieve('revived');
            }
        }
        const thorns = itemBonus(hero, 'thorns');
        if (thorns && attacker && !attacker.dead) {
            this.schedule(0.05, () => !attacker.dead && this.damageMonster(attacker, thorns, `Petty retribution: your toe ring stings the ${type.name} for ${thorns}.`, 'thorns'));
        }
        this.lastHitAt = this.time;
        (this.recentHits ??= []).push({ at: this.time, amount: damage.afterArmor }); // spoils spells being cast
        this.warrior.hurt();
        this.audio.play('playerHurt');
        this.pulse(this.dom.damageFlash);
        const absorbed = damage.absorbed ? ` (armor stops ${damage.absorbed})` : '';
        const acid = type.acid ? ' Acid eats through your armor!' : '';
        this.log(`The ${type.name} hits you for ${damage.afterArmor}${absorbed}.${acid}`, 'bad');
        if (hero.health === 0) {
            this.dead = true;
            this.move = null;
            this.warrior.die();
            this.audio.play('playerDie');
            this.audio.setIntensity(0);
            this.log(`${hero.name} dies...`, 'bad');
            this.achieve('died');
            this.showBanner(
                'You have fallen',
                `${hero.name} reached depth ${this.depth} · ${this.totalKills} kills · ${formatMoney(hero.money)} · ${this.touch ? 'Tap here' : 'Press R'} to roll a new character`
            );
        } else {
            // Massive damage: more than half the remaining health needs a willpower check.
            const shock = shockCheck(damage.afterArmor, before, hero.scores.willpower);
            if (shock.stunned && (itemBonus(hero, 'stunImmune') || this.buffed('freeAction'))) {
                this.log('A staggering blow! Your enchanted earplugs keep you steady.');
            } else if (shock.stunned) {
                this.achieve('stunned');
                this.stunnedUntil = this.time + STUN_SECONDS;
                this.move = null;
                this.heldKeys = [];
                this.audio.play('stun');
                this.log(`The blow staggers you! (willpower check failed: ${shock.roll} vs ${hero.scores.willpower})`, 'bad');
            }
        }
        this.updateHud();
    },

    updateMonsters(dt) {
        const isBlocked = (i, j) =>
            (i === this.cell.i && j === this.cell.j) || this.isMerchant(i, j) || !!this.monsterAt(i, j) || this.isSafe(i, j);
        const heroSafe = this.isSafe(this.cell.i, this.cell.j);
        let hunting = 0;

        for (const m of this.monsters) {
            if (m.dead) {
                m.model.group.visible = this.isVisible(m.i, m.j);
                m.model.update(dt, this.camera, false);
                if (m.model.isGone() && m.model.group.parent) this.levelGroup.remove(m.model.group);
                continue;
            }

            if (m.type.regen && m.hp < m.type.maxHp) m.hp = Math.min(m.type.maxHp, m.hp + m.type.regen * dt);
            if (m.move) {
                m.move.t = Math.min(m.move.t + dt / m.type.stepSeconds, 1);
                m.model.group.position.lerpVectors(m.move.from, m.move.to, m.move.t);
                if (m.move.t === 1) m.move = null;
            }

            if (!this.dead && this.time >= m.busyUntil && this.time < (m.fleeUntil ?? 0)) {
                this.fleeStep(m, isBlocked); // turned by prayer: run from the hero
            } else if (!this.dead && this.time >= m.busyUntil && m.type.disguise && !m.revealed) {
                // A mimic lies still as a "treasure chest" until the hero comes next to it.
                if (Math.max(Math.abs(m.i - this.cell.i), Math.abs(m.j - this.cell.j)) <= 1) this.revealMimic(m);
                else m.busyUntil = this.time + 0.3;
            } else if (!this.dead && this.time >= m.busyUntil && m.type.inert) {
                m.busyUntil = this.time + 1; // molds and blobs just sit there
            } else if (!this.dead && this.time >= m.busyUntil && m.awake && !heroSafe && this.canBreathe(m)) {
                this.monsterBreath(m);
            } else if (!this.dead && this.time >= m.busyUntil) {
                const wasAwake = m.awake;
                const sight = Math.max(1, MONSTER_SIGHT - itemBonus(this.hero, 'stealth'));
                const action = heroSafe ? { kind: 'wait' } : monsterDecision(this.dungeon, m, this.cell, isBlocked, sight);
                if (!wasAwake && m.awake && m.type.name === 'troll') this.audio.play('trollRoar');
                if (!wasAwake && m.awake && m.type.name === 'imp') this.audio.play('impCackle');
                if (action.kind === 'attack' && m.type.noAttack) {
                    m.busyUntil = this.time + 0.5; // a floating eye just stares
                } else if (action.kind === 'attack') {
                    m.facing = Math.atan2(this.cell.i - m.i, this.cell.j - m.j);
                    if (this.time >= m.attackReadyAt) this.monsterAttack(m);
                    else m.busyUntil = this.time + 0.1;
                } else if (action.kind === 'move') {
                    const { di, dj } = action;
                    m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(m.i + di, m.j + dj), t: 0 };
                    m.i += di;
                    m.j += dj;
                    m.facing = Math.atan2(di, dj);
                    m.busyUntil = this.time + m.type.stepSeconds;
                    this.checkTrap(m);
                } else {
                    m.busyUntil = this.time + 0.25;
                }
            }
            if (m.awake && Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j) < 12) hunting++;

            const turn = Math.atan2(Math.sin(m.facing - m.model.group.rotation.y), Math.cos(m.facing - m.model.group.rotation.y));
            m.model.group.rotation.y += turn * Math.min(1, dt * 10);
            // You only see monsters that your light reaches with nothing in between.
            m.model.group.visible = this.heroSees(m);
            m.model.update(dt, this.camera, m.move !== null);
        }
        // War drums fade in while monsters are hunting you.
        if (!this.dead) this.audio.setIntensity(hunting / 2);
    },

    regenerate(dt) {
        const { hero } = this;
        const recovery = firstAidRecovery(hero, REGEN_DELAY);
        const safe = this.isSafe(this.cell.i, this.cell.j);
        // Safe rooms: recover sooner and twice as fast.
        const delay = safe ? Math.min(2, recovery.delay) : recovery.delay;
        const { amount } = recovery;
        if (this.dead || hero.health >= hero.maxHealth || this.time - this.lastHitAt < delay) {
            this.regenTimer = 0;
            return;
        }
        this.regenTimer += dt;
        const tick = safe ? REGEN_SECONDS / 2 : REGEN_SECONDS;
        if (this.regenTimer >= tick) {
            this.regenTimer -= tick;
            hero.health = Math.min(hero.maxHealth, hero.health + amount);
            markUse(hero, 'firstAid'); // binding wounds is a use of First Aid
            this.updateHud();
        }
    },

    // A turned monster steps to whichever neighbouring square is farthest from the hero.
    fleeStep(monster, isBlocked) {
        let best = null;
        for (const [di, dj] of NEIGHBOURS) {
            const i = monster.i + di;
            const j = monster.j + dj;
            if (!canMove(this.dungeon, monster.i, monster.j, di, dj) || isBlocked(i, j)) continue;
            const distance = Math.abs(i - this.cell.i) + Math.abs(j - this.cell.j);
            if (!best || distance > best.distance) best = { di, dj, distance };
        }
        if (!best || best.distance <= Math.abs(monster.i - this.cell.i) + Math.abs(monster.j - this.cell.j)) {
            monster.busyUntil = this.time + 0.3; // cornered: cower
            return;
        }
        monster.move = { from: monster.model.group.position.clone(), to: this.cellToWorld(monster.i + best.di, monster.j + best.dj), t: 0 };
        monster.i += best.di;
        monster.j += best.dj;
        monster.facing = Math.atan2(best.di, best.dj);
        monster.busyUntil = this.time + monster.type.stepSeconds;
        this.checkTrap(monster);
    },

    // Shared by sword, caltrops and traps: wound a monster, and handle its death and loot.
    damageMonster(target, amount, message, source = 'weapon') {
        const { type } = target;
        target.awake = true;
        if (amount <= 0) return this.log(message);
        const hpBefore = target.hp;
        if (type.disguise && !target.revealed) this.revealMimic(target);
        target.hp -= amount;
        target.model.hurt(Math.max(target.hp, 0) / type.maxHp);
        if (target.hp > 0) return this.log(message);
        target.dead = true;
        target.model.die();
        this.audio.play((DEATH_SOUNDS[type.key] ?? 'goblinDie'));
        const loot = rollLoot(type);
        if (type.explodes) {
            // Nothing left of it to search: its coin scatters on the floor.
            this.addItem('gold', target.i, target.j, loot.money + (target.stolen ?? 0));
            if (loot.potion) this.addItem('potion', target.i, target.j, 1, randomPotionType(this.depth));
        } else {
            // The body stays where it fell, with its coin (and anything it stole) on it: search it with E.
            this.addRemains(target.i, target.j, type.name, rollRemains({ money: loot.money + (target.stolen ?? 0), potion: loot.potion }, this.depth));
        }
        if (target.stolen) this.log(`The ${type.name}'s body still has the ${formatMoney(target.stolen)} it stole from you. Search it (E)!`, 'gold');
        this.levelKills++;
        this.totalKills++;
        this.log(`${message} The ${type.name} dies!`, 'good');
        this.killAchievements(target, source, amount >= hpBefore * 2);
        if (type.explodes) this.explode(target);
        if (this.monsters.every((m) => m.dead)) {
            this.log(`Depth ${this.depth} cleared! Take the stairs down.`, 'good');
            this.achieve('clearLevel');
            if (this.levelDamage === 0) this.achieve('untouchable');
        }
        this.updateHud();
    },

    revealMimic(m) {
        if (m.revealed) return;
        m.revealed = true;
        m.awake = true;
        m.busyUntil = this.time + 0.4;
        m.model.setRevealed?.(true);
        this.audio.play('trollRoar');
        this.log(`The treasure chest grows teeth! It's a ${m.type.name}!`, 'bad');
        this.achieve('mimic');
    },

    // Breath (and the lich's frost bolt) reaches down a straight row or column with a clear line.
    canBreathe(m) {
        const { breath } = m.type;
        if (!breath || this.time < (m.breathReadyAt ?? 0)) return false;
        const adjacent = Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j) === 1;
        const lined = m.i === this.cell.i || m.j === this.cell.j;
        return !adjacent && lined && canSee(this.dungeon, m, this.cell, breath.range);
    },

    monsterBreath(m) {
        const { type } = m;
        const { breath } = type;
        m.breathReadyAt = this.time + breath.cooldown;
        m.busyUntil = this.time + type.windup + 0.6;
        m.facing = Math.atan2(this.cell.i - m.i, this.cell.j - m.j);
        m.model.attack(type.windup);
        const what = breath.spell ? 'begins a chilling incantation' : 'draws a deep breath';
        this.log(`The ${type.name} ${what}... get out of line!`, 'bad');
        this.schedule(type.windup, () => {
            if (m.dead || this.dead) return;
            const from = m.model.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
            const to = this.player.position.clone().add(new THREE.Vector3(0, 1, 0));
            this.addEffect(createFlameJet(from, to, 0.6, { cold: breath.element === 'cold' }));
            this.audio.play('flame');
            if (!this.canBreathe({ ...m, breathReadyAt: 0 })) return this.log(`You dodge out of the ${breath.element === 'fire' ? 'flames' : 'frost'}!`, 'good');
            const damage = rollDamage({ count: breath.count, sides: breath.sides }, 0);
            // Elemental Control - Fire protects its mage against fire (the book's protection table).
            const fire = skillLevel(this.hero, 'fireControl');
            if (breath.element === 'fire' && fire) {
                const ward = SKILLS.fireControl.protection[fire - 1];
                damage.afterArmor = Math.max(0, damage.afterArmor - ward);
                this.log(`Your control of fire turns aside ${ward} damage.`, 'good');
            }
            if (breath.element === 'fire' && this.buffed('fireWard')) {
                damage.afterArmor = Math.floor(damage.afterArmor / 2);
                this.log('Your fire resistance potion halves the burn.', 'good');
            }
            this.achieve('breathed');
            const label = breath.spell ? `${type.name}'s frost bolt` : `${type.name}'s ${breath.element === 'fire' ? 'fiery' : 'freezing'} breath`;
            if (damage.afterArmor > 0) this.damagePlayer(damage, { name: label });
        });
    },

    // DragonSpawn has no experience levels to drain, so a draining touch takes half the uses
    // (progress towards the next training) of the hero's most-practised skill.
    drainSkill(type) {
        const entries = Object.entries(this.hero.skills).filter(([, state]) => state.checks > 0);
        if (!entries.length) return;
        const [key, state] = entries.sort((a, b) => b[1].checks - a[1].checks)[0];
        const lost = Math.ceil(state.checks / 2);
        state.checks -= lost;
        this.log(`The ${type.name}'s touch drains you: ${lost} uses of ${SKILLS[key].short} are lost.`, 'bad');
        this.achieve('drained');
    },

    // A leprechaun's hit takes a share of the hero's coin, and it vanishes elsewhere on the floor.
    stealCoin(m) {
        const taken = Math.floor(this.hero.money * m.type.steals);
        if (taken <= 0) return;
        this.hero.money -= taken;
        m.stolen = (m.stolen ?? 0) + taken;
        this.audio.play('coin');
        this.log(`The ${m.type.name} snatches ${formatMoney(taken)} and vanishes with a cackle!`, 'bad');
        this.achieve('robbed');
        const free = [];
        this.dungeon.grid.forEach((col, i) => col.forEach((tile, j) => {
            if (tile === ROOM && !this.dungeon.blocked.has(cellKey(i, j)) && !this.monsterAt(i, j) && !this.isSafe(i, j) && Math.abs(i - this.cell.i) + Math.abs(j - this.cell.j) > 8) free.push([i, j]);
        }));
        if (!free.length) return;
        const [i, j] = free[Math.floor(Math.random() * free.length)];
        m.i = i;
        m.j = j;
        m.move = null;
        m.awake = false;
        m.model.group.position.copy(this.cellToWorld(i, j));
        this.updateHud();
    },

    killAchievements(target, source, overkill) {
        if (source === 'self') return; // the gas spore did that itself
        const name = target.type.name;
        this.achieve('firstBlood');
        const ofType = this.count(`kills_${name}`);
        const total = this.count('kills');
        if (name === 'goblin' && ofType >= 5) this.achieve('goblins5');
        if (name === 'goblin' && ofType >= 20) this.achieve('goblins20');
        if (name === 'skeleton') this.achieve('skeleton');
        if (name === 'skeleton' && ofType >= 10) this.achieve('skeletons10');
        if (name === 'slime') this.achieve('slime');
        if (name === 'imp') this.achieve('imp');
        if (name === 'troll') this.achieve('troll');
        if (name === 'troll' && ofType >= 3) this.achieve('trolls3');
        if (name === 'jackal' && ofType >= 10) this.achieve('animalControl');
        if (name === 'floating eye' && source !== 'self') this.achieve('eyeKill');
        if (name === 'hill orc' && ofType >= 5) this.achieve('orcs5');
        if (name === 'owlbear') this.achieve('owlbear');
        if (name === 'sewer rat' && ofType >= 10) this.achieve('rats10');
        if (name === 'leprechaun') this.achieve('leprechaunKill');
        if (name === 'large mimic') this.achieve('mimicKill');
        if (name === 'rock troll') this.achieve('rockTroll');
        if (name === 'vampire') this.achieve('vampireKill');
        if (name === 'lich') this.achieve('lichKill');
        if (name === 'gelatinous cube') this.achieve('cubeKill');
        if (name === 'hell hound') this.achieve('hellHound');
        if (total >= 50) this.achieve('kills50');
        if (overkill) this.achieve('overkill');
        if (this.hero.health <= 2) this.achieve('nearDeath');
        const byMethod = { bolt: 'pewPew', flame: 'wellDone', caltrop: 'caltropKill', trap: 'trapKill' };
        if (byMethod[source]) this.achieve(byMethod[source]);
    },
};
