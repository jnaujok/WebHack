// The shared dungeon's WebSocket endpoint, on the same port as the game (ws://host/play).
// Each floor of each run is a room (floor-room.js), keyed by seed and depth, created when the first
// player arrives and dropped when the last one leaves. Messages are small JSON objects with a `t`
// (type) field; the protocol is listed in docs/multiplayer-protocol.md.
import { WebSocketServer, WebSocket } from 'ws';
import { FloorRoom, TICK_SECONDS } from './floor-room.js';
import { Leaderboard } from './leaderboard.js';

export const MAX_MESSAGE_BYTES = 64 * 1024; // a character sheet is a few KB
const MAX_DEPTH = 99;

/** Keeps every room and runs their clocks. `now()` is injectable for tests. */
export class Dungeon {
    constructor(roomOptions = {}, { leaderboardFile = null } = {}) {
        this.scores = new Leaderboard({ file: leaderboardFile });
        this.roomOptions = { ...roomOptions, scores: this.scores };
        this.rooms = new Map(); // "seed:depth" -> FloorRoom
    }

    /** A run's leaderboard for one crawler: their own row is marked `you`, and nobody's token is sent. */
    leaderboard(seed, token) {
        return this.scores.top(seed).map(({ token: theirs, ...row }) => ({ ...row, you: theirs === token || undefined }));
    }

    /** The room of a floor, made if there is none. `cleared`: a new one is as climbers left it (room-climb.js). */
    room(seed, depth, { cleared = false } = {}) {
        const key = `${seed}:${depth}`;
        if (!this.rooms.get(key) || this.rooms.get(key).collapsed) this.rooms.set(key, new FloorRoom(seed, depth, { ...this.roomOptions, cleared }));
        return this.rooms.get(key);
    }

    /** The floors of a run with living players on them: [{ depth, players }], deepest first. */
    floorsOf(seed) {
        return [...this.rooms.values()]
            .filter((room) => room.seed === seed && !room.collapsed)
            .map((room) => ({ depth: room.depth, players: [...room.players.values()].filter((p) => !p.state.dead).length }))
            .filter((floor) => floor.players > 0)
            .sort((a, b) => b.depth - a.depth);
    }

    // An empty room goes, unless the Off Switch was dropped in it: that waits for the floor to collapse.
    drop(room) {
        const key = `${room.seed}:${room.depth}`;
        if (room.empty && !room.holdsSwitch() && this.rooms.get(key) === room) this.rooms.delete(key);
    }
}

/** Sends a room's messages: each is [recipient id | 'all' | { except: id }, message] ('run': see send below). */
function deliver(room, sockets, out) {
    for (const [to, message] of out) {
        const text = JSON.stringify(message);
        for (const player of room.players.values()) {
            const wanted = to === 'all' || to === player.id || (typeof to === 'object' && to.except !== player.id);
            const socket = sockets.get(player.id);
            if (wanted && socket?.readyState === WebSocket.OPEN) socket.send(text);
        }
    }
}

/** A player's message to their floor, other than join and leave. Returns messages to send, or null. */
function handle(room, id, message) {
    switch (message?.t) {
        case 'move': return room.move(id, Math.trunc(message.i), Math.trunc(message.j));
        case 'attack': return room.attack(id, Math.trunc(message.di), Math.trunc(message.dj));
        case 'parry': return room.parry(id);
        case 'health': return room.health(id, message.health);
        case 'sheet': return room.sheet(id, message.hero);
        case 'pickup': return room.pickup(id);
        case 'buff': return room.buff(id, String(message.name), message.seconds);
        case 'cast': return room.cast(id, { spell: String(message.spell), target: Math.trunc(message.target), di: Math.trunc(message.di), dj: Math.trunc(message.dj) });
        case 'caltrop': return room.caltrop(id, { target: Math.trunc(message.target), di: Math.trunc(message.di), dj: Math.trunc(message.dj) });
        case 'trap': return room.trap(id);
        case 'bump': return room.bump(id, Math.trunc(message.id));
        case 'pray': return room.pray(id);
        case 'search': return room.search(id, message);
        case 'unlock': return room.unlock(id, message);
        case 'switch': return room.takeSwitch(id);
        case 'out': return room.walkOut(id);
        case 'lid': return room.shutCoffin(id, Math.trunc(message.id));
        case 'meat': return room.throwMeat(id, Math.trunc(message.di), Math.trunc(message.dj));
        default: return null;
    }
}

/**
 * Attaches the multiplayer endpoint to an http server. `floorSeconds` shortens the floors' timers
 * (for tests); `leaderboardFile` is where the leaderboard is kept (none: in memory only).
 * Returns { wss, dungeon, stop() }.
 */
