// The loading screen's percentage: what each model downloads, and preloadModels' progress reports.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { statSync } from 'node:fs';
const root = fileURLToPath(new URL('..', import.meta.url)); // the project folder
const { modelDownloads, modelFiles } = await import(join(root, 'asset-weights.js'));
let fails = 0;
const check = (label, ok) => { if (!ok) { fails++; console.log('FAIL', label); } };
const modelsDir = join(root, 'public/assets/models');
const size = (p) => statSync(join(modelsDir, p)).size;

const downloads = modelDownloads(modelsDir);
const { models, sizes } = downloads;
check('finds the models', Object.keys(models).length > 100);
check('uses / paths relative to the models folder', 'bestiary/Imp.glb' in models);
check('a .glb fetches only itself', models['bestiary/Imp.glb'].join() === 'bestiary/Imp.glb');
check('sizes are file sizes', sizes['bestiary/Imp.glb'] === size('bestiary/Imp.glb'));
const ranger = 'character-outfits/outfits/Male_Ranger.gltf';
const dir = 'character-outfits/outfits/';
const rangerParts = ['Male_Ranger.gltf', 'Male_Ranger.bin', 'T_Ranger_Normal.png', 'T_Ranger_BaseColor.png', 'T_Ranger_ORM.png',
    'T_Regular_Male_Normal.png', 'T_Regular_Male_Dark_BaseColor.png', 'T_Regular_Male_Roughness.png'].map((f) => dir + f);
check('a .gltf fetches its .bin and textures', models[ranger].slice().sort().join() === rangerParts.slice().sort().join());
const obj = Object.keys(models).find((p) => p.endsWith('.obj'));
check('an .obj fetches its .mtl', !obj || models[obj].includes(obj.replace(/\.obj$/, '.mtl')));
check('every listed file is sized', Object.values(models).flat().every((f) => f in sizes));
check('a missing model lists only itself', modelFiles(modelsDir, 'nope.gltf').join() === 'nope.gltf');

// In Node the loaders' fetches fail, so each file settles as failed; progress must still climb to exactly 1.
const { preloadModels } = await import(join(root, 'src/models.js'));
const warn = console.warn; console.warn = () => {};
const seen = [];
const failed = await preloadModels(['bestiary/Imp.glb', ranger, 'not/listed.glb'], (f) => seen.push(f), downloads);
check('reports failed files', failed.length === 3);
check('progress never goes backwards', seen.every((f, k) => k === 0 || f > seen[k - 1]));
check('progress stays within 0..1', seen.every((f) => f >= 0 && f <= 1));
check('progress ends at 1', seen.at(-1) === 1);
const seen2 = [];
await preloadModels(['a.glb', 'b.glb'], (f) => seen2.push(f));
check('without download sizes it counts files', seen2.join() === '0.5,1');
check('puts fetch back afterwards', !String(globalThis.fetch).includes('MODEL_ROOT'));
console.warn = warn;

if (fails) { console.log(`${fails} checks failed`); process.exitCode = 1; } else console.log('loading ok');
