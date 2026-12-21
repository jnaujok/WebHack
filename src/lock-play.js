// Locked doors and chests in play: the iron bands and padlocks that show them, opening them with
// a key or the Rogue's picks, and what the shared dungeon's server says about them (the rules are
// in locks.js). These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { edgeKey } from './dungeon.js';
import { markUse } from './character.js';
import { GOODS, SEARCHABLE } from './inventory.js';
import {
    unlockOption, rollPick, spendKey, markUnlocked, lockedDoorAt, chestLock, PICK_SECONDS,
} from './locks.js';
import { cellKey } from './shared.js';

// What each grade of lock looks like: plain iron, polished brass, or dark steel with a blue glint.
const LOCK_LOOKS = {
    simple: { band: 0x3a3a3e, lock: 0x8a8a90, emissive: 0x000000 },
    good: { band: 0x4a3a22, lock: 0xc8a040, emissive: 0x201000 },
    masterwork: { band: 0x1c2030, lock: 0x9ab0e0, emissive: 0x18306a },
};
const GRADE_NAMES = { simple: 'a simple lock', good: 'a good lock', masterwork: 'a masterwork lock' };
const PICK_FAILURES = [
    'Your pick slips. The lock is unimpressed.',
    'Almost. The last pin drops back with a smug little click.',
    'The lock holds. Try again; it has nowhere to be.',
];
const KEY_NEEDED = { simple: 'any key', good: 'a brass or master key', masterwork: 'a master key' };

function padlock(look) {
    const group = new THREE.Group();
    const metal = new THREE.MeshLambertMaterial({ color: look.lock, emissive: look.emissive });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.08), metal);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 6, 12, Math.PI), metal);
    shackle.position.y = 0.09;
    group.add(body, shackle);
    return group;
}

