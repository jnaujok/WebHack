// The shared dungeon over real WebSockets (server/multiplayer.js): two players join one floor by
// seed and depth, see each other step, get corrected, ping, hear the monsters, and the room goes
// away when they leave.
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { attachMultiplayer, Dungeon } from '../server/multiplayer.js';
import { rollCharacter } from '../src/character.js';
import { seededRandom } from '../src/random.js';
import { canMove } from '../src/dungeon.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

const server = createServer();
const mp = attachMultiplayer(server);
await new Promise((resolve) => server.listen(0, resolve));
const url = `ws://localhost:${server.address().port}/play`;

// A test client that remembers everything it hears and can wait for a message.
function client() {
    const socket = new WebSocket(url);
    const heard = [];
    const waiters = [];
    socket.on('message', (data) => {
        const message = JSON.parse(data);
        heard.push(message);
        for (const w of [...waiters]) if (w.test(message)) {
            waiters.splice(waiters.indexOf(w), 1);
            w.resolve(message);
        }
    });
    const opened = new Promise((resolve) => socket.on('open', resolve));
    return {
        heard,
        opened,
        send: (message) => socket.send(JSON.stringify(message)),
        close: () => socket.close(),
        wait(test, ms = 5000) {
            const found = heard.find(test);
            if (found) return Promise.resolve(found);
            return new Promise((resolve, reject) => {
                const w = { test, resolve };
                waiters.push(w);
                setTimeout(() => reject(new Error('timed out waiting')), ms);
            });
        },
    };
}
const hero = (name) => {
    const h = rollCharacter(seededRandom(name), 'warrior');
    h.health = h.maxHealth = 1000;
    return h;
};

try {
    const ana = client();
    const bo = client();
    await Promise.all([ana.opened, bo.opened]);

    ana.send({ t: 'join', seed: 'ws-test', depth: 1, name: 'Ana', hero: hero('ana') });
    const welcomeA = await ana.wait((m) => m.t === 'welcome');
    check(welcomeA.players.length === 1 && welcomeA.monsters.length > 0, 'Ana is welcomed to the floor');
    bo.send({ t: 'join', seed: 'ws-test', depth: 1, name: 'Bo', hero: hero('bo') });
    const welcomeB = await bo.wait((m) => m.t === 'welcome');
    check(welcomeB.players.length === 2 && JSON.stringify(welcomeB.start) === JSON.stringify(welcomeA.start), 'Bo joins the same floor');
    await ana.wait((m) => m.t === 'joined' && m.player.name === 'Bo');

    // Ana steps; Bo sees it. Ana jumps; she is corrected.
    const room = mp.dungeon.room('ws-test', 1);
    const { start } = welcomeA;
    const [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, y]) => canMove(room.dungeon, start.i, start.j, x, y));
    ana.send({ t: 'move', i: start.i + di, j: start.j + dj });
    const moved = await bo.wait((m) => m.t === 'moved');
    check(moved.id === welcomeA.id && moved.i === start.i + di, 'Bo sees Ana step');
    ana.send({ t: 'move', i: start.i + 9, j: start.j });
    check((await ana.wait((m) => m.t === 'correct')).i === start.i + di, 'Ana is put back after a jump');

    // Ping.
    ana.send({ t: 'ping', at: 42 });
    check((await ana.wait((m) => m.t === 'pong')).at === 42, 'pong');

    // Monsters come for them.
    for (const m of room.monsters) m.awake = true;
    const steps = await bo.wait((m) => m.t === 'steps');
    check(steps.m.length > 0, 'the server moves the monsters for everyone');
    await Promise.race([ana.wait((m) => m.t === 'monster' && m.ev === 'attack', 20000), bo.wait((m) => m.t === 'monster' && m.ev === 'attack', 20000)]);
    check(true, 'monsters attack');

    // Bad joins are refused.
    const eve = client();
    await eve.opened;
    eve.send({ t: 'join', seed: 'ws-test', depth: 0, hero: {} });
    check((await eve.wait((m) => m.t === 'error')).error.includes('depth'), 'a bad join is refused');
    eve.close();

    // Leaving: Bo hears Ana go; the room is dropped when both have gone.
    ana.close();
    check((await bo.wait((m) => m.t === 'left')).id === welcomeA.id, 'Bo hears Ana leave');
    bo.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    check(!mp.dungeon.rooms.has('ws-test:1'), 'the empty room is dropped');
} catch (error) {
    fails++;
    console.log('FAIL', error.message);
} finally {
    mp.stop();
    server.close();
}

// A collapsed floor is replaced for the next arrival; its watchers keep the old one until they go.
const dungeon = new Dungeon({ floorSeconds: 1 });
const old = dungeon.room('collapse', 1);
old.join('Ana', {});
old.collapsed = true;
const fresh = dungeon.room('collapse', 1);
check(fresh !== old && !fresh.collapsed, 'the next arrival gets a new floor');
old.leave(1);
dungeon.drop(old);
check(dungeon.room('collapse', 1) === fresh, 'the old floor emptying leaves the new one alone');

console.log({ fails });
if (fails) process.exitCode = 1;
