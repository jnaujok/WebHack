// Building a level in 3D: the floor plan from the Modular Dungeon kit (instanced), ramps, decor,
// wall torches, warming up shaders and models, see-through walls, and what is drawn in view.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { buildEdges, roomIndexGrid, edgeKey, ROOM, EMPTY } from './dungeon.js';
import { isLoaded, getMeshParts, getModel } from './models.js';
import { createParchmentMap } from './parchment.js';
import { itemBonus } from './loot.js';
import { canSee } from './combat.js';
import { lightRadius } from './character.js';
import { createDecorProp, createPoolWater, createDrips, createBelt } from './props.js';
import { writeSave } from './save.js';
import { SEARCHABLE } from './inventory.js';
import { lockedDoorSet } from './locks.js';
import { planFloor, completePlan } from './floor-plan.js';
import { clearFloor } from './climb.js';
import { bandFor, bandByKey, startsBand } from './depth-bands.js';
import { floorRandom, shuffled } from './random.js';
import { computeHeights, cornerHeights, isSloped, lowestFloor, POOL_DEPTH } from './terrain.js';
import { THEMES, PIECES } from './decor.js';
import {
    SQUARE_SIZE, KIT, WALL_TILE, WALL_COURSES, WALL_HEIGHT, WALL_THICKNESS, FLOOR_THICKNESS,
    DOOR_HEIGHT, DOOR_LEAF, TORCH_HEIGHT, WARM_LAYER, WARM_BUDGET_MS, LIT_SIGHT,
    FADE_SECONDS, SEE_THROUGH_OPACITY, CAMERA_OFFSET, cellKey, isFinitePoint, bandLight,
} from './shared.js';

const FLOOR_MODEL_WAIT = 8; // seconds descending waits for the next floor's models at most

