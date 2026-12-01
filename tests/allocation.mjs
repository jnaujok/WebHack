import * as C from '../src/character.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0; const check=(c,m)=>{ if(!c){ fails++; if(fails<10) console.log('FAIL',m);} };
const valid=(h)=>{
  check(C.pointsLeft(h)>=0,'overspent');
  for(const cat of ['physical','mental','social']) check(C.categorySpent(h,cat)<=C.categoryCap(h),'category cap '+cat);
  for(const a of C.ABILITIES){ check(h.scores[a.key]>=h.base[a.key],'below base'); check(h.scores[a.key]<=Math.max(20,h.base[a.key]),'over 20'); }
  check(h.maxHealth===Math.max(1,h.healthRoll+C.staminaHealthBonus(h.scores.stamina)),'health follows stamina');
  check(h.skills.longSword.level===(C.prerequisitesMet(C.SKILLS.longSword,1,h.scores)?1:0),'long sword start level');
};
let filled=0, untrainedAfterBuild=0;
for(let s=1;s<=2000;s++){
  const rnd=mulberry32(s); const h=C.rollCharacter(rnd);
  check(C.pointsLeft(h)===h.additionalPoints && C.pointsSpent(h)===0,'starts unspent');
  valid(h);
  // Random clicking: 300 random raise/lower presses never break the rules.
  for(let k=0;k<300;k++){ const a=C.ABILITIES[Math.floor(rnd()*12)].key; const before=JSON.stringify(h.scores); const blocker=C.raiseBlocker(h,a);
    if(rnd()<0.75){ const ok=C.raiseScore(h,a); check(ok===(blocker===null),'raise matches blocker'); if(!ok) check(JSON.stringify(h.scores)===before,'failed raise changed scores'); }
    else C.lowerScore(h,a);
    valid(h); }
  // Fill greedily: when nothing can be raised, what's left is less than any affordable step or blocked by caps.
  C.clearPoints(h); check(C.pointsSpent(h)===0,'clear'); valid(h);
  let progress=true; while(progress){ progress=false; for(const a of C.ABILITIES) if(C.raiseScore(h,a.key)) progress=true; }
  valid(h); if(C.pointsLeft(h)<=1) filled++;
  for(const a of C.ABILITIES) check(C.raiseBlocker(h,a.key)!==null,'should be blocked when full');
  // Lowering everything gives the points back.
  for(const a of C.ABILITIES) while(C.lowerScore(h,a.key));
  check(C.pointsLeft(h)===h.additionalPoints,'refund');
  C.applyWarriorBuild(h); valid(h); if(h.skills.longSword.level===0) untrainedAfterBuild++;
}
// Blocker messages
const h=C.rollCharacter(mulberry32(5)); h.base.brawn=20; h.scores.brawn=20;
check(/natural maximum/.test(C.raiseBlocker(h,'brawn')),'max message');
const poor=C.rollCharacter(mulberry32(6)); poor.additionalPoints=2; C.clearPoints(poor);
check(/needs 3 points/.test(C.raiseBlocker(poor,'thought')),'cost message: '+C.raiseBlocker(poor,'thought'));
check(/at most half/.test(C.raiseBlocker(poor,'brawn')),'half message: '+C.raiseBlocker(poor,'brawn'));
console.log({fails, filledToWithin1Point: filled+'/2000', untrainedAfterWarriorBuild: untrainedAfterBuild});
if (fails) process.exitCode = 1;
