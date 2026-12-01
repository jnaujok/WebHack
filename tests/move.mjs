import { generateDungeon, buildEdges, canMove, roomIndexGrid, EMPTY, ROOM } from '../src/dungeon.js';
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let fails=0; const err=(s,m)=>{fails++; if(fails<10) console.log('seed',s,m);};
for (let s=1;s<=3000;s++){
  const d=generateDungeon({random:mulberry32(s)}); const {grid,gridSize,rooms}=d;
  const e=buildEdges(d);
  // Every edge drawn as wall must block movement; every door must allow it.
  const seg=(x,z,alongZ)=>alongZ?[[x-1,Math.floor(z)],[1,0]]:[[Math.floor(x),z-1],[0,1]];
  for(const w of e.walls){const [[i,j],[di,dj]]=seg(w.x,w.z,w.alongZ); if(canMove(d,i,j,di,dj)||canMove(d,i+di,j+dj,-di,-dj)) err(s,'wall passable');}
  for(const w of e.doors){const [[i,j],[di,dj]]=seg(w.x,w.z,w.alongZ); if(!canMove(d,i,j,di,dj)||!canMove(d,i+di,j+dj,-di,-dj)) err(s,'door blocked'); if(w.cells.length!==2) err(s,'door cells');}
  for(const p of e.posts) if(!p.cells.length) err(s,'post without region');
  // From the start square, every walkable square is reachable using canMove.
  const r=rooms[0]; const start=[r.x+(r.width>>1), r.y+(r.height>>1)];
  const seen=new Set([start.join()]); const st=[start];
  while(st.length){const [i,j]=st.pop(); for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]) if(canMove(d,i,j,di,dj)&&!seen.has((i+di)+','+(j+dj))){seen.add((i+di)+','+(j+dj)); st.push([i+di,j+dj]);}}
  let walk=0; for(const c of grid) for(const t of c) if(t!==EMPTY) walk++;
  if(seen.size!==walk) err(s,'unreachable');
  const idx=roomIndexGrid(d); let roomCells=0; for(const c of idx) for(const v of c) if(v>=0) roomCells++;
  // Shaped rooms (L, cross, round, pillars) carve some of their rectangle away: count the floor left.
  let floor=0; for(const r of rooms) for(let i=r.x;i<r.x+r.width;i++) for(let j=r.y;j<r.y+r.height;j++) if(grid[i][j]===ROOM) floor++;
  if(roomCells!==floor) err(s,'room index');
}
console.log({fails});
if (fails) process.exitCode = 1;
