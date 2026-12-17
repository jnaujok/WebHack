// Builds the downloadable game for one platform: a single executable that carries Node.js and the
// server (a Node single executable application), next to an app folder with the files the browser
// loads. Players unpack it and double-click WebHack; nothing else needs installing.
//
//   node release/build.mjs --target linux-x64 [--version v1.2.0] [--archive]
//
// Targets: windows-x64, macos-arm64, macos-x64, linux-x64, linux-arm64. Any target builds on any
// host, but macOS needs a signed executable (Apple Silicon won't run an unsigned one), and only a
// Mac can sign it, so build the macOS targets on a Mac. Output goes to dist/WebHack-<version>-<target>/
// and, with --archive, dist/WebHack-<version>-<target>.zip (.tar.gz for Linux).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(DIST, '.node-cache');

const TARGETS = {
  'windows-x64': { node: 'win-x64', exe: 'WebHack.exe', archive: 'zip' },
  'macos-arm64': { node: 'darwin-arm64', exe: 'WebHack', archive: 'zip' },
  'macos-x64': { node: 'darwin-x64', exe: 'WebHack', archive: 'zip' },
  'linux-x64': { node: 'linux-x64', exe: 'WebHack', archive: 'tar.gz' },
  'linux-arm64': { node: 'linux-arm64', exe: 'WebHack', archive: 'tar.gz' },
};

// The files the browser loads. The client only needs three.js from node_modules (see the import map
// in public/index.html); the server's own code and packages are bundled into the executable.
const APP_FILES = [
  'public',
  'src',
  'LICENSE',
  'node_modules/three/package.json',
  'node_modules/three/LICENSE',
  'node_modules/three/build',
  'node_modules/three/examples/jsm',
];

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const targetName = option('--target');
const target = TARGETS[targetName];
if (!target) {
  console.error(`Usage: node release/build.mjs --target <${Object.keys(TARGETS).join('|')}> [--version v1.2.0] [--archive]`);
  process.exit(2);
}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = option('--version') ?? `v${pkg.version}`;
const name = `WebHack-${version}-${targetName}`;
const out = path.join(DIST, name);
const host = process.platform;

// On Windows use its own tar (bsdtar, which reads and writes zips), not Git Bash's GNU tar.
const TAR = host === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

const run = (command, commandArgs, options = {}) => execFileSync(command, commandArgs, { stdio: 'inherit', ...options });

