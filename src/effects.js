// Spell effects: Mystic Bolt's diamond-shaped bolts of white energy, Flame Spurt's jet of fire and
// the healing light of a devotion. Each effect is { group, update(dt) -> stillAlive }. They glow
// with additive sprites rather than lights, so the number of lights in the scene never changes.
import * as THREE from 'three';
import { aglow, phong } from './render/surfaces.js';
import { watery } from './render/water.js';

let glowTexture = null;
function getGlowTexture() {
    if (glowTexture) return glowTexture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    glowTexture = new THREE.CanvasTexture(canvas);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    return glowTexture;
}

const glowSprite = (color, size, opacity = 1) => {
    const sprite = new THREE.Sprite(
        aglow(new THREE.SpriteMaterial({ map: getGlowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }), 1.4)
    );
    sprite.scale.setScalar(size);
    return sprite;
};

/**
 * One Mystic Bolt: a small white diamond that flies from `from` to `to` in `seconds`, curving a
 * little to one side, leaving a short fading trail. Calls `onArrive` once when it lands.
 */
export function createMysticBolt(from, to, { seconds = 0.28, curve = 0.5, onArrive = null } = {}) {
    const group = new THREE.Group();
    const diamond = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.06, 0).scale(1, 1.8, 1),
        aglow(new THREE.MeshBasicMaterial({ color: 0xffffff }))
    );
    group.add(diamond, glowSprite(0xc8d8ff, 0.45));
    const trail = Array.from({ length: 5 }, (_, k) => {
        const s = glowSprite(0xa0b8ff, 0.3 - k * 0.04, 0.5 - k * 0.08);
        group.add(s);
        return s;
    });

    const side = new THREE.Vector3().subVectors(to, from).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(curve);
    const point = (t) => new THREE.Vector3().lerpVectors(from, to, t).addScaledVector(side, Math.sin(Math.PI * t));
    let t = 0;
    let arrived = false;
    let flash = 0;
    group.position.copy(from);

    function update(dt) {
        if (!arrived) {
            t = Math.min(1, t + dt / seconds);
            const p = point(t);
            diamond.position.subVectors(p, group.position);
            diamond.lookAt(point(Math.min(1, t + 0.05)).sub(group.position).add(group.position));
            diamond.rotation.z += dt * 30;
            trail.forEach((s, k) => s.position.copy(point(Math.max(0, t - (k + 1) * 0.06))).sub(group.position));
            group.children[1].position.copy(diamond.position);
            if (t === 1) {
                arrived = true;
                onArrive?.();
            }
            return true;
        }
        // A brief white flash where it struck
        flash += dt;
        const glow = group.children[1];
        glow.scale.setScalar(0.45 + flash * 4);
        glow.material.opacity = Math.max(0, 1 - flash / 0.18);
        diamond.visible = false;
        trail.forEach((s) => (s.visible = false));
        return flash < 0.18;
    }
    return { group, update };
}

/**
 * Flame Spurt: a jet of fire from the caster's hand along `direction`, burning on the square ahead
 * for `seconds`. `group` should be placed at the caster's hand height.
 */
