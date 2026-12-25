// The parts of the picture that can be switched off one at a time, and their settings. A graphics
// level (quality.js) decides what a machine can afford; these switches are on top of that, for
// comparing the picture with and without something: ?off=bloom,haze in the address, the boxes on
// /render-test.html, or pipeline.features.set('bloom', false) from the console.
export const FEATURES = {
    noise: { name: 'Procedural noise', settings: { strength: 0.6 } },
    normals: { name: 'Normal maps', settings: { strength: 1 } },
    roughness: { name: 'Roughness maps', settings: {} },
    subsurface: { name: 'Light through skin and slime', settings: { strength: 0.7 } },
    rim: { name: 'Edge light on characters', settings: { strength: 0.6 } },
    occlusion: { name: 'Ambient occlusion', settings: { strength: 1 } },
    shadows: { name: 'Torch shadows', settings: {} },
    softShadows: { name: 'Shadows soften with distance', settings: { flame: 0.09 } }, // metres across
    contact: { name: 'Contact shadows', settings: {} },
    ripples: { name: 'Water ripples', settings: { strength: 1 } },
    mirror: { name: 'Mirror image in water', settings: { strength: 0.5 } },
    caustics: { name: 'Water caustics', settings: { strength: 1 } },
    reflections: { name: 'Screen-space reflections', settings: {} },
    haze: { name: 'Haze', settings: { density: 1 } },
    shafts: { name: 'Light shafts in the haze', settings: { density: 0.0025 } }, // how much torchlight a metre of air catches
    glow: { name: 'Bright flames and eyes', settings: { strength: 1 } },
    motionBlur: { name: 'Motion blur', settings: { shutter: 0.35 } }, // of a 60 Hz frame
    // threshold: the brightness, after exposure, where a glow starts (1 is as bright as white paper)
    bloom: { name: 'Bloom', settings: { threshold: 1, knee: 0.4, strength: 0.6 } },
    tone: { name: 'Tone mapping', settings: { exposure: 1.35, curve: 'dungeon' } },
};

/**
 * The tone curves, from light to screen: the game's own, which leaves the dark as the game painted it
 * and rolls off only the highlights, and ACES, the film industry's, with more contrast (?tone=aces).
 */
export const CURVES = ['dungeon', 'aces'];

/** What the picture can show instead of the finished frame: ?view=normals, for finding out what is wrong with it. */
export const VIEWS = ['final', 'normals', 'roughness', 'occlusion', 'contact', 'shadow', 'depth', 'motion', 'hdr'];

export function viewFromSearch(search) {
    const v = new URLSearchParams(search).get('view');
    return VIEWS.includes(v) ? v : 'final';
}

export class Features {
    constructor(search = '') {
        const off = (new URLSearchParams(search).get('off') ?? '').split(',');
        this.on = {};
        for (const [key, { settings }] of Object.entries(FEATURES)) {
            this.on[key] = !off.includes(key);
            this[key] = { ...settings };
        }
        const curve = new URLSearchParams(search).get('tone');
        if (CURVES.includes(curve)) this.tone.curve = curve;
    }

    set(key, on) {
        if (!(key in FEATURES)) throw new Error(`no such feature: ${key}`);
        this.on[key] = Boolean(on);
    }
}
