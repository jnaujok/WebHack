// The touch controls' movement pad and when the controls appear.
import assert from 'node:assert/strict';
import { padDirection, wantsTouchControls, allowsSelection } from '../src/touch-controls.js';
import { LOG_LINES, LOG_SECONDS } from '../src/hud.js';

assert.equal(padDirection(0, 0), null, 'the centre of the pad is a dead zone');
assert.equal(padDirection(5, -5), null, 'small nudges do nothing');
assert.equal(padDirection(0, -40), 'ArrowUp');
assert.equal(padDirection(0, 40), 'ArrowDown');
assert.equal(padDirection(-40, 0), 'ArrowLeft');
assert.equal(padDirection(40, 0), 'ArrowRight');
assert.equal(padDirection(40, -30), 'ArrowRight', 'diagonals go the stronger way');
assert.equal(padDirection(-20, 35), 'ArrowDown');
assert.equal(padDirection(NaN, 10), null);
assert.equal(padDirection(30, 0, 40), null, 'the dead zone can be widened');

assert.equal(wantsTouchControls('', true), true, 'touch screens get the controls');
assert.equal(wantsTouchControls('', false), false, 'mouse and keyboard do not');
assert.equal(wantsTouchControls('?touch=1', false), true, '?touch=1 forces them on');
assert.equal(wantsTouchControls('?touch=0', true), false, '?touch=0 hides them');

const fakeTarget = (match) => ({ closest: (sel) => (sel.includes(match) ? {} : null) });
assert.equal(allowsSelection(fakeTarget('input')), true, 'typing fields can still select text');
assert.equal(allowsSelection({ closest: () => null }), false, 'the rest of the game cannot');
assert.equal(allowsSelection(null), false);

assert.equal(LOG_LINES, 2, 'the on-screen log is two lines');
assert.equal(LOG_SECONDS, 5, 'and each line fades after five seconds');

console.log('touch controls ok');
