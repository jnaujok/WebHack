// The context hint (src/hints.js): what the keys would do here, most urgent first.
import { contextHint } from '../src/hints.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const text = (situation) => contextHint(situation)?.text ?? null;
check(text({}) === null, 'nothing to do, no hint');
check(text({ stairs: true, search: { name: 'barrel' } }) === 'E: go down the stairs', 'the stairs come first, as E does');
check(text({ merchant: 'apothecary' }) === 'E: trade with the apothecary', 'trade');
check(text({ guild: true }) === 'E: enter the Training Guild', 'the guild');
check(text({ search: { name: 'goblin', body: {} } }) === "E: search the goblin's body", 'a body');
check(text({ search: { name: 'bucket' } }) === 'E: search the bucket', 'furniture');
check(text({ boxes: 2, safe: true }) === 'O: open your 2 loot boxes' && text({ boxes: 1, safe: true }) === 'O: open your 1 loot box', 'loot boxes in a safe room');
check(text({ boxes: 2, safe: false }) === null, 'not outside one');
const parry = contextHint({ threat: 'hill orc', stairs: true });
check(parry.text === "B: parry the hill orc's blow!" && parry.urgent, 'a blow coming beats everything');
console.log(fails ? `${fails} hint checks failed` : 'all hint checks passed');
process.exitCode = fails ? 1 : 0;