export const levelMethods = {
    // ---- Levels: everything below lives in this.levelGroup and is rebuilt on each descent ----

    // Builds a level: a new random one, or (when loading) exactly the saved one. `fromBelow`: we climb
    // up into it with the Off Switch, onto the stairs down (climb.js).
    startLevel(depth, saved = null, { fromBelow = false } = {}) {
        if (this.levelGroup) this.disposeLevel();
        this.levelGroup = new THREE.Group();
        this.scene.add(this.levelGroup);
        this.depth = depth;

        // Fog of war: every map piece belongs to one or more regions (a whole room, or a single
        // corridor square) and stays hidden until one of those regions is revealed.
        this.instanced = []; // [{ mesh, pieces: [{ matrix, cells, regions, removed }] }]
        this.cellObjects = []; // ramps, risers, dressing: [{ object, cells, regions, update? }]
        this.fadeables = []; // things that turn see-through when they block the view: [{ object, box, faded }]
        this.wards = [];
        this.revealed = new Set();
        this.visibleCells = new Set(); // "i,j" squares shown in 3D right now
        this.doorPanels = new Map(); // door edge key -> its two leaves (removed once walked through)
        this.torches = [];
        this.events = []; // scheduled callbacks: { at, run }
        this.monsters = [];
        this.items = [];
        this.remains = []; // slain monsters' bodies, waiting to be searched
        this.searchables = []; // furniture that can be searched (decor.js props)
        this.traps = [];
        this.projectiles = [];
        this.effects = []; // spell effects: { group, update(dt) -> alive }
        this.fires = []; // Flame Spurt burning on a square: { i, j, until, nextBurn, burn }
        this.levelKills = saved?.levelKills ?? 0;
        this.move = null;
        this.heldKeys = [];

        let fresh = null; // a new floor's monsters and potions, placed once the level is built
        if (saved) {
            this.dungeon = { ...saved.dungeon, doorEdges: new Set(saved.dungeon.doorEdges) };
            this.cell = { ...saved.cell };
            this.plan = saved.plan;
            this.plan.band ??= bandFor(depth).key; // saves from before depth bands
            // Saves from older versions may lack parts of the plan; those are filled in now,
            // kept clear of anything already standing.
            const keep = [...(saved.monsters ?? []), ...(saved.items ?? []), ...(saved.traps ?? [])].map(({ i, j }) => [i, j]);
            completePlan(this.dungeon, this.plan, this.cell, (name) => this.floorRandom(name), keep, depth);
        } else {
            // The whole floor follows from the run's seed and the depth (floor-plan.js).
            fresh = planFloor(this.runSeed, depth);
            if (fromBelow) {
                fresh.cell = { i: fresh.plan.stairs.i, j: fresh.plan.stairs.j };
                if (!this.net) clearFloor(fresh); // online the server says what is left on it
            }
            ({ dungeon: this.dungeon, cell: this.cell, plan: this.plan } = fresh);
        }
        this.band = bandByKey(this.plan.band);
        this.bandLight = bandLight(this.band);
        this.roomIndex = roomIndexGrid(this.dungeon);
        const half = (this.dungeon.gridSize * SQUARE_SIZE) / 2;
        this.toWorld = (v) => v * SQUARE_SIZE - half; // vertex units -> world coordinates
        this.levelStartTime = this.time;
        this.levelDamage = 0;
        this.dungeon.blocked = new Set(this.plan.decor.blocked.map(([i, j]) => cellKey(i, j)));
        this.dungeon.locked = lockedDoorSet(this.plan); // locked doors still shut (locks.js)
        this.pools = new Set(this.plan.decor.pools.map(([i, j]) => cellKey(i, j)));
        this.heights = computeHeights(this.dungeon, this.plan.terrain, this.plan.decor.pools);
        this.createFloorPlan();
        this.createTorches();
        this.parchment = createParchmentMap({ dungeon: this.dungeon, plan: this.plan, squareSize: SQUARE_SIZE, renderer: this.renderer });
        this.parchment.mesh.position.y = lowestFloor(this.heights) - 0.04; // just under every floor
        this.levelGroup.add(this.parchment.mesh);
        this.platform = new Set(this.plan.platform); // the squares of the boss's room no flood reaches
        this.setupWater(); // before the decor, which shows the water
        this.createDecor();
        this.createBelts();
        this.createBossFloor();
        this.createProps();
        this.createLocks();
        this.createSafeWards();
        if (saved) {
            this.createMonsters(saved.monsters);
            this.restoreDrains();
            for (const { kind, amount, i, j, potionType } of saved.items) this.addItem(kind, i, j, amount, potionType ?? 'healing');
            for (const { i, j } of saved.traps) this.addTrap(i, j);
            for (const { i, j, name, find } of saved.remains ?? []) this.addRemains(i, j, name, find);
            for (const region of saved.revealed) this.reveal(region, { quiet: true });
            for (const key of saved.openDoors) this.openDoor(key);
        } else {
            this.createMonsters(fresh.monsters);
            fresh.potions.forEach(({ i, j, potionType }, id) => this.addItem('potion', i, j, 1, potionType, id)); // ids as the server numbers them
            const flask = itemBonus(this.hero, 'startPotions');
            if (flask && depth > 1 && !fromBelow) {
                this.hero.potions += flask;
                this.log('Your hip flask has somehow refilled itself. You decide not to ask.', 'good');
            }
        }
        this.placeHero();
        if (fromBelow) this.revealFloor(); // we have been here before
        this.setupAtmosphere(); // dust, drips or sparks in the air, by depth band
        if (!saved && !fromBelow && startsBand(depth)) {
            this.showToast(`Depth ${depth}: ${this.band.name}`, this.band.intro);
            this.log(`You enter ${this.band.name}.`, 'good');
        }
        if (this.net && this.creating === false) this.joinFloor(fromBelow); // the shared dungeon: this floor's room on the server
        this.updateHud();
        this.precompileLevel();
    },

    // A random() stream for one cosmetic part (`name`) of the current floor, from the run's seed.
    floorRandom(name) {
        return floorRandom(this.runSeed, this.depth, name);
    },

    // Compiles every shader the level needs now, while it loads (about a tenth of a second).
    // three.js otherwise compiles a shader the first time each kind of thing comes into view, which
    // froze the game for up to a second mid-walk. Models and their textures are sent to the GPU
    // afterwards, in the background (queueWarmUp): uploading all ~250 textures here blocked loading
    // for 20 seconds or more.
    precompileLevel() {
        const hidden = [];
        this.scene.traverse((object) => {
            if (!object.visible) {
                hidden.push(object);
                object.visible = true;
            }
        });
        this.pipeline.warm(() => this.renderer.compile(this.scene, this.camera));
        for (const object of hidden) object.visible = false;
        this.queueWarmUp();
    },

    // The first time a model is drawn, the GPU driver also does work of its own (its geometry is
    // sent over, its shaders finished), which hitched the game for 0.1-0.5 s at a time. Drawing a
    // whole warm-up frame at load took seconds, so instead one copy of each geometry (shaders are
    // already compiled above) is drawn in the background, one a frame (warmUpStep).
    queueWarmUp() {
        const seen = new Set();
        this.warmQueue = [];
        this.scene.traverse((object) => {
            if (object.isLight) object.layers.enable(WARM_LAYER); // lit as in the real frame
            if (!object.isMesh && !object.isPoints) return;
            const id = `${object.geometry?.uuid}|${object.isSkinnedMesh ? 's' : object.isInstancedMesh ? 'i' : ''}`;
            if (seen.has(id)) return;
            seen.add(id);
            this.warmQueue.push(object);
        });
        this.warmCamera ??= new THREE.PerspectiveCamera();
        this.warmCamera.layers.set(WARM_LAYER);
    },

    // Draws a queued model into a single pixel of the screen (the real frame, drawn straight after,
    // covers it): one a frame, a few more while frames are quick, until the queue is empty.
    warmUpStep() {
        if (!this.warmQueue?.length) return;
        const started = performance.now();
        const renderer = this.renderer;
        this.warmCamera.copy(this.camera, false);
        this.warmCamera.layers.set(WARM_LAYER);
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false; // the shadow pass would redraw the whole level
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, 1, 1);
        for (let drawn = 0; this.warmQueue.length && drawn < 4 && (drawn === 0 || performance.now() - started < WARM_BUDGET_MS); drawn++) {
            const object = this.warmQueue.pop();
            let attached = false;
            for (let o = object; o; o = o.parent) if (o === this.scene) attached = true;
            if (!attached) continue; // gone since (a monster that died, a level that ended)
            const saved = [];
            for (let o = object; o; o = o.parent) {
                saved.push([o, o.visible]);
                o.visible = true;
            }
            const culled = object.frustumCulled;
            const count = object.isInstancedMesh ? object.count : null;
            object.frustumCulled = false;
            if (count === 0) object.count = 1;
            object.layers.enable(WARM_LAYER);
            this.pipeline.warm(() => renderer.render(this.scene, this.warmCamera));
            object.layers.disable(WARM_LAYER);
            object.frustumCulled = culled;
            if (count === 0) object.count = 0;
            for (const [o, visible] of saved) o.visible = visible;
        }
        renderer.setScissorTest(false);
        renderer.shadowMap.autoUpdate = shadows;
    },

    openDoor(key) {
        const leaves = this.doorPanels.get(key);
        if (!leaves || leaves[0].removed) return false;
        for (const leaf of leaves) leaf.removed = true;
        return true;
    },

    // Frees the GPU resources of the previous level. Shared map materials and the preloaded models'
    // geometry and materials (flagged userData.shared, see models.js) are kept for the next level.
    disposeLevel() {
        const shared = new Set(Object.values(this.materials));
        this.levelGroup.traverse((object) => {
            if (object.geometry && !object.geometry.userData.shared) object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const m of materials) if (m && !shared.has(m) && !m.userData.shared) m.dispose();
            if (object.isInstancedMesh) object.dispose();
            if (object.isSkinnedMesh) object.skeleton.dispose();
        });
        this.parchment.dispose();
        this.scene.remove(this.levelGroup);
    },

    placeHero() {
        this.player.position.copy(this.cellToWorld(this.cell.i, this.cell.j));
        this.controls.target.copy(this.player.position);
        this.camera.position.copy(this.player.position).add(CAMERA_OFFSET);
        this.closeUp.reset();
        this.revealAround(this.cell.i, this.cell.j);
        this.refreshView();
    },

    // A floor's monster models, if they are still downloading (at most a few seconds' wait).
    waitForModels(depth) {
        return Promise.race([this.loadFloorModels?.(depth), new Promise((done) => setTimeout(done, FLOOR_MODEL_WAIT * 1000))]);
    },

    descend() {
        this.transitioning = true;
        this.audio.play('descend');
        this.rollAdvancement(); // the end of an adventure is when the book checks for advancement
        this.dom.fade.classList.add('active');
        if (this.levelKills === (this.plan.bossMine ? 1 : 0)) this.achieve('pacifist'); // nothing but the boss
        if (this.time - this.levelStartTime < 90) this.achieve('speedrun');
        setTimeout(async () => {
            await this.waitForModels(this.depth + 1);
            this.startLevel(this.depth + 1);
            const depthAchievements = { 2: 'depth2', 3: 'depth3', 5: 'depth5', 8: 'depth8', 10: 'depth10' };
            if (depthAchievements[this.depth]) this.achieve(depthAchievements[this.depth]);
            this.log(`You descend to depth ${this.depth}. The air grows colder...`);
            if (writeSave('auto', this.snapshot())) this.log('Game autosaved.');
            this.dom.fade.classList.remove('active');
            this.transitioning = false;
        }, FADE_SECONDS * 1000);
    },

    regionOf(i, j) {
        const room = this.roomIndex[i][j];
        return room >= 0 ? `room:${room}` : `cell:${i},${j}`;
    },

    // One InstancedMesh per kit part (a part is a geometry with its materials); every placement
    // shares it. Only pieces in sight are drawn: refreshView packs them at the front and sets the
    // instance count, so hidden pieces cost nothing. Each piece belongs to the regions of the
    // squares it borders and is never shown before one of them is explored.
    // Walls, posts and doors (fadeable) also get a translucent twin: pieces standing between the
    // camera and the hero are drawn there instead, at SEE_THROUGH_OPACITY (see updateSeeThrough).
    addInstanced(parts, placements, { castShadow = true, fadeable = castShadow } = {}) {
        if (placements.length === 0) return [];
        const dummy = new THREE.Object3D();
        // The parts' combined bounds, for testing which pieces block the camera.
        const bounds = new THREE.Box3();
        for (const { geometry } of parts) {
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            bounds.union(geometry.boundingBox);
        }
        const pieces = placements.map(({ x, y, z, rotY = 0, cells }) => {
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, rotY, 0);
            dummy.updateMatrix();
            const regions = [...new Set(cells.map(([i, j]) => this.regionOf(i, j)))];
            const box = fadeable ? bounds.clone().applyMatrix4(dummy.matrix) : null;
            return { matrix: dummy.matrix.clone(), cells: cells.map(([i, j]) => cellKey(i, j)), regions, removed: false, shown: false, faded: false, box };
        });
        for (const { geometry, material } of parts) {
            const mesh = new THREE.InstancedMesh(geometry, material, pieces.length);
            mesh.count = 0;
            mesh.frustumCulled = false; // bounds would be computed from the packed instances
            mesh.castShadow = castShadow;
            mesh.receiveShadow = true;
            let twin = null;
            if (fadeable) {
                const seeThrough = [material].flat().map((m) => {
                    const copy = m.clone();
                    Object.assign(copy, { transparent: true, opacity: SEE_THROUGH_OPACITY, depthWrite: false });
                    copy.userData.shared = false;
                    return copy;
                });
                twin = new THREE.InstancedMesh(geometry, seeThrough.length === 1 ? seeThrough[0] : seeThrough, pieces.length);
                twin.count = 0;
                twin.frustumCulled = false;
                twin.castShadow = castShadow; // still blocks the torch's light
                this.levelGroup.add(twin);
            }
            this.instanced.push({ mesh, pieces, twin });
            this.levelGroup.add(mesh);
        }
        return pieces;
    },

    // Registers something (already placed in the world) that turns see-through when it blocks the
    // camera's view of the hero. Its bounds are taken once, where it stands.
    addFadeable(object) {
        object.updateMatrixWorld(true);
        const entry = { object, box: new THREE.Box3().setFromObject(object), faded: false };
        this.fadeables.push(entry);
        return entry;
    },

    // Whether an object and all its parents are visible.
    shownInWorld(object) {
        for (let o = object; o; o = o.parent) if (!o.visible) return false;
        return true;
    },

    // Swaps an object's meshes to their own see-through copies of their materials, or back.
    setFaded(entry, faded) {
        entry.faded = faded;
        entry.object.traverse((o) => {
            if (!o.isMesh) return;
            if (faded) {
                o.userData.solidMaterial = o.material;
                o.userData.fadedMaterial ??= [o.material].flat().map((m) => {
                    const copy = m.clone();
                    Object.assign(copy, { transparent: true, opacity: Math.min(m.opacity ?? 1, SEE_THROUGH_OPACITY), depthWrite: false });
                    copy.userData.shared = false;
                    return copy;
                });
                o.material = o.userData.fadedMaterial.length === 1 ? o.userData.fadedMaterial[0] : o.userData.fadedMaterial;
            } else if (o.userData.solidMaterial) {
                o.material = o.userData.solidMaterial;
            }
        });
    },

    // Writes an instanced mesh's pieces: shown ones into the solid mesh, or into the translucent
    // twin while they block the camera's view of the hero.
    packInstanced({ mesh, pieces, twin }) {
        let solid = 0;
        let faded = 0;
        for (const piece of pieces) {
            if (!piece.shown) continue;
            if (twin && piece.faded) twin.setMatrixAt(faded++, piece.matrix);
            else mesh.setMatrixAt(solid++, piece.matrix);
        }
        mesh.count = solid;
        mesh.instanceMatrix.needsUpdate = true;
        if (twin) {
            twin.count = faded;
            twin.instanceMatrix.needsUpdate = true;
        }
    },

    // Each frame: which walls stand between the camera and the hero? Rays run from the camera to
    // the hero's head, chest, feet and either side; any wall piece they pass through (bounds padded a little)
    // turns see-through, and turns solid again once it no longer blocks.
    updateSeeThrough() {
        if (!this.instanced?.length) return;
        // With an invalid camera or hero position every ray would miss and the walls would flicker
        // solid; keep this frame's fading as it was instead.
        if (!isFinitePoint(this.camera.position) || !isFinitePoint(this.player.position)) return;
        const origin = this.camera.position;
        // Head, chest and feet, plus either side of the hero (along the camera's right), so the
        // see-through gap is wider than one wall tile.
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize();
        const targets = [
            ...[1.7, 1.0, 0.3].map((h) => this.player.position.clone().add(new THREE.Vector3(0, h, 0))),
            ...[-1.1, 1.1].map((side) => this.player.position.clone().add(new THREE.Vector3(0, 1.0, 0)).addScaledVector(right, side)),
        ];
        const rays = targets.map((t) => ({ ray: new THREE.Ray(origin.clone(), t.clone().sub(origin).normalize()), distance: origin.distanceTo(t) }));
        const hit = new THREE.Vector3();
        const padded = new THREE.Box3();
        for (const entry of this.instanced) {
            if (!entry.twin) continue;
            let changed = false;
            for (const piece of entry.pieces) {
                let faded = false;
                if (piece.shown) {
                    padded.copy(piece.box).expandByScalar(0.15);
                    faded = rays.some(({ ray, distance }) => ray.intersectBox(padded, hit) && origin.distanceTo(hit) < distance - 0.3);
                }
                if (faded !== piece.faded) {
                    piece.faded = faded;
                    changed = true;
                }
            }
            if (changed) this.packInstanced(entry);
        }
        // Everything else in the way (a banner on the near wall, a bookcase, a merchant and their
        // stall, the guild's doorway) fades too.
        for (const entry of this.fadeables) {
            const faded = this.shownInWorld(entry.object) && rays.some(({ ray, distance }) => ray.intersectBox(entry.box, hit) && origin.distanceTo(hit) < distance - 0.3);
            if (faded !== entry.faded) this.setFaded(entry, faded);
        }
    },

    // The kit's parts, or plain boxes if the kit failed to load.
    kitParts(path, fallback) {
        return isLoaded(path) ? getMeshParts(path) : [fallback()];
    },

    // A room's theme (decor.js), or the plain hall look for corridors.
    themeOf(i, j) {
        const room = this.roomIndex[i]?.[j] ?? -1;
        return room >= 0 ? (this.plan.decor?.themes[room] ?? 'hall') : 'hall';
    },

    // The kit's parts with their materials tinted for a theme (one set of copies per theme per level).
    themedParts(parts, theme, which) {
        const tint = THEMES[theme]?.[which] ?? 0xffffff;
        if (tint === 0xffffff) return parts;
        this.themeParts ??= new Map();
        const cacheKey = `${theme}:${which}:${parts[0]?.geometry.uuid}`;
        if (!this.themeParts.has(cacheKey)) {
            const color = new THREE.Color(tint);
            this.themeParts.set(cacheKey, parts.map(({ geometry, material }) => ({
                geometry,
                material: [material].flat().map((m) => {
                    const copy = m.clone();
                    copy.color.multiply(color);
                    copy.userData.shared = false;
                    return copy;
                }).reduce((all, m, k, list) => (list.length === 1 ? m : list), null),
            })));
        }
        return this.themeParts.get(cacheKey);
    },

    // Lowest floor height among the squares a wall, post or door borders.
    baseOf(cells) {
        return Math.min(...cells.map(([i, j]) => Math.min(...cornerHeights(this.dungeon, this.heights, i, j))));
    },

    // Something that isn't instanced (a ramp, a riser, a piece of dressing), shown like the map
    // pieces: once one of its squares is explored, in 3D while one of them is in sight.
    addCellObject(object, cells, update = null) {
        this.levelGroup.add(object);
        object.visible = false;
        const keys = cells.map(([i, j]) => cellKey(i, j));
        const regions = [...new Set(cells.map(([i, j]) => this.regionOf(i, j)))];
        const entry = { object, cells: keys, regions, update };
        this.cellObjects.push(entry);
        return entry;
    },

    createFloorPlan() {
        const { dungeon, toWorld, materials, heights } = this;
        const { walls, doors, posts } = buildEdges(dungeon);
        const { stairs } = this.plan;
        const floorParts = this.kitParts(KIT.floor, () => ({
            geometry: new THREE.BoxGeometry(SQUARE_SIZE, FLOOR_THICKNESS, SQUARE_SIZE),
            material: materials.floor,
        }));
        const wallParts = this.kitParts(KIT.wall, () => ({
            geometry: new THREE.BoxGeometry(WALL_TILE, WALL_TILE, WALL_THICKNESS),
            material: materials.wall,
        }));
        const wallMaterial = [wallParts[0].material].flat();
        const postMaterial = wallMaterial.find((m) => m.name === 'Wall_Dark') ?? wallMaterial[0];
        const rampMaterial = [floorParts[0].material].flat()[0];

        // Floors: a kit tile per flat square at its height, themed by room. Sloping corridor squares
        // get a tilted tile whose corners meet their neighbours (no tile on the stairwell).
        const floorsByTheme = new Map();
        dungeon.grid.forEach((column, i) =>
            column.forEach((tile, j) => {
                if (tile === EMPTY || (i === stairs.i && j === stairs.j)) return;
                const corners = cornerHeights(dungeon, heights, i, j);
                if (isSloped(corners)) return this.addRamp(i, j, corners, rampMaterial, this.themedParts(floorParts, this.themeOf(i, j), 'floor'));
                const theme = this.themeOf(i, j);
                if (!floorsByTheme.has(theme)) floorsByTheme.set(theme, []);
                floorsByTheme.get(theme).push({ x: toWorld(i + 0.5), y: heights[i][j] - FLOOR_THICKNESS / 2, z: toWorld(j + 0.5), cells: [[i, j]] });
            })
        );
        for (const [theme, floors] of floorsByTheme) this.addInstanced(this.themedParts(floorParts, theme, 'floor'), floors, { castShadow: false });

        // Risers: the stone face where a dais or a pool changes the floor's height inside a room.
        for (let i = 0; i < dungeon.gridSize; i++) {
            for (let j = 0; j < dungeon.gridSize; j++) {
                for (const [di, dj] of [[1, 0], [0, 1]]) {
                    if (dungeon.grid[i][j] !== ROOM || dungeon.grid[i + di]?.[j + dj] !== ROOM) continue;
                    const a = heights[i][j];
                    const b = heights[i + di][j + dj];
                    if (Math.abs(a - b) < 0.05) continue;
                    const rise = Math.abs(a - b);
                    const riser = new THREE.Mesh(new THREE.BoxGeometry(di ? 0.08 : SQUARE_SIZE, rise, dj ? 0.08 : SQUARE_SIZE), postMaterial);
                    riser.position.set(toWorld(i + 0.5 + di * 0.5), Math.min(a, b) + rise / 2, toWorld(j + 0.5 + dj * 0.5));
                    riser.receiveShadow = true;
                    this.addCellObject(riser, [[i, j], [i + di, j + dj]]);
                }
            }
        }

        // Walls: kit tiles centred on square edges, WALL_COURSES high from the lowest floor they
        // border, tinted for the room they face. Doorways keep only the upper courses.
        const tileAt = ({ x, z, alongZ, cells }, course, offset = 0, y = (course + 0.5) * WALL_TILE) => ({
            x: toWorld(x) + (alongZ ? 0 : offset),
            y: this.baseOf(cells) + y,
            z: toWorld(z) + (alongZ ? offset : 0),
            rotY: alongZ ? Math.PI / 2 : 0,
            cells,
        });
        const courses = [...Array(WALL_COURSES).keys()];
        const wallsByTheme = new Map();
        const wallTheme = (cells) => {
            const inRoom = cells.find(([i, j]) => this.roomIndex[i][j] >= 0);
            return inRoom ? this.themeOf(...inRoom) : 'hall';
        };
        for (const w of walls) {
            const theme = wallTheme(w.cells);
            if (!wallsByTheme.has(theme)) wallsByTheme.set(theme, []);
            wallsByTheme.get(theme).push(...courses.map((c) => tileAt(w, c)));
        }
        for (const d of doors) wallsByTheme.get('hall')?.push(...courses.slice(1).map((c) => tileAt(d, c))) ?? wallsByTheme.set('hall', courses.slice(1).map((c) => tileAt(d, c)));
        for (const [theme, tiles] of wallsByTheme) this.addInstanced(this.themedParts(wallParts, theme, 'wall'), tiles);

        // Footings: dark stone from the foot of every wall and door down past the parchment map, or
        // the map beyond shows under them. Thinner than the wall, whose face is uneven. They end just
        // above a wall's foot, but just below a doorway's, where an open door would leave a sill.
        const bases = [...walls, ...doors].map((edge) => this.baseOf(edge.cells));
        const footingDepth = Math.max(...bases) - lowestFloor(heights) + 0.2;
        const footing = { geometry: new THREE.BoxGeometry(SQUARE_SIZE + WALL_THICKNESS / 2, footingDepth, WALL_THICKNESS / 2), material: postMaterial };
        const footingsUnder = (edges, top) => edges.map((edge) => tileAt(edge, 0, 0, top - footingDepth / 2));
        this.addInstanced([footing], [...footingsUnder(walls, 0.04), ...footingsUnder(doors, -0.02)], { castShadow: false });

        // Corner posts close the gaps where tiles meet at outside corners. They stand a hair proud of
        // the tiles' faces so the two never share a plane (no z-fighting).
        // (Tinted like the walls they join, so they don't stand out as stripes.)
        const postParts = [{ geometry: new THREE.BoxGeometry(WALL_THICKNESS + 0.03, WALL_HEIGHT, WALL_THICKNESS + 0.03), material: postMaterial }];
        const postsByTheme = new Map();
        for (const p of posts) {
            const theme = wallTheme(p.cells);
            if (!postsByTheme.has(theme)) postsByTheme.set(theme, []);
            postsByTheme.get(theme).push({ x: toWorld(p.x), y: this.baseOf(p.cells) + WALL_HEIGHT / 2, z: toWorld(p.z), cells: p.cells });
        }
        for (const [theme, list] of postsByTheme) this.addInstanced(this.themedParts(postParts, theme, 'wall'), list);

        // Doors: a pair of leaves filling the 2 m doorway, mirrored so the pair is symmetric from
        // either side (hinges outside, handles meeting in the middle). A box shows its back face
        // un-mirrored, so the right leaf's back face (-z, vertices 20-23) is flipped, and the left
        // leaf flips everything but its back face.
        const leafOffset = DOOR_LEAF / 2 + 0.01;
        const flipU = (geometry, keep) => {
            const uv = geometry.attributes.uv;
            for (let k = 0; k < uv.count; k++) if (keep(k)) uv.setX(k, 1 - uv.getX(k));
            return geometry;
        };
        const backFace = (k) => k >= 20 && k < 24;
        const rightLeaf = flipU(new THREE.BoxGeometry(DOOR_LEAF, DOOR_HEIGHT, 0.12), backFace);
        const leftLeaf = flipU(new THREE.BoxGeometry(DOOR_LEAF, DOOR_HEIGHT, 0.12), (k) => !backFace(k));
        const lefts = this.addInstanced([{ geometry: leftLeaf, material: materials.door }], doors.map((d) => tileAt(d, 0, -leafOffset, DOOR_HEIGHT / 2)));
        const rights = this.addInstanced([{ geometry: rightLeaf, material: materials.door }], doors.map((d) => tileAt(d, 0, leafOffset, DOOR_HEIGHT / 2)));
        doors.forEach(({ cells: [[i1, j1], [i2, j2]] }, index) => {
            this.doorPanels.set(edgeKey(i1, j1, i2, j2), [lefts[index], rights[index]]);
        });
        this.wallEdges = walls;
    },

    // A sloping corridor square. With the kit loaded, it is a copy of the kit's floor tile bent onto
    // the slope: every vertex is raised by the four corner heights blended across the square, so
    // the ramp has the same stone slabs as the flat floors. Without it, a plain sloping surface.
    addRamp(i, j, [h00, h10, h01, h11], material, kitParts = null) {
        if (isLoaded(KIT.floor) && kitParts) {
            const tile = new THREE.Group();
            const half = SQUARE_SIZE / 2;
            for (const { geometry, material: partMaterial } of kitParts) {
                const bent = geometry.clone();
                bent.userData.shared = false; // this copy belongs to the level
                const position = bent.attributes.position;
                for (let k = 0; k < position.count; k++) {
                    const u = THREE.MathUtils.clamp((position.getX(k) + half) / SQUARE_SIZE, 0, 1);
                    const v = THREE.MathUtils.clamp((position.getZ(k) + half) / SQUARE_SIZE, 0, 1);
                    const lift = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
                    position.setY(k, position.getY(k) - FLOOR_THICKNESS / 2 + lift);
                }
                position.needsUpdate = true;
                bent.computeVertexNormals();
                bent.computeBoundingSphere();
                const mesh = new THREE.Mesh(bent, partMaterial);
                mesh.receiveShadow = true;
                tile.add(mesh);
            }
            tile.position.set(this.toWorld(i + 0.5), 0, this.toWorld(j + 0.5));
            this.addCellObject(tile, [[i, j]]);
            return;
        }
        const x0 = this.toWorld(i);
        const x1 = this.toWorld(i + 1);
        const z0 = this.toWorld(j);
        const z1 = this.toWorld(j + 1);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([x0, h00, z0, x0, h01, z1, x1, h10, z0, x1, h11, z1], 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
        geometry.setIndex([0, 1, 2, 2, 1, 3]);
        geometry.computeVertexNormals();
        const ramp = new THREE.Mesh(geometry, material);
        ramp.receiveShadow = true;
        this.addCellObject(ramp, [[i, j]]);
    },

    // The rooms' dressing: furniture and pieces (decor.js), pools of standing water, a fountain's
    // spray, and water dripping from the ceiling in caves, crypts and flooded rooms.
    createDecor() {
        const decor = this.plan.decor;
        for (const placed of decor.props) {
            const piece = PIECES[placed.piece];
            if (!piece) continue;
            const { group, update } = createDecorProp(piece);
            group.position.copy(this.cellToWorld(placed.i, placed.j)).add(new THREE.Vector3(placed.dx, placed.y, placed.dz));
            group.rotation.y = placed.turn;
            this.addCellObject(group, [[placed.i, placed.j]], update);
            this.addFadeable(group); // furniture and wall hangings fade like walls when they block the view
            if (placed.piece === 'puddle') group.traverse((o) => o.isMesh && this.addWaterLook(placed.i, placed.j, o));
        }
        // Almost everything can be searched (inventory.js SEARCHABLE), once; plan.looted keeps
        // the props already searched (by index), so it is saved with the level.
        this.plan.looted ??= [];
        const looted = new Set(this.plan.looted);
        decor.props.forEach((placed, index) => {
            if (SEARCHABLE[placed.piece] && !looted.has(index)) this.searchables.push({ index, piece: placed.piece, i: placed.i, j: placed.j, name: SEARCHABLE[placed.piece].name });
        });
        for (const [i, j] of decor.pools) {
            const water = createPoolWater();
            water.group.position.copy(this.cellToWorld(i, j)).add(new THREE.Vector3(0, POOL_DEPTH - 0.06, 0));
            this.addCellObject(water.group, [[i, j]], water.update);
            this.addWaterLook(i, j, water.group.children[0]);
        }
        this.dungeon.rooms.forEach((r, n) => {
            if (!THEMES[decor.themes[n]]?.drips) return;
            const random = this.floorRandom(`drips-${n}`);
            const floor = [];
            for (let i = r.x; i < r.x + r.width; i++) {
                for (let j = r.y; j < r.y + r.height; j++) if (this.roomIndex[i][j] === n && !this.dungeon.blocked.has(cellKey(i, j))) floor.push([i, j]);
            }
            const spots = [];
            for (let k = 0; k < Math.min(5, Math.ceil(floor.length / 8)); k++) {
                const [i, j] = floor[Math.floor(random() * floor.length)];
                const at = this.cellToWorld(i, j).add(new THREE.Vector3((random() - 0.5) * 1.4, 0, (random() - 0.5) * 1.4));
                spots.push([at.x, this.pools.has(cellKey(i, j)) ? at.y + POOL_DEPTH - 0.05 : at.y, at.z]);
            }
            const ceiling = (this.plan.terrain?.levels[n] ?? 0) + WALL_HEIGHT - 0.1;
            const drips = createDrips(spots, ceiling, () => this.dripSound(n));
            this.addCellObject(drips.group, floor, drips.update);
        });
    },

    // The Foreman's conveyor belts, each into its own furnace (belts.js).
    createBelts() {
        this.beltModels = (this.plan.belts ?? []).map((lane) => {
            const belt = createBelt(lane.length);
            const [[i, j], [a, b]] = lane;
            belt.group.position.copy(this.cellToWorld(i, j));
            belt.group.rotation.y = Math.atan2(a - i, b - j);
            this.addCellObject(belt.group, lane, belt.update);
            return belt;
        });
    },

    dripSound(room) {
        if (this.roomIndex[this.cell.i][this.cell.j] !== room || this.time < (this.nextDripSound ?? 0)) return;
        this.nextDripSound = this.time + 0.6;
        this.audio.play('drip');
    },

    // Wall torches in the lit rooms (always including the troll's), spaced out along the walls
    // that face onto rock. Each burns in the kit torch; the light pool lights the nearest ones.
    createTorches() {
        if (!isLoaded(KIT.torch)) return;
        const lit = new Set(this.plan.litRooms);
        const byRoom = new Map();
        for (const wall of this.wallEdges) {
            if (wall.cells.length !== 1) continue; // only walls with rock behind them
            const [i, j] = wall.cells[0];
            const room = this.roomIndex[i][j];
            if (room < 0 || !lit.has(room)) continue;
            if (!byRoom.has(room)) byRoom.set(room, []);
            byRoom.get(room).push(wall);
        }
        const random = this.floorRandom('torches');
        for (const walls of byRoom.values()) {
            const chosen = [];
            for (const wall of shuffled(walls, random)) {
                if (chosen.length >= Math.max(2, Math.round(walls.length / 5))) break;
                if (chosen.some((c) => Math.hypot(c.x - wall.x, c.z - wall.z) < 2.5)) continue;
                chosen.push(wall);
            }
            for (const wall of chosen) this.addTorch(wall);
        }
    },

    addTorch({ x, z, cells: [[i, j]] }) {
        const model = getModel(KIT.torch);
        model.traverse((o) => {
            for (const m of [o.material ?? []].flat()) {
                if (m.name === 'Fire') m.emissive?.setRGB(1, 0.42, 0.08); // flames glow in the dark
            }
        });
        // Face into the room: from the wall line towards the square's centre.
        const inward = new THREE.Vector2(i + 0.5 - x, j + 0.5 - z).normalize();
        const wallX = this.toWorld(x) + inward.x * WALL_THICKNESS / 2;
        const wallZ = this.toWorld(z) + inward.y * WALL_THICKNESS / 2;
        // The bracket reaches 0.29 m back (-z) from the torch's origin.
        const floor = this.floorAt(i, j);
        model.position.set(wallX + inward.x * 0.29, floor + TORCH_HEIGHT, wallZ + inward.y * 0.29);
        model.rotation.y = Math.atan2(inward.x, inward.y);
        model.visible = false;
        this.levelGroup.add(model);
        const flame = new THREE.Vector3(wallX + inward.x * 0.3, floor + TORCH_HEIGHT + 0.8, wallZ + inward.y * 0.3);
        this.torches.push({ model, cell: cellKey(i, j), flame, phase: Math.random() * 10 });
    },

    // Decides what is drawn in 3D: the room you stand in, plus the explored squares your light
    // reaches in a straight line. Everything else explored goes onto the parchment map.
    refreshView() {
        const { i, j } = this.cell;
        const radius = lightRadius(this.hero);
        const visible = new Set([cellKey(i, j)]);
        const room = this.roomIndex[i][j];
        if (room >= 0) {
            const r = this.dungeon.rooms[room];
            for (let x = r.x; x < r.x + r.width; x++) for (let y = r.y; y < r.y + r.height; y++) visible.add(cellKey(x, y));
        }
        const { grid, gridSize } = this.dungeon;
        const reach = Math.ceil(radius); // radii can be fractional (in squares)
        for (let x = Math.max(0, i - reach); x <= Math.min(gridSize - 1, i + reach); x++) {
            for (let y = Math.max(0, j - reach); y <= Math.min(gridSize - 1, j + reach); y++) {
                if (grid[x][y] === EMPTY || !this.revealed.has(this.regionOf(x, y))) continue;
                if (canSee(this.dungeon, this.cell, { i: x, j: y }, radius)) visible.add(cellKey(x, y));
            }
        }
        // Torch-lit rooms can be seen into from afar, wherever there is a straight line of sight.
        let glowing = null;
        for (const n of this.plan.litRooms) {
            const r = this.dungeon.rooms[n];
            if (n === room || !this.revealed.has(`room:${n}`)) continue;
            let seen = false;
            for (let x = r.x; x < r.x + r.width; x++) {
                for (let y = r.y; y < r.y + r.height; y++) {
                    if (canSee(this.dungeon, this.cell, { i: x, j: y }, LIT_SIGHT)) {
                        visible.add(cellKey(x, y));
                        seen = true;
                    }
                }
            }
            const distance = Math.hypot(r.x + r.width / 2 - i, r.y + r.height / 2 - j);
            if (seen && (!glowing || distance < glowing.distance)) glowing = { r, distance };
        }
        if (glowing) {
            const { r } = glowing;
            this.roomFill.position.set(this.toWorld(r.x + r.width / 2), 5, this.toWorld(r.y + r.height / 2));
            this.roomFill.distance = (Math.hypot(r.width, r.height) * SQUARE_SIZE) / 2 + 5;
            this.roomFill.intensity = 3;
        } else {
            this.roomFill.intensity = 0;
        }
        this.visibleCells = visible;

        for (const entry of this.instanced) {
            for (const piece of entry.pieces) {
                piece.shown = !piece.removed && piece.cells.some((c) => visible.has(c)) && piece.regions.some((r) => this.revealed.has(r));
            }
            this.packInstanced(entry);
        }

        for (const entry of this.cellObjects) {
            entry.object.visible = entry.cells.some((c) => visible.has(c)) && entry.regions.some((r) => this.revealed.has(r));
        }

        // The map is drawn with every explored square, even those in view, so the drawing only changes
        // when new squares are explored; the sheet itself is cut away under the 3D floor (parchment.js).
        const remembered = new Set();
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                if (grid[x][y] !== EMPTY && this.revealed.has(this.regionOf(x, y))) remembered.add(cellKey(x, y));
            }
        }
        this.parchment.update(remembered, this.items.filter((it) => !it.collected), visible);

        // The pooled lights go to the torches in sight nearest the hero.
        const hero = this.cellToWorld(i, j);
        const inSight = this.torches.filter((t) => (t.model.visible = visible.has(t.cell)));
        inSight.sort((a, b) => a.flame.distanceToSquared(hero) - b.flame.distanceToSquared(hero));
        this.torchLights.forEach((light, k) => {
            light.userData.torch = inSight[k] ?? null;
            if (inSight[k]) light.position.copy(inSight[k].flame);
        });
    },

    isVisible(i, j) {
        return this.visibleCells.has(cellKey(i, j));
    },

    inLitRoom(i, j) {
        const room = this.roomIndex[i]?.[j] ?? -1;
        return room >= 0 && this.plan.litRooms.includes(room);
    },

    // Whether the hero can see a square (a monster on it): within reach of the hero's own light, or
    // anywhere in an explored torch-lit room in a straight line.
    heroSees({ i, j }) {
        if (canSee(this.dungeon, this.cell, { i, j }, lightRadius(this.hero))) return true;
        return this.inLitRoom(i, j) && this.revealed.has(this.regionOf(i, j)) && canSee(this.dungeon, this.cell, { i, j }, LIT_SIGHT);
    },
};
