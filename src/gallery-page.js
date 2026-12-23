// The Rogues' Gallery: a live contact sheet of every monster, in a grid by the floor it first appears on.
// Open /gallery.html while the server runs. The monsters are the game's own (createTypeModel), so
// the sheet always shows what the game draws; ones made in both a male and a female body show both.
//
// One canvas covers the window and draws each monster in view into its own cell. A cell's models are
// downloaded when it comes near the window. Clicking one fills the window with it, to turn and zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { monstersByFloor, floorsText, healthText } from './gallery.js';
import { BOSSES, bossName } from './bosses.js';
import { bandFor, startsBand } from './depth-bands.js';
import { generatedModelPaths, generatedMonsterPaths } from './generated-characters.js';
import { preloadModels } from './models.js';
/* global showProblem */ // gallery.html
import { createTypeModel, ownModelPaths, MONSTER_MODEL_PATHS, setHeadFit, HEAD_FIT_PATH } from './monsters.js';

const TURN_SPEED = 0.45; // radians a second
const REPEAT_EVERY = 2.2; // seconds between blows, or flinches, when that is what they are all doing
const LOOK_DOWN = 0.2; // radians: the camera's angle above each monster
const FIELD = 24; // degrees
const GAP = 0.15; // metres between a male and a female side by side

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a48, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
sun.position.set(-1.5, 2.5, 2.5);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(FIELD, 1, 0.01, 200);

const capitalised = (text) => text[0].toUpperCase() + text.slice(1);
const element = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const metres = (height) => (height < 0.995 ? `${Math.round(height * 100)} cm` : `${height.toFixed(1)} m`);

// ---- The grid ----

const nameOf = ({ type, role }) => (role === 'boss' ? BOSSES[type.key].title : capitalised(type.name));

/** Where a monster is met: 'Floors 2 to 17', 'Boss, floor 4', 'Fights beside The Sexton, floor 4'. */
function whereabouts(monster) {
    const floors = floorsText(monster);
    if (monster.role === 'wild') return floors;
    const part = monster.role === 'boss' ? 'Boss' : monster.boss ? `Fights beside ${bossName({ key: monster.boss })[0]}` : 'Guest star in the reruns';
    return `${part}, ${floors.toLowerCase()}`;
}

function buildCell(monster) {
    const { type, role } = monster;
    const node = element('div', `cell ${role}`);
    node.tabIndex = 0;
    node.setAttribute('role', 'button');
    const stage = element('div', 'stage');
    const about = element('div', 'about');
    const size = element('div', 'facts', healthText(monster));
    about.append(element('div', 'name', nameOf(monster)), element('div', 'facts', whereabouts(monster)), size);
    node.append(stage, about);
    return { monster, node, stage, size, models: null, turntable: new THREE.Group(), turn: -0.5, held: false, repeatIn: 0 };
}

const cells = [];
for (const { depth, monsters } of monstersByFloor()) {
    const heading = element('h2', '', `Floor ${depth}`);
    if (depth === 1 || startsBand(depth)) heading.append(element('span', '', bandFor(depth).name));
    const grid = element('div', 'grid');
    for (const monster of monsters) {
        const cell = buildCell(monster);
        cells.push(cell);
        grid.append(cell.node);
    }
    document.getElementById('floors').append(heading, grid);
}

// ---- The monsters ----

/** The space a posed monster takes up, without its hidden health bar: a THREE.Box3 in world space. */
function boundsOf(object) {
    const bounds = new THREE.Box3();
    const box = new THREE.Box3();
    object.updateMatrixWorld(true);
    object.traverseVisible((o) => {
        if (!o.isMesh) return;
        if (o.isSkinnedMesh) {
            o.computeBoundingBox(); // as posed now
            box.copy(o.boundingBox);
        } else {
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            box.copy(o.geometry.boundingBox);
        }
        bounds.union(box.applyMatrix4(o.matrixWorld));
    });
    return bounds;
}

function makeModel(type, body) {
    const model = createTypeModel(type, body);
    model.setRevealed?.(true); // a mimic shows its teeth
    model.update(0.01, camera, false);
    return model;
}

/** Builds a cell's monster (its files are loaded), and works out where the camera stands to see it. */
function fillCell(cell, bodies) {
    const { type } = cell.monster;
    cell.bodies = bodies;
    cell.models = bodies.map((body) => makeModel(type, body));
    const height = Math.max(...cell.models.map((model) => boundsOf(model.group)).map((box) => box.max.y - box.min.y));
    // Everywhere it gets to while idle, so a bat bobbing in the air stays in its cell.
    const bounds = cell.models.map((model) => {
        const box = new THREE.Box3();
        for (let k = 0; k < 6; k++) {
            model.update(0.21, camera, false);
            box.union(boundsOf(model.group));
        }
        return box;
    });
    if (cell.models.length === 2) {
        // Side by side, with the middle of the pair on the turntable's axis.
        const [left, right] = bounds;
        const width = left.max.x - left.min.x + GAP + right.max.x - right.min.x;
        const shifts = [-width / 2 - left.min.x, width / 2 - right.max.x];
        cell.models.forEach((model, k) => {
            model.group.position.x = shifts[k];
            bounds[k].translate(new THREE.Vector3(shifts[k], 0, 0));
        });
    }
    cell.models.forEach((model) => cell.turntable.add(model.group));
    const all = bounds.reduce((sum, box) => sum.union(box), new THREE.Box3());
    const reach = Math.hypot(Math.max(-all.min.x, all.max.x), Math.max(-all.min.z, all.max.z)); // the farthest a turn swings it out
    cell.view = { middle: (all.min.y + all.max.y) / 2, tall: all.max.y - all.min.y, reach };
    cell.height = metres(height);
    cell.size.textContent += `, ${cell.height} tall`;
}

