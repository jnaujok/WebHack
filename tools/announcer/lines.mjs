// Prints what the announcer says for each achievement, as JSON { id: line }, for record.py:
//   node tools/announcer/lines.mjs > lines.json
import { ACHIEVEMENTS } from '../../src/achievements.js';

// Lines that have to be written differently to be said right.
const SAID = {
    rats10: (line) => line.replace('Pied Piper', 'The Pide Piper'),
    riposte: (line) => line.replace('En Garde!', 'On guard!').replace('riposte', 'rih-post'),
    // On screen this one is cut off mid-word. Say the word; switch_off.py runs him down.
    wonWebHack: (line) => line.replace(/let you w$/, 'let you win.'),
};

const lines = {};
for (const [id, { title, text }] of Object.entries(ACHIEVEMENTS)) {
    const heading = title.replace(/\s*\((.+)\)$/, ', $1');
    const line = `${/[.!?]$/.test(heading) ? heading : `${heading}!`} ${text}`;
    lines[id] = SAID[id] ? SAID[id](line) : line;
}
console.log(JSON.stringify(lines, null, 2));
