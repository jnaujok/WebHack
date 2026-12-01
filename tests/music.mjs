// The loading-screen theme's notes: a clean loop that stays in key.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
const { LOADING_THEME } = await import(join(root, 'src/audio.js'));
let fails = 0;
const check = (label, ok) => { if (!ok) { fails++; console.log('FAIL', label); } };
const { chords, pattern, tune, eighth } = LOADING_THEME;
check('eight bars', chords.length === 8);
check('every chord has the notes the pattern plays', chords.every((c) => pattern.every((k) => c[k] !== undefined)));
check('two tune notes a bar', tune.length === chords.length * 2);
check('a bar is a pattern of eighth notes', pattern.length === 6 && eighth > 0);
// D harmonic minor: D E F G A Bb C#, plus C natural for the C and F chords.
const inKey = new Set([2, 4, 5, 7, 9, 10, 0, 1]);
check('all notes in D minor', [...chords.flat(), ...tune].every((n) => inKey.has(n % 12)));
check('notes in a comfortable range', [...chords.flat(), ...tune].every((n) => n >= 40 && n <= 80));
check('the loop ends on A, leading back to D', chords.at(-1)[0] % 12 === 9);
if (fails) { console.log(`${fails} checks failed`); process.exitCode = 1; } else console.log('music ok');