// The jet's colours: [hue, hue spread, saturation, lightness] of the flames, and the glow where it lands.
const JETS = {
    fire: { flames: [0.04, 0.07, 1, 0.55], core: 0xffd060 },
    cold: { flames: [0.53, 0.07, 0.8, 0.75], core: 0xc8f0ff },
    acid: { flames: [0.2, 0.08, 0.7, 0.75], core: 0xe8ffb0 },
    mind: { flames: [0.8, 0.1, 0.8, 0.7], core: 0xf0b0ff },
};
export function createFlameJet(from, to, seconds, { element = 'fire' } = {}) {
    const { flames: [hue, spread, saturation, lightness], core: coreColor } = JETS[element] ?? JETS.fire;
    const group = new THREE.Group();
    const flameColor = () => new THREE.Color().setHSL(hue + Math.random() * spread, saturation, lightness);
    const flames = Array.from({ length: 26 }, () => {
        const s = glowSprite(flameColor(), 0.4, 0.9);
        s.userData = { phase: Math.random(), speed: 0.8 + Math.random() * 0.8, wobble: new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5) };
        group.add(s);
        return s;
    });
    const core = glowSprite(coreColor, 1.6, 0.8);
    core.position.copy(to).setY(0.6);
    group.add(core);
    let age = 0;

    function update(dt) {
        age += dt;
        const fade = Math.min(1, age / 0.08) * Math.min(1, Math.max(0, (seconds - age) / 0.4));
        for (const s of flames) {
            const d = s.userData;
            d.phase = (d.phase + dt * d.speed * 2.5) % 1;
            // Most flames stream from the hand to the square ahead, then lick upwards there.
            const p = d.phase;
            const along = Math.min(1, p * 1.6);
            s.position.lerpVectors(from, to, along);
            s.position.x += d.wobble.x * 0.5 * along;
            s.position.z += d.wobble.y * 0.5 * along;
            s.position.y = THREE.MathUtils.lerp(from.y, 0.3, along) + Math.max(0, p - 0.6) * 2.2;
            s.scale.setScalar((0.25 + along * 0.6) * (1.2 - p * 0.6));
            s.material.opacity = 0.85 * fade * (1 - Math.max(0, p - 0.6) * 2);
        }
        core.material.opacity = (0.55 + 0.25 * Math.sin(age * 31)) * fade;
        core.scale.setScalar(1.4 + 0.3 * Math.sin(age * 17));
        return age < seconds;
    }
    return { group, update };
}

/** Golden-green motes rising around the hero as wounds close (`target` is followed). */
export function createHealGlow(target) {
    const group = new THREE.Group();
    const motes = Array.from({ length: 22 }, () => {
        const s = glowSprite(new THREE.Color().setHSL(0.18 + Math.random() * 0.12, 0.9, 0.65), 0.22, 0.9);
        s.userData = { angle: Math.random() * Math.PI * 2, radius: 0.3 + Math.random() * 0.35, delay: Math.random() * 0.5 };
        group.add(s);
        return s;
    });
    const halo = glowSprite(0xfff0a0, 2.2, 0.0);
    group.add(halo);
    let age = 0;
    const LIFE = 1.4;

    function update(dt) {
        age += dt;
        group.position.copy(target.position);
        for (const s of motes) {
            const d = s.userData;
            const t = Math.max(0, age - d.delay) / (LIFE - 0.5);
            d.angle += dt * 2.2;
            s.position.set(Math.cos(d.angle) * d.radius, 0.1 + t * 2.1, Math.sin(d.angle) * d.radius);
            s.material.opacity = t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0;
        }
        halo.position.y = 1;
        halo.material.opacity = 0.5 * Math.max(0, Math.sin(Math.PI * Math.min(1, age / LIFE)));
        return age < LIFE;
    }
    return { group, update };
}

/** A puff of grey smoke when a spell fizzles. */
export function createFizzle(at) {
    const group = new THREE.Group();
    group.position.copy(at);
    const puffs = Array.from({ length: 8 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0x9a9aa8, transparent: true, opacity: 0.5, depthWrite: false }));
        s.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8) };
        s.scale.setScalar(0.25);
        group.add(s);
        return s;
    });
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            for (const s of puffs) {
                s.position.addScaledVector(s.userData.v, dt);
                s.scale.setScalar(0.25 + age * 0.8);
                s.material.opacity = 0.5 * Math.max(0, 1 - age / 0.7);
            }
            return age < 0.7;
        },
    };
}

