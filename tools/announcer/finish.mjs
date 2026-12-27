// Turns the announcer's recordings (record.py) into the game's sound files:
//   node tools/announcer/finish.mjs RECORDINGS_DIR [ID ...]
// Trims the pauses, sets the pace, evens out the loudness, writes public/assets/voice/<id>.mp3 and
// lists them in src/spoken-lines.js. A line whose achievement has since been reworded is left out.
// Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ACHIEVEMENTS } from '../../src/achievements.js';
import { wordingKey } from '../../src/announcer-voice.js';
import { SPOKEN } from '../../src/spoken-lines.js';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'public/assets/voice');
const PACE = 1.15; // against the voice's own
// Made by a script of their own, pace, loudness and all: only encoded here.
const READY = { wonWebHack: 'wonWebHack-ending' }; // switch_off.py

const [from, ...only] = process.argv.slice(2);
if (!from) {
    console.error('Usage: node tools/announcer/finish.mjs RECORDINGS_DIR [ID ...]');
    process.exit(2);
}
const report = JSON.parse(readFileSync(join(from, 'report.json'), 'utf8'));
const lines = JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, 'lines.mjs')], { encoding: 'utf8' }));
mkdirSync(OUT, { recursive: true });

const spoken = { ...SPOKEN };
for (const [id, { line }] of Object.entries(report)) {
    if (only.length && !only.includes(id)) continue;
    if (line !== lines[id]) {
        console.log(`${id}: reworded since it was recorded, so left out`);
        continue;
    }
    const filters = [
        // Keeps a little before the first sound, which may be a soft consonant.
        'silenceremove=start_periods=1:start_silence=0.15:start_threshold=-45dB:stop_periods=-1:stop_duration=0.35:stop_silence=0.3:stop_threshold=-40dB',
        `atempo=${PACE}`,
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        // Some readings stop while the last sound is still dying away: fade that out, then a breath of silence.
        'areverse,afade=t=in:d=0.06,areverse,apad=pad_dur=0.3',
    ];
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(from, `${READY[id] ?? id}.flac`), '-af', READY[id] ? 'anull' : filters.join(','),
        '-ar', '24000', '-ac', '1', '-b:a', '48k', '-map_metadata', '-1', join(OUT, `${id}.mp3`)]);
    const sound = createHash('sha256').update(readFileSync(join(OUT, `${id}.mp3`))).digest('hex').slice(0, 8);
    spoken[id] = `${wordingKey(ACHIEVEMENTS[id])}.${sound}`;
}

const entries = Object.keys(ACHIEVEMENTS).filter((id) => spoken[id]).map((id) => `    ${id}: '${spoken[id]}',\n`);
writeFileSync(join(ROOT, 'src/spoken-lines.js'), `// The achievements the announcer has read aloud: id -> which wording and recording (see spokenUrl).
// Written by tools/announcer/finish.mjs; don't edit by hand.
export const SPOKEN = {
${entries.join('')}};
`);
console.log(`${entries.length} of ${Object.keys(ACHIEVEMENTS).length} achievements can be heard.`);
