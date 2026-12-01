// Texture size caps used to keep model textures within a phone's memory.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
const { cappedSize, MAX_TEXTURE_SIZE, cappedTexturesPlugin } = await import(join(root, 'src/textures.js'));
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
if (fails) { console.log(`${fails} checks failed`); process.exitCode = 1; } else console.log('textures ok');
