// The camera's one automatic move: it closes in while a monster is right beside the hero, so that
// small ones can be seen, and goes back to where the player had it once the fight is over. Otherwise
// it stays put. No three.js or DOM (tests/close-up.mjs).
//
// The player's own hand always wins: zooming during a fight keeps the camera where they put it.

export const CLOSEST = 7.5; // metres from the hero; usually it is 19
const MARGIN = 1.5; // metres kept in view beyond the furthest monster
const NEAR = 1; // squares, diagonals included: this close is close combat
const LINGER = 1.5; // seconds the camera stays in after the last monster stepped away or fell
const EASE_IN = 2.6; // how fast it moves (higher is faster)
const EASE_OUT = 1.6;
const BY_HAND = 0.001; // a change of distance bigger than this share was the player's doing

/**
 * How far from the hero the camera should be for the monsters it can see (`foes`: [{ di, dj, boss }],
 * squares from the hero), or null if none is close enough to fight. Every one of them has to stay in
 * the picture, so an archer across the room keeps the camera back. A boss needs its whole room in
 * view, for the warnings on the floor: Infinity, back to the player's own distance at once. `aspect` is the screen's width / height.
 */
export function closeUpDistance(foes, squareSize, aspect) {
    if (foes.some((f) => f.boss)) return Infinity;
    if (!foes.some((f) => Math.max(Math.abs(f.di), Math.abs(f.dj)) <= NEAR)) return null;
    const reach = Math.max(...foes.map((f) => Math.hypot(f.di, f.dj))) * squareSize + MARGIN;
    // Metres of floor seen around the hero for each metre of distance, at the usual angle and field
    // of view: towards the bottom of the screen, or to the sides on a tall phone.
    const seen = Math.min(0.63, 0.76 * aspect);
    return Math.max(CLOSEST, reach / seen);
}

/** The camera's distance, eased from frame to frame. */
export function createCloseUp() {
    let own = null; // the player's own distance, while the camera is away from it
    let last = null; // what update() last answered
    let wanted = 0;
    let until = -Infinity;
    let byHand = false; // zoomed during this fight: leave it alone until the fight is over
    return {
        /** Forget everything (the camera was put back at its starting place). */
        reset() {
            own = last = null;
            until = -Infinity;
            byHand = false;
        },
        /**
         * The distance to use this frame. `distance` is where the camera is, `close` what
         * closeUpDistance gave, `now` the game's clock and `dt` the frame's seconds.
         */
        update(distance, close, now, dt) {
            if (close !== null) {
                wanted = close;
                until = now + LINGER;
            }
            const fighting = now < until;
            if (last !== null && Math.abs(distance - last) > last * BY_HAND) {
                own = null;
                byHand = fighting;
            }
            if (!fighting) byHand = false;
            const goal = Math.min(own ?? distance, fighting && !byHand ? wanted : Infinity);
            if (own === null && goal < distance) own = distance;
            if (own !== null) {
                distance += (goal - distance) * (1 - Math.exp(-dt * (goal < distance ? EASE_IN : EASE_OUT)));
                if (goal === own && own - distance < 0.02) {
                    distance = own;
                    own = null;
                }
            }
            return (last = distance);
        },
    };
}
