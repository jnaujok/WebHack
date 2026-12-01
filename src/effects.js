// Spell effects: Mystic Bolt's diamond-shaped bolts of white energy, Flame Spurt's jet of fire and
// the healing light of a devotion. Each effect is { group, update(dt) -> stillAlive }. They glow
// with additive sprites rather than lights, so the number of lights in the scene never changes.
import * as THREE from 'three';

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
        new THREE.SpriteMaterial({ map: getGlowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })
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
        new THREE.MeshBasicMaterial({ color: 0xffffff })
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
export function createFlameJet(from, to, seconds, { cold = false } = {}) {
    const group = new THREE.Group();
    const flameColor = () => (cold ? new THREE.Color().setHSL(0.53 + Math.random() * 0.07, 0.8, 0.75) : new THREE.Color().setHSL(0.04 + Math.random() * 0.07, 1, 0.55));
    const flames = Array.from({ length: 26 }, () => {
        const s = glowSprite(flameColor(), 0.4, 0.9);
        s.userData = { phase: Math.random(), speed: 0.8 + Math.random() * 0.8, wobble: new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5) };
        group.add(s);
        return s;
    });
    const core = glowSprite(cold ? 0xc8f0ff : 0xffd060, 1.6, 0.8);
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
