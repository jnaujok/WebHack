// Runs every test in this folder (each is a plain Node script that sets a failing exit code when
// a check fails) and reports which passed. Usage: npm test, or npm test -- combat loot
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const only = process.argv.slice(2);
const tests = readdirSync(dir)
    .filter((f) => f.endsWith('.mjs') && f !== 'run.mjs')
    .filter((f) => !only.length || only.includes(f.replace(/\.mjs$/, '')));
const failed = [];
for (const file of tests) {
    const started = Date.now();
    const result = spawnSync(process.execPath, [file], { cwd: dir, encoding: 'utf8' });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const ok = result.status === 0;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${file.padEnd(16)} ${seconds}s`);
    if (!ok) {
        failed.push(file);
        console.log((result.stdout + result.stderr).trim().split('\n').map((l) => `      ${l}`).join('\n'));
    }
}
console.log(failed.length ? `\n${failed.length} of ${tests.length} failed: ${failed.join(', ')}` : `\nAll ${tests.length} passed.`);
process.exitCode = failed.length ? 1 : 0;
