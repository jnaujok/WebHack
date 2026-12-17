// The browser's connection (src/net.js) against the real server: it queues until open, joins,
// hears the floor, and reconnects after the server drops it.
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { attachMultiplayer } from '../server/multiplayer.js';
import { Connection, playUrl, wantsOnline } from '../src/net.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

check(wantsOnline('?online') && wantsOnline('?seed=x&online=1') && !wantsOnline('?seed=x'), '?online turns on the shared dungeon');
check(playUrl({ protocol: 'http:', host: 'localhost:3000' }) === 'ws://localhost:3000/play', 'plain pages use ws://');
check(playUrl({ protocol: 'https:', host: 'example.com' }) === 'wss://example.com/play', 'secure pages use wss://');

const server = createServer();
const mp = attachMultiplayer(server);
await new Promise((resolve) => server.listen(0, resolve));
const url = `ws://localhost:${server.address().port}/play`;

const until = async (test, seconds = 5) => {
    for (let t = 0; t < seconds * 50; t++) {
        if (test()) return true;
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return false;
};

const heard = [];
let opens = 0;
const hero = rollCharacter(seededRandom('net'), 'warrior');
hero.health = hero.maxHealth;
const join = () => connection.send({ t: 'join', seed: 'net-test', depth: 1, name: 'Ana', hero });
const connection = new Connection(url, {
    onMessage: (message) => heard.push(message),
    onOpen: () => {
        opens++;
        if (opens > 1) join(); // a new line means joining again
    },
    WebSocketClass: WebSocket,
});
join(); // queued until the line opens
check(await until(() => heard.some((m) => m.t === 'welcome')), 'a queued join is sent once the line opens');
check(await until(() => heard.some((m) => m.t === 'steps' || m.t === 'monster') || mp.dungeon.rooms.size === 1), 'the floor exists on the server');

connection.sendNow({ t: 'ping', at: 42 });
check(await until(() => heard.some((m) => m.t === 'pong' && m.at === 42)), 'messages go both ways');

// The server drops everyone: the connection comes back by itself and joins again.
for (const client of mp.wss.clients) client.terminate();
heard.length = 0;
check(await until(() => opens === 2 && heard.some((m) => m.t === 'welcome'), 6), 'it reconnects and rejoins');

connection.close();
check(await until(() => mp.dungeon.rooms.size === 0), 'closing leaves the floor');
mp.stop();
server.close();
console.log({ fails, opens });
if (fails) process.exitCode = 1;
