// Monsters and combat in real time: spawning, the sword, monster attacks and their special
// powers, wounds, deaths and loot.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { createDouble, createTypeModel, growSmall, monsterBody } from './monsters.js';
import { createWarrior } from './player.js';
import { createFlameJet, createExplosion, createSparks, createHitSpray } from './effects.js';
import { ACHIEVEMENTS } from './achievements.js';
import { lostInTheDark, twistedType } from './reruns.js';
import { BOSSES, felt, hardWords, isBoss, fallsDown, livingBoss, monsterOn, partnerOf } from './bosses.js';
import { hitResponse, sprayCount } from './hit-responses.js';
import { itemBonus, useRevive } from './loot.js';
import { randomPotionType } from './potions.js';
import {
    monsterType, scaleMonsterType, canReach, rollLoot,
} from './combat.js';
import { canMove } from './dungeon.js';
import { presidentOf, seesBlow } from './backstage-bosses.js';
import { runMonsters, revealMonster, canBreatheAt, strideTime } from './monster-ai.js';
import { paralyse, hold, recordHit } from './hero-state.js';
import { isWet } from './water.js';
import {
    heroBlow, monsterBlow, breathDamage, breathWords, passiveDefence, drainSkill, stealCoins, hideawaySquare,
    isParrying, parried, takeRiposte, PARRY_WINDOW, PARRY_COOLDOWN,
} from './combat-rules.js';
import {
    SKILLS, swingCooldown, rollDamage, shockCheck, formatMoney, markUse, firstAidRecovery,
} from './character.js';
import { rollRemains } from './inventory.js';
import {
    MONSTER_SIGHT, SWORD_IMPACT_SECONDS, STUN_SECONDS, REGEN_DELAY, REGEN_SECONDS, DEATH_SOUNDS,
    HIT_SOUNDS, signed,
} from './shared.js';

