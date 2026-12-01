import { generateDungeon, buildEdges, EMPTY, ROOM, CORRIDOR } from '../src/dungeon.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const key=(a,b,c,d)=>(a<c||(a===c&&b<d))?`${a},${b}|${c},${d}`:`${c},${d}|${a},${b}`;
let fails=0, minRooms=99, totW=0,totD=0,totP=0;
for (let s=1;s<=3000;s++){
  const d=generateDungeon({random:mulberry32(s)}); const {grid,gridSize,rooms,doorEdges}=d;
  minRooms=Math.min(minRooms,rooms.length);
  const err=m=>{fails++; if(fails<10) console.log('seed',s,m);};
  // border empty
  for(let i=0;i<gridSize;i++) for(const [a,b] of [[i,0],[i,gridSize-1],[0,i],[gridSize-1,i]]) if(grid[a][b]!==EMPTY) err('border walkable');
  for(const k of doorEdges){const [p,q]=k.split('|').map(x=>x.split(',').map(Number)); const t=new Set([grid[p[0]][p[1]],grid[q[0]][q[1]]]); if(!(t.has(ROOM)&&t.has(CORRIDOR))) err('bad door '+k);}
  // connectivity through open edges
  const walk=[];for(let i=0;i<gridSize;i++)for(let j=0;j<gridSize;j++)if(grid[i][j]!==EMPTY)walk.push([i,j]);
  const seen=new Set([walk[0].join()]);const st=[walk[0]];
  while(st.length){const [i,j]=st.pop();for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const a=i+di,b=j+dj;if(grid[a][b]===EMPTY)continue;const open=grid[a][b]===grid[i][j]||doorEdges.has(key(i,j,a,b));const k=a+','+b;if(open&&!seen.has(k)){seen.add(k);st.push([a,b]);}}}
  if(seen.size!==walk.length) err(`unreachable ${walk.length-seen.size} cells`);
  const e=buildEdges(d); totW+=e.walls.length; totD+=e.doors.length; totP+=e.posts.length;
  if(e.doors.length!==doorEdges.size) err('door count');
}
console.log({fails, minRooms, avgWalls:totW/3000|0, avgDoors:(totD/3000).toFixed(1), avgPosts:totP/3000|0});
if (fails) process.exitCode = 1;
