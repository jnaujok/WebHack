// The remembered map: explored squares that are out of sight are shown as an ink drawing on
// parchment, laid flat on the dungeon floor, instead of as dark 3D rooms.
//
// The whole level is drawn once into an "art" canvas (parchment, cross-hatched rock around the
// rooms, ink walls, doors, the stairs and the merchant). Each update copies only the remembered
// squares from it onto the displayed canvas, then adds the items lying there.
import * as THREE from 'three';
import { buildEdges, EMPTY } from './dungeon.js';

const INK = '#3a2614';
const PARCHMENT = '#e4d0a2';

const key = (i, j) => `${i},${j}`;

/** A slightly wobbly ink stroke, like a line drawn by hand. */
function inkLine(ctx, x1, y1, x2, y2, width, wobble = 0.9) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const steps = Math.max(2, Math.round(length / 10));
    for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const off = k === steps ? 0 : (Math.random() - 0.5) * 2 * wobble;
        ctx.lineTo(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
    }
    ctx.stroke();
}

function paintParchment(ctx, size) {
    ctx.fillStyle = PARCHMENT;
    ctx.fillRect(0, 0, size, size);
    // Stains and uneven tone
    for (let k = 0; k < size / 6; k++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 20 + Math.random() * 120;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const dark = Math.random() < 0.5;
        g.addColorStop(0, dark ? 'rgba(120, 80, 30, 0.10)' : 'rgba(255, 245, 210, 0.12)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Paper grain
    const image = ctx.getImageData(0, 0, size, size);
    const { data } = image;
    for (let p = 0; p < data.length; p += 4) {
        const n = (Math.random() - 0.5) * 16;
        data[p] += n;
        data[p + 1] += n;
        data[p + 2] += n * 0.8;
    }
    ctx.putImageData(image, 0, 0);
}

function hatchCell(ctx, x, y, P) {
    ctx.fillStyle = 'rgba(150, 110, 60, 0.22)';
    ctx.fillRect(x, y, P, P);
    ctx.strokeStyle = 'rgba(58, 38, 20, 0.7)';
    for (let c = 0; c < 4; c++) {
        const cx = x + Math.random() * P;
        const cy = y + Math.random() * P;
        const angle = Math.random() * Math.PI;
        const ux = Math.cos(angle);
        const uy = Math.sin(angle);
        const half = P * (0.18 + Math.random() * 0.1);
        for (let s = -1.5; s <= 1.5; s++) {
            const ox = -uy * s * 3;
            const oy = ux * s * 3;
            inkLine(ctx, cx + ox - ux * half, cy + oy - uy * half, cx + ox + ux * half, cy + oy + uy * half, 1, 0.4);
        }
    }
}

function drawStairs(ctx, x, y, P) {
    ctx.strokeStyle = INK;
    const inset = P * 0.15;
    inkLine(ctx, x + inset, y + inset, x + P - inset, y + inset, 1.5);
    inkLine(ctx, x + inset, y + P - inset, x + P - inset, y + P - inset, 1.5);
    inkLine(ctx, x + inset, y + inset, x + inset, y + P - inset, 1.5);
    inkLine(ctx, x + P - inset, y + inset, x + P - inset, y + P - inset, 1.5);
    // Steps narrowing towards the north (they descend that way)
    for (let s = 1; s < 6; s++) {
        const t = s / 6;
        const sy = y + P - inset - t * (P - 2 * inset);
        const shrink = t * P * 0.15;
        inkLine(ctx, x + inset + shrink, sy, x + P - inset - shrink, sy, 1.2, 0.4);
    }
    ctx.fillStyle = 'rgba(30, 20, 10, 0.45)';
    ctx.fillRect(x + inset + P * 0.18, y + inset + 1, P - 2 * inset - P * 0.36, P * 0.14);
}

function drawMerchant(ctx, x, y, P) {
    const w = P * 0.5;
    const h = P * 0.32;
    const left = x + (P - w) / 2;
    const top = y + P * 0.38;
    ctx.fillStyle = '#b07a2a';
    ctx.fillRect(left, top, w, h);
    ctx.strokeStyle = INK;
    inkLine(ctx, left, top, left + w, top, 1.5);
    inkLine(ctx, left, top + h, left + w, top + h, 1.5);
    inkLine(ctx, left, top, left, top + h, 1.5);
    inkLine(ctx, left + w, top, left + w, top + h, 1.5);
    inkLine(ctx, left, top + h * 0.35, left + w, top + h * 0.35, 1);
    ctx.fillStyle = '#e8b830';
    ctx.beginPath();
    ctx.arc(x + P / 2, top - P * 0.08, P * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
}

/** Draws the full level into a canvas. Returns { canvas, hatch: Map<floorKey, hatchKeys[]> }. */
function drawArt({ dungeon, plan }, P) {
    const { gridSize, grid } = dungeon;
    const size = gridSize * P;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }); // kept in memory: copied from often (see createParchmentMap)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    paintParchment(ctx, size);

    const isFloor = (i, j) => i >= 0 && j >= 0 && i < gridSize && j < gridSize && grid[i][j] !== EMPTY;
    // Rock next to explored floor is cross-hatched; remember which floor squares each rock square borders.
    const hatchFor = new Map(); // floor key -> rock keys around it
    for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
            if (isFloor(i, j)) {
                // Faint survey grid on the floor
                ctx.strokeStyle = 'rgba(110, 80, 40, 0.25)';
                inkLine(ctx, i * P, j * P, (i + 1) * P, j * P, 0.8, 0.3);
                inkLine(ctx, i * P, j * P, i * P, (j + 1) * P, 0.8, 0.3);
                continue;
            }
            const floors = [];
            for (let di = -1; di <= 1; di++) {
                for (let dj = -1; dj <= 1; dj++) if (isFloor(i + di, j + dj)) floors.push(key(i + di, j + dj));
            }
            if (!floors.length) continue;
            hatchCell(ctx, i * P, j * P, P);
            for (const f of floors) {
                if (!hatchFor.has(f)) hatchFor.set(f, []);
                hatchFor.get(f).push([i, j]);
            }
        }
    }

    const { walls, doors } = buildEdges(dungeon);
    const ends = ({ x, z, alongZ }) =>
        alongZ ? [x * P, (z - 0.5) * P, x * P, (z + 0.5) * P] : [(x - 0.5) * P, z * P, (x + 0.5) * P, z * P];
    ctx.strokeStyle = INK;
    for (const wall of walls) inkLine(ctx, ...ends(wall), 3.2);
    for (const door of doors) {
        // A small door drawn across the gap in the wall line
        const [x1, y1, x2, y2] = ends(door);
        const along = door.alongZ ? [0, 1] : [1, 0];
        const across = door.alongZ ? [1, 0] : [0, 1];
        const gap = P * 0.25;
        inkLine(ctx, x1, y1, x1 + along[0] * gap, y1 + along[1] * gap, 3.2);
        inkLine(ctx, x2 - along[0] * gap, y2 - along[1] * gap, x2, y2, 3.2);
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const hw = P / 2 - gap;
        const ht = P * 0.09;
        const corners = [
            [cx - along[0] * hw - across[0] * ht, cy - along[1] * hw - across[1] * ht],
            [cx + along[0] * hw - across[0] * ht, cy + along[1] * hw - across[1] * ht],
            [cx + along[0] * hw + across[0] * ht, cy + along[1] * hw + across[1] * ht],
            [cx - along[0] * hw + across[0] * ht, cy - along[1] * hw + across[1] * ht],
        ];
        ctx.fillStyle = '#9a6a38';
        ctx.beginPath();
        corners.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.fill();
        for (let k = 0; k < 4; k++) inkLine(ctx, ...corners[k], ...corners[(k + 1) % 4], 1.4, 0.3);
    }

    // Safe rooms: a ward circle and a label in the middle of the room.
    for (const n of plan.safeRooms ?? []) {
        const r = dungeon.rooms[n];
        const cx = (r.x + r.width / 2) * P;
        const cy = (r.y + r.height / 2) * P;
        ctx.strokeStyle = 'rgba(40, 90, 110, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, P * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, P * 0.75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(30, 70, 90, 0.95)';
        ctx.font = `italic ${Math.round(P * 0.42)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Safe Room', cx, cy - P * 1.25); // above the ward (the merchant may stand in it)
    }

    // Scenery: pools (a blue wash), daises (a shaded strip with an outline), heavy furniture
    // (a small block) and fountains (a ringed circle).
    const decor = plan.decor;
    if (decor) {
        ctx.fillStyle = 'rgba(70, 120, 160, 0.45)';
        for (const [i, j] of decor.pools) ctx.fillRect(i * P + 1, j * P + 1, P - 2, P - 2);
        for (const [i, j] of plan.terrain?.dais ?? []) {
            ctx.fillStyle = 'rgba(120, 90, 50, 0.18)';
            ctx.fillRect(i * P, j * P, P, P);
            ctx.strokeStyle = 'rgba(58, 38, 20, 0.6)';
            ctx.lineWidth = 1;
            ctx.strokeRect(i * P + 2, j * P + 2, P - 4, P - 4);
        }
        for (const [i, j] of decor.blocked) {
            const fountain = decor.props.some((p) => p.piece === 'fountain' && p.i === i && p.j === j);
            ctx.strokeStyle = INK;
            ctx.lineWidth = 1.5;
            if (fountain) {
                ctx.fillStyle = 'rgba(70, 120, 160, 0.6)';
                ctx.beginPath();
                ctx.arc((i + 0.5) * P, (j + 0.5) * P, P * 0.4, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.beginPath();
                ctx.arc((i + 0.5) * P, (j + 0.5) * P, P * 0.15, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                ctx.fillStyle = 'rgba(120, 80, 40, 0.55)';
                ctx.fillRect(i * P + P * 0.2, j * P + P * 0.2, P * 0.6, P * 0.6);
                ctx.strokeRect(i * P + P * 0.2, j * P + P * 0.2, P * 0.6, P * 0.6);
            }
        }
    }

    drawStairs(ctx, plan.stairs.i * P, plan.stairs.j * P, P);
    // The market: a little chest and a label at each stall, and the guild's arch on its wall.
    const LABELS = { apothecary: 'Potions', armorer: 'Armor', weaponsmith: 'Arms', trapper: 'Traps', clothier: 'Clothes' };
    for (const m of plan.market?.merchants ?? []) {
        drawMerchant(ctx, m.i * P, m.j * P, P);
        ctx.fillStyle = 'rgba(58, 38, 20, 0.95)';
        ctx.font = `italic ${Math.round(P * 0.3)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(LABELS[m.kind], (m.i + 0.5) * P, (m.j + 0.22) * P);
    }
    const guild = plan.market?.guild;
    if (guild) {
        const [[i1, j1], [i2, j2]] = guild.cells;
        const [di, dj] = guild.dir;
        // The wall line behind the two squares, and an arch drawn on it.
        const cx = ((i1 + i2) / 2 + 0.5 + di * 0.5) * P;
        const cy = ((j1 + j2) / 2 + 0.5 + dj * 0.5) * P;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(di, -dj));
        ctx.fillStyle = '#8a5a2a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-P * 0.8, 0);
        ctx.lineTo(-P * 0.8, P * 0.25);
        ctx.arc(0, P * 0.25, P * 0.8, Math.PI, 0, false); // bulging into the room
        ctx.lineTo(P * 0.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = 'rgba(58, 38, 20, 0.95)';
        ctx.font = `italic bold ${Math.round(P * 0.34)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('Training Guild', ((i1 + i2) / 2 + 0.5 - di * 0.9) * P, ((j1 + j2) / 2 + 0.5 - dj * 0.9) * P);
    }
    return { canvas, hatchFor };
}

/**
 * The triangles of a map sheet of gridSize x gridSize squares (a PlaneGeometry with that many
 * segments), leaving out the squares in `covered` (a Set of "i,j" keys).
 */
export function sheetTriangles(gridSize, covered) {
    const triangles = [];
    for (let j = 0; j < gridSize; j++) {
        for (let i = 0; i < gridSize; i++) {
            if (covered.has(key(i, j))) continue;
            const a = j * (gridSize + 1) + i;
            const b = a + gridSize + 1;
            triangles.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    return triangles;
}

/**
 * Creates the parchment map for a level. `update(remembered, items, inView)` shows the floor squares
 * in `remembered` (a Set of "i,j" keys) with the rock around them, and draws the items lying there
 * ([{ kind: 'potion' | 'gold', i, j }]). The squares in `inView` stand in 3D over the map, so the
 * sheet has a hole there: it would show as pale lines through the gaps between the stones.
 * Returns { mesh, update, dispose }.
 *
 * Squares only ever get added, so each update draws just the new squares (and any whose items
 * changed) as patches, and with a `renderer` uploads only the changed patch to the GPU: redrawing
 * and re-uploading the whole 1600 px map on every step stalled the frame for 50-100 ms.
 */
export function createParchmentMap({ dungeon, plan, squareSize, pixelsPerSquare = 32, renderer = null }) {
    const P = pixelsPerSquare;
    const { canvas: art, hatchFor } = drawArt({ dungeon, plan }, P);
    const size = art.width;
    const display = document.createElement('canvas');
    display.width = display.height = size;
    // The canvases stay in ordinary memory (willReadFrequently): a GPU-backed canvas has to be read
    // back from the GPU every time a patch is copied out of it for upload, which stalls the frame.
    const ctx = display.getContext('2d', { willReadFrequently: true });

    const texture = new THREE.CanvasTexture(display);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const world = dungeon.gridSize * squareSize;
    const { gridSize } = dungeon;
    const sheet = new THREE.PlaneGeometry(world, world, gridSize, gridSize).rotateX(-Math.PI / 2);
    sheet.index.setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.Mesh(
        sheet,
        // Unlit, so the map reads in the dark; toned down so it doesn't outshine the torchlight.
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, color: 0xc8beac })
    );
    mesh.position.y = 0.01;
    mesh.renderOrder = -1;
    mesh.userData.solid = true; // in the renderer's depth and velocity pass, so the map stays sharp while the camera moves

    const drawn = new Set(); // squares already on the map (floor and the rock around it)
    const itemsDrawn = new Map(); // "i,j" -> what was drawn there, to notice items picked up
    let uploaded = false; // the first upload is the whole map; after that, patches

    function drawSquare(cell, items) {
        const [i, j] = cell.split(',').map(Number);
        ctx.clearRect(i * P, j * P, P, P);
        ctx.drawImage(art, i * P, j * P, P, P, i * P, j * P, P, P);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        for (const { kind, color } of items) {
            const x = (i + 0.5) * P;
            const y = (j + 0.5) * P;
            ctx.fillStyle = kind === 'gold' ? '#e0b030' : (color ?? '#a81c1c');
            ctx.beginPath();
            ctx.arc(x, y, P * (kind === 'gold' ? 0.11 : 0.13), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            if (kind === 'potion') inkLine(ctx, x, y - P * 0.13, x, y - P * 0.24, 2.2, 0.2);
        }
    }

    function cutOut(inView) {
        const triangles = sheetTriangles(gridSize, inView);
        sheet.index.array.set(triangles);
        sheet.index.needsUpdate = true;
        sheet.setDrawRange(0, triangles.length);
    }

    function update(remembered, items = [], inView = new Set()) {
        cutOut(inView);
        // Items remembered where they lie, by square.
        const itemsAt = new Map();
        for (const item of items) {
            const k = key(item.i, item.j);
            if (remembered.has(k)) (itemsAt.get(k) ?? itemsAt.set(k, []).get(k)).push(item);
        }
        const signature = (k) => (itemsAt.get(k) ?? []).map((it) => `${it.kind}:${it.color ?? ''}`).join('|');
        const changed = new Set();
        for (const cell of remembered) {
            if (!drawn.has(cell)) {
                changed.add(cell);
                for (const [ri, rj] of hatchFor.get(cell) ?? []) if (!drawn.has(key(ri, rj))) changed.add(key(ri, rj));
            }
        }
        for (const k of new Set([...itemsAt.keys(), ...itemsDrawn.keys()])) {
            if (signature(k) !== (itemsDrawn.get(k) ?? '')) changed.add(k);
        }
        if (!changed.size) return;

        let minI = Infinity, minJ = Infinity, maxI = -Infinity, maxJ = -Infinity;
        for (const cell of changed) {
            drawSquare(cell, itemsAt.get(cell) ?? []);
            drawn.add(cell);
            const sig = signature(cell);
            if (sig) itemsDrawn.set(cell, sig);
            else itemsDrawn.delete(cell);
            const [i, j] = cell.split(',').map(Number);
            minI = Math.min(minI, i); minJ = Math.min(minJ, j); maxI = Math.max(maxI, i); maxJ = Math.max(maxJ, j);
        }
        upload(minI * P, minJ * P, (maxI - minI + 1) * P, (maxJ - minJ + 1) * P);
    }

    // Sends the changed rectangle (canvas pixels) to the GPU, or the whole map when it can't. The
    // patch goes as raw pixels: copying from a canvas source took ~25 ms even for a few squares
    // (a slow path in the browser), raw pixels about 1 ms.
    function upload(x, y, w, h) {
        if (!renderer || !uploaded || w * h > size * size * 0.5) {
            texture.needsUpdate = true;
            uploaded = true;
            return;
        }
        const pixels = ctx.getImageData(x, y, w, h);
        const patch = new THREE.DataTexture(new Uint8Array(pixels.data.buffer), w, h);
        patch.colorSpace = THREE.SRGBColorSpace;
        // Textures are uploaded flipped (flipY), so the patch goes in counting from the bottom.
        renderer.copyTextureToTexture(patch, texture, null, new THREE.Vector2(x, size - y - h));
        patch.dispose();
    }

    return {
        mesh,
        update,
        dispose() {
            texture.dispose();
            mesh.geometry.dispose();
            mesh.material.dispose();
        },
    };
}
