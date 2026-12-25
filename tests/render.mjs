// The drawing pipeline's rules that need no graphics card: the switches, the debug views and automatic mode.
import { MeshBasicMaterial } from 'three';
import { Features, FEATURES, viewFromSearch } from '../src/render/features.js';
import { Governor, QUALITY, LEVELS } from '../src/render/quality.js';
import { aglow } from '../src/render/surfaces.js';

const failures = [];
const check = (ok, what) => ok || failures.push(what);

const features = new Features('?off=bloom,haze,nonsense');
check(!features.on.bloom && !features.on.haze, '?off= switches features off');
check(Object.entries(features.on).filter(([, on]) => !on).length === 2, '?off= leaves the rest on');
features.set('bloom', true);
check(features.on.bloom, 'a feature can be switched back on');
features.bloom.strength = 9;
check(new Features().bloom.strength === FEATURES.bloom.settings.strength, 'settings are not shared between pipelines');
check(new Features('?tone=aces').tone.curve === 'aces' && new Features('?tone=x').tone.curve === 'dungeon', '?tone= takes only known curves');
check(viewFromSearch('?view=normals') === 'normals' && viewFromSearch('?view=junk') === 'final', '?view= takes only known views');
check(LEVELS.every((level) => QUALITY[level].level === level), 'every level has its settings');
check(aglow(new MeshBasicMaterial()).clone().userData.glow > 1, 'a copy of a glowing material still glows');

// Runs automatic mode for `seconds` on a machine where a frame takes frameTime(governor) seconds.
function play(frameTime, seconds) {
    const g = new Governor({ choice: 'auto', guess: 'high', remember: false });
    let changes = 0;
    g.onChange = () => changes++;
    for (let now = 10; now < 10 + seconds; now += frameTime(g)) g.tick(now);
    return { level: g.level, scale: g.scale, changes };
}
const steady = play(() => 1 / 60, 60);
check(steady.level === 'high' && steady.scale === 1 && steady.changes === 0, 'a machine that keeps up is left alone');
const heavy = play((g) => Math.max(1 / 60, (g.scale * g.scale) / 52), 60);
check(heavy.level === 'high' && heavy.scale < 1, `52 frames a second is not enough: the resolution drops (${JSON.stringify(heavy)})`);
const slowScreen = play(() => 1 / 50, 120);
check(slowScreen.level === 'high' && slowScreen.scale === 1, `a 50 Hz screen keeps its full picture (${JSON.stringify(slowScreen)})`);
const weak = play(() => 1 / 20, 120);
check(weak.level === 'low', 'a weak machine ends on low');

if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
} else console.log('render ok');
