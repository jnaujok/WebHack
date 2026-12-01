// Icon Studio: renders item icons for things the Ultimate RPG Items pack has no icon for, in its
// style (soft, flat-shaded, lit from above, on a transparent 128 px square). Open
// /icon-studio.html; window.renderIcons() returns { name: dataURL }.
import * as THREE from 'three';
import { preloadModels, getModel } from './models.js';
import { createStaff } from './player.js';

const SIZE = 128;
const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...extra });

// ---- Home-made models (no kit has these) ----

function socks() {
    const group = new THREE.Group();
    const wool = flat(0xd8cfb8);
    const grime = flat(0x9a8a6a);
    const stripe = flat(0xb03030);
    for (const [x, z, turn] of [[-0.06, 0, 0.15], [0.07, -0.05, -0.2]]) {
        const sock = new THREE.Group();
        const path = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0.42, 0), new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0, 0.06, 0.02),
            new THREE.Vector3(0.0, 0.0, 0.1), new THREE.Vector3(0, 0, 0.24),
        ]);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 24, 0.055, 10, false), wool);
        const toe = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), grime);
        toe.position.set(0, 0, 0.24);
        const heel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), grime);
        heel.position.set(0, 0.03, -0.0);
        sock.add(tube, toe, heel);
        for (const y of [0.36, 0.31]) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 6, 16), stripe);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = y;
            sock.add(ring);
        }
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 16), wool);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = 0.42;
        sock.add(cuff);
        sock.position.set(x, 0, z);
        sock.rotation.y = turn;
        group.add(sock);
    }
    return group;
}

function earplugs() {
    const group = new THREE.Group();
    const wax = flat(0xe8b030, { emissive: 0x302000 });
    const cord = flat(0x4060c0);
    const ends = [new THREE.Vector3(-0.12, 0, 0), new THREE.Vector3(0.12, 0.02, 0.04)];
    for (const [k, end] of ends.entries()) {
        const plug = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.06, 4, 10), wax);
        plug.position.copy(end);
        plug.rotation.z = k ? -0.5 : 0.5;
        const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12), wax);
        flange.position.set(0, -0.05, 0);
        plug.add(flange);
        group.add(plug);
    }
    const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.14, -0.05, 0), new THREE.Vector3(-0.06, -0.2, 0.06), new THREE.Vector3(0.06, -0.18, -0.04), new THREE.Vector3(0.14, -0.04, 0.04),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.008, 6, false), cord));
    return group;
}

function bifocals() {
    const group = new THREE.Group();
    const gold = flat(0xd8a830, { metalness: 0.3, roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xa8d8f0, transparent: true, opacity: 0.55, roughness: 0.2, flatShading: true });
    const split = flat(0x6890a8);
    for (const x of [-0.075, 0.075]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 24), gold);
        rim.position.x = x;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.058, 24), glass);
        lens.position.x = x;
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.004, 0.004), split); // the bifocal join
        line.position.set(x, -0.012, 0.002);
        group.add(rim, lens, line);
    }
    const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12, Math.PI), gold);
    bridge.position.y = 0.01;
    group.add(bridge);
    for (const x of [-0.135, 0.135]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.2), gold);
        arm.position.set(x, 0.01, -0.1);
        group.add(arm);
    }
    return group;
}

function cape() {
    // A cloak hanging in folds: a bent, flared sheet with a gold clasp at the collar.
    const width = 24;
    const height = 18;
    const geometry = new THREE.PlaneGeometry(1, 1, width, height);
    const pos = geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) {
        const u = pos.getX(k) + 0.5; // 0..1 across
        const v = pos.getY(k) + 0.5; // 0 at the hem, 1 at the collar
        const spread = 0.28 + 0.32 * (1 - v); // narrow at the shoulders, flared at the hem
        const angle = (u - 0.5) * Math.PI * 0.9;
        const fold = Math.sin(u * Math.PI * 7) * 0.03 * (1 - v);
        pos.setXYZ(k, Math.sin(angle) * spread, v * 1.0, -Math.cos(angle) * spread * 0.55 + fold);
    }
    geometry.computeVertexNormals();
    const cloth = new THREE.Mesh(geometry, flat(0x6a2a8a, { side: THREE.DoubleSide }));
    const lining = new THREE.Mesh(geometry, flat(0xb02838, { side: THREE.BackSide }));
    lining.scale.setScalar(0.995);
    const group = new THREE.Group();
    group.add(cloth, lining);
    const gold = flat(0xe0b040, { metalness: 0.3, roughness: 0.5 });
    for (const x of [-0.07, 0.07]) {
        const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), gold);
        clasp.position.set(x, 0.97, 0.02);
        group.add(clasp);
    }
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), gold);
    chain.rotation.z = Math.PI / 2;
    chain.position.set(0, 0.97, 0.03);
    group.add(chain);
    return group;
}

