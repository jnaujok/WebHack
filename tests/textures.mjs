// Texture size caps used to keep model textures within a phone's memory.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
const { cappedSize, MAX_TEXTURE_SIZE, cappedTexturesPlugin, oldWebKit, withDecodeSlot, MAX_DECODES } = await import(join(root, 'src/textures.js'));
let fails = 0;
const check = (label, ok) => { if (!ok) { fails++; console.log('FAIL', label); } };
const eq = (a, b) => a.width === b.width && a.height === b.height;
check('desktop cap outside a phone', MAX_TEXTURE_SIZE === 2048);
check('a 4096 square shrinks to the cap', eq(cappedSize(4096, 4096, 1024), { width: 1024, height: 1024 }));
check('keeps the aspect ratio', eq(cappedSize(4096, 2048, 1024), { width: 1024, height: 512 }));
check('small images are left alone', eq(cappedSize(256, 256, 1024), { width: 256, height: 256 }));
check('never shrinks to zero', eq(cappedSize(8192, 2, 1024), { width: 1024, height: 1 }));
const parser = { textureLoader: 'original' };
check('plugin has a name', cappedTexturesPlugin(parser).name === 'CAPPED_TEXTURES');
check('plugin leaves Node alone (no document)', parser.textureLoader === 'original');

// Which browsers decode with an <img> (WebKit before 17).
const UA = {
    safari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
    safari17: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
    iosSafari16: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    iosChrome16: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
    iosChrome18: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
};
for (const k of ['safari16', 'iosSafari16', 'iosChrome16']) check('old WebKit: ' + k, oldWebKit(UA[k]));
for (const k of ['safari17', 'iosChrome18', 'chrome', 'android', 'edge']) check('not old WebKit: ' + k, !oldWebKit(UA[k]));
check('Safari with no version counts as old', oldWebKit('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15'));

// The decode limit holds even when new work arrives just as a slot changes hands, a few microtasks
// after a decode finishes. Each delay below lands the new work at a different moment of that handover.
const ticks = (n) => { let p = Promise.resolve(); for (let i = 0; i < n; i++) p = p.then(() => {}); return p; };
let most = 0;
for (let delay = 0; delay <= 12; delay++) {
    let running = 0;
    const releases = [];
    const jobs = [];
    const job = () => withDecodeSlot(async () => {
        running++; most = Math.max(most, running);
        await new Promise((r) => releases.push(r));
        running--;
    });
    jobs.push(job(), job(), job()); // two run, one waits
    await ticks(10);
    const late = ticks(delay).then(() => jobs.push(job()));
    releases.shift()(); // the first decode finishes
    await late;
    for (let k = 0; k < 30; k++) {
        await ticks(5);
        while (releases.length) releases.shift()();
    }
    await Promise.all(jobs);
}
check(`never more than ${MAX_DECODES} decodes at once (saw ${most})`, most <= MAX_DECODES);

if (fails) { console.log(`${fails} checks failed`); process.exitCode = 1; } else console.log('textures ok');
