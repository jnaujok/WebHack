import { generateDungeon, roomIndexGrid, ROOM } from '../src/dungeon.js';
import { planLevel, placePotions, rollLoot, MONSTER_TYPES } from '../src/combat.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0, potions=0; const err=(s,m)=>{fails++; if(fails<10) console.log('seed',s,m);};
for (let s=1;s<=1000;s++){
  const rnd=mulberry32(s); const d=generateDungeon({random:rnd}); const idx=roomIndexGrid(d);
  const r=d.rooms[0]; const start={i:r.x+(r.width>>1), j:r.y+(r.height>>1)};
  const ps=placePotions(d,planLevel(d,0,start,rnd),start,rnd); potions+=ps.length;
  if(ps.length<2) err(s,'too few potions');
  const seen=new Set(); for(const p of ps){ if(d.grid[p.i][p.j]!==ROOM) err(s,'not in room'); if(idx[p.i][p.j]===0) err(s,'start room'); const k=p.i+','+p.j; if(seen.has(k)) err(s,'stacked'); seen.add(k); }
}
const rnd=mulberry32(5); const stats={};
for (const t of Object.values(MONSTER_TYPES)) { let g=0,p=0,ok=true; for(let k=0;k<5000;k++){const l=rollLoot(t,rnd); g+=l.money; if(l.potion)p++; if(l.money<t.money[0]||l.money>t.money[1]) ok=false;} stats[t.name]={avgGold:(g/5000).toFixed(1), potionRate:(p/5000).toFixed(2), inRange:ok}; }
console.log({fails, avgPotionsPlaced:(potions/1000).toFixed(1)}); console.table(stats);
if (fails) process.exitCode = 1;
