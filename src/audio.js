// Synthesised sound effects and background music (Web Audio API). The only audio files are the
// announcer's recordings, which speak() plays.
// Browsers only allow audio after a user gesture, so call unlock() from a key or click handler.

const MUTE_KEY = 'dungeon-audio-muted';
const SCALE = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23]; // D minor pentatonic-ish (D3..F4)

// The loading-screen theme: a slow plucked arpeggio in D minor with a soft tune above it. Eight bars
// of six eighth notes, looping. Notes are MIDI numbers.
const LOADING_EIGHTH = 0.3; // seconds
const LOADING_CHORDS = [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [53, 60, 65, 69], // F
    [48, 55, 60, 64], // C
    [43, 50, 55, 58], // Gm
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 61], // A
];
const LOADING_PATTERN = [0, 1, 2, 3, 2, 1]; // which chord note each eighth plays
const LOADING_TUNE = [69, 74, 74, 72, 72, 69, 67, 72, 70, 67, 69, 65, 65, 70, 69, 73]; // two notes a bar
export const LOADING_THEME = { eighth: LOADING_EIGHTH, chords: LOADING_CHORDS, pattern: LOADING_PATTERN, tune: LOADING_TUNE };
const midiToFreq = (note) => 440 * 2 ** ((note - 69) / 12);

function loadMuted() {
    try {
        return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
        return false;
    }
}

function saveMuted(muted) {
    try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
        // Storage can be unavailable (private mode); muting still works for this session.
    }
}

