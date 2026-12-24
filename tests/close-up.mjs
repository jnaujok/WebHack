// The camera's close-up in close combat (src/close-up.js).
import { closeUpDistance, createCloseUp, CLOSEST } from '../src/close-up.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const near = (a, b, by = 0.05) => Math.abs(a - b) < by;
const WIDE = 16 / 9;
const beside = { di: 1, dj: 0 };

check(closeUpDistance([], 2, WIDE) === null, 'nobody about: no close-up');
check(closeUpDistance([{ di: 2, dj: 0 }], 2, WIDE) === null, 'two squares off is not close combat');
check(closeUpDistance([beside], 2, WIDE) === CLOSEST, 'a monster beside you brings the camera right in');
check(closeUpDistance([{ di: 1, dj: 1 }], 2, WIDE) === CLOSEST, 'so does one at the corner');
check(closeUpDistance([beside, { di: 5, dj: 0 }], 2, WIDE) > 15, 'another across the room stays in the picture');
check(closeUpDistance([{ ...beside, boss: true }], 2, WIDE) === Infinity, 'no close-up on a boss');
check(closeUpDistance([beside, { di: 4, dj: 0, boss: true }], 2, WIDE) === Infinity, "nor on a boss's helpers");
check(closeUpDistance([beside], 2, 9 / 19.5) > CLOSEST, 'a tall phone screen keeps further back');

// Plays `seconds` of frames, `act(distance)` standing in for the player's hand on the zoom.
const DT = 1 / 60;
let now = 0;
const play = (camera, distance, seconds, close, act = (d) => d) => {
    for (let t = 0; t < seconds; t += DT) distance = camera.update(act(distance), close, (now += DT), DT);
    return distance;
};

let camera = createCloseUp();
let d = play(camera, 19.3, 5, null);
check(d === 19.3, 'locked off while nothing is close');
d = camera.update(d, 9, (now += DT), DT);
check(d > 18, 'it eases in, it does not jump');
d = play(camera, d, 4, 9);
check(near(d, 9), `in close during the fight (${d})`);
d = play(camera, d, 1, null);
check(near(d, 9), 'it waits a moment after the last blow');
d = play(camera, d, 6, null);
check(d === 19.3, `and goes back exactly where it was (${d})`);
for (let n = 0; n < 20; n++) d = play(camera, play(camera, d, 0.7, 9), 2.2, null);
d = play(camera, d, 8, null);
check(d === 19.3, `no drift over many fights (${d})`);

check(play(createCloseUp(), 6, 3, 9) === 6, 'closer than that already: left alone');

camera = createCloseUp();
d = play(camera, 19.3, 4, 9);
d = play(camera, d * 1.5, 3, 9);
check(near(d, 13.5), `zooming in a fight wins over the close-up (${d})`);
d = play(camera, d, 4, null);
check(near(d, 13.5), 'and stays after it');
d = play(camera, d, 4, 9);
check(near(d, 9), 'the next fight closes in again');
d = play(camera, d, 2, null);
d = play(camera, 12, 5, null);
check(d === 12, 'zooming while it is going back wins too');

camera = createCloseUp();
d = play(camera, 19.3, 4, 9);
d = play(camera, d, 1, Infinity);
check(d > 16, `a boss joining the fight sends it back without a wait (${d})`);

camera = createCloseUp();
play(camera, 19.3, 4, 9);
camera.reset();
check(play(camera, 19.3, 1, null) === 19.3, 'a new floor starts afresh');

console.log(fails ? `${fails} close-up checks failed` : 'all close-up checks passed');
process.exitCode = fails ? 1 : 0;