const downloads = await fetch('/model-downloads.json').then((r) => r.json()).catch(() => ({}));
const available = new Set(generatedModelPaths(downloads));
setHeadFit(await fetch(HEAD_FIT_PATH).then((r) => (r.ok ? r.json() : null)).catch(() => null)); // where the bosses' hats sit
const kits = preloadModels(MONSTER_MODEL_PATHS, null, downloads); // what monsters without a model of their own are drawn with

async function loadCell(cell) {
    const { type } = cell.monster;
    const own = ownModelPaths(type).filter((path) => available.has(path));
    const files = own.length ? own : generatedMonsterPaths(type.look ?? type.key).filter((path) => available.has(path));
    const both = ['male', 'female'].filter((body) => files.some((path) => path.endsWith(`-${body}.glb`)));
    await Promise.all([kits, preloadModels(files, null, downloads)]);
    fillCell(cell, both.length ? both : ['male']);
}

// Each cell's files are asked for once, by whichever comes first: scrolling near it or stepping to it.
const ensureLoaded = (cell) => (cell.loading ??= loadCell(cell));

const near = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        ensureLoaded(cells.find((cell) => cell.node === target));
    }
}, { rootMargin: '600px' });
for (const { node } of cells) near.observe(node);

canvas.addEventListener('webglcontextlost', () => showProblem('The graphics card stopped drawing (WebGL context lost).'));

// ---- Controls ----

let move = 'idle'; // what the monsters do: idle, move, attack, hurt or die
const selectors = [...document.querySelectorAll('.moves')]; // one over the grid, one in the close-up
for (const selector of selectors) {
    selector.value = move; // a reload keeps the old choice otherwise
    selector.addEventListener('change', () => {
        move = selector.value;
        for (const other of selectors) other.value = move;
        for (const cell of cells) {
            cell.repeatIn = closeUp ? 0 : Math.random() * REPEAT_EVERY; // not all in step
            if (cell.dying) revive(cell);
        }
    });
}

/** Stands a dead monster up again: a new model, since dying can't be undone. */
function revive(cell) {
    cell.dying = false;
    cell.models = cell.models.map((old, k) => {
        const model = makeModel(cell.monster.type, cell.bodies[k]);
        model.group.position.copy(old.group.position);
        cell.turntable.remove(old.group);
        old.group.traverse((o) => {
            for (const m of [o.material ?? []].flat()) if (!m.userData.shared) m.dispose();
            if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
            o.skeleton?.dispose();
        });
        cell.turntable.add(model.group);
        return model;
    });
}

for (const cell of cells) {
    let dragged = 0;
    cell.stage.addEventListener('pointerdown', (e) => {
        cell.held = true;
        dragged = 0;
        cell.stage.setPointerCapture(e.pointerId);
    });
    cell.stage.addEventListener('pointermove', (e) => {
        if (!cell.held) return;
        cell.turn += e.movementX * 0.012;
        dragged += Math.abs(e.movementX);
    });
    for (const end of ['pointerup', 'pointercancel']) cell.stage.addEventListener(end, () => (cell.held = false));
    cell.node.addEventListener('click', () => {
        if (dragged < 5) openCloseUp(cell);
        dragged = 0;
    });
    cell.node.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        openCloseUp(cell);
    });
}

// ---- The close-up ----

const page = Object.fromEntries(['backdrop', 'card', 'tools', 'previous', 'next', 'close'].map((id) => [id, document.getElementById(id)]));
const closeCamera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
const orbit = new OrbitControls(closeCamera, page.backdrop);
orbit.enableDamping = true;
orbit.enabled = false;
const squares = new THREE.GridHelper(20, 20, 0x8a7a66, 0x5a4e42); // 1 m squares
squares.material.transparent = true;
squares.material.opacity = 0.5;
let closeUp = null; // the cell being looked at, or null for the grid

function showCard({ monster, height }) {
    const { type, role } = monster;
    const { count = 1, sides, bonus } = type.damage;
    const damage = type.inert || type.noAttack ? 'never attacks' : `${count}d${sides}${bonus ? `+${bonus}` : ''} damage`;
    page.card.querySelector('h2').textContent = nameOf(monster);
    page.card.querySelector('.facts').textContent = whereabouts(monster);
    page.card.querySelector('.stats').textContent = [healthText(monster), `${type.armor} armor`, damage, height && `${height} tall`].filter(Boolean).join(' · ');
    page.card.querySelector('.intro').textContent = role === 'boss' ? BOSSES[type.key].intro : '';
}