export const fightingMethods = {
    // ---- Monsters and combat (real time) ----

    // A new floor's monsters (floor-plan.js), or the saved survivors when loading: saves keep
    // only the type's key ({ type: 'goblin', i, j, hp, awake }).
    createMonsters(planned) {
        this.monsters = planned.map((m, n) => this.spawnMonster(m, n));
    },

    // One monster with its model. Saved ones (and the server's) name their type by its key; their
    // id is the one floor-plan.js gave them, which the shared dungeon's server uses too.
    spawnMonster(planned, n) {
        const m = typeof planned.type === 'string' ? { ...planned, id: planned.id ?? n, type: twistedType(scaleMonsterType(monsterType(planned.type), this.depth), planned.twist) } : planned;
        const model = m.type.double ? this.createMyDouble() : growSmall(createTypeModel(m.type, monsterBody(m.id)), m.type, monsterBody(m.id));
        if (m.type.key === 'mimicChild') model.setRevealed?.(true);
        if (m.shut) model.setLid(true);
        if (m.burst) model.setBare?.(true);
        if (m.laden) model.setLaden?.(true);
        model.group.position.copy(this.cellToWorld(m.i, m.j));
        model.group.rotation.y = m.type.shelf ? (m.id % 2) * (Math.PI / 2) : Math.random() * Math.PI * 2; // furniture stands straight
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
    },

    // The Understudy looks like whoever is looking at it.
    createMyDouble() {
        const { calling, weapon, body, colours } = this.hero;
        return createDouble(createWarrior({ torchRadius: 1, calling, weapon, body, colours }));
    },

    monsterAt(i, j) {
        return monsterOn(this.monsters, i, j);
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
        this.cutFreeOfWeb();
        this.me.swings++;
        if (this.net) return this.sendAttack(); // the shared dungeon's server rolls the blow

        // The blow lands a moment later, on whatever is in the faced square at that point.
        this.schedule(SWORD_IMPACT_SECONDS, () => {
            if (this.dead) return;
            const [di, dj] = this.facingDir;
            const target = this.monsterAt(this.cell.i + di, this.cell.j + dj);
            if (!target && canMove(this.dungeon, this.cell.i, this.cell.j, di, dj)) this.destroyWeb(this.cell.i + di, this.cell.j + dj);
            if (!target || !canReach(this.dungeon, this.cell, target) || this.blowWasted(target)) return;
            const { type } = target;
            target.awake = true;
            this.focusOn(target);
            const riposte = takeRiposte(this.me, target, this.time);
            const open = this.bossOpen(target); // off balance after a slam: as sure a hit as a riposte
            const blow = heroBlow(hero, type, Math.random, { riposte: riposte || open || target.hidden });
            if (!blow.hit) {
                this.audio.play('whiff');
                this.log(`You miss the ${type.name} (${blow.roll}${signed(blow.bonus)} vs dodge ${blow.dodge}).`);
                return;
            }
            const { damage } = blow;
            if (damage.openEnded) {
                this.audio.play('critical');
                this.achieve('critical');
            }
            if (damage.afterArmor === 0 && !target.hidden) {
                this.audio.play('clank');
                this.log(`Your blow glances off the ${type.name}'s hide (${damage.total} vs armor ${type.armor}).`);
                this.touched(target);
                return;
            }
            this.audio.play((HIT_SOUNDS[type.key] ?? 'hitFlesh'));
            const flourish = damage.openEnded ? ' A tremendous blow!' : '';
            if (riposte) this.achieve('riposte');
            const opening = riposte ? `Riposte! You run the ${type.name} through` : open ? `The ${type.name} is wide open! You hit it` : `You hit the ${type.name}`;
            this.damageMonster(target, damage.afterArmor, `${opening} for ${damage.afterArmor}.${flourish}`);
            this.touched(target);
        });
    },

    // What happens to you for hitting certain monsters in melee (NetHack's passive defenses).
    touched(target) {
        if (this.dead) return;
        const { name } = target.type;
        const effect = passiveDefence(target.type, this.heroArmor(), !target.dead);
        if (effect?.kind === 'acid') {
            if (this.count('acidSplashes') === 5) this.achieve('acidBath');
            if (effect.damage.afterArmor === 0) return this.log(`The ${name} splashes you with acid, but your armor takes it.`);
            this.damagePlayer(effect.damage, { name: `${name}'s acid` });
        } else if (effect?.kind === 'gaze') {
            this.paralyze(effect.seconds, `You meet the ${name}'s gaze... and cannot move!`);
            this.achieve('frozenByEye');
        } else if (effect?.kind === 'spores') {
            this.damagePlayer(effect.damage, { name: `cloud of ${name} spores` });
            if (!this.dead) this.paralyze(effect.seconds, 'The spores make your head spin!');
        }
    },

    // Frozen in place: no moving, attacking or casting (unlike a stun from a heavy blow, earplugs don't help).
    paralyze(seconds, message) {
        if (!paralyse(this.me, seconds, this.time)) return this.log('Your potion of free action keeps you moving!', 'good');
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
        if (this.net) return; // in the shared dungeon the server settles the blast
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

    // A gas spore has begun to swell (monster-ai.js): it bursts on its own after its wind-up.
    monsterSwell(monster) {
        const { type } = monster;
        this.log(`The ${type.name} swells alarmingly!`, 'bad');
        monster.model.attack(type.windup);
        monster.intent = { what: 'swell', until: this.time + type.windup };
        this.schedule(type.windup, () => !monster.dead && this.damageMonster(monster, monster.hp, `The ${type.name} bursts.`, 'self'));
    },

    // A monster has begun a blow at the hero (monster-ai.js set its timers); it lands after the wind-up.
    monsterAttack(monster) {
        const { type } = monster;
        monster.model.attack(type.windup);
        monster.intent = { what: 'attack', until: this.time + type.windup };
        this.focusOn(monster);
        if (isBoss(type)) this.audio.play('windup');

        // Telegraphed: the blow only lands if the player is still within reach after the wind-up.
        this.schedule(type.windup, () => {
            if (monster.dead || monster.down || this.dead) return;
            if (!canReach(this.dungeon, monster, this.cell)) {
                this.log(`You step out of the ${type.name}'s reach.`);
                return;
            }
            if (this.isSafe(this.cell.i, this.cell.j)) {
                this.log(`The ${type.name}'s blow stops dead at the safe room's threshold.`);
                return;
            }
            if (isParrying(this.me, this.time)) {
                parried(this.me, monster, this.time);
                return this.showParry(monster);
            }
            const blow = monsterBlow(type, this.hero, this.heroArmor());
            if (blow.outcome === 'dodged') {
                this.audio.play('dodge');
                this.log(`You dodge the ${type.name} (${blow.total} vs dodge ${blow.dodge}).`);
                return;
            }
            if (blow.outcome === 'absorbed') {
                this.audio.play('clank');
                this.log(`Your armor turns the ${type.name}'s blow.`);
                return;
            }
            this.damagePlayer(blow.damage, type, monster);
            if (!this.dead) this.blowEffects(monster);
        });
    },

    // B: raise your guard for a moment. A telegraphed blow that lands while it is up is turned aside
    // (combat-rules.js): the attacker staggers and your next swing at it is a riposte. It turns to
    // face whoever is winding up a blow at you.
    raiseGuard() {
        if (this.dead || this.time < (this.me.parryReadyAt ?? 0) || this.time < this.stunnedUntil) return;
        this.me.parryReadyAt = this.time + PARRY_COOLDOWN;
        this.me.parryUntil = this.time + PARRY_WINDOW;
        const threat = this.monsters.find((m) => !m.dead && m.intent?.what === 'attack' && this.time < m.intent.until && canReach(this.dungeon, this.cell, m));
        if (threat) this.face(threat.i - this.cell.i, threat.j - this.cell.j);
        this.warrior.attack();
        this.audio.play('guard');
        if (this.net) this.net.sendNow({ t: 'parry' });
    },

    // A blow turned aside: sparks where the blades met, a ring of steel, and the opening.
    showParry(monster) {
        const { type } = monster;
        monster.model.attack(0.2);
        this.focusOn(monster);
        const at = this.player.position.clone().lerp(monster.model.group.position, 0.5).add(new THREE.Vector3(0, 1.2, 0));
        this.addEffect(createSparks(at));
        this.audio.play('parry');
        this.achieve('parry');
        this.log(`You parry the ${type.name}'s blow! It staggers. Strike now (Space) for a riposte.`, 'good');
    },

    // What a monster's blow does besides the wound: venom, numbing claws, draining, theft, a hug.
    blowEffects(monster) {
        const { type } = monster;
        if (type.poison) this.poisonHero(type);
        if (type.paralyze && !this.dead) this.paralyze(type.paralyze, `The ${type.name}'s ${type.numbs ?? 'claws numb you'}. You can't move!`);
        if (type.shocks && !this.dead && isWet(this.me, this.time)) this.paralyze(type.shocks, `The ${type.name}'s current runs through the water on you and locks every muscle!`);
        if (type.drain && !this.dead) this.drainSkill(type);
        if (type.steals && !this.dead && !this.net) this.stealCoin(monster); // the shared dungeon's server does its own ('robbed')
        if (type.hold && !this.dead && !hold(this.me, type.hold, this.time)) {
            this.log(`The ${type.name} grabs for you, but you slip free.`, 'good');
        } else if (type.hold && !this.dead) {
            this.log(`The ${type.name} ${type.grips ?? 'crushes you in a hug'}! You can't break free yet.`, 'bad');
            if (!type.grips) this.achieve('bearHug');
        }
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
                this.log(`${type.proper ? type.name : `The ${type.name}`} should have killed you, but your ${saved} crumbles to dust instead.`, 'good');
                this.achieve('revived');
            }
        }
        const thorns = itemBonus(hero, 'thorns');
        if (thorns && attacker && !attacker.dead && !this.net) { // the server's toe ring stings online
            this.schedule(0.05, () => !attacker.dead && this.damageMonster(attacker, thorns, `Petty retribution: your toe ring stings the ${type.name} for ${thorns}.`, 'thorns'));
        }
        recordHit(this.me, damage.afterArmor, this.time); // resets healing; spoils spells being cast
        this.warrior.hurt();
        this.audio.play('playerHurt');
        this.pulse(this.dom.damageFlash);
        const absorbed = damage.absorbed ? ` (armor stops ${damage.absorbed})` : '';
        const acid = type.acid ? ' Acid eats through your armor!' : '';
        this.log(`${type.proper ? type.name : `The ${type.name}`} hits you for ${damage.afterArmor}${absorbed}.${acid}`, 'bad');
        if (hero.health === 0) {
            this.heroDies();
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

    // The end of the hero. In the shared dungeon they stay to watch the others (online.js) until
    // the floor collapses, and only then roll a new character.
    heroDies() {
        const { hero } = this;
        hero.health = 0;
        this.dead = true;
        this.move = null;
        this.warrior.die();
        this.audio.play('playerDie');
        this.audio.setIntensity(0);
        this.me.carries = false; // the switch lies where we fell
        this.log(`${hero.name} dies...`, 'bad');
        this.achieve('died');
        const summary = `${hero.name} reached depth ${this.depth} · ${this.totalKills} kills · ${formatMoney(hero.money)} · seed ${this.runSeed}`;
        if (this.net) return this.startSpectating(summary);
        this.showBanner('You have fallen', `${summary} · ${this.touch ? 'Tap here' : 'Press R'} to roll a new character`);
    },

    // Monsters think in monster-ai.js (here, or on the shared dungeon's server);
    // here their decisions are drawn and heard, and their blows and breath are settled.
    updateMonsters(dt) {
        if (!this.net) this.thinkForMonsters(dt); // in the shared dungeon the server does their thinking
        this.animateMonsters(dt);
    },

    thinkForMonsters(dt) {
        const sight = Math.max(1, MONSTER_SIGHT - itemBonus(this.hero, 'stealth'));
        const heroes = [{ i: this.cell.i, j: this.cell.j, dead: this.dead, sight, meat: this.me.meat, swings: this.me.swings }];
        const floor = { dungeon: this.dungeon, monsters: this.monsters, isSafe: (i, j) => this.isSafe(i, j), isMerchant: (i, j) => this.isMerchant(i, j), inArena: (i, j) => this.inArena(i, j), bossPost: this.plan.bossPost, stairs: this.plan.stairs, webs: this.plan.webs, waters: this.waters, platform: this.platform, belts: this.plan.belts, spikes: this.plan.spikes, bossRoom: this.plan.bossRoom };
        runMonsters(floor, heroes, this.time, dt, (event) => this.showMonsterEvent(event));
        this.sendHunters();
    },

    animateMonsters(dt) {
        let hunting = 0;
        for (const m of this.monsters) {
            if (m.dead) {
                m.model.group.visible = this.isVisible(m.i, m.j);
                m.model.update(dt, this.camera, false);
                if (m.model.isGone() && m.model.group.parent) this.levelGroup.remove(m.model.group);
                continue;
            }
            if (m.move) {
                m.move.t = Math.min(m.move.t + dt / (m.move.seconds ?? m.type.stepSeconds), 1);
                m.model.group.position.lerpVectors(m.move.from, m.move.to, m.move.t);
                if (m.move.t === 1) m.move = null;
            }
            if (m.awake && Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j) < 12) hunting++;

            const turn = Math.atan2(Math.sin(m.facing - m.model.group.rotation.y), Math.cos(m.facing - m.model.group.rotation.y));
            m.model.group.rotation.y += turn * Math.min(1, dt * 10);
            // You only see monsters that your light reaches with nothing in between.
            m.model.group.visible = this.heroSees(m) && !(m.twist && lostInTheDark(m, this.cell, this.time));
            this.animateBossRoom(m);
            m.model.update(dt, this.camera, m.move !== null);
        }
        // War drums fade in while monsters are hunting you.
        if (this.monsters.some((m) => m.entered && !m.dead)) hunting = 2; // a boss is worth the full drums
        if (!this.dead) this.audio.setIntensity(hunting / 2);
    },

    // Draws, plays and settles one thing a monster decided to do (see monster-ai.js for the list).
    showMonsterEvent({ type, monster: m, squares, gone, dir, bounced, moves, round, ...rest }) {
        if (type === 'step') {
            // The AI has already moved it; the model slides from where it stands to the new square.
            m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(m.i, m.j), t: 0, seconds: strideTime(m, this.waters?.isWater(m.i, m.j, this.time)) };
            this.checkTrap(m);
        } else if (type === 'woke') {
            if (m.type.name === 'imp') this.audio.play('impCackle');
        } else if (type === 'entrance') {
            this.bossEntrance(m);
        } else if (type === 'slam') {
            this.bossSlam(m, squares);
        } else if (type === 'call') {
            this.bossCalls(m, squares, gone);
        } else if (type === 'charge') {
            this.bossCharge(m, dir, squares, bounced);
        } else if (type === 'emerge') {
            this.bossEmerges(m);
        } else if (type === 'hide') {
            this.bossHides(m, moves);
        } else if (type === 'raise') {
            this.helpArrives(rest.kind ?? (BOSSES[m.type.key].coffins ?? BOSSES[m.type.key].larder).type, squares);
        } else if (type === 'pry') {
            this.bossPries(m);
        } else if (type === 'opened') {
            this.coffinOpened(m);
        } else if (type === 'spin') {
            this.websSpun(squares);
        } else if (type === 'climb') {
            this.bossClimbs(m);
        } else if (type === 'drop') {
            this.bossDrops(m, squares);
        } else if (type === 'furious' || type === 'cooled') {
            this.bossFury(m, type === 'furious');
        } else if (type === 'rise') {
            this.bossRises(m);
        } else if (type === 'frost') {
            this.bossFrost(m, squares);
        } else if (type === 'flood') {
            this.bossFlood(m, squares);
        } else if (type === 'bolt') {
            this.bossBolt(m, squares);
        } else if (type === 'snuff') {
            this.bossSnuffs(m);
        } else if (type === 'flit') {
            this.bossFlits(m);
        } else if (type === 'round') {
            this.bossRound(m, round);
            this.helpArrives(BOSSES[m.type.key].rounds[round].guest, squares);
        } else if (type === 'belt') {
            this.beltsShift(m, moves, rest.burnt);
            for (const { i, j, burnt } of rest.carried) this.carriedAlong(i, j, burnt && m);
        } else if (type === 'turn') {
            this.bossTurnsBelts(m);
        } else if (type === 'marked') {
            this.bossMarks(m, rest.what, squares);
        } else if (type === 'sear') {
            if (rest.what === 'mold') this.scald(m, BOSSES[m.type.key].mold.sear, 'mold');
            else this.scald(m, BOSSES[m.type.key].hurl.sear, 'burning metal');
        } else if (type === 'load') {
            this.setLaden(m, true);
        } else if (type === 'emptied') {
            this.setLid(m, true);
        } else if (type === 'fed') {
            this.bossFed(m, rest.by);
        } else if (type === 'thinner') {
            this.bossThinner(m);
        } else if (type === 'mold') {
            this.showMold(m);
        } else if (type === 'glare') {
            this.bossGlares(m, rest.warn, rest.holds);
        } else if (type === 'gallop') {
            this.bossGallops(m, true);
        } else if (type === 'nuzzle') {
            this.bossNuzzles(m);
        } else if (type === 'copies') {
            this.bossCopies(m, true);
        } else if (type === 'improvises') {
            this.bossImprovises(m);
        } else if (type === 'pricked') {
            this.spikesBent(m, rest.square, { byBoss: !rest.hero, byMe: !!rest.hero });
            if (rest.hero) this.scald(m, BOSSES[m.type.key].spikes.share, 'bed of spikes');
        } else if (type === 'wheel') {
            const { wheel } = m; // the rules keep more about it than the picture needs
            this.wheelTurns(m);
            m.wheel = wheel;
        } else if (type === 'called') {
            this.colorCalled(m, rest.color, rest.seconds, squares);
        } else if (type === 'payout') {
            this.wheelPays(m, squares, rest.burnt);
            if (squares.some(({ i, j }) => i === this.cell.i && j === this.cell.j)) this.scald(m, BOSSES[m.type.key].wheel.share, 'wheel');
        } else if (type === 'maul') {
            this.bossMauled(m, rest.boss);
        } else if (type === 'gazed') {
            this.gazeCatches(m);
        } else if (type === 'haul') {
            this.sceneryHauled(m, rest.flat);
        } else if (type === 'offstage') {
            this.wentOffstage(m);
        } else if (type === 'cracks') {
            this.showCracks(m);
        } else if (type === 'gaveway') {
            this.floorGivesWay(m, true);
        } else if (type === 'passed') {
            this.megaphonePassed(m, rest.holder);
        } else if (type === 'strike') {
            this.unionStrikes(m);
        } else if (type === 'backtowork') {
            this.unionWorks();
        } else if (type === 'rule') {
            this.ruleCalled(m, rest.rule, rest.reads, rest.holds);
        } else if (type === 'verdict') {
            this.ruleSettled(m, rest.rule, rest.right.length > 0, rest.right.length > 0 ? true : rest.wrong.length ? false : null);
            if (rest.wrong.length) this.scald(m, BOSSES[m.type.key].rules.share, 'write-up');
        } else if (type === 'angered') {
            this.bossAngered(m);
        } else if (type === 'calmed') {
            this.bossCalmed(m);
        } else if (type === 'attack') {
            this.monsterAttack(m);
        } else if (type === 'swell') {
            this.monsterSwell(m);
        } else if (type === 'breath') {
            this.monsterBreath(m);
        } else if (type === 'reveal') {
            this.showReveal(m);
        }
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

    // Shared by sword, caltrops and traps: wound a monster, and handle its death and loot.
    damageMonster(target, amount, message, source = 'weapon') {
        if (this.net || this.blowWasted(target)) return; // in the shared dungeon the server settles every wound
        const { type } = target;
        target.awake = true;
        this.focusOn(target);
        if (amount <= 0 && !target.hidden) return this.log(message);
        const hpBefore = target.hp;
        const full = amount;
        const lidded = seesBlow(target, this.cell);
        amount = felt(target, amount, lidded);
        if (lidded) message += ` It sees you coming, and its lid takes the blow (${amount}). Strike from behind it!`;
        if (target.inDark) message += ` In the dark he barely feels it (${amount}). Light the candles!`;
        if (target.hard) message += ` ${hardWords(presidentOf(target, this.monsters)?.type.key ?? type.key)[1].replace('#', amount)}`;
        if (BOSSES[type.key]?.larder && amount !== full) message += amount < full ? ` She is so full that she barely feels it (${amount}). Take her food away!` : ` She has nothing left to live on. It hurts her badly (${amount})!`;
        if (target.hidden) amount += this.bossFound(target);
        if (type.disguise && !target.revealed) this.revealMimic(target);
        const president = presidentOf(target, this.monsters);
        if (president) {
            this.showWound(target, amount, false, this.player.position);
            president.hp -= amount; // an officer's wounds are the president's
            president.model.hurt(Math.max(president.hp, 0) / president.type.maxHp);
            return president.hp > 0 ? this.log(message) : this.killMonster(president, message, source, false);
        }
        target.hp -= amount;
        if (target.wheel && target.hp > 0) this.shoveBoss(target);
        target.model.hurt(Math.max(target.hp, 0) / type.maxHp);
        this.showWound(target, amount, target.hp <= 0, this.player.position);
        if (target.hp > 0) return this.log(message);
        if (isBoss(type) && fallsDown(target, this.monsters)) {
            this.log(message);
            return this.bossFell(target);
        }
        this.killMonster(target, message, source, amount >= hpBefore * 2);
    },

    // What comes out of a wounded monster (hit-responses.js), thrown away from `from` (a position).
    showWound(monster, amount, killing, from) {
        const { group } = monster.model;
        if (!group.visible) return;
        const response = hitResponse(monster.type.key);
        const dir = group.position.clone().sub(from).setY(0);
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        const at = group.position.clone().add(new THREE.Vector3(0, 0.9, 0)).addScaledVector(dir, -0.2);
        this.addEffect(createHitSpray(at, group.position.y, response, dir, sprayCount(response.kind, amount / monster.type.maxHp, killing)));
    },

    // A monster dies by the hero's hand: its body, its loot, the tally and the achievements.
    killMonster(target, message, source, overkill) {
        const { type } = target;
        target.dead = true;
        if (type.fleeting) target.fell = true;
        target.model.die();
        this.audio.play((DEATH_SOUNDS[type.key] ?? 'goblinDie'));
        if (type.prop) return this.log('Only a chest, and an empty one. Something nearby is trying not to laugh.');
        const loot = this.net || type.fleeting ? null : rollLoot(type); // the shared dungeon's server drops the loot for everyone
        if (!loot) {
            // nothing here: 'items' or 'remains' follows from the server, or it crumbled to nothing
        } else if (type.explodes) {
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
        this.log(`${message} The ${type.name} dies!`.trim(), 'good');
        this.killAchievements(target, source, overkill);
        const partner = this.net ? null : partnerOf(target, this.monsters);
        if (partner) this.killMonster(partner, '', 'partner', false); // it was only waiting to be raised
        if (isBoss(type) && !livingBoss(this.monsters) && !partner) {
            this.plan.bossMine = true; // this hero's kill (level-builder.js: the pacifist's exception)
            this.bossFalls(target);
            if (!this.net) this.takeBossPrize(); // the shared dungeon's server gives everyone who fought one
        }
        if (type.explodes) this.explode(target);
        if (this.monsters.every((m) => m.dead)) {
            this.log(`Depth ${this.depth} cleared! Take the stairs down.`, 'good');
            this.achieve('clearLevel');
            if (this.levelDamage === 0) this.achieve('untouchable');
        }
        this.updateHud();
    },

    revealMimic(m) {
        if (revealMonster(m, this.time)) this.showReveal(m);
    },

    showReveal(m) {
        m.model.setRevealed?.(true);
        this.audio.play('trollRoar');
        this.log(`The treasure chest grows teeth! It's a ${m.type.name}!`, 'bad');
        this.achieve('mimic');
    },

    monsterBreath(m) {
        const { type } = m;
        const { breath } = type;
        m.model.attack(type.windup);
        const words = breathWords(breath);
        this.log(`The ${type.name} ${words.begins}... get out of line!`, 'bad');
        m.intent = { what: 'breath', until: this.time + type.windup };
        this.focusOn(m);
        const aim = { ...this.cell }; // the breath runs down the line it was aimed at
        this.schedule(type.windup, () => {
            if (m.dead || this.dead) return;
            this.breathOnWater(m, aim); // frost freezes the water it crosses, fire boils it off
            const from = m.model.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
            const to = this.player.position.clone().add(new THREE.Vector3(0, 1, 0));
            this.addEffect(createFlameJet(from, to, 0.6, { element: breath.element }));
            this.audio.play('flame');
            if (!canBreatheAt(this.dungeon, m, this.cell, this.time, true)) return this.log(`You dodge out of the ${words.dodged}!`, 'good');
            const { damage, ward, halved } = breathDamage(breath, this.hero, { fireWard: this.buffed('fireWard') });
            if (ward) this.log(`Your control of fire turns aside ${ward} damage.`, 'good');
            if (halved) this.log('Your fire resistance potion halves the burn.', 'good');
            this.achieve('breathed');
            if (damage.afterArmor > 0) this.damagePlayer(damage, { name: `${type.name}'s ${words.label}` });
        });
    },

    // DragonSpawn has no experience levels to drain, so a draining touch takes half the uses
    // (progress towards the next training) of the hero's most-practised skill.
    drainSkill(type) {
        const drained = drainSkill(this.hero);
        if (!drained) return;
        this.log(`The ${type.name}'s touch drains you: ${drained.lost} uses of ${SKILLS[drained.key].short} are lost.`, 'bad');
        this.achieve('drained');
    },

    // A leprechaun's hit takes a share of the hero's coin, and it vanishes elsewhere on the floor.
    stealCoin(m) {
        const taken = stealCoins(this.hero, m);
        if (!taken) return;
        this.audio.play('coin');
        this.log(`The ${m.type.name} snatches ${formatMoney(taken)} and vanishes with a cackle!`, 'bad');
        this.achieve('robbed');
        const square = hideawaySquare(this.dungeon, this.cell, (i, j) => !this.monsterAt(i, j) && !this.isSafe(i, j));
        if (!square) return;
        [m.i, m.j] = square;
        m.move = null;
        m.awake = false;
        m.model.group.position.copy(this.cellToWorld(m.i, m.j));
        this.updateHud();
    },

    killAchievements(target, source, overkill) {
        if (source === 'self') return; // the gas spore did that itself
        const name = target.type.key === 'grubb' ? 'troll' : target.type.name; // a shop steward is still a troll
        if (isBoss(target.type) && ACHIEVEMENTS[target.type.key]) this.achieve(target.type.key); // each boss has its own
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
        if (name === 'frenzied gerbil' && ofType >= 20) this.achieve('gerbils20');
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
