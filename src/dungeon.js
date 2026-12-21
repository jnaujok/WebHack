// Pure dungeon generation: no three.js / DOM dependencies, so it can be tested in Node.

export const EMPTY = 0;
export const ROOM = 1;
export const CORRIDOR = 2;

const DEFAULTS = {
    gridSize: 50,
    minRooms: 6,
    maxRooms: 15,
    minRoomSize: 5, // squares
    maxRoomSize: 10, // squares
    roomGap: 1, // minimum empty squares between rooms, so each keeps its own walls
    maxAttempts: 500,
    shapedChance: 0.55, // rooms (other than the first) that get a shape other than a rectangle
    random: Math.random,
};

export const ROOM_SHAPES = ['rect', 'L', 'cross', 'round', 'pillars'];

/**
 * Carves a shape out of a room's rectangle by turning squares back into EMPTY (they become
 * solid rock, with walls around them): an L (one corner cut away), a cross (all four corners),
 * a rounded room (an ellipse), or a pillared hall (single squares of rock in a grid). The room's
 * centre row and column always stay floor, since corridors run along them, so the floor stays
 * connected.
 */
function carveShape(grid, room, shape, random) {
    const { x, y, width: w, height: h } = room;
    const cx = x + Math.floor(w / 2);
    const cy = y + Math.floor(h / 2);
    // Corridors leave along the centre row and arrive along the centre column, so those stay floor.
    const cut = (i, j) => {
        if (i !== cx && j !== cy) grid[i][j] = 0; // EMPTY
    };
    if (shape === 'L') {
        const cw = Math.floor(w / 2);
        const ch = Math.floor(h / 2);
        const left = random() < 0.5;
        const top = random() < 0.5;
        for (let i = 0; i < cw; i++) for (let j = 0; j < ch; j++) cut(left ? x + i : x + w - 1 - i, top ? y + j : y + h - 1 - j);
    } else if (shape === 'cross') {
        const cw = Math.max(1, Math.floor(w / 3));
        const ch = Math.max(1, Math.floor(h / 3));
        for (let i = 0; i < cw; i++) {
            for (let j = 0; j < ch; j++) {
                cut(x + i, y + j);
                cut(x + w - 1 - i, y + j);
                cut(x + i, y + h - 1 - j);
                cut(x + w - 1 - i, y + h - 1 - j);
            }
        }
    } else if (shape === 'round') {
        const rx = w / 2;
        const ry = h / 2;
        for (let i = x; i < x + w; i++) {
            for (let j = y; j < y + h; j++) {
                const dx = (i + 0.5 - (x + rx)) / rx;
                const dy = (j + 0.5 - (y + ry)) / ry;
                if (dx * dx + dy * dy > 1.05) cut(i, j);
            }
        }
    } else if (shape === 'pillars') {
        for (let i = x + 1; i < x + w - 1; i += 2) {
            for (let j = y + 1; j < y + h - 1; j += 2) {
                if (Math.abs(i - cx) + Math.abs(j - cy) > 1) cut(i, j);
            }
        }
    }
}

export const edgeKey = (i1, j1, i2, j2) =>
    i1 < i2 || (i1 === i2 && j1 < j2) ? `${i1},${j1}|${i2},${j2}` : `${i2},${j2}|${i1},${j1}`;

function roomsOverlap(a, b, gap) {
    return (
        a.x - gap < b.x + b.width &&
        b.x - gap < a.x + a.width &&
        a.y - gap < b.y + b.height &&
        b.y - gap < a.y + a.height
    );
}

const roomCenter = (r) => ({
    x: r.x + Math.floor(r.width / 2),
    y: r.y + Math.floor(r.height / 2),
});

/**
 * Generates a grid of rooms joined by 1-square corridors.
 * Returns { gridSize, grid, rooms, doorEdges } where grid[i][j] is EMPTY/ROOM/CORRIDOR
 * and doorEdges is a Set of edge keys between a ROOM square and a CORRIDOR square.
 */
export function generateDungeon(options = {}) {
    const opts = { ...DEFAULTS, ...options };
    const { gridSize, random } = opts;
    const randInt = (min, max) => min + Math.floor(random() * (max - min + 1));

    const grid = Array.from({ length: gridSize }, () => new Array(gridSize).fill(EMPTY));
    const rooms = [];

    // Place rooms, retrying until the target count is reached (or we run out of attempts).
    const targetRooms = randInt(opts.minRooms, opts.maxRooms);
    for (let attempt = 0; attempt < opts.maxAttempts && rooms.length < targetRooms; attempt++) {
        const width = randInt(opts.minRoomSize, opts.maxRoomSize);
        const height = randInt(opts.minRoomSize, opts.maxRoomSize);
        // Keep a 1-square border around the grid so edge rooms still get walls.
        const room = {
            x: randInt(1, gridSize - 1 - width),
            y: randInt(1, gridSize - 1 - height),
            width,
            height,
        };
        if (rooms.some((r) => roomsOverlap(r, room, opts.roomGap))) continue;

        rooms.push(room);
        for (let i = room.x; i < room.x + width; i++) {
            for (let j = room.y; j < room.y + height; j++) grid[i][j] = ROOM;
        }
    }

    // Shapes: the first room (where the hero starts) stays a plain rectangle. Small rooms too.
    rooms.forEach((room, k) => {
        room.shape = 'rect';
        if (k === 0 || Math.min(room.width, room.height) < 6 || random() >= opts.shapedChance) return;
        const shapes = Math.min(room.width, room.height) >= 7 ? ['L', 'cross', 'round', 'pillars'] : ['L', 'cross', 'round'];
        room.shape = shapes[Math.floor(random() * shapes.length)];
        carveShape(grid, room, room.shape, random);
    });

    // Connect rooms with a minimum spanning tree (Prim's, Manhattan distance between centers)
    // so corridors join nearby rooms instead of criss-crossing the map in creation order.
    const doorEdges = new Set();
    const centers = rooms.map(roomCenter);
    const connected = new Set(rooms.length ? [0] : []);
    while (connected.size < rooms.length) {
        let best = null;
        for (const a of connected) {
            for (let b = 0; b < rooms.length; b++) {
                if (connected.has(b)) continue;
                const d = Math.abs(centers[a].x - centers[b].x) + Math.abs(centers[a].y - centers[b].y);
                if (!best || d < best.d) best = { a, b, d };
            }
        }
        carveCorridor(grid, centers[best.a], centers[best.b], doorEdges);
        connected.add(best.b);
    }

    return { gridSize, grid, rooms, doorEdges };
}

