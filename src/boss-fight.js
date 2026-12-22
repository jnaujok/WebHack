// The floor boss on screen: its entrance, slams and calls for help, the sealed stairs, and what you
// get for beating it. The rules are in bosses.js and monster-ai.js; in the shared dungeon the server
// runs them and these only draw.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { BOSSES, RANKS, rankFor, isBoss, livingBoss, isOpen, slamDamage } from './bosses.js';
import { isParrying, parried } from './combat-rules.js';
import { monsterType, scaleMonsterType } from './combat.js';
import { createDangerSquares, createSparks } from './effects.js';
import { boxName } from './loot.js';
import { ROOM, EMPTY } from './dungeon.js';
import { SQUARE_SIZE } from './shared.js';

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
        const boss = livingBoss(this.monsters);
        this.audio.play('denied');
        this.log(`The stairs are sealed until ${BOSSES[boss.type.key].title} is dead.`, 'bad');
    },

    bossEntrance(m) {
        const { title, intro } = BOSSES[m.type.key];
        m.entered = true;
        this.audio.play('trollRoar');
        this.showToast(`${title} · ${this.bossRank()} Boss`, intro);
        this.log(`A ${this.bossRank().toLowerCase()} boss! ${title} is awake.`, 'announce');
    },

    // Every hero left it alone: it is back at its post, healed and asleep.
    bossCalmed(m) {
        Object.assign(m, { awake: false, entered: false, hp: m.type.maxHp });
        m.model.hurt(1);
        this.log(`${BOSSES[m.type.key].title} gives up the chase, heals, and goes back to sleep.`);
    },

    // The boss raises its weapon over `squares`: they glow until the blow lands.
    bossSlam(m, squares) {
        const { slam } = BOSSES[m.type.key];
        m.model.attack(slam.windup);
        m.intent = { what: 'slam', until: this.time + slam.windup };
        this.focusOn(m);
        this.audio.play('windup');
        const spots = squares.map(({ i, j }) => this.cellToWorld(i, j));
        this.addEffect(createDangerSquares(spots, SQUARE_SIZE, slam.windup));
        this.schedule(slam.windup, () => {
            if (m.dead) return;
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
        if (isParrying(this.me, this.time)) {
            parried(this.me, m, this.time);
            return this.showParry(m);
        }
        this.damagePlayer(slamDamage(slam, this.hero), { name: `${m.type.name}'s slam` }, null);
    },

    // Help arrives. The browser numbers it here in single player; online the server sends it ('spawned').
    bossCalls(m, squares) {
        m.called = true;
        this.showBossCall(m);
        const { type } = BOSSES[m.type.key].calls;
        const { maxHp } = scaleMonsterType(monsterType(type), this.depth);
        for (const { i, j } of squares) this.monsterArrives({ id: Math.max(...this.monsters.map((o) => o.id)) + 1, type, hp: maxHp, i, j, awake: true });
        this.updateHud();
    },

    showBossCall(m) {
        this.audio.play('trollRoar');
        this.log(BOSSES[m.type.key].calls.words, 'bad');
    },

    monsterArrives(state) {
        const arrived = this.spawnMonster(state, state.id);
        arrived.facing = 0;
        this.monsters.push(arrived);
    },

    // The boss is dead, by whoever's hand: the stairs open and the floor's map is yours.
    bossFalls(m) {
        this.audio.play('unlock');
        this.log(`${BOSSES[m.type.key].title} is dead. The stairs are open, and its map shows you the whole floor.`, 'good');
        this.revealFloor();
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
