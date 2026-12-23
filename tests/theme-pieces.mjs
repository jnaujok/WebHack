// The rooms' furniture: every piece a theme can hold is listed with its size, the ones built from
// primitives really are built, none is far bigger than decor.js thinks, and each deep band's own
// rooms are furnished.
import * as THREE from 'three';
import { PIECES, THEMES } from '../src/decor.js';
import { THEME_PIECES } from '../src/theme-pieces.js';
import { BANDS } from '../src/depth-bands.js';
import { planFloor } from '../src/floor-plan.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

for (const [name, build] of Object.entries(THEME_PIECES)) {
    const listed = PIECES[name];
    check(listed?.proc === name, `${name} is in decor.js`);
    const { group, update } = build();
    for (let t = 0; t < 8; t += 0.5) update?.(0.5, t);
    const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    check(size.x > 0.2 && size.x <= Math.max(listed.w, 0.8) + 0.7, // a lamp's beam reaches out a little
         `${name}: about ${listed.w} m wide (${size.x.toFixed(2)})`);
    check(size.y <= 3.5, `${name}: fits under the roof (${size.y.toFixed(2)})`);
}

for (const band of BANDS) {
    const own = Object.keys(band.weights).filter((theme) => !(theme in BANDS[0].weights));
    if (!own.length) continue;
    const props = [];
    let rooms = 0;
    for (let s = 0; s < 12; s++) {
        const { plan } = planFloor(`pieces-${s}`, band.from);
        rooms += plan.decor.themes.filter((theme) => own.includes(theme)).length;
        props.push(...plan.decor.props);
    }
    check(rooms > 12, `${band.key}: has rooms of its own (${rooms} on 12 floors)`);
    check(props.every((p) => PIECES[p.piece]), `${band.key}: only known pieces`);
    check(own.every((theme) => THEMES[theme]), `${band.key}: known themes`);
}

console.log(fails ? `${fails} theme piece checks failed` : 'theme pieces ok');
process.exitCode = fails ? 1 : 0;
