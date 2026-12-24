import * as C from '../src/character.js';
import { shopOffers, buyOffer } from '../src/shop.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0; const check=(cond,msg)=>{ if(!cond){fails++; console.log('FAIL',msg);} };
// Bonus tables vs the book
check(C.brawnDamageBonus(12)===0 && C.brawnDamageBonus(13)===1 && C.brawnDamageBonus(16)===4 && C.brawnDamageBonus(20)===8 && C.brawnDamageBonus(21)===10 && C.brawnDamageBonus(5)===-2, 'brawn table');
check(C.staminaHealthBonus(13)===1 && C.staminaHealthBonus(18)===6 && C.staminaHealthBonus(4)===-3, 'stamina table');
check(C.agilityBonus(14)===2 && C.agilityBonus(17)===5 && C.agilityBonus(19)===8 && C.agilityBonus(20)===10 && C.agilityBonus(6)===-1, 'agility table');
check(C.thoughtInitiativeBonus(11)===0 && C.thoughtInitiativeBonus(12)===1 && C.thoughtInitiativeBonus(14)===2 && C.thoughtInitiativeBonus(20)===8 && C.thoughtInitiativeBonus(4)===-5, 'thought table');
// The book's examples, Rarg (23 uses, level 2 -> 5) and Zilfin (314 uses, level 5 -> 12), with uses counting double
const fixed = (v) => () => (v - 1) / 20 + 0.001; // makes d20 roll exactly v
let r = C.advancementRoll({ level: 2, checks: 23 }, fixed(12)); check(r.value===11 && !r.ready, 'Rarg example');
r = C.advancementRoll({ level: 5, checks: 314 }, fixed(11)); check(r.value===25 && r.ready, 'Zilfin example');
// Liliva's skill slots: 17+14+12+19 = 62 -> 31
check(C.skillSlots({knowledge:17,thought:14,wisdom:12,willpower:19})===31, 'skill slots');
// Prerequisites: long sword level 4 needs Brawn 9 (7+1.5 up), Agility 12, MD 9
check(JSON.stringify(C.SKILLS.longSword.prerequisites.map(p=>C.requirement(p,4)))==='[9,12,9]', 'long sword prereqs');
check(JSON.stringify(C.SKILLS.dodging.prerequisites.map(p=>C.requirement(p,3)))==='[10,8]', 'dodge prereqs');
// Training cost: 10 SBP x multiplier x months  -> long sword to level 2 = 180 SBP
check(C.trainingCost(C.SKILLS.longSword,2)===180*C.COIN.SBP && C.trainingCost(C.SKILLS.dodging,3)===30*C.COIN.SBP, 'training cost');
check(C.formatMoney(C.COIN.SSP*2+C.COIN.SBP*13+3)==='2 SSP 13 SBP 1 SBrP', 'money format '+C.formatMoney(C.COIN.SSP*2+C.COIN.SBP*13+3));
// Once a skill is known, low scores make its next level dearer but never shut the hero out of it
{ const h=C.rollCharacter(mulberry32(4),'rogue'); Object.assign(h.scores,{manualDexterity:11,thought:8}); h.skills.lockPicking={level:1,checks:200,ready:true}; h.money=1000*C.COIN.SSP;
  const offer=shopOffers(h).find(o=>o.id==='train-lockPicking'); check(offer.available && offer.price===2*C.trainingCost(C.SKILLS.lockPicking,2),'short scores cost more: '+offer.reason);
  buyOffer(offer,h); check(h.skills.lockPicking.level===2,'and still train'); }
// Characters: 1000 rolls
let minH=99,maxH=0, untrained=0, ap=0;
for(let s=1;s<=1000;s++){
  const h=C.rollCharacter(mulberry32(s));
  for(const a of C.ABILITIES){ const b=h.base[a.key]; if(b<7||b>12) check(false,'base range'); if(h.scores[a.key]<b||h.scores[a.key]>Math.max(20,b)) check(false,'score range'); }
  // spent points per category never exceed half the additional points
  for(const cat of ['physical','mental','social']){ const spent=C.ABILITIES.filter(a=>a.category===cat).reduce((t,a)=>t+(h.scores[a.key]-h.base[a.key])*a.divisor,0); if(spent>Math.floor(h.additionalPoints/2)) check(false,`category cap ${cat} ${spent}>${h.additionalPoints/2}`); }
  if(h.maxHealth!==h.healthRoll+C.staminaHealthBonus(h.scores.stamina)) check(false,'health formula');
  if(h.healthRoll<7||h.healthRoll>18) check(false,'health roll range');
  minH=Math.min(minH,h.maxHealth); maxH=Math.max(maxH,h.maxHealth); ap+=h.additionalPoints;
  if(h.skills.longSword.level===0) untrained++;
}
// Open-ended damage: 1d12 rerolls only on 12, capped by rerolls
const rnd=mulberry32(3); let maxSeen=0, over12=0;
for(let k=0;k<20000;k++){ const dmg=C.rollDamage({sides:12,bonus:0,rerolls:2},0,rnd); maxSeen=Math.max(maxSeen,dmg.total); if(dmg.total>12) over12++; }
check(maxSeen<=36, 'open-ended cap');
const zero=C.rollDamage({sides:6,bonus:0},10,rnd); check(zero.afterArmor===0 && zero.absorbed===zero.total, 'armor absorbs');
// Shop
const hero=C.rollCharacter(mulberry32(9)); hero.money=0; hero.potions=0;
let offers=shopOffers(hero); check(offers.every(o=>!o.available),'nothing affordable at 0');
hero.money=10*C.COIN.SSP; hero.skills.longSword={level:1,checks:30,ready:true};
offers=shopOffers(hero); const train=offers.find(o=>o.id==='train-longSword'); const armor=offers.find(o=>o.id==='armor');
check(train.available, 'ready to train');
const before=hero.money; buyOffer(armor,hero); check(hero.armor===1 && hero.money===before-C.ARMORS[1].price,'armor bought');
{ buyOffer(shopOffers(hero).find(o=>o.id==='train-longSword'),hero); check(hero.skills.longSword.level===2 && hero.skills.longSword.checks===0 && !hero.skills.longSword.ready,'trained'); }
const after=shopOffers(hero).find(o=>o.id==='train-longSword'); check(!after.available && /Not ready/.test(after.reason),'not ready after training');
console.log({fails, healthRange:[minH,maxH], avgAdditionalPoints:(ap/1000).toFixed(1), untrainedLongSword:untrained, openEndedOver12:(over12/20000).toFixed(3), sampleHero:{name:hero.name, scores:hero.scores, maxHealth:hero.maxHealth, dodge:C.dodgeScore(hero), swing:C.swingCooldown(hero).toFixed(2)}});
if (fails) process.exitCode = 1;