// A flame on top of a candle or torch (the props come unlit). `size` is its height in metres.
function withFlame(object, size, sink = 0) {
    const group = new THREE.Group();
    group.add(object);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const top = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y - sink, (box.min.z + box.max.z) / 2);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(size * 0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff8a20 }));
    outer.scale.set(1, 1.9, 1);
    outer.position.copy(top).add(new THREE.Vector3(0, size * 0.5, 0));
    const inner = new THREE.Mesh(new THREE.SphereGeometry(size * 0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe080 }));
    inner.scale.set(1, 1.8, 1);
    inner.position.copy(top).add(new THREE.Vector3(0, size * 0.36, 0.01));
    group.add(outer, inner);
    return group;
}

// The staff at its true thickness is a hairline at 128 px: thickened for the icon, as the pack's are.
function chunkyStaff() {
    const staff = createStaff();
    for (const part of staff.children) part.scale.set(2.6, 1, 2.6);
    staff.children[1].scale.multiplyScalar(1.4);
    return staff;
}

// ---- What to render: [file name, () => object, rotation (radians) of the object for the shot] ----
const HOOD = 'character-outfits/parts/Male_Ranger_Head_Hood.gltf';
const LANTERN = 'fantasy-props/Lantern_Wall.gltf';
const CANDLE = 'fantasy-props/Candle_2.gltf';
const TORCH = 'fantasy-props/Torch_Metal.gltf';
const SHOTS = [
    ['Staff', chunkyStaff, [0, 0, -Math.PI / 4]],
    ['Hood', () => getModel(HOOD), [0.1, 0.6, 0]],
    ['Cape', cape, [0.25, 0.6, 0.06]],
    ['Socks', socks, [0.25, -1.1, 0]],
    ['Earplugs', earplugs, [0.5, 0.3, 0]],
    ['Bifocals', bifocals, [0.35, -0.45, 0]],
    ['Lantern', () => getModel(LANTERN), [0.1, 0.6, 0]],
    ['Candle', () => withFlame(getModel(CANDLE), 0.05), [0.2, 0.5, 0]],
    ['Torch', () => withFlame(getModel(TORCH), 0.22, 0.12), [0, 0.4, -Math.PI / 6]],
];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE * 2, SIZE * 2); // drawn at twice the size, then shrunk, for smooth edges
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

function shoot(object, rotation) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-1, 2, 2);
    scene.add(sun);
    const holder = new THREE.Group();
    holder.add(object);
    holder.rotation.set(...rotation);
    scene.add(holder);
    holder.updateMatrixWorld(true);
    // Centre it, and frame it to fill most of the square (as the pack's icons do).
    const box = new THREE.Box3().setFromObject(holder);
    const center = box.getCenter(new THREE.Vector3());
    holder.position.sub(center);
    const size = box.getSize(new THREE.Vector3());
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
    const half = Math.max(size.x, size.y) * 0.56;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const small = document.createElement('canvas');
    small.width = small.height = SIZE;
    const ctx = small.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
    return small.toDataURL('image/png');
}

await preloadModels([HOOD, LANTERN, CANDLE, TORCH]);
window.renderIcons = () => {
    const out = {};
    const shelf = document.getElementById('out');
    shelf.replaceChildren();
    for (const [name, make, rotation] of SHOTS) {
        out[name] = shoot(make(), rotation);
        const figure = document.createElement('figure');
        const img = document.createElement('img');
        img.src = out[name];
        figure.append(img, document.createTextNode(name));
        shelf.append(figure);
    }
    return out;
};
window.renderIcons();
window.iconsReady = true;
