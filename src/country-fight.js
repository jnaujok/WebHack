// The fights of floors 19 to 21 on screen: the Understudy and its spike plates, the Croupier's felt
// and wheel, and the Ringmaster's beasts and their meat. The rules are in country-bosses.js; in the
// shared dungeon the server runs them and these only draw.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { BOSSES, floodSquares } from './bosses.js';
import { FELT, dropMeat, feltColor, shove, spikesUp } from './country-bosses.js';
import { createDangerSquares, createExplosion, createGloom, createSparks } from './effects.js';
import { createFelt, createHaunch, createIce, createSpikePlate } from './props.js';
import { SQUARE_SIZE } from './shared.js';

const MEAT_REACH = 1.9; // metres: how high a hero holds the haunch up

export const countryMethods = {
    // What lies on the floor of such a boss's room, whether it is awake or not.
    createBossFloor() {
        this.spikeModels = new Map((this.plan.spikes ?? []).map((square) => {
            const [i, j] = square.split(',').map(Number);
            const plate = createSpikePlate(SQUARE_SIZE);
            plate.group.position.copy(this.cellToWorld(i, j));
            this.addCellObject(plate.group, [[i, j]], plate.update);
            return [square, plate];
        }));
        this.setStage();
        this.felt = null;
        this.meatModel = null;
        this.haunches = new Map(); // a hero's model group -> the haunch over their head
        this.me.meat = false;
    },

    // What a rerun's twist (reruns.js) does to the room: ice underfoot, or no light to see by.
    setStage() {
        this.stage = null;
        const { slick, rerun, bossRoom } = this.plan;
        const dark = rerun?.twist === 'dark' && !this.plan.showOver;
        if (!slick && !dark) return;
        const spots = slick ? slick.map((k) => k.split(',').map(Number)) : floodSquares(this.dungeon, this.dungeon.rooms[bossRoom], (i, j) => this.inArena(i, j), null).map(({ i, j }) => [i, j]);
        this.stage = spots.map(([i, j]) => {
            const tile = slick ? createIce(SQUARE_SIZE) : createGloom([new THREE.Vector3()], SQUARE_SIZE);
            tile.position.copy(this.cellToWorld(i, j));
            this.addCellObject(tile, [[i, j]]);
            return tile;
        });
    },

    // The show is over: the ice melts, and what light there is comes back.
    thaw() {
        this.plan.slick = undefined;
        this.plan.showOver = true;
        for (const tile of this.stage ?? []) tile.parent?.remove(tile);
        this.stage = null;
    },

    // The colored squares, laid once we know whose room it is.
    layFelt() {
        this.felt = new Map(FELT.map((color) => [color, []]));
        const room = this.dungeon.rooms[this.plan.bossRoom];
        for (let i = room.x; i < room.x + room.width; i++) {
            for (let j = room.y; j < room.y + room.height; j++) {
                if (!this.inArena(i, j) || this.dungeon.blocked.has(`${i},${j}`)) continue;
                const tile = createFelt(SQUARE_SIZE, feltColor(i, j));
                tile.position.copy(this.cellToWorld(i, j));
                this.addCellObject(tile, [[i, j]]);
                this.felt.get(feltColor(i, j)).push(tile);
            }
        }
        this.refreshView();
    },

    // Every frame, for whichever of the three it is.
    animateCountryBoss(m) {
        const { mirror, wheel, cages } = BOSSES[m.type.key] ?? {};
        if (mirror) for (const [square, plate] of this.spikeModels) plate.raise(!!m.entered && !m.dead && spikesUp(m, square, this.time));
        if (wheel && !this.felt) this.layFelt();
        if (cages) this.showMeat(m);
    },

    // ---- The Understudy ----

    bossCopies(m, atMe) {
        this.log(atMe ? 'It copies your every step, left for right. Walk it onto the spikes!' : 'The Understudy has found itself another star, and copies their steps.', atMe ? 'announce' : '');
    },

    bossImprovises(m) {
        const { holds } = BOSSES[m.type.key].mirror;
        m.improvUntil = m.softUntil = this.time + holds;
        this.audio.play('trollRoar');
        this.log('The Understudy goes off script and comes for you. It is as solid as you are now: hit back!', 'bad');
    },

    // The plate on `square` was stepped on: by the boss, by us, or by another hero.
    spikesBent(m, square, { byBoss = false, byMe = false }) {
        const { spikes } = BOSSES[m.type.key];
        (m.bent ??= {})[square] = this.time + spikes.resets;
        const at = this.cellToWorld(...square.split(',').map(Number)).add(new THREE.Vector3(0, 0.3, 0));
        this.addEffect(createSparks(at));
        if (byBoss || byMe) this.audio.play('snap');
        if (byMe) return this.log('You step on the spikes!', 'bad');
        if (!byBoss) return;
        Object.assign(m, { openUntil: this.time + spikes.stun, softUntil: this.time + spikes.stun, improvUntil: 0 });
        m.model.hurt(m.hp / m.type.maxHp);
        this.log('The Understudy steps right onto the spikes. Not everyone can do your part. Hit it now!', 'good');
    },

    // ---- The Croupier ----

    wheelTurns(m) {
        const { spins } = BOSSES[m.type.key].wheel;
        m.wheel = { until: this.time + spins };
        m.intent = { what: 'wheel', until: this.time + spins };
        m.model.attack(spins);
        this.focusOn(m);
        this.audio.play('unlock');
        this.log('The wheel turns. Your blows knock him back while it does!');
    },

    colorCalled(m, color, seconds, squares) {
        if (m.wheel) m.wheel.color = color;
        this.lightFelt(color);
        m.intent = { what: color, until: this.time + seconds };
        this.addEffect(createDangerSquares(squares.map(({ i, j }) => this.cellToWorld(i, j)), SQUARE_SIZE, seconds));
        this.audio.play('windup');
        this.log(`"${color[0].toUpperCase()}${color.slice(1)} wins!" It is the color he stands on. Knock him off it, and get onto ${color} yourself!`, 'bad');
    },

    lightFelt(winner) {
        for (const [color, tiles] of this.felt ?? []) for (const tile of tiles) tile.light(winner && (color === winner ? 'wins' : 'loses'));
    },

    wheelPays(m, squares, burnt) {
        const { stun, soft } = BOSSES[m.type.key].wheel;
        m.wheel = undefined;
        m.intent = null;
        this.lightFelt(null);
        squares.forEach(({ i, j }, n) => n % 3 === 0 && this.addEffect(createSparks(this.cellToWorld(i, j).add(new THREE.Vector3(0, 0.2, 0)))));
        this.audio.play('explosion');
        if (!burnt) return this.log('The house wins again. He has the devil\'s own luck.');
        Object.assign(m, { openUntil: this.time + stun, softUntil: this.time + soft });
        m.model.hurt(m.hp / m.type.maxHp);
        this.addEffect(createExplosion(m.model.group.position.clone().add(new THREE.Vector3(0, 0.6, 0))));
        this.log('The Croupier loses at his own table! He is out of luck: hit him now!', 'good');
    },

    // Our blow landed while his wheel was turning (single player; online the server says so: 'shoved').
    shoveBoss(m) {
        const blocked = (i, j) => !this.inArena(i, j) || (i === this.cell.i && j === this.cell.j) || this.isMerchant(i, j) || !!this.monsterAt(i, j);
        if (shove(m, this.cell, this.dungeon, blocked)) this.bossShoved(m);
    },

    bossShoved(m) {
        m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(m.i, m.j), t: 0, seconds: 0.18 };
        if (!m.wheel?.color) return;
        const wins = feltColor(m.i, m.j) === m.wheel.color;
        this.log(wins ? 'He staggers back onto the winning color.' : `He staggers onto ${feltColor(m.i, m.j)}. Now get onto ${m.wheel.color}, and leave him there!`, wins ? 'bad' : 'good');
    },

    // ---- The Ringmaster ----

    // The meat is off the hook, and `mine` says whether we have it.
    meatTaken(cage, mine) {
        if (cage.model.group.visible) this.audio.play('pickup');
        if (!mine) return;
        this.me.meat = true;
        this.log('You pull the meat off the cage. Every beast looks at you. Throw it at the Ringmaster (E), quickly!', 'announce');
    },

    // E with meat in hand: onto the square we face.
    throwMeat() {
        const [di, dj] = this.facingDir;
        this.me.meat = false;
        this.audio.play('swing');
        if (this.net) return this.net.sendNow({ t: 'meat', di, dj });
        const boss = this.monsters.find((m) => BOSSES[m.type.key]?.cages && !m.dead);
        if (!boss) return;
        dropMeat(boss, this.cell, [di, dj], this.dungeon, (i, j) => this.inArena(i, j), this.time);
        this.meatLands();
    },

    meatLands() {
        this.log('The meat hits the floor. The beasts go for whoever is nearest to it, so step away!');
    },

    // The haunch on the floor, and the one in each carrier's hand.
    showMeat(m) {
        this.meatModel ??= this.levelGroup.add(createHaunch()).children.at(-1);
        this.meatModel.visible = !!m.meat && this.isVisible(m.meat.i, m.meat.j);
        if (m.meat) this.meatModel.position.copy(this.cellToWorld(m.meat.i, m.meat.j)).y += 0.15;
        this.holdUpMeat(this.player, !!this.me.meat && !this.dead);
        for (const other of this.others?.values() ?? []) this.holdUpMeat(other.warrior.group, !!other.meat && !other.dead);
    },

    holdUpMeat(group, carried) {
        if (!carried && !this.haunches.has(group)) return;
        if (!this.haunches.has(group)) {
            const haunch = createHaunch();
            haunch.position.y = MEAT_REACH;
            this.haunches.set(group, haunch);
        }
        const haunch = this.haunches.get(group);
        if (carried && haunch.parent !== group) group.add(haunch);
        if (!carried && haunch.parent) haunch.removeFromParent();
    },

    bossMauled(beast, boss) {
        const { soft, holds } = BOSSES[boss.type.key].cages;
        beast.model.attack(0.15);
        if (boss.hard) this.log(`The ${beast.type.name} sinks its teeth into the Ringmaster! He can't use his whip on both of you. Hit him now!`, 'good');
        boss.softUntil = this.time + soft;
        boss.busyUntil = Math.max(boss.busyUntil, this.time + holds);
        boss.model.hurt(boss.hp / boss.type.maxHp);
        if (boss.model.group.visible) this.audio.play('hitSlime');
        this.showWound(boss, boss.type.maxHp * BOSSES[boss.type.key].cages.cost, false, beast.model.group.position);
    },

    // The fight is over, or he gave up: nobody holds anything of it any more.
    clearCountryBoss(m) {
        this.me.meat = false;
        for (const other of this.others?.values() ?? []) other.meat = false;
        for (const [group] of this.haunches ?? []) this.holdUpMeat(group, false);
        if (this.meatModel) this.meatModel.visible = false;
        this.lightFelt(null);
        for (const plate of this.spikeModels?.values() ?? []) plate.raise(false);
        Object.assign(m, { wheel: undefined, meat: undefined, bent: undefined, improvUntil: 0, softUntil: 0 });
    },
};
