// The shared dungeon's leaderboard: for each run (seed), every crawler who played it, ranked by
// the deepest floor they reached, then monsters killed, then who got that deep first. Kept in
// memory, so it lasts as long as the server does.

export const SHOWN = 10; // rows sent to a browser
export const MAX_RUNS = 60; // runs remembered (a daily seed is one run a day)

export class Leaderboard {
    constructor() {
        this.runs = new Map(); // seed -> Map(token -> entry), oldest run first
        this.order = 0; // ties on depth and kills go to whoever got there first
    }

    entry(seed, token) {
        let run = this.runs.get(seed);
        if (!run) {
            run = new Map();
            this.runs.set(seed, run);
            while (this.runs.size > MAX_RUNS) this.runs.delete(this.runs.keys().next().value);
        }
        if (!run.has(token)) run.set(token, { name: 'Crawler', calling: 'warrior', depth: 0, kills: 0, crawlers: 0, fallen: null, at: 0 });
        return run.get(token);
    }

    /**
     * A crawler arrived on floor `depth`. Returns true when that makes them the run's new leader
     * (deepest of all, and someone else led before).
     */
    arrive(seed, token, { name, calling, depth }) {
        const before = this.top(seed, 1)[0];
        const entry = this.entry(seed, token);
        Object.assign(entry, { name, calling, fallen: null });
        if (depth > entry.depth) Object.assign(entry, { depth, at: ++this.order });
        const now = this.top(seed, 1)[0];
        return !!before && before.token !== token && now.token === token;
    }

    kill(seed, token) {
        this.entry(seed, token).kills++;
    }

    // A crawler killed another crawler.
    betray(seed, token) {
        this.entry(seed, token).crawlers++;
    }

    fall(seed, token, by) {
        this.entry(seed, token).fallen = String(by ?? 'misadventure').slice(0, 40);
    }

    /** The run's best: [{ rank, token, name, calling, depth, kills, crawlers, fallen }]. */
    top(seed, limit = SHOWN) {
        const run = this.runs.get(seed);
        if (!run) return [];
        return [...run.entries()]
            .map(([token, entry]) => ({ token, ...entry }))
            .sort((a, b) => b.depth - a.depth || b.kills - a.kills || a.at - b.at)
            .slice(0, limit)
            .map(({ token, name, calling, depth, kills, crawlers, fallen }, index) => ({ rank: index + 1, token, name, calling, depth, kills, crawlers, fallen }));
    }
}
