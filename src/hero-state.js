// A hero's state in the world, apart from the character sheet (game.hero): where they stand,
// whether they live, and the timers of what is happening to them (stunned, held, poisoned, potion
// effects, attack cooldown). No three.js or DOM: the multiplayer server will keep one of these per
// player, and the rules below act on whichever hero they are given.
// Times are in seconds on the floor's clock.

// Venom lingers: 1 damage every POISON_TICK seconds for POISON_SECONDS (armor doesn't help).
export const POISON_SECONDS = 10;
export const POISON_TICK = 2;

/** A fresh hero state, standing on `cell`. */
export function createHeroState(cell = { i: 0, j: 0 }) {
    return {
        cell: { ...cell },
        dead: false,
        facingDir: [0, 1], // grid direction faced; a melee attack strikes this square
        attackReadyAt: 0,
        stunnedUntil: 0, // reeling from a heavy blow, or paralysed
        heldUntil: 0, // pinned by a hug or a web
        webbed: false, // by a web: a swing cuts you free
        poisonUntil: 0,
        nextPoisonTick: 0,
        buffs: {}, // timed potion effects: name -> time it wears off
        lastHitAt: -Infinity,
        recentHits: [], // [{ at, amount }]: blows that spoil a spell being cast
        regenTimer: 0,
        swings: 0, // blows, throws and attack spells so far: the Warden counts them
        carries: false, // has the Off Switch (climb.js)
        meat: false, // carrying a haunch from the Ringmaster's cages
    };
}

/** The names of a hero state's fields. */
export const HERO_STATE_FIELDS = Object.keys(createHeroState());

/** Clears what a new life (or a loaded game) shouldn't inherit: death, stun, cooldowns, wounds. */
export function reviveHeroState(state) {
    state.dead = false;
    state.stunnedUntil = 0;
    state.attackReadyAt = 0;
    state.lastHitAt = -Infinity;
    state.regenTimer = 0;
    state.meat = false;
    return state;
}

export function isBuffed(state, name, now) {
    return now < (state.buffs[name] ?? 0);
}

export function giveBuff(state, name, seconds, now) {
    state.buffs[name] = now + seconds;
}

export function isStunned(state, now) {
    return now < state.stunnedUntil;
}

export function isHeld(state, now) {
    return now < (state.heldUntil ?? 0);
}

export function isPoisoned(state, now) {
    return now < (state.poisonUntil ?? 0);
}

/** Paralyses for `seconds` (never shortening a longer stun). False if free action prevents it. */
export function paralyse(state, seconds, now) {
    if (isBuffed(state, 'freeAction', now)) return false;
    state.stunnedUntil = Math.max(state.stunnedUntil, now + seconds);
    return true;
}

/** A crushing hug pins the hero for `seconds`. False if free action lets them slip free. */
export function hold(state, seconds, now) {
    if (isBuffed(state, 'freeAction', now)) return false;
    state.heldUntil = now + seconds;
    state.webbed = false;
    return true;
}

export const WEB_SECONDS = 2.5; // a web holds your feet this long, unless you cut yourself free

/** A web catches the hero's feet. False if free action lets them slip through. */
export function snag(state, now, seconds = WEB_SECONDS) {
    if (!hold(state, seconds, now)) return false;
    state.webbed = true;
    return true;
}

/** A swing cuts the hero out of a web. Returns whether one was holding them. */
export function cutFree(state, now) {
    if (!state.webbed) return false;
    state.webbed = false;
    if (!isHeld(state, now)) return false;
    state.heldUntil = now;
    return true;
}

/**
 * Poisons the hero (restarting the poison's clock; ticks continue on their beat if already
 * poisoned). Returns false if an antidote is still protecting them. The bite's own venom damage is
 * rolled by the caller.
 */
export function poison(state, now) {
    if (isBuffed(state, 'antidote', now)) return false;
    if (!isPoisoned(state, now)) state.nextPoisonTick = now + POISON_TICK;
    state.poisonUntil = now + POISON_SECONDS;
    return true;
}

/** An antidote: cures poison and protects for `seconds`. Returns whether it cured anything. */
export function drinkAntidote(state, seconds, now) {
    const cured = isPoisoned(state, now);
    state.poisonUntil = 0;
    giveBuff(state, 'antidote', seconds, now);
    return cured;
}

/** Whether a poison tick (1 damage) is due now; advances to the next tick when it is. */
export function poisonTickDue(state, now) {
    if (state.dead || !isPoisoned(state, now) || now < state.nextPoisonTick) return false;
    state.nextPoisonTick += POISON_TICK;
    return true;
}

/** Records a blow taken: it resets natural healing and spoils spells being cast. */
export function recordHit(state, amount, now) {
    state.lastHitAt = now;
    state.recentHits.push({ at: now, amount });
    if (state.recentHits.length > 20) state.recentHits.shift();
}
