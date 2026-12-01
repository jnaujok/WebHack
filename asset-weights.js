// What the browser downloads for each model: the file itself plus the files it pulls in (a .gltf's
// .bin and textures, an .obj's .mtl), and how big each of those is. The loading screen uses this to
// show its percentage by bytes. A handful of character files and their textures are most of the
// download, so counting files would race to 90% and then sit there.
import fs from 'node:fs';
import path from 'node:path';

const MAP_LINE = /^\s*(?:map_\w+|bump|disp|decal|refl)\s+(?:-\S+\s+\S+\s+)*(\S+)\s*$/gm;

function externalUris(entries = []) {
  return entries.map((e) => e.uri).filter((uri) => uri && !uri.startsWith('data:')).map(decodeURIComponent);
}

/** The files (relative to root, with '/') that loading one model fetches, the model itself first. */
export function modelFiles(root, model) {
  const file = path.join(root, model);
  const dir = path.posix.dirname(model);
  const files = [model];
  try {
    if (model.endsWith('.gltf')) {
      const gltf = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const uri of [...externalUris(gltf.buffers), ...externalUris(gltf.images)]) files.push(path.posix.join(dir, uri));
    } else if (model.endsWith('.obj')) {
      const mtl = model.slice(0, -'.obj'.length) + '.mtl';
      files.push(mtl);
      const text = fs.readFileSync(path.join(root, mtl), 'utf8');
      for (const [, uri] of text.matchAll(MAP_LINE)) files.push(path.posix.join(dir, uri));
    }
  } catch {
    // An unreadable file just counts for itself.
  }
  return [...new Set(files)];
}

/**
 * { models: { 'folder/File.gltf': [files it fetches] }, sizes: { file: bytes } } for every model
 * under root. Textures shared by several models are listed under each but sized once.
 */
export function modelDownloads(root) {
  const models = {};
  const sizes = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(gltf|glb|obj)$/i.test(entry.name)) {
        const model = path.relative(root, full).split(path.sep).join('/');
        models[model] = modelFiles(root, model);
        for (const f of models[model]) {
          if (f in sizes) continue;
          try {
            sizes[f] = fs.statSync(path.join(root, f)).size;
          } catch {
            sizes[f] = 0;
          }
        }
      }
    }
  };
  walk(root);
  return { models, sizes };
}
