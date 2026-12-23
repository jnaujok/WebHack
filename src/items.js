// Pick-up models: a red health potion and a pile of coins. They use the Fantasy Props kit at its
// real size (a 26 cm flask, a 20-28 cm pile of coins) when loaded, and fall back to primitives
// drawn larger than life otherwise. At real size they are only a few pixels from the overhead
// camera, so instead of enlarging them they glow: their own colours lit up, a soft halo and a pool
// of light on the floor, gently pulsing.
import * as THREE from 'three';
import { getModel, isLoaded } from './models.js';
import { POTIONS, POTION_MODEL_PATHS } from './potions.js';

const POTION_MODEL = 'fantasy-props/Potion_2.gltf';
const SMALL_PILE_MODEL = 'fantasy-props/Coin_Pile.gltf';
const LARGE_PILE_MODEL = 'fantasy-props/Coin_Pile_2.gltf';
const LARGE_PILE = 100; // copper pieces and up show the bigger pile

/** The files pick-ups need, for preloading. */
export const ITEM_MODEL_PATHS = [...new Set([POTION_MODEL, SMALL_PILE_MODEL, LARGE_PILE_MODEL, ...POTION_MODEL_PATHS])];

const glass = new THREE.MeshPhongMaterial({
    color: 0xcfe8ff,
    transparent: true,
    opacity: 0.35,
    shininess: 120,
    specular: 0xffffff,
    depthWrite: false,
});
const potionLiquid = new THREE.MeshLambertMaterial({ color: 0xd01818, emissive: 0x700808 });
const cork = new THREE.MeshLambertMaterial({ color: 0x8a6a40 });
const goldMaterial = new THREE.MeshPhongMaterial({
    color: 0xe0b030,
    emissive: 0x4a3200,
    shininess: 90,
    specular: 0xfff0a0,
});
const coinGeometry = new THREE.CylinderGeometry(0.07, 0.07, 0.018, 16);

const PRIMITIVE_SCALE = 1.8; // the primitive fallbacks are drawn larger than life
const POP_SECONDS = 0.25; // grow in when dropped
const COLLECT_SECONDS = 0.35; // float up and shrink away when picked up

// Shared behaviour: gentle bob and spin, pop-in on spawn, fly-up when collected.
// A soft round glow, shared by every halo and floor pool (tinted per item).
let glowTexture = null;
function getGlowTexture() {
    if (glowTexture) return glowTexture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glowTexture = new THREE.CanvasTexture(canvas);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    return glowTexture;
}
const glowMaterial = (color, opacity) =>
    new THREE.MeshBasicMaterial({
        map: getGlowTexture(),
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });

// The model's materials, made to glow with their own texture colours. One glowing copy per
// material, shared by every item (and kept across levels, like the models themselves).
const glowingCopies = new Map();
function makeGlow(model, strength) {
    model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = [o.material].flat().map((m) => {
            if (!glowingCopies.has(m)) {
                const copy = m.clone();
                copy.emissive = new THREE.Color(strength, strength, strength);
                copy.emissiveMap = m.map ?? null;
                copy.userData.shared = true;
                glowingCopies.set(m, copy);
            }
            return glowingCopies.get(m);
        });
        if (o.material.length === 1) o.material = o.material[0];
    });
    return model;
}

function animatedItem(content, { spin, bob, baseY, scale: displayScale = 1, glow = null }) {
    const group = new THREE.Group();
    const holder = new THREE.Group();
    holder.add(content);
    group.add(holder);

    // Halo around the item and a pool of light on the floor under it.
    let halo = null;
    let pool = null;
    if (glow) {
        halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: glow.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.scale.setScalar(glow.halo);
        halo.position.y = glow.height;
        group.add(halo);
        pool = new THREE.Mesh(new THREE.PlaneGeometry(glow.pool, glow.pool).rotateX(-Math.PI / 2), glowMaterial(glow.color, 0.5));
        pool.position.y = 0.02;
        group.add(pool);
    }

    let time = Math.random() * 10;
    let age = 0;
    let collectTime = -1;

    function update(dt) {
        time += dt;
        age += dt;
        holder.rotation.y += dt * spin;
        holder.position.y = (baseY + Math.sin(time * 2.5) * bob) * displayScale;
        let scale = Math.min(age / POP_SECONDS, 1);
        if (collectTime >= 0) {
            collectTime += dt;
            const p = Math.min(collectTime / COLLECT_SECONDS, 1);
            holder.position.y += p * 0.8;
            scale *= 1 - p;
        }
        holder.scale.setScalar(Math.max(scale * displayScale, 0.001));
        if (glow) {
            const pulse = 0.75 + 0.25 * Math.sin(time * 3);
            halo.material.opacity = 0.85 * pulse * scale;
            pool.material.opacity = 0.8 * pulse * scale;
        }
    }

    return {
        group,
        update,
        collect: () => (collectTime = 0),
        isGone: () => collectTime >= COLLECT_SECONDS,
    };
}