/** A gas spore's burst: a ball of orange fire that swells and fades, with flying sparks. */
export function createExplosion(at) {
    const group = new THREE.Group();
    group.position.copy(at);
    const ball = glowSprite(0xffa040, 0.5, 1);
    const core = glowSprite(0xfff0c0, 0.3, 1);
    group.add(ball, core);
    const sparks = Array.from({ length: 24 }, () => {
        const s = glowSprite(new THREE.Color().setHSL(0.05 + Math.random() * 0.08, 1, 0.6), 0.25, 1);
        s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7);
        group.add(s);
        return s;
    });
    let age = 0;
    const LIFE = 0.8;
    return {
        group,
        update(dt) {
            age += dt;
            const p = age / LIFE;
            ball.scale.setScalar(0.5 + p * 5.5);
            ball.material.opacity = Math.max(0, 1 - p);
            core.scale.setScalar(0.3 + p * 2.5);
            core.material.opacity = Math.max(0, 1 - p * 1.6);
            for (const s of sparks) {
                s.userData.v.y -= 9 * dt;
                s.position.addScaledVector(s.userData.v, dt);
                s.material.opacity = Math.max(0, 1 - p);
            }
            return age < LIFE;
        },
    };
}

// A jagged line of light from `a` to `b` (THREE.Vector3s), re-drawn every few frames so it flickers.
function jaggedPoints(a, b, jitter) {
    const segments = Math.max(4, Math.round(a.distanceTo(b) / 0.35));
    const points = [];
    for (let k = 0; k <= segments; k++) {
        const p = new THREE.Vector3().lerpVectors(a, b, k / segments);
        if (k > 0 && k < segments) p.add(new THREE.Vector3((Math.random() - 0.5) * jitter, (Math.random() - 0.5) * jitter * 0.6, (Math.random() - 0.5) * jitter));
        points.push(p);
    }
    return points;
}

/**
 * Shock: a forked bolt of lightning from the caster's hand (`from`) to where it struck (`to`), then
 * arcs racing across the water (`pool`: world positions of each wet square, at the surface) and
 * up into everyone it reached (`victims`: positions at chest height). White-blue, about half a
 * second. Each arc is a thin line threaded with glow beads, so it reads from the game camera
 * (WebGL draws lines one pixel wide however far away they are).
 */
export function createLightning(from, to, { pool = [], victims = [] } = {}) {
    const group = new THREE.Group();
    const LIFE = 0.55;
    const arcs = [];
    const addArc = (a, b, jitter, bright, delay) => {
        const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        const count = Math.max(3, Math.round(a.distanceTo(b) / 0.22));
        const beads = Array.from({ length: count }, () => {
            const bead = glowSprite(bright ? 0xcfeaff : 0x7cc4ff, bright ? 0.42 : 0.3, 0);
            group.add(bead);
            return bead;
        });
        group.add(line);
        arcs.push({ a, b, jitter, delay, line, beads, bright });
    };
    const shape = (arc) => {
        const points = jaggedPoints(arc.a, arc.b, arc.jitter);
        arc.line.geometry.setFromPoints(points);
        const along = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0);
        arc.beads.forEach((bead, k) => bead.position.copy(along.getPoint(arc.beads.length === 1 ? 0.5 : k / (arc.beads.length - 1))));
    };
    // The main bolt, doubled with a thinner fork.
    addArc(from, to, 0.5, true, 0);
    addArc(from, to, 0.9, false, 0.03);
    // Across the water: from the strike to each wet square (nearest first), then up into each victim.
    const sorted = [...pool].sort((p, q) => p.distanceTo(to) - q.distanceTo(to));
    sorted.forEach((p, k) => {
        if (k === 0) return;
        const prev = sorted.slice(0, k).reduce((best, q) => (q.distanceTo(p) < best.distanceTo(p) ? q : best));
        addArc(prev, p, 0.4, false, 0.04 + k * 0.012);
    });
    for (const v of victims) {
        const ground = sorted.length ? sorted.reduce((best, q) => (q.distanceTo(v) < best.distanceTo(v) ? q : best)) : to;
        addArc(ground, v, 0.3, true, 0.08);
    }
    arcs.forEach(shape);
    // Glows: a flash where it struck and a shimmer on every wet square.
    const flash = glowSprite(0xd8f0ff, 2.2, 1);
    flash.position.copy(to);
    group.add(flash);
    const shimmer = pool.map((p) => {
        const s = glowSprite(0x7cc8ff, 2.2, 0);
        s.position.copy(p).setY(p.y + 0.08);
        group.add(s);
        return s;
    });
    let age = 0;
    let redraw = 0.05;
    return {
        group,
        update(dt) {
            age += dt;
            redraw -= dt;
            const fade = Math.max(0, 1 - age / LIFE);
            for (const arc of arcs) {
                if (redraw <= 0) shape(arc);
                const on = age < arc.delay ? 0 : fade * (0.75 + Math.random() * 0.25);
                arc.line.material.opacity = on;
                for (const bead of arc.beads) bead.material.opacity = on * (arc.bright ? 0.9 : 0.7);
            }
            if (redraw <= 0) redraw = 0.05;
            flash.material.opacity = Math.max(0, 1 - age / 0.25);
            flash.scale.setScalar(2.2 + age * 4);
            for (const s of shimmer) s.material.opacity = 0.6 * fade * (0.6 + Math.random() * 0.4);
            if (age >= LIFE) for (const arc of arcs) arc.line.geometry.dispose();
            return age < LIFE;
        },
    };
}