/** Downloads (once) the official Node.js for the target, the same version as this one, and checks its checksum. */
async function nodeBinary() {
  // A single executable must use the same Node.js version as the one that builds it.
  const base = `https://nodejs.org/dist/${process.version}`;
  const isWindows = target.node.startsWith('win');
  const archive = `node-${process.version}-${target.node}.${isWindows ? 'zip' : 'tar.gz'}`;
  const dir = path.join(CACHE, `node-${process.version}-${target.node}`);
  const binary = path.join(dir, isWindows ? 'node.exe' : path.join('bin', 'node'));
  if (fs.existsSync(binary)) return binary;

  fs.mkdirSync(CACHE, { recursive: true });
  console.log(`Downloading ${base}/${archive}`);
  const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const expected = sums.split('\n').find((line) => line.endsWith(`  ${archive}`))?.split(' ')[0];
  const response = await fetch(`${base}/${archive}`);
  if (!response.ok || !expected) throw new Error(`Couldn't download ${archive} (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) throw new Error(`${archive} failed its checksum (${actual}, expected ${expected}).`);
  const archivePath = path.join(CACHE, archive);
  fs.writeFileSync(archivePath, bytes);
  // Windows' tar (bsdtar) reads zips too; elsewhere use unzip for the Windows build.
  if (isWindows && host !== 'win32') run('unzip', ['-q', '-o', archivePath, '-d', CACHE]);
  else run(TAR, ['-xf', archivePath, '-C', CACHE]);
  fs.rmSync(archivePath);
  return binary;
}

async function main() {
  console.log(`Building ${name}`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const work = path.join(DIST, `.build-${targetName}`);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  // 1. The launcher, server, Express and ws in one CommonJS file (a single executable can't load
  //    modules from disk, only Node's own).
  const bundle = path.join(work, 'webhack.cjs');
  await build({
    entryPoints: [path.join(ROOT, 'release', 'launcher.js')],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: `node${process.versions.node.split('.')[0]}`,
    define: { WEBHACK_VERSION: JSON.stringify(version) },
    // ws's optional native speed-ups; it runs fine without them.
    external: ['bufferutil', 'utf-8-validate'],
    logOverride: { 'empty-import-meta': 'silent' },
    logLevel: 'warning',
  });

  // 2. The executable: the target's Node.js with the bundle inside.
  const node = await nodeBinary();
  const exe = path.join(out, target.exe);
  const baseExe = path.join(work, path.basename(node));
  fs.copyFileSync(node, baseExe);
  const isMac = target.node.startsWith('darwin');
  if (isMac && host === 'darwin') run('codesign', ['--remove-signature', baseExe]);
  const seaConfig = path.join(work, 'sea-config.json');
  fs.writeFileSync(seaConfig, JSON.stringify({
    main: bundle,
    mainFormat: 'commonjs',
    executable: baseExe,
    output: exe,
    disableExperimentalSEAWarning: true,
    // Code cache and snapshots only load on the platform that made them, and targets can be cross-built.
    useCodeCache: false,
    useSnapshot: false,
  }, null, 2));
  run(process.execPath, ['--build-sea', seaConfig]);
  fs.chmodSync(exe, 0o755);
  if (isMac) {
    // With APPLE_SIGNING_IDENTITY (a Developer ID Application certificate in the keychain) the
    // executable is signed for distribution, with the hardened runtime that notarization needs;
    // without it, ad hoc, which Apple Silicon needs to run it at all.
    const identity = process.env.APPLE_SIGNING_IDENTITY;
    if (host === 'darwin' && identity) {
      run('codesign', ['--sign', identity, '--force', '--timestamp', '--options', 'runtime',
        '--entitlements', path.join(ROOT, 'release', 'entitlements.plist'), exe]);
    } else if (host === 'darwin') run('codesign', ['--sign', '-', '--force', exe]);
    else console.warn('Warning: the macOS executable is unsigned (build on a Mac to sign it); Apple Silicon Macs will refuse to run it.');
  }

  // 3. The files the browser loads, and a note for players.
  for (const file of APP_FILES) {
    fs.cpSync(path.join(ROOT, file), path.join(out, 'app', file), { recursive: true });
  }
  const readme = fs.readFileSync(path.join(ROOT, 'release', 'README.txt'), 'utf8').replaceAll('{{VERSION}}', version);
  fs.writeFileSync(path.join(out, 'README.txt'), host === 'win32' || targetName.startsWith('windows') ? readme.replaceAll('\n', '\r\n') : readme);
  fs.rmSync(work, { recursive: true, force: true });

  // 4. The download.
  if (args.includes('--archive')) {
    const file = `${name}.${target.archive}`;
    const archivePath = path.join(DIST, file);
    fs.rmSync(archivePath, { force: true });
    if (target.archive === 'tar.gz') run(TAR, ['-czf', file, name], { cwd: DIST });
    else if (host === 'win32') run(TAR, ['-a', '-cf', file, name], { cwd: DIST });
    else if (host === 'darwin') run('ditto', ['-c', '-k', '--keepParent', name, file], { cwd: DIST });
    else run('zip', ['-qry', file, name], { cwd: DIST });
    console.log(`Wrote dist/${file} (${(fs.statSync(archivePath).size / 1e6).toFixed(0)} MB)`);
  } else {
    console.log(`Wrote dist/${name}/`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
