// What hangs in the air on each depth band (depth-bands.js): dust in the Upper Halls, settling
// grave dust in the Crypts, drips in the Drowned Caves, sparks rising in the cathedral. A few dozen
// additive points in a box that follows the hero; only those over squares in view are shown, so
// nothing sparkles over the unexplored dark. Cosmetic: uses Math.random, never the floor's seed.
import * as THREE from 'three';
import { SQUARE_SIZE, WALL_HEIGHT } from './shared.js';
import { softDot } from './render/surfaces.js';

const REACH = 8; // metres from the hero, each way, that the motes fill
const HIDDEN_Y = -1000;

export const atmosphereMethods = {
    // Called while a level is built (after its band is known); the points live in the level group.
    setupAtmosphere() {
        const { motes } = this.band;
        const positions = new Float32Array(motes.count * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const points = new THREE.Points(
            geometry,
            // Soft round specks, a little larger and fainter than the hard squares they replace.
            new THREE.PointsMaterial({ color: motes.color, map: softDot(), size: motes.size * 1.5, transparent: true, opacity: motes.opacity * 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        points.frustumCulled = false; // they move every frame; the box always surrounds the camera's target
        points.renderOrder = 2;
        this.levelGroup.add(points);
        const centre = this.player.position;
        const air = Array.from({ length: motes.count }, () => ({
            x: centre.x + (Math.random() * 2 - 1) * REACH,
            y: Math.random() * WALL_HEIGHT,
            z: centre.z + (Math.random() * 2 - 1) * REACH,
            phase: Math.random() * Math.PI * 2,
            speed: 0.6 + Math.random() * 0.8,
        }));
        this.atmosphere = { points, air, motes };
    },

    updateAtmosphere(dt) {
        if (!this.atmosphere) return;
        const { points, air, motes } = this.atmosphere;
        const centre = (this.watching?.warrior.group ?? this.player).position;
        const half = (this.dungeon.gridSize * SQUARE_SIZE) / 2;
        const wrap = (v, c) => c + ((((v - c + REACH) % (2 * REACH)) + 2 * REACH) % (2 * REACH)) - REACH;
        const positions = points.geometry.attributes.position.array;
        air.forEach((mote, k) => {
            mote.y += motes.rise * mote.speed * dt;
            mote.x += Math.sin(this.time * 0.7 + mote.phase) * motes.sway * dt;
            mote.z += Math.cos(this.time * 0.5 + mote.phase) * motes.sway * dt;
            if (mote.y > WALL_HEIGHT) mote.y -= WALL_HEIGHT;
            if (mote.y < 0) mote.y += WALL_HEIGHT;
            mote.x = wrap(mote.x, centre.x);
            mote.z = wrap(mote.z, centre.z);
            const i = Math.floor((mote.x + half) / SQUARE_SIZE);
            const j = Math.floor((mote.z + half) / SQUARE_SIZE);
            const shown = this.visibleCells.has(`${i},${j}`);
            positions[k * 3] = mote.x;
            positions[k * 3 + 1] = shown ? this.floorAt(i, j) + mote.y : HIDDEN_Y;
            positions[k * 3 + 2] = mote.z;
        });
        points.geometry.attributes.position.needsUpdate = true;
    },
};
