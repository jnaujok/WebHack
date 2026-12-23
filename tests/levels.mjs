import { generateDungeon, roomIndexGrid, ROOM, EMPTY, canMove } from '../src/dungeon.js';
import { planLevel, spawnMonsters, placePotions, scaleMonsterType, distanceMap, monsterDecision, canReach , MONSTER_TYPES } from '../src/combat.js';
import { isBoss } from '../src/bosses.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0; const err=(s,m)=>{fails++; if(fails<12) console.log('seed',s,m);};
const N=[[1,0],[-1,0],[0,1],[0,-1]];
for (let s=1;s<=1000;s++){
  const rnd=mulberry32(s); const d=generateDungeon({random:rnd}); const idx=roomIndexGrid(d);
  const r=d.rooms[0]; const start={i:r.x+(r.width>>1), j:r.y+(r.height>>1)};
  const plan=planLevel(d,0,start,rnd);
  const {stairs, merchant}=plan;
  if(idx[stairs.i][stairs.j]!==plan.bossRoom) err(s,'stairs not in boss room');
  const br=d.rooms[plan.bossRoom]; if(stairs.i===br.x||stairs.i===br.x+br.width-1||stairs.j===br.y||stairs.j===br.y+br.height-1) err(s,'stairs on room edge');
  if(plan.shopRoom===null||plan.shopRoom===0||plan.shopRoom===plan.bossRoom) err(s,'bad shop room');
  if(idx[merchant.i][merchant.j]!==plan.shopRoom) err(s,'merchant not in shop room');
  // With the merchant standing still, every other walkable square (incl. stairs) is still reachable.
  const key=(i,j)=>i+','+j; const seen=new Set([key(start.i,start.j)]); const st=[start];
  while(st.length){const {i,j}=st.pop(); for(const [di,dj] of N){const a=i+di,b=j+dj; if(!canMove(d,i,j,di,dj)||seen.has(key(a,b))||(a===merchant.i&&b===merchant.j)) continue; seen.add(key(a,b)); st.push({i:a,j:b});}}
  let walk=0; for(const c of d.grid) for(const t of c) if(t!==EMPTY) walk++;
  if(seen.size!==walk-1) err(s,`merchant blocks ${walk-1-seen.size} squares`);
  for (const depth of [1,4]) {
    const ms=spawnMonsters(d,plan,start,depth,rnd);
    if(ms.filter(m=>isBoss(m.type)).length!==1) err(s,'boss count');
    for(const m of ms){ if(idx[m.i][m.j]===plan.shopRoom) err(s,'monster in shop room'); if(m.i===stairs.i&&m.j===stairs.j) err(s,'monster on stairs'); if(m.hp!==m.type.maxHp) err(s,'hp'); }
  }
  for(const p of placePotions(d,plan,start,rnd)){ if(idx[p.i][p.j]===plan.shopRoom||idx[p.i][p.j]===0) err(s,'potion room'); if(p.i===stairs.i&&p.j===stairs.j) err(s,'potion on stairs'); }
}
// Scaling: level 1 unchanged, deeper strictly tougher.
const g1=scaleMonsterType(MONSTER_TYPES.goblin,1), g5=scaleMonsterType(MONSTER_TYPES.goblin,5);
const scale={ l1same: JSON.stringify(g1)===JSON.stringify(MONSTER_TYPES.goblin), goblinL5: {hp:g5.maxHp, attack:g5.attack, armor:g5.armor, dmg:g5.damage, money:g5.money}, trollL5: scaleMonsterType(MONSTER_TYPES.troll,5).maxHp };
console.log({fails, scale});
if (fails) process.exitCode = 1;
