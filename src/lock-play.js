// Locked doors and chests in play: the iron bands across locked doors, the "locked" symbol that
// pops up over a lock when it is tried, opening locks with a key or the Rogue's picks, and what the
// shared dungeon's server says about them (the rules are in locks.js). These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { lambert as matte } from './render/surfaces.js';
import { edgeKey } from './dungeon.js';
import { markUse } from './character.js';
import { GOODS, SEARCHABLE } from './inventory.js';
import {
    unlockOption, rollPick, spendKey, markUnlocked, lockedDoorAt, chestLock, PICK_SECONDS,
} from './locks.js';
import { cellKey } from './shared.js';

// Each grade's colours: the bands on its doors and its symbol (iron, brass, or blued steel).
const LOCK_LOOKS = {
    simple: { band: 0x3a3a3e, lock: 0x8a8a90 },
    good: { band: 0x4a3a22, lock: 0xc8a040 },
    masterwork: { band: 0x1c2030, lock: 0x9ab0e0 },
};
const GRADE_NAMES = { simple: 'a simple lock', good: 'a good lock', masterwork: 'a masterwork lock' };
const PICK_FAILURES = [
    'Your pick slips. The lock is unimpressed.',
    'Almost. The last pin drops back with a smug little click.',
    'The lock holds. Try again; it has nowhere to be.',
];
const KEY_NEEDED = { simple: 'any key', good: 'a brass or master key', masterwork: 'a master key' };

export const LOCK_SYMBOL_SECONDS = 1.4; // the "locked" symbol rises and fades over this long

// A padlock symbol drawn on a canvas, coloured by grade: shut, or with its shackle swung open.
const symbolTextures = new Map();
function lockSymbol(grade, open) {
    const id = `${grade}:${open}`;
    if (symbolTextures.has(id)) return symbolTextures.get(id);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d');
    const colour = `#${(LOCK_LOOKS[grade] ?? LOCK_LOOKS.simple).lock.toString(16).padStart(6, '0')}`;
    c.lineCap = 'round';
    // The shackle (swung up and aside when open), then the body with a keyhole.
    c.beginPath();
    if (open) c.arc(44, 42, 24, Math.PI, Math.PI * 1.95);
    else c.arc(64, 54, 24, Math.PI, 0);
    c.lineWidth = 20;
    c.strokeStyle = '#000';
    c.stroke();
    c.lineWidth = 11;
    c.strokeStyle = colour;
    c.stroke();
    c.fillStyle = '#000';
    c.beginPath();
    c.roundRect(26, 52, 76, 62, 12);
    c.fill();
    c.fillStyle = colour;
    c.beginPath();
    c.roundRect(32, 58, 64, 50, 8);
    c.fill();
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(64, 78, 8, 0, Math.PI * 2);
    c.fill();
    c.fillRect(60, 80, 8, 16);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    symbolTextures.set(id, texture);
    return texture;
}

export const lockMethods = {
    // ---- Showing the locks ----

    // Iron bands across each locked doorway, gone when it is opened. Locked chests look like any
    // other chest: trying one shows the "locked" symbol (showLockSymbol).
    createLocks() {
        this.lockModels = new Map(); // 'door:<edge>' -> its cell object entry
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
            const iron = matte({ metalness: 0.85, roughness: 0.55, color: look.band });
            for (const y of [0.55, 1.45]) {
                const band = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.2), iron);
                band.position.y = y;
                group.add(band);
            }
            this.lockModels.set(`door:${door.edge}`, this.addCellObject(group, [[i1, j1], [i2, j2]]));
        }
    },

    // The "locked" symbol (or, once it gives, an open one) pops up over a lock, rises and fades.
    showLockSymbol({ door, prop }, grade, open = false) {
        let at;
        if (door !== undefined) {
            const [[i1, j1], [i2, j2]] = door.split('|').map((s) => s.split(',').map(Number));
            at = this.cellToWorld(i1, j1).lerp(this.cellToWorld(i2, j2), 0.5);
            at.y = this.baseOf([[i1, j1], [i2, j2]]) + 2.3;
        } else {
            const placed = this.plan.decor.props[prop];
            if (!placed) return;
            at = this.cellToWorld(placed.i, placed.j).add(new THREE.Vector3(placed.dx, placed.y + 1.3, placed.dz));
        }
        const material = new THREE.SpriteMaterial({ map: lockSymbol(grade, open), transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(material);
        sprite.scale.set(0.9, 0.9, 1);
        sprite.position.copy(at);
        sprite.renderOrder = 10;
        const group = new THREE.Group();
        group.add(sprite);
        this.levelGroup.add(group);
        let age = 0;
        this.effects.push({
            group,
            update: (dt) => {
                age += dt;
                const t = age / LOCK_SYMBOL_SECONDS;
                const pop = Math.min(1, age / 0.12); // springs up, then drifts and fades
                sprite.scale.setScalar(0.9 * (0.6 + 0.4 * pop));
                sprite.position.y = at.y + t * 0.6;
                material.opacity = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) * 2);
                if (t < 1) return true;
                material.dispose();
                return false;
            },
        });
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
        const where = target.door !== undefined ? { door: target.door } : { prop: target.prop };
        if (!option.how) {
            if (this.time < (this.lockToldAt ?? -Infinity) + LOCK_SYMBOL_SECONDS) return; // not again every step against the door
            this.lockToldAt = this.time;
            this.showLockSymbol(where, target.grade);
            this.audio.play('denied');
            return this.log(`${what} is locked, with ${GRADE_NAMES[target.grade]}. It needs ${KEY_NEEDED[target.grade]}, or a rogue's picks.`);
        }
        this.pickReadyAt = this.time + (option.how === 'pick' ? PICK_SECONDS : 0.4);
        if (option.how === 'pick') {
            markUse(hero, 'lockPicking');
            this.audio.play('pick');
        }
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
        const grade = door !== undefined ? this.plan.locks?.doors.find((d) => d.edge === door)?.grade : this.plan.locks?.chests.find((c) => c.prop === prop)?.grade;
        if (!markUnlocked(this.plan, { door, prop })) return;
        if (door !== undefined) {
            this.dungeon.locked.delete(door);
            this.removeLockModel(`door:${door}`);
        }
        if (by !== null) this.showLockSymbol({ door, prop }, grade, true);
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
    lockFailed({ door, prop, why }) {
        if (why === 'pick') {
            const grade = door !== undefined ? this.plan.locks?.doors.find((d) => d.edge === door)?.grade : this.plan.locks?.chests.find((c) => c.prop === prop)?.grade;
            this.showLockSymbol({ door, prop }, grade ?? 'simple');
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