/** Steam rising off water that fire boiled away (`at`: the water's surface). */
export function createSteam(at) {
    const group = new THREE.Group();
    group.position.copy(at);
    const puffs = Array.from({ length: 14 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xe8eef2, transparent: true, opacity: 0, depthWrite: false }));
        s.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5), delay: Math.random() * 0.6, x: (Math.random() - 0.5) * 1.4, z: (Math.random() - 0.5) * 1.4 };
        group.add(s);
        return s;
    });
    let age = 0;
    const LIFE = 1.8;
    return {
        group,
        update(dt) {
            age += dt;
            for (const s of puffs) {
                const d = s.userData;
                const t = Math.max(0, age - d.delay);
                s.position.set(d.x + d.v.x * t, d.v.y * t, d.z + d.v.z * t);
                s.scale.setScalar(0.4 + t * 1.1);
                s.material.opacity = t > 0 ? 0.45 * Math.max(0, 1 - t / (LIFE - 0.6)) : 0;
            }
            return age < LIFE;
        },
    };
}

/** A cold white flash spreading over water as it freezes (`at`: the surface of one square). */
export function createFrostFlash(at, delay = 0) {
    const group = new THREE.Group();
    group.position.copy(at);
    const glow = glowSprite(0xe0f6ff, 0.4, 0);
    group.add(glow);
    let age = -delay;
    return {
        group,
        update(dt) {
            age += dt;
            const t = Math.max(0, age) / 0.5;
            glow.scale.setScalar(0.4 + t * 2.4);
            glow.material.opacity = age < 0 ? 0 : 0.8 * Math.max(0, 1 - t);
            return age < 0.5;
        },
    };
}

/** Squares about to be hit: a red glow on the floor at each of `spots` that fills in over `seconds`. */
export function createDangerSquares(spots, size, seconds) {
    const group = new THREE.Group();
    const edge = new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    const fill = new THREE.MeshBasicMaterial({ color: 0xff5a20, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const plane = new THREE.PlaneGeometry(size * 0.94, size * 0.94).rotateX(-Math.PI / 2);
    const cores = spots.map((at) => {
        const base = new THREE.Mesh(plane, edge);
        base.position.copy(at).y += 0.05;
        const core = new THREE.Mesh(plane, fill);
        core.position.copy(at).y += 0.07;
        group.add(base, core);
        return core;
    });
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            for (const core of cores) core.scale.setScalar(Math.max(0.01, Math.min(1, age / seconds)));
            return age < seconds;
        },
    };
}

/** The squares the Warden's rule is about, outlined in gold (`reads` seconds faintly, then `holds` brightly). */
export function createRuleSquares(spots, size, reads, holds) {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: 0xffd860, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    const plane = new THREE.PlaneGeometry(size * 0.94, size * 0.94).rotateX(-Math.PI / 2);
    for (const at of spots) {
        const tile = new THREE.Mesh(plane, material);
        tile.position.copy(at).y += 0.05;
        group.add(tile);
    }
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            material.opacity = age < reads ? 0.2 : 0.4 + 0.1 * Math.sin(age * 8);
            return age < reads + holds;
        },
    };
}

