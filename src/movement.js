// Walking from square to square, and the fog of war it lifts.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { canMove, edgeKey, ROOM } from './dungeon.js';
import { STALLS } from './market.js';
import { STEP_SECONDS, NEIGHBOURS, cellKey } from './shared.js';
import { isHeld } from './hero-state.js';
import { slideFrom } from './reruns.js';
import { lockedDoorAt } from './locks.js';

export const movementMethods = {
    // ---- Movement and fog of war ----

    // The middle of a square, on its floor (floors are at different heights: see terrain.js).
    cellToWorld(i, j) {
        return new THREE.Vector3(this.toWorld(i + 0.5), this.heights?.[i]?.[j] ?? 0, this.toWorld(j + 0.5));
    },

    // The monster on (i, j) that bars the way, if any: one that is down can be stepped over.
    standingAt(i, j) {
        const monster = this.monsterAt(i, j);
        return monster?.down ? undefined : monster;
    },

    floorAt(i, j) {
        return this.heights?.[i]?.[j] ?? 0;
    },

    // The area the player stands in keeps full tint; everything explored elsewhere is dimmed.
    tryMove(di, dj) {
        if (this.dead) return;
        const { i, j } = this.cell;
        this.face(di, dj); // turn even when blocked, so Space can be aimed at walls' neighbours

        // Walking into a monster attacks it (one that is down is stepped over); walking into the merchant opens the shop.
        if (this.standingAt(i + di, j + dj)) return this.playerAttack();
        // In the shared dungeon, walking into another crawler is an "oof", and pushing on is a fight.
        const crawler = this.net ? this.otherAt(i + di, j + dj) : null;
        if (crawler) return this.bumpInto(crawler);
        if (this.time < (this.oofUntil ?? 0)) return; // still winded from the last bump
        const merchant = this.merchantAt(i + di, j + dj);
        if (merchant) {
            if (canMove(this.dungeon, i, j, di, dj)) this.openShop(merchant);
            return;
        }
        const guild = this.plan.market?.guild;
        if (guild && this.atGuild() && di === guild.dir[0] && dj === guild.dir[1]) return this.openGuild();
        if (!canMove(this.dungeon, i, j, di, dj)) {
            // Walking into a locked door tries its lock: a key that fits, or the picks.
            const locked = lockedDoorAt(this.plan, this.dungeon, i, j, di, dj);
            if (locked) return this.tryUnlock({ door: locked.edge, grade: locked.grade, name: 'door' });
            if (this.count('wallBumps') === 20) this.achieve('wallBumps');
            return;
        }
        if (isHeld(this.me, this.time)) return; // pinned by an owlbear's hug

        // Walking through a door opens it for good.
        if (this.openDoor(edgeKey(i, j, i + di, j + dj))) {
            this.audio.play('door');
            this.achieve('firstDoor');
        }
        this.enteredThroughLock(i, j, di, dj);
        if (this.isSafe(i + di, j + dj) && !this.isSafe(i, j)) {
            this.achieve('safeRoom');
            const boxes = this.hero.boxes.length;
            this.log(`You enter a safe room. Monsters can't follow you in.${boxes ? ` Press O to open your ${boxes} loot box${boxes > 1 ? 'es' : ''}.` : ''}`, 'good');
        }

        this.cell = { i: i + di, j: j + dj };
        this.stepped = [di, dj];
        this.net?.sendNow({ t: 'move', i: this.cell.i, j: this.cell.j }); // the shared dungeon checks every step
        this.audio.play('step');
        // Wading through a pool is slower, and splashy.
        const flooded = this.time < (this.waters?.floods.get(cellKey(this.cell.i, this.cell.j)) ?? 0);
        const wading = (flooded || this.pools.has(cellKey(this.cell.i, this.cell.j))) && this.waters?.isWater(this.cell.i, this.cell.j, this.time) !== false; // not over ice, or a pool boiled dry
        if (wading) {
            this.audio.play('splash');
            this.achieve('wading');
        }
        if (this.plan.terrain?.dais.some(([a, b]) => a === this.cell.i && b === this.cell.j)) this.achieve('dais');
        this.move = {
            from: this.player.position.clone(),
            to: this.cellToWorld(this.cell.i, this.cell.j),
            t: 0,
            seconds: wading ? STEP_SECONDS * 1.7 : STEP_SECONDS,
        };
        this.stepIntoWeb();
        this.collectItemsAt(this.cell.i, this.cell.j);
        this.revealAround(this.cell.i, this.cell.j);
        this.refreshView();

        const { stairs } = this.plan;
        if (this.cell.i === stairs.i && this.cell.j === stairs.j) {
            if (!this.carrying()) this.log('Stone steps lead down into darkness. Press E to descend.');
        } else if (this.onWayUp()) {
            this.log(this.depth === 1 ? 'Daylight! Press E to leave the dungeon.' : 'A ladder leads up into the light. Press E to climb.', 'good');
        }
    },

    // On ice (a rerun's, reruns.js) every step carries a hero one square further, unless something is in the way.
    slideOn() {
        const [di, dj] = this.stepped ?? [];
        this.stepped = null;
        const to = di === undefined ? null : slideFrom(this.plan.slick, this.cell, [di, dj]);
        if (!to || this.dead || isHeld(this.me, this.time) || !canMove(this.dungeon, this.cell.i, this.cell.j, di, dj)
            || !this.inArena(to.i, to.j) || this.standingAt(to.i, to.j) || (this.net && this.otherAt(to.i, to.j))) return;
        this.tryMove(di, dj);
        this.stepped = null; // once is enough
        if (this.move) this.move.seconds = STEP_SECONDS * 0.7;
    },

    face(di, dj) {
        this.facingDir = [di, dj];
        this.facing = Math.atan2(di, dj);
    },

    reveal(region, { quiet = false } = {}) {
        if (this.revealed.has(region)) return false;
        this.revealed.add(region); // shown by the next refreshView
        if (!quiet && this.plan.market && region === `room:${this.plan.market.room}`) {
            const names = this.plan.market.merchants.map((m) => STALLS[m.kind].name.toLowerCase());
            const guild = this.plan.market.guild ? ', and the doors of the Training Guild' : '';
            this.log(`A market! An ${names.join(', ')}${guild}. Walk up to a stall (or press E beside it) to trade.`, 'gold');
        }
        return true;
    },

    // Entering a room lights up the whole room plus the first corridor square behind each of its
    // doors. In a corridor you see your own square and the corridor squares next to it.
    revealAround(i, j) {
        const roomNumber = this.roomIndex[i][j];
        if (roomNumber >= 0) {
            this.visitRoom(roomNumber);
            if (!this.reveal(this.regionOf(i, j))) return;
            if (this.dungeon.rooms.every((_, n) => this.revealed.has(`room:${n}`))) this.achieve('explorer');
            const room = this.dungeon.rooms[roomNumber];
            for (let x = room.x; x < room.x + room.width; x++) {
                for (let y = room.y; y < room.y + room.height; y++) this.revealCorridorsNextTo(x, y);
            }
        } else {
            this.reveal(this.regionOf(i, j));
            this.revealCorridorsNextTo(i, j);
        }
        this.updateHud();
    },

    // Rooms are never revealed from outside: you have to step in to see them.
    revealCorridorsNextTo(i, j) {
        for (const [di, dj] of NEIGHBOURS) {
            if (canMove(this.dungeon, i, j, di, dj) && this.dungeon.grid[i + di][j + dj] !== ROOM) {
                this.reveal(this.regionOf(i + di, j + dj));
            }
        }
    },
};
