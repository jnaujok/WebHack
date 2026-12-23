// The shared dungeon's leaderboard: for each run (seed), every crawler who played it, ranked by
// getting out with the Off Switch (first come, first ranked), the deepest floor they reached, then monsters killed, then who got that deep first. Whoever runs
// the server keeps it: with a `file`, it is loaded at start and saved there a moment after each
// change (written to a temporary file first, so a crash mid-write can't spoil it).
import fs from 'node:fs';
import path from 'node:path';

export const SHOWN = 10; // rows sent to a browser
export const MAX_RUNS = 60; // runs remembered (a daily seed is one run a day)
export const SAVE_DELAY_MS = 2000; // changes are gathered for this long, then written at once
const FORMAT = 1;

export class Leaderboard {
    constructor({ file = null, log = console } = {}) {
        this.runs = new Map(); // seed -> Map(token -> entry), oldest run first
        this.order = 0; // ties on depth and kills go to whoever got there first
        this.file = file;
        this.log = log;
        this.saveTimer = null;
        if (file) this.load();
    }

    // ---- The file ----

    load() {
        let text;
        try {
            text = fs.readFileSync(this.file, 'utf8');
        } catch (err) {
            if (err.code !== 'ENOENT') this.log.warn(`Couldn't read the leaderboard (${this.file}): ${err.message}`);
            return;
        }
        try {
            const saved = JSON.parse(text);
            if (saved?.format !== FORMAT || !Array.isArray(saved.runs)) throw new Error('not a leaderboard file');
            this.order = Number(saved.order) || 0;
            for (const [seed, entries] of saved.runs.slice(-MAX_RUNS)) this.runs.set(String(seed), new Map(entries.map(([token, entry]) => [String(token), entry])));
        } catch (err) {
            // Keep the damaged file for a look, and start a fresh board.
            const aside = `${this.file}.bad`;
            this.log.warn(`The leaderboard file ${this.file} is damaged (${err.message}). It was moved to ${aside}; starting a new one.`);
            this.runs.clear();
            try {
                fs.renameSync(this.file, aside);
            } catch {
                // leave it where it is; the next save replaces it
            }
        }
    }

    // Something changed: save soon (several changes close together are one write).
    changed() {
        if (!this.file || this.saveTimer) return;
        this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY_MS);
        this.saveTimer.unref?.(); // a pending save doesn't keep the process alive (stop() flushes it)
    }

    /** Writes the board to its file now. */
    save() {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        if (!this.file) return;
        const runs = [...this.runs.entries()].map(([seed, run]) => [seed, [...run.entries()]]);
        const temporary = `${this.file}.tmp`;
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.writeFileSync(temporary, JSON.stringify({ format: FORMAT, order: this.order, runs }));
            fs.renameSync(temporary, this.file);
        } catch (err) {
            this.log.warn(`Couldn't save the leaderboard (${this.file}): ${err.message}`);
        }
    }

    /** Saves anything still waiting to be written. */
    flush() {
        if (this.saveTimer) this.save();
    }

    // ---- Scores ----

    entry(seed, token) {
        let run = this.runs.get(seed);
        if (!run) {
            run = new Map();
            this.runs.set(seed, run);
            while (this.runs.size > MAX_RUNS) this.runs.delete(this.runs.keys().next().value);
        }
        if (!run.has(token)) run.set(token, { name: 'Crawler', calling: 'warrior', depth: 0, kills: 0, bosses: 0, crawlers: 0, fallen: null, at: 0 });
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
        this.changed();
        const now = this.top(seed, 1)[0];
        return !!before && before.token !== token && now.token === token;
    }

    kill(seed, token) {
        this.entry(seed, token).kills++;
        this.changed();
    }

    // A crawler was in on the death of a floor's boss.
    beatBoss(seed, token) {
        const entry = this.entry(seed, token);
        entry.bosses = (entry.bosses ?? 0) + 1; // boards saved before there were bosses have no count
        this.changed();
    }

    // A crawler got out with the Off Switch, or beside whoever had it. The first to do it stays the first.
    win(seed, token) {
        this.entry(seed, token).won ??= ++this.order;
        this.changed();
    }

    // A crawler killed another crawler.
    betray(seed, token) {
        this.entry(seed, token).crawlers++;
        this.changed();
    }

    fall(seed, token, by) {
        this.entry(seed, token).fallen = String(by ?? 'misadventure').slice(0, 40);
        this.changed();
    }

    /** The run's best: [{ rank, token, name, calling, depth, kills, bosses, crawlers, fallen, won }]. */
    top(seed, limit = SHOWN) {
        const run = this.runs.get(seed);
        if (!run) return [];
        return [...run.entries()]
            .map(([token, entry]) => ({ token, ...entry }))
            .sort((a, b) => (a.won ?? Infinity) - (b.won ?? Infinity) || b.depth - a.depth || b.kills - a.kills || a.at - b.at)
            .slice(0, limit)
            .map(({ token, name, calling, depth, kills, bosses = 0, crawlers, fallen, won }, index) => ({ rank: index + 1, token, name, calling, depth, kills, bosses, crawlers, fallen, won: won !== undefined || undefined }));
    }
}
