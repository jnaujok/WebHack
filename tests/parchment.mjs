// The parchment map's sheet: it covers every square except those standing in 3D above it.
import { PlaneGeometry } from 'three';
import { sheetTriangles } from '../src/parchment.js';

const failures = [];
const check = (ok, what) => ok || failures.push(what);

const SIZE = 5;
const sheet = new PlaneGeometry(SIZE, SIZE, SIZE, SIZE).rotateX(-Math.PI / 2);
check(String(sheetTriangles(SIZE, new Set())) === String([...sheet.index.array]), 'with nothing in view the sheet is whole');

// The squares the triangles lie on, by where their middles are in the world.
const { position } = sheet.attributes;
function squares(triangles) {
    const found = new Map();
    for (let k = 0; k < triangles.length; k += 3) {
        const corners = triangles.slice(k, k + 3);
        const middle = (axis) => Math.floor(corners.reduce((sum, v) => sum + position[axis](v), 0) / 3 + SIZE / 2);
        const at = `${middle('getX')},${middle('getZ')}`;
        found.set(at, (found.get(at) ?? 0) + 1);
    }
    return found;
}
const inView = new Set(['0,0', '3,1', '4,4']);
const left = squares(sheetTriangles(SIZE, inView));
check(left.size === SIZE * SIZE - inView.size && [...left.values()].every((n) => n === 2), 'every other square keeps its two triangles');
check([...inView].every((square) => !left.has(square)), 'the squares in view are cut out, and not their mirror images');
check(sheetTriangles(1, new Set(['0,0'])).length === 0, 'a sheet can be cut away entirely');

if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
} else console.log('parchment ok');