/** Water crashing over squares (their centres in the world), standing for `seconds`, then running off. */
export function createFlood(spots, size, seconds) {
    const RISE = 0.25;
    const RUN_OFF = 1;
    const DEPTH = 0.3;
    const material = watery(phong({ color: 0x2f6078, transparent: true, opacity: 0.7, shininess: 140, specular: 0xaaccdd, emissive: 0x0a1c26, depthWrite: false }), 1.6);
    const water = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), material, spots.length);
    spots.forEach((at, n) => water.setMatrixAt(n, new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)));
    water.frustumCulled = false; // its bounds are those of a single square
    const group = new THREE.Group().add(water);
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            const depth = Math.min(1, age / RISE) * Math.min(1, Math.max(0, seconds + RUN_OFF - age) / RUN_OFF);
            water.position.y = 0.02 + DEPTH * depth + Math.sin(age * 5) * 0.02;
            material.opacity = 0.7 * Math.min(1, depth * 2);
            return age < seconds + RUN_OFF;
        },
    };
}

/** Sparks where a parried blow met the guard: a white-gold burst that falls away. */
export function createSparks(at) {
    const group = new THREE.Group();
    group.position.copy(at);
    const flash = glowSprite(0xfff4d0, 0.9, 1);
    group.add(flash);
    const sparks = Array.from({ length: 18 }, () => {
        const s = glowSprite(new THREE.Color().setHSL(0.1 + Math.random() * 0.05, 1, 0.75), 0.16, 1);
        s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6);
        group.add(s);
        return s;
    });
    let age = 0;
    const LIFE = 0.45;
    return {
        group,
        update(dt) {
            age += dt;
            flash.material.opacity = Math.max(0, 1 - age / 0.12);
            flash.scale.setScalar(0.9 + age * 4);
            for (const s of sparks) {
                s.userData.v.y -= 12 * dt;
                s.position.addScaledVector(s.userData.v, dt);
                s.material.opacity = Math.max(0, 1 - age / LIFE);
            }
            return age < LIFE;
        },
    };
}

// Shared pieces for hit sprays: one bead shape, one splat shape, one chip shape.
const beadGeometry = new THREE.SphereGeometry(1, 6, 4);
const splatGeometry = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
const chipGeometry = new THREE.TetrahedronGeometry(1, 0);
const SPLAT_SECONDS = 3; // stains fade away by then
const STAIN_OPACITY = 0.55;
// These are unlit, so in a dark room their plain colours would glow like neon.
const BEAD_SHADE = 0.6;
const STAIN_SHADE = 0.35;

/**
 * What flies out of a wounded monster (hit-responses.js gives `kind` and `colors`): `count` beads,
 * blobs, motes or chips from `at` (chest height), thrown along `dir` (away from the blow, flat), that
 * fall to `floorY`. Blood and slime leave stains that fade; dust hangs and thins; chips bounce and
 * settle. Purely for show: it never touches the game's dice.
 */
