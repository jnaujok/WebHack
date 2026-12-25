// The graphics levels, and the governor that picks one.
export const LEVELS = ['low', 'medium', 'high', 'ultra'];
export const CHOICES = ['auto', ...LEVELS];
export const LEVEL_NAMES = { auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

/**
 * What each level turns on. Low is for phones and weak laptops, high for a mid-range graphics card.
 *   maxRatio: cap on device pixels per CSS pixel
 *   temporal: the depth and velocity pass, which temporal anti-aliasing and everything in screen space need
 *   msaa: hardware anti-aliasing samples, used where there is no temporal pass
 *   mirror: size of the mirror image in water, against the picture; 0 for none
 *   caustics: the net of light on the bottom of a pool
 *   shaftSteps: how finely the torch's light in the air is worked out; 0 for none
 *   detail: the generated normal and roughness maps on every surface
 */
export const QUALITY = {
    low: { level: 'low', shaftSteps: 0, mirror: 0, caustics: false, maxRatio: 1.5, temporal: false, msaa: 4, detail: false, aoSlices: 0, aoSteps: 0, contactSteps: 0, reflectionSteps: 0, blurSamples: 0, bloomLevels: 4, textureSize: 256, shadowMap: 512 },
    medium: { level: 'medium', shaftSteps: 10, mirror: 0.4, caustics: true, maxRatio: 1, temporal: true, msaa: 0, detail: true, aoSlices: 1, aoSteps: 4, contactSteps: 8, reflectionSteps: 0, blurSamples: 6, bloomLevels: 5, textureSize: 512, shadowMap: 512 },
    high: { level: 'high', shaftSteps: 16, mirror: 0.5, caustics: true, maxRatio: 1.5, temporal: true, msaa: 0, detail: true, aoSlices: 2, aoSteps: 4, contactSteps: 12, reflectionSteps: 16, blurSamples: 8, bloomLevels: 6, textureSize: 1024, shadowMap: 1024 },
    ultra: { level: 'ultra', shaftSteps: 28, mirror: 1, caustics: true, maxRatio: 2, temporal: true, msaa: 0, detail: true, aoSlices: 3, aoSteps: 6, contactSteps: 16, reflectionSteps: 32, blurSamples: 14, bloomLevels: 7, textureSize: 1024, shadowMap: 1024 },
};

const CHOICE_KEY = 'webhack.graphics';
// The level that automatic mode settled on last time, so a slow machine does not stutter through finding it again.
const FOUND_KEY = 'webhack.graphics.auto';

const isLevel = (v) => LEVELS.includes(v);
const stored = (key) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null; // private browsing
    }
};
const store = (key, value) => {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
    } catch { /* nowhere to keep it */ }
};

/** The level asked for in the address (?graphics=low), which wins over the saved one. */
export function choiceFromSearch(search) {
    const v = new URLSearchParams(search).get('graphics');
    return CHOICES.includes(v) ? v : null;
}

export function savedChoice() {
    const v = stored(CHOICE_KEY);
    return isLevel(v) ? v : 'auto';
}

/** Where automatic mode starts: phones on low, computers on high. */
export function guessLevel({ coarse, userAgent }) {
    return coarse || /Android|iPhone|iPad|iPod/i.test(userAgent) ? 'low' : 'high';
}

export const SCALES = [1, 0.85, 0.7, 0.6];
// The aim is 60 frames a second: slower than this, on average over a couple of seconds, counts as struggling.
const SLOW_FRAME = 1 / 55;
// Between this and SLOW_FRAME it may be the screen that is slow (50 Hz), which lowering the picture cannot help.
const POOR_FRAME = 1 / 48;
const FAST_FRAME = 1 / 57;

/**
 * Picks the graphics level. In automatic mode it also watches the frame rate: it lowers the
 * drawing resolution first, then the level. A level is never raised again by itself, because a
 * level that was too heavy once will be again.
 */
export class Governor {
    constructor({ canTemporal = true, choice = savedChoice(), guess = 'high', remember = true } = {}) {
        this.canTemporal = canTemporal;
        this.choice = choice;
        this.guess = guess;
        this.remember = remember;
        this.onChange = () => {};
        this.step = 0;
        this.sum = 0;
        this.frames = 0;
        this.calm = 0;
        this.wait = 3;
        this.last = 0;
        this.patience = 20;
        this.slow = SLOW_FRAME;
        this.before = 0; // the average frame before the resolution was last lowered
        this.level = this.resolve();
    }

    get quality() {
        return QUALITY[this.level];
    }

    /** Share of the full resolution to draw at. */
    get scale() {
        return SCALES[this.step];
    }

    resolve() {
        if (!this.canTemporal) return 'low';
        if (this.choice !== 'auto') return this.choice;
        const found = this.remember ? stored(FOUND_KEY) : null;
        return isLevel(found) ? found : this.guess;
    }

    choose(choice) {
        this.choice = choice;
        if (this.remember) {
            store(CHOICE_KEY, choice);
            if (choice === 'auto') store(FOUND_KEY, null);
        }
        this.level = this.resolve();
        this.slow = SLOW_FRAME;
        this.step = 0;
        this.settle();
        this.onChange();
    }

    /** Ignore the next moments: compiling shaders or coming back to the tab is not a slow machine. */
    settle(seconds = 3) {
        this.wait = seconds;
        this.sum = this.frames = this.calm = 0;
    }

    /** Call once per frame with the time in seconds. */
    tick(now) {
        const dt = now - this.last;
        this.last = now;
        if (this.choice !== 'auto') return;
        if (dt > 0.4) return this.settle(1);
        if (this.wait > 0) {
            this.wait -= dt;
            return;
        }
        this.sum += dt;
        this.frames++;
        if (this.sum < 2) return;
        const mean = this.sum / this.frames;
        this.sum = this.frames = 0;
        if (mean > this.slow) {
            this.calm = 0;
            if (this.step > 0 && mean < POOR_FRAME && this.before < POOR_FRAME && mean > this.before * 0.985) {
                // Fewer pixels made no difference, so the pixels are not what holds it up: put them back and be content.
                this.slow = POOR_FRAME;
                this.step = 0;
                this.settle(1.5);
                this.onChange();
                return;
            }
            this.before = mean;
            if (this.step < SCALES.length - 1) {
                this.step++;
                // Each time a rise in resolution fails, wait longer before the next try.
                this.patience = Math.min(300, this.patience * 1.6);
            } else if (this.level !== 'low') {
                this.level = LEVELS[LEVELS.indexOf(this.level) - 1];
                if (this.remember) store(FOUND_KEY, this.level);
                this.step = 0;
            } else return;
            this.settle(1.5);
            this.onChange();
        } else if (mean < FAST_FRAME && this.step > 0) {
            this.calm += 2;
            if (this.calm < this.patience) return;
            this.step--;
            this.settle(1.5);
            this.onChange();
        }
    }
}
