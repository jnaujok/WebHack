// The browser's line to the shared dungeon server (server/multiplayer.js): one WebSocket, JSON
// messages with a `t` field (docs/multiplayer-protocol.md). No three.js or DOM, so tests run it
// in Node against the real server.

/** ?online turns on the shared dungeon. */
export function wantsOnline(search) {
    return new URLSearchParams(search).has('online');
}

/** ?depth=N starts a new character on floor N of the shared dungeon (1-99), or null. */
export function wantedDepth(search) {
    const depth = Math.trunc(Number(new URLSearchParams(search).get('depth')));
    return depth >= 1 && depth <= 99 ? depth : null;
}

/** The server's address for a page served from `location` (same host and port, path /play). */
export function playUrl({ protocol, host }) {
    return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/play`;
}

const RETRY_SECONDS = [1, 2, 4, 8, 15]; // then every 15 s

/**
 * A connection that queues messages until it is open and reconnects when it drops.
 * `onMessage(message)` gets each message from the server; `onOpen()` runs on every (re)connection,
 * which is where the game joins its floor again; `onClose()` when the line drops.
 */
export class Connection {
    constructor(url, { onMessage, onOpen = () => {}, onClose = () => {}, WebSocketClass = globalThis.WebSocket } = {}) {
        this.url = url;
        this.onMessage = onMessage;
        this.onOpen = onOpen;
        this.onClose = onClose;
        this.WebSocketClass = WebSocketClass;
        this.queue = [];
        this.retries = 0;
        this.closed = false;
        this.open();
    }

    get connected() {
        return this.socket?.readyState === 1; // WebSocket.OPEN
    }

    open() {
        const socket = new this.WebSocketClass(this.url);
        this.socket = socket;
        socket.addEventListener('open', () => {
            this.retries = 0;
            this.onOpen();
            for (const text of this.queue.splice(0)) socket.send(text);
        });
        socket.addEventListener('message', (event) => {
            let message;
            try {
                message = JSON.parse(event.data);
            } catch {
                return;
            }
            if (message && typeof message.t === 'string') this.onMessage(message);
        });
        socket.addEventListener('close', () => {
            if (this.socket !== socket) return;
            this.onClose();
            if (this.closed) return;
            const seconds = RETRY_SECONDS[Math.min(this.retries++, RETRY_SECONDS.length - 1)];
            this.timer = setTimeout(() => this.open(), seconds * 1000);
        });
    }

    /** Sends at once when connected; otherwise after the next connection opens. */
    send(message) {
        const text = JSON.stringify(message);
        if (this.connected) this.socket.send(text);
        else this.queue.push(text);
    }

    /** Sends only when connected: for messages that are stale by the time a new line opens. */
    sendNow(message) {
        if (this.connected) this.socket.send(JSON.stringify(message));
    }

    close() {
        this.closed = true;
        clearTimeout(this.timer);
        this.socket?.close();
    }
}