export const lockMethods = {
    // ---- Showing the locks ----

    // Iron bands across each locked doorway (a padlock on either face), and a padlock on each
    // locked chest. Each piece goes when its lock is opened.
    createLocks() {
        this.lockModels = new Map(); // 'door:<edge>' or 'prop:<index>' -> its cell object entry
        for (const door of this.plan.locks?.doors ?? []) {
            if (!this.dungeon.locked.has(door.edge)) continue;
            const [[i1, j1], [i2, j2]] = door.edge.split('|').map((s) => s.split(',').map(Number));
            const alongZ = i1 !== i2; // the doorway lies along z between squares side by side in x
            const x = alongZ ? Math.max(i1, i2) : i1 + 0.5;
            const z = alongZ ? j1 + 0.5 : Math.max(j1, j2);
            const look = LOCK_LOOKS[door.grade] ?? LOCK_LOOKS.simple;
            const group = new THREE.Group();
            group.position.set(this.toWorld(x), this.baseOf([[i1, j1], [i2, j2]]), this.toWorld(z));
            group.rotation.y = alongZ ? Math.PI / 2 : 0;
            const iron = new THREE.MeshLambertMaterial({ color: look.band });
            for (const y of [0.55, 1.45]) {
                const band = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.2), iron);
                band.position.y = y;
                group.add(band);
            }
            for (const side of [-1, 1]) {
                const lock = padlock(look);
                lock.position.set(0, 1.0, side * 0.12);
                group.add(lock);
            }
            this.lockModels.set(`door:${door.edge}`, this.addCellObject(group, [[i1, j1], [i2, j2]]));
        }
        for (const chest of this.plan.locks?.chests ?? []) {
            if (!chestLock(this.plan, chest.prop)) continue;
            const placed = this.plan.decor.props[chest.prop];
            if (!placed) continue;
            const lock = padlock(LOCK_LOOKS[chest.grade] ?? LOCK_LOOKS.simple);
            const holder = new THREE.Group();
            holder.position.copy(this.cellToWorld(placed.i, placed.j)).add(new THREE.Vector3(placed.dx, placed.y, placed.dz));
            holder.rotation.y = placed.turn;
            lock.position.set(0, 0.5, 0.42); // on the lid's front edge
            holder.add(lock);
            this.lockModels.set(`prop:${chest.prop}`, this.addCellObject(holder, [[placed.i, placed.j]]));
        }
    },

    removeLockModel(id) {
        const entry = this.lockModels?.get(id);
        if (!entry) return;
        this.levelGroup.remove(entry.object);
        this.cellObjects = this.cellObjects.filter((e) => e !== entry);
        this.lockModels.delete(id);
    },

    // ---- Finding them ----

    // The locked door the hero faces, if any: { edge, grade, room }.
    lockAhead() {
        if (!this.dungeon?.locked?.size || !this.facingDir) return null;
        const [di, dj] = this.facingDir;
        return lockedDoorAt(this.plan, this.dungeon, this.cell.i, this.cell.j, di, dj);
    },

    // The lock E would try: the door faced, else a locked chest in reach, as tryUnlock's target.
    lockTarget() {
        const door = this.lockAhead();
        if (door) return { door: door.edge, grade: door.grade, name: 'door' };
        const target = this.searchTarget();
        const lock = target && !target.body ? chestLock(this.plan, target.index) : null;
        return lock ? { prop: target.index, grade: lock.grade, name: target.name } : null;
    },

    // What E would do about a lock here, for the hint: { name, how, key?, chance?, grade } or null.
    lockSituation() {
        const target = this.lockTarget();
        if (!target) return null;
        const option = unlockOption(this.hero, target.grade);
        return { name: target.name, grade: target.grade, how: option.how, key: option.key && GOODS[option.key].name, chance: option.chance };
    },

    // ---- Opening them ----

    /**
     * Tries a lock: `target` is { door: edge } or { prop: index }, with its `grade` and `name`.
     * With a key that fits, it opens. Without one, a hero with Lock Picking tries the picks (one
     * try every PICK_SECONDS). In the shared dungeon the server settles it ('unlocked').
     */
    tryUnlock(target) {
        if (this.dead || this.time < (this.pickReadyAt ?? 0)) return;
        const { hero } = this;
        const option = unlockOption(hero, target.grade);
        const what = target.door !== undefined ? 'The door' : `The ${target.name}`;
        if (!option.how) {
            if (this.time < (this.lockToldAt ?? -Infinity) + 2) return; // don't repeat it every step against the door
            this.lockToldAt = this.time;
            this.audio.play('denied');
            return this.log(`${what} is locked, with ${GRADE_NAMES[target.grade]}. It needs ${KEY_NEEDED[target.grade]}, or a rogue's picks.`);
        }
        this.pickReadyAt = this.time + (option.how === 'pick' ? PICK_SECONDS : 0.4);
        if (option.how === 'pick') {
            markUse(hero, 'lockPicking');
            this.audio.play('pick');
        }
        const where = target.door !== undefined ? { door: target.door } : { prop: target.prop };
        if (this.net) {
            this.sendAbility({ t: 'unlock', ...where, how: option.how });
            return;
        }
        if (option.how === 'key') {
            spendKey(hero, option.key);
            return this.unlocked({ ...where, by: 'me', how: 'key', key: option.key });
        }
        if (rollPick(option.chance)) return this.unlocked({ ...where, by: 'me', how: 'pick' });
        this.lockFailed({ ...where, why: 'pick' });
    },

    /**
     * A lock is open (`door`: an edge key, or `prop`: a chest's index). `by` is 'me', or a crawler's
     * id in the shared dungeon (null: opened before we arrived); `how` is 'key' (with `key`, the GOODS key used) or 'pick'.
     */
    unlocked({ door, prop, by, how, key }) {
        const mine = by === 'me' || (by !== undefined && by === this.netId);
        if (this.net && mine && how === 'key' && key) spendKey(this.hero, key); // the server took it; now ours goes too
        if (!markUnlocked(this.plan, { door, prop })) return;
        if (door !== undefined) {
            this.dungeon.locked.delete(door);
            this.removeLockModel(`door:${door}`);
        } else {
            this.removeLockModel(`prop:${prop}`);
        }
        if (!mine) {
            const [i, j] = door !== undefined ? door.split('|')[0].split(',').map(Number) : [this.plan.decor.props[prop]?.i, this.plan.decor.props[prop]?.j];
            if (by !== null && this.visibleCells?.has(cellKey(i, j))) this.log(`Another crawler opens a lock on the ${door !== undefined ? 'door' : 'chest'} nearby.`);
            this.updateHud();
            return;
        }
        const what = door !== undefined ? 'door' : SEARCHABLE[this.plan.decor.props[prop]?.piece]?.name ?? 'chest';
        this.audio.play('unlock');
        if (how === 'key') {
            this.log(`You unlock the ${what} with your ${GOODS[key]?.name ?? 'key'}. The key stays in the lock.`, 'good');
            this.achieve('keyHolder');
        } else {
            this.log(`Click. Your picks find the last pin and the ${what} unlocks.`, 'good');
            this.achieve('lockPicker');
        }
        if (door === undefined) this.log(`Press E to search the ${what}.`);
        this.updateHud();
    },

    // The lock held, or the server would not have it (`why`: 'pick', 'key', 'skill', 'open', 'reach').
    lockFailed({ why }) {
        if (why === 'pick') {
            this.audio.play('denied');
            return this.log(PICK_FAILURES[Math.floor(Math.random() * PICK_FAILURES.length)]);
        }
        if (why === 'open' || why === 'busy') return; // someone opened it first (the 'unlocked' news follows), or a try is under way
        this.log(why === 'reach' ? 'You are too far from that lock.' : 'The lock will not give.');
    },

    // Stepping through a door that was locked, into the room behind it.
    enteredThroughLock(i, j, di, dj) {
        const edge = edgeKey(i, j, i + di, j + dj);
        if (this.plan.locks?.doors.some((d) => d.edge === edge && d.room === this.roomIndex[i + di][j + dj])) this.achieve('lockedRoom');
    },
};