/** Stands the close-up camera where the whole monster fits, looking at its front a little from the side. */
function frameCloseUp({ view: { middle, tall, reach } }) {
    const slope = Math.tan((closeCamera.fov / 2) * (Math.PI / 180));
    const distance = Math.max(tall / 2 / slope, reach / (slope * (innerWidth / innerHeight))) * 1.5 + reach * 0.5;
    orbit.target.set(0, middle, 0);
    closeCamera.position.set(-0.4, 0.25, 0.9).normalize().multiplyScalar(distance).add(orbit.target);
    orbit.minDistance = distance * 0.12;
    orbit.maxDistance = distance * 4;
    orbit.update();
}

async function openCloseUp(cell) {
    closeUp = cell;
    document.body.classList.add('close-up');
    for (const part of [page.backdrop, page.card, page.tools]) part.hidden = false;
    page.close.focus({ preventScroll: true });
    orbit.enabled = true;
    cell.turntable.rotation.y = 0;
    showCard(cell);
    await ensureLoaded(cell);
    if (closeUp !== cell) return; // already looking at another
    showCard(cell);
    frameCloseUp(cell);
}

function shutCloseUp() {
    const { node } = closeUp;
    closeUp = null;
    orbit.enabled = false;
    document.body.classList.remove('close-up');
    for (const part of [page.backdrop, page.card, page.tools]) part.hidden = true;
    node.scrollIntoView({ block: 'nearest' });
    node.focus({ preventScroll: true });
}

const step = (by) => openCloseUp(cells[(cells.indexOf(closeUp) + by + cells.length) % cells.length]);
page.previous.addEventListener('click', () => step(-1));
page.next.addEventListener('click', () => step(1));
page.close.addEventListener('click', shutCloseUp);
addEventListener('keydown', (e) => {
    if (!closeUp || (e.target.tagName === 'SELECT' && e.key !== 'Escape')) return;
    if (e.key === 'Escape') shutCloseUp();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
});

// ---- Drawing ----

const still = matchMedia('(prefers-reduced-motion: reduce)');

function animate(cell, dt, eye) {
    if (cell.dying && cell.models.every((model) => model.isGone())) {
        revive(cell);
        cell.repeatIn = 1;
    }
    cell.repeatIn -= dt;
    if (cell.repeatIn <= 0 && !cell.dying) {
        cell.repeatIn = REPEAT_EVERY;
        for (const model of cell.models) {
            if (move === 'attack') model.attack(cell.monster.type.windup);
            else if (move === 'hurt') model.hurt(1);
            else if (move === 'die') model.die();
        }
        cell.dying = move === 'die';
    }
    for (const model of cell.models) model.update(dt, eye, move === 'move');
}

function drawCloseUp(dt) {
    closeCamera.aspect = canvas.width / canvas.height;
    closeCamera.updateProjectionMatrix();
    orbit.update();
    animate(closeUp, dt, closeCamera);
    renderer.setViewport(0, 0, document.documentElement.clientWidth, innerHeight);
    scene.add(closeUp.turntable, squares);
    renderer.render(scene, closeCamera);
    scene.remove(closeUp.turntable, squares);
}

function drawCell(cell, rect) {
    const { middle, tall, reach } = cell.view;
    camera.aspect = rect.width / rect.height;
    const slope = Math.tan((FIELD / 2) * (Math.PI / 180));
    // Far enough back to fit its height and its width as it turns, whichever needs more room.
    const distance = Math.max((tall / 2 + reach * Math.sin(LOOK_DOWN)) / slope, reach / (slope * camera.aspect)) * 1.08 + reach * 0.5;
    camera.position.set(0, middle + Math.sin(LOOK_DOWN) * distance, Math.cos(LOOK_DOWN) * distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    const box = [rect.left, innerHeight - rect.bottom, rect.width, rect.height];
    renderer.setViewport(...box);
    renderer.setScissor(...box);
    scene.add(cell.turntable);
    renderer.render(scene, camera);
    scene.remove(cell.turntable);
}

let last = performance.now();
function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { clientWidth } = document.documentElement;
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.floor(clientWidth * ratio) || canvas.height !== Math.floor(innerHeight * ratio)) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(clientWidth, innerHeight);
    }
    // The canvas scrolls with the page (so a late frame never slides against its cells) and is moved
    // back over the window each frame.
    const top = -canvas.parentElement.getBoundingClientRect().top;
    canvas.style.transform = `translateY(${top}px)`;
    renderer.setScissorTest(false);
    renderer.clear();
    if (closeUp) {
        if (closeUp.models) drawCloseUp(dt);
        return;
    }
    renderer.setScissorTest(true);
    for (const cell of cells) {
        if (!cell.models) continue;
        const rect = cell.stage.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > innerHeight) continue;
        if (!cell.held && !still.matches) cell.turn += dt * TURN_SPEED;
        cell.turntable.rotation.y = cell.turn;
        animate(cell, dt, camera);
        drawCell(cell, rect);
    }
}
renderer.setAnimationLoop(frame);
