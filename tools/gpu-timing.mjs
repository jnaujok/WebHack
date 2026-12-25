// How long the graphics card spends on each part of the picture, measured by the card itself.
//
//   node server.js                       (in one terminal)
//   node tools/gpu-timing.mjs --out times.json --levels medium,high --size 1920x1080
//
// It needs Playwright, and Chrome on a computer with a real graphics card and a screen or a virtual
// one: software drawing has no timer. Each part's time is the whole frame with everything on, less
// the whole frame with that part off, with the two drawn turn about so that a change in the card's
// speed falls on both. Set CHROME to the browser's path and CHROME_ARGS to any flags it needs.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const option = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at < 0 ? fallback : process.argv[at + 1];
};
const url = option('url', 'http://localhost:3000');
const [width, height] = option('size', '1920x1080').split('x').map(Number);
const levels = option('levels', 'medium').split(',');
const scenes = option('scenes', 'hall,pool,fight').split(',');
const rounds = Number(option('rounds', 12)); // of ten frames on and ten frames off
const out = option('out', 'gpu-times.json');

const browser = await chromium.launch({
    headless: option('headed') === undefined,
    executablePath: process.env.CHROME || undefined,
    args: (process.env.CHROME_ARGS ?? '').split(' ').filter(Boolean),
});
const results = [];
for (const level of levels) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => /shader|THREE\.WebGLProgram/i.test(m.text()) && errors.push(m.text().slice(0, 500)));
    await page.goto(`${url}/?debug&seed=audit&graphics=${level}`);
    await page.click('#enter-dungeon');
    await page.waitForFunction(() => window.webhack, null, { timeout: 300000 });
    for (const scene of scenes) {
        const result = await page.evaluate(measure, { scene, rounds });
        results.push({ level, scene, ...result, errors: [...errors] });
        writeFileSync(out, JSON.stringify(results, null, 1));
        console.log(level, scene, JSON.stringify(result));
    }
    await page.close();
}
await browser.close();

/** Runs in the page: sets a scene, then times it. */
async function measure({ scene, rounds }) {
    const game = window.webhack;
    const { pipeline, renderer } = game;
    const gl = renderer.getContext();
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (!timer) return { gpu, note: 'not measured: this browser gives no graphics card timer' };

    renderer.setAnimationLoop(null);
    if (game.creating) {
        game.unspentWarned = true;
        game.beginAdventure();
    }
    const floor = scene === 'pool' ? 8 : 1;
    await game.loadFloorModels(floor);
    game.startLevel(floor);
    game.menuOpen = true; // the world stands still, but is still drawn
    if (scene === 'pool') {
        const [i, j] = game.plan.decor.pools[0];
        game.cell = { i, j };
        game.placeHero();
    }
    if (scene === 'fight') {
        const [{ createTypeModel, ownModelPaths }, { MONSTER_TYPES }, { preloadModels }] = await Promise.all([
            import('/src/monsters.js'),
            import('/src/combat.js'),
            import('/src/models.js'),
        ]);
        const types = ['troll', 'kobold', 'ochreJelly', 'magmaCrawler', 'troll', 'kobold', 'ochreJelly', 'slagling']
            .filter((key) => MONSTER_TYPES[key])
            .map((key) => ({ key, ...MONSTER_TYPES[key] }));
        await preloadModels(types.flatMap((type) => ownModelPaths(type, 'male')));
        types.forEach((type, k) => {
            const model = createTypeModel(type);
            const angle = (k / types.length) * Math.PI * 2;
            model.group.position.copy(game.player.position);
            model.group.position.x += Math.cos(angle) * 2.2;
            model.group.position.z += Math.sin(angle) * 2.2;
            model.group.traverse((o) => (o.castShadow = Boolean(o.isMesh)));
            model.update?.(0.1, game.camera, false);
            game.scene.add(model.group);
        });
    }

    const tick = () => new Promise((done) => requestAnimationFrame(done));
    const draw = () => {
        game.lastFrame = performance.now() - 16;
        game.render();
    };
    for (let i = 0; i < 400 && (i < 30 || game.warmQueue?.length); i++) {
        draw();
        await tick();
    }

    const waiting = [];
    const timed = async (into, frames) => {
        for (let i = 0; i < frames; i++) {
            const query = gl.createQuery();
            gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
            draw();
            gl.endQuery(timer.TIME_ELAPSED_EXT);
            if (i >= 3) waiting.push([into, query]); // the first frames after a switch settle
            else gl.deleteQuery(query);
            await tick();
        }
    };
    const collect = async () => {
        for (const [into, query] of waiting.splice(0)) {
            while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await tick();
            into.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(query);
        }
    };
    const at = (list, share) => [...list].sort((a, b) => a - b)[Math.floor(list.length * share)];
    const round = (ms) => Math.round(ms * 1000) / 1000;

    gl.getParameter(timer.GPU_DISJOINT_EXT);
    const everything = [];
    const { features } = pipeline;
    const parts = {};
    for (const key of Object.keys(features.on)) {
        const on = [];
        const off = [];
        features.set(key, false);
        await timed([], 5); // any shader made for this switch is made now, not in the timing
        for (let r = 0; r < rounds; r++) {
            features.set(key, true);
            await timed(on, 10);
            features.set(key, false);
            await timed(off, 10);
        }
        features.set(key, true);
        await collect();
        parts[key] = { ms: round(at(on, 0.5) - at(off, 0.5)), on: round(at(on, 0.5)), off: round(at(off, 0.5)) };
        everything.push(...on);
    }
    return {
        gpu,
        size: [pipeline.width, pipeline.height],
        frame: { median: round(at(everything, 0.5)), p95: round(at(everything, 0.95)), frames: everything.length },
        parts,
        interrupted: gl.getParameter(timer.GPU_DISJOINT_EXT),
    };
}
