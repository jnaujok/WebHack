const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const C = await import('../src/character.js');
const { shopOffers, buyOffer } = await import('../src/shop.js');
const { readSave, writeSave, describeSave, SLOTS } = await import('../src/save.js');
let fails=0; const check=(c,m)=>{ if(!c){fails++; console.log('FAIL',m);} };
const hero = () => { const h=C.rollCharacter(()=>0.5); for (const k of Object.keys(h.scores)) h.scores[k]=16; C.applyScores(h); h.money=50*C.COIN.SSP; h.potions=0; h.caltrops=0; h.snares=0; return h; };
// Costs from the book's formula
check(C.trainingCost(C.SKILLS.caltrops,1)===25 && C.trainingCost(C.SKILLS.bladecraft,1)===20*C.COIN.SBP && C.trainingCost(C.SKILLS.trapLaying,2)===60*C.COIN.SBP && C.trainingCost(C.SKILLS.firstAid,1)===40*C.COIN.SBP && C.trainingCost(C.SKILLS.prayer,1)===20*C.COIN.SBP, 'training costs');
// Learning: offers exist, cost slots, then become training rows needing readiness
let h=hero(); const free=C.skillSlots(h.scores)-C.slotsUsed(h);
let offers=shopOffers(h,1); const learn=Object.fromEntries(offers.filter(o=>o.training).map(o=>[o.training,o]));
check(['bladecraft','caltrops','trapLaying','firstAid','prayer'].every(k=>learn[k] && learn[k].name.startsWith('Learn')), 'learn offers');
// Rope is always for sale (the trapper's stall), but says you need Trap Laying to use it.
check(offers.some(o=>o.id==='rope' && /once you know Trap Laying/.test(o.description)), 'rope offered, needing trap laying');
for (const k of ['bladecraft','caltrops','trapLaying','firstAid','prayer']) check(buyOffer(shopOffers(h,1).find(o=>o.training===k),h), 'learn '+k);
check(C.slotsUsed(h)===3+13, 'slots used '+C.slotsUsed(h));
offers=shopOffers(h,1);
check(offers.some(o=>o.id==='rope'), 'rope after trap laying');
check(/Not ready/.test(offers.find(o=>o.training==='caltrops').reason), 'level 2 needs readiness');
// Slot limit
let poor=hero(); poor.scores.knowledge=2; poor.scores.thought=2; poor.scores.wisdom=2; poor.scores.willpower=2; // 4 slots, 3 already used
const slotOffer=shopOffers(poor,1).find(o=>o.training==='bladecraft'); check(!slotOffer.available && /free skill slots/.test(slotOffer.reason), 'slot limit: '+slotOffer.reason);
// Prerequisites block learning
let clumsy=hero(); clumsy.scores.manualDexterity=8; const trapOffer=shopOffers(clumsy,1).find(o=>o.training==='trapLaying'); check(/Requires Manual Dexterity 13/.test(trapOffer.reason), 'trap prereq: '+trapOffer.reason);
// Effects
let e=hero(); e.skills.longSword={level:1,checks:0,ready:false};
check(C.swordBonus(e)===1,'base sword');
e.skills.bladecraft={level:3,checks:0,ready:false}; check(C.swordBonus(e)===3,'bladecraft higher wins');
e.skills.longSword.level=6; check(C.swordBonus(e)===9,'long sword higher wins');
const plain=C.dodgeScore(e), vsBlade=C.dodgeScore(e,{blade:true}); check(vsBlade===plain && C.SKILLS.bladecraft.parry[2]===6 && C.SKILLS.longSword.parry[5]===6,'parry max (6 vs 6)');
e.skills.longSword.level=1; check(C.dodgeScore(e,{blade:true})-C.dodgeScore(e)===5,'bladecraft parry vs blades');
e.skills.prayer={level:3,checks:0,ready:false}; check(C.dodgeScore(e,{undead:true})-C.dodgeScore(e)===4 && C.divineBonus(e)===4,'divine vs undead');
check(C.trapFor(hero())===null,'no trap untrained');
e.skills.trapLaying={level:2}; check(C.trapFor(e).name==='snare' && C.trapFor(e).holds,'snare at 2');
e.skills.trapLaying.level=15; check(C.trapFor(e).name==='trapdoor pit','cap at pit');
check(JSON.stringify(C.firstAidRecovery(hero(),8))==='{"delay":8,"amount":1}','no first aid');
e.skills.firstAid={level:4}; check(JSON.stringify(C.firstAidRecovery(e,8))==='{"delay":4,"amount":3}','first aid 4');
// markUse only counts known skills
const m=hero(); C.markUse(m,'caltrops'); check(!m.skills.caltrops,'markUse ignores unknown'); C.markUse(m,'longSword'); check(m.skills.longSword.checks===1,'markUse counts');
// Save storage
check(readSave('1')===null && describeSave(null)==='Empty','empty slot');
check(writeSave('1',{depth:3, hero:{name:'Rarg',health:5,maxHealth:12}}),'write');
const back=readSave('1'); check(back.depth===3 && back.version===1 && typeof back.savedAt==='number','read back');
store.set('dungeon-save-2','{not json'); check(readSave('2')===null,'corrupt save ignored');
store.set('dungeon-save-3',JSON.stringify({version:99})); check(readSave('3')===null,'other version ignored');
console.log({fails, slotNames: SLOTS.map(s=>s.name), sample: describeSave(back).replace(/·[^·]*$/, '· <date>')});
if (fails) process.exitCode = 1;