export function createAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let master;
    let sfxBus;
    let musicBus;
    const MUSIC_LEVEL = 0.32;
    let reverbIn;
    let noiseBuffer;
    let combatGain;
    let muted = loadMuted();
    let intensity = 0;
    let nextBellAt = 0;
    let nextBeatAt = 0;
    let beat = 0;
    let loadingTheme = false; // playing the loading-screen theme instead of the dungeon bells
    let loadingStep = 0;
    let nextLoadingAt = 0;
    let loadingGain;
    let droneGain;
    let speech = null; // the recording being fetched or played: { source, onEnd }
    const DRONE_LEVEL = 0.35;
    const DRONE_LEVEL_LOADING = 0.1; // quieter under the loading theme, so the tune carries
    const LOADING_LEVEL = 1.8;

    // ---- graph ----

    function build() {
        ctx = new AudioContextClass();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.8;
        master.connect(ctx.destination);

        // A generated impulse response gives everything a stony dungeon reverb.
        const reverb = ctx.createConvolver();
        const length = Math.floor(ctx.sampleRate * 2.6);
        const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
        for (let channel = 0; channel < 2; channel++) {
            const data = impulse.getChannelData(channel);
            for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
        }
        reverb.buffer = impulse;
        reverbIn = ctx.createGain();
        reverbIn.gain.value = 0.35;
        reverbIn.connect(reverb);
        reverb.connect(master);

        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.9;
        sfxBus.connect(master);
        const sfxSend = ctx.createGain();
        sfxSend.gain.value = 0.5;
        sfxBus.connect(sfxSend);
        sfxSend.connect(reverbIn);

        musicBus = ctx.createGain();
        musicBus.gain.value = MUSIC_LEVEL;
        musicBus.connect(master);
        const musicSend = ctx.createGain();
        musicSend.gain.value = 1.2;
        musicBus.connect(musicSend);
        musicSend.connect(reverbIn);

        noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const noise = noiseBuffer.getChannelData(0);
        for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;

        startMusic();
    }

    function unlock() {
        if (!AudioContextClass) return;
        if (!ctx) build();
        if (ctx.state === 'suspended') ctx.resume();
    }

    // ---- the announcer's recordings ----

    /** Plays a recording, with the music turned down under it. `onEnd` is called once, however it ends. */
    async function speak(url, onEnd = () => {}) {
        stopSpeaking();
        unlock();
        if (!ctx) return onEnd();
        const mine = (speech = { source: null, onEnd });
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`${url}: ${response.status}`);
            const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
            if (speech !== mine) return; // stopped, or another one was asked for meanwhile
            mine.source = ctx.createBufferSource();
            mine.source.buffer = buffer;
            mine.source.connect(master);
            mine.source.onended = () => { if (speech === mine) stopSpeaking(); };
            musicBus.gain.setTargetAtTime(MUSIC_LEVEL * 0.3, ctx.currentTime, 0.1);
            mine.source.start();
        } catch (error) {
            console.warn('The announcer lost his voice:', error);
            if (speech === mine) stopSpeaking();
        }
    }

    function stopSpeaking() {
        if (!speech) return;
        const { source, onEnd } = speech;
        speech = null;
        if (source) {
            source.stop();
            musicBus.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime, 0.4);
        }
        onEnd();
    }

    // ---- building blocks ----

    function envelope(gainNode, at, peak, attack, duration) {
        gainNode.gain.setValueAtTime(0.0001, at);
        gainNode.gain.exponentialRampToValueAtTime(peak, at + attack);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    }

    function tone({ type = 'sine', freq, freqEnd, duration = 0.2, gain = 0.3, attack = 0.005, delay = 0, filter, bus = sfxBus, vibrato }) {
        const at = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, at);
        if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, at + duration);
        if (vibrato) {
            const lfo = ctx.createOscillator();
            const depth = ctx.createGain();
            lfo.frequency.value = vibrato.rate;
            depth.gain.value = vibrato.depth;
            lfo.connect(depth);
            depth.connect(osc.frequency);
            lfo.start(at);
            lfo.stop(at + duration + 0.05);
        }
        const amp = ctx.createGain();
        envelope(amp, at, gain, attack, duration);
        let node = osc;
        if (filter) {
            const f = ctx.createBiquadFilter();
            f.type = filter.type;
            f.frequency.value = filter.freq;
            f.Q.value = filter.Q ?? 1;
            node.connect(f);
            node = f;
        }
        node.connect(amp);
        amp.connect(bus);
        osc.start(at);
        osc.stop(at + duration + 0.05);
    }

    function noise({ duration = 0.2, gain = 0.3, type = 'lowpass', freq = 1000, freqEnd, Q = 1, attack = 0.005, delay = 0, bus = sfxBus }) {
        const at = ctx.currentTime + delay;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.Q.value = Q;
        f.frequency.setValueAtTime(freq, at);
        if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, at + duration);
        const amp = ctx.createGain();
        envelope(amp, at, gain, attack, duration);
        src.connect(f);
        f.connect(amp);
        amp.connect(bus);
        src.start(at, Math.random() * 0.5);
        src.stop(at + duration + 0.05);
    }

    // ---- sound effects ----

    const SOUNDS = {
        swing: () => noise({ duration: 0.2, gain: 0.22, type: 'bandpass', freq: 700, freqEnd: 2600, Q: 2, attack: 0.04 }),
        whiff: () => noise({ duration: 0.16, gain: 0.12, type: 'bandpass', freq: 1500, freqEnd: 3500, Q: 3, attack: 0.03 }),
        hitFlesh: () => {
            noise({ duration: 0.14, gain: 0.5, type: 'lowpass', freq: 1100, freqEnd: 200 });
            tone({ freq: 140, freqEnd: 55, duration: 0.15, gain: 0.45 });
        },
        hitBone: () => {
            for (let k = 0; k < 4; k++) noise({ duration: 0.04, gain: 0.3, type: 'bandpass', freq: 2200 + Math.random() * 2500, Q: 6, delay: k * 0.035 + Math.random() * 0.02 });
            tone({ type: 'triangle', freq: 600, freqEnd: 300, duration: 0.08, gain: 0.15 });
        },
        hitSlime: () => {
            noise({ duration: 0.28, gain: 0.4, type: 'lowpass', freq: 600, freqEnd: 120 });
            tone({ freq: 320, freqEnd: 110, duration: 0.22, gain: 0.25 });
        },
        clank: () => {
            tone({ type: 'square', freq: 1700, duration: 0.09, gain: 0.08, filter: { type: 'bandpass', freq: 2200, Q: 4 } });
            tone({ type: 'triangle', freq: 2650, freqEnd: 2500, duration: 0.25, gain: 0.08 });
            noise({ duration: 0.06, gain: 0.2, type: 'highpass', freq: 3000 });
        },
        critical: () => {
            tone({ type: 'triangle', freq: 1320, duration: 0.5, gain: 0.12 });
            tone({ type: 'triangle', freq: 1980, duration: 0.6, gain: 0.08, delay: 0.03 });
        },
        playerHurt: () => {
            tone({ type: 'sawtooth', freq: 190, freqEnd: 105, duration: 0.28, gain: 0.3, filter: { type: 'lowpass', freq: 900 } });
            noise({ duration: 0.12, gain: 0.4, type: 'lowpass', freq: 500 });
        },
        stun: () => tone({ freq: 2300, duration: 1.1, gain: 0.07, vibrato: { rate: 9, depth: 40 } }),
        dodge: () => noise({ duration: 0.18, gain: 0.14, type: 'bandpass', freq: 2500, freqEnd: 900, Q: 2, attack: 0.02 }),
        windup: () => tone({ type: 'sawtooth', freq: 90, freqEnd: 130, duration: 0.25, gain: 0.05, filter: { type: 'lowpass', freq: 400 } }),
        goblinDie: () => tone({ type: 'square', freq: 950, freqEnd: 260, duration: 0.4, gain: 0.12, filter: { type: 'lowpass', freq: 2500 }, vibrato: { rate: 18, depth: 60 } }),
        skeletonDie: () => {
            for (let k = 0; k < 12; k++) noise({ duration: 0.05, gain: 0.25, type: 'bandpass', freq: 1500 + Math.random() * 3500, Q: 7, delay: k * 0.045 + Math.random() * 0.03 });
        },
        slimeDie: () => {
            noise({ duration: 0.7, gain: 0.4, type: 'lowpass', freq: 900, freqEnd: 80 });
            for (let k = 0; k < 4; k++) tone({ freq: 400 + k * 120, freqEnd: 150, duration: 0.1, gain: 0.12, delay: 0.1 + k * 0.12 });
        },
        trollDie: () => {
            tone({ type: 'sawtooth', freq: 110, freqEnd: 40, duration: 1.4, gain: 0.35, filter: { type: 'lowpass', freq: 700 }, vibrato: { rate: 6, depth: 8 } });
            noise({ duration: 0.4, gain: 0.5, type: 'lowpass', freq: 250, delay: 1.0 }); // thud as it falls
        },
        drip: () => {
            // A falling drop traps a little bubble that rings with a quickly rising pitch: the "plip"
            // of real water. A faint tick for the impact, then the plip, then a smaller second ring
            // as the splash settles; the cave reverb does the rest.
            const pitch = 750 + Math.random() * 650;
            noise({ duration: 0.012, gain: 0.035, type: 'highpass', freq: 5000, attack: 0.001 });
            tone({ type: 'sine', freq: pitch, freqEnd: pitch * 2.6, duration: 0.07, gain: 0.16, attack: 0.002 });
            tone({ type: 'sine', freq: pitch * 1.45, freqEnd: pitch * 2.3, duration: 0.045, gain: 0.05, attack: 0.002, delay: 0.07 + Math.random() * 0.06 });
        },
        splash: () => noise({ duration: 0.35, gain: 0.14, type: 'bandpass', freq: 900, freqEnd: 400, Q: 0.7 }),
        // Shock: a hard crack, then a buzzing crackle that dies away (longer when it runs through water).
        shock: () => {
            noise({ duration: 0.08, gain: 0.45, type: 'highpass', freq: 1800, attack: 0.001 });
            tone({ type: 'sawtooth', freq: 120, freqEnd: 70, duration: 0.45, gain: 0.08, filter: { type: 'bandpass', freq: 1400, Q: 2 }, vibrato: { rate: 60, depth: 30 } });
            for (let k = 0; k < 7; k++) noise({ duration: 0.025, gain: 0.18, type: 'bandpass', freq: 2500 + Math.random() * 4000, Q: 3, delay: 0.05 + k * 0.05 + Math.random() * 0.03 });
        },
        // Raising a guard: a short whoosh. A parry: a bright ring of steel on steel.
        guard: () => noise({ duration: 0.12, gain: 0.1, type: 'bandpass', freq: 1200, freqEnd: 2600, Q: 1.5, attack: 0.01 }),
        parry: () => {
            noise({ duration: 0.05, gain: 0.3, type: 'highpass', freq: 3000, attack: 0.001 });
            tone({ type: 'triangle', freq: 2100, freqEnd: 2050, duration: 0.6, gain: 0.12 });
            tone({ type: 'triangle', freq: 3150, freqEnd: 3080, duration: 0.45, gain: 0.07, delay: 0.01 });
        },
        // Water hissing into steam.
        steam: () => noise({ duration: 0.9, gain: 0.12, type: 'highpass', freq: 3500, freqEnd: 6000, attack: 0.05 }),
        // Water locking into ice: a few glassy creaks.
        freeze: () => {
            for (let k = 0; k < 4; k++) tone({ type: 'triangle', freq: 1800 + Math.random() * 1500, freqEnd: 900, duration: 0.12, gain: 0.05, delay: k * 0.09 });
            noise({ duration: 0.4, gain: 0.06, type: 'bandpass', freq: 5000, Q: 4, attack: 0.02 });
        },
        achievement: () => {
            // A cheesy game-show fanfare
            [392, 523, 659, 784].forEach((freq, k) => tone({ type: 'square', freq, duration: 0.16, gain: 0.07, delay: k * 0.1, filter: { type: 'lowpass', freq: 3000 } }));
            tone({ type: 'square', freq: 1047, duration: 0.45, gain: 0.08, delay: 0.42, filter: { type: 'lowpass', freq: 3000 }, vibrato: { rate: 6, depth: 8 } });
        },
        boxOpen: () => {
            noise({ duration: 0.25, gain: 0.12, type: 'bandpass', freq: 1800, freqEnd: 4000 });
            [880, 1175, 1568, 2093].forEach((freq, k) => tone({ type: 'triangle', freq, duration: 0.3, gain: 0.07, delay: 0.12 + k * 0.07 }));
        },
        castBolt: () => {
            // A bright shimmer as the bolts leap from the hands
            tone({ type: 'sine', freq: 1200, freqEnd: 2400, duration: 0.25, gain: 0.1, vibrato: { rate: 30, depth: 80 } });
            tone({ type: 'triangle', freq: 1800, freqEnd: 3200, duration: 0.18, gain: 0.06, delay: 0.04 });
        },
        boltHit: () => noise({ duration: 0.12, gain: 0.18, type: 'highpass', freq: 2500, freqEnd: 900 }),
        flame: () => {
            // Whoosh and crackle
            noise({ duration: 0.7, gain: 0.25, type: 'bandpass', freq: 500, freqEnd: 1600, Q: 0.8, attack: 0.05 });
            tone({ type: 'sawtooth', freq: 90, freqEnd: 60, duration: 0.5, gain: 0.08, filter: { type: 'lowpass', freq: 400 } });
        },
        burn: () => noise({ duration: 0.25, gain: 0.15, type: 'bandpass', freq: 900, Q: 1.2 }),
        fizzle: () => {
            noise({ duration: 0.4, gain: 0.14, type: 'lowpass', freq: 1500, freqEnd: 200 });
            tone({ type: 'square', freq: 400, freqEnd: 120, duration: 0.3, gain: 0.05, filter: { type: 'lowpass', freq: 900 } });
        },
        heal: () => {
            // A rising, bell-like arpeggio
            [523, 659, 784, 1047].forEach((freq, k) => tone({ type: 'sine', freq, duration: 0.5, gain: 0.09, delay: k * 0.09 }));
        },
        beastDie: () => tone({ type: 'sawtooth', freq: 700, freqEnd: 200, duration: 0.45, gain: 0.1, filter: { type: 'lowpass', freq: 1800 }, vibrato: { rate: 9, depth: 40 } }),
        ratDie: () => tone({ type: 'square', freq: 2200, freqEnd: 1400, duration: 0.18, gain: 0.06, filter: { type: 'bandpass', freq: 2200 } }),
        ghostDie: () => {
            tone({ type: 'sine', freq: 620, freqEnd: 140, duration: 1.1, gain: 0.1, vibrato: { rate: 5, depth: 45 } });
            noise({ duration: 0.8, gain: 0.05, type: 'bandpass', freq: 1200, freqEnd: 300, Q: 2, attack: 0.1 });
        },
        bugDie: () => {
            noise({ duration: 0.18, gain: 0.2, type: 'bandpass', freq: 2600, Q: 2 });
            noise({ duration: 0.25, gain: 0.12, type: 'lowpass', freq: 600, delay: 0.05 });
        },
        explosion: () => {
            noise({ duration: 1.1, gain: 0.45, type: 'lowpass', freq: 1400, freqEnd: 120, attack: 0.01 });
            tone({ type: 'sine', freq: 70, freqEnd: 30, duration: 0.9, gain: 0.35 });
        },
        impDie: () => {
            // A shriek that drops away, with a puff of sulphur
            tone({ type: 'sawtooth', freq: 1300, freqEnd: 180, duration: 0.55, gain: 0.12, filter: { type: 'bandpass', freq: 1400 }, vibrato: { rate: 24, depth: 90 } });
            noise({ duration: 0.4, gain: 0.12, type: 'bandpass', freq: 600, freqEnd: 200, delay: 0.1 });
        },
        impCackle: () => {
            // Three quick, rising "heh"s
            for (let k = 0; k < 3; k++) {
                tone({ type: 'square', freq: 520 + k * 60, freqEnd: 380 + k * 60, duration: 0.09, gain: 0.08, delay: k * 0.12, filter: { type: 'bandpass', freq: 1600 } });
            }
        },
        trollRoar: () => tone({ type: 'sawtooth', freq: 85, freqEnd: 120, duration: 0.9, gain: 0.25, filter: { type: 'lowpass', freq: 600 }, vibrato: { rate: 7, depth: 10 } }),
        playerDie: () => {
            tone({ type: 'triangle', freq: 330, freqEnd: 90, duration: 1.8, gain: 0.3 });
            tone({ type: 'sine', freq: 73, duration: 3, gain: 0.25, attack: 0.3, bus: musicBus });
        },
        coin: () => {
            tone({ freq: 1320, duration: 0.09, gain: 0.15 });
            tone({ freq: 1760, duration: 0.25, gain: 0.15, delay: 0.07 });
        },
        potion: () => {
            tone({ freq: 880, freqEnd: 1320, duration: 0.25, gain: 0.12 });
            tone({ type: 'triangle', freq: 1760, duration: 0.4, gain: 0.06, delay: 0.05 });
        },
        drink: () => {
            for (let k = 0; k < 3; k++) tone({ freq: 190, freqEnd: 85, duration: 0.09, gain: 0.25, delay: k * 0.15 });
            tone({ type: 'triangle', freq: 660, freqEnd: 990, duration: 0.6, gain: 0.08, delay: 0.5 });
        },
        step: () => noise({ duration: 0.05, gain: 0.07, type: 'lowpass', freq: 320 }),
        door: () => tone({ type: 'sawtooth', freq: 120, freqEnd: 170, duration: 0.55, gain: 0.12, filter: { type: 'bandpass', freq: 650, Q: 9 }, vibrato: { rate: 13, depth: 15 } }),
        // A lock: picks scratching at the pins, and the clack of a bolt drawn back.
        pick: () => {
            for (let k = 0; k < 4; k++) noise({ duration: 0.03, gain: 0.08, type: 'highpass', freq: 3000 + k * 400, delay: k * 0.11 });
        },
        unlock: () => {
            noise({ duration: 0.05, gain: 0.18, type: 'bandpass', freq: 1800 });
            tone({ type: 'square', freq: 420, freqEnd: 260, duration: 0.12, gain: 0.08, delay: 0.06, filter: { type: 'lowpass', freq: 1500 } });
        },
        shopBell: () => {
            tone({ freq: 1046.5, duration: 1.2, gain: 0.12 });
            tone({ freq: 1568, duration: 1.0, gain: 0.08, delay: 0.12 });
        },
        buy: () => {
            for (let k = 0; k < 3; k++) tone({ freq: 1500 + k * 220, duration: 0.12, gain: 0.1, delay: k * 0.06 });
        },
        denied: () => tone({ type: 'square', freq: 160, duration: 0.18, gain: 0.06, filter: { type: 'lowpass', freq: 800 } }),
        levelUp: () => {
            [587.33, 739.99, 880, 1174.66].forEach((f, k) => tone({ type: 'triangle', freq: f, duration: 0.5, gain: 0.16, delay: k * 0.11 }));
            [587.33, 880, 1174.66].forEach((f) => tone({ type: 'triangle', freq: f, duration: 1.4, gain: 0.1, delay: 0.5, attack: 0.02 }));
        },
        ready: () => {
            tone({ type: 'triangle', freq: 784, duration: 0.6, gain: 0.08 });
            tone({ type: 'triangle', freq: 1175, duration: 0.8, gain: 0.07, delay: 0.15 });
        },
        throw: () => noise({ duration: 0.14, gain: 0.12, type: 'bandpass', freq: 2200, freqEnd: 1200, Q: 4, attack: 0.02 }),
        caltropHit: () => {
            tone({ type: 'triangle', freq: 2800, duration: 0.06, gain: 0.1 });
            noise({ duration: 0.08, gain: 0.25, type: 'lowpass', freq: 900 });
        },
        trapSet: () => {
            noise({ duration: 0.1, gain: 0.12, type: 'bandpass', freq: 500, Q: 3 });
            tone({ type: 'triangle', freq: 220, freqEnd: 330, duration: 0.15, gain: 0.08, delay: 0.1 });
        },
        snap: () => {
            noise({ duration: 0.05, gain: 0.5, type: 'highpass', freq: 1800 });
            tone({ type: 'square', freq: 140, freqEnd: 60, duration: 0.18, gain: 0.15, filter: { type: 'lowpass', freq: 600 } });
        },
        pray: () => {
            [293.66, 440, 587.33, 739.99].forEach((f, k) => tone({ freq: f, duration: 2.2, gain: 0.09, attack: 0.5, delay: k * 0.08 }));
        },
        descend: () => {
            for (let k = 0; k < 6; k++) noise({ duration: 0.06, gain: 0.14 - k * 0.018, type: 'lowpass', freq: 380 - k * 35, delay: k * 0.13 });
            noise({ duration: 1.2, gain: 0.12, type: 'lowpass', freq: 600, freqEnd: 90, attack: 0.3 });
        },
    };

    function play(name) {
        if (!ctx || muted || !SOUNDS[name]) return;
        SOUNDS[name]();
    }

    // ---- music: drone + sparse echoing bells, with a war-drum layer during fights ----

    function startMusic() {
        const at = ctx.currentTime;
        const droneFilter = ctx.createBiquadFilter();
        droneFilter.type = 'lowpass';
        droneFilter.frequency.value = 320;
        droneGain = ctx.createGain();
        droneGain.gain.setValueAtTime(0.0001, at);
        droneGain.gain.exponentialRampToValueAtTime(loadingTheme ? DRONE_LEVEL_LOADING : DRONE_LEVEL, at + 4);
        droneFilter.connect(droneGain);
        droneGain.connect(musicBus);
        for (const [freq, detune] of [[73.42, -6], [73.42, 7], [110, 0], [55, 3]]) {
            const osc = ctx.createOscillator();
            osc.type = freq === 55 ? 'sine' : 'sawtooth';
            osc.frequency.value = freq;
            osc.detune.value = detune;
            osc.connect(droneFilter);
            osc.start(at);
        }
        const lfo = ctx.createOscillator();
        const lfoDepth = ctx.createGain();
        lfo.frequency.value = 0.05;
        lfoDepth.gain.value = 160;
        lfo.connect(lfoDepth);
        lfoDepth.connect(droneFilter.frequency);
        lfo.start(at);

        combatGain = ctx.createGain();
        combatGain.gain.value = 0;
        combatGain.connect(musicBus);

        // An echo for the bells.
        const echo = ctx.createDelay(1);
        echo.delayTime.value = 0.48;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.42;
        echo.connect(feedback);
        feedback.connect(echo);
        echo.connect(musicBus);
        musicBus.echo = echo;

        loadingGain = ctx.createGain();
        loadingGain.gain.value = loadingTheme ? LOADING_LEVEL : 0;
        loadingGain.connect(musicBus);
        const loadingEcho = ctx.createGain(); // a little of the bells' echo, so the arpeggio stays clear
        loadingEcho.gain.value = 0.3;
        loadingGain.connect(loadingEcho);
        loadingEcho.connect(echo);

        nextBellAt = at + 2;
        nextBeatAt = at + 0.5;
        nextLoadingAt = at + 0.2;
        setInterval(scheduleMusic, 100);
    }

    function bell(at) {
        const freq = SCALE[Math.floor(Math.random() * SCALE.length)] * (Math.random() < 0.3 ? 2 : 1);
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, at);
        amp.gain.exponentialRampToValueAtTime(0.16, at + 0.01);
        amp.gain.exponentialRampToValueAtTime(0.0001, at + 3.5);
        osc.connect(amp);
        amp.connect(musicBus);
        amp.connect(musicBus.echo);
        osc.start(at);
        osc.stop(at + 3.6);
    }

    // A plucked, lute-like note for the loading theme's arpeggio.
    function pluck(at, note, peak) {
        const freq = midiToFreq(note);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, at);
        amp.gain.exponentialRampToValueAtTime(peak, at + 0.008);
        amp.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(freq * 6, at);
        tone.frequency.exponentialRampToValueAtTime(freq * 1.5, at + 0.6);
        for (const [type, mult, level] of [['triangle', 1, 1], ['sawtooth', 2, 0.25]]) {
            const osc = ctx.createOscillator();
            osc.type = type;
            osc.frequency.value = freq * mult;
            const g = ctx.createGain();
            g.gain.value = level;
            osc.connect(g);
            g.connect(tone);
            osc.start(at);
            osc.stop(at + 1.7);
        }
        tone.connect(amp);
        amp.connect(loadingGain);
    }

    // A soft, slow-swelling voice for the tune above the arpeggio.
    function hum(at, note, duration) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = midiToFreq(note);
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 5;
        depth.gain.value = 3;
        lfo.connect(depth);
        depth.connect(osc.frequency);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, at);
        amp.gain.exponentialRampToValueAtTime(0.14, at + duration * 0.35);
        amp.gain.exponentialRampToValueAtTime(0.0001, at + duration * 1.1);
        osc.connect(amp);
        amp.connect(loadingGain);
        osc.start(at);
        lfo.start(at);
        osc.stop(at + duration * 1.15);
        lfo.stop(at + duration * 1.15);
    }

    function scheduleLoadingTheme(now) {
        const steps = LOADING_CHORDS.length * LOADING_PATTERN.length;
        // If the scheduler was held up (a background tab throttles timers) while the audio clock ran
        // on, skip the notes whose time has passed instead of starting them all at once.
        if (nextLoadingAt < now) {
            const missed = Math.ceil((now - nextLoadingAt) / LOADING_EIGHTH);
            loadingStep = (loadingStep + missed) % steps;
            nextLoadingAt += missed * LOADING_EIGHTH;
        }
        while (nextLoadingAt < now + 0.3) {
            const bar = Math.floor(loadingStep / LOADING_PATTERN.length) % LOADING_CHORDS.length;
            const eighth = loadingStep % LOADING_PATTERN.length;
            pluck(nextLoadingAt, LOADING_CHORDS[bar][LOADING_PATTERN[eighth]], eighth === 0 ? 0.32 : 0.22);
            if (eighth % 3 === 0) hum(nextLoadingAt, LOADING_TUNE[bar * 2 + eighth / 3], LOADING_EIGHTH * 3);
            loadingStep = (loadingStep + 1) % steps;
            nextLoadingAt += LOADING_EIGHTH;
        }
    }

    function drum(at, accent) {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(accent ? 95 : 70, at);
        osc.frequency.exponentialRampToValueAtTime(38, at + 0.3);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, at);
        amp.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.55, at + 0.005);
        amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
        osc.connect(amp);
        amp.connect(combatGain);
        osc.start(at);
        osc.stop(at + 0.4);
    }

    function scheduleMusic() {
        if (!ctx) return;
        const now = ctx.currentTime;
        if (loadingTheme) {
            scheduleLoadingTheme(now);
            nextBellAt = Math.max(nextBellAt, now + 2); // the bells wait for the dungeon
        }
        while (nextBellAt < now + 0.3) {
            bell(nextBellAt);
            nextBellAt += 1.5 + Math.random() * 4.5;
        }
        while (nextBeatAt < now + 0.3) {
            const step = beat % 8;
            if (step === 0 || step === 3 || step === 4 || step === 6) drum(nextBeatAt, step === 0);
            beat++;
            nextBeatAt += 0.3;
        }
        combatGain.gain.setTargetAtTime(intensity * 0.9, now, 0.8);
    }

    return {
        unlock,
        play,
        speak,
        stopSpeaking,
        /** 0 = exploring, 1 = monsters are hunting you (fades the war drums in and out). */
        setIntensity: (value) => (intensity = Math.max(0, Math.min(1, value))),
        toggleMute: () => {
            muted = !muted;
            saveMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
            return muted;
        },
        isMuted: () => muted,
        /** True plays the loading-screen theme (from the next unlock() if audio hasn't started yet); false fades it out. */
        setLoadingTheme: (on) => {
            if (on === loadingTheme) return;
            loadingTheme = on;
            if (!ctx) return;
            const now = ctx.currentTime;
            loadingGain.gain.cancelScheduledValues(now);
            loadingGain.gain.setTargetAtTime(on ? LOADING_LEVEL : 0, now, on ? 0.05 : 1.2);
            droneGain.gain.cancelScheduledValues(now);
            droneGain.gain.setTargetAtTime(on ? DRONE_LEVEL_LOADING : DRONE_LEVEL, now, 1.5);
            if (on) {
                loadingStep = 0;
                nextLoadingAt = now + 0.1;
            }
        },
        /** Whether audio has started (it needs a tap or key press first). */
        isStarted: () => !!ctx && ctx.state === 'running',
    };
}
