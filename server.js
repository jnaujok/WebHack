import express from 'express';
import path from 'node:path';
import { modelDownloads } from './asset-weights.js';
import { attachMultiplayer } from './server/multiplayer.js';

const __dirname = import.meta.dirname;
const app = express();
const port = 3000;

// Models and textures rarely change and are by far the biggest download (hundreds of MB), so the
// browser may keep and reuse them for a week without asking again. After that it revalidates with
// the ETag and gets a body-less 304 unless the file really changed, so it never downloads a model
// twice. Code (HTML, CSS, JS) keeps the default max-age=0 so updates show up on the next reload.
const ASSET_MAX_AGE = '7d';

// Download sizes for the loading screen's percentage, worked out once at startup.
const MODEL_DOWNLOADS = modelDownloads(path.join(__dirname, 'public', 'assets', 'models'));
app.get('/model-downloads.json', (req, res) => res.json(MODEL_DOWNLOADS));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), { maxAge: ASSET_MAX_AGE }));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, filePath) {
    if (/\.(jpe?g|png|webp|ktx2)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
  },
}));

// Serve app files from the src directory
app.use('/src', express.static(path.join(__dirname, 'src')));

// Serve static files from node_modules
app.use('/node_modules', express.static(path.join(__dirname, 'node_modules')));

// Route for the main page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const server = app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});

// The shared dungeon: WebSocket rooms per floor at ws://localhost:3000/play (server/multiplayer.js).
attachMultiplayer(server);

