// The fights of floors 22 to 24 on screen: the Eye in the Rafters and the scenery you hide behind,
// the Demolition Crew and its cracked floor, and the Whole Union and its megaphone. The rules are in
// backstage-bosses.js; in the shared dungeon the server runs them and these only draw.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { BOSSES, slamDamage } from './bosses.js';
import { flatsUp, gazeAngle, gazeReach, hasTheFloor, unionOf } from './backstage-bosses.js';
import { createSparks, createSteamBlast } from './effects.js';
import { createCracks, createGazeBeam, createMegaphone } from './props.js';
import { SQUARE_SIZE } from './shared.js';

const BEAM_RAYS = 28; // how finely the edge of the gaze is drawn
const MEGAPHONE_HEIGHT = 2.9; // metres over whoever has it

export const backstageMethods = {
    // Every frame, for whichever of the three it is.
    animateBackstageBoss(m) {
        const { gaze, stomp, megaphone } = BOSSES[m.type.key] ?? {};
        if (gaze) this.drawGaze(m, gaze);
        if (stomp && m.cracks?.length && !m.cracksModel) this.showCracks(m); // already there when we came
        if (stomp) this.sinkIn(m);
        if (megaphone) this.showMegaphone(m);
    },

    // ---- The Eye in the Rafters ----

    // The light of its gaze on the floor, cut off by whatever scenery stands in it.
    drawGaze(m, gaze) {
        const looking = !!m.gaze && !m.dead && m.awake;
        if (looking) m.facing = gazeAngle(m, this.time);
        m.model.setLid?.(!m.awake || this.time < (m.openUntil ?? 0));
        if (!looking && !m.beam) return;
        if (!m.beam || m.beam.parent !== this.levelGroup) this.levelGroup.add((m.beam = createGazeBeam(BEAM_RAYS)));
        m.beam.visible = looking && this.inArena(this.cell.i, this.cell.j);
        if (!m.beam.visible) return;
        const flats = flatsUp(this.monsters);
        const edge = Array.from({ length: BEAM_RAYS + 1 }, (_, n) => {
            const angle = m.facing + gaze.half * ((2 * n) / BEAM_RAYS - 1);
            const reach = gazeReach(m, angle, flats, (i, j) => this.inArena(i, j)) * SQUARE_SIZE;
            return [Math.sin(angle) * reach, Math.cos(angle) * reach];
        });
        m.beam.position.copy(this.cellToWorld(m.i, m.j)).y += 0.09;
        m.beam.draw(edge);
    },

    gazeCatches(m) {
        const { share, holds } = BOSSES[m.type.key].gaze;
        this.damagePlayer(slamDamage({ share, least: 1 }, this.hero), { name: `${m.type.name}'s gaze` }, null);
        if (this.dead) return;
        this.achieve('frozenByEye');
        this.paralyze(holds, 'The Eye finds you, and you freeze like a deer in the spotlight!');
    },

    // A stagehand has picked up `flat`.
    sceneryHauled(m, flat) {
        this.setLaden(m, true);
        if (!flat) return;
        flat.dead = true;
        flat.model.group.removeFromParent();
        if (m.model.group.visible) this.audio.play('door');
        const left = flatsUp(this.monsters).length;
        this.log(`A stagehand picks up a piece of scenery and makes off with it. ${left} left to hide behind. Cut them down and they drop it!`, 'bad');
    },

    wentOffstage(m) {
        m.dead = m.fell = true;
        m.model.group.removeFromParent();
    },

    // ---- The Demolition Crew ----

    // Up to the shoulders in the hole it fell into, and out again.
    sinkIn(m) {
        const deep = this.time < (m.stuckUntil ?? 0) ? 1 : 0;
        if (!deep && !m.sunk) return;
        m.sunk = Math.abs(deep - (m.sunk ?? 0)) < 0.02 ? deep : (m.sunk ?? 0) + (deep - (m.sunk ?? 0)) * 0.2;
        if (!m.move) m.model.group.position.y = this.cellToWorld(m.i, m.j).y - 0.8 * m.sunk;
    },

    showCracks(m) {
        if (!m.cracksModel || m.cracksModel.parent !== this.levelGroup) this.levelGroup.add((m.cracksModel = createCracks(SQUARE_SIZE)));
        m.cracksModel.show((m.cracks ?? []).map((square) => this.cellToWorld(...square.split(',').map(Number))));
    },

    // The floor went from under a hero who stood too long on a crack.
    floorGivesWay(m, mine) {
        const { drop, holds } = BOSSES[m.type.key].stomp;
        if (!mine) return;
        this.addEffect(createSteamBlast([this.cellToWorld(this.cell.i, this.cell.j)], 0.8, 0x9a8a70));
        this.audio.play('explosion');
        this.log('The cracked floor gives way under you! You climb back out of the hole.', 'bad');
        this.me.stunnedUntil = Math.max(this.me.stunnedUntil, this.time + holds);
        if (!this.net) this.damagePlayer(slamDamage({ share: drop, least: 1 }, this.hero), { name: 'hole in the floor' }, null);
    },

    // ---- The Whole Union ----

    megaphonePassed(m, holder) {
        m.holder = holder;
        const who = this.monsterById(holder);
        this.audio.play('swing');
        if (who) this.log(`${this.unionist(who)} has the megaphone now. Nobody else can be hurt!`, 'announce');
    },

    unionist(m) {
        return { strikerGrubb: 'Grubb', strikerHrungk: 'Hrungk' }[m.type.key] ?? 'The president';
    },

    unionStrikes(m) {
        const { strike } = BOSSES[m.type.key].megaphone;
        m.strikeUntil = this.time + strike;
        for (const o of unionOf(m, this.monsters)) Object.assign(o, { openUntil: m.strikeUntil, busyUntil: m.strikeUntil, intent: { what: 'strike', until: m.strikeUntil } });
        this.audio.play('achievement');
    },

    unionWorks() {
        this.audio.play('trollRoar');
        this.log('The strike is over, and they got everything they asked for. They pass the megaphone faster now!', 'bad');
    },

    // It floats over whoever has it, and flies when it is passed.
    showMegaphone(m) {
        for (const o of unionOf(m, this.monsters)) o.hard = !!m.entered && !hasTheFloor(m, o, this.time); // online the server doesn't say, but anyone can see it
        if (!m.megaphone || m.megaphone.parent !== this.levelGroup) this.levelGroup.add((m.megaphone = createMegaphone()));
        const holder = this.monsterById(m.holder ?? m.id) ?? m;
        m.megaphone.visible = holder.model.group.visible && !m.dead;
        const over = holder.model.group.position.clone();
        over.y += MEGAPHONE_HEIGHT + Math.sin(this.time * 3) * 0.08;
        m.megaphone.position.lerp(over, m.megaphone.placed ? 0.14 : 1);
        m.megaphone.placed = true;
        m.megaphone.rotation.y = holder.model.group.rotation.y;
    },

    // The fight is over, or the boss gave up.
    clearBackstageBoss(m) {
        if (m.beam) m.beam.visible = false;
        if (m.megaphone) m.megaphone.visible = false;
        Object.assign(m, { gaze: undefined, staring: false, cracks: undefined, holder: undefined, strikeUntil: 0 });
        if (m.cracksModel) this.showCracks(m);
    },

    // A marked attack of one of these landed on `spots`.
    showBackstageMark(m, what, spots) {
        if (what === 'stomp') return this.addEffect(createSteamBlast(spots, 0.8, 0x9a8a70));
        if (what === 'squeal') return spots.forEach((at) => this.addEffect(createSparks(at.clone().add(new THREE.Vector3(0, 1.2, 0)))));
        Object.assign(m, { staring: false, openUntil: this.time + BOSSES[m.type.key].stare.stun });
        this.log('The Eye has looked at everything at once, and it waters. Hit it now, from any side!', 'good');
    },
};
