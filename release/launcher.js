// The packaged game's entry point. The release build bundles this file (with server.js, Express and
// ws) into a single executable that carries its own Node.js, so players need nothing installed.
// It serves the game from the app folder beside the executable, opens it in the default browser,
// and shows the addresses friends on the same network can use to join the shared dungeon.
//
// Options: --port N (default 3000, or the next free one), --no-browser.
// Try it from the repository without packaging: node release/launcher.js
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { isSea } from 'node:sea';
import { startServer } from '../server.js';

/* global WEBHACK_VERSION */
const VERSION = typeof WEBHACK_VERSION === 'string' ? WEBHACK_VERSION : 'dev';
const PORT_ATTEMPTS = 20;

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const wantBrowser = !args.includes('--no-browser') && !process.env.WEBHACK_NO_BROWSER;
const firstPort = Number(option('--port') ?? process.env.PORT) || 3000;

/** The packaged game's files sit in app/ beside the executable; unpackaged, the repository is the root. */
function gameRoot() {
  if (!isSea()) return path.resolve(import.meta.dirname, '..');
  // Resolve symlinks so a link to the executable (say in ~/bin) still finds the app folder.
  return path.join(path.dirname(fs.realpathSync(process.execPath)), 'app');
}

/**
 * Where the server keeps its own files (the shared dungeon's leaderboard): a data folder beside the
 * WebHack program, so replacing the app folder with a new version keeps it.
 */
function dataDir(root) {
  if (process.env.WEBHACK_DATA) return process.env.WEBHACK_DATA;
  return isSea() ? path.join(path.dirname(root), 'data') : path.join(root, 'data');
}

/** Listens on the first free port from firstPort on, so a second copy (or another program) on 3000 is fine. */
async function listen(root) {
  for (let port = firstPort; port < firstPort + PORT_ATTEMPTS; port++) {
    try {
      return { server: await startServer({ root, port, dataDir: dataDir(root) }), port };
    } catch (err) {
      if (err.code !== 'EADDRINUSE' && err.code !== 'EACCES') throw err;
    }
  }
  throw new Error(`Ports ${firstPort} to ${firstPort + PORT_ATTEMPTS - 1} are all in use.`);
}

function openBrowser(url) {
  const [command, commandArgs] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  try {
    const child = spawn(command, commandArgs, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => console.log(`Couldn't open a browser. Open ${url} yourself.`));
    child.unref();
  } catch {
    console.log(`Couldn't open a browser. Open ${url} yourself.`);
  }
}

/** This computer's addresses on the local network (IPv4), for friends joining the shared dungeon. */
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

/** On Windows the console window closes as soon as the program ends, so hold it open to show the error. */
function waitForEnter() {
  if (process.platform !== 'win32' || !process.stdin.isTTY) return Promise.resolve();
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Press Enter to close this window.', () => { rl.close(); resolve(); });
  });
}

async function main() {
  const root = gameRoot();
  if (!fs.existsSync(path.join(root, 'public', 'index.html'))) {
    throw new Error(`The game's files are missing from ${root}. Keep the app folder next to the WebHack program.`);
  }
  console.log(`WebHack ${VERSION}`);
  const { server, port } = await listen(root);
  const url = `http://localhost:${port}/`;
  console.log(`\nThe game is running at ${url}`);
  console.log(`Shared dungeon (multiplayer): ${url}?online`);
  const lan = lanAddresses();
  if (lan.length) {
    console.log('\nFriends on the same network can join your shared dungeon at:');
    for (const address of lan) console.log(`  http://${address}:${port}/?online`);
  }
  console.log(`\nThe leaderboard is saved in ${dataDir(root)}`);
  console.log('\nKeep this window open while you play. Close it (or press Ctrl+C) to stop the game.');
  if (wantBrowser) openBrowser(url);

  const stop = () => {
    console.log('\nStopping WebHack.');
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch(async (err) => {
  console.error(`\nWebHack couldn't start: ${err.message}`);
  await waitForEnter();
  process.exit(1);
});
