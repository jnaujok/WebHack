// The floor boss on screen: its entrance, slams and calls for help, the sealed stairs, and what you
// get for beating it. The rules are in bosses.js and monster-ai.js; in the shared dungeon the server
// runs them and these only draw.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { callsOf, twistOf, twistedSlam } from './reruns.js';
import {
    ALOFT, BOSSES, RANKS, rankFor, isBoss, livingBoss, bossName, isOpen, slamDamage, runCharge, landDrop, partnerOf, ambush, drainSquares, inTheDark, inCandlelight, booksLeft, floodSquares, movesOf, isReady, isHard, turnBelts, settleMarked, bulkOf, clearMold, cutRoot,
} from './bosses.js';
import { snag, cutFree } from './hero-state.js';
import { boardOver, crackFloor, footing } from './backstage-bosses.js';
import { SWITCH, restingPlace } from './climb.js';
import { createMoldPatches, createWeb } from './props.js';
import { isParrying, parried } from './combat-rules.js';
import { canReach, monsterType, scaleMonsterType } from './combat.js';
import { createDangerSquares, createSparks, createFlood, createFlameJet, createFlight, createShroud, createGloom, createEmbers, createSteamBlast, createHornGlow, createHitSpray } from './effects.js';
import { BAT, createMonsterModel } from './monsters.js';
import { FROZEN_FEET_SECONDS } from './water.js';
import { boxName } from './loot.js';
import { ROOM, EMPTY } from './dungeon.js';
import { SQUARE_SIZE, cellKey } from './shared.js';

const FLIGHT_SECONDS = 0.8;
const CLIMB_HEIGHT = 7; // metres: out of the light

const PARRIED = ['hurl', 'spores', 'shards', 'stomp', 'squeal']; // marked attacks a parry turns aside

