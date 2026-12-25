// The rendering test scene (/render-test.html): one small chamber with something of every kind the
// drawing pipeline has to get right, always the same and seen from the same place, so two pictures
// can be compared. Rough rock, polished metal, a slime that lets light through, shallow water, a
// glowing ember and a lit torch, which stands in for the low sun a dungeon does not have.
//
// The boxes switch the features of render/features.js. In the address: ?graphics=high, ?off=bloom,haze,
// ?view=normals, and ?still to draw only when told to (window.renderTest.draw(frames)).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { aglow, installSurfaces, lambert, phong } from './render/surfaces.js';
import { Pipeline } from './render/pipeline.js';
import { fleshy, rimmed } from './render/living.js';
import { CURVES, FEATURES, VIEWS } from './render/features.js';
import { CHOICES, LEVEL_NAMES } from './render/quality.js';
import { createTorch } from './player.js';
import { createPoolWater } from './props.js';

installSurfaces();
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0.6, 3.6, 7.2);
const ambient = new THREE.HemisphereLight(0x8a93b8, 0x4a4038, 0.55);
scene.add(ambient);

function add(geometry, material, x, y, z, { shadow = true } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
}

// The chamber: a stone floor with a pool sunk into it (x 0..4, z -1..3), and two walls.
const stone = lambert({ color: 0x8a8480, finish: 'stone' });
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
add(box(6, 0.6, 12), stone, -3, -0.3, 0);
add(box(4, 0.6, 5), stone, 2, -0.3, -3.5);
add(box(4, 0.6, 3), stone, 2, -0.3, 4.5);
add(box(2, 0.6, 12), stone, 5, -0.3, 0);
add(box(4, 0.2, 4), stone, 2, -0.6, 1);
add(box(12, 4, 0.4), stone, 0, 2, -4.2);
add(box(0.4, 4, 12), stone, -5.2, 2, 0);
add(box(0.4, 3.2, 0.4), stone, -1.2, 1.6, -2.2); // a pillar, to throw a long shadow

const rockShape = mergeVertices(new THREE.IcosahedronGeometry(0.9, 9).deleteAttribute('uv').deleteAttribute('normal'));
const at = new THREE.Vector3();
for (let k = 0; k < rockShape.attributes.position.count; k++) {
    at.fromBufferAttribute(rockShape.attributes.position, k);
    const swell = 1 + 0.12 * Math.sin(at.x * 4.1 + 1) * Math.sin(at.y * 3.7) + 0.09 * Math.sin(at.z * 6.3 + at.x * 2);
    rockShape.attributes.position.setXYZ(k, at.x * swell, at.y * swell * 0.75, at.z * swell);
}
rockShape.computeVertexNormals();
add(rockShape, lambert({ color: 0x77706a, finish: 'stone' }), -3.2, 0.55, 0.6);
add(new THREE.SphereGeometry(0.55, 48, 32), phong({ color: 0xc8ccd4, metalness: 0.9, shininess: 160, specular: 0xffffff }), -1.4, 0.55, 1.9);
add(box(0.9, 0.9, 0.9), lambert({ color: 0x8a5a30, finish: 'wood' }), -3.6, 0.45, -2.6);
const slime = add(new THREE.SphereGeometry(0.6, 40, 28).scale(1, 0.8, 1), fleshy(lambert({ color: 0x4faa38 }), 0x90ff50, 0.35), -0.6, 0.48, -0.4);
rimmed(slime);
const candle = add(new THREE.CylinderGeometry(0.13, 0.15, 0.7, 24), fleshy(lambert({ color: 0xe8d8a8 }), 0xffd8a0, 0.12), 0.5, 0.35, -1.7); // wax, near the flame
const ember = add(new THREE.SphereGeometry(0.16, 24, 16), aglow(new THREE.MeshBasicMaterial({ color: 0xff5a18 })), 3.2, 0.16, -2, { shadow: false });
const stepStone = add(box(0.5, 0.5, 0.5), stone, 3, -0.25, 1.6); // half under water

const waters = [[1, 0], [3, 0], [1, 2], [3, 2]].map(([x, z]) => {
    const water = createPoolWater();
    water.group.position.set(x, -0.14, z);
    scene.add(water.group);
    return water;
});
const torch = createTorch({ radius: 11 });
torch.group.position.set(0.2, 1.7, -2.6);
scene.add(torch.group);

const pipeline = new Pipeline(renderer, scene, camera, { ambient, search: location.search });
pipeline.rebuild();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.update();
addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    pipeline.rebuild();
});

// ---- The panel ----
const panel = document.getElementById('panel');
const choose = (label, options, value, onPick) => {
    const row = document.createElement('label');
    const select = document.createElement('select');
    for (const [key, name] of options) select.add(new Option(name, key, false, key === value));
    select.addEventListener('change', () => onPick(select.value));
    row.append(label, select);
    panel.append(row);
};
choose('Graphics', CHOICES.map((c) => [c, LEVEL_NAMES[c]]), pipeline.governor.choice, (c) => pipeline.governor.choose(c));
choose('Show', VIEWS.map((v) => [v, v]), pipeline.view, (v) => (pipeline.view = v));
choose('Tone curve', CURVES.map((c) => [c, c === 'aces' ? 'ACES' : "the game's own"]), pipeline.features.tone.curve, (c) => (pipeline.features.tone.curve = c));
for (const [key, { name }] of Object.entries(FEATURES)) {
    const row = document.createElement('label');
    const tick = Object.assign(document.createElement('input'), { type: 'checkbox', checked: pipeline.features.on[key] });
    tick.addEventListener('change', () => pipeline.features.set(key, tick.checked));
    row.append(tick, ` ${name}`);
    panel.append(row);
}

// ---- Drawing ----
const STEP = 1 / 60;
function step(dt) {
    torch.update(dt);
    for (const water of waters) water.update(dt);
    pipeline.render(dt);
}
const still = new URLSearchParams(location.search).has('still');
panel.hidden = still;
window.renderTest = {
    pipeline, renderer, scene, camera, slime, candle, ember, stepStone,
    /** Draws `frames` frames, a 60th of a second each, whatever the clock says. */
    draw(frames = 1) {
        for (let k = 0; k < frames; k++) step(STEP);
    },
};
let last = performance.now();
if (!still) {
    renderer.setAnimationLoop(() => {
        const now = performance.now();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        controls.update();
        pipeline.tick();
        step(dt);
    });
}
