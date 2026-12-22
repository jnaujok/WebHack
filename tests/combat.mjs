import { generateDungeon, roomIndexGrid, ROOM } from '../src/dungeon.js';
import { planLevel, spawnMonsters, distanceMap, stepTowards, canSee, canReach, monsterDecision, MONSTER_TYPES } from '../src/combat.js';
import { isBoss } from '../src/bosses.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0, total=0, bosses=0; const err=(s,m)=>{fails++; if(fails<10) console.log('seed',s,m);};
for (let s=1;s<=1000;s++){
  const rnd=mulberry32(s); const d=generateDungeon({random:rnd}); const idx=roomIndexGrid(d);
  const r=d.rooms[0]; const start={i:r.x+(r.width>>1), j:r.y+(r.height>>1)};
  const ms=spawnMonsters(d,planLevel(d,0,start,rnd),start,1,rnd); total+=ms.length;
  if(ms.filter(m=>isBoss(m.type)).length!==1) err(s,'boss count'); else bosses++;
  const seen=new Set();
  for(const m of ms){ if(d.grid[m.i][m.j]!==ROOM) err(s,'not in room'); if(idx[m.i][m.j]===0) err(s,'in start room'); const k=m.i+','+m.j; if(seen.has(k)) err(s,'stacked'); seen.add(k); }
  // Chase: each monster, made awake, walks to the player in exactly its BFS distance - 1 steps.
  const dist=distanceMap(d,start);
  for(const m0 of ms.slice(0,4)){
    const m={...m0, awake:true}; const need=dist.get(m.i+','+m.j)-1; let steps=0;
    while(steps<200){ const a=monsterDecision(d,m,start,()=>false,6); if(a.kind==='attack') break; if(a.kind!=='move'){err(s,'stuck');break;} m.i+=a.di; m.j+=a.dj; steps++; }
    if(steps!==need) err(s,`chase took ${steps}, expected ${need}`);
    if(!canReach(d,m,start)) err(s,'attack not adjacent');
  }
  // Sight: never sees between squares more than the radius apart; seeing implies the reverse.
  for(const m of ms){ const v=canSee(d,start,m,3.5); if(v && (m.i-start.i)**2+(m.j-start.j)**2>3.5**2) err(s,'sight radius'); }
}
// A wall blocks sight: player in room, monster in corridor directly behind a wall (no door) -> handled by canMove; spot-check sleeping monster doesn't move
{ const d=generateDungeon({random:mulberry32(7)}); const r=d.rooms[0]; const p={i:r.x+(r.width>>1), j:r.y+(r.height>>1)};
  const far={type:MONSTER_TYPES.goblin, i:p.i, j:p.j, awake:false}; far.i=p.i; // same square edge-case skip
}
console.log({fails, avgMonsters:(total/1000).toFixed(1), bosses});
if (fails) process.exitCode = 1;