/** A potion of the given type (see potions.js): its own bottle, glowing in its own colour. */
export function createPotionModel(type = 'healing') {
    const potion = POTIONS[type] ?? POTIONS.healing;
    if (isLoaded(potion.model)) {
        return animatedItem(makeGlow(getModel(potion.model), 0.7), {
            spin: 1.2,
            bob: 0.03,
            baseY: 0.12,
            glow: { color: potion.glow, halo: 1.3, height: 0.25, pool: 1.9 },
        });
    }
    const flask = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), glass);
    const liquid = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), potionLiquid);
    liquid.position.y = -0.01;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 12), glass);
    neck.position.y = 0.17;
    const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.05, 10), cork);
    stopper.position.y = 0.25;
    liquid.renderOrder = 1; // draw the liquid before the glass around it
    body.renderOrder = neck.renderOrder = 2;
    flask.add(liquid, body, neck, stopper);
    return animatedItem(flask, { spin: 1.2, bob: 0.05, baseY: 0.35, scale: PRIMITIVE_SCALE });
}

/** The Off Switch: a big red switch on a brass plate, humming in a pale light. */
export function createSwitchModel() {
    const content = new THREE.Group();
    const add = (geometry, material, y, z = 0) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(0, y, z);
        content.add(mesh);
        return mesh;
    };
    add(new THREE.BoxGeometry(0.34, 0.46, 0.06), new THREE.MeshPhongMaterial({ color: 0xc89a40, shininess: 80, emissive: 0x3a2808 }), 0.25);
    add(new THREE.BoxGeometry(0.14, 0.24, 0.05), new THREE.MeshPhongMaterial({ color: 0x18181c, shininess: 30 }), 0.25, 0.04);
    add(new THREE.CylinderGeometry(0.035, 0.045, 0.2, 12), new THREE.MeshPhongMaterial({ color: 0xe02818, shininess: 90, emissive: 0x801008 }), 0.33, 0.13).rotation.x = Math.PI / 4;
    return animatedItem(content, { spin: 1, bob: 0.05, baseY: 0.45, scale: 1.5, glow: { color: 0xdfe8ff, halo: 2.2, height: 0.9, pool: 2.4 } });
}

/** A pile of coins (amount in copper pieces); bigger amounts make a bigger pile. */
export function createGoldModel(amount) {
    const model = amount >= LARGE_PILE ? LARGE_PILE_MODEL : SMALL_PILE_MODEL;
    if (isLoaded(model)) {
        return animatedItem(makeGlow(getModel(model), 0.5), {
            spin: 0.4,
            bob: 0.01,
            baseY: 0.01,
            glow: { color: 0xffb020, halo: 1.1, height: 0.12, pool: 1.6 },
        });
    }
    const pile = new THREE.Group();
    const coins = Math.min(5 + Math.floor(amount / 30), 18); // amount is in copper pieces
    for (let k = 0; k < coins; k++) {
        const coin = new THREE.Mesh(coinGeometry, goldMaterial);
        const ring = k < 6 ? 0 : 0.11; // a small stack in the middle, the rest scattered round it
        const angle = k * 2.4;
        coin.position.set(Math.cos(angle) * ring, (k < 6 ? k : 0) * 0.018 + 0.01, Math.sin(angle) * ring);
        coin.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4);
        pile.add(coin);
    }
    return animatedItem(pile, { spin: 0.4, bob: 0.015, baseY: 0.02, scale: PRIMITIVE_SCALE });
}