export const bossMethods = {
    bossRank() {
        return RANKS[rankFor(this.depth)];
    },

    // Whether square (i, j) is in the boss's room.
    inArena(i, j) {
        return this.roomIndex[i]?.[j] === this.plan.bossRoom;
    },

    // The stairs stay shut while the floor's boss lives.
    stairsSealed() {
        return !!livingBoss(this.monsters);
    },

    refuseStairs() {
        const [name, verb] = bossName(livingBoss(this.monsters).type);
        this.audio.play('denied');
        this.log(`The stairs are sealed until ${name} ${verb} dead.`, 'bad');
    },

    bossEntrance(m) {
        const { intro } = BOSSES[m.type.key];
        const [title, verb] = bossName(m.type);
        m.entered = true;
        const partner = partnerOf(m, this.monsters);
        if (partner) partner.entered = partner.awake = true;
        this.audio.play('trollRoar');
        const twist = twistOf(m);
        this.showToast(twist ? `Rerun: ${title} · ${twist.name}` : `${title} · ${this.bossRank()} Boss`, twist ? twist.words : intro);
        this.log(`A ${this.bossRank().toLowerCase()} boss! ${title} ${verb} awake.`, 'announce');
        if (twist) this.log(`You have seen this one before. ${twist.words}`, 'announce');
    },

    // Every hero left it alone: it is back at its post, healed and asleep.
    bossCalmed(m) {
        Object.assign(m, { awake: false, entered: false, hp: m.type.maxHp, aloft: false, down: false, furious: false, round: 0, burst: false, bursting: false, embers: undefined, bulk: undefined, mold: undefined, intent: null, feedUntil: undefined, angered: false, ruling: undefined });
        m.model.setBare?.(false);
        this.clearCountryBoss(m);
        this.clearBackstageBoss(m);
        this.showMold(m);
        m.model.hurt(1);
        if (!m.move) m.model.group.position.copy(this.cellToWorld(m.i, m.j)); // it may have been up on the ceiling
        for (const o of this.monsters) if (o.type.lid && !o.dead) this.setLid(o, !!o.type.lit);
        if (!this.net) this.showWaterChanges(this.waters.refill(this.arenaWater())); // online the server says so ('surface')
        this.crumble();
        if (BOSSES[m.type.key].hide) this.coverUp(m);
        this.log(`${BOSSES[m.type.key].title} gives up the chase, heals, and goes back to sleep.`);
    },

    // The boss raises its weapon over `squares`: they glow until the blow lands.
    bossSlam(m, squares) {
        const slam = twistedSlam(m);
        m.model.attack(slam.windup);
        m.intent = { what: 'slam', until: this.time + slam.windup };
        this.focusOn(m);
        this.audio.play('windup');
        const spots = squares.map(({ i, j }) => this.cellToWorld(i, j));
        this.addEffect(createDangerSquares(spots, SQUARE_SIZE, slam.windup));
        this.schedule(slam.windup, () => {
            if (m.dead || m.down) return;
            m.openUntil = this.time + slam.recover;
            if (m.model.group.visible) this.audio.play('explosion');
            for (const at of spots) this.addEffect(createSparks(at.clone().add(new THREE.Vector3(0, 0.2, 0))));
            if (!this.net) this.settleSlam(m, slam, squares);
        });
    },

    settleSlam(m, slam, squares) {
        if (this.dead) return;
        if (!squares.some(({ i, j }) => i === this.cell.i && j === this.cell.j)) {
            return this.log(`The ${m.type.name}'s slam hits bare stone. Strike while it recovers!`, 'good');
        }
        this.bigHit(m, slam, 'slam');
    },

    // Help arrives. The browser numbers it here in single player; online the server sends it ('spawned').
    bossCalls(m, squares, gone) {
        m.called = true;
        this.showBossCall(m, gone);
        this.helpArrives(callsOf(m).type, squares);
    },

    helpArrives(type, squares) {
        const { maxHp } = scaleMonsterType(monsterType(type), this.depth);
        for (const { i, j } of squares) this.monsterArrives({ id: Math.max(-1, ...this.monsters.map((o) => o.id)) + 1, type, hp: maxHp, i, j, awake: true });
        this.updateHud();
    },

    // `gone`: chests that were never chests. The help stands up where they lay.
    showBossCall(m, gone = []) {
        this.clearProps((o) => gone.includes(o.id));
        this.audio.play('trollRoar');
        this.log(callsOf(m).words, 'bad');
    },

    clearProps(isWanted = () => true) {
        for (const o of this.monsters) {
            if (!o.type.prop || !isWanted(o) || !o.model.group.parent) continue;
            o.dead = true;
            this.levelGroup.remove(o.model.group);
        }
    },

    // The boss lines up a charge over `squares`. When it lets go it runs until something stops it.
    bossCharge(m, dir, squares, bounced) {
        const { charge } = BOSSES[m.type.key];
        const windup = bounced ? charge.bounceWindup : charge.windup;
        m.model.attack(windup);
        m.intent = { what: 'charge', until: this.time + windup };
        this.focusOn(m);
        this.audio.play('windup');
        this.addEffect(createDangerSquares(squares.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE, windup));
        if (!this.net) this.schedule(windup, () => !m.dead && this.settleCharge(m, dir, bounced));
    },

    settleCharge(m, dir, bounced) {
        const heroes = this.dead ? [] : [this.cell];
        const solid = (i, j) => this.isMerchant(i, j) || this.isSafe(i, j) || this.monsters.some((o) => !o.dead && o !== m && o.i === i && o.j === j);
        const result = runCharge(m, { dir, bounced }, heroes, this.dungeon, solid, this.time, footing(m, this.waters, this.time));
        if (result.slips) boardOver(m, m.i, m.j);
        this.showCharge(m, result);
        if (result.hit) this.bigHit(m, BOSSES[m.type.key].charge, 'charge');
    },

    // The run itself, and how it ended (runCharge's result; online the server sends it).
    showCharge(m, { crash, steps, bounces, slips }) {
        const { charge } = BOSSES[m.type.key];
        const seconds = Math.max(0.05, steps * charge.stepSeconds);
        if (steps) m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(m.i, m.j), t: 0, seconds };
        if (slips) this.showSlip(m, seconds, charge.slip.stun);
        if (!crash || !charge.crash) return; // some look where they are going
        this.schedule(seconds, () => {
            if (m.dead) return;
            m.model.hurt(m.hp / m.type.maxHp);
            if (m.model.group.visible) this.audio.play('explosion');
            this.addEffect(createSparks(this.cellToWorld(m.i, m.j).add(new THREE.Vector3(0, 0.8, 0))));
            if (bounces) return this.log(`The ${m.type.name} bounces off and comes around again!`, 'bad');
            m.openUntil = this.time + charge.stun;
            this.log(`The ${m.type.name} runs headlong into something solid and reels. Hit it now!`, 'good');
        });
    },

    // Old Rime ran onto the ice.
    showSlip(m, seconds, stun) {
        this.schedule(seconds, () => {
            if (m.dead) return;
            m.model.hurt(m.hp / m.type.maxHp);
            m.openUntil = m.softUntil = this.time + stun;
            if (m.model.group.visible) this.audio.play('dodge');
            this.addEffect(createSparks(this.cellToWorld(m.i, m.j).add(new THREE.Vector3(0, 0.3, 0))));
            if (BOSSES[m.type.key].charge.slip.falls) m.stuckUntil = m.openUntil;
            if (m.stuckUntil) return this.log('The floor it cracked gives way under it, and it is stuck up to the shoulders. Hit it now!', 'good');
            this.log(`${BOSSES[m.type.key].title}'s legs go four different ways on the ice. She is wide open. Hit her now!`, 'good');
        });
    },

    // ---- The Sexton's coffins, and the Blockage's levers (which work just like them) ----

    // An open coffin a hero could shut (or a lever they could pull) from here: the one in front of them first.
    coffinInReach() {
        const [di, dj] = this.facingDir;
        const near = this.monsters.filter((o) => o.type.lid && !o.dead && isReady(o, this.time) && canReach(this.dungeon, this.cell, o));
        return near.find((o) => o.i === this.cell.i + di && o.j === this.cell.j + dj) ?? near[0] ?? null;
    },

    shutCoffin(coffin) {
        if (this.time < this.stunnedUntil || (coffin.type.cage && this.me.meat)) return;
        this.face(coffin.i - this.cell.i, coffin.j - this.cell.j);
        if (this.net) return this.net.sendNow({ t: 'lid', id: coffin.id });
        this.coffinShut(coffin);
    },

    // A lid went down, or a lever, by E or by a blow. `mine`: it was us (always, in single player).
    coffinShut(coffin, mine = !this.net) {
        if (!isReady(coffin, this.time) || (mine && coffin.type.cage && this.me.meat)) return;
        this.setLid(coffin, true);
        if (coffin.type.cage) return this.meatTaken(coffin, mine);
        if (coffin.type.lever) return this.leverPulled(coffin);
        if (coffin.type.lit) return this.candleLit(coffin);
        if (coffin.type.shelf) return this.shelfSearched(coffin);
        if (coffin.type.turnsBelts) return this.beltsTurned(coffin);
        if (coffin.type.forge) return this.forgeLit(coffin);
        if (coffin.type.vent) return this.ventPlugged(coffin);
        if (coffin.type.food) return this.crumbsTaken(coffin);
        if (coffin.type.root) return this.rootCut(coffin);
        if (coffin.model.group.visible) this.audio.play('door');
        const open = this.monsters.filter((o) => o.type.lid && !o.dead && !o.shut).length;
        this.log(open ? `The lid slams shut. ${open} coffin${open > 1 ? 's' : ''} still open.` : 'The last lid slams shut. Now there is only the Sexton.', 'good');
    },

    candleLit(candle) {
        if (candle.model.group.visible) this.audio.play('flame');
        this.log('The candles catch. The dark draws back from them.', 'good');
    },

    // A bookcase searched: with luck, one of the books that hold the Professor's soul.
    shelfSearched(shelf) {
        if (shelf.model.group.visible) this.audio.play('door');
        if (!shelf.book) return this.log('You pull the books out one by one. Footnotes, all of it.');
        const left = booksLeft(this.monsters).length;
        this.addEffect(createSparks(this.cellToWorld(shelf.i, shelf.j).add(new THREE.Vector3(0, 1.2, 0))));
        this.audio.play('flame');
        this.log(left ? `One of these books is breathing. You burn it, and the Professor screams. ${left} to go.` : 'You burn the last book that held his soul. The Professor is only as alive as anyone else now!', 'good');
        const fallen = this.net ? null : this.monsters.find((m) => m.down && !m.dead && BOSSES[m.type.key].soul); // online the server says so ('died')
        if (fallen) this.killMonster(fallen, 'There is nothing left for him to get up with.', 'weapon', false);
    },

    // ---- The Foreman's belts ----

    beltsTurned(lever) {
        const boss = this.monsters.find((m) => BOSSES[m.type.key]?.belts && !m.dead);
        if (lever.model.group.visible) this.audio.play('unlock');
        if (!boss) return;
        const riding = turnBelts(boss, this.plan.belts, BOSSES[boss.type.key].belts.feeds, this.time);
        this.log(riding ? 'The belts jerk around and take his feet out from under him. In he goes!' : 'The belts grind to a halt and start toward the furnace.', riding ? 'good' : '');
    },

    bossTurnsBelts(m) {
        m.feedUntil = this.time + BOSSES[m.type.key].belts.shift;
        this.audio.play('windup');
        this.log('The Foreman throws a switch. The belts run toward the furnace. Get off them!', 'bad');
    },

    // Monsters carried a square by the belts (`moves`: [[id, i, j], ...]), or the boss, by the furnace's mouth.
    beltsShift(m, moves, burnt) {
        const { belts } = BOSSES[m.type.key];
        for (const [id, i, j] of moves) {
            const rider = this.monsterById(id);
            if (!rider || rider.dead) continue;
            Object.assign(rider, { i, j });
            rider.move = { from: rider.model.group.position.clone(), to: this.cellToWorld(i, j), t: 0, seconds: m.angered ? belts.angryStep : belts.step };
        }
        if (!burnt) return;
        m.openUntil = this.time + belts.stun;
        Object.assign(m, { riding: false, feedUntil: undefined });
        m.model.hurt(m.hp / m.type.maxHp);
        this.audio.play('explosion');
        this.addEffect(createSparks(this.cellToWorld(m.i, m.j).add(new THREE.Vector3(0, 0.8, 0))));
        this.log('The furnace swallows the Foreman, thinks better of it, and spits him out. Hit him now!', 'good');
    },

    // The belts carried the hero to (i, j). `burner`: the boss whose furnace they went into.
    carriedAlong(i, j, burner) {
        this.cell = { i, j };
        this.move = { from: this.player.position.clone(), to: this.cellToWorld(i, j), t: 0, seconds: 0.25 };
        this.collectItemsAt(i, j);
        this.revealAround(i, j);
        this.refreshView();
        if (!burner) return;
        this.audio.play('flame');
        this.log('The belt feeds you to the furnace. It does not care for the taste!', 'bad');
        if (!this.net) this.scald(burner, BOSSES[burner.type.key].belts.share, 'furnace');
    },

    // Heat from a boss's room rather than a blow: there is nothing to parry.
    scald(m, share, what) {
        this.damagePlayer(slamDamage({ share, least: 1 }, this.hero), { name: `${m.type.name}'s ${what}` }, null);
    },

    // ---- The Unfinished's forges and Bertha's vents ----

    forgeLit(forge) {
        if (forge.model.group.visible) this.audio.play('flame');
        this.log('The forge roars up. Hold the statue beside it: hot iron is soft iron!', 'good');
    },

    ventPlugged(vent) {
        if (vent.model.group.visible) this.audio.play('clank');
        const left = this.monsters.filter((o) => o.type.vent && !o.dead && !o.shut).length;
        this.log(left ? `You hammer the plug home. Bertha rattles. ${left} vent${left > 1 ? 's' : ''} to go.` : 'The last vent is plugged. She is whistling. RUN!', left ? 'good' : 'bad');
    },

    // Squares that glow until molten metal, steam or Bertha's own shell lands on them.
    bossMarks(m, what, squares) {
        const attack = BOSSES[m.type.key][what];
        const spots = squares.map(({ i, j }) => this.cellToWorld(i, j));
        this.addEffect(createDangerSquares(spots, SQUARE_SIZE, attack.windup));
        if (what !== 'steam') {
            m.intent = { what, until: this.time + attack.windup };
            m.model.attack(attack.windup);
            this.focusOn(m);
            this.audio.play('windup');
        }
        if (what === 'blast') m.bursting = true;
        if (what === 'stare') {
            Object.assign(m, { gaze: undefined, staring: true });
            this.log('The Eye opens wide. It is about to look everywhere at once. Get behind the scenery!', 'bad');
        }
        this.schedule(attack.windup, () => {
            if (m.dead || !m.awake) return;
            if (!this.net) settleMarked(m, what, squares, this.time);
            if (!this.net && what === 'stomp') crackFloor(m, squares, this.time);
            this.showMarked(m, what, spots);
            if (this.net || this.dead || !squares.some(({ i, j }) => i === this.cell.i && j === this.cell.j)) return;
            if (PARRIED.includes(what)) this.bigHit(m, attack, { hurl: 'molten metal', shards: 'broken glass', squeal: 'megaphone' }[what] ?? what);
            else this.scald(m, attack.share, what);
        });
    },

    showMarked(m, what, spots) {
        const attack = BOSSES[m.type.key][what];
        const seen = m.model.group.visible;
        if (what === 'steam') return this.addEffect(createSteamBlast(spots));
        if (seen) this.audio.play('explosion');
        if (what === 'stare' || what === 'stomp' || what === 'squeal') return this.showBackstageMark(m, what, spots);
        if (what === 'spores') {
            if (!this.net) this.showMold(m); // online the server says where it took ('mold')
            return this.addEffect(createSteamBlast(spots, 1.4, 0xd8c040));
        }
        if (what === 'shards') {
            for (const at of spots) this.addEffect(createHitSpray(at.clone().add(new THREE.Vector3(0, 1.2, 0)), at.y, { kind: 'chips', colors: [0xe8f4ff, 0xa8c8e8, 0x6888b0] }, new THREE.Vector3(0, 0, 0.01), 14));
            return;
        }
        if (what === 'hurl') return this.addEffect(createEmbers(spots, SQUARE_SIZE, attack.burns));
        this.addEffect(createSteamBlast(spots));
        this.showBurst(m);
        this.addEffect(createSparks(m.model.group.position.clone().add(new THREE.Vector3(0, 1, 0))));
        m.openUntil = this.time + attack.stun;
        m.model.hurt(m.hp / m.type.maxHp);
        this.log('Her shell goes off like a bomb! What is left of her is quick, and soft all over. Hit her!', 'good');
    },

    showBurst(m) {
        Object.assign(m, { burst: true, bursting: false });
        m.model.setBare?.(true);
    },

    // ---- Queen Quota's crumbs ----

    crumbsTaken(pile) {
        if (pile.model.group.visible) this.audio.play('pickup');
        const left = this.monsters.filter((o) => o.type.food && !o.dead && !o.shut).length;
        this.log(left ? `You sweep up the crumbs before the workers can. ${left} pile${left > 1 ? 's' : ''} to go.` : 'That was the last of the crumbs. The workers put down their quotas and look at you.', 'good');
    },

    setLaden(m, laden) {
        m.laden = laden;
        m.model.setLaden?.(laden);
    },

    // She had a meal: a crumb from a worker, or a whole pile.
    bossFed(m, by) {
        if (by?.type.food) {
            this.setLid(by, true);
            this.log('Queen Quota eats a whole pile of crumbs in one bite, and swells up!', 'bad');
        } else if (by) {
            this.setLaden(by, false);
            this.log('A worker feeds the queen. She grows. Take the crumbs away from them!', 'bad');
        }
        m.model.hurt(m.hp / m.type.maxHp);
        if (m.model.group.visible) this.audio.play('hitSlime');
    },

    bossThinner(m) {
        this.log(bulkOf(m) ? 'Nobody has fed the queen for a while. She shrinks!' : 'Queen Quota is starving. Every blow tells now!', 'good');
    },

    // ---- Mother Mildew's roots and mold ----

    rootCut(root) {
        const boss = this.monsters.find((m) => BOSSES[m.type.key]?.roots && !m.dead);
        if (root.model.group.visible) this.audio.play('hitSlime');
        if (boss && !this.net) { // online the server says what it cost her ('health')
            cutRoot(boss);
            boss.model.hurt(boss.hp / boss.type.maxHp);
        }
        const left = this.monsters.filter((o) => o.type.root && !o.dead && !o.shut).length;
        this.log(left ? `The root comes apart, and the whole room flinches. ${left} to go.` : 'The last root is cut. She has nothing to close her wounds with now. Hit her!', 'good');
    },

    // Draws the mold as it is now.
    showMold(m) {
        const squares = m.mold ?? [];
        if (!squares.length && !m.moldModel) return;
        if (!m.moldModel || m.moldModel.parent !== this.levelGroup) this.levelGroup.add((m.moldModel = createMoldPatches(SQUARE_SIZE)));
        m.moldModel.show(squares.map((square) => this.cellToWorld(...square.split(',').map(Number))));
    },

    scrubMold(m, i, j) {
        if (!clearMold(m, i, j)) return false;
        this.showMold(m);
        if (this.isVisible(i, j)) this.audio.play('hitSlime');
        return true;
    },

    // ---- Buttercup's horn ----

    bossGlares(m, warn, holds) {
        m.intent = { what: 'glare', until: this.time + warn + holds };
        this.focusOn(m);
        this.audio.play('windup');
        this.addEffect(createHornGlow(m.model.group, warn, warn + holds, () => m.dead || m.intent?.what !== 'glare'));
        this.log('Her horn lights up. STAND STILL! (You can still swing.)', 'bad');
    },

    // She runs straight to where she is now: at someone who moved, or up to someone who didn't.
    bossRuns(m) {
        const to = this.cellToWorld(m.i, m.j);
        m.intent = null;
        m.move = { from: m.model.group.position.clone(), to, t: 0, seconds: BOSSES[m.type.key].glare.runs };
        const at = this.cell;
        if (Math.abs(at.i - m.i) + Math.abs(at.j - m.j) === 1) m.facing = Math.atan2(at.i - m.i, at.j - m.j);
    },

    bossGallops(m, atMe) {
        const { glare } = BOSSES[m.type.key];
        this.bossRuns(m);
        m.model.attack(glare.runs);
        this.audio.play('trollRoar');
        this.log(atMe ? 'You moved. She saw.' : 'Somebody moved. She saw.', 'bad');
        if (!this.net) this.schedule(glare.runs, () => !m.dead && !this.dead && this.bigHit(m, glare, 'horn'));
    },

    bossNuzzles(m) {
        const { glare } = BOSSES[m.type.key];
        this.bossRuns(m);
        m.openUntil = this.time + glare.runs + glare.calm;
        this.log('The light goes out. She trots up and puts her head down, as if she remembered something. Strike now!', 'good');
    },

    leverPulled(lever) {
        const left = this.monsters.filter((o) => o.type.lever && !o.dead && !o.shut).length;
        if (!this.net) this.showWaterChanges(this.drainPool(left)); // online the server says so ('surface')
        if (lever.model.group.visible) this.audio.play('unlock');
        this.audio.play('splash');
        this.log(left ? `The lever clunks down and some of the water gurgles away. ${left} to go.` : 'The last of the water gurgles away. The Blockage has nowhere left to soak!', 'good');
    },

    // Lets out one lever's share of the pool, with `left` levers still up. Returns the changes.
    drainPool(left) {
        return this.waters.drain(drainSquares(this.waters, (i, j) => this.inArena(i, j), this.plan.bossPost, left), this.time);
    },

    arenaWater() {
        return [...this.waters.squares].map((k) => k.split(',').map(Number)).filter(([i, j]) => this.inArena(i, j));
    },

    // A saved floor: the levers that were down have let their water out.
    restoreDrains() {
        const levers = this.monsters.filter((o) => o.type.lever);
        const pulled = levers.filter((o) => o.shut).length;
        for (let n = 1; n <= pulled; n++) for (const [i, j] of this.drainPool(levers.length - n)) this.showSurface(i, j, 'dry');
    },

    coffinOpened(coffin) {
        this.setLid(coffin, false);
        if (coffin.type.lit) {
            this.audio.play('swing');
            return this.log('A candle stand goes out. Light it again (E)!', 'bad');
        }
        if (coffin.type.cage) return; // fresh meat on the hook speaks for itself
        if (coffin.type.turnsBelts) {
            coffin.coldUntil = this.time + BOSSES.foreman.belts.rest;
            const boss = this.monsters.find((m) => BOSSES[m.type.key]?.belts);
            if (boss) boss.feedUntil = undefined;
            this.audio.play('unlock');
            return this.log('The lever springs back up, and the belts run away from the furnace again.');
        }
        if (coffin.type.forge) {
            coffin.coldUntil = this.time + BOSSES.unfinished.forge.cools;
            this.audio.play('swing');
            return this.log('That forge has burned out. Lead it to another one!', 'bad');
        }
        this.audio.play('unlock');
        this.log('The lid comes off. Something inside sits up.', 'bad');
    },

    setLid(coffin, shut) {
        coffin.shut = shut;
        coffin.model.setLid?.(shut);
    },

    bossPries(m) {
        const { pry } = BOSSES[m.type.key].coffins;
        m.openUntil = this.time + pry;
        m.intent = { what: 'pry', until: this.time + pry };
        m.model.attack(pry);
        this.log(`${BOSSES[m.type.key].title} bends down to pry a coffin open. His back is turned!`, 'good');
    },

    // What came out of the coffins falls apart when its master dies or gives up.
    crumble() {
        for (const o of this.monsters) {
            if (!o.type.fleeting || o.fell) continue;
            o.dead = o.fell = true; // the rules may have marked it dead already
            o.model.die();
        }
    },

    // ---- The Widow's webs and drops ----

    showWebs(squares = []) {
        for (const square of squares) {
            if (this.webModels.has(square)) continue;
            const [i, j] = square.split(',').map(Number);
            const web = createWeb(SQUARE_SIZE);
            web.position.copy(this.cellToWorld(i, j));
            web.rotation.y = ((i * 7 + j * 3) % 4) * (Math.PI / 2);
            this.levelGroup.add(web);
            this.webModels.set(square, web);
        }
    },

    websSpun(squares) {
        const added = squares.map(({ i, j }) => cellKey(i, j));
        this.plan.webs = [...new Set([...(this.plan.webs ?? []), ...added])];
        this.showWebs(added);
        this.log('Sticky threads drift down across the floor. Cut them (Space) or walk around.', 'bad');
    },

    /** Takes down the webs on `squares` ('i,j'). Returns whether there were any. */
    clearWebs(squares = [...(this.plan.webs ?? [])]) {
        const gone = squares.filter((square) => this.plan.webs?.includes(square));
        for (const square of gone) {
            this.levelGroup.remove(this.webModels.get(square));
            this.webModels.delete(square);
        }
        if (gone.length) this.plan.webs = this.plan.webs.filter((square) => !gone.includes(square));
        return gone.length > 0;
    },

    // The hero walked into one: it holds them until it gives, or until they swing.
    stepIntoWeb() {
        if (!this.clearWebs([cellKey(this.cell.i, this.cell.j)])) return;
        if (!snag(this.me, this.time)) return this.log('Your potion of free action slides you right through the web.', 'good');
        this.audio.play('snap');
        this.log('A web holds your feet! Swing (Space) to cut yourself free.', 'bad');
    },

    cutFreeOfWeb() {
        if (cutFree(this.me, this.time)) this.log('You cut yourself free of the web.', 'good');
    },

    // A blow or a flame on an empty square takes the web, or the mold, there with it.
    destroyWeb(i, j) {
        const moldy = !this.net && this.monsters.find((m) => m.mold && !m.dead);
        if (moldy && this.scrubMold(moldy, i, j)) return;
        if (this.net || !this.clearWebs([cellKey(i, j)])) return; // online the server says so ('webs')
        this.audio.play('swing');
        this.log('The web comes apart.');
    },

    bossClimbs(m) {
        const from = m.model.group.position.clone();
        Object.assign(m, ALOFT, { aloft: true, intent: null });
        m.move = { from, to: from.clone().add(new THREE.Vector3(0, CLIMB_HEIGHT, 0)), t: 0, seconds: 0.6 };
        this.audio.play('dodge');
        this.log(`${BOSSES[m.type.key].title} runs up the wall and out of the light. Watch the floor!`, 'bad');
    },

    bossDrops(m, squares) {
        const { climb } = BOSSES[m.type.key];
        this.audio.play('windup');
        m.intent = { what: 'drop', until: this.time + climb.windup };
        this.addEffect(createDangerSquares(squares.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE, climb.windup));
        if (!this.net) this.schedule(climb.windup, () => !m.dead && m.aloft && this.settleDrop(m, squares));
    },

    settleDrop(m, squares) {
        const heroes = this.dead ? [] : [this.cell];
        const blocked = (i, j) => heroes.some((h) => h.i === i && h.j === j) || !this.inArena(i, j) || this.isMerchant(i, j) || !!this.monsterAt(i, j);
        const { hits, again } = landDrop(m, squares, heroes, this.dungeon, blocked, this.time);
        this.showDrop(m, squares, again);
        if (hits.length) this.bigHit(m, BOSSES[m.type.key].climb, 'drop');
    },

    // She lands (m.i and m.j are her new place), or bounces straight back up for another go.
    showDrop(m, squares, again) {
        const { climb } = BOSSES[m.type.key];
        const down = this.cellToWorld(...(again ? [squares[0].i, squares[0].j] : [m.i, m.j]));
        const up = down.clone().add(new THREE.Vector3(0, CLIMB_HEIGHT, 0));
        m.aloft = again;
        m.move = again ? { from: down, to: up, t: 0, seconds: 0.4 } : { from: up, to: down, t: 0, seconds: 0.12 };
        for (const { i, j } of squares) this.addEffect(createSparks(this.cellToWorld(i, j).add(new THREE.Vector3(0, 0.2, 0))));
        this.audio.play('explosion');
        if (again) return this.log(`${BOSSES[m.type.key].title} springs straight back up. Again!`, 'bad');
        m.openUntil = this.time + climb.recover;
        this.log(`${BOSSES[m.type.key].title} is on the ground, legs everywhere. Strike now!`, 'good');
    },

    // ---- Old Rime's frost and Hrungk's floods ----

    bossFrost(m, squares) {
        const { frost } = BOSSES[m.type.key];
        m.model.attack(frost.windup);
        m.intent = { what: 'frost', until: this.time + frost.windup };
        this.audio.play('windup');
        this.addEffect(createDangerSquares(squares.map(({ i, j }) => this.waterSurface(i, j)), SQUARE_SIZE, frost.windup));
        if (!this.net) this.schedule(frost.windup, () => !m.dead && this.settleFrost(m, squares));
    },

    settleFrost(m, squares) {
        const frozen = this.waters.freeze(squares.map(({ i, j }) => [i, j]), this.time);
        this.showWaterChanges(frozen);
        if (this.dead || !frozen.some(([i, j]) => i === this.cell.i && j === this.cell.j)) return;
        if (!this.bigHit(m, BOSSES[m.type.key].frost, 'frost') || this.dead) return;
        this.achieve('iceSkater');
        this.paralyze(FROZEN_FEET_SECONDS, 'The water freezes around your boots!');
    },

    // One of a boss's marked attacks lands on you, unless you parry it. Returns whether it hurt.
    bigHit(m, attack, what) {
        if (isParrying(this.me, this.time)) {
            parried(this.me, m, this.time);
            this.showParry(m);
            return false;
        }
        this.damagePlayer(slamDamage(attack, this.hero), { name: `${m.type.name}'s ${what}` }, null);
        return true;
    },

    bossFlood(m, squares) {
        const { flood } = BOSSES[m.type.key];
        this.audio.play('drip');
        this.audio.play('windup');
        this.log('Water roars in the pipes. Get up on the platform!', 'bad');
        m.floodsAt = this.time + flood.windup;
        this.addEffect(createDangerSquares(squares.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE, flood.windup));
        if (!this.net) this.schedule(flood.windup, () => !m.dead && m.awake && this.settleFlood(m, squares));
    },

    settleFlood(m, squares) {
        this.showFlood(m, squares);
        if (!this.dead && squares.some(({ i, j }) => i === this.cell.i && j === this.cell.j)) this.bigHit(m, BOSSES[m.type.key].flood, 'flood');
    },

    // The water comes in and stands for a while.
    showFlood(m, squares) {
        const { stands } = BOSSES[m.type.key].flood;
        this.drawFlood(squares, stands);
        this.audio.play('splash');
        this.audio.play('explosion');
        const soaked = squares.some(({ i, j }) => i === m.i && j === m.j);
        this.log(soaked ? `The flood soaks ${BOSSES[m.type.key].title}. His wounds stop closing until he dries!` : `The flood misses ${BOSSES[m.type.key].title}, high and dry. Get him down into the water!`, soaked ? 'good' : 'bad');
    },

    drawFlood(squares, seconds) {
        this.waters.flood(squares.map(({ i, j }) => [i, j]), seconds, this.time);
        this.addEffect(createFlood(squares.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE, seconds));
    },

    // ---- The Vicar, the Professor and the Showrunner ----

    bossSnuffs(m) {
        const { windup } = BOSSES[m.type.key].snuff;
        m.model.attack(windup);
        m.intent = { what: 'snuff', until: this.time + windup };
        this.audio.play('windup');
    },

    // Gone from where it was: over the room as a bat, or simply somewhere else.
    bossFlits(m) {
        const { to, words } = BOSSES[m.type.key].flit;
        const from = m.model.group.position.clone();
        const there = this.cellToWorld(m.i, m.j);
        m.intent = null;
        this.audio.play('dodge');
        this.log(words, 'bad');
        if (to === 'dark') {
            m.move = { from, to: there, t: 0, seconds: FLIGHT_SECONDS };
            const bat = createMonsterModel(BAT, FLIGHT_SECONDS);
            this.addEffect(createFlight(bat, from, there, FLIGHT_SECONDS, this.camera));
            m.batUntil = this.time + FLIGHT_SECONDS;
            return;
        }
        m.move = null;
        m.model.group.position.copy(there);
        for (const at of [from, there]) this.addEffect(createSparks(at.clone().add(new THREE.Vector3(0, 1, 0))));
    },

    // The line glows, and then the bolt is there all at once.
    bossBolt(m, squares) {
        const { bolt } = BOSSES[m.type.key];
        m.model.attack(bolt.windup);
        m.intent = { what: 'bolt', until: this.time + bolt.windup };
        this.focusOn(m);
        this.audio.play('windup');
        const spots = squares.map(({ i, j }) => this.cellToWorld(i, j));
        this.addEffect(createDangerSquares(spots, SQUARE_SIZE, bolt.windup));
        this.schedule(bolt.windup, () => {
            if (m.dead || m.down) return;
            const high = new THREE.Vector3(0, 1.1, 0);
            this.addEffect(createFlameJet(m.model.group.position.clone().add(high), spots.at(-1).clone().add(high), 0.5, { element: 'cold' }));
            if (m.model.group.visible) this.audio.play('flame');
            if (!this.net && !this.dead && squares.some(({ i, j }) => i === this.cell.i && j === this.cell.j)) this.bigHit(m, bolt, 'frost bolt');
        });
    },

    bossRound(m, round) {
        m.round = round;
        m.intent = null;
        const { title, rounds } = BOSSES[m.type.key];
        this.audio.play('trollRoar');
        this.showToast(`${title} · Round ${round + 1}`, rounds[round].words);
        this.log(rounds[round].words, 'announce');
    },

    bossAngered(m) {
        m.angered = true;
        this.audio.play('trollRoar');
        this.log(BOSSES[m.type.key].anger, 'bad');
    },

    // ---- Lord and Lady Linen ----

    bossFell(m) {
        const partner = partnerOf(m, this.monsters);
        Object.assign(m, { down: true, hp: 0, intent: null, furious: false });
        m.model.hurt(0);
        this.audio.play('skeletonDie');
        if (BOSSES[m.type.key].soul) return this.log(`${BOSSES[m.type.key].title} falls, but his soul is still on the shelves. Find it before he gets up in ${BOSSES[m.type.key].raise.after} seconds!`, 'announce');
        this.log(`${BOSSES[m.type.key].title} falls in a heap of linen. ${BOSSES[partner?.type.key]?.title ?? 'The other'} will raise the dead in ${BOSSES[m.type.key].raise.after} seconds unless you finish them both!`, 'announce');
    },

    bossRises(m) {
        m.down = false;
        m.hp = Math.round(m.type.maxHp * BOSSES[m.type.key].raise.share);
        m.model.hurt(m.hp / m.type.maxHp);
        this.audio.play('trollRoar');
        if (BOSSES[m.type.key].soul) return this.log(`${BOSSES[m.type.key].title} gets up and straightens his robe. He has tenure. Burn his books!`, 'bad');
        this.log(`The bandages wind themselves up again. ${BOSSES[m.type.key].title} is back!`, 'bad');
    },

    bossFury(m, furious) {
        m.furious = furious;
        const partner = partnerOf(m, this.monsters);
        if (!partner) return;
        const [mine, theirs] = [m, partner].map((o) => BOSSES[o.type.key].title);
        if (furious) this.log(`${mine} sees the state of ${theirs} and flies into a rage. Even them up!`, 'bad');
        else this.log(`${mine} calms down a little.`);
    },

    // Whether a blow at `m` is no blow at all: it sees to a coffin, a lever, a candle or a bookcase,
    // or lands on a boss that is down.
    blowWasted(m) {
        if (m.type.lid) this.coffinShut(m);
        else if (m.down && BOSSES[m.type.key].soul) this.log(`${BOSSES[m.type.key].title} can't die while his soul is on the shelves. Search the glowing bookcases!`);
        else if (m.down) this.log(`${BOSSES[m.type.key].title} is only a heap of linen for now. Go for the other one!`);
        return !!m.type.lid || !!m.down || !!m.aloft;
    },

    // A boss that hides among chests: out of hiding by itself, found by a blow, and hidden again.
    bossEmerges(m) {
        this.uncover(m);
        this.audio.play('trollRoar');
        this.log(`One of the chests was ${BOSSES[m.type.key].title} all along!`, 'bad');
    },

    bossFound(m) {
        const extra = ambush(m, this.time);
        this.showBossFound(m);
        return extra;
    },

    showBossFound(m) {
        this.uncover(m);
        m.openUntil = this.time + BOSSES[m.type.key].hide.open;
        this.audio.play('critical');
        this.log(`Found her! ${BOSSES[m.type.key].title} never saw it coming.`, 'good');
    },

    uncover(m) {
        m.hidden = false;
        m.model.setRevealed?.(true);
        m.model.group.scale.set(1, 1, 1);
        m.model.hurt(m.hp / m.type.maxHp);
    },

    // It lies down as a chest: no teeth, and no health bar to give it away.
    coverUp(m) {
        m.hidden = true;
        m.intent = null;
        m.model.setRevealed?.(false);
        m.model.hurt(1);
    },

    bossHides(m, moves) {
        this.coverUp(m);
        for (const [id, i, j] of moves) {
            const chest = this.monsterById(id);
            if (!chest || chest.dead) continue;
            Object.assign(chest, { i, j, move: null, facing: (Math.floor(Math.random() * 4) * Math.PI) / 2 });
            chest.model.group.position.copy(this.cellToWorld(i, j));
        }
        this.audio.play('dodge');
        this.log(`The torches gutter. When they catch again, ${BOSSES[m.type.key].title} is gone and the chests have moved.`, 'bad');
    },

    // What gives the boss's room its life: the hiding boss breathes, and its audience jumps about.
    animateBossRoom(m) {
        if (m.aloft) m.model.group.visible = m.move !== null; // seen only on its way up
        if (this.time < (m.batUntil ?? 0)) m.model.group.visible = false;
        if (m.intent?.what === 'glare' && this.inArena(this.cell.i, this.cell.j)) m.model.group.visible = true; // by the light of her own horn
        if (BOSSES[m.type.key]?.dark) this.shroud(m);
        if (BOSSES[m.type.key]?.hard) {
            if (this.net && !BOSSES[m.type.key].megaphone) m.hard = isHard(m, this.monsters, this.time); // the server doesn't say, but anyone can see it
            m.glow = (m.glow ?? 0) + ((m.awake && !m.hard && !m.burst ? 1 : 0) - (m.glow ?? 0)) * 0.12;
            m.model.setHeat?.(m.glow > 0.01 ? m.glow * (0.85 + 0.15 * Math.sin(this.time * 6)) : 0);
        }
        if (BOSSES[m.type.key]?.belts) this.runBeltModels(m);
        this.animateCountryBoss(m);
        this.animateBackstageBoss(m);
        if (BOSSES[m.type.key]?.raise) {
            const { scale } = m.model.group;
            scale.y += ((m.down ? 0.18 : 1) - scale.y) * 0.15; // a heap of linen, or getting up from one
        }
        const { shrinks } = BOSSES[m.type.key] ?? {};
        if (shrinks) {
            const { scale } = m.model.group;
            scale.setScalar(scale.x + ((m.called ? shrinks : 1) - scale.x) * 0.1);
        }
        if (BOSSES[m.type.key]?.larder) {
            const { scale } = m.model.group; // as big as her last meals
            scale.setScalar(scale.x + (0.7 + 0.11 * bulkOf(m) - scale.x) * 0.1);
        }
        if (m.mold?.length && !m.moldModel) this.showMold(m); // from a save, or already there when we came
        if (m.hidden) m.model.group.scale.y = 1 + 0.07 * Math.sin(this.time * 3);
        else if (m.watching && !m.awake) m.model.group.position.y = this.monsters.some((o) => o.entered && !o.dead) ? Math.abs(Math.sin(this.time * 6 + m.id)) * 0.3 : 0;
        else if (m.watching && !m.move) m.model.group.position.y = 0;
    },

    // The darkness around a boss that thrives in it, while no candle reaches it.
    shroud(m) {
        if (this.net) m.inDark = m.awake && inTheDark(m, this.monsters); // the server doesn't say, but anyone can see it
        m.shroud ??= m.model.group.add(createShroud()).children.at(-1);
        m.shroud.visible = !!m.inDark;
        m.shroud.rotation.y = this.time;
        this.drawGloom(m);
    },

    // The dark on every square of its room no candle reaches, drawn again whenever one goes out or is lit.
    drawGloom(m) {
        const lit = m && movesOf(m).dark && m.entered ? this.monsters.filter((o) => o.type.lit && o.shut && !o.dead).map((o) => o.id).join() : null;
        if (this.gloom?.lit === lit && this.gloom?.level === this.levelGroup) return;
        if (this.gloom?.group) this.gloom.group.parent?.remove(this.gloom.group);
        this.gloom = { lit, level: this.levelGroup, group: null };
        if (lit === null) return;
        const dark = floodSquares(this.dungeon, this.dungeon.rooms[this.plan.bossRoom], (i, j) => this.inArena(i, j), null).filter(({ i, j }) => !inCandlelight(i, j, this.monsters));
        this.gloom.group = createGloom(dark.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE);
        this.levelGroup.add(this.gloom.group);
    },

    // How fast the belts are drawn to run, and which way (+ is toward the furnace).
    runBeltModels(m) {
        const { step, angryStep } = BOSSES[m.type.key].belts;
        const speed = m.entered && !m.dead ? (SQUARE_SIZE / (m.angered ? angryStep : step)) * (this.time < (m.feedUntil ?? 0) ? 1 : -1) : 0;
        for (const belt of this.beltModels) belt.run(speed);
    },

    monsterArrives(state) {
        const arrived = this.spawnMonster(state, state.id);
        arrived.facing = 0;
        this.monsters.push(arrived);
    },

    // The boss is dead, by whoever's hand: the stairs open and the floor's map is yours.
    bossFalls(m) {
        if (m.shroud) m.shroud.visible = false;
        for (const belt of this.beltModels) belt.run(0);
        this.drawGloom(null);
        m.mold = undefined;
        this.showMold(m);
        this.clearCountryBoss(m);
        this.clearBackstageBoss(m);
        this.clearProps();
        this.clearWebs();
        this.crumble();
        if (m.twist) this.achieve('rerun');
        this.thaw();
        const [name, verb] = bossName(m.type);
        this.audio.play('unlock');
        this.log(`${name} ${verb} dead. The stairs are open, and the map ${verb === 'are' ? 'they' : 'it'} carried shows you the whole floor.`, 'good');
        this.revealFloor();
        if (!m.type.warden) return;
        this.log('Something under his coat hums. It is the Off Switch! Take it (E) and climb out to win, or leave it and go deeper.', 'announce');
        if (this.net) return; // the server says where it lies ('items')
        const { i, j } = restingPlace(this.dungeon, m, this.plan.stairs);
        this.addItem(SWITCH, i, j);
    },

    // The prize for having fought it: a Boss Box as good as the boss's rank, and a star.
    takeBossPrize(rank = rankFor(this.depth)) {
        const { hero } = this;
        const box = { type: 'boss', tier: rank };
        (hero.boxes ??= []).push(box);
        (hero.bossStars ??= RANKS.map(() => 0))[rank]++;
        this.audio.play('achievement');
        this.log(`You win a ${boxName(box)} and a ${RANKS[rank].toLowerCase()} boss star. Open the box in a safe room (O).`, 'gold');
        this.updateHud();
    },

    // Marks the whole floor as explored on the map. Rooms you haven't walked into yet are
    // remembered, so exploring them all still counts.
    revealFloor() {
        const { grid, rooms } = this.dungeon;
        this.plan.unvisited ??= rooms.map((_, n) => n).filter((n) => !this.revealed.has(`room:${n}`));
        grid.forEach((column, i) => column.forEach((kind, j) => {
            if (kind !== EMPTY && (kind !== ROOM || this.roomIndex[i][j] >= 0)) this.reveal(this.regionOf(i, j), { quiet: true });
        }));
        this.refreshView();
        this.updateHud();
    },

    // Walking into a room the boss's map had already shown.
    visitRoom(n) {
        const { unvisited } = this.plan;
        const at = unvisited?.indexOf(n) ?? -1;
        if (at < 0) return;
        unvisited.splice(at, 1);
        if (!unvisited.length) this.achieve('explorer');
    },

    // Whether a blow at `m` finds it open, still recovering from its slam.
    bossOpen(m) {
        return isBoss(m.type) && isOpen(m, this.time);
    },
};
