import express from 'express';
import path from 'node:path';
import { modelDownloads } from './asset-weights.js';
import { attachMultiplayer } from './server/multiplayer.js';

const PORT = 3000;

// Models and textures rarely change and are by far the biggest download (hundreds of MB), so the
// browser may keep and reuse them for a week without asking again. After that it revalidates with
// the ETag and gets a body-less 304 unless the file really changed, so it never downloads a model
// twice. Code (HTML, CSS, JS) keeps the default max-age=0 so updates show up on the next reload.
const ASSET_MAX_AGE = '7d';

/** The game's web app, serving the files under root (the repository, or the release's app folder). */
export function createApp(root = import.meta.dirname) {
  const app = express();

  // Download sizes for the loading screen's percentage, worked out once at startup.
  const MODEL_DOWNLOADS = modelDownloads(path.join(root, 'public', 'assets', 'models'));
  app.get('/model-downloads.json', (req, res) => res.json(MODEL_DOWNLOADS));
  app.use('/assets', express.static(path.join(root, 'public', 'assets'), { maxAge: ASSET_MAX_AGE }));
  app.use(express.static(path.join(root, 'public'), {
    setHeaders(res, filePath) {
      if (/\.(jpe?g|png|webp|ktx2)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
    },
  }));

  // Serve app files from the src directory
  app.use('/src', express.static(path.join(root, 'src')));

  // Serve static files from node_modules
  app.use('/node_modules', express.static(path.join(root, 'node_modules')));

  // Route for the main page
  app.get('/', (req, res) => {
    res.sendFile(path.join(root, 'public', 'index.html'));
  });

  return app;
}

/**
 * Starts the game server (web app plus the shared dungeon's WebSocket rooms) on port. Resolves with
 * the listening http.Server, or rejects if the port can't be used (for example EADDRINUSE).
 * The server's own files (the shared dungeon's leaderboard) go in dataDir: WEBHACK_DATA if set,
 * otherwise data/ under the game's root.
 */
export function startServer({ root, port = PORT, dataDir } = {}) {
  const data = process.env.WEBHACK_DATA || dataDir || path.join(root ?? import.meta.dirname, 'data');
  const app = createApp(root);
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      // The shared dungeon: WebSocket rooms per floor at ws://localhost:3000/play (server/multiplayer.js).
      attachMultiplayer(server, { leaderboardFile: path.join(data, 'leaderboard.json') });
      resolve(server);
    });
  });
}

// npm start. The packaged release starts the server through release/launcher.js instead.
if (import.meta.main) {
  const port = Number(process.env.PORT) || PORT;
  startServer({ port }).then(() => console.log(`Server running at http://localhost:${port}`));
  // Ctrl+C ends through process.exit, so the leaderboard's last changes are written first.
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}