export function createHitSpray(at, floorY, { kind, colors }, dir, count) {
    const group = new THREE.Group();
    const pick = (k) => colors[Math.min(colors.length - 1, k)];
    const materials = colors.map((color) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(BEAD_SHADE), transparent: true, opacity: 1 }));
    const stainMaterials = colors.slice(0, 2).map((color) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(STAIN_SHADE), transparent: true, opacity: STAIN_OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    const bits = [];
    const stains = [];
    const slime = kind === 'slime';
    for (let n = 0; n < count; n++) {
        const speed = slime ? 1 + Math.random() * 1.5 : 1.5 + Math.random() * 2.5;
        const v = dir.clone().multiplyScalar(speed);
        v.x += (Math.random() - 0.5) * 2.2;
        v.z += (Math.random() - 0.5) * 2.2;
        v.y = (slime ? 0.8 : 1.2) + Math.random() * 2;
        if (kind === 'dust') {
            const s = glowSprite(pick(n % 3), 0.3, 0);
            s.material.blending = THREE.NormalBlending;
            s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3));
            group.add(s);
            bits.push({ mesh: s, v: v.multiplyScalar(0.25), dust: true });
            continue;
        }
        // Small enough not to hide the monster: the camera is close in a fight (close-up.js).
        const size = kind === 'chips' ? 0.035 + Math.random() * 0.035 : slime ? 0.06 + Math.random() * 0.04 : 0.03 + Math.random() * 0.03;
        const mesh = new THREE.Mesh(kind === 'chips' ? chipGeometry : beadGeometry, materials[n % 3 === 0 ? 0 : n % 3 === 1 ? 1 : 2]);
        mesh.scale.setScalar(size);
        mesh.position.copy(at);
        group.add(mesh);
        bits.push({ mesh, v, size, spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, 0) });
    }
    let age = 0;
    const ahead = new THREE.Vector3();
    return {
        group,
        update(dt) {
            age += dt;
            for (const bit of bits) {
                const { mesh, v } = bit;
                if (bit.dust) {
                    mesh.position.addScaledVector(v, dt);
                    v.multiplyScalar(Math.max(0, 1 - dt * 2));
                    mesh.scale.setScalar(0.3 + age * 0.6);
                    mesh.material.opacity = 0.4 * Math.max(0, 1 - age / 1.2);
                    continue;
                }
                if (bit.landed) {
                    if (kind === 'chips') mesh.material.opacity = Math.max(0, 1 - (age - 2) / 1.5);
                    continue;
                }
                v.y -= 9.8 * dt;
                mesh.position.addScaledVector(v, dt);
                if (kind === 'chips') {
                    mesh.rotation.x += bit.spin.x * dt;
                    mesh.rotation.y += bit.spin.y * dt;
                } else {
                    // A drop stretches along its flight, round end first.
                    ahead.copy(mesh.position).add(v);
                    mesh.lookAt(ahead);
                    const stretch = 1 + Math.min(2, v.length() * 0.25);
                    mesh.scale.set(bit.size / Math.sqrt(stretch), bit.size / Math.sqrt(stretch), bit.size * stretch);
                }
                if (mesh.position.y > floorY + 0.01) continue;
                mesh.position.y = floorY + 0.01;
                if (kind === 'chips' && !bit.bounced) {
                    bit.bounced = true;
                    v.set(v.x * 0.3, -v.y * 0.25, v.z * 0.3);
                    continue;
                }
                bit.landed = true;
                if (kind === 'chips') continue;
                // A stain where it fell, stretched the way it was going.
                mesh.visible = false;
                const stain = new THREE.Mesh(splatGeometry, stainMaterials[Math.random() < 0.6 ? 0 : 1]);
                const r = bit.size * (slime ? 1.8 : 2);
                stain.scale.set(r, 1, r * (1 + Math.min(0.8, Math.hypot(v.x, v.z) * 0.2)));
                stain.rotation.y = Math.atan2(v.x, v.z);
                stain.position.set(mesh.position.x, floorY + 0.012 + stains.length * 0.0005, mesh.position.z);
                group.add(stain);
                stains.push(stain);
            }
            const fade = Math.max(0, 1 - (age - SPLAT_SECONDS / 2) / (SPLAT_SECONDS / 2));
            for (const m of stainMaterials) m.opacity = STAIN_OPACITY * fade;
            if (age >= SPLAT_SECONDS) {
                for (const m of [...materials, ...stainMaterials]) m.dispose();
                return false;
            }
            return true;
        },
    };
}

/** `model` (a monster's, as createMonsterModel makes it) flying from one place to another in `seconds`. */
export function createFlight(model, from, to, seconds, camera) {
    const { group } = model;
    group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            group.position.lerpVectors(from, to, Math.min(1, age / seconds));
            model.update(dt, camera, true);
            return age < seconds;
        },
    };
}