// L-shaped corridor: horizontal along from.y, then vertical along to.x.
// A door is placed on every edge where the path crosses between a room and a corridor.
function carveCorridor(grid, from, to, doorEdges) {
    const path = [];
    const sx = Math.sign(to.x - from.x);
    const sy = Math.sign(to.y - from.y);
    for (let x = from.x; x !== to.x; x += sx) path.push([x, from.y]);
    for (let y = from.y; y !== to.y; y += sy) path.push([to.x, y]);
    path.push([to.x, to.y]);

    for (const [i, j] of path) {
        if (grid[i][j] === EMPTY) grid[i][j] = CORRIDOR;
    }
    for (let k = 1; k < path.length; k++) {
        const [pi, pj] = path[k - 1];
        const [ci, cj] = path[k];
        if ((grid[pi][pj] === ROOM) !== (grid[ci][cj] === ROOM)) {
            doorEdges.add(edgeKey(pi, pj, ci, cj));
        }
    }
}

const tileAt = ({ gridSize, grid }, i, j) =>
    i >= 0 && j >= 0 && i < gridSize && j < gridSize ? grid[i][j] : EMPTY;

/** Returns a grid of room indices (-1 where a square is not part of a room's floor). */
export function roomIndexGrid({ gridSize, rooms, grid }) {
    const index = Array.from({ length: gridSize }, () => new Array(gridSize).fill(-1));
    rooms.forEach((r, k) => {
        for (let i = r.x; i < r.x + r.width; i++) {
            for (let j = r.y; j < r.y + r.height; j++) if (grid[i][j] === ROOM) index[i][j] = k;
        }
    });
    return index;
}

/**
 * Whether one step from (i, j) by (di, dj) is allowed: the target must be walkable, and moving
 * between a room and a corridor is only possible through a door.
 */
export function canMove(dungeon, i, j, di, dj) {
    const from = tileAt(dungeon, i, j);
    const to = tileAt(dungeon, i + di, j + dj);
    if (from === EMPTY || to === EMPTY) return false;
    // Squares filled by heavy furniture (dungeon.blocked: a Set of "i,j") can't be walked or seen through.
    if (dungeon.blocked?.has(`${i + di},${j + dj}`)) return false;
    if (from === to) return true;
    const edge = edgeKey(i, j, i + di, j + dj);
    // A locked door (dungeon.locked: a Set of edge keys, see locks.js) stays shut until it is opened.
    return dungeon.doorEdges.has(edge) && !dungeon.locked?.has(edge);
}

/**
 * Turns the grid into wall/door segments on square edges, plus corner posts.
 * Coordinates are in "vertex units": square (i, j) spans [i, i+1] x [j, j+1].
 * Each segment is { x, z, alongZ, cells } (midpoint, direction, and the walkable squares it
 * borders); each post is { x, z, cells }. `cells` lets the renderer reveal pieces per area.
 */
export function buildEdges(dungeon) {
    const { gridSize, doorEdges } = dungeon;
    const walls = [];
    const doors = [];
    const posts = new Map();
    const addPost = (x, z, cells) => {
        const key = `${x},${z}`;
        if (!posts.has(key)) posts.set(key, { x, z, cells: [] });
        posts.get(key).cells.push(...cells);
    };

    const addEdge = (i1, j1, i2, j2, segment, postA, postB) => {
        const a = tileAt(dungeon, i1, j1);
        const b = tileAt(dungeon, i2, j2);
        if (a === b) return; // open floor, or empty space on both sides
        // A door, or a wall between walkable and empty / between a room and a corridor.
        const list = doorEdges.has(edgeKey(i1, j1, i2, j2)) ? doors : walls;
        const cells = [];
        if (a !== EMPTY) cells.push([i1, j1]);
        if (b !== EMPTY) cells.push([i2, j2]);
        list.push({ ...segment, cells });
        addPost(...postA, cells);
        addPost(...postB, cells);
    };

    for (let i = -1; i < gridSize; i++) {
        for (let j = -1; j < gridSize; j++) {
            // Edge between (i, j) and (i+1, j): lies along z at x = i+1.
            if (j >= 0) {
                addEdge(i, j, i + 1, j, { x: i + 1, z: j + 0.5, alongZ: true }, [i + 1, j], [i + 1, j + 1]);
            }
            // Edge between (i, j) and (i, j+1): lies along x at z = j+1.
            if (i >= 0) {
                addEdge(i, j, i, j + 1, { x: i + 0.5, z: j + 1, alongZ: false }, [i, j + 1], [i + 1, j + 1]);
            }
        }
    }

    return { walls, doors, posts: [...posts.values()] };
}
