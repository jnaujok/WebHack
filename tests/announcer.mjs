// The announcer's recordings: each one listed has its file, and none is played for words it doesn't say.
import { existsSync, readdirSync } from 'node:fs';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { spokenUrl, wordingKey } from '../src/announcer-voice.js';
import { SPOKEN } from '../src/spoken-lines.js';

let fails = 0;
const check = (ok, label) => { if (!ok) { fails++; console.log('FAIL', label); } };
const file = (id) => new URL(`../public/assets/voice/${id}.mp3`, import.meta.url);

for (const id of Object.keys(SPOKEN)) {
    check(ACHIEVEMENTS[id], `${id} is an achievement`);
    check(existsSync(file(id)), `${id} has its recording`);
}
for (const name of readdirSync(new URL('../public/assets/voice/', import.meta.url))) {
    check(SPOKEN[name.replace(/\.mp3$/, '')], `${name} is listed`);
}

const welcome = { id: 'welcome', ...ACHIEVEMENTS.welcome };
const spoken = { welcome: wordingKey(welcome) };
check(spokenUrl(welcome, spoken) === `/assets/voice/welcome.mp3?v=${spoken.welcome}`, 'a recorded achievement has its address');
const newer = { welcome: `${spoken.welcome}.abc` };
check(spokenUrl(welcome, newer) === `/assets/voice/welcome.mp3?v=${newer.welcome}`, 'a new recording of the same words has a new address');
check(spokenUrl({ ...welcome, text: `${welcome.text} Mostly.` }, spoken) === null, 'a reworded one is not read out in its old words');
check(spokenUrl({ ...welcome, title: 'Hello' }, spoken) === null, 'nor a retitled one');
check(spokenUrl({ id: 'died', ...ACHIEVEMENTS.died }, spoken) === null, 'nor one that was never recorded');
if (fails) { console.log(`${fails} checks failed`); process.exitCode = 1; } else console.log('announcer ok');