/** The dark a boss wraps itself in: veils around it. The game turns and hides the group. */
export function createShroud() {
    const group = new THREE.Group();
    const veil = new THREE.MeshBasicMaterial({ color: 0x140820, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    for (const [radius, start] of [[0.75, 0], [0.95, 2.2], [0.85, 4.1]]) {
        group.add(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius, 2.3, 20, 1, true, start, 2.6).translate(0, 1.15, 0), veil));
    }
    return group;
}

/** Molten metal lying on `spots` for `seconds`, cooling as it goes. */
export function createEmbers(spots, size, seconds) {
    const material = aglow(new THREE.MeshBasicMaterial({ color: 0xff6a18, transparent: true, opacity: 0.8, depthWrite: false }));
    const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(size * 0.42, 9).rotateX(-Math.PI / 2), material, spots.length);
    spots.forEach((at, n) => pools.setMatrixAt(n, new THREE.Matrix4().makeTranslation(at.x, at.y + 0.06, at.z)));
    pools.frustumCulled = false; // its bounds are those of a single square
    let age = 0;
    return {
        group: pools,
        update(dt) {
            age += dt;
            const left = Math.max(0, 1 - age / seconds);
            material.color.setHSL(0.02 + 0.07 * left, 1, 0.3 + 0.25 * left + 0.05 * Math.sin(age * 9));
            material.opacity = Math.min(0.8, left * 4);
            return age < seconds;
        },
    };
}

/** Steam (or, in another `color`, spores) bursting up from `spots`. */
export function createSteamBlast(spots, seconds = 0.9, color = 0xe8f0f4) {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false });
    const group = new THREE.Group();
    const puffs = spots.flatMap((at) => [0, 1, 2].map((k) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), material);
        puff.position.copy(at).add(new THREE.Vector3(Math.cos(k * 2.1) * 0.45, 0.3, Math.sin(k * 2.1) * 0.45));
        group.add(puff);
        return puff;
    }));
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            const p = Math.min(1, age / seconds);
            for (const puff of puffs) {
                puff.position.y += dt * 1.8;
                puff.scale.setScalar(0.6 + p);
            }
            material.opacity = 0.6 * (1 - p);
            return p < 1;
        },
    };
}

/** Darkness lying on squares (their centres in the world). */
export function createGloom(spots, size) {
    const material = new THREE.MeshBasicMaterial({ color: 0x080314, transparent: true, opacity: 0.62, depthWrite: false });
    const gloom = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), material, spots.length);
    spots.forEach((at, n) => gloom.setMatrixAt(n, new THREE.Matrix4().makeTranslation(at.x, at.y + 0.04, at.z)));
    gloom.frustumCulled = false; // its bounds are those of a single square
    return gloom;
}

/** A unicorn's horn (over `target`, its group) lighting up: growing for `warn` seconds, then blazing until `seconds`, or until isOver(). */
export function createHornGlow(target, warn, seconds, isOver) {
    const group = new THREE.Group();
    const soft = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), soft(0xffe0ff, 0.95));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), soft(0xe060ff, 0.35));
    star.position.y = halo.position.y = 2.6;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), soft(0xe060ff, 0.7));
    ring.position.y = 0.08;
    group.add(star, halo, ring);
    let age = 0;
    return {
        group,
        update(dt) {
            age += dt;
            group.position.copy(target.position);
            const lit = Math.min(1, age / warn);
            star.scale.setScalar(0.2 + lit * (0.9 + 0.15 * Math.sin(age * 20)));
            halo.scale.setScalar(0.3 + lit * (1.2 + 0.2 * Math.sin(age * 13)));
            ring.scale.setScalar(1 + lit * 9); // it reaches as far as she can see
            ring.material.opacity = lit < 1 ? 0.7 : 0.35 + 0.25 * Math.sin(age * 10);
            return age < seconds && !isOver();
        },
    };
}