export function attachMultiplayer(server, { path = '/play', floorSeconds, leaderboardFile = null } = {}) {
    const wss = new WebSocketServer({ server, path, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });
    const dungeon = new Dungeon(floorSeconds ? { floorSeconds } : {}, { leaderboardFile });
    const flush = () => dungeon.scores.flush();
    process.once('exit', flush); // the last changes are written even when the server is stopped abruptly
    const sockets = new Map(); // room -> Map(player id -> socket)
    let connections = 0;
    const socketsOf = (room) => {
        if (!sockets.has(room)) sockets.set(room, new Map());
        return sockets.get(room);
    };

    // Sends a room's messages, and those for 'run' to everyone on any floor of its run.
    const send = (room, out) => {
        const everyone = out.filter(([to]) => to === 'run').map(([, message]) => ['all', message]);
        deliver(room, socketsOf(room), out.filter(([to]) => to !== 'run'));
        if (everyone.length) for (const other of dungeon.rooms.values()) if (other.seed === room.seed) deliver(other, socketsOf(other), everyone);
    };

    wss.on('connection', (socket, request) => {
        request.socket.setNoDelay(true); // small messages go out at once
        let room = null;
        let id = null;
        let token = `connection:${++connections}`; // the crawler, for the leaderboard (the browser may name its own)

        const leave = () => {
            if (!room) return;
            const out = room.leave(id);
            socketsOf(room).delete(id);
            deliver(room, socketsOf(room), out);
            dungeon.drop(room);
            if (room.empty) sockets.delete(room);
            room = null;
            id = null;
        };

        socket.on('message', (data) => {
            let message;
            try {
                message = JSON.parse(data);
            } catch {
                return;
            }
            if (message?.t === 'ping') return socket.send(JSON.stringify({ t: 'pong', at: message.at }));
            if (message?.t === 'where') return socket.send(JSON.stringify({ t: 'floors', floors: dungeon.floorsOf(String(message.seed ?? '')) }));
            if (message?.t === 'scores') {
                const seed = String(message.seed ?? '').slice(0, 64);
                return socket.send(JSON.stringify({ t: 'scores', seed, rows: dungeon.leaderboard(seed, token) }));
            }
            if (message?.t === 'join') {
                const seed = String(message.seed ?? '').slice(0, 64);
                const depth = Math.trunc(Number(message.depth));
                if (!seed || !(depth >= 1 && depth <= MAX_DEPTH) || typeof message.hero !== 'object' || !message.hero) {
                    return socket.send(JSON.stringify({ t: 'error', error: 'join needs a seed, a depth from 1 to 99 and a hero' }));
                }
                const downstairs = room && room.seed === seed && depth === room.depth + 1;
                if (downstairs && room.stairsSealedFor(id)) {
                    return socket.send(JSON.stringify({ t: 'error', error: 'the stairs are sealed until the boss of this floor is dead' }));
                }
                if (downstairs && room.players.get(id)?.state.carries) {
                    return socket.send(JSON.stringify({ t: 'error', error: 'the Off Switch only goes up' }));
                }
                const upstairs = !!message.up && room && room.seed === seed && depth === room.depth - 1;
                if (message.up && !(upstairs && room.mayClimb(id))) {
                    return socket.send(JSON.stringify({ t: 'error', error: 'the way up is not open to you' }));
                }
                const arrival = upstairs ? { fromBelow: true, carries: room.handOver(id) } : {};
                // Taking the stairs: the floor above hears of it before the player goes.
                if (downstairs) deliver(room, socketsOf(room), room.descend(id));
                leave(); // one floor at a time: taking the stairs is leaving one room and joining the next
                room = dungeon.room(seed, depth, { cleared: upstairs });
                if (typeof message.token === 'string' && message.token.length >= 8) token = message.token.slice(0, 64);
                const joined = room.join(message.name, message.hero, token, arrival);
                id = joined.id;
                socketsOf(room).set(id, socket);
                deliver(room, socketsOf(room), joined.out);
                return;
            }
            if (!room) return;
            if (message?.t === 'leave') return leave();
            const out = handle(room, id, message);
            if (out) send(room, out);
        });
        socket.on('close', leave);
    });

    let last = performance.now();
    const clock = setInterval(() => {
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.25); // a stalled server doesn't fast-forward monsters
        last = now;
        for (const room of dungeon.rooms.values()) {
            deliver(room, socketsOf(room), room.tick(dt));
            if (room.empty && room.wayUp) dungeon.drop(room); // one that waited for its Off Switch, and has collapsed
        }
    }, TICK_SECONDS * 1000);

    return {
        wss,
        dungeon,
        stop() {
            clearInterval(clock);
            flush();
            process.off('exit', flush);
            for (const client of wss.clients) client.terminate();
            wss.close();
        },
    };
}
