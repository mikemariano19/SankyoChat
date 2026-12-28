/* Sankyo Village (1.21): the game itself. Runs inside assets/village.html, which Sankyo Chat shows in Workspace Chat.
 * The app (js/village.js) reads and writes the shared drive and talks to this page with postMessage (see the end of
 * this file). The map comes from js/village-map.js. Opened on its own, the page is a single-player demo. */
"use strict";
const EMB=window.parent!==window;
/* ===== SETTINGS: change these freely ===== */
const CONFIG={
  GROW_MS:20*60e3,   // time per plant stage
  BATCH_MS:600e3,    // every 10 minutes: new leaves, weeds and thirsty flowers appear this often
  START_COINS:0,
  DAILY_EXTRA:40,    // most coins per day from small actions (sweeping, fishing, flowers)
  PRICE_SCALE:1,     // 1 = about 5 days of missions per item; 2 = about 10 days
  SELL_BACK:.5,      // share of the price returned when selling
  DEMO:!EMB          // invented neighbours, only when the page is opened on its own
};
const VM=window.SankyoVillageMap,{T,W,H,hs,rng,pick}=VM,$=s=>document.querySelector(s),now=()=>Date.now();
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const sh=(hex,a)=>{const n=parseInt(hex.slice(1),16),f=v=>Math.max(0,Math.min(255,Math.round(a<0?v*(1+a):v+(255-v)*a)));return'#'+[n>>16,n>>8&255,n&255].map(v=>f(v).toString(16).padStart(2,'0')).join('')};
const R=(c,col,x,y,w=1,h=1)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
const disc=(c,col,cx,cy,r,ry=r)=>{c.fillStyle=col;for(let y=-ry;y<=ry;y++){const w=Math.floor(r*Math.sqrt(1-(y*y)/(ry*ry+.01)));c.fillRect(cx-w,cy+y,w*2+1,1)}};
const INK='#2b2f45';
function outline(c,col=INK){const w=c.canvas.width,h=c.canvas.height,d=c.getImageData(0,0,w,h),a=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&d.data[(y*w+x)*4+3]>0,p=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!a(x,y)&&(a(x-1,y)||a(x+1,y)||a(x,y-1)||a(x,y+1)))p.push([x,y]);for(const[x,y]of p)R(c,col,x,y)}

/* ===== AVATARS ===== */
const SKIN=['#ffe0c4','#f6c9a0','#e3a878','#c68654','#96603c','#66412c'],
HAIR=['#2a2430','#553524','#8a5230','#c98a3c','#ecd06a','#a83f2c','#9aa0ab','#f1f1ee','#e77fa8','#7d59b8','#3b6fc0','#3b8f70'],
SHIRT=['#d9483b','#ee8432','#f2c23a','#5aa84a','#2f8c86','#3f7fd6','#4350af','#8650b5','#e277a5','#8c5c3c','#f3f1e8','#8a92a3','#3b4054','#a9d7ee'],
HS=['Short','Side part','Spiky','Curly','Bob','Long','Ponytail','Bun','Cap','Hijab','Bald'],OF=['T-shirt','Polo','Blazer','Hoodie','Dress'],FC=['None','Glasses','Sunglasses','Beard','Blush'],EX=['None','Tie','Headset','Lanyard','Scarf','Bow'];
const rndAv=r=>({skin:Math.floor(r()*6),hair:Math.floor(r()*11),hc:Math.floor(r()*12),fit:Math.floor(r()*5),sc:Math.floor(r()*14),face:r()<.5?0:Math.floor(r()*5),ex:r()<.5?0:Math.floor(r()*6)});
const chCache=new Map();
function chr(av,dir,fr){const bl=fr===3; // dir 0 down 1 up 2 left 3 right
  const k=JSON.stringify(av)+dir+fr;if(chCache.has(k))return chCache.get(k);
  let cv=mk(20,26),c=cv.getContext('2d');
  if(dir===3){c.translate(20,0);c.scale(-1,1);c.drawImage(chr(av,2,fr),0,0)}
  else{const s=SKIN[av.skin],s2=sh(s,-.16),h=HAIR[av.hc],h2=sh(h,-.25),h3=sh(h,.2),t=SHIRT[av.sc],t2=sh(t,-.2),pt='#46527a',sd=dir===2,bk=dir===1,st=av.hair;
  const l1=fr===1?-2:0,l2=fr===2?-2:0;
  if(sd){R(c,pt,7+(fr===1?-2:0),19,3,4+(fr===2?-1:0));R(c,pt,10+(fr===2?1:0),19,3,4+(fr===1?-1:0));R(c,'#3a2c2c',6+(fr===1?-2:0),22+(fr===2?-1:0),4,2);R(c,'#3a2c2c',10+(fr===2?1:0),22+(fr===1?-1:0),4,2)}
  else{R(c,pt,6,19,3,4+l1);R(c,pt,11,19,3,4+l2);R(c,'#3a2c2c',5,22+l1,4,2);R(c,'#3a2c2c',11,22+l2,4,2)}
  if(st===5&&!sd)R(c,h2,4,10,12,8);
  const bx=sd?6:5,bw=sd?8:10;R(c,t,bx,14,bw,6);R(c,t2,bx,18,bw,2);
  if(av.fit===4){R(c,t,bx-1,18,bw+2,3);R(c,t2,bx-1,20,bw+2,1)}
  if(sd){R(c,t2,9,15,3,4);R(c,s,9,18,3,2)}else{R(c,t2,4,15,2,3+(fr===1?1:0));R(c,t2,14,15,2,3+(fr===2?1:0));R(c,s,4,18+(fr===1?1:0),2,2);R(c,s,14,18+(fr===2?1:0),2,2)}
  if(!bk){const m=sd?6:9;if(av.fit===1)R(c,sh(t,.45),m,14,sd?3:2,2);if(av.fit===2){R(c,'#fff',m,14,2,5)}if(av.fit===3){R(c,sh(t,.25),sd?6:7,14,sd?4:6,1);R(c,t2,sd?6:8,17,sd?3:4,2)}
    if(av.ex===1)R(c,'#b3282d',m,14,sd?1:2,5);if(av.ex===3){R(c,'#e9b93a',m,14,1,3);R(c,'#fff',m,17,2,2)}}
  if(av.ex===4){R(c,'#d64545',bx,13,bw,2);R(c,'#b03232',bk?11:6,15,2,3)}
  // head
  R(c,s,4,4,12,10);R(c,s,5,3,10,12);R(c,s2,5,13,10,1);R(c,s2,15,6,1,7);R(c,sh(t,.16),bx,14,2,4);
  if(!bk){if(bl){for(const x of sd?[6]:[7,12])R(c,s2,x,10,sd?2:1,1)}else if(sd){R(c,INK,6,9,1,3);R(c,'#fff',7,9,1,1)}else{R(c,INK,7,9,1,3);R(c,INK,12,9,1,3);R(c,'#fff',8,9,1,1);R(c,'#fff',11,9,1,1)}
    const ex=sd?[5]:[6,11];
    if(av.face===1)for(const x of ex){c.strokeStyle='#30344c';c.lineWidth=1;c.strokeRect(x+.5,8.5,3-(sd?1:0),4)}
    if(av.face===2){for(const x of ex)R(c,'#1d2033',x,9,sd?3:4,3);if(!sd)R(c,'#1d2033',9,9,3,1)}
    if(av.face===3)R(c,h2,sd?4:6,12,sd?6:8,3);
    if(av.face===4)for(const x of sd?[5]:[5,13])R(c,'#f08f8f',x,12,2,1)}
  if(st!==10){const cap=st===8,hij=st===9;
    if(hij){R(c,h,4,1,12,4);R(c,h,3,3,14,5);if(bk)R(c,h,3,5,14,12);else if(sd){R(c,h,9,4,8,13);R(c,h,5,13,8,3)}else{R(c,h,3,5,3,11);R(c,h,14,5,3,11);R(c,h,5,13,10,3)}R(c,h3,6,2,6,1)}
    else if(cap){R(c,h,4,2,12,5);R(c,h,5,1,10,2);R(c,h3,6,2,5,1);if(bk)R(c,h2,4,7,12,2);else R(c,h2,sd?1:4,7,sd?9:12,2)}
    else{R(c,h,5,1,10,3);R(c,h,4,2,12,4);R(c,h,3,4,14,3);R(c,h3,6,2,5,1);
      if(bk){R(c,h,4,5,12,8);R(c,h2,5,11,10,2)}else if(sd){R(c,h,9,5,8,6);R(c,h,4,5,4,2);R(c,h2,13,10,3,2)}else{R(c,h,3,6,2,4);R(c,h,15,6,2,4);R(c,h,5,6,3,2);R(c,h,11,6,4,1)}
      if(st===1&&!bk)R(c,h,sd?4:9,6,sd?4:6,2);
      if(st===2)for(const x of[4,8,12,15])R(c,h,x,0,2,3);
      if(st===3){for(const[x,y]of[[3,1],[7,0],[11,0],[14,1],[2,5],[16,5]])R(c,h,x,y,3,3);R(c,h3,8,1,2,1)}
      if(st===4||st===5){const L=st===5?12:8;if(sd)R(c,h,10,5,7,L);else{R(c,h,3,6,2,L);R(c,h,15,6,2,L)}if(bk)R(c,h,3,5,14,L)}
      if(st===6){if(sd){R(c,h,16,5,3,8);R(c,'#e05a5a',16,5,2,2)}else if(bk){R(c,h2,8,8,4,9);R(c,'#e05a5a',8,7,4,2)}else R(c,h,16,3,3,7)}
      if(st===7){R(c,h,7,0,6,3);R(c,h2,7,2,6,1)}}}
  if(av.ex===2){R(c,'#3a3f58',4,2,12,1);R(c,'#4a86e8',sd?9:3,8,sd?4:2,4);if(!sd)R(c,'#4a86e8',15,8,2,4)}
  if(av.ex===5){R(c,'#ec4f7d',11,1,2,3);R(c,'#ec4f7d',15,1,2,3);R(c,'#b92f5a',13,2,2,2)}
  outline(c)}
  if(chCache.size>1500)chCache.clear();chCache.set(k,cv);return cv}

/* ===== MAP (js/village-map.js) ===== */
const{G,S,I,ROWS,PLOTS,door,plots,rect,BEDS,TREES,BENCH,LAMPS,BOARD,FTN,free}=VM;

/* Path finding, shared by village and rooms */
function bfs(sx,sy,goal,ok,w,h){const p=new Int32Array(w*h).fill(-1),q=[sy*w+sx];p[q[0]]=q[0];for(let i=0;i<q.length;i++){const n=q[i],x=n%w,y=(n-x)/w;if(goal(x,y)){const o=[];let k=n;while(p[k]!==k){o.push([k%w,Math.floor(k/w)]);k=p[k]}return o.reverse()}for(const[a,b]of[[0,1],[0,-1],[-1,0],[1,0]]){const X=x+a,Y=y+b;if(X<0||Y<0||X>=w||Y>=h)continue;const m=Y*w+X;if(p[m]<0&&ok(X,Y)){p[m]=n;q.push(m)}}}return null}
const vPath=(a,b,x,y)=>bfs(a,b,(i,j)=>i===x&&j===y,free,W,H)||[];

/* ===== STATIC ART ===== */
const hi=(x,y,s)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(s,1274126177)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
const vn=(x,y,s)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);const a=hi(i,j,s),b=hi(i+1,j,s),c=hi(i,j+1,s),d=hi(i+1,j+1,s);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
const BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>v/16-.47),RGB=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255]};
const shade=(pal,v,x,y,k=.9)=>pal[Math.max(0,Math.min(pal.length-1,Math.floor(v*pal.length+BAY[(y&3)*4+(x&3)]*k)))];
const FL=['#f2577a','#ffcf3d','#8c7bf0','#ff8a3c'];
const groundC=mk(W*T,H*T);
{const c=groundC.getContext('2d'),GW=W*T,GH=H*T,im=c.createImageData(GW,GH),px=im.data,at=(x,y)=>x<0||y<0||x>=W||y>=H?0:G[I(x,y)];
const P=a=>a.map(RGB),gr=P(['#62b356','#6fc05d','#7ccb65','#8ad66f','#99e07c']),pa=P(['#dcc182','#e8d198','#f1dfae']),st=P(['#b9b6b4','#c8c5c0','#d6d3cc','#e2dfd8']),wa=P(['#3f86cf','#4c98dc','#5cabe8','#71bdf1']);
const fld=(f,X,Y)=>{const u=(X+.5)/T-.5,v=(Y+.5)/T-.5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;return(f(at(i,j))*(1-a)+f(at(i+1,j))*a)*(1-b)+(f(at(i,j+1))*(1-a)+f(at(i+1,j+1))*a)*b};
const isP=g=>g===1||g===3?1:0,isW=g=>g===2?1:0;
for(let Y=0;Y<GH;Y++)for(let X=0;X<GW;X++){const tx=X>>4,ty=Y>>4;let q;
  let near=0;for(let b=-1;b<=1&&near<3;b++)for(let a=-1;a<=1;a++){const g=at(tx+a,ty+b);if(g===2)near|=2;else if(g===1||g===3)near|=1}
  const wob=near?(vn(X/5,Y/5,3)-.5)*.3:0,fw=near&2?fld(isW,X,Y)+wob:0,fp=near&1?fld(isP,X,Y)+(at(tx,ty)===3?0:wob):0;
  if(fw>.5){const d=1-(((X/T-17.5)/8)**2+((Y/T-30)/5)**2);q=fw<.58?[52,104,164]:fw<.68?[196,232,250]:shade(wa,.95-d*.8+(vn(X/14,Y/5,5)-.5)*.3,X,Y)}
  else if(fw>.34)q=fw>.45?[190,160,104]:[222,202,146];
  else if(fp>.5){if(at(tx,ty)===3){const o=ty%2?8:0,row=Math.floor(Y/8),bx=Math.floor((X+(row%2)*8)/16),mx=(X+(row%2)*8)%16,my=Y%8,R0=Math.hypot(X-752,Y-480);
      const ring=(R0>48&&R0<54)||(R0>76&&R0<79);q=ring?shade(P(['#a5695a','#b87b69','#c98d79']),hi(X>>2,Y>>2,8),X,Y):mx===0||my===7?[160,156,154]:shade(st,.25+hi(bx,row,9)*.55+(my===0||mx===1?.2:0)+(vn(X/3,Y/3,4)-.5)*.15,X,Y,.3)}
    else q=fp<.6?[191,158,98]:shade(pa,.25+vn(X/22,Y/14,6)*.6+(hi(X>>1,Y>>1,7)<.03?-.5:0),X,Y,.6)}
  else if(fp>.4)q=[88,160,78];
  else q=shade(gr,vn(X/85,Y/70,1)*.62+vn(X/26,Y/22,2)*.3+vn(X/6,Y/6,11)*.12,X,Y,.8);
  const k=(Y*GW+X)*4;px[k]=q[0];px[k+1]=q[1];px[k+2]=q[2];px[k+3]=255}
c.putImageData(im,0,0);
const r=rng('decor');for(let y=0;y<H;y++)for(let x=0;x<W;x++){const X=x*T,Y=y*T,g=at(x,y);if(g===4){soil(c,X,Y);continue}
  if(g===2){if(r()<.07&&at(x-1,y)===2&&at(x+1,y)===2){disc(c,'#2f7d4a',X+8,Y+9,5,3);disc(c,'#5fbd5a',X+8,Y+8,4,2);R(c,'#4c98dc',X+8,Y+6,1,3);if(r()<.6){R(c,'#ffd0e2',X+6,Y+5,4,3);R(c,'#ff8fb8',X+7,Y+6,2,1)}}continue}
  if(g!==0)continue;const clump=vn(x/5,y/5,21),e=[[0,1],[0,-1],[1,0],[-1,0]].some(d=>at(x+d[0],y+d[1])===2);
  if(e&&r()<.55){for(let i=0;i<4;i++){R(c,'#3f8d46',X+2+i*3,Y+3+(i%2)*3,1,11);if(i%2)R(c,'#8a5a30',X+2+i*3,Y+3,1,4)}continue}
  for(let i=0;i<2+(clump>.5?2:0);i++){const a=X+1+Math.floor(r()*12),b=Y+3+Math.floor(r()*9);R(c,'#4fa24c',a,b,1,3);R(c,'#4fa24c',a+2,b+1,1,2);R(c,'#b2ec90',a+1,b-1,1,3)}
  if(clump>.62&&r()<.62){const f=FL.concat('#ffffff','#ff9ecb')[Math.floor(vn(x/7,y/7,33)*5.99)];for(const[a,b]of[[3,3],[10,6],[5,11]])if(r()<.75){R(c,'#3f8f3c',X+a,Y+b+2,1,3);R(c,sh(f,-.2),X+a-1,Y+b,3,2);R(c,f,X+a-1,Y+b-1,3,2);R(c,f,X+a,Y+b-2);R(c,'#fff2a8',X+a,Y+b)}}
  else if(clump<.25&&r()<.5){for(let i=0;i<5;i++){R(c,'#3f9448',X+1+i*3,Y+5,2,9);R(c,'#63b957',X+1+i*3,Y+3+(i%2),1,9);R(c,'#a5e283',X+2+i*3,Y+4,1,2)}}
  else if(r()<.022){disc(c,'#6f7686',X+8,Y+10,4,3);disc(c,'#a4abb8',X+7,Y+9,3,2);R(c,'#ccd2dc',X+6,Y+8,2,1)}
  else if(r()<.012){R(c,'#f4e6cf',X+7,Y+9,3,4);disc(c,'#d9483b',X+8,Y+8,3,2);R(c,'#fff',X+7,Y+7);R(c,'#fff',X+10,Y+8)}}}
function soil(c,X,Y,wet){R(c,'#5b3921',X+1,Y+1,14,14);R(c,wet?'#6f4830':'#a06c40',X+2,Y+2,12,12);R(c,wet?'#7f563b':'#b98250',X+2,Y+2,12,1);for(let i=0;i<3;i++){R(c,wet?'#543421':'#7f5230',X+2,Y+5+i*4,12,1);R(c,wet?'#84593e':'#bd8856',X+3+i*3,Y+3+i*4,3,1)}}
const FKC=['#f2577a','#ffcf3d','#8c7bf0','#ff8a3c','#ffffff','#ff9a8a','#4f9df0','#6fdcb4','#4a3b63','#f7b51f','#ff6fae',
  '#e8413c','#ffcf3d','#a98be8','#f6b6d0','#5a7ef0','#4f7fd1','#ff5d3c','#e8ecff','#ff6a1f','#d06fe0','#bfe8ff','#d9483b'];
/* Flower shapes by kind (the same order as FLOWER): '' = five petals. */
const FSH=['','','','','','','','','','','','tulip','sun','spike','','bell','tulip','','glow','','bell','glow','dragon'];
function plant(c,X,Y,st,k){if(st===0){R(c,'#f0dcae',X+5,Y+7,2,2);R(c,'#f0dcae',X+10,Y+9,2,2);return}
  if(st===1){R(c,'#3f8f3c',X+7,Y+7,2,5);R(c,'#6cc254',X+4,Y+6,4,2);R(c,'#a5e283',X+4,Y+6,2,1);R(c,'#6cc254',X+9,Y+5,3,2);return}
  R(c,'#3f8f3c',X+7,Y+3,2,10);R(c,'#6cc254',X+3,Y+8,4,2);R(c,'#a5e283',X+3,Y+8,2,1);R(c,'#6cc254',X+9,Y+6,4,2);if(st===2){R(c,sh(FKC[k],-.2),X+6,Y+1,4,4);R(c,FKC[k],X+6,Y+1,2,3);R(c,'#4aa045',X+6,Y+4,4,1);return}
  const f0=FKC[k],shp=FSH[k]||'',dk=sh(f0,-.22);
  if(shp==='tulip'){R(c,dk,X+5,Y,6,5);R(c,f0,X+5,Y,4,4);R(c,f0,X+5,Y-1);R(c,dk,X+7,Y-2,2,2);R(c,dk,X+10,Y-1);R(c,sh(f0,.3),X+6,Y+1,1,2);return}
  if(shp==='sun'){for(let i=0;i<10;i++){const t=i/10*6.28;disc(c,i%2?'#f2b81f':'#ffcf3d',X+8+Math.round(Math.cos(t)*4),Y+2+Math.round(Math.sin(t)*4),2)}disc(c,'#7b4a22',X+8,Y+2,3);R(c,'#a8703a',X+7,Y+1,2,1);return}
  if(shp==='spike'){for(let j=0;j<6;j++){R(c,j%2?dk:f0,X+6,Y-3+j*2,2,2);R(c,j%2?f0:dk,X+8,Y-2+j*2,2,2)}return}
  if(shp==='bell'){for(const[a,b]of[[4,1],[11,0],[8,-3]]){disc(c,dk,X+a,Y+b+1,2);R(c,f0,X+a-2,Y+b+1,4,2);R(c,'#fff',X+a-1,Y+b+3)}return}
  if(shp==='dragon'){for(const[a,b]of[[0,-5],[5,-2],[4,4],[-4,4],[-5,-2]]){disc(c,sh(f0,-.3),X+8+a,Y+2+b,3);R(c,f0,X+7+a,Y+b,2,4);R(c,'#e8b93a',X+8+a,Y+b-1)}disc(c,'#e8b93a',X+8,Y+2,2);R(c,'#fff3b0',X+7,Y+1,2,1);return}
  const rb=['#ff5d6c','#ffcf3d','#5fd08a','#5aa9f0','#b07bf0'];let fi=0;for(const[a,b]of[[0,-4],[4,-1],[3,3],[-3,3],[-4,-1]]){const f=k===10?rb[fi++]:f0;disc(c,sh(f,-.22),X+8+a,Y+2+b,2);R(c,f,X+7+a,Y+b,2,3)}disc(c,'#f7a520',X+8,Y+2,2);R(c,'#fff3b0',X+7,Y+1,2,1);if(shp==='glow')for(const[a,b]of[[1,-4],[14,-2],[2,5],[15,5]])R(c,'#fffbd0',X+a,Y+b)}
function foliage(c,blobs,pal,sd,x0,y0,w,h){for(let y=0;y<h;y++)for(let x=0;x<w;x++){let z=-1,L=0;for(const[bx,by,br]of blobs){const r=br*(1+(vn((x)/2.6,(y)/2.6,sd)-.5)*.34),dx=x-bx,dy=y-by,q=r*r-dx*dx-dy*dy;if(q>0){const zz=Math.sqrt(q)+by*.15;if(zz>z){z=zz;L=(-.45*dx-.75*dy)/r+Math.sqrt(q)/r*.35}}}
  if(z>=0)R(c,shade(pal,.36+L*.42+(vn(x/1.9,y/1.9,sd+5)-.5)*.5-(y/h)*.12,x,y,.5),x0+x,y0+y)}}
const LEAF=[['#1f6644','#2f8649','#48a750','#73c65c','#abe37b'],['#a83e6c','#d3608f','#ee8bb0','#fab3cc','#ffdce8'],['#a34a1f','#cf6f28','#e99a35','#f7c152','#ffe58c']],PINE=['#174c40','#22664d','#33855a','#52a56a','#85c97f'];
const trunk=(c,x,y,w,h)=>{R(c,'#6b4429',x,y,w,h);R(c,'#8f6039',x+1,y,2,h);R(c,'#4b2e1b',x+w-3,y,3,h);R(c,'#4b2e1b',x-2,y+h-2,w+4,2)};
function conifer(c,cx,y0,h,hw,sd){const n=4;for(let i=0;i<n;i++){const a=y0+i*h*.2,b=a+h*.38,w0=hw*(.32+i*.22);for(let y=Math.floor(a);y<b;y++){const u=(y-a)/(b-a),w=w0*(.12+u)+(vn(y/1.5,i*9,sd)-.5)*3;for(let x=-Math.floor(w);x<=w;x++){if(u>.8&&vn((x+40)/2,i*5,sd+2)<(u-.8)*3.4)continue;R(c,shade(PINE,.62-x/w*.24-u*.42+(vn((x+50)/2,y/2,sd+4)-.5)*.35,x+64,y,.5),cx+x,y)}}}}
const big=[[20,13,12],[10,23,9],[31,23,9],[20,27,12],[13,15,7],[28,14,7]];
const treeC=[0,1,2,3].map(k=>{const v=mk(44,56),c=v.getContext('2d');trunk(c,18,42,8,11);if(k===1)conifer(c,22,1,44,17,7);else foliage(c,big,LEAF[k===2?1:k===3?2:0],k*7+3,1,3,42,42);outline(c,k===2?'#6e2949':k===3?'#6b3215':'#153f35');return v});

const ROOF=['#d9574a','#4f7fd1','#4fa564','#e39a3b','#8a63bd','#4c566e','#d9769e','#3c9c9a','#8c5c3c','#e9e4d8','#2f3a63','#a3c644'],WALL=['#fdf3d8','#ffffff','#f7d9c4','#d8e9f5','#dff0d3','#e8dcf2','#c99a6b','#f6e39a','#f3b9b0','#b7c3d4','#8fb8a8','#9b8a80'],DOOR=['#8a5230','#c23f37','#3f62b8','#3f8a52','#ecc04a','#3a3f55','#d9769e','#f3efe4'],TRIM=['#ffffff','#8a5a30','#3a3f55','#d9574a','#4f7fd1','#4fa564','#ecc04a','#e8a0bd'];
const PART={
 style:{n:'Roof shape',p:1800,o:['Basic','Gable','Dome','Pagoda','Modern','Castle','Mushroom','Crystal','Golden','Dragon']}, // the last 3: exclusive (LOYALTY)
 top:{n:'On the roof',p:1000,o:['Chimney','Wind vane','Flag','Satellite dish','Gold star','Roof cat']},
 mat:{n:'Wall material',p:1500,o:['Wood boards','Brick','Stone','Logs','Timber frame']},
 win:{n:'Windows',p:1200,o:['Basic','Round','Arched','Shoji','Wide glass']},
 dst:{n:'Door style',p:1200,o:['Basic','Arched','Glass','Noren curtain','Double door']},
 light:{n:'Lights',p:1400,o:['None','Party lights','Paper lanterns','Icicle lights']},
 fence:{n:'Fence',p:1300,o:['None','Picket','Hedge','Stone wall','Bamboo']},
 path:{n:'Garden path',p:1000,o:['Dirt','Stone slabs','Brick','Stepping stones','Wood deck']},
 yard:{n:'Yard decoration 1',p:1300,o:['None','Flowers','Bird bath','Bike','Snowman','Lantern','Topiary','Gnome','Windmill','Cactus','Sunflowers','Dog house','Fountain','Mailbox']}};
PART.yard2={n:'Yard decoration 2',p:1300,o:PART.yard.o};
const basicHouse=()=>({roof:0,wall:0,door:0,trim:0,style:0,top:0,mat:0,win:0,dst:0,light:0,fence:0,path:0,yard:0,yard2:0});
const YB=96,hCache=new Map(),TOPY=[8,8,8,2,8,2,6,2,2,9];
/* The exclusive roofs (LOYALTY), each a shape no other roof has; the roof colour doesn't change them.
   7 Crystal: ice crystal spires on a frosted base. 8 Golden: an onion-dome palace with jewels.
   9 Dragon: red scale tiles with upturned eaves and a gold dragon lying along the ridge, breathing fire. */
function xRoof(c,s){
  if(s===7){const L='#f2fbff',M='#a9dcf5',D='#69abd6',E='#4a86b8';
    for(let y=38;y<53;y++)for(let x=4;x<92;x++){const u=(x-4)/88;R(c,y<40?'#ffffff':y>50?'#8fa3b8':sh('#cbd8e6',u<.3?.12:u>.75?-.14:(x+y)%7===0?.1:0),x,y)}
    for(let x=6;x<91;x+=5)R(c,'#dff3ff',x,53,1,2+x%3);
    const sp=(cx,top,hw,bot)=>{for(let y=top;y<bot;y++){const w=Math.min(hw,Math.floor((y-top)/1.3));for(let x=-w;x<=w;x++)R(c,x<-w/3?L:x>w/3?D:M,cx+x,y);if(w>2){R(c,E,cx+Math.round(w/3),y);R(c,'#ffffff',cx-Math.round(w/3),y)}}R(c,'#ffffff',cx,top,1,3)};
    sp(35,10,5,40);sp(61,10,5,40);sp(20,18,7,44);sp(76,18,7,44);sp(48,0,11,46);
    for(const[x,y]of[[44,16],[52,26],[18,30],[78,28],[30,40],[66,42]])R(c,'#ffffff',x,y);R(c,'#ffffff',60,3,1,5);R(c,'#ffffff',58,5,5,1);R(c,'#ffffff',12,10,1,3);R(c,'#ffffff',11,11,3,1);return}
  if(s===8){const G='#f2c230',GL='#ffe680',GD='#b8860b',CR='#fff3d6';
    const onion=(cx,top,bot,mw)=>{for(let y=top;y<bot;y++){const v=(y-top)/(bot-top),w=Math.round(Math.max(v>.7?mw*.55:0,mw*Math.sin(Math.PI*Math.pow(v,.8))));for(let x=-w;x<=w;x++){const u=w?x/w:0;let col=u<-.45?GL:u>.4?GD:G;if(w>4&&(x+60)%6===0)col=sh(col,-.14);R(c,col,cx+x,y)}}R(c,GD,cx,top-5,1,6);disc(c,GL,cx,top-6,2);R(c,'#fff',cx-1,top-7)};
    const drum=(x0,x1,y0)=>{R(c,CR,x0,y0,x1-x0,44-y0);R(c,'#e6d6b4',x1-3,y0,3,44-y0);for(let x=x0+3;x<x1-4;x+=7){disc(c,INK,x+2,y0+4,2);R(c,INK,x,y0+4,5,5);R(c,'#7cc0e8',x+1,y0+4,3,4)}};
    drum(11,26,32);drum(70,85,32);drum(33,63,33);onion(18,20,34,9);onion(78,20,34,9);onion(48,7,36,20);
    for(let x=30;x<67;x+=4)R(c,x%8?'#d9483b':'#3f62b8',x,32,2,2);
    R(c,GD,3,44,90,9);R(c,G,3,44,90,2);R(c,GL,3,44,90,1);for(let x=8;x<92;x+=8){disc(c,(x/8)%2?'#d9483b':'#3f62b8',x,48,2);R(c,'#fff',x-1,47)}return}
  // 9: dragon
  for(let y=14;y<50;y++){const t=(y-14)/35,q=Math.round(26+20*t*t);for(let x=48-q;x<48+q;x++){const row=y>>2,xo=(x+(row%2)*3)%6,yy=y%4;R(c,yy===3||((xo===0||xo===5)&&yy>=2)?'#5e1212':yy===0?'#d9483b':'#a82828',x,y)}}
  R(c,'#e8b93a',1,49,94,2);R(c,'#b8862a',1,51,94,1);
  for(const f of[0,1]){const X=i=>f?95-i:i;for(let i=0;i<5;i++)R(c,'#a82828',X(i),44+i,1,6-i);R(c,'#e8b93a',X(0),43);R(c,'#e8b93a',X(1),42);disc(c,'#e8b93a',f?95:1,41,1)}
  // the dragon: body waving along the ridge, the head raised on the left, the tail curling up on the right
  for(let x=22;x<76;x++){const y=11+Math.round(Math.sin((x-22)/5)*2);R(c,'#b8862a',x,y+1,1,3);R(c,'#e8b93a',x,y-1,1,3);if(x%3===0)R(c,'#fff2a8',x,y);if(x%4===0)R(c,'#d9483b',x,y-3,1,2)}
  for(let i=0;i<11;i++){const x=75+i,y=11-Math.round(i*i/12);R(c,'#e8b93a',x,y-1,2,3);R(c,'#b8862a',x,y+2)}R(c,'#ff8a2e',84,0,3,3);R(c,'#ffd04a',85,1);
  disc(c,'#e8b93a',18,9,5,4);R(c,'#e8b93a',9,8,7,4);R(c,'#b8862a',10,12,7,2);R(c,'#5e1212',9,11,6,1);R(c,'#fff',10,11);R(c,'#fff',13,11);R(c,INK,9,8);
  R(c,'#ff3b2e',16,7,2,1);R(c,'#fff2a8',16,6);R(c,'#fff2d0',19,2,1,4);R(c,'#fff2d0',20,1,1,2);R(c,'#fff2d0',22,3,1,4);R(c,'#fff2d0',23,2,1,2);R(c,'#d9483b',21,6,4,3);R(c,'#e8b93a',5,9,4,1);
  R(c,'#ff8a2e',4,11,5,2);R(c,'#ffd04a',2,11,3,1);R(c,'#fff2a8',0,11,2,1)}
function wallAt(k,w,x,y){let v=0;if(k===0){const m=(y+1)%5;v=m===0?-.17:m===1?.1:0}
  else if(k===1){const row=Math.floor(y/4),X=x+(row%2)*4;v=y%4===3||X%8===7?.2:-.16-hi(Math.floor(X/8),row,3)*.16}
  else if(k===2){const row=Math.floor(y/7),X=x+hi(row,1,4)*12|0,b=X%12;v=y%7===6||b===11?-.38:(y%7===0||b===0?.12:-.05)-hi(Math.floor(X/12),row,6)*.17}
  else if(k===3){const m=y%7;v=[-.02,.12,.05,-.08,-.17,-.27,-.45][m]+(hi(x>>3,Math.floor(y/7),2)-.5)*.08}
  return v}
function houseC(h){h=Object.assign(basicHouse(),h);const key=['roof','wall','door','trim','style','top','mat','win','dst','light'].map(k=>h[k]).join();if(hCache.has(key))return hCache.get(key);
  const v=mk(96,100),c=v.getContext('2d'),rf=ROOF[h.roof],w=WALL[h.wall],d=DOOR[h.door],tr=TRIM[h.trim],s=h.style,wood='#6d4a30';
  const wl=(x0,y0,x1,y1,sd)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let q=wallAt(h.mat,w,x,y);if(y<y0+(sd||0))q-=.26;if(x>x1-9)q-=.07;R(c,q?sh(w,q):w,x,y)}
    if(h.mat===4){R(c,wood,x0,y0+(sd||0),2,y1-y0);R(c,wood,x1-2,y0+(sd||0),2,y1-y0);if(x1-x0>30){R(c,wood,x0,y0+20,x1-x0,2);for(let i=0;i<14;i++){R(c,wood,x0+3+i,y0+22+i,2,1);R(c,wood,x1-5-i,y0+22+i,2,1)}}}};
  const rp=(x0,x1,y,yy)=>{const row=Math.floor(yy/6),m=yy%6;for(let x=x0;x<x1;x++){const X=x+(row%2)*4,b=Math.floor(X/8);let q=(hi(b,row,12)-.5)*.16;if(m===5)q-=.3;else if(m===0)q+=.2;if(X%8===7&&m<5)q-=.2;const u=(x-x0)/(x1-x0);q+=u<.16?.1:u>.76?-.16:0;if(yy<3)q+=.14;R(c,sh(rf,q),x,y)}};
  // chimney sits behind the roof
  if(h.top===0){const y=s===4?20:4;for(let j=0;j<30;j++)for(let i=0;i<10;i++)R(c,(j%4===3||(i+(j>>2)%2*3)%6===5)?'#cbb0a0':i>6?'#8d5f4e':'#ad7763',68+i,y+j);R(c,'#d9c4b4',66,y-2,14,3);R(c,'#8d7a6c',66,y+1,14,1)}
  wl(10,48,86,92,h.mat===4?5:8);
  R(c,'#77747f',9,90,78,6);for(let i=0;i<10;i++){R(c,i%2?'#a3a0ab':'#918e9a',10+i*8,91,7,4);R(c,'#bab7c1',10+i*8,91,7,1)}
  const tri=[];
  if(s>=7)xRoof(c,s);
  else if(s===4){for(let y=16;y<36;y++)for(let x=26;x<82;x++)R(c,sh(w,wallAt(h.mat,w,x,y)-(y<20?.18:0)),x,y);R(c,rf,22,10,64,6);R(c,sh(rf,.25),22,10,64,1);R(c,sh(rf,-.3),22,15,64,1);R(c,INK,36,21,36,11);R(c,'#9ad4f2',37,22,34,9);for(let i=0;i<6;i++)R(c,'#d2effc',39+i*2,30-i,3,1);R(c,INK,54,22,1,9);R(c,rf,3,36,90,14);R(c,sh(rf,.25),3,36,90,2);R(c,sh(rf,-.14),68,38,25,11);R(c,sh(rf,-.32),3,48,90,2);R(c,'#cfe9f5',8,33,12,2);R(c,'#cfe9f5',84,33,6,2)}
  else if(s===5){wl(8,34,88,50);for(let i=0;i<7;i++){const x=6+i*12;for(let y=26;y<36;y++)for(let a=0;a<8;a++)R(c,sh(w,wallAt(h.mat,w,x+a,y)),x+a,y);R(c,rf,x-1,24,10,3);R(c,sh(rf,.25),x-1,24,10,1)}R(c,rf,6,36,84,3);R(c,sh(rf,-.25),6,38,84,1);wl(37,22,59,50);for(let y=0;y<22;y++){const q=Math.round(1+y*.68);rp(48-q,48+q,2+y,y)}R(c,INK,45,29,6,12);R(c,'#9ad4f2',46,30,4,10)}
  else for(let y=0;y<46;y++){const t=y/45;let q;
    if(s===3){if(y<19){const u=y/18;q=8+20*u*u+(y>16?3:0);rp(Math.round(48-q),Math.round(48+q),4+y,y)}else if(y<25){for(let x=26;x<70;x++)R(c,x%6===1?wood:sh(w,-.1),x,4+y)}else{const u=(y-25)/20;q=20+24*u*u+(y>42?3:0);rp(Math.round(48-q),Math.round(48+q),6+y,y)}continue}
    q=s===0?28+17*t:s===1?5+40*Math.min(1,t*1.04):s===2?45*Math.sqrt(1-(1-t)*(1-t)):47*Math.sqrt(1-(1-t)**2.4);const a=Math.round(48-q),b=Math.round(48+q);
    if(s===1&&y>14&&y<44){rp(a,a+12,6+y,y);rp(b-12,b,6+y,y);for(let x=a+12;x<b-12;x++)R(c,sh(w,wallAt(h.mat,w,x,6+y)-(x<a+15||x>b-16?.2:0)),x,6+y)}
    else if(s===6){for(let x=a;x<b;x++){const u=(x-a)/(b-a);R(c,sh(rf,(u<.2?.16:u>.78?-.18:0)+(y<5?.2:0)-(y>41?.25:0)+(BAY[(y&3)*4+(x&3)])*.05),x,6+y)}}
    else rp(a,b,6+y,y)}
  if(s===3){for(const x of[1,91]){R(c,rf,x,45,4,4);R(c,sh(rf,.2),x,44,3,1)}for(const x of[17,75]){R(c,rf,x,18,4,3)}}
  if(s===6)for(const[x,y,q]of[[30,24,5],[52,17,6],[70,31,5],[42,39,4],[18,40,3],[62,43,3]]){disc(c,'#e9ddd2',x+1,y+1,q,Math.round(q*.8));disc(c,'#fffaf2',x,y,q,Math.round(q*.8))}
  if(s===1){disc(c,INK,48,36,6);disc(c,tr,48,36,5);disc(c,'#9ad4f2',48,36,4);disc(c,'#d2effc',47,34,1);R(c,tr,48,32,1,9);R(c,tr,44,36,9,1)}
  if(s<4||s===6){R(c,tr,3,52,90,2);R(c,sh(tr,-.25),3,54,90,1)}R(c,'rgba(40,30,60,.28)',10,55,76,4);
  // windows
  for(const x of[26,70]){const g=(X,Y,W0,H0)=>{R(c,'#7cc0e8',X,Y,W0,H0);for(let i=0;i<Math.min(W0,H0)-1;i++)R(c,'#c9ecfb',X+i,Y+H0-2-i,2,1);R(c,'#5a9fd0',X,Y,W0,1)};
    if(h.win===1){disc(c,INK,x,69,9);disc(c,tr,x,69,8);disc(c,'#7cc0e8',x,69,6);disc(c,'#c9ecfb',x-2,67,2);R(c,tr,x,63,1,13);R(c,tr,x-6,69,13,1)}
    else if(h.win===2){disc(c,INK,x,66,8);R(c,INK,x-8,66,17,13);disc(c,tr,x,66,7);R(c,tr,x-7,66,15,12);disc(c,'#7cc0e8',x,66,5);g(x-5,66,11,10);R(c,tr,x,60,1,17);R(c,tr,x-5,68,11,1)}
    else if(h.win===3){R(c,INK,x-11,60,23,19);R(c,wood,x-10,61,21,17);R(c,'#fff6df',x-9,62,19,15);for(let i=0;i<4;i++)R(c,wood,x-5+i*5,62,1,15);R(c,wood,x-9,66,19,1);R(c,wood,x-9,71,19,1)}
    else if(h.win===4){R(c,INK,x-12,60,25,20);R(c,tr,x-11,61,23,18);g(x-10,62,21,16);R(c,tr,x,62,1,16)}
    else{R(c,INK,x-9,61,19,17);R(c,tr,x-8,62,17,15);g(x-7,63,15,13);R(c,'#fff',x-7,63,3,7);R(c,'#fff',x+5,63,3,7);R(c,'#e6e9f5',x-5,63,1,5);R(c,'#e6e9f5',x+5,63,1,5);R(c,tr,x,63,1,13);R(c,tr,x-7,69,15,1)}
    if(h.win<3){R(c,sh(d,-.1),x-9,80,19,4);R(c,sh(d,.15),x-9,80,19,1);for(let i=0;i<5;i++){R(c,'#4aa045',x-8+i*4,78,3,2);R(c,FL[(i+(x>50?2:0))%4],x-8+i*4,76,2,3)}}}
  // door
  const dx=40;if(h.dst===1){disc(c,INK,48,75,9);R(c,INK,39,75,19,17);disc(c,tr,48,75,8);R(c,tr,40,75,17,17);disc(c,d,48,76,6);R(c,d,42,76,13,16);for(let i=0;i<3;i++)R(c,sh(d,-.2),45+i*3,71,1,21);R(c,'#ffe07a',52,83,2,2)}
  else if(h.dst===2){R(c,INK,38,65,21,27);R(c,d,39,66,19,26);R(c,'#9ad4f2',42,69,13,20);for(let i=0;i<9;i++)R(c,'#d8f2fd',44+i,84-i,2,1);R(c,'#ffe07a',54,79,2,4)}
  else if(h.dst===3){R(c,INK,36,65,25,27);R(c,wood,37,66,23,26);R(c,'#fff6df',39,68,19,24);for(let i=0;i<3;i++)R(c,wood,43+i*5,68,1,24);for(let i=0;i<3;i++){R(c,d,38+i*7,66,6,10);R(c,sh(d,.2),38+i*7,66,6,1);R(c,'#fff',40+i*7,70,2,2)}}
  else if(h.dst===4){R(c,INK,36,65,25,27);R(c,tr,37,66,23,26);R(c,d,39,68,19,24);R(c,INK,48,68,1,24);for(const x of[41,51]){R(c,sh(d,-.2),x,71,5,7);R(c,sh(d,.15),x,71,5,1);R(c,sh(d,-.2),x,81,5,8);}R(c,'#ffe07a',46,80,1,3);R(c,'#ffe07a',50,80,1,3)}
  else{R(c,INK,38,65,20,27);R(c,tr,39,66,18,26);R(c,d,41,68,14,24);R(c,sh(d,.2),41,68,14,1);for(const y of[71,81]){R(c,sh(d,-.22),43,y,10,7);R(c,sh(d,.12),43,y+6,10,1)}R(c,'#ffe07a',52,79,2,2)}
  R(c,'#dedad2',35,92,26,4);R(c,'#f3f0ea',35,92,26,1);R(c,'#a8a49c',35,95,26,1);
  // roof topper
  const ty=TOPY[s],mx=s===4?54:48;if(h.top===1){R(c,'#3a3f55',mx,ty-8,1,12);R(c,'#3a3f55',mx-5,ty-3,11,1);R(c,'#d9a43b',mx-3,ty-8,7,3);R(c,'#d9a43b',mx-4,ty-7,2,3);R(c,'#d9483b',mx+3,ty-8,2,2)}
  if(h.top===2){R(c,'#6b7185',mx,ty-8,2,13);R(c,tr==='#ffffff'?'#d9483b':tr,mx+2,ty-8,11,7);R(c,'#fff',mx+2,ty-5,11,2)}
  if(h.top===3){R(c,'#6b7185',mx+14,ty,2,9);disc(c,'#c9cedb',mx+14,ty-2,6,5);disc(c,'#eef1f7',mx+13,ty-3,4,3);R(c,'#d9483b',mx+12,ty-5,2,2)}
  if(h.top===4){starAt(c,mx,Math.max(1,ty-8))}
  if(h.top===5){const x=mx-12,y=ty+(s===0?2:s===4?-2:6);R(c,'#ee9a48',x,y-5,10,6);R(c,'#ee9a48',x-3,y-8,6,6);R(c,'#ee9a48',x-3,y-10,2,2);R(c,'#ee9a48',x+1,y-10,2,2);R(c,'#ee9a48',x+9,y-9,2,7);R(c,'#b8662a',x+4,y-5,1,4);R(c,'#b8662a',x+7,y-5,1,4);R(c,INK,x-2,y-6);R(c,INK,x+1,y-6)}
  outline(c);
  if(h.light===1){R(c,'#3a3f55',8,57,80,1);for(let i=0;i<14;i++){R(c,FL[i%4],10+i*6,58,3,3);R(c,'#fff',10+i*6,58)}}
  if(h.light===2)for(const x of[12,36,60,84]){R(c,INK,x,55,1,3);disc(c,'#8f2420',x,61,4);disc(c,'#e8574a',x,61,3);R(c,'#ff9a80',x-2,59,1,4);R(c,'#ecc04a',x-1,65,3,2)}
  if(h.light===3)for(let i=0;i<26;i++){const l=3+(i*7)%5;R(c,'#cfeaff',10+i*3,55,1,l);R(c,'#fff',10+i*3,55+l-1)}
  if(hCache.size>300)hCache.clear();hCache.set(key,v);return v}
const YARD=PART.yard.o,yardC=YARD.map((n,i)=>{const v=mk(24,34),c=v.getContext('2d');c.translate(2,6);
  if(i===1){R(c,'#b8693c',4,19,12,7);R(c,'#d98a56',4,19,12,2);R(c,'#8e4d29',4,24,12,2);for(let j=0;j<4;j++){R(c,'#3f8f3c',5+j*3,14,1,6);disc(c,sh(FL[j],-.15),5+j*3,12+j%2*2,2);R(c,FL[j],4+j*3,11+j%2*2,2,2)}}
  if(i===2){R(c,'#8d919c',8,16,4,10);R(c,'#b9bdc8',8,16,2,10);R(c,'#c6cad3',3,12,14,4);R(c,'#6bbcf0',5,12,10,2);R(c,'#ec7c4e',11,8,4,4);R(c,'#ffcf3d',15,9,2,1)}
  if(i===3){for(const x of[5,14]){disc(c,'#3a3f55',x,21,4);disc(c,'#cfd3dc',x,21,2)}R(c,'#d9483b',5,15,9,2);R(c,'#d9483b',12,11,2,9);R(c,'#3a3f55',3,13,5,2);R(c,'#3a3f55',11,10,5,1)}
  if(i===4){disc(c,'#c9d8ea',10,20,6);disc(c,'#fff',9,19,5);disc(c,'#fff',10,11,5);R(c,INK,8,9);R(c,INK,12,9);R(c,'#ee8432',10,11,3,1);R(c,'#d9483b',6,14,9,2);R(c,'#3a3f55',6,4,9,2);R(c,'#3a3f55',7,1,7,4)}
  if(i===5){R(c,'#8d919c',7,22,6,4);R(c,'#8d919c',9,16,2,7);R(c,'#b9bdc8',4,8,12,2);R(c,'#ffe28a',6,10,8,6);R(c,'#8d919c',6,5,8,3);R(c,'#8d919c',5,16,10,1)}
  if(i===6){R(c,'#b8693c',6,21,8,5);R(c,'#7b5232',9,17,2,5);foliage(c,[[7,14,6],[7,5,4]],LEAF[0],4,3,0,15,20)}
  if(i===7){R(c,'#3f62b8',6,17,8,7);R(c,'#8a5230',6,24,3,2);R(c,'#8a5230',11,24,3,2);R(c,'#f6c9a0',6,11,8,4);R(c,'#fff',5,14,10,5);R(c,'#fff',7,19,6,2);for(let j=0;j<9;j++)R(c,'#d9483b',10-Math.ceil(j/2),3+j,j+1,1);R(c,INK,8,12);R(c,INK,11,12)}
  if(i===8){for(let j=0;j<14;j++)R(c,j%4===3?'#b9b2a4':'#efe7d6',8-(j>>2),12+j,5+(j>>2)*2,1);R(c,'#8a5230',9,20,3,6);R(c,'#d9574a',7,9,7,4);for(let j=0;j<8;j++){R(c,'#fff',10+j,10-j,2,2);R(c,'#fff',9-j,11+j,2,2);R(c,'#dfe3ee',10+j,12+j,2,2);R(c,'#dfe3ee',9-j,9-j,2,2)}}
  if(i===9){R(c,'#b8693c',5,21,10,5);R(c,'#3f9a57',7,6,6,15);R(c,'#6cc27c',8,6,1,15);R(c,'#3f9a57',2,11,3,6);R(c,'#3f9a57',4,15,4,2);R(c,'#3f9a57',15,8,3,6);R(c,'#3f9a57',12,12,4,2);R(c,'#f2577a',8,4,4,2)}
  if(i===10)for(const[x,y]of[[5,8],[14,11],[9,3]]){R(c,'#3f8f3c',x,y+3,2,23-y);R(c,'#6cc254',x+2,y+9,3,2);disc(c,'#f7b520',x,y,4);disc(c,'#ffd84a',x-1,y-1,2);disc(c,'#7b4a24',x,y,2)}
  if(i===11){R(c,'#c98a4b',3,13,14,13);R(c,'#a86f3f',12,13,5,13);for(let j=0;j<8;j++)R(c,j%3===2?'#a93a30':'#d9574a',9-j-2,5+j,j*2+6,1);R(c,'#3a2618',6,17,6,9);R(c,'#e8c9a0',7,20,4,4);R(c,INK,8,21);R(c,INK,10,21)}
  if(i===12){disc(c,'#8b91a1',10,22,9,4);disc(c,'#69b8f0',10,20,7,3);R(c,'#b9bdc8',8,9,4,12);disc(c,'#c6cad3',10,10,5,2);disc(c,'#a9dcfa',10,7,3,2);R(c,'#e3f6ff',9,5,2,3)}
  if(i===13){R(c,'#8a5a30',8,16,3,10);R(c,'#4f7fd1',3,8,14,9);R(c,'#7ba2e6',3,8,14,2);R(c,'#fff',5,11,5,4);R(c,'#d9483b',17,6,2,6)}
  if(i)outline(c);return v});
const fenceC=(k,tr)=>{const key='f'+k+tr;if(hCache.has(key))return hCache.get(key);const v=mk(34,20),c=v.getContext('2d'),t=TRIM[tr];
  if(k===1){R(c,sh(t,-.18),1,9,32,2);R(c,sh(t,-.18),1,14,32,2);for(let i=0;i<8;i++){R(c,t,1+i*4,6,3,12);R(c,t,2+i*4,5,1,1);R(c,sh(t,-.15),3+i*4,6,1,12)}}
  if(k===2)foliage(c,[[4,8,6],[11,7,6],[18,8,6],[25,7,6],[30,8,5]],LEAF[0],9,0,4,34,15);
  if(k===3)for(let j=0;j<3;j++)for(let i=0;i<5;i++){const x=i*7-(j%2)*3;R(c,sh('#a3a7b4',(hi(i,j,3)-.5)*.35),Math.max(1,x+1),6+j*4,Math.min(6,32-x),3);R(c,'#cdd1db',Math.max(1,x+1),6+j*4,Math.min(6,32-x),1)}
  if(k===4){for(let i=0;i<11;i++){R(c,'#8fae4d',1+i*3,4+(i%3),2,14-(i%3));R(c,'#c4d97c',1+i*3,4+(i%3),1,14-(i%3));R(c,'#6b8636',1+i*3,10,2,1)}R(c,'#7b5232',1,8,32,1);R(c,'#7b5232',1,14,32,1)}
  outline(c);hCache.set(key,v);return v};
const pathC=PART.path.o.map((n,k)=>{const v=mk(16,32),c=v.getContext('2d');
  if(k===1){R(c,'#8f8c90',0,0,16,32);for(let j=0;j<4;j++){const a=j%2?6:9;R(c,'#cfccc8',1,j*8+1,a-1,6);R(c,'#e4e1dc',1,j*8+1,a-1,1);R(c,'#c2bfbc',a+1,j*8+1,14-a,6);R(c,'#dcd9d4',a+1,j*8+1,14-a,1)}}
  if(k===2){R(c,'#d8b9a4',0,0,16,32);for(let j=0;j<8;j++)for(let i=-1;i<3;i++){const x=i*8+(j%2)*4;R(c,sh('#bd6350',(hi(i+2,j,5)-.5)*.3),x,j*4,7,3)}}
  if(k===3)for(let j=0;j<4;j++){disc(c,'#7e8391',8+(j%2?2:-2),4+j*8+1,5,3);disc(c,'#c3c7d1',8+(j%2?2:-2),4+j*8,5,3);R(c,'#e1e4ea',5+(j%2?2:-2),2+j*8,4,1)}
  if(k===4){R(c,'#6d4a30',0,0,16,32);for(let j=0;j<8;j++){R(c,sh('#c08a55',(hi(j,1,5)-.5)*.2),0,j*4,16,3);R(c,'#dcab74',0,j*4,16,1);R(c,'#6d4a30',2,j*4+1);R(c,'#6d4a30',13,j*4+1)}}
  return v});
const starAt=(c,x,y)=>{const g='#ffd84a';[1,1,3,3,11,9,7,5,7,7,5].forEach((w,i)=>{const q=w>>1;if(i>7){R(c,g,x-q,y+i,2+(10-i),1);R(c,g,x+q-1-(10-i),y+i,2+(10-i),1)}else R(c,g,x-q,y+i,w,1)});R(c,'#fff3b0',x,y+2,1,3)};
const simple=(w,h,f)=>{const v=mk(w,h),c=v.getContext('2d');f(c);outline(c);return v};
const benchC=simple(34,20,c=>{R(c,'#b97b45',2,3,30,4);R(c,'#e0aa6e',2,3,30,1);R(c,'#8f5a30',2,7,30,1);R(c,'#b97b45',2,9,30,5);R(c,'#e0aa6e',2,9,30,2);R(c,'#59606f',4,7,2,11);R(c,'#59606f',28,7,2,11)}),
lampC=simple(14,38,c=>{R(c,'#4a5068',6,10,2,26);R(c,'#7a819c',6,10,1,26);R(c,'#4a5068',4,33,6,3);R(c,'#ffeeb0',4,4,6,7);R(c,'#fffbe6',5,5,2,4);R(c,'#4a5068',3,2,8,2);R(c,'#4a5068',5,1,4,1)}),
boardC=simple(36,32,c=>{R(c,'#7b5232',4,8,3,22);R(c,'#7b5232',29,8,3,22);R(c,'#a86f3f',2,4,32,17);R(c,'#e9cf9a',4,6,28,13);R(c,'#fff',7,8,8,9);for(let i=0;i<3;i++)R(c,'#a7b0cc',8,10+i*2,6,1);R(c,'#cfe0ff',18,8,6,6);R(c,'#ffd9d0',26,10,5,7);R(c,'#d9483b',10,7,2,1);R(c,'#d9483b',20,7,2,1);for(let i=0;i<34;i+=4)R(c,i%8?'#d9574a':'#e9786c',1+i,1,4,3)}),
ftnC=simple(40,44,c=>{disc(c,'#8b91a1',20,32,18,10);disc(c,'#c3c7d1',20,30,18,9);disc(c,'#4c98dc',20,30,15,7);disc(c,'#71bdf1',19,29,12,5);R(c,'#c3c7d1',17,14,6,17);R(c,'#e4e6ec',17,14,2,17);R(c,'#9298a8',21,14,2,17);disc(c,'#c3c7d1',20,14,9,3);disc(c,'#8fd0fa',20,13,7,2)}),
xmasC=(()=>{const v=mk(48,78),c=v.getContext('2d');trunk(c,20,62,8,13);conifer(c,24,8,60,20,13);outline(c,'#123a33');starAt(c,24,0);return v})(),
signC=simple(16,18,c=>{R(c,'#7b5232',7,8,2,9);R(c,'#d9a866',1,2,14,8);R(c,'#f0c98c',1,2,14,1);R(c,'#8a5f34',3,4,10,1);R(c,'#8a5f34',3,7,8,1)});
const DEC=new Date().getMonth()===11;

/* ===== WEATHER =====
   One weather a day for the whole village, worked out from the date alone, so every PC shows the same sky and
   nothing is saved. Rain waters every garden and the village flower beds, and rare fish bite more often. Wind blows
   petals around; only sunny days have butterflies. Add #wx=rain (sun, cloud, wind) to the page address to try one. */
const dayKey=(t=now())=>{const d=new Date(t);return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const WX={sun:['Sunny','☀️','A lovely day. The butterflies are out.'],cloud:['Cloudy','☁️','Grey skies, but a fine day for chores.'],rain:['Rainy','🌧️','The rain waters every garden for you, and rare fish bite more often.'],wind:['Windy','🍃','Petals and leaves are blowing all over the village.']};
const WXL={sun:['Nice weather today','So sunny!'],cloud:['Looks like rain later','Cloudy today'],rain:['Good day for fishing','My garden loves the rain','Stay dry!'],wind:['So windy today!','Hold on to your hat!']};
let wxK='',wxV='sun';
function weather(t=now()){const h=/wx=(\w+)/.exec(location.hash);if(h&&WX[h[1]])return h[1];const k=dayKey(t);if(k!==wxK){wxK=k;const q=rng('wx'+k)();wxV=q<.5?'sun':q<.7?'cloud':q<.86?'rain':'wind'}return wxV}

/* ===== FESTIVALS =====
   Decorations by date: December has falling snow, the Christmas tree and parol lanterns on the lamps; New Year's Eve
   and Day add fireworks at night; Valentine's week has falling hearts; the last week of October has jack-o'-lanterns.
   Add #fest=newyear (xmas, valentine, halloween) to the page address to try one. */
function fest(t=now()){const h=/fest=(\w+)/.exec(location.hash);if(h)return h[1];const d=new Date(t),m=d.getMonth()+1,n=d.getDate();return(m===12&&n===31)||(m===1&&n===1)?'newyear':m===12?'xmas':m===2&&n>=8&&n<=14?'valentine':m===10&&n>=25?'halloween':''}
const FESTN={xmas:'Merry Christmas from Sankyo Village! 🎄',newyear:'Happy New Year! Look up at night for fireworks. 🎆',valentine:'Happy Valentine’s week! 💕',halloween:'Happy Halloween! 🎃'};
const FESTL={xmas:['Merry Christmas!','Maligayang Pasko!','Look at the parols!'],newyear:['Happy New Year!','Fireworks tonight!'],valentine:['Happy Valentine’s!','Love is in the air'],halloween:['Boo!','Happy Halloween!']};
const xmasOn=t=>DEC||['xmas','newyear'].includes(fest(t));
const parolC=simple(13,18,c=>{starAt(c,6,0);R(c,'#d9483b',5,4,3,3);R(c,'#ff9a80',5,4,1,1);for(const[x,col]of[[3,'#d9483b'],[6,'#3f7fd6'],[9,'#4fa564']])R(c,col,x,11,1,6)}),
pumpC=simple(14,12,c=>{disc(c,'#d9661f',7,7,6,4);disc(c,'#f08a32',6,6,4,3);R(c,'#b8501a',7,3,1,8);R(c,'#4f7a2a',6,0,2,3);R(c,'#2b1a10',4,6,2,2);R(c,'#2b1a10',9,6,2,2);R(c,'#2b1a10',5,9,5,1)}),
statueC=simple(18,34,c=>{R(c,'#8b91a1',1,26,16,7);R(c,'#c3c7d1',1,26,16,2);R(c,'#a4a9b6',3,22,12,4);R(c,'#d6d9e1',3,22,12,1);disc(c,'#e0a21f',9,9,6,5);disc(c,'#ffd84a',8,8,4,3);R(c,'#e0a21f',8,13,2,5);R(c,'#e0a21f',5,18,8,3);R(c,'#ffd84a',5,18,8,1);R(c,'#e0a21f',1,6,3,1);R(c,'#e0a21f',1,6,1,5);R(c,'#e0a21f',14,6,3,1);R(c,'#e0a21f',16,6,1,5);R(c,'#fff6c4',6,6,2,2)});

/* ===== SOUND =====
   Small sounds made on the fly (no sound files). The speaker button (or the M key) turns them on (they start off); the choice is
   kept in this browser. */
const SNDKEY='sankyo-village-sound';let snd=false,ac=null;try{snd=localStorage.getItem(SNDKEY)==='on'}catch(e){}
function tone(f,d=.08,type='square',v=.05,f2=0,delay=0){if(!snd)return;try{ac=ac||new AudioContext();if(ac.state==='suspended')ac.resume();const t0=ac.currentTime+delay,os=ac.createOscillator(),gn=ac.createGain();os.type=type;os.frequency.setValueAtTime(f,t0);if(f2)os.frequency.exponentialRampToValueAtTime(f2,t0+d);gn.gain.setValueAtTime(v,t0);gn.gain.exponentialRampToValueAtTime(.0001,t0+d);os.connect(gn).connect(ac.destination);os.start(t0);os.stop(t0+d+.02)}catch(e){}}
const SFX={step:()=>tone(170,.03,'triangle',.02),coin:()=>{tone(988,.07,'square',.035);tone(1319,.12,'square',.035,0,.07)},click:()=>tone(700,.03,'square',.02),
  splash:()=>tone(320,.18,'sine',.05,120),bite:()=>tone(660,.12,'square',.05,880),catch:()=>[523,659,784,1047].forEach((f,i)=>tone(f,.1,'triangle',.05,0,i*.07)),miss:()=>tone(240,.22,'triangle',.05,140),
  door:()=>{tone(392,.08,'triangle',.05);tone(523,.1,'triangle',.05,0,.08)},pop:()=>tone(520,.06,'sine',.06,900),gift:()=>[659,784,988,1319].forEach((f,i)=>tone(f,.12,'triangle',.045,0,i*.09))};
function setSound(on,quiet){snd=on;if(!quiet)try{localStorage.setItem(SNDKEY,on?'on':'off')}catch(e){}const b=$('#bS');if(b){b.textContent=on?'🔊':'🔇';b.setAttribute('aria-pressed',String(on));b.title=(on?'Sound is on':'Sound is off')+' (M)'}if(on&&!quiet)SFX.pop()}

const HP={};for(const k in PART)HP[k]=Math.round(PART[k].p*CONFIG.PRICE_SCALE);
const HP0={...HP}; // list prices before a sale
let DECO=Math.round(800*CONFIG.PRICE_SCALE);
let BIG=Math.round(3000*CONFIG.PRICE_SCALE);
/* ===== SALE =====
   The super admin can put discounts on anything for the house and room (Admin → Village → Sale): all furniture,
   each furniture type, each house part, floors and wallpaper, the big room and pets, optionally until a date.
   HP / F[k].p / DECO / BIG / PET_P are what people pay; HP0 / F[k].lp / LIST are the prices before the sale. */
const LIST={deco:DECO,big:BIG,pet:Math.round(1200*CONFIG.PRICE_SCALE)};
let SALE=null,saleRaw=null;
const isoDay=(t=now())=>{const d=new Date(t);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const saleLive=s=>!!s&&typeof s==='object'&&(!s.until||isoDay()<=s.until);
const pctOff=v=>Number.isFinite(v)?Math.max(0,Math.min(90,Math.round(v))):0;
const offFur=k=>SALE?(pctOff(SALE.cat&&SALE.cat[F[k].cat])||pctOff(SALE.fur)):0;
const offHouse=k=>SALE&&SALE.house?pctOff(SALE.house[k==='yard2'?'yard':k]):0;
const offOf=k=>SALE?pctOff(SALE[k]):0; // deco, big, pet
const cut=(p,o)=>o?Math.max(1,Math.round(p*(1-o/100))):p;
/* Work out what people pay now (also when a sale's last day ends). */
function priceSale(){SALE=saleLive(saleRaw)?saleRaw:null;for(const k in PART)HP[k]=cut(HP0[k],offHouse(k));for(const k in F)if(F[k].lp)F[k].p=cut(F[k].lp,offFur(k));DECO=cut(LIST.deco,offOf('deco'));BIG=cut(LIST.big,offOf('big'));PET_P=cut(LIST.pet,offOf('pet'))}
const CATN={start:'starter items',seat:'seats and beds',table:'tables and storage',home:'kitchen and home things',fun:'fun things',rug:'rugs',wall:'wall decorations'};
function saleList(){if(!SALE)return[];const L=[],f=pctOff(SALE.fur);if(f)L.push(`furniture ${f}% off`);
  for(const c in CATN){const o=pctOff(SALE.cat&&SALE.cat[c]);if(o&&o!==f)L.push(`${CATN[c]} ${o}% off`)}
  for(const k of['style','top','mat','win','dst','light','fence','path','yard']){const o=offHouse(k);if(o)L.push(`${k==='yard'?'yard decorations':PART[k].n.toLowerCase()} ${o}% off`)}
  if(offOf('deco'))L.push(`floors and wallpaper ${offOf('deco')}% off`);if(offOf('big'))L.push(`the big room ${offOf('big')}% off`);if(offOf('pet'))L.push(`pets ${offOf('pet')}% off`);return L}
const saleText=()=>{const L=saleList();if(!L.length)return'';const u=SALE.until?` until ${new Date(SALE.until+'T00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}`:'';return`🏷 Sale${u}: ${L.slice(0,5).join(', ')}${L.length>5?', and more':''}.`};
const saleBar=()=>{const s=saleText();return s?`<p class="salebar">${esc(s)}</p>`:''};
const tagIf=(n,on)=>on?n+' 🏷':n,catSale=c=>Object.keys(F).some(k=>F[k].cat===c&&F[k].lp&&F[k].p<F[k].lp);
/* ===== FURNITURE ===== */
const F={};const fur=(id,n,p,w,h,up,dr,flat)=>F[id]={n,p:Math.round(p*CONFIG.PRICE_SCALE),w,h,up,flat,dr};
const bx=(c,col,x,y,w,h)=>{R(c,col,x,y,w,h);R(c,sh(col,.25),x,y,w,1);R(c,sh(col,-.22),x,y+h-2,w,2)};
fur('bed','Bed',850,2,3,4,c=>{bx(c,'#a86f3f',1,1,30,9);R(c,'#fff',2,10,28,38);R(c,'#eef0fa',4,11,11,8);R(c,'#eef0fa',17,11,11,8);bx(c,'#5b78d8',2,22,28,27);R(c,'#a9b8f2',2,22,28,4)});
fur('desk','Work desk',850,2,1,14,c=>{bx(c,'#b97b45',1,14,30,8);R(c,'#8a5a30',2,22,3,7);R(c,'#8a5a30',27,22,3,7);R(c,'#30364d',6,2,14,10);R(c,'#7fd0f5',7,3,12,8);R(c,'#30364d',12,12,3,2);R(c,'#e3e5ec',22,12,6,3)});
fur('chair','Chair',780,1,1,6,c=>{bx(c,'#c98a4b',3,1,10,9);bx(c,'#c98a4b',2,11,12,5);R(c,'#8a5a30',3,16,2,5);R(c,'#8a5a30',11,16,2,5)});
fur('table','Dining table',820,2,1,3,c=>{bx(c,'#c98a4b',1,1,30,11);R(c,'#8a5a30',3,12,3,6);R(c,'#8a5a30',26,12,3,6);disc(c,'#fff',9,6,3,2);disc(c,'#f28b6b',22,5,3,2)});
fur('sofa','Sofa',860,2,1,6,c=>{bx(c,'#d9574a',1,1,30,11);bx(c,'#e8786c',4,10,24,7);bx(c,'#c2473b',1,7,4,13);bx(c,'#c2473b',27,7,4,13)});
fur('shelf','Bookshelf',830,2,1,18,c=>{R(c,'#8a5a30',1,1,30,32);for(let j=0;j<3;j++){R(c,'#5f3c1f',3,3+j*10,26,8);for(let i=0;i<8;i++)R(c,SHIRT[(i*5+j*3)%13],4+i*3,4+j*10+(i%3===1?1:0),2,7-(i%3===1?1:0))}});
fur('tv','TV',870,2,1,8,c=>{bx(c,'#7b5232',1,16,30,6);R(c,'#262b40',3,1,26,15);R(c,'#5aa9e6',5,3,22,11);R(c,'#7fd068',5,10,22,4);R(c,'#ffe07a',20,4,4,4)});
fur('lamp','Lamp',780,1,1,14,c=>{R(c,'#8a5a30',7,11,2,14);R(c,'#8a5a30',4,25,8,3);R(c,'#ffe28a',3,2,10,9);R(c,'#fff4c4',4,3,3,7)});
fur('plant','Potted plant',780,1,1,12,c=>{bx(c,'#c9683a',4,18,8,9);for(const[x,y]of[[8,8],[4,12],[12,12],[8,14]])disc(c,'#3f9a4a',x,y,3);disc(c,'#7fd068',7,7,1)});
fur('rug','Round rug',800,3,2,0,c=>{disc(c,'#4350af',24,16,22,14);disc(c,'#aab4f0',24,16,18,11);disc(c,'#4350af',24,16,14,8);disc(c,'#f3f1ff',24,16,11,6)},1);
fur('mat','Tatami mat',790,2,2,0,c=>{R(c,'#3f7a4a',1,1,30,30);R(c,'#cfd68e',3,1,26,30);for(let y=3;y<31;y+=3)R(c,'#bcc479',3,y,26,1)},1);
fur('fridge','Fridge',850,1,1,18,c=>{bx(c,'#e6edf2',1,1,14,31);R(c,'#a7b3bd',1,12,14,1);R(c,'#7d8a96',3,6,1,4);R(c,'#7d8a96',3,15,1,7);R(c,'#f2577a',10,4,2,2)});
fur('stove','Stove',850,1,1,8,c=>{bx(c,'#dfe3ea',1,3,14,19);R(c,'#3a3f55',2,4,12,5);R(c,'#ff8a3c',4,5,3,2);R(c,'#ff8a3c',9,5,3,2);R(c,'#3a3f55',3,13,10,6)});
fur('fish','Aquarium',870,2,1,8,c=>{bx(c,'#7b5232',1,16,30,6);R(c,'#d3e9f5',2,1,28,15);R(c,'#4fa8e8',3,3,26,12);R(c,'#e8d29a',3,13,26,2);R(c,'#ff8a3c',8,6,4,2);R(c,'#ffd84a',19,9,4,2);R(c,'#3f9a4a',25,7,1,6);R(c,'#3f9a4a',5,9,1,4)});
fur('piano','Piano',870,2,1,12,c=>{bx(c,'#30344c',1,1,30,16);R(c,'#fff',2,13,28,5);for(let i=0;i<7;i++)R(c,'#30344c',4+i*4,13,2,3);R(c,'#30344c',2,18,28,3);R(c,'#fff',11,4,10,5);R(c,'#30344c',3,21,3,6);R(c,'#30344c',26,21,3,6)});
fur('cat','Sleeping cat',870,1,1,0,c=>{disc(c,'#ee9a48',8,10,6,4);disc(c,'#ee9a48',4,7,3);R(c,'#ee9a48',1,3,2,2);R(c,'#ee9a48',5,3,2,2);R(c,'#b8662a',8,7,1,4);R(c,'#b8662a',11,8,1,4);R(c,INK,3,7,2,1)});
fur('tree','Mini tree',800,1,1,16,c=>{R(c,'#7b5232',7,24,3,6);for(let i=0;i<3;i++)for(let j=0;j<9;j++){const q=Math.round((3+i*2)*(j+2)/10);R(c,'#2f8a4d',8-q,3+i*7+j,q*2+1,1)}for(const[x,y,k]of[[7,9,0],[10,14,1],[5,17,2],[11,22,3],[5,23,0]])R(c,FL[k],x,y,2,2);R(c,'#ffd84a',7,1,3,3)});
fur('arm','Armchair',820,1,1,7,c=>{bx(c,'#4fa564',1,1,14,13);bx(c,'#74c487',4,11,8,7);bx(c,'#3f8a52',1,9,3,13);bx(c,'#3f8a52',12,9,3,13)});
fur('stool','Stool',780,1,1,0,c=>{disc(c,'#b8473c',8,5,6,3);disc(c,'#e8786c',8,4,5,2);R(c,'#8a5a30',4,7,2,8);R(c,'#8a5a30',11,7,2,8)});
fur('hammock','Hammock',870,3,1,8,c=>{R(c,'#8a5a30',2,2,3,21);R(c,'#8a5a30',43,2,3,21);for(let x=5;x<43;x++){const y=6+Math.round(9*Math.sin((x-5)/38*Math.PI));R(c,x%6<3?'#ee8432':'#fff3d8',x,y,1,6)}});
fur('kota','Kotatsu',860,2,2,0,c=>{bx(c,'#d9574a',1,3,30,27);for(let i=0;i<5;i++)R(c,'#f2a59b',3+i*6,5,2,23);bx(c,'#c98a4b',5,7,22,15);disc(c,'#ee8432',13,13,2);disc(c,'#ee8432',17,14,2);disc(c,'#fff',22,17,2)});
fur('dress','Dresser',840,2,1,14,c=>{bx(c,'#c98a4b',1,12,30,17);for(const x of[3,17])for(const y of[15,22]){R(c,'#a86f3f',x,y,12,5);R(c,'#ffe07a',x+5,y+2,2,1)}R(c,'#8a5a30',9,1,14,11);R(c,'#c9ecfb',10,2,12,9);R(c,'#fff',12,3,2,5)});
fur('ward','Wardrobe',860,2,1,20,c=>{bx(c,'#8a5a3a',1,1,30,34);R(c,'#a9744d',3,4,12,27);R(c,'#a9744d',17,4,12,27);R(c,'#c28c62',3,4,12,1);R(c,'#c28c62',17,4,12,1);R(c,'#ffe07a',13,17,1,4);R(c,'#ffe07a',18,17,1,4)});
fur('wash','Washer',850,1,1,8,c=>{bx(c,'#eef1f6',1,2,14,21);R(c,'#b7bfcc',2,4,12,3);R(c,'#4a86e8',11,5,2,1);disc(c,'#8d96a8',8,14,5);disc(c,'#6bbcf0',8,14,3);R(c,'#d2effc',6,12,2,2)});
fur('sink','Kitchen sink',840,2,1,6,c=>{bx(c,'#e6edf2',1,5,30,5);bx(c,'#c98a4b',1,10,30,11);R(c,'#a86f3f',15,11,1,9);R(c,'#7d8a96',5,6,12,3);R(c,'#7d8a96',10,1,2,5);R(c,'#7d8a96',10,1,5,1);disc(c,'#4fa564',24,4,3)});
fur('tub','Bathtub',870,2,1,3,c=>{R(c,'#c3ccd8',2,4,28,12);bx(c,'#fff',1,3,30,4);R(c,'#8fd0fa',3,4,26,2);disc(c,'#fff',9,3,3,2);disc(c,'#fff',14,2,3,2);R(c,'#ffd84a',21,1,4,3);R(c,'#ee8432',25,2,2,1);R(c,'#8d96a8',4,16,3,2);R(c,'#8d96a8',25,16,3,2)});
fur('fire','Fireplace',870,2,1,18,c=>{for(let j=0;j<30;j++)for(let i=0;i<30;i++){const w=Math.floor(j/4);R(c,j%4===3||(i+(w%2)*4)%8===7?'#d8b9a4':sh('#b3604e',(hi((i+(w%2)*4)>>3,w,4)-.5)*.3),1+i,3+j)}bx(c,'#8a5a30',0,1,32,4);R(c,'#241a20',7,15,18,18);R(c,'#e8574a',10,22,12,10);R(c,'#ff9a3c',12,20,8,12);R(c,'#ffe07a',14,25,4,7);R(c,'#6b4429',9,30,14,3)});
fur('arcade','Arcade machine',870,1,1,20,c=>{bx(c,'#4350af',1,1,14,34);R(c,'#ffd84a',2,2,12,4);R(c,'#1d2033',3,8,10,9);R(c,'#4be07c',5,10,2,2);R(c,'#f2577a',9,13,2,2);R(c,'#ffd84a',7,15,1,1);bx(c,'#6f7bd8',1,18,14,5);R(c,'#d9483b',4,17,2,3);R(c,'#ffcf3d',9,19,2,2)});
fur('guitar','Guitar',800,1,1,14,c=>{R(c,'#6b4429',7,1,3,16);R(c,'#3a2618',6,1,5,3);disc(c,'#c9682f',8,17,4);disc(c,'#c9682f',8,24,6,5);disc(c,'#e88f4c',7,23,4,3);disc(c,'#3a2618',8,20,2);R(c,'#fff3d8',8,4,1,21)});
fur('bear','Teddy bear',790,1,1,2,c=>{disc(c,'#a86f3f',8,12,5);disc(c,'#c98a4b',8,6,5);disc(c,'#c98a4b',4,2,2);disc(c,'#c98a4b',12,2,2);disc(c,'#e8c9a0',8,12,3);disc(c,'#e8c9a0',8,8,2);R(c,INK,6,5);R(c,INK,10,5);R(c,INK,8,7);R(c,'#d9483b',6,10,5,1)});
fur('dog','Puppy',870,1,1,2,c=>{disc(c,'#f3e3c8',8,12,6,4);disc(c,'#f3e3c8',5,6,4);R(c,'#a86f3f',1,4,2,5);R(c,'#a86f3f',8,4,2,5);R(c,INK,4,6);R(c,INK,7,6);R(c,INK,5,8,2,1);R(c,'#a86f3f',10,10,4,3);R(c,'#f3e3c8',14,7,2,4);R(c,'#d9483b',3,10,6,1)});
fur('globe','Globe',800,1,1,8,c=>{disc(c,'#4fa8e8',8,8,6);R(c,'#5fbe5c',5,4,4,4);R(c,'#5fbe5c',9,9,3,3);R(c,'#d2effc',4,5,1,3);R(c,'#8a5a30',7,14,2,5);R(c,'#8a5a30',4,19,8,3)});
fur('bigrug','Large rug',850,5,3,0,c=>{R(c,'#b8473c',1,2,78,44);R(c,'#f3e3c8',4,5,72,38);R(c,'#d9574a',6,7,68,34);for(let i=0;i<5;i++){disc(c,'#f3e3c8',14+i*13,24,5);disc(c,'#4350af',14+i*13,24,2)}for(let y=3;y<46;y+=3){R(c,'#f3e3c8',0,y,1,2);R(c,'#f3e3c8',79,y,1,2)}},1);
fur('heart','Heart rug',800,2,2,0,c=>{disc(c,'#e8648e',10,11,8);disc(c,'#e8648e',21,11,8);for(let i=0;i<15;i++)R(c,'#e8648e',3+i,15+i,26-i*2,1);disc(c,'#ff9ebd',10,10,4)},1);
fur('w_paint','Painting',800,2,2,0,c=>{R(c,'#c9973b',3,4,26,19);R(c,'#8fcbee',5,6,22,9);R(c,'#ffe28a',21,7,3,3);R(c,'#5fae4a',5,14,22,7);R(c,'#7b6fc0',8,10,6,5);R(c,'#9b90d8',14,11,5,4)});
fur('w_clock','Wall clock',780,1,2,0,c=>{disc(c,'#8a5a30',8,12,7);disc(c,'#fffaf0',8,12,5);R(c,INK,8,8,1,5);R(c,INK,8,12,4,1)});
fur('w_mirror','Mirror',800,1,2,0,c=>{disc(c,'#c9973b',8,13,6,10);disc(c,'#c9ecfb',8,13,4,8);R(c,'#fff',6,8,1,6);R(c,'#fff',8,7,1,3)});
fur('w_shelf','Wall shelf',820,2,2,0,c=>{R(c,'#a86f3f',2,19,28,3);R(c,'#d59a5e',2,19,28,1);R(c,'#b8693c',5,14,5,5);disc(c,'#4fa564',7,11,3);for(let i=0;i<4;i++)R(c,SHIRT[i*2],14+i*3,11,2,8)});
fur('w_poster','Poster',780,1,2,0,c=>{R(c,'#4350af',2,4,12,19);R(c,'#ffd84a',4,7,8,2);disc(c,'#f2577a',8,14,3);R(c,'#fff',4,20,8,1)});
fur('w_light','Fairy lights',850,3,2,0,c=>{for(let x=1;x<47;x++){const y=6+Math.round(5*Math.abs(Math.sin(x/47*Math.PI*2)));R(c,'#59606f',x,y);if(x%5===2){R(c,FL[(x/5|0)%4],x-1,y+1,3,3);R(c,'#fff',x-1,y+1)}}});
fur('w_map','World map',830,3,2,0,c=>{R(c,'#8a5a30',2,4,44,20);R(c,'#a9dcf5',4,6,40,16);for(const[x,y,w,h]of[[7,8,9,5],[11,13,5,7],[22,8,6,4],[22,12,6,7],[29,8,11,6],[35,16,5,3]])R(c,'#8fc873',x,y,w,h);R(c,'#d9483b',34,13,2,2)});
fur('w_ac','Air conditioner',860,2,2,0,c=>{bx(c,'#f3f5f9',2,5,28,10);R(c,'#a7b3bd',4,12,24,2);R(c,'#4be07c',25,7,2,1)});
fur('box','Cardboard box',100,1,1,0,c=>{bx(c,'#c99a63',2,3,12,11);R(c,'#a87b48',7,3,2,11);R(c,'#e3bd8a',2,3,12,2);R(c,'#8a6236',4,9,2,2)});
fur('books','Book stack',100,1,1,0,c=>{for(let i=0;i<4;i++){R(c,SHIRT[[0,5,3,2][i]],2+i%2,11-i*3,11,3);R(c,'#fff',12+i%2,12-i*3,1,1)}});
fur('candle','Candle',100,1,1,4,c=>{R(c,'#c9973b',4,16,8,2);R(c,'#fff6df',6,8,4,8);R(c,'#e4d6b4',9,8,1,8);R(c,'#ff9a3c',7,3,2,4);R(c,'#ffe07a',7,5,2,2)});
fur('vase','Flower vase',120,1,1,5,c=>{R(c,'#3f8f3c',5,6,1,6);R(c,'#3f8f3c',8,4,1,8);R(c,'#3f8f3c',11,6,1,6);disc(c,'#f2577a',5,5,2);disc(c,'#ffcf3d',8,3,2);disc(c,'#8c7bf0',11,5,2);disc(c,'#4f9df0',8,14,4);R(c,'#4f9df0',6,10,5,2);R(c,'#a9d3fb',6,12,1,4)});
fur('cush','Floor cushion',120,1,1,0,c=>{disc(c,'#b8473c',8,10,7,4);disc(c,'#e8786c',8,8,7,4);disc(c,'#f5aca4',8,7,2,1)});
fur('slip','Slippers',100,1,1,0,c=>{for(const x of[4,11]){disc(c,'#4f7fd1',x,9,2,5);R(c,'#a9c4f5',x-1,10,3,4);R(c,'#33589e',x-2,7,5,2)}},1);
fur('dmat','Small mat',150,2,1,0,c=>{R(c,'#3f8a52',1,2,30,12);R(c,'#8fd18a',3,4,26,8);for(let i=0;i<4;i++)R(c,'#3f8a52',6+i*6,7,3,2)},1);
fur('w_cal','Calendar',120,1,2,0,c=>{R(c,'#fff',2,6,12,15);R(c,'#d9483b',2,6,12,4);for(let j=0;j<3;j++)for(let i=0;i<4;i++)R(c,i===3?'#d9483b':'#9aa3b8',4+i*2+(i>1?1:0),12+j*3,1,1)});
fur('w_photo','Photo frame',150,1,2,0,c=>{R(c,'#a86f3f',2,7,12,12);R(c,'#cfe6f5',4,9,8,8);disc(c,'#f6c9a0',6,13,1);disc(c,'#c68654',10,13,1);R(c,'#4350af',5,15,3,2);R(c,'#d9574a',9,15,3,2)});
fur('t_fish','Gold fish trophy',0,1,1,10,c=>{bx(c,'#8a5a30',3,20,10,5);R(c,'#f2b81f',7,15,2,5);disc(c,'#f2b81f',7,9,5,4);for(let j=0;j<4;j++)R(c,'#d9981a',11+j,8-j,1,3+j*2);R(c,'#fff0a0',4,7,4,1);R(c,INK,4,9)});
fur('t_flower','Gold flower trophy',0,1,1,10,c=>{bx(c,'#8a5a30',3,20,10,5);R(c,'#d9981a',7,11,2,9);R(c,'#d9981a',4,14,3,2);R(c,'#d9981a',9,13,3,2);for(const[a,b]of[[0,-4],[4,-1],[2,3],[-2,3],[-4,-1]])disc(c,'#f2b81f',8+a,7+b,2);disc(c,'#fff0a0',8,7,2)});
const EARN={t_fish:'fish',t_flower:'flower'},canGet=k=>!EARN[k]||(bookDone(EARN[k])&&!me.room.items.some(i=>i.k===k));
const CAT={box:'start',books:'start',candle:'start',vase:'start',cush:'start',slip:'start',dmat:'start',t_fish:'start',t_flower:'start',w_cal:'start',w_photo:'start',bed:'seat',sofa:'seat',chair:'seat',arm:'seat',stool:'seat',hammock:'seat',desk:'table',table:'table',kota:'table',shelf:'table',dress:'table',ward:'table',fridge:'home',stove:'home',sink:'home',wash:'home',tub:'home',fire:'home',lamp:'home',plant:'fun',tv:'fun',fish:'fun',piano:'fun',arcade:'fun',guitar:'fun',bear:'fun',cat:'fun',dog:'fun',globe:'fun',tree:'fun',rug:'rug',mat:'rug',bigrug:'rug',heart:'rug'};
for(const k in F){const f=F[k],v=mk(f.w*T,f.h*T+f.up);f.bp=f.lp=f.p;const c=v.getContext('2d');f.dr(c);if(!f.flat)outline(c);f.c=v;f.wall=k.startsWith('w_');f.cat=CAT[k]||(f.wall?'wall':'home')}
/* Free recolouring: turns the hue of every coloured pixel */
const tintCache=new Map();
function fc(it){const f=F[it.k],n=it.hue||0;if(!n)return f.c;const key=it.k+n;if(tintCache.has(key))return tintCache.get(key);const v=mk(f.c.width,f.c.height),c=v.getContext('2d');c.drawImage(f.c,0,0);const im=c.getImageData(0,0,v.width,v.height),d=im.data;
  for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;let r=d[i]/255,g=d[i+1]/255,b=d[i+2]/255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),e=mx-mn;if(e<.09||mx<.32)continue;let h=mx===r?(g-b)/e:mx===g?2+(b-r)/e:4+(r-g)/e;const l=(mx+mn)/2,s=e/(1-Math.abs(2*l-1)||1);h=((h*60+n*45)%360+360)%360;const C=(1-Math.abs(2*l-1))*s,X=C*(1-Math.abs(h/60%2-1)),m=l-C/2,q=[[C,X,0],[X,C,0],[0,C,X],[0,X,C],[X,0,C],[C,0,X]][Math.floor(h/60)%6];d[i]=(q[0]+m)*255;d[i+1]=(q[1]+m)*255;d[i+2]=(q[2]+m)*255}
  c.putImageData(im,0,0);tintCache.set(key,v);return v}
const FLOOR=[['Wood','#d9a866','#c08e4f','w'],['Dark wood','#8f5f3a','#754a2a','w'],['Tile','#e9ecf2','#cdd3df','t'],['Green carpet','#8dbb8a','#7dab7a','c'],['Pink carpet','#eab5c3','#dda2b2','c'],['Tatami','#d5da9c','#bfc584','m'],['Marble','#eeeef2','#cfd0da','r'],['Herringbone','#c98f55','#a9713c','h'],['Checkerboard','#f3efe4','#3f4560','t'],['Blue carpet','#8fa6de','#7d95d0','c'],['Grass','#86cf6b','#6fbb57','c'],['Pink tile','#fbe3ea','#f2c2d0','t']],
PAPER=[['Cream','#f8ecce','#eddcb0','s'],['Sky','#cfe6f5','#b8d6ea','s'],['Mint','#d3eed9','#badfc4','s'],['Rose','#f7d6dc','#ecc0ca','s'],['Indigo','#8089cf','#6f78c0','s'],['Brick','#c9755c','#ad5e47','b'],['Polka dots','#fff3d8','#f2a59b','d'],['Checks','#dceaf7','#b5cfe8','k'],['Wood panel','#b98755','#9a6c3f','p'],['Night sky','#2f3a6b','#ffe28a','n'],['Leaves','#e6f3d8','#7fb96a','l'],['Sakura','#fdeaf0','#f29bb8','l']];
function paintFloor(c,i,x,y){const f=FLOOR[i],X=x*T,Y=y*T,k=f[3],n=(a,b,s)=>(hi(a,b,s)-.5);R(c,f[1],X,Y,T,T);
  if(k==='w')for(let j=0;j<2;j++){const o=(x*16+(y*2+j)*23)%48;R(c,sh(f[1],n(Math.floor((x*16+(y*2+j)*23)/48),y*2+j,3)*.16),X,Y+j*8,T,8);R(c,sh(f[1],.14),X,Y+j*8,T,1);R(c,f[2],X,Y+j*8+7,T,1);if(o<16&&o>=0)R(c,f[2],X+(15-o),Y+j*8,1,7);R(c,sh(f[1],-.09),X+3+(x*5+j*7)%8,Y+j*8+3,5,1)}
  if(k==='t'){R(c,(x+y)%2?f[2]:f[1],X,Y,T,T);R(c,sh((x+y)%2?f[2]:f[1],.25),X,Y,T,1);R(c,sh((x+y)%2?f[2]:f[1],-.14),X,Y+15,T,1);R(c,sh((x+y)%2?f[2]:f[1],.3),X+3,Y+3,4,1)}
  if(k==='c')for(let j=0;j<16;j++)for(let a=0;a<16;a+=2)if(hi(X+a,Y+j,4)<.28)R(c,f[2],X+a,Y+j,1,1);
  if(k==='m'){for(let a=2;a<16;a+=3)R(c,f[2],X,Y+a,T,1);if(x%2===0){R(c,'#5f8a55',X,Y,1,T);R(c,'#7ea66f',X+1,Y,1,T)}if(y%3===2)R(c,'#5f8a55',X,Y,T,1)}
  if(k==='r'){for(let j=0;j<16;j++)for(let a=0;a<16;a++){const q=vn((X+a)/9+vn((X+a)/6,(Y+j)/6,3)*2,(Y+j)/7,8);if(Math.abs(q-.5)<.035)R(c,f[2],X+a,Y+j)}R(c,sh(f[2],-.1),X,Y+15,T,1);R(c,sh(f[2],-.1),X+15,Y,1,T)}
  if(k==='h')for(let j=0;j<16;j++)for(let a=0;a<16;a++){const L=(X+a)%16<8,q=((L?a:15-a)+Y+j)%6;R(c,q===5||(X+a)%8===0?f[2]:q===0?sh(f[1],.15):f[1],X+a,Y+j)}}
function paintWall(c,i,w){const p=PAPER[i],k=p[3];R(c,p[1],0,0,w,32);
  if(k==='s')for(let x=4;x<w;x+=10)R(c,p[2],x,0,3,28);
  if(k==='b')for(let y=0;y<28;y+=4)for(let x=-4;x<w;x+=8)R(c,sh(p[1],(hi(x+9,y,3)-.5)*.25),x+(y%8?4:0),y,7,3);
  if(k==='d')for(let y=3;y<28;y+=7)for(let x=(y%2?4:9);x<w;x+=10)disc(c,p[2],x,y,1);
  if(k==='k')for(let y=0;y<28;y+=6)for(let x=(y%12?6:0);x<w;x+=12)R(c,p[2],x,y,6,6);
  if(k==='p')for(let x=0;x<w;x+=8){R(c,p[2],x,0,1,28);R(c,sh(p[1],.15),x+1,0,1,28);R(c,p[2],x+4,(x*7)%20,1,5)}
  if(k==='n')for(let a=0;a<w/7;a++){const x=(a*37)%w,y=(a*13)%25;R(c,p[2],x,y+1,1,1);if(a%4===0){R(c,p[2],x-1,y+1,3,1);R(c,p[2],x,y,1,3)}}
  if(k==='l')for(let y=2;y<26;y+=8)for(let x=(y%16>8?3:9);x<w;x+=12){R(c,p[2],x,y,3,2);R(c,p[2],x+3,y+2,2,3);R(c,sh(p[2],.35),x,y,1,1)}
  for(let y=0;y<4;y++)R(c,`rgba(30,30,70,${.16-y*.04})`,0,y,w,1);
  R(c,'#fff',0,27,w,4);R(c,'#dcdfe9',0,30,w,1)}
let RW=11,RH=9,RD=[5,8];const sizeRoom=r=>{if(r&&r.big){RW=15;RH=11;RD=[7,10]}else{RW=11;RH=9;RD=[5,8]}};
const roomCache=new Map();
function roomC(r){const k=[r.floor,r.paper,RW].join();if(roomCache.has(k))return roomCache.get(k);const v=mk(RW*T+12,RH*T+12),c=v.getContext('2d');R(c,INK,0,0,v.width,v.height);R(c,'#5a5f7d',2,2,v.width-4,v.height-4);R(c,INK,5,5,v.width-10,v.height-10);c.translate(6,6);
  for(let y=2;y<RH;y++)for(let x=0;x<RW;x++)paintFloor(c,r.floor,x,y);paintWall(c,r.paper,RW*T);
  R(c,'rgba(40,30,60,.3)',0,31,RW*T,3);R(c,'rgba(40,30,60,.14)',0,34,RW*T,3);
  for(const x of[28,RW*T-52]){for(let j=0;j<44;j++)R(c,'rgba(255,244,200,.17)',x+2+Math.floor(j*.4),38+j,22,1);R(c,'#8a5a30',x,4,26,20);R(c,'#b98755',x,4,26,1);R(c,'#a9dcf5',x+2,6,22,16);R(c,'#fff',x+5,9,6,2);R(c,'#fff',x+14,11,7,2);R(c,'#7ccb65',x+2,17,22,5);R(c,'#4fa24c',x+16,14,6,5);R(c,'#fff',x+12,6,2,16);R(c,'#fff',x+2,13,22,1);R(c,'#e8786c',x-3,2,5,22);R(c,'#e8786c',x+24,2,5,22);R(c,'#c2473b',x,2,1,22);R(c,'#c2473b',x+26,2,1,22);R(c,'#8a5a30',x-4,1,34,2)}
  R(c,'#8f2f27',RD[0]*T,RD[1]*T+4,16,12);R(c,'#c2473b',RD[0]*T+1,RD[1]*T+5,14,11);R(c,'#e8786c',RD[0]*T+3,RD[1]*T+7,10,7);roomCache.set(k,v);return v}
const rItemAt=(r,x,y,solid)=>{for(let i=r.items.length-1;i>=0;i--){const it=r.items[i],f=F[it.k];if(f&&(!solid||!f.flat)&&x>=it.x&&x<it.x+f.w&&y>=it.y&&y<it.y+f.h)return i}return-1};
const rFree=r=>(x,y)=>x>=0&&y>=2&&x<RW&&y<RH&&rItemAt(r,x,y,true)<0;
const layer=f=>f.wall?2:f.flat?1:0;
function canPlace(r,k,x,y,skip){const f=F[k];if(x<0||x+f.w>RW||(f.wall?y!==0:y<2||y+f.h>RH))return false;for(let j=0;j<f.h;j++)for(let i=0;i<f.w;i++){const X=x+i,Y=y+j;if(!f.wall&&X===RD[0]&&Y>=RD[1]-1&&!f.flat)return false;if(r.items.some((it,n)=>{const g=F[it.k];return g&&n!==skip&&layer(g)===layer(f)&&X>=it.x&&X<it.x+g.w&&Y>=it.y&&Y<it.y+g.h}))return false}return true}
/* Every member starts with this same house and room. Colours are free to change. */
const basicRoom=()=>({floor:0,paper:0,items:[{k:'bed',x:0,y:2},{k:'chair',x:7,y:3},{k:'table',x:7,y:4}]});

/* ===== PEOPLE ===== */
/* In Sankyo Chat (EMB) the app keeps everything on the shared drive and sends it here; opened on its own, this
   page is a single-player demo that keeps its progress in this browser. */
const KEY='sankyo-village-v1';
const defMe=()=>({id:'me',name:'Me',plot:null,avatar:{skin:1,hair:0,hc:0,fit:3,sc:6,face:0,ex:0},house:basicHouse(),room:basicRoom(),garden:[null,null,null,null],own:{},coins:CONFIG.START_COINS,day:'',prog:{},paid:{},extra:0,met:[],vis:[],batch:0,done:{},book:{fish:{},flower:{}},notes:[],hearts:[],hide:[],gbSeen:0,pet:{k:-1,c:0,n:''},gifts:[],got:[],inv:[],wk:{w:0,n:0,paid:0},won:[],newsDay:'',farm:null});
let me=defMe(),fresh=true;
/* Everything read from someone's file is checked here, so a damaged or edited file can't break the drawing. */
const int=(v,n,d=0)=>Number.isInteger(v)&&v>=0&&v<n?v:d,obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{},strs=(v,n)=>(Array.isArray(v)?v:[]).filter(x=>typeof x==='string'&&x.length<=40).slice(-n);
function clean(o){const a=obj(o.avatar),h=obj(o.house),r=obj(o.room),g=Array.isArray(o.garden)?o.garden:[];
  o.avatar={skin:int(a.skin,6),hair:int(a.hair,11),hc:int(a.hc,12),fit:int(a.fit,5),sc:int(a.sc,14),face:int(a.face,5),ex:int(a.ex,6)};
  o.house={roof:int(h.roof,ROOF.length),wall:int(h.wall,WALL.length),door:int(h.door,DOOR.length),trim:int(h.trim,TRIM.length)};for(const k in PART)o.house[k]=int(h[k],PART[k].o.length);
  o.room={floor:int(r.floor,FLOOR.length),paper:int(r.paper,PAPER.length),big:r.big?1:0,items:(Array.isArray(r.items)?r.items:basicRoom().items).filter(it=>it&&typeof it.k==='string'&&Object.hasOwn(F,it.k)&&Number.isInteger(it.x)&&Number.isInteger(it.y)&&it.x>=0&&it.y>=0&&it.x<15&&it.y<11).slice(0,80).map(it=>({k:it.k,x:it.x,y:it.y,c:Math.max(0,Math.min(5000,Math.floor(+it.c||0))),hue:int(it.hue,8)}))};
  o.garden=[0,1,2,3].map(i=>{const q=g[i];return q&&typeof q==='object'?{k:int(q.k,FLOWER.length),w:int(q.w,4),lw:Number.isFinite(q.lw)?q.lw:0}:null});
  o.notes=(Array.isArray(o.notes)?o.notes:[]).filter(n=>n&&typeof n.to==='string'&&typeof n.s==='string'&&Number.isFinite(n.t)).slice(-100).map(n=>({to:n.to.slice(0,40),s:n.s.slice(0,80),t:n.t}));
  o.hearts=strs(o.hearts,200);o.hide=strs(o.hide,300);
  o.gifts=(Array.isArray(o.gifts)?o.gifts:[]).filter(q=>q&&typeof q.to==='string'&&Number.isFinite(q.t)&&(q.k==='fur'?typeof q.i==='string'&&Object.hasOwn(F,q.i)&&F[q.i].p>0&&!EARN[q.i]:(q.k==='fish'||q.k==='flower')&&int(q.i,(q.k==='fish'?FISH:FLOWER).length,-1)>=0)).slice(-60).map(q=>({to:q.to.slice(0,40),k:q.k,i:q.i,t:q.t,s:typeof q.s==='string'?q.s.slice(0,60):''}));
  o.got=strs(o.got,300);o.inv=(Array.isArray(o.inv)?o.inv:[]).filter(k=>typeof k==='string'&&Object.hasOwn(F,k)&&!EARN[k]).slice(0,40);
  const wk=obj(o.wk);o.wk={w:Number.isInteger(wk.w)?wk.w:0,n:Math.max(0,Math.min(1e4,Math.floor(+wk.n||0))),paid:wk.paid?1:0};o.won=(Array.isArray(o.won)?o.won:[]).filter(Number.isInteger).slice(-10);const p=obj(o.pet);o.pet={k:int(p.k,PETS.length,-1),c:int(p.c,COAT.length),n:typeof p.n==='string'?p.n.slice(0,12):''};return o}
/* My own saved progress (from my file on the shared drive, or this browser in the demo). */
function loadMe(d){fresh=!d||typeof d!=='object';const id=me.id,name=me.name,plot=me.plot;me=Object.assign(defMe(),fresh?{}:d,{id,name,plot});clean(me);
  const num=v=>Number.isFinite(v)?v:0;me.coins=Math.max(0,Math.floor(num(me.coins)));me.extra=num(me.extra);me.batch=num(me.batch);me.gbSeen=num(me.gbSeen);if(typeof me.day!=='string')me.day='';if(typeof me.newsDay!=='string')me.newsDay='';me.farm=FARM.clean(me.farm);
  for(const k of['prog','paid','done'])me[k]=obj(me[k]);me.met=strs(me.met,200);me.vis=strs(me.vis,200);const b=obj(me.book);me.book={fish:obj(b.fish),flower:obj(b.flower)};
  const own=obj(me.own);me.own={};for(const k of[...Object.keys(PART),'floor','paper','pet'])me.own[k]=(Array.isArray(own[k])?own[k]:k==='pet'?[]:[0]).filter(Number.isInteger);if(me.pet.k>=0&&!me.own.pet.includes(me.pet.k))me.pet.k=-1;ensureOwn()}
const ensureOwn=()=>{for(const k in PART){const a=me.own[k]=me.own[k]||[0];if(!a.includes(me.house[k]))a.push(me.house[k])}for(const k of['floor','paper']){const a=me.own[k]=me.own[k]||[0];if(!a.includes(me.room[k]))a.push(me.room[k])}};
let saveT;
const SKIP=new Set(['id','name','plot','emo','bub','cur','k','path','a','b','at','oIn','ox']);
const myData=()=>JSON.parse(JSON.stringify(me,function(k,v){return this===me&&SKIP.has(k)?undefined:v}));
const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>{if(EMB)post('save',{data:myData()});else try{localStorage.setItem(KEY,JSON.stringify(me))}catch(e){}},250)};
let members=[],writers=[]; // writers: people without a lot yet, whose guestbook notes and hearts still count
const norm=(m,i)=>{const r=rng('m'+m.id);const o=clean(Object.assign({avatar:rndAv(r),house:basicHouse(),room:basicRoom(),garden:[null,null,null,null],online:false,plot:null},m));o.name=String(m.name||'Someone').slice(0,40);o.away=!!m.away;o.status=String(m.status||'').slice(0,80);return o};
let realList=[]; // the last list of real people from the app
function setMembers(list){realList=list;const old=new Map(members.map(m=>[m.id,m]));const used=new Set(me.plot==null?[]:[me.plot]);const keep=(o,m)=>Object.assign(o,{cur:m?.cur,k:null,bub:m?.bub,emo:m?.emo,ck:m?.ck});
  members=list.filter(m=>m.id!==me.id).map((m,i)=>keep(norm(m,i),old.get(m.id)));
  for(const m of members){if(m.plot==null||used.has(m.plot)||!PLOTS[m.plot])m.plot=null;else used.add(m.plot)}writers=members.filter(m=>m.plot==null);members=members.filter(m=>m.plot!=null);
  for(const p of PLOTS)if(!used.has(p.i)){const b=norm(botFor(p.i)),o=old.get(b.id);keep(b,o);b.bot=true;if(CONFIG.DEMO&&p.i%3===0){b.online=true;b.pos=o?.pos;b.next=o?.next}members.push(b)}
  nameBots(list);solidYards()}
/* A neighbour never shares a name with a person in the workspace: the person keeps it and the neighbour takes the
   next free name. Same order on every PC, so everyone sees the same names. */
function nameBots(list){const taken=new Set(),add=n=>{n=String(n||'').trim().toLowerCase();if(n){taken.add(n);taken.add(n.split(/\s+/)[0])}};
  [me.name,...NAMES,...list.map(m=>m.name)].forEach(add);const bots=members.filter(b=>b.bot),clash=bots.filter(b=>taken.has(b.name.toLowerCase()));
  for(const b of bots)if(!clash.includes(b))taken.add(b.name.toLowerCase());
  for(const b of clash){const n=[...SPARE,...NM].find(n=>!taken.has(n.toLowerCase()));if(n){b.name=n;taken.add(n.toLowerCase())}}}
function solidYards(){for(const p of PLOTS){const o=owner(p.i);const on=o?1:0;for(let j=0;j<4;j++)for(let i=0;i<5;i++)S[I(p.x+1+i,p.y+1+j)]=on;S[I(...door(p))]=0;for(const[x,y]of plots(p))S[I(x,y)]=on;S[I(p.x+2,p.y+6)]=1;S[I(p.x+1,p.y+5)]=o&&o.house.yard?1:0;S[I(p.x+1,p.y+6)]=o&&o.house.yard2?1:0}}
const owner=i=>me.plot===i?me:members.find(m=>m.plot===i);

/* Offline routine. It depends only on the person's id and the clock, so every PC
   shows the same thing and nothing is written to the shared drive. */
const SPOTS=[];
for(let y=24;y<36;y++)for(let x=8;x<28;x++)if(free(x,y)&&G[I(x,y)]===0){const n=[[0,1,0],[0,-1,1],[-1,0,2],[1,0,3]].find(d=>G[I(x+d[0],y+d[1])]===2);if(n&&(x*7+y)%2===0)SPOTS.push([x,y,n[2],'fish'])}
for(const[x,y]of BEDS)SPOTS.push([x-1,y,3,'water']);
for(const[x,y]of BENCH)SPOTS.push([x,y+1,0,'read'],[x+1,y+1,0,'nap']);
SPOTS.push([42,30,0,'dance'],[50,27,0,'stretch'],[51,33,0,'stretch'],[41,28,3,'talk'],[42,28,2,'talk'],[47,32,1,'read'],[45,34,0,'dance'],[38,29,0,'sweep'],[55,30,2,'sweep'],[47,26,0,'sweep'],[46,15,0,'sweep'],[47,42,0,'sweep']);
const SLOT=50e3,ACT={fish:'fishing',water:'watering flowers',read:'reading',nap:'taking a nap',dance:'dancing',stretch:'exercising',talk:'chatting',sweep:'sweeping',home:'relaxing at home',farm:'working on the farm'};
function spotFor(m,k){const r=rng(m.id+':'+k),p=PLOTS[m.plot],q=r();if(q<.22)return[...door(p),0,'home'];if(q<.38)return[p.x+3,p.y+5,3,'water'];if(q<.5)return[p.x+1+Math.floor(r()*5),p.y+7,0,'sweep'];if(q<.58)return[p.x+3,p.y+7,0,pick(r,['stretch','read','dance'])];return SPOTS[(m.plot*7+k*11)%SPOTS.length]}
function along(path,sx,sy,d){if(!path.length||d<=0)return{x:sx,y:sy,mv:false,dir:0,end:!path.length};const n=Math.floor(d),f=d-n;if(n>=path.length){const e=path[path.length-1];return{x:e[0],y:e[1],end:true}}const a=n?path[n-1]:[sx,sy],b=path[n];return{x:a[0]+(b[0]-a[0])*f,y:a[1]+(b[1]-a[1])*f,mv:true,dir:b[0]>a[0]?3:b[0]<a[0]?2:b[1]<a[1]?1:0}}
function locate(m,t){
  if(m.online&&m.pos){ // follows the last position reported in presence
    const c=m.cur||(m.cur={x:m.pos.x,y:m.pos.y,path:[],t0:t});if(m.pos.x!==c.gx||m.pos.y!==c.gy){const l=c.last||c,x=Math.round(l.x),y=Math.round(l.y);c.sx=x;c.sy=y;c.path=vPath(x,y,m.pos.x,m.pos.y);c.gx=m.pos.x;c.gy=m.pos.y;c.t0=t}
    const a=along(c.path,c.sx,c.sy,(t-c.t0)/1000*4.2);if(a.end){a.dir=m.pos.dir||0;a.act=m.pos.act}a.in=a.end&&(m.pos.act==='home'||m.pos.act==='farm');c.last=a;return a}
  const o=hs(m.id)%SLOT,k=Math.floor((t+o)/SLOT),e=(t+o)%SLOT;if(m.k!==k||!m.path){m.k=k;m.a=spotFor(m,k-1);m.b=spotFor(m,k);m.path=vPath(m.a[0],m.a[1],m.b[0],m.b[1])}
  const a=along(m.path,m.a[0],m.a[1],e/1000*2.6);if(a.end){a.x=m.b[0];a.y=m.b[1];a.dir=m.b[2];a.act=m.b[3];a.in=a.act==='home'}return a}
/* Demo neighbours */
/* Neighbours: every lot nobody has chosen has one, worked out from the lot number alone, so every PC shows the
   same neighbour and nothing is saved. They never chat or write anything. When a member chooses a lot, its
   neighbour moves out. */
const NM='Ana Ben Carlo Dina Ella Franz Gina Hiro Ivy Jomar Kenji Liza Marco Nina Omar Paolo Queenie Rico Sana Tess Uma Vic Wena Xander Yuki Zeny Aldo Bea Cris Dong Emi Fely Gab Hana Ian Joy Kiko Lance Mika Noel Olive Pia Ramon Sofia Tomas Ursula Vince Wally Yna Zoe'.split(' ');
const SPARE='Abby Bert Celia Dante Elsa Fidel Greta Hugo Inez Jules Karla Leo Mona Nico Ofelia Pedro Rosa Sid Trina Ugo Vera Wes Xyla Yvan Zara'.split(' ');let NAMES=[];
function botFor(i){const r=rng('bot'+i),q=n=>Math.floor(r()*n),some=(p,n)=>r()<p?1+q(n-1):0;
  const house={...basicHouse(),roof:q(ROOF.length),wall:q(WALL.length),door:q(DOOR.length),trim:q(TRIM.length),style:some(.35,7),top:q(6),win:some(.4,5),dst:some(.3,5),fence:some(.45,5),path:some(.4,5),yard:some(.5,14),yard2:some(.25,14),light:some(.2,4)};
  const room=basicRoom(),extra=['plant','rug','lamp','shelf','sofa','tv','fish','w_paint','w_clock'];for(let n=0;n<3;n++){const k=extra[q(extra.length)],x=q(8),y=k.startsWith('w_')?0:2+q(6);if(canPlace(room,k,x,y))room.items.push({k,x,y,c:0,hue:q(8)})}
  return{id:'bot-'+i,name:NM[i%NM.length],plot:i,online:false,house,room,garden:[0,1,2,3].map(()=>r()<.4?{k:q(4),w:3,lw:0}:null),pet:r()<.35?{k:q(5),c:q(8),n:''}:null}}
const LINES=['Good morning!','Lunch na!','Nice garden!','Done with my missions','Come visit my house','Break time','Coffee time','Have you seen the fountain?','Almost the weekend!','Busy day today','Who wants merienda?'];
const evLines=()=>EVENTS.slice(0,2).map(e=>`Don't forget: ${e.title}!`);
const moreLines=t=>[...WXL[weather(t)],...(FESTL[fest(t)]||[]),...evLines(),...(saleList().length?['There’s a sale on!','Did you see the sale?']:[])];
const BL={fish:['Fish are biting today','Caught one!','So calm by the water'],water:['My flowers need water','Look, a new bud!'],read:['Good book','Just one more chapter'],nap:['Zzz…'],dance:['Dance break!','Join me!'],stretch:['Stretch time','Keep moving!'],talk:['Did you hear?','Ha ha, true'],sweep:['Keeping it clean','So many leaves']};
/* Neighbours talk in speech bubbles only. Nothing they say goes to the chat or the shared drive. Each one may
   speak once per 40 s slot, decided by its id and the clock, so every PC shows the same bubble. */
const CHAT=40e3;function chatter(t){for(const m of members){if(!m.bot)continue;const a=m.at;if(!a||a.in)continue;const k=Math.floor((t+hs(m.id)%CHAT)/CHAT);if(m.ck===k)continue;const first=m.ck==null;m.ck=k;if(first)continue;
  const r=rng(m.id+':c'+k);if(r()<.22){const l=BL[a.act]&&r()<.6?BL[a.act]:[...LINES,...moreLines(t)];say(m,pick(r,l))}}}
const botReply=m=>{const a=m.at||{};return pick(Math.random,[`Hi ${me.name}!`,'Hello, neighbour!','Nice to see you!','Good day!',...(BL[a.act]||[]),...moreLines(now())])};
function demo(){setMembers([]);const r=rng('d'+Math.floor(now()/1e4));for(const m of members)if(m.online&&!m.pos){const s=spotFor(m,Math.floor(r()*1e6));m.pos={x:s[0],y:s[1],dir:s[2],act:s[3]};m.next=now()+4e3+r()*2e4}}
function demoTick(t){for(const m of members)if(m.online&&t>m.next){const s=spotFor(m,Math.floor(t/1000));m.pos={x:s[0],y:s[1],dir:s[2],act:s[3]};m.next=t+15e3+Math.random()*2e4;if(Math.random()<.2)emote(m,Math.floor(Math.random()*8))}}
const say=(m,s)=>{m.emo=null;m.bub={s:s.length>40?s.slice(0,40).replace(/\s+\S*$/,'')+'…':s,t:now()+8e3}};

/* ===== CHAT HISTORY ===== */
const LOGKEY='sankyo-village-chat-v1',LOGMAX=500;let log=[],unread=0;try{log=JSON.parse(localStorage.getItem(LOGKEY))||[]}catch(e){}
const isBot=id=>/^(demo|bot)-/.test(String(id));log=log.filter(m=>!isBot(m.id)); // sample neighbours never enter the chat
const saveLog=()=>{try{localStorage.setItem(LOGKEY,JSON.stringify(log))}catch(e){}};
function addLog(m,s,t=now()){if(isBot(m.id))return;log.push({id:m.id,n:m.name,s,t});log.sort((a,b)=>a.t-b.t);if(log.length>LOGMAX)log=log.slice(-LOGMAX);if(panel==='chat')drawLog();else if(m!==me){unread++;badge()}saveLog()}
const badge=()=>{$('#bT').textContent='Chat'+(unread?` (${unread>99?'99+':unread})`:'')};
const dkey=t=>new Date(t).toDateString(),dName=t=>{const f=new Date(t).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}),y=new Date();y.setDate(y.getDate()-1);return(dkey(t)===dkey(now())?'Today, ':dkey(t)===y.toDateString()?'Yesterday, ':'')+f},tName=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
function drawLog(end){const l=$('#log');if(!l)return;const stick=end||l.scrollHeight-l.scrollTop-l.clientHeight<60,y=l.scrollTop;let d='';l.innerHTML=log.map(m=>{let h='';if(dkey(m.t)!==d){d=dkey(m.t);h=`<div class="day"><span>${dName(m.t)}</span></div>`}return h+`<div class="msg ${m.id===me.id?'mine':''}"><canvas width="18" height="17" data-id="${esc(m.id)}"></canvas><div><b>${esc(m.id===me.id?me.name:m.n)}</b> <time datetime="${new Date(m.t).toISOString()}" title="${dName(m.t)}, ${tName(m.t)}">${tName(m.t)}</time><p>${esc(m.s)}</p></div></div>`}).join('')||'<p>No messages yet. Say hello to the village.</p>';
  l.querySelectorAll('canvas').forEach(c=>{const m=c.dataset.id===me.id?me:members.find(m=>m.id===c.dataset.id);if(m)c.getContext('2d').drawImage(chr(m.avatar,0,0),-1,0)});l.scrollTop=stick?l.scrollHeight:y}
function chatP(){unread=0;badge();openP('chat',hd('Village chat')+'<div id="log" role="log" tabindex="0" aria-label="Chat history"></div><form id="say2"><input maxlength="120" placeholder="Say something" aria-label="Say something"><button class="pri">Say</button></form>');drawLog(true);$('#say2').onsubmit=sendF}
function sendF(e){e.preventDefault();const i=e.target.querySelector('input'),s=i.value.trim();if(s){say(me,s);addLog(me,s);if(e.target.id==='say2')drawLog(true);}i.value='';if(e.target.id==='say')i.blur()}

/* ===== MISSIONS ===== */
const MIS={sweep:['Sweep leaf piles',6,25],weed:['Pull weeds',5,25],plant:['Plant seeds at home',2,20],water:['Water dry plants',4,25],fish:['Catch fish',2,30],visit:['Visit neighbours',2,20],greet:['Greet villagers',4,20]};
let BONUS=50; // all of today's missions done
let day='',today=[],litter=[];
function daily(){const d=new Date(),k=d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();if(k!==day){day=k;const r=rng(k+me.id),ex=['weed','water','fish','visit','greet'].filter(q=>q!=='water'||weather(d.getTime())!=='rain').sort(()=>r()-.5).slice(0,2);today=['sweep','plant',...ex];if(me.day!==k){me.day=k;me.prog={};me.paid={};me.extra=0;me.met=[];me.vis=[];save()}hud()}
  const b=Math.floor(now()/CONFIG.BATCH_MS);if(b!==me.batch||!litter.length){if(b!==me.batch){if(me.batch&&!scene&&!FARM.on&&!panel&&!fresh)dlg('New leaves, weeds and thirsty flowers have appeared.');me.batch=b;me.done={}}const r=rng(me.id+b),P=PLOTS[me.plot];litter=[];const seen=new Set();for(let i=0;litter.length<30&&i<3000;i++){const near=litter.length%2,x=near?Math.floor(P.x-8+r()*24):Math.floor(30+r()*34),y=near?Math.floor(P.y+5+r()*5):Math.floor(23+r()*13),k=litter.length%3===2?'weed':'sweep';if(x<4||x>89||seen.has(x+','+y)||!free(x,y))continue;const g=G[I(x,y)];if(k==='weed'?g!==0:g===0)continue;if(PLOTS.some(p=>x===p.x+3&&y>=p.y+4&&y<=p.y+6))continue;seen.add(x+','+y);litter.push({x,y,k,id:litter.length})}}}
const coin=n=>n+(n===1?' coin':' coins');
function extra(n){const g=Math.max(0,Math.min(n,CONFIG.DAILY_EXTRA-me.extra));me.extra+=g;me.coins+=g;return g?` +${coin(g)}.`:' (Daily limit for small jobs reached. Missions still pay.)'}
function gain(k,n,why){goalAdd(k);me.prog[k]=(me.prog[k]||0)+1;let s=why+extra(n);if(today.includes(k)&&me.prog[k]>=MIS[k][1]&&!me.paid[k]){me.paid[k]=1;me.coins+=MIS[k][2];s+=` Mission complete! +${MIS[k][2]} coins.`;if(today.every(q=>me.paid[q])&&BONUS){me.coins+=BONUS;s+=` All missions done today. +${BONUS} bonus!`}}SFX[s.includes('+')?'coin':'click']();dlg(s);hud();save()}
function hud(){$('#coins').textContent=me.coins+' coins';$('#mis').innerHTML=today.map(k=>{const[m,n]=MIS[k],p=Math.min(n,me.prog[k]||0),d=p>=n;return`<div class="ms ${d?'done':''}"><span>${m} <small>${p}/${n}</small></span>${d?'<span>Done</span>':`<button data-go="${k}">Go</button>`}</div>`}).join('')+goalHtml()+(saleText()?`<div class="ev sale-ev">${esc(saleText())}</div>`:'')+(EVENTS.length?`<div class="ev">${EVENTS.slice(0,3).map(e=>`📅 ${esc(e.title)}${e.time?' · '+fmtT(e.time):''}`).join('<br>')}</div>`:'')+'<div id="nx"></div><button id="hh" type="button" title="Treasure hunt: hints and leaderboard" hidden></button><button id="nw" type="button">What’s new today</button>';nxt();huntLine()}
const nxt=()=>{const e=$('#nx');if(e){const q=Math.ceil((CONFIG.BATCH_MS-now()%CONFIG.BATCH_MS)/1e3);e.textContent=`New leaves and weeds in ${Math.floor(q/60)}:${String(q%60).padStart(2,'0')}`}};
/* Rain waters my garden (checked once a second from the loop). */
function rainCare(t){if(!started||me.plot==null||weather(t)!=='rain')return;let ch=false;for(const q of me.garden)if(ready(q,t)){q.w++;q.lw=t;ch=true}if(ch)save()}
const ready=(g,t)=>g&&g.w<3&&(g.w===0||t-g.lw>=CONFIG.GROW_MS),stage=(g,t)=>g.w===0?0:g.w-(t-g.lw>=CONFIG.GROW_MS?0:1);
const bedDry=i=>!me.done['b'+i]&&weather()!=='rain'&&hs(me.id+me.batch+'b'+i)%2===0;

/* ===== PLAYER ===== */
let scene=null; // null = village, or the owner whose house you are in
const pl={x:0,y:0,dir:0,path:[],p:0,nx:null,then:null};let fishing=null,edit=null;
const homeSpot=()=>me.plot==null?[47,33]:[PLOTS[me.plot].x+3,PLOTS[me.plot].y+6];
[pl.x,pl.y]=homeSpot();
const okHere=()=>scene?rFree(scene.room):FARM.on?FARM.free:free,dims=()=>scene?[RW,RH]:FARM.on?[FARM.W,FARM.H]:[W,H];
function fade(f){const e=$('#fade');e.style.opacity=1;setTimeout(()=>{f();e.style.opacity=0},220)}
let busy=false;
function enter(o){if(busy)return;busy=true;stop();SFX.door();fade(()=>{busy=false;FARM.off();scene=o;sizeRoom(o.room);size();pl.x=RD[0];pl.y=RD[1]-1;pl.dir=1;o.oIn=o===me?false:o.online?false:locate(o,now()).in;o.ox=null;if(o.oIn){const s=[[2,6],[8,6],[5,4],[3,5],[7,5],[6,6]].find(([x,y])=>rFree(o.room)(x,y));o.ox=s||null}
  nav();if(o!==me){if(!me.vis.includes(o.id)){me.vis.push(o.id);gain('visit',2,`You visited ${o.name}'s house.`)}else dlg(`${o.name}'s house.`)}else dlg('Home sweet home. Use "Edit room" to place furniture.')})}
function leave(){if(busy)return;busy=true;stop();SFX.door();edit=null;closeP();const p=PLOTS[scene.plot];fade(()=>{busy=false;scene=null;size();pl.x=p.x+3;pl.y=p.y+5;pl.dir=0;nav()})}
function stop(){pl.path=[];pl.p=0;pl.nx=null;pl.then=null;fishing=null}
function goTo(x,y,then){const[w,h]=dims(),ok=okHere(),sx=pl.nx?pl.nx[0]:pl.x,sy=pl.nx?pl.nx[1]:pl.y;let p;if(ok(x,y))p=bfs(sx,sy,(i,j)=>i===x&&j===y,ok,w,h);else p=bfs(sx,sy,(i,j)=>Math.abs(i-x)+Math.abs(j-y)===1&&!(scene===null&&!FARM.on&&S[I(i,j)]),ok,w,h);if(!p)return false;fishing=null;pl.path=p;pl.then=()=>{if(pl.x!==x||pl.y!==y)face(x,y);if(then)then()};if(!p.length&&!pl.nx){const f=pl.then;pl.then=null;f()}return true}
const face=(x,y)=>{const a=x-pl.x,b=y-pl.y;pl.dir=Math.abs(a)>Math.abs(b)?(a>0?3:2):b<0?1:0};
const keys={};const DV=[[0,1],[0,-1],[-1,0],[1,0]];
function step(dt){if(busy)return;
  if(!pl.nx){let d=-1;if(keys.d)d=3;if(keys.a)d=2;if(keys.w)d=1;if(keys.s)d=0;
    if(d>=0){pl.path=[];pl.then=null;fishing=null;pl.dir=d;const x=pl.x+DV[d][0],y=pl.y+DV[d][1];if(okHere()(x,y))pl.nx=[x,y]}
    else if(pl.path.length){pl.nx=pl.path.shift();face(...pl.nx)}
    else if(pl.then){const f=pl.then;pl.then=null;f()}}
  if(pl.nx){pl.p+=dt*6;if(pl.p>=1){[pl.x,pl.y]=pl.nx;pl.nx=null;pl.p=0;pl.st=!pl.st;if(pl.st)SFX.step();
    if(FARM.on)FARM.arrive();else if(!scene){if(VM.atGate(pl.x,pl.y))FARM.enter();const P=PLOTS.find(p=>{const d=door(p);return d[0]===pl.x&&d[1]===pl.y});if(P){const o=owner(P.i);if(o)enter(o)}}
    else if(pl.x===RD[0]&&pl.y===RD[1]&&pl.dir===0)leave()}}}
const pos=()=>pl.nx?[pl.x+(pl.nx[0]-pl.x)*pl.p,pl.y+(pl.nx[1]-pl.y)*pl.p]:[pl.x,pl.y];

/* What the action button would do right now */
function action(){const t=now();if(fishing)return fishing.bite?{l:'Pull!',f:pull}:{l:'Waiting for a bite',f:()=>{fishing=null;dlg('Too early. The fish swam away.')}};if(FARM.on)return FARM.action();
  if(scene){if(scene!==me&&scene.ox&&Math.abs(scene.ox[0]-pl.x)+Math.abs(scene.ox[1]-pl.y)<=1)return{l:'Talk to '+scene.name,f:()=>greet(scene)};if(rItemAt(scene.room,pl.x+DV[pl.dir][0],pl.y+DV[pl.dir][1])>=0){const f=F[scene.room.items[rItemAt(scene.room,pl.x+DV[pl.dir][0],pl.y+DV[pl.dir][1])].k];if(!f.flat)return{l:'Look',f:()=>dlg(f.n+(scene===me?'. It looks good here.':`. ${scene.name} has good taste.`))}}return petAction()}
  const D=DV[pl.dir],cand=[[pl.x+D[0],pl.y+D[1]],[pl.x,pl.y],...DV.map(d=>[pl.x+d[0],pl.y+d[1]])];
  for(const[x,y]of cand){
    const L=litter.find(l=>l.x===x&&l.y===y&&!me.done[l.id]);if(L)return{l:L.k==='weed'?'Pull weed':'Sweep leaves',f:()=>{me.done[L.id]=1;fx(x,y,L.k==='weed'?'#5fae4a':'#e0923c');gain(L.k,2,L.k==='weed'?'Weed pulled.':'All clean here.')}};
    const gi=plots(PLOTS[me.plot]).findIndex(p=>p[0]===x&&p[1]===y);
    if(gi>=0){const g=me.garden[gi];if(!g)return{l:'Plant seed',f:()=>{me.garden[gi]={k:roll(FLOWER),w:0,lw:0};gain('plant',1,weather()==='rain'?'Seed planted. The rain will water it.':'Seed planted. Now water it.')}};
      if(ready(g,t))return{l:'Water',f:()=>{g.w++;g.lw=now();fx(x,y,'#5fb0ec');gain('water',1,'Watered.')}};
      if(stage(g,t)>=3)return{l:'Pick flower',f:()=>{me.garden[gi]=null;fx(x,y,FKC[g.k]);goalAdd('flower');SFX.catch();dlg('You picked '+collect('flower',g.k)+extra(15));hud();save()}};
      if(x===cand[0][0]&&y===cand[0][1])return{l:'Check plant',f:()=>dlg(`Growing. About ${Math.max(1,Math.ceil((CONFIG.GROW_MS-(t-g.lw))/60e3))} min until the next stage.`)}}
    const bi=BEDS.findIndex(b=>b[0]===x&&b[1]===y);if(bi>=0&&bedDry(bi))return{l:'Water flowers',f:()=>{me.done['b'+bi]=1;fx(x,y,'#5fb0ec');gain('water',2,'The village flowers look happier.')}}}
  const[fx0,fy0]=cand[0];if(fx0>=0&&fy0>=0&&fx0<W&&fy0<H&&G[I(fx0,fy0)]===2)return{l:'Fish',f:()=>{fishing={at:t+1500+Math.random()*3500,x:fx0,y:fy0};SFX.splash()}};
  for(const m of members){const a=m.at;if(a&&!a.in&&Math.abs(a.x-pl.x)+Math.abs(a.y-pl.y)<=1.3)return{l:'Talk to '+m.name,f:()=>{face(Math.round(a.x),Math.round(a.y));greet(m)}}}
  if(statueOn&&fx0===STATUE[0]&&fy0===STATUE[1])return{l:'Look at statue',f:()=>dlg('A gold statue for reaching the village goal together. It stays until the end of next week.')};
  if(fy0===BOARD[1]&&(fx0===43||fx0===44))return{l:'Read board',f:()=>{$('#stat').open=true;const q=goalNow();dlg(`Notice board: ${GOAL_ON?`${q.txt} (${q.tot}/${q.n} so far). `:''} ${EVENTS.length?'Today: '+EVENTS.map(e=>e.title+(e.time?' at '+fmtT(e.time):'')).join(', ')+'. ':''}${BONUS?`Finish all ${today.length} of your missions today for a ${BONUS} coin bonus.`:''}`)}};
  return petAction()}
function pull(){fishing=null;SFX.catch();gain('fish',4,'You caught '+collect('fish',roll(FISH,weather()==='rain'?1:0)))}
function greet(m){const a=m.at||{},doing=scene?'relaxing at home':a.act?ACT[a.act]:'out for a walk',first=!me.met.includes(m.id);if(first)me.met.push(m.id);
  if(m.bot){say(m,botReply(m));const txt=`${m.name} waves at you. They're ${doing}.`;if(first)gain('greet',1,txt);else dlg(txt);return}
  if(first)gain('greet',1,`You said hi to ${m.name}.`);personP(m)}
/* A member's card: picture, what they are doing, and a private message. The message opens a DM in Sankyo Chat;
   DMs never show in the village. */
const stateOf=m=>m.online?(m.away?'away':'on'):'',stateName=m=>m.online?(m.away?'Away':'Online'):'Offline';
function personP(m){const a=m.at||{},doing=m.online&&m.away?'taking a break':a.act==='farm'?ACT.farm:scene===m||a.in?'relaxing at home':a.act?ACT[a.act]:'out for a walk';
  openP('person',hd(esc(m.name))+`<canvas class="pv" width="88" height="34" style="width:264px;height:102px" aria-hidden="true"></canvas><p class="ps"><span class="dot ${stateOf(m)}"></span>${stateName(m)}, ${doing}.</p>${m.status?`<p>💬 ${esc(m.status)}</p>`:''}${m.plot!=null?`<p>Lives on ${esc(lotName(m.plot).toLowerCase())}.</p>`:''}<div class="row"><button class="pri" data-dm="${esc(m.id)}">Send message</button><button data-pf="${esc(m.id)}">Profile</button><button data-gift="${esc(m.id)}">Give a gift</button>${m.plot!=null&&scene!==m?`<button data-v="${esc(m.id)}">Visit house</button>`:''}</div><p><small>Send message opens a private chat with ${esc(m.name)} in Sankyo Chat. It never shows in the village.</small></p>`);
  const c=$('.pv').getContext('2d');[0,2,1,3].forEach((d,i)=>c.drawImage(chr(m.avatar,d,0),i*22+1,5))}
let parts=[];const fx=(x,y,c)=>{for(let i=0;i<9;i++)parts.push({x:x*T+8,y:y*T+8,vx:(Math.random()-.5)*50,vy:-20-Math.random()*45,c,t:.6})};
function goMission(k){if(scene||FARM.on){if(k==='visit'){people();return}(scene?leave:FARM.leave)();setTimeout(()=>goMission(k),500);return}
  const near=a=>a.map(p=>[Math.abs(p[0]-pl.x)+Math.abs(p[1]-pl.y),p]).sort((a,b)=>a[0]-b[0]).map(p=>p[1]);let c=[];const t=now(),mine=plots(PLOTS[me.plot]);
  if(k==='sweep'||k==='weed')c=litter.filter(l=>l.k===k&&!me.done[l.id]).map(l=>[l.x,l.y]);
  if(k==='plant')c=mine.filter((p,i)=>!me.garden[i]);
  if(k==='water')c=[...mine.filter((p,i)=>ready(me.garden[i],t)),...BEDS.filter((b,i)=>bedDry(i))];
  if(k==='fish')c=SPOTS.filter(s=>s[3]==='fish').map(s=>[s[0]+DV[s[2]][0],s[1]+DV[s[2]][1]]);
  if(k==='greet')c=members.filter(m=>m.at&&!m.at.in&&!m.at.mv&&!me.met.includes(m.id)).map(m=>[Math.round(m.at.x),Math.round(m.at.y)]);
  if(k==='visit'){people();return}
  for(const p of near(c))if(goTo(...p))return;dlg('Nothing left for this right now. New ones appear every 10 minutes.')}

/* ===== COLLECTION BOOK ===== */
const RAR=['Common','Rare','Very rare','Legendary'],RCOL=['#5d6484','#2f6fc4','#b8620a','#a3329b'];
/* Some fish and flowers only come out at certain times (the 5th value of each entry): the weather of the day
   (the same on every PC), the morning or afternoon, or Fridays. A flower's kind is decided when its seed is planted. */
const WHEN={rain:['🌧 Rainy days',()=>weather()==='rain'],sun:['☀️ Sunny days',()=>weather()==='sun'],cloud:['☁️ Cloudy days',()=>weather()==='cloud'],wind:['🍃 Windy days',()=>weather()==='wind'],
  am:['🌅 Mornings',()=>hourNow()<12],pm:['🌇 Afternoons',()=>hourNow()>=12],fri:['📅 Fridays',()=>new Date(now()).getDay()===5]};
const isOut=c=>!c||!WHEN[c]||WHEN[c][1]();
const FISH=[['Tilapia',0,'#8fa3b5','#c9d6df'],['Bangus',0,'#a9bccb','#eef4f8'],['Carp',0,'#a9854a','#dcc08a'],['Goldfish',0,'#f08a32','#ffc46b'],['Catfish',0,'#5b5f70','#8e93a5'],['Mudfish',0,'#6b5a3e','#a3906a'],['Tiny shrimp',0,'#f29a86','#ffd0c2'],['Old boot',0,'#7b5232','#a87446'],['Koi',1,'#ffffff','#e8574a'],['Eel',1,'#4b6b4a','#8fae6d'],['Pufferfish',1,'#f2cf5b','#fff6d2'],['Turtle',1,'#4fa564','#8fd18a'],['Crab',1,'#d9483b','#f58a6f'],['Golden koi',2,'#f2b81f','#fff0a0'],['Arowana',2,'#c2473b','#ffb36b'],['Moonfish',2,'#7f8fe8','#e6ecff'],
  ['Sardine',0,'#9fb4c8','#e3ecf3'],['Tadpole',0,'#4a4f5e','#7d8496','rain'],['Lapu-lapu',1,'#c2473b','#f0a07a'],['Glow squid',1,'#9d7be8','#d8ffef','cloud'],['Frog',1,'#5fae4f','#d6efb0','rain'],
  ['Ghost fish',1,'#dfe6f2','#ffffff','am'],['Swordfish',2,'#3f62b8','#cfe0f5'],['Starfish',2,'#f08a32','#ffd27a','fri'],['Pearl oyster',2,'#9aa0ab','#fff6f0','pm'],
  ['Dragon fish',3,'#3f9a57','#e8b93a','rain'],['Rainbow fish',3,'#5aa9f0','#ffffff','sun'],['Crystal carp',3,'#a8dcf5','#ffffff','wind']];
const FLOWER=[['Pink daisy',0,'#f2577a'],['Yellow daisy',0,'#ffcf3d'],['Violet daisy',0,'#8c7bf0'],['Orange daisy',0,'#ff8a3c'],['White lily',0,'#ffffff'],['Coral bloom',0,'#ff9a8a'],['Blue star',1,'#4f9df0'],['Mint bell',1,'#6fdcb4'],['Black tulip',1,'#4a3b63'],['Golden rose',2,'#f7b51f'],['Rainbow bloom',2,'#ff6fae'],
  ['Red tulip',0,'#e8413c'],['Sunflower',0,'#ffcf3d',0,'sun'],['Lavender',0,'#a98be8'],['Rain lily',1,'#f6b6d0',0,'rain'],['Morning glory',1,'#5a7ef0',0,'am'],['Blue tulip',1,'#4f7fd1'],
  ['Wind poppy',1,'#ff5d3c',0,'wind'],['Moon lily',2,'#e8ecff',0,'pm'],['Fire lily',2,'#ff6a1f',0,'sun'],['Friday orchid',2,'#d06fe0',0,'fri'],['Crystal rose',3,'#bfe8ff',0,'cloud'],['Dragon bloom',3,'#d9483b',0,'rain']];
const fishC=FISH.map(([n,q,a,b],i)=>{const v=mk(28,20),c=v.getContext('2d'),d=sh(a,-.22);
  if(n==='Tiny shrimp'){for(let j=0;j<7;j++)disc(c,j%2?a:d,20-j*2,7+Math.round((j*j)/6),3);R(c,b,18,6,3,1);R(c,INK,21,6);R(c,d,22,3,4,1);R(c,d,23,5,3,1)}
  else if(n==='Old boot'){R(c,a,8,2,8,11);R(c,a,8,10,14,6);R(c,b,8,2,8,2);R(c,d,7,15,16,2);R(c,'#f3e3c8',12,6,3,1);R(c,'#f3e3c8',12,9,3,1)}
  else if(n==='Tadpole'){for(let x=2;x<15;x++){const y=10+Math.round(Math.sin(x/1.8)*2);R(c,d,x,y-(x>8?1:0),1,x>8?3:2)}disc(c,a,18,10,5,4);R(c,b,15,12,5,1);R(c,'#fff',20,8,2,2);R(c,INK,21,8)}
  else if(n==='Frog'){disc(c,a,14,12,8,5);disc(c,b,14,14,5,2);for(const x of[9,19]){disc(c,a,x,6,3);R(c,'#fff',x-1,5,2,2);R(c,INK,x,5)}R(c,d,3,15,6,2);R(c,d,19,15,6,2);R(c,INK,11,11,6,1)}
  else if(n==='Glow squid'){disc(c,a,9,10,7,4);R(c,d,1,8,3,5);for(let j=0;j<5;j++)R(c,a,15,6+j*2,10-(j%2)*3,1);for(const[x,y]of[[5,9],[9,11],[12,8],[7,12]])R(c,b,x,y);R(c,INK,14,9)}
  else if(n==='Starfish'){for(let t=0;t<5;t++){const g=t/5*6.28-1.57;for(let r=0;r<9;r++)disc(c,r<5?a:d,Math.round(14+Math.cos(g)*r),Math.round(10+Math.sin(g)*r),Math.max(1,3-Math.floor(r/3)))}disc(c,b,14,10,2);for(const[x,y]of[[14,5],[18,9],[10,9]])R(c,b,x,y)}
  else if(n==='Pearl oyster'){disc(c,d,14,13,10,4);disc(c,a,14,12,10,3);for(let x=6;x<23;x+=3)R(c,d,x,10,1,4);disc(c,'#e8d9e8',14,8,9,3);disc(c,b,14,9,3);R(c,'#fff',13,8)}
  else if(n==='Eel'){for(let x=2;x<26;x++){const y=9+Math.round(Math.sin(x/3.4)*4);R(c,a,x,y-2,1,5);R(c,b,x,y+1,1,2)}R(c,INK,23,7,1,1)}
  else if(n==='Turtle'){disc(c,b,22,11,3);for(const x of[7,17])R(c,b,x,14,4,3);disc(c,d,13,10,8,6);disc(c,a,13,9,7,5);for(const[x,y]of[[9,8],[13,6],[17,9],[12,11]])disc(c,b,x,y,1);R(c,INK,23,10)}
  else if(n==='Crab'){disc(c,d,14,11,7,5);disc(c,a,14,10,7,4);for(const x of[4,23]){disc(c,a,x,6,3);R(c,INK,x,3,1,3)}for(const x of[6,9,18,21])R(c,d,x,15,2,3);R(c,INK,11,5,1,3);R(c,INK,16,5,1,3);R(c,b,10,9,4,1)}
  else if(n==='Pufferfish'){for(let j=0;j<10;j++){const t=j/10*6.28;R(c,d,Math.round(14+Math.cos(t)*9),Math.round(10+Math.sin(t)*8),2,2)}disc(c,a,14,10,7);disc(c,b,14,13,5,3);R(c,d,4,8,4,4);R(c,INK,17,7,2,2);R(c,INK,20,11,2,1)}
  else{const h=n==='Moonfish'?8:n==='Sardine'?3:n==='Bangus'||n==='Arowana'||n==='Swordfish'?4:5;for(let j=0;j<6;j++){R(c,d,2+j,9-5+j,1,11-j*2)}disc(c,a,15,10,9,h);disc(c,b,15,10+Math.ceil(h/2),7,Math.max(1,h-3));R(c,sh(a,.3),10,10-h+2,9,1);R(c,d,12,10-h-2,6,3);R(c,d,13,11,4,2);R(c,'#fff',20,8,2,2);R(c,INK,21,8,1,2);
    if(n==='Koi'){disc(c,b,11,8,3,2);disc(c,b,18,6,2,1);disc(c,b,14,12,2,1)}if(n==='Golden koi'){for(const[x,y]of[[9,7],[13,6],[16,10],[11,11]])R(c,'#fffbe0',x,y,2,1)}if(n==='Catfish'){R(c,d,23,12,4,1);R(c,d,22,14,4,1)}if(n==='Tilapia')for(const x of[10,13,16])R(c,d,x,7,1,6);if(n==='Arowana')for(const x of[8,11,14,17])R(c,b,x,8,2,2);if(n==='Mudfish')for(const x of[9,13,17])R(c,d,x,9,2,3);if(n==='Moonfish'){disc(c,'#fff6c9',13,8,3);disc(c,a,15,7,3)}
    if(n==='Lapu-lapu')for(const[x,y]of[[9,8],[12,11],[15,7],[17,11],[19,9]])R(c,sh(a,-.35),x,y);if(n==='Swordfish')R(c,d,23,9,5,1);if(n==='Ghost fish')for(const x of[10,13,16])R(c,'#b9c3d4',x,7,1,6);
    if(n==='Rainbow fish')['#ff5d6c','#ffcf3d','#5fd08a','#5aa9f0','#b07bf0'].forEach((q,j)=>R(c,q,8+j*3,7,2,6));
    if(n==='Dragon fish'){for(const x of[9,12,15,18])R(c,b,x,10-h-3,2,2);R(c,b,22,13,5,1);R(c,b,22,7,5,1)}
    if(n==='Crystal carp')for(const[x,y]of[[9,8],[14,6],[18,11],[11,12],[4,2],[25,4]])R(c,'#fff',x,y)}
  outline(c);return v});
const flowerC=FLOWER.map((f,i)=>{const v=mk(28,20);plant(v.getContext('2d'),6,5,3,i);return v});
/* Legendary about 1 in 170, very rare 1 in 33, rare 1 in 4; rain (boost) helps fish. Only what is out right now
   can be found; if nothing of that rarity is out, the next rarer-to-commoner one is used. */
const roll=(a,boost=0)=>{const ok=[...a.keys()].filter(i=>isOut(a[i][4])),q=Math.random();let k=q<.006+boost*.006?3:q<.036+boost*.04?2:q<.256+boost*.12?1:0;
  for(;k>=0;k--){const s=ok.filter(i=>a[i][1]===k);if(s.length)return pick(Math.random,s)}return 0};
const bookDone=k=>Object.keys(me.book[k]).length>=(k==='fish'?FISH:FLOWER).length;
/* Adds to the book and returns the words to show */
function collect(k,i){const a=(k==='fish'?FISH:FLOWER)[i],b=me.book[k],first=!b[i],had=bookDone(k);b[i]=first?[1,now()]:[b[i][0]+1,b[i][1]];
  let s=(a[1]===3?'✨ ':'')+(/^[AEIOU]/.test(a[0])?'an ':'a ')+a[0]+'!'+(a[1]?` ${RAR[a[1]]}!`:'')+(first?' New in your book!':'');if(!had&&bookDone(k))s+=' Page complete! Your trophy is in Edit room, Starter.';return s}
let btab='fish';
function bookP(){const a=btab==='fish'?FISH:FLOWER,b=me.book[btab],cs=btab==='fish'?fishC:flowerC,n=Object.keys(b).length;
  openP('book',hd('Collection book')+tabs(btab,[['fish',`Fish ${Object.keys(me.book.fish).length}/${FISH.length}`],['flower',`Flowers ${Object.keys(me.book.flower).length}/${FLOWER.length}`]])+`<p>${n===a.length?'Page complete! Your gold trophy is in Edit room, Starter.':btab==='fish'?'Catch fish at the pond. Find them all to earn a gold trophy.':'Plant seeds and pick the flowers. Find them all to earn a gold trophy.'}</p>`+`<p><small>Some only come out on certain days or at certain times: look for the hint under each one.</small></p>`+[0,1,2,3].map(q=>`<h3 style="color:${RCOL[q]}">${RAR[q]}</h3><div class="row">${a.map((f,i)=>f[1]!==q?'':`<div class="bk ${b[i]?'':'no'}" ${b[i]?`title="First found ${dName(b[i][1])}"`:''}><canvas width="28" height="20" data-c="${i}"></canvas>${b[i]?f[0]:'???'}${WHEN[f[4]]?`<small class="${isOut(f[4])?'now':''}">${WHEN[f[4]][0]}</small>`:''}<b>${b[i]?'x'+b[i][0]:'&nbsp;'}</b></div>`).join('')}</div>`).join(''));
  document.querySelectorAll('.bk canvas').forEach(c=>{const x=c.getContext('2d'),i=+c.dataset.c;x.drawImage(cs[i],0,0);if(!b[i]){x.globalCompositeOperation='source-in';R(x,'#b9bccb',0,0,28,20)}})}

/* ===== GUESTBOOK =====
   Everyone stores only the notes and hearts THEY gave. A house's guestbook is
   collected from all members, so nobody writes into another person's file. */
const everyone=()=>[me,...members,...writers],nkey=n=>n.by.id+':'+n.t;
const notesFor=o=>everyone().flatMap(m=>(m.notes||[]).filter(n=>n.to===o.id).map(n=>({to:n.to,s:String(n.s).slice(0,80),t:n.t,by:m}))).filter(n=>!(o.hide||[]).includes(nkey(n))&&!GONE.has(nkey(n))).sort((a,b)=>b.t-a.t);
const heartsFor=o=>everyone().filter(m=>(m.hearts||[]).includes(o.id)).length;
const newNotes=()=>notesFor(me).filter(n=>n.by!==me&&n.t>me.gbSeen).length;
const when=t=>`${dName(t).replace(/^(Today|Yesterday), .*/,'$1')}, ${tName(t)}`;
function giftRow(q,o){const mine=o===me,shut=mine&&!me.got.includes(gkey(q));return`<div class="gn gift"><canvas width="18" height="17" data-id="${esc(q.by.id)}"></canvas><div><b>${esc(q.by.name)}</b> <time>${when(q.t)}</time><p>🎁 ${shut?'Sent you a gift':(mine?'Gave you ':'Gave '+esc(o.name)+' ')+esc(aan(giftName(q)))}${q.s?`: “${esc(q.s)}”`:''}</p></div>${shut?`<button class="pri" data-open="${esc(gkey(q))}">Open</button>`:''}</div>`}
function guestP(){const o=scene;if(!o||o.bot)return;const mine=o===me,L=notesFor(o),G2=giftsFor(o),h=heartsFor(o),td=me.notes.find(n=>n.to===o.id&&dkey(n.t)===dkey(now())),liked=me.hearts.includes(o.id);
  if(mine){me.gbSeen=now();nav();save()}
  openP('guest',hd(mine?'My guestbook':esc(o.name)+"'s guestbook")+`<p>${h===1?'1 heart':h+' hearts'}, ${L.length===1?'1 note':L.length+' notes'}${G2.length?`, ${G2.length===1?'1 gift':G2.length+' gifts'}`:''}</p>`+(mine?'':`<p class="row"><button data-heart class="${liked?'on':''}" aria-pressed="${liked}">${liked?'You gave a heart':'Give a heart'}</button><button data-gift="${esc(o.id)}">Give a gift</button></p>`+(td?'<p>You left a note today. You can write another one tomorrow.</p>':'<form id="gf"><input maxlength="80" placeholder="Write a short note" aria-label="Write a short note"><button class="pri">Leave note</button></form>'))+
   (L.length+G2.length?[...L,...G2.map(q=>({...q,gift:1}))].sort((a,b)=>b.t-a.t).map(n=>n.gift?giftRow(n,o):`<div class="gn"><canvas width="18" height="17" data-id="${esc(n.by.id)}"></canvas><div><b>${esc(n.by.name)}</b> <time>${dName(n.t).replace(/^(Today|Yesterday), .*/,'$1')}, ${tName(n.t)}</time><p>${esc(n.s)}</p></div>${n.by===me?`<button data-del="${n.t}">Delete</button>`:mine?`<button data-hide="${esc(nkey(n))}">Hide</button>`:MOD?`<button data-rm="${esc(nkey(n))}" title="Remove this note for everyone (admin)">Remove</button>`:''}</div>`).join(''):`<p>${mine?'No notes yet. Visitors can leave one here.':'No notes yet. Be the first!'}</p>`));
  document.querySelectorAll('.gn canvas').forEach(c=>{const m=everyone().find(m=>m.id===c.dataset.id);if(m)c.getContext('2d').drawImage(chr(m.avatar,0,0),-1,0)});
  const f=$('#gf');if(f)f.onsubmit=e=>{e.preventDefault();const s=f.querySelector('input').value.trim();if(!s)return;me.notes.push({to:o.id,s,t:now()});if(me.notes.length>100)me.notes=me.notes.slice(-100);save();guestP()}}

/* ===== GIFTS =====
   Give a coworker a fish or flower you have a spare of (you always keep one of each), or furniture you pay for.
   Like guestbook notes, a gift is kept in the GIVER's file (me.gifts, the last 60); it shows in the receiver's
   guestbook. Opening it adds it to their book, or to Edit room, Gifts (me.inv), and records it as opened in their
   own file (me.got). */
let gtab='fish',gsel=null,gto=null,gnote='';
const GIFT_MAX=60,gkey=q=>q.by.id+':'+q.t,aan=s=>(/^[aeiou]/i.test(s)?'an ':'a ')+s;
const giftsFor=o=>everyone().flatMap(m=>m===o?[]:(m.gifts||[]).filter(q=>q.to===o.id).map(q=>({...q,by:m}))).sort((a,b)=>b.t-a.t);
const newGifts=()=>giftsFor(me).filter(q=>!me.got.includes(gkey(q)));
const giftName=q=>q.k==='fur'?F[q.i].n.toLowerCase():(q.k==='fish'?FISH:FLOWER)[q.i][0];
function openGift(q){const k=gkey(q);if(me.got.includes(k))return'';me.got=[...me.got,k].slice(-300);SFX.gift();let s;
  if(q.k==='fur'){me.inv.push(q.i);s=`${q.by.name} gave you ${aan(giftName(q))}! Place it from Edit room, Gifts.`}else s=`${q.by.name} gave you ${collect(q.k,q.i)}`;hud();save();return s}
function giftP(m){if(m)gto=m;m=gto;if(!m)return;const spare=k=>Object.keys(me.book[k]).map(Number).filter(i=>me.book[k][i][0]>=2);let b;
  if(gtab==='fur')b=Object.keys(F).filter(k=>F[k].p>0&&!EARN[k]).map(k=>card(`data-gk="fur" data-gi="${k}"`,F[k].c,F[k].n,F[k].p,gsel&&gsel.i===k,F[k].lp)).join('');
  else{const a=gtab==='fish'?FISH:FLOWER,cs=gtab==='fish'?fishC:flowerC,l=spare(gtab);b=l.length?l.map(i=>card(`data-gk="${gtab}" data-gi="${i}"`,cs[i],a[i][0],me.book[gtab][i][0]-1+' spare',gsel&&gsel.k===gtab&&gsel.i===i)).join(''):`<p>${gtab==='fish'?'No spare fish yet. Catch the same kind twice and you can give one away.':'No spare flowers yet. Pick the same kind twice and you can give one away.'}</p>`}
  const cost=gsel&&gsel.k==='fur'?F[gsel.i].p:0,poor=cost>me.coins,msg=!gsel?'Choose a gift below. You always keep one of each fish and flower.':poor?`${F[gsel.i].n}: ${cost} coins. ${need(cost)}`:`Give ${esc(aan(giftName(gsel)))}${cost?` for ${cost} coins`:''} to ${esc(m.name)}?`;
  openP('gift',hd('Gift for '+esc(m.name))+`<div id="hint"><span>${msg}</span><form id="gfm" class="row"><input maxlength="60" value="${esc(gnote)}" placeholder="Add a short note (optional)" aria-label="Note with the gift"><button class="pri"${!gsel||poor?' disabled':''}>Send gift</button></form></div>${tabs(gtab,[['fish','Fish'],['flower','Flowers'],['fur','Furniture']])}<div class="row">${b}</div>`);drawTh();
  const f=$('#gfm');f.querySelector('input').oninput=e=>{gnote=e.target.value};f.onsubmit=e=>{e.preventDefault();sendGift(m,gnote.trim())}}
function sendGift(m,s){const q=gsel;if(!q)return;if(q.k==='fur'){const p=F[q.i].p;if(me.coins<p)return;me.coins-=p}else{const e=me.book[q.k][q.i];if(!e||e[0]<2)return;e[0]--}
  me.gifts.push({to:m.id,k:q.k,i:q.i,t:now(),s:s.slice(0,60)});if(me.gifts.length>GIFT_MAX)me.gifts=me.gifts.slice(-GIFT_MAX);gsel=null;gnote='';SFX.gift();hud();save();closeP();dlg(`🎁 Your gift is on its way. ${m.name} can open it from their guestbook.`)}
/* New gifts that arrive while I'm in the village: say so once. */
const pinged=new Set();function giftPing(quiet){for(const q of newGifts()){const k=gkey(q);if(pinged.has(k))continue;pinged.add(k);if(!quiet){SFX.gift();dlg(`🎁 ${q.by.name} sent you a gift! Open it from “What’s new today” or your guestbook.`)}}nav()}

/* ===== VILLAGE GOAL =====
   One goal a week for everybody together, picked from the week number so every PC agrees. Each person keeps only
   their own count (me.wk); the total adds up everyone's files. The target grows with the number of members, counting at least GOAL_MIN people. When
   the total reaches it, everyone who helped gets GOAL_PAY coins, and a gold statue stands in the plaza for the rest of
   that week and all of the next (me.won lists the weeks a person saw the goal reached). */
const GOALS={fish:['Catch {n} fish together',10],flower:['Pick {n} flowers together',4],sweep:['Clean up {n} leaf piles and weeds together',25]},STATUE=[49,28];
let GOAL_PAY=100,GOAL_MIN=5,GOAL_ON=true,GOAL_KIND='auto',statueOn=false,lastGoal='';
const weekKey=(t=now())=>{const d=new Date(t);return Math.floor((Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)+3)/7)};
const goalKind=w=>GOALS[GOAL_KIND]?GOAL_KIND:Object.keys(GOALS)[hs('goal'+w)%3];
function goalNow(){const w=weekKey(),k=goalKind(w),[txt,per]=GOALS[k],people=1+members.filter(m=>!m.bot).length+writers.length,n=Math.ceil(per*Math.max(GOAL_MIN,people)/5)*5;let tot=0;for(const m of everyone())if(m.wk&&m.wk.w===w)tot+=m.wk.n;return{w,k,n,tot:Math.min(tot,n),done:tot>=n,txt:txt.replace('{n}',n)}}
const myWk=()=>{const w=weekKey();if(me.wk.w!==w)me.wk={w,n:0,paid:0};return me.wk};
function goalAdd(k){if(!GOAL_ON)return;if(k==='weed')k='sweep';if(goalKind(weekKey())===k)myWk().n++}
function goalCheck(){if(!GOAL_ON||!started||me.plot==null)return;const q=goalNow();if(!q.done)return;const wk=myWk();let ch=false;if(!me.won.includes(q.w)){me.won=[...me.won,q.w].slice(-10);ch=true}
  if(wk.n>0&&!wk.paid){wk.paid=1;me.coins+=GOAL_PAY;SFX.coin();dlg(`🏆 The village reached this week's goal: ${q.txt.toLowerCase()}! Thanks for helping: +${GOAL_PAY} coins. A gold statue now stands in the plaza.`);hud();ch=true}if(ch)save()}
const statueNow=()=>{const w=weekKey();return everyone().some(m=>Array.isArray(m.won)&&(m.won.includes(w)||m.won.includes(w-1)))};
const goalHtml=()=>{if(!GOAL_ON){lastGoal='off';return''}const q=goalNow();lastGoal=q.tot+'/'+q.n;return`<div class="goal${q.done?' done':''}" title="A goal for the whole village this week. Everyone who helps gets ${GOAL_PAY} coins when it's reached."><span>🏆 ${q.txt}${q.done?' · Done!':''}</span><small>${q.tot}/${q.n}</small><span class="bar" aria-hidden="true"><i style="width:${Math.round(q.tot/q.n*100)}%"></i></span></div>`};
/* The goal total changes when other people's files do: redraw the panel only then (so keyboard focus isn't lost). */
const goalRefresh=()=>{if(!GOAL_ON)return;const q=goalNow();if(q.tot+'/'+q.n!==lastGoal)hud()};

/* ===== WHAT'S NEW TODAY =====
   Shown when I come into the village for the first time each day, or when a gift is waiting. Also from the button at
   the bottom of the missions panel. */
const fmtT=s=>{const[h,m]=s.split(':').map(Number);return new Date(2000,0,1,h,m).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})};
function newsP(){const w=weather(),fe=fest(),q=goalNow(),gs=newGifts(),nn=newNotes(),ln=loyNew.splice(0);if(me.newsDay!==dayKey()){me.newsDay=dayKey();save()}
  openP('news',hd('Today in the village')+(FESTN[fe]?`<p><b>${FESTN[fe]}</b></p>`:'')+saleBar()+
   `<h3>Weather</h3><p>${WX[w][1]} ${WX[w][0]}. ${WX[w][2]}</p>`+(n=>n?`<p><small>🎣 ${n} ${n===1?'kind':'kinds'} of fish and flowers only come out ${WHEN[w][0].replace(/^\S+ /,'on ').toLowerCase()}.</small></p>`:'')([...FISH,...FLOWER].filter(f=>f[4]===w).length)+
   FARM.news()+
   (EVENTS.length?`<h3>On the calendar today</h3>${EVENTS.map(e=>`<p>📅 <b>${esc(e.title)}</b>${e.time?' at '+fmtT(e.time):''}${e.place?', '+esc(e.place):''}</p>`).join('')}`:'')+
   (gs.length?`<h3>Gifts for you</h3>${gs.map(q=>`<div class="gn gift"><canvas width="18" height="17" data-id="${esc(q.by.id)}"></canvas><div><b>${esc(q.by.name)}</b> sent you a gift${q.s?`<p>“${esc(q.s)}”</p>`:''}</div><button class="pri" data-open="${esc(gkey(q))}">Open</button></div>`).join('')}`:'')+
   (nn?`<p>📝 ${nn===1?'1 new note':nn+' new notes'} in your guestbook. Go home to read ${nn===1?'it':'them'}.</p>`:'')+
   (ln.length?`<h3>🎉 New exclusive reward</h3><p>You logged in on ${LOY_AT[ln[ln.length-1]]} workdays and earned ${loyNames(ln)}. Choose the pet in Avatar and the roof in House.</p>`:'')+
   `<h3>Exclusive rewards</h3><p>📅 ${loyLine()}</p>`+
   `<h3>Your missions</h3>${today.map(k=>{const[m,n]=MIS[k],p=Math.min(n,me.prog[k]||0);return`<p>${p>=n?'✅':'⬜'} ${m} <small>${p}/${n}</small></p>`}).join('')}${BONUS?`<p><small>Finish all of them for a ${BONUS} coin bonus.</small></p>`:''}`+
   (GOAL_ON?`<h3>Village goal this week</h3><p>🏆 ${q.txt}: ${q.tot}/${q.n}${q.done?'. Reached!':''}</p><p><small>Everyone who helps gets ${GOAL_PAY} coins when the village reaches it.</small></p>`:'')+
   `<p><button class="pri" data-x>Let’s go!</button></p>`);
  document.querySelectorAll('#pan .gn canvas').forEach(c=>{const m=everyone().find(m=>m.id===c.dataset.id);if(m)c.getContext('2d').drawImage(chr(m.avatar,0,0),-1,0)})}

/* ===== EMOTES ===== */
const EMO=['Wave','Laugh','Heart','Clap','Coffee break','Sleepy','Idea','Music'];
const emoC=EMO.map((n,i)=>{const v=mk(15,15),c=v.getContext('2d'),face=()=>{disc(c,'#e0a21f',7,7,6);disc(c,'#ffd84a',7,6,5)},sk='#f6c9a0',s2='#d99a6c';
  if(i===0){R(c,sk,4,6,7,6);for(let j=0;j<4;j++)R(c,sk,4+j*2,2+(j===0||j===3?1:0),1,5);R(c,sk,2,7,2,3);R(c,s2,4,11,7,1);R(c,'#4f7fd1',12,2,1,3);R(c,'#4f7fd1',1,2,1,3)}
  if(i===1){face();R(c,INK,3,5,3,1);R(c,INK,8,5,3,1);R(c,INK,4,8,7,1);R(c,'#a8323a',5,9,5,2);R(c,'#6bbcf0',2,6,1,2);R(c,'#6bbcf0',12,6,1,2)}
  if(i===2){disc(c,'#e8485f',4,5,3);disc(c,'#e8485f',10,5,3);for(let j=0;j<7;j++)R(c,'#e8485f',1+j,6+j,13-j*2,1);R(c,'#ffb3bf',3,3,2,2)}
  if(i===3){R(c,sk,2,5,5,7);R(c,sk,8,5,5,7);R(c,s2,6,5,1,7);R(c,s2,8,5,1,7);R(c,'#f7a520',7,0,1,3);R(c,'#f7a520',3,1,1,2);R(c,'#f7a520',11,1,1,2)}
  if(i===4){R(c,'#ffffff',2,6,8,7);R(c,'#c9cedb',2,12,8,1);R(c,'#7b4a24',3,6,6,2);R(c,'#ffffff',10,7,3,1);R(c,'#ffffff',12,8,1,3);R(c,'#ffffff',10,10,3,1);R(c,'#9aa3b8',4,1,1,3);R(c,'#9aa3b8',7,2,1,3);outline(c)}
  if(i===5){face();R(c,INK,3,7,3,1);R(c,INK,8,7,3,1);R(c,INK,6,9,2,2);R(c,'#4350af',10,0,4,1);R(c,'#4350af',12,1,1,1);R(c,'#4350af',11,2,1,1);R(c,'#4350af',10,3,4,1)}
  if(i===6){disc(c,'#ffd84a',7,5,4);R(c,'#fff6c4',5,3,2,3);R(c,'#f7a520',6,9,3,1);R(c,'#8d919c',5,10,5,3);R(c,'#f7a520',0,5,2,1);R(c,'#f7a520',13,5,2,1)}
  if(i===7){R(c,'#4350af',5,2,1,9);R(c,'#4350af',11,1,1,9);R(c,'#4350af',5,2,7,2);disc(c,'#4350af',4,11,2);disc(c,'#4350af',10,10,2)}
  return v});
let emos=[];function emote(m,k){m.emo={k,t:now()};m.bub=null}
const doEmote=i=>{if(!busy&&EMO[i]){emote(me,i);SFX.pop();$('#emo').hidden=true}};
function drawEmos(t){for(const[X,Y,e]of emos){const u=(t-e.t)/200,y=Y-24-(u<1?Math.round((1-u)*5):0)+(Math.floor(t/350)%2);disc(g,INK,X,y+8,11,10);disc(g,'#ffffff',X,y+8,10,9);R(g,INK,X-2,y+18,5,1);R(g,'#ffffff',X-1,y+17,3,1);R(g,INK,X-1,y+19,3,1);g.drawImage(emoC[e.k],X-7,y+1)}}

/* ===== PETS =====
   Adopt a pet with coins; it follows you around the village and into houses. Switching to a pet you already own,
   its coat colour and its name are free. Saved as me.pet = {k, c, n} (k = -1: no pet) and me.own.pet. Other people's
   pets follow their character on every PC, offline routines included, so nothing extra is written. */
const PETS=['Cat','Dog','Bunny','Chick','Hamster','Fox','Panda','Dragon'],PET_DEF=[0,4,2,6,5,0,1,10];let PET_P=Math.round(1200*CONFIG.PRICE_SCALE);
const COAT=['#ee9a48','#3a3a44','#f3f1e8','#9aa0ab','#c98a4b','#f2d6b0','#f5cf3c','#e8a0bd','#4fa564','#8a63bd','#d9483b'];
const petCache=new Map();
/* 16 × 14, facing left, feet on the bottom row. fr 1 = legs moved (walking). */
function petC(k,ci,fr){const key=k+':'+ci+':'+fr;if(petCache.has(key))return petCache.get(key);const v=k===7?mk(20,16):mk(16,14),c=v.getContext('2d'),a=COAT[ci],d=sh(a,-.22),l=sh(a,.35),m=fr?1:0;
  if(k===0){R(c,a,5,7,8,4);R(c,d,5,10,8,1);disc(c,a,4,6,3);R(c,a,2,2,2,3);R(c,a,5,2,2,3);R(c,'#f08fa0',3,3,1,1);R(c,'#f08fa0',6,3,1,1);R(c,a,13,3,2,6);R(c,a,12,2,2,2);R(c,l,2,7,2,1);R(c,INK,2,5);R(c,'#f08fa0',1,7);R(c,d,6+m,11,2,2);R(c,d,11-m,11,2,2)}
  if(k===1){R(c,a,5,6,8,5);R(c,d,5,10,8,1);R(c,a,1,3,6,5);R(c,d,5,3,2,5);R(c,l,0,6,3,2);R(c,INK,0,6);R(c,INK,3,4);R(c,a,13,3,2,4);R(c,l,7,7,4,2);R(c,'#d9483b',2,8,2,1);R(c,d,6+m,11,2,2);R(c,d,11-m,11,2,2)}
  if(k===2){disc(c,a,9,9,4,3);disc(c,a,4,7,3);R(c,a,3,0,2,5);R(c,a,6,1,2,5);R(c,'#f5b8c8',4,1,1,3);R(c,'#f5b8c8',7,2,1,3);disc(c,'#ffffff',13,8,1);R(c,INK,2,6);R(c,'#f08fa0',1,8);R(c,d,5+m,12,3,1);R(c,d,10-m,12,3,1)}
  if(k===3){disc(c,a,8,8,5,4);disc(c,a,5,5,3);R(c,d,8,8,4,2);R(c,'#ee8432',1,6,2,1);R(c,INK,4,4);R(c,a,5,1,1,2);R(c,'#ee8432',6+m,12,1,2);R(c,'#ee8432',9-m,12,1,2)}
  if(k===4){disc(c,a,8,9,6,4);R(c,l,4,10,7,2);R(c,a,4,4,2,2);R(c,a,10,4,2,2);R(c,'#f08fa0',4,4);R(c,INK,4,7);R(c,'#f08fa0',2,9);R(c,d,5+m,12,2,1);R(c,d,10-m,12,2,1)}
  if(k===5){const D='#3a3a44',L='#fbf7ef';R(c,a,5,7,8,4);R(c,L,6,10,6,1);disc(c,a,4,6,3);R(c,a,2,1,2,4);R(c,a,5,1,2,4);R(c,D,2,1,2,1);R(c,D,5,1,2,1);R(c,L,0,7,4,2);R(c,INK,0,7);R(c,INK,3,5);R(c,a,12,5,3,5);R(c,a,13,3,3,3);R(c,L,14,2,2,2);R(c,D,6+m,11,2,2);R(c,D,11-m,11,2,2)}
  if(k===6){const L='#f3f1e8';disc(c,L,9,8,5,4);R(c,'#d9d6cc',5,11,9,1);R(c,a,7,5,3,7);disc(c,L,4,6,3);R(c,a,1,2,2,2);R(c,a,5,2,2,2);R(c,a,2,5,2,2);R(c,'#fff',2,5);R(c,INK,0,7);R(c,a,14,7,2,2);R(c,a,5+m,11,3,2);R(c,a,11-m,11,3,2)}
  if(k===7){const bl='#f5c95a';R(c,a,14,9,4,2);R(c,a,17,7,2,3);R(c,d,18,5,2,2);disc(c,a,11,9,4,3);R(c,bl,8,10,6,2);R(c,a,5,5,3,5);disc(c,a,4,4,3,2);R(c,a,0,4,3,2);R(c,bl,0,6,4,1);R(c,INK,0,4);R(c,INK,4,3);R(c,'#f2d6b0',5,0,1,3);R(c,'#f2d6b0',7,1,1,2);R(c,d,9,6);R(c,d,11,5);R(c,d,13,6);
    if(!fr){R(c,d,10,1,1,5);R(c,d,11,0,1,6);R(c,d,12,1,1,5);R(c,d,13,2,1,4);R(c,d,14,3,1,3);R(c,l,11,3,2,2)}else{R(c,d,9,7,7,2);R(c,d,11,9,5,1);R(c,l,10,7,4,1)}R(c,d,8,12,2,2);R(c,d,13,12,2,2)}
  outline(c);petCache.set(key,v);return v}
const hasPet=o=>o&&o.pet&&o.pet.k>=0;
const petName=o=>String(o.pet.n||PETS[o.pet.k]).slice(0,12);
/* Each pet trails its owner by about a tile; it runs to catch up and jumps along when the owner goes in or out. */
const petSt=new Map();let petsShown=[],petScene;
function follow(id,x,y,t){let s=petSt.get(id);if(!s)petSt.set(id,s={x:x+.9,y:y+.2,face:0,mv:false,t,love:0});
  s.ox=x;const dt=Math.min(.1,(t-s.t)/1000),dx=x-s.x,dy=y-s.y,dd=Math.hypot(dx,dy);s.t=t;
  if(dd>5){s.x=x+.9;s.y=y+.2;s.mv=false;return s}
  s.mv=dd>1.05;if(s.mv){const sp=Math.min(dd-1,dt*(dd>2.2?6.5:4.2));s.x+=dx/dd*sp;s.y+=dy/dd*sp;if(Math.abs(dx)>.08)s.face=dx<0?0:1}return s}
/* The dragon is bigger, flies (it bobs and flaps all the time) and now and then puffs a little flame. */
function drawPet(o,s,t){const k=o.pet.k,fly=k===7,fr=fly?Math.floor(t/170)%2:s.mv?Math.floor(t/120)%2:0,im=petC(k,o.pet.c,fr),w=im.width,G=Math.round(s.y*T+3-cy),
    ph=(t+(s.x*977|0))%(s.mv?7000:3600),burn=fly&&!RM&&ph<1100,face=burn?s.x>=s.ox:s.face, // breathing fire: turned away from its owner
    X=Math.round(s.x*T-cx)-(w-16)/2,Y=G+14-im.height-(fly?Math.round(3+Math.sin(t/260)*1.5):s.mv&&fr?1:0),hx=X+w/2-2;
  disc(g,'rgba(25,45,60,.24)',X+w/2,G+13,fly?4:5,1);
  if(face){g.save();g.translate(X+w,Y);g.scale(-1,1);g.drawImage(im,0,0);g.restore()}else g.drawImage(im,X,Y);
  if(burn)fire(g,face?X+w:X-1,Y+5,face?1:-1,ph,t);
  if(s.love>t){const u=1-(s.love-t)/1500,hy=Y-4-Math.round(u*8);disc(g,'#e8485f',hx,hy,2);disc(g,'#e8485f',hx+4,hy,2);for(let i=0;i<4;i++)R(g,'#e8485f',hx-1+i,hy+1+i,7-i*2,1)}}
/* The dragon breathes fire for a moment every few seconds (less often while it follows someone walking):
   a cone from its snout at (sx, sy), dir -1 = to the left; ph = time into its cycle in ms. */
function fire(c,sx,sy,dir,ph,t){if(ph>1100)return;const L=Math.min(14,Math.floor(ph/35),Math.floor((1100-ph)/25));
  for(let i=0;i<L;i++){const sp=Math.min(3,Math.floor(i/3)),fl=(((t>>6)+i*7)%3)-1,col=i<2?'#ffe98a':i<5?'#ffc93a':i<9?'#ff8a2e':'#e8412c';R(c,col,sx+dir*i,sy-sp+(i>3?fl:0),1,1+sp*2)}
  if(L>10)for(let j=0;j<3;j++)R(c,'rgba(120,110,110,.5)',sx+dir*(L+1+j*2),sy-4-j*2+(((t>>7)+j)%2),2,2)}
/* Queue an owner's pet into the depth-sorted draw list. */
function queuePet(list,o,x,y,t,key){if(!hasPet(o))return;const s=follow(key,x,y,t);petsShown.push({s,o});list.push([(s.y+1)*T-.5,()=>drawPet(o,s,t)])}
function petAction(){const[px,py]=pos();for(const{s,o}of petsShown)if(Math.hypot(s.x-px,s.y-py)<1.3)return{l:'Pet '+petName(o),f:()=>{s.love=now()+1500;dlg(o===me?`${petName(o)} loves you.`:`${petName(o)} is ${o.name}'s ${PETS[o.pet.k].toLowerCase()}. It looks happy.`)}};return null}
let petPv=null; // pet being previewed before adopting
let petNote='',ppvRun=false; // petNote: why a pet can't be chosen; ppvRun: the preview is animating
/* The pet being previewed, walking on the spot (the dragon flies and breathes fire). Stops when the preview closes. */
function ppvLoop(){const cv=$('#ppv');if(!cv||petPv==null){ppvRun=false;return}const c=cv.getContext('2d'),t=now(),k=petPv,fly=k===7,im=petC(k,PET_DEF[k],Math.floor(t/(fly?170:150))%2),
    X=46-im.width/2,Y=36-im.height-(fly?Math.round(4+Math.sin(t/260)*2):0);
  c.clearRect(0,0,72,40);R(c,'#a9d88f',0,34,72,6);disc(c,'rgba(25,45,60,.24)',X+im.width/2,35,fly?4:5,1);c.drawImage(im,X,Y);if(fly&&!RM)fire(c,X-1,Y+5,-1,t%2600,t);requestAnimationFrame(ppvLoop)}
function petSection(){const p=me.pet,th=i=>petC(i,petPv===i?PET_DEF[i]:(p.k===i?p.c:PET_DEF[i]),0),
    thumbs0=[0,1,2,3,4].map(i=>card(`data-pet="${i}"`,th(i),PETS[i],me.own.pet.includes(i)?'Owned':PET_P,petPv===i||(petPv==null&&p.k===i),LIST.pet)).join(''),
    thumbsX=XPET.map((i,t)=>card(`data-pet="${i}"`,th(i),PETS[i],me.own.pet.includes(i)?'Owned':lockTxt(t),petPv==null&&p.k===i)).join('');
  const xp=petPv!=null?XPET.indexOf(petPv):-1;
  const msg=petNote?petNote:xp>=0?`Preview: the ${PETS[petPv].toLowerCase()}. It’s exclusive: log in on ${LOY_AT[xp]} workdays to get it for free. You have ${loyDays()}. <span class="row"><button data-pno>Cancel</button></span>`:petPv!=null?(me.coins>=PET_P?`Adopt a ${PETS[petPv].toLowerCase()} for ${PET_P} coins? <span class="row"><button class="pri" data-pbuy>Adopt</button><button data-pno>Cancel</button></span>`:`${PETS[petPv]}: ${PET_P} coins. ${need(PET_P)} <span class="row"><button data-pno>Cancel</button></span>`)
    :p.k<0?'A pet follows you everywhere, even into houses. Adopt one below.':`${esc(petName(me))} follows you everywhere. Colour and name are free to change.`;
  if(petPv!=null&&!ppvRun){ppvRun=true;setTimeout(ppvLoop)}
  return`<h3>Your pet</h3><p>${msg}</p>${petPv!=null?'<canvas id="ppv" width="72" height="40" aria-hidden="true"></canvas>':''}<div class="row">${thumbs0}<button class="it ${p.k<0&&petPv==null?'on':''}" data-pet="-1" aria-pressed="${p.k<0}">No pet<b>&nbsp;</b></button></div><h3>Exclusive pets</h3><p><small>${loyLine()}</small></p><div class="row">${thumbsX}</div>`+
    (p.k>=0&&petPv==null?`<h3>Pet colour</h3><div class="row">${COAT.map((q,i)=>`<button class="sw ${p.c===i?'on':''}" style="background:${q}" data-pc="${i}" aria-label="Colour ${i+1}" aria-pressed="${p.c===i}"></button>`).join('')}</div><h3>Pet name</h3><input id="pn" maxlength="12" value="${esc(p.n||'')}" placeholder="${PETS[p.k]}" aria-label="Pet name">`:'')}
function petClick(d){petNote='';if(d.pc){me.pet.c=+d.pc}
  else if('pno'in d)petPv=null;
  else if('pbuy'in d){if(petPv!=null&&!XPET.includes(petPv)&&me.coins>=PET_P&&!me.own.pet.includes(petPv)){me.coins-=PET_P;me.own.pet.push(petPv);me.pet={k:petPv,c:PET_DEF[petPv],n:''};petSt.delete('me');dlg(`Welcome home, little ${PETS[petPv].toLowerCase()}! Give it a name in Avatar.`)}petPv=null}
  else if(d.pet!=null){const k=+d.pet;if(k<0||me.own.pet.includes(k)){petPv=null;if(k!==me.pet.k){me.pet={k,c:k<0?0:PET_DEF[k],n:''};petSt.delete('me')}}else petPv=k} // an exclusive pet I don't have yet: preview only
  else return false;
  hud();save();avatarP();const n=$('#pan .pet-end');if(n)n.scrollIntoView({block:'nearest'});return true}

/* ===== LOYALTY =====
   Exclusive pets and roof shapes for logging in to Sankyo Chat on workdays: Monday to Friday, weekends don't count.
   The app counts the days (js/village.js, `att` in my village file) and sends {days}; the steps (30, 60 and 90
   workdays by default) come from the village rules. Step t gives pet XPET[t] and roof shape XROOF[t] for free, and
   they stay mine even if the admin raises the steps later. Add #days=90 to the page address to try them. */
let LOY=0,LOY_AT=[30,60,90];const loyNew=[]; // steps earned that the news panel hasn't shown yet
const XPET=[5,6,7],XROOF=[7,8,9];
const loyNum=o=>{const n=Math.floor(+(o&&o.days));return n>=0&&n<1e5?n:0};
const loyDays=()=>{const h=/days=(\d+)/.exec(location.hash);return h?+h[1]:LOY};
const lockTxt=t=>`🔒 ${LOY_AT[t]} days`;
const loyName=t=>`the ${PETS[XPET[t]].toLowerCase()} and the ${PART.style.o[XROOF[t]].toLowerCase()} roof`;
/* "the panda and the dragon, and the golden and dragon roofs" */
const loyNames=a=>a.length<2?loyName(a[0]):`the ${a.map(t=>PETS[XPET[t]].toLowerCase()).join(' and the ')}, and the ${a.map(t=>PART.style.o[XROOF[t]].toLowerCase()).join(' and ')} roofs`;
function loyLine(){const d=loyDays(),t=[0,1,2].find(t=>d<LOY_AT[t]);return`Log in to Sankyo Chat on workdays, Monday to Friday, to earn these for free. You have ${d} ${d===1?'workday':'workdays'}.`+(t==null?' You have earned them all!':` ${LOY_AT[t]-d} more for ${loyName(t)}.`)}
function loyGrant(say){const d=loyDays(),got=[];for(let t=0;t<3;t++){if(d<LOY_AT[t])continue;let n=0;if(!me.own.pet.includes(XPET[t])){me.own.pet.push(XPET[t]);n=1}if(!me.own.style.includes(XROOF[t])){me.own.style.push(XROOF[t]);n=1}if(n)got.push(t)}
  if(!got.length)return;save();if(say){dlg(`🎉 ${LOY_AT[got[got.length-1]]} workdays! You earned ${loyNames(got)}. Choose them in Avatar and House.`);SFX.gift()}else loyNew.push(...got)}

/* ===== VILLAGE MAP =====
   The whole village at half size. 'choose': a new member picks a lot (any lot a neighbour lives on, or an empty
   one); the neighbour moves out. 'view' (the Map button): see where everyone is and click a house to walk there. */
let MOVE_P=Math.round(800*CONFIG.PRICE_SCALE); // moving house costs coins; the first lot is free
const MS=.5,MT=T*MS;let mapMode=null,mapSel=null,mapBg=null;
const lotName=i=>`Lot ${i+1}, ${['top','second','middle','fourth','bottom'][Math.floor(i/10)]} row, ${i%10<5?'west':'east'}`;
const lotFree=i=>{const o=owner(i);return!o||(!!o.bot&&o!==me)};
function mapBase(){if(mapBg)return mapBg;const v=mk(W*MT,H*MT),c=v.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(groundC,0,0,v.width,v.height);
  for(const[x,y,k]of[...TREES].sort((a,b)=>a[1]-b[1]))c.drawImage(treeC[k],(x*T-6)*MS,(y*T-22)*MS,44*MS,56*MS);
  c.drawImage(DEC?xmasC:ftnC,(FTN[0]*T-(DEC?8:4))*MS,(FTN[1]*T-(DEC?46:12))*MS,(DEC?48:40)*MS,(DEC?78:44)*MS);return mapBg=v}
function mapP(mode,why){mapMode=mode;mapSel=null;const e=$('#map'),pk=mode==='choose'||mode==='move',ch=pk;$('#mapbg').hidden=!pk;e.hidden=false;
  e.innerHTML=`<h2><span>${mode==='choose'?'Choose your lot':mode==='move'?'Move house':'Village map'}</span><span class="row">${mode==='view'&&me.plot!=null?'<button data-mm>Move house</button>':''}${mode==='choose'?'':'<button data-mx>Close</button>'}</span></h2><p id="mapi"></p><canvas id="mapc" width="${W*MT}" height="${H*MT}" aria-label="Map of the whole village"></canvas>`+
    (ch?`<div class="row" id="mapl"><label for="maps">Or pick from the list:</label><select id="maps"><option value="">Choose a lot…</option>${PLOTS.filter(p=>lotFree(p.i)).map(p=>`<option value="${p.i}">${lotName(p.i)}${owner(p.i)?' ('+esc(owner(p.i).name)+' moves out)':''}</option>`).join('')}</select><button class="pri" data-mc${mode==='move'&&me.coins<MOVE_P?' disabled':''}>${mode==='move'?`Pay ${MOVE_P} coins and move`:'Move in here'}</button></div>`:'');
  mapInfo(why);drawMap();const s=$('#maps');if(s)s.onchange=()=>{mapSel=s.value===''?null:+s.value;mapInfo();drawMap()};(ch?s:e.querySelector('[data-mx]')).focus()}
function closeMap(){mapMode=null;$('#map').hidden=true;$('#mapbg').hidden=true}
function mapInfo(why){const e=$('#mapi');if(!e)return;let s;
  if(mapMode==='choose'){if(mapSel==null)s=(why?why+' ':'')+'Green lots are free. A neighbour lives on most of them and moves out when you choose it. Blue lots belong to members.';
    else{const o=owner(mapSel);s=`${lotName(mapSel)}. ${o?`${o.name} (a neighbour) lives here and will move out.`:'Nobody lives here yet.'} Click “Move in here” to choose it.`}}
  else if(mapMode==='move'){if(me.coins<MOVE_P)s=`Moving house costs ${MOVE_P} coins. You have ${me.coins}. ${need(MOVE_P)}`;
    else if(mapSel==null)s=(why?why+' ':'')+`Moving house costs ${MOVE_P} coins. Choose a green lot. Your house, room, garden, pet and guestbook move with you.`;
    else{const o=owner(mapSel);s=`${lotName(mapSel)}. ${o?`${o.name} (a neighbour) lives here and will move out.`:'Nobody lives here yet.'} Click “Pay ${MOVE_P} coins and move” to move your house.`}}
  else s='Click a house to walk there. You are the blue dot; members in the village are green.';e.textContent=s}
function lotAt(tx,ty){return PLOTS.find(p=>tx>=p.x&&tx<p.x+7&&ty>=p.y-1&&ty<p.y+8)}
function drawMap(t=now()){const cv=$('#mapc');if(!cv)return;const c=cv.getContext('2d'),ch=mapMode==='choose'||mapMode==='move';c.imageSmoothingEnabled=false;c.drawImage(mapBase(),0,0);
  c.textAlign='center';c.textBaseline='middle';c.font='700 10px "Trebuchet MS","Segoe UI",sans-serif';
  for(const p of PLOTS){const o=owner(p.i),free=lotFree(p.i),X=p.x*MT,Y=(p.y-1)*MT;
    if(ch){c.fillStyle=free?'rgba(47,174,88,.28)':'rgba(37,48,90,.30)';c.fillRect(X+2,Y+2,7*MT-4,9*MT-4)}
    if(o)c.drawImage(houseC(o.house),((p.x+1)*T-8)*MS,((p.y+5)*T-97)*MS,96*MS,100*MS);
    const tag=o===me?'You':o&&!o.bot?o.name:ch?(free?'Free':''):o?o.name:'Empty';
    if(tag){const w=Math.min(7*MT-4,c.measureText(tag).width+10),cx2=X+3.5*MT,ty=Y+8.2*MT;c.fillStyle=o===me?'#4350af':o&&!o.bot?'#25305a':ch?'#2f8f4e':'rgba(116,86,58,.9)';c.beginPath();c.roundRect(cx2-w/2,ty-7,w,14,5);c.fill();c.fillStyle='#fff';c.fillText(tag.length>11?tag.slice(0,10)+'…':tag,cx2,ty+.5)}
    if(mapSel===p.i){c.strokeStyle='#ffb52e';c.lineWidth=3;c.strokeRect(X+1.5,Y+1.5,7*MT-3,9*MT-3)}}
  if(!ch){for(const m of members){const a=m.at;if(m.bot||!m.online||!a||a.in)continue;c.fillStyle='#2fae58';c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.arc((a.x+.5)*MT,(a.y+.5)*MT,4,0,7);c.fill();c.stroke()}
    const[px,py]=scene?door(PLOTS[scene.plot]):FARM.on?VM.GATE:pos();c.fillStyle='#4350af';c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.arc((px+.5)*MT,(py+.5)*MT,5+(Math.floor(t/500)%2),0,7);c.fill();c.stroke()}}
/* After my lot is settled (first visit, or chosen again): start or restart at home. */
function movedIn(plot){const moved=me.plot!=null&&me.plot!==plot;me.plot=plot;if(moved){me.coins=Math.max(0,me.coins-MOVE_P);hud()}closeMap();setMembers(realList);stop();FARM.off();scene=null;sizeRoom();size();[pl.x,pl.y]=homeSpot();pl.dir=0;litter=[];save();
  if(!started)start();else{daily();hud();nav()}if(moved)dlg(`You paid ${MOVE_P} coins. Your house moved to ${lotName(plot).toLowerCase()}.`);else if(!fresh)dlg(`Welcome to your new home on ${lotName(plot).toLowerCase()}!`)}
$('#map').addEventListener('click',e=>{const b=e.target.closest('button');
  if(b&&'mx'in b.dataset)return closeMap();
  if(b&&'mm'in b.dataset)return mapP('move');
  if(b&&'mc'in b.dataset){if(mapMode==='move'&&me.coins<MOVE_P){mapInfo();return}if(mapSel==null||!lotFree(mapSel)){$('#mapi').textContent='Choose a green lot first: click it on the map or pick it from the list.';return}
    if(EMB){b.disabled=true;$('#mapi').textContent=mapMode==='move'?'Moving your house…':'Moving in…';post('claim',{plot:mapSel})}else movedIn(mapSel);return}
  if(e.target.id!=='mapc')return;const r=e.target.getBoundingClientRect(),P=lotAt(Math.floor((e.clientX-r.left)/r.width*W),Math.floor((e.clientY-r.top)/r.height*H));if(!P)return;
  if(mapMode==='choose'||mapMode==='move'){if(lotFree(P.i)){mapSel=P.i;const s=$('#maps');if(s)s.value=String(P.i)}else{mapSel=null;mapInfo();const o=owner(P.i);$('#mapi').textContent=`${lotName(P.i)} belongs to ${o===me?'you':o.name}. Choose a green lot.`;drawMap();return}mapInfo();drawMap();return}
  const o=owner(P.i);if(!o)return;closeMap();const go=()=>{goTo(...door(P));dlg(o===me?'Walking home.':`Walking to ${o.name}'s house.`)};if(scene||FARM.on){(scene?leave:FARM.leave)();setTimeout(go,500)}else go()});

/* ===== UI ===== */
let dT;function dlg(s){const d=$('#dlg');d.textContent=s;d.hidden=false;clearTimeout(dT);dT=setTimeout(()=>d.hidden=true,Math.max(2600,s.length*60))}
$('#dlg').onclick=()=>$('#dlg').hidden=true;
let panel='';function openP(n,h){panel=n;const p=$('#pan'),y=p.dataset.n===n?p.scrollTop:0;p.dataset.n=n;p.className='win '+n;p.innerHTML=h;p.hidden=false;p.scrollTop=y}function closeP(){panel='';edit=null;hp=null;$('#pan').hidden=true}
const hd=t=>`<h2><span>${t}</span><button data-x>Close</button></h2>`;
const sw=(o,k,a)=>`<div class="row">${a.map((c,i)=>`<button class="sw ${o[k]===i?'on':''}" style="background:${c}" data-s="${k}" data-v="${i}" aria-label="Colour ${i+1}" aria-pressed="${o[k]===i}"></button>`).join('')}</div>`,op=(o,k,a)=>`<div class="row">${a.map((c,i)=>`<button class="${o[k]===i?'on':''}" data-s="${k}" data-v="${i}" aria-pressed="${o[k]===i}">${c}</button>`).join('')}</div>`;
function avatarP(){const a=me.avatar;openP('avatar',hd('Your avatar')+`<canvas class="pv" width="88" height="34" style="width:264px;height:102px"></canvas>${EMB?`<p>Your name comes from Sankyo Chat. <button data-me>Open my chat profile</button></p>`:`<h3>Name</h3><input id="nm" maxlength="16" value="${esc(me.name)}" aria-label="Name">`}<p><button data-r>Randomize</button></p><h3>Skin</h3>${sw(a,'skin',SKIN)}<h3>Hair</h3>${op(a,'hair',HS)}<h3>Hair, cap or hijab colour</h3>${sw(a,'hc',HAIR)}<h3>Outfit</h3>${op(a,'fit',OF)}<h3>Outfit colour</h3>${sw(a,'sc',SHIRT)}<h3>Face</h3>${op(a,'face',FC)}<h3>Accessory</h3>${op(a,'ex',EX)}${petSection()}<span class="pet-end"></span>`);drawTh();
  const c=$('.pv').getContext('2d');[0,2,1,3].forEach((d,i)=>c.drawImage(chr(a,d,0),i*22+1,5));if($('#nm'))$('#nm').oninput=e=>{me.name=e.target.value.trim()||'Me';save()};if($('#pn'))$('#pn').oninput=e=>{me.pet.n=e.target.value.trim().slice(0,12);save()}}
let hp=null; // house change being previewed
const HN=(k,i)=>k==='style'?PART[k].o[i]+' roof':PART[k].n.toLowerCase().replace(/ \d$/,'')+': '+PART[k].o[i];
function plotPv(c,h){for(let y=0;y<9;y++)for(let x=0;x<7;x++)c.drawImage(groundC,1100+x*16-16*3,1024-64+0*y,16,16,x*16,y*16,16,16);R(c,'#8ad66f',0,0,112,144);for(let i=0;i<60;i++)R(c,i%2?'#7ccb65':'#99e07c',(i*37)%110,(i*53)%142,2,1);
  R(c,'#e8d198',48,104,16,40);R(c,'#e8d198',0,137,112,7);if(h.path)c.drawImage(pathC[h.path],48,104);for(const[x,y]of[[64,104],[80,104],[64,120],[80,120]])soil(c,x,y);c.drawImage(houseC(h),8,7);if(h.yard)c.drawImage(yardC[h.yard],12,87);if(h.yard2)c.drawImage(yardC[h.yard2],12,103);if(h.fence){const f=fenceC(h.fence,h.trim);c.drawImage(f,15,118);c.drawImage(f,63,118)}}
function houseP(){const h=hp?{...me.house,[hp.k]:hp.i}:me.house;
  const sec=(k,ids,title)=>`<h3>${title||PART[k].n}</h3>${title?`<p><small>${loyLine()}</small></p>`:''}<div class="row">${(ids||PART[k].o.map((n,i)=>i)).map(i=>{const n=PART[k].o[i],xr=k==='style'?XROOF.indexOf(i):-1,cv=k==='fence'?(i?fenceC(i,h.trim):mk(34,20)):k==='path'?(i?pathC[i]:mk(16,32)):k[0]==='y'?yardC[i]:houseC({...h,[k]:i});return card(`data-b="${k}" data-i="${i}"`,cv,n,me.own[k].includes(i)?'Owned':xr>=0?lockTxt(xr):HP[k],h[k]===i,xr>=0?0:HP0[k])}).join('')}</div>`,
  hx=hp&&hp.k==='style'?XROOF.indexOf(hp.i):-1,
  msg=!hp?'Colours are free. Tap anything else to preview it before you buy.':hx>=0?`Preview: ${HN(hp.k,hp.i)}. It’s exclusive: log in on ${LOY_AT[hx]} workdays to get it for free. You have ${loyDays()}. <span class="row"><button data-no>Cancel</button></span>`:me.coins>=HP[hp.k]?`Buy ${HN(hp.k,hp.i)} for ${HP[hp.k]} coins? <span class="row"><button class="pri" data-buy>Buy</button><button data-no>Cancel</button></span>`:`Preview: ${HN(hp.k,hp.i)}, ${HP[hp.k]} coins. ${need(HP[hp.k])} <span class="row"><button data-no>Cancel</button></span>`,
  B={col:()=>`<h3>Roof</h3>${sw(h,'roof',ROOF)}<h3>Walls</h3>${sw(h,'wall',WALL)}<h3>Door</h3>${sw(h,'door',DOOR)}<h3>Trim, window frames and fence</h3>${sw(h,'trim',TRIM)}`,roof:()=>sec('style',[0,1,2,3,4,5,6])+sec('style',XROOF,'Exclusive roofs')+sec('top'),wall:()=>sec('mat')+sec('light'),win:()=>sec('win')+sec('dst'),yard:()=>sec('yard')+sec('yard2')+sec('fence')+sec('path')};
  openP('house',hd('Your house')+`<div id="hint"><canvas class="pv hpv" width="112" height="144"></canvas><span>${msg}</span></div>${saleBar()}${tabs(htab,[['col','Colours'],['roof',tagIf('Roof',offHouse('style')||offHouse('top'))],['wall',tagIf('Walls, lights',offHouse('mat')||offHouse('light'))],['win',tagIf('Windows, door',offHouse('win')||offHouse('dst'))],['yard',tagIf('Yard',offHouse('yard')||offHouse('fence')||offHouse('path'))]])}${B[htab]()}`);drawTh();plotPv($('.hpv').getContext('2d'),h)}
function houseClick(d){if('buy'in d){if(hp&&!(hp.k==='style'&&XROOF.includes(hp.i))&&me.coins>=HP[hp.k]){me.coins-=HP[hp.k];me.own[hp.k].push(hp.i);me.house[hp.k]=hp.i;dlg('Your house looks great!')}hp=null}
  else if('no'in d)hp=null;
  else{const k=d.b,i=+d.i;if(me.own[k].includes(i)){hp=null;me.house[k]=i}else hp={k,i}}
  houseP();solidYards();hud()}
let rtab='start',htab='col';const thumbs=[];
const tabs=(cur,a)=>`<div class="row tabs">${a.map(([k,n])=>`<button data-t="${k}" class="${cur===k?'on':''}" aria-pressed="${cur===k}">${n}</button>`).join('')}</div>`;
/* A shop card. was = the price before the sale: a lower price gets the old one crossed out and a red sale tag. */
const card=(at,cv,n,p,on,was)=>{thumbs.push(cv);const sale=typeof p==='number'&&was>p;return`<button class="it ${on?'on':''}${sale?' onsale':''}" ${at} aria-pressed="${!!on}"><canvas class="th" width="${cv.width}" height="${cv.height}"></canvas>${n}<b>${sale?`<s aria-label="was ${was}">${was}</s> `:''}${p}</b>${sale?`<span class="sale">-${Math.round((1-p/was)*100)}%</span>`:''}</button>`};
const drawTh=()=>{document.querySelectorAll('#pan .th').forEach((c,i)=>c.getContext('2d').drawImage(thumbs[i],0,0));thumbs.length=0};
const flTh=FLOOR.map((f,i)=>{const v=mk(32,32),c=v.getContext('2d');for(let y=0;y<2;y++)for(let x=0;x<2;x++)paintFloor(c,i,x,y);return v}),paTh=PAPER.map((f,i)=>{const v=mk(32,28);paintWall(v.getContext('2d'),i,32);return v});
/* About how many coins a full day of play brings: 4 missions, the bonus and the small-jobs limit. */
const perDay=()=>Math.max(1,Math.round(Object.values(MIS).reduce((s,m)=>s+m[2],0)/Object.keys(MIS).length*4+BONUS+CONFIG.DAILY_EXTRA));
const need=p=>{const n=p-me.coins,d=Math.ceil(n/perDay());return`You need ${n} more coins, about ${d} ${d===1?'day':'days'} of missions.`};
function roomP(){const r=me.room;edit=edit||{k:null};let b;
  if(rtab==='floor'||rtab==='paper')b=(rtab==='floor'?FLOOR:PAPER).map((f,i)=>card(`data-b="${rtab}" data-i="${i}"`,(rtab==='floor'?flTh:paTh)[i],f[0],me.own[rtab].includes(i)?'Owned':DECO,r[rtab]===i,LIST.deco)).join('');
  else if(rtab==='size')b=r.big?'<p>You have the big room.</p>':`<p>The big room is 15 by 9 tiles instead of 11 by 7. Your furniture stays where it is.</p><button data-big${BIG<LIST.big?' class="onsale"':''}>Big room, ${BIG<LIST.big?`<s>${LIST.big}</s> `:''}${BIG} coins${BIG<LIST.big?` <span class="sale">-${Math.round((1-BIG/LIST.big)*100)}%</span>`:''}</button>`;
  else if(rtab==='gift')b=me.inv.length?me.inv.map((k,i)=>card(`data-gf="${i}"`,F[k].c,F[k].n,'Gift',edit.gift===i)).join(''):'<p>Furniture that coworkers give you waits here until you place it.</p>';
  else b=Object.keys(F).filter(k=>F[k].cat===rtab&&canGet(k)).map(k=>card(`data-f="${k}"`,F[k].c,F[k].n,F[k].p||'Free',false,F[k].lp)).join('');
  openP('room',hd('Edit room')+`<div id="hint"></div>${saleBar()}${tabs(rtab,[['gift','Gifts'+(me.inv.length?` (${me.inv.length})`:'')],...[['start','Starter'],['seat','Seats, beds'],['table','Tables, storage'],['home','Kitchen, home'],['fun','Fun'],['rug','Rugs'],['wall','Wall']].map(([k,n])=>[k,tagIf(n,catSale(k))]),['floor',tagIf('Floor',DECO<LIST.deco)],['paper',tagIf('Wallpaper',DECO<LIST.deco)],['size',tagIf('Room size',BIG<LIST.big&&!r.big)]])}<div class="row" id="its">${b}</div>`);drawTh();hint()}
function hint(s){const h=$('#hint');if(!h)return;const e=edit||{},buy=(n,p)=>`${p?`Buy ${n} for ${p} coins?`:`Place your ${n} here?`} <span class="row"><button class="pri" data-buy>${p?'Buy':'Place'}</button><button data-no>Cancel</button></span>`;
  const HUE=['#d9574a','#d9a43b','#8fc23f','#3fae6a','#3fa9b8','#4f6fd1','#8f5bc4','#d9579e'];h.innerHTML=s||(e.big?(me.coins<BIG?`Big room: ${BIG} coins. ${need(BIG)} <span class="row"><button data-no>Cancel</button></span>`:buy('the big room',BIG)):e.pv?(me.coins<DECO?`Preview: ${(e.pv.k==='floor'?FLOOR:PAPER)[e.pv.i][0]}, ${DECO} coins. ${need(DECO)} <span class="row"><button data-no>Cancel</button></span>`:buy((e.pv.k==='floor'?FLOOR:PAPER)[e.pv.i][0]+(e.pv.k==='floor'?' floor':' wallpaper'),DECO)):e.at?buy(F[e.k].n,e.gift!=null?0:F[e.k].p):e.mv!=null?`Tap where to put the ${F[e.k].n.toLowerCase()}. <button data-sell>${sellP(me.room.items[e.mv])?`Sell for ${sellP(me.room.items[e.mv])}`:'Remove (no refund)'}</button><span class="row hue">Colour (free): ${HUE.map((q,i)=>`<button class="sw ${(me.room.items[e.mv].hue||0)===i?'on':''}" style="background:${q}" data-hue="${i}" aria-label="Colour ${i+1}"></button>`).join('')}</span>`:e.k?`Tap the floor to try it: ${F[e.k].n}, ${e.gift!=null?'a gift':F[e.k].p?F[e.k].p+' coins':'free'}.`:'Choose furniture to buy, or tap something in the room to move, recolour or sell it. Moving and colours are free.');document.querySelectorAll('.it').forEach(b=>b.dataset.f&&b.classList.toggle('on',edit.mv==null&&b.dataset.f===edit.k))}
const sellP=it=>Math.floor((it.c||0)*CONFIG.SELL_BACK);
function people(){const q=($('#q')||{}).value||'';openP('people',hd('Village people')+`<input id="q" placeholder="Search name" aria-label="Search name" value="${esc(q)}"><p>Neighbours live on the lots nobody has chosen yet. When a member chooses a lot, its neighbour moves out.</p><div id="pl"></div>`);const f=()=>{const s=$('#q').value.toLowerCase();$('#pl').innerHTML=members.filter(m=>m.name.toLowerCase().includes(s)).sort((a,b)=>!!a.bot-!!b.bot||b.online-a.online||a.name.localeCompare(b.name)).map(m=>{const a=m.at||{},liked=me.hearts.includes(m.id);return`<div class="p"><span class="dot ${stateOf(m)}"></span><span>${esc(m.name)}<small>${m.bot?'Neighbour':stateName(m)}, ${m.online&&m.away?'taking a break':a.act?ACT[a.act]:'walking'}${m.status?' · 💬 '+esc(m.status):''}</small></span><span class="row">${m.bot?'':`<button data-hrt="${esc(m.id)}" class="${liked?'on':''}" aria-pressed="${liked}" aria-label="Heart for ${esc(m.name)}" title="${liked?'You gave a heart':'Give a heart'}">♥</button>`}<button data-v="${esc(m.id)}">Visit</button></span></div>`}).join('')||'<p>No one by that name.</p>'};f();$('#q').oninput=f}
$('#pan').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if('x'in d)return closeP();if(FARM.click(d))return;if(panel==='avatar'&&petClick(d))return;
  if(d.gift){const m=everyone().find(x=>x.id===d.gift&&x!==me&&!x.bot);if(m){gsel=null;gtab='fish';gnote='';giftP(m)}return}
  if(panel==='gift'){if(d.t){gtab=d.t;gsel=null;giftP()}else if(d.gk){const i=d.gk==='fur'?d.gi:+d.gi;gsel=gsel&&gsel.k===d.gk&&gsel.i===i?null:{k:d.gk,i};giftP();const n=$(`#pan [data-gk="${d.gk}"][data-gi="${d.gi}"]`);if(n)n.focus({preventScroll:true})}return}
  if(d.open){const q=newGifts().find(q=>gkey(q)===d.open);if(q)dlg(openGift(q));if(panel==='news')newsP();else guestP();nav();return}
  if(d.hrt){const i=me.hearts.indexOf(d.hrt);if(i<0)me.hearts.push(d.hrt);else me.hearts.splice(i,1);save();people();const n=$(`#pan [data-hrt="${d.hrt}"]`);if(n)n.focus();return}
  if('me'in d){if(EMB)post('profile',{id:me.id});return}
  if(panel==='guest'){if('heart'in d){const i=me.hearts.indexOf(scene.id);if(i<0)me.hearts.push(scene.id);else me.hearts.splice(i,1)}else if(d.del)me.notes=me.notes.filter(n=>!(n.to===scene.id&&n.t===+d.del));else if(d.rm){GONE.add(d.rm);post('removeNote',{key:d.rm});guestP();return}else if(d.hide)me.hide.push(d.hide);else return;save();guestP();return}
  if(d.t&&panel==='book'){btab=d.t;bookP();return}
  if(d.t){if(panel==='house'){htab=d.t;hp=null;houseP()}else{rtab=d.t;edit={k:null};roomP()}return}
  if(d.hue){me.room.items[edit.mv].hue=+d.hue;hint();save();return}
  if('big'in d){edit={k:null,big:1};hint();return}
  if('buy'in d&&edit&&edit.big){if(me.coins>=BIG&&!me.room.big){me.coins-=BIG;me.room.big=1;sizeRoom(me.room);size();stop();pl.x=RD[0];pl.y=RD[1]-1;while(!rFree(me.room)(pl.x,pl.y)&&pl.y>2)pl.y--}edit={k:null};roomP();hud();save();return}
  if(panel==='house'&&(d.b||'buy'in d||'no'in d)){houseClick(d);save();return}
  if('r'in d){me.avatar=rndAv(Math.random);avatarP()}
  else if('sell'in d){const it=me.room.items.splice(edit.mv,1)[0];me.coins+=sellP(it);edit={k:null};hud();if(EARN[it.k])roomP();else hint()}
  else if('no'in d){edit={k:null};hint()}
  else if('buy'in d){if(edit.pv){const{k,i}=edit.pv;if(me.coins>=DECO){me.coins-=DECO;me.own[k].push(i);me.room[k]=i}edit={k:null};roomP()}else if(edit.at&&(edit.gift!=null||me.coins>=F[edit.k].p)){const gf=edit.gift,p=gf!=null?0:F[edit.k].p;me.room.items.push({k:edit.k,x:edit.at[0],y:edit.at[1],c:F[edit.k].p,hue:0});const tr=EARN[edit.k]||gf!=null;me.coins-=p;if(gf!=null)me.inv.splice(gf,1);const q=edit.at,f=F[edit.k];if(!f.flat&&pl.x>=q[0]&&pl.x<q[0]+f.w&&pl.y>=q[1]&&pl.y<q[1]+f.h){pl.x=RD[0];pl.y=RD[1]-1;stop()}edit={k:null};if(tr)roomP();else hint()}hud()}
  else if(d.gf!=null){const i=+d.gf;edit=edit.gift===i?{k:null}:{k:me.inv[i],gift:i};hint()}
  else if(d.b){const i=+d.i;edit={k:null};if(me.own[d.b].includes(i)){me.room[d.b]=i;roomP()}else{edit.pv={k:d.b,i};hint()}}
  else if(d.f){if(edit.k===d.f&&edit.mv==null)edit={k:null};else if(me.coins<F[d.f].p){edit={k:null};hint();return hint(`${F[d.f].n}: ${F[d.f].p} coins. ${need(F[d.f].p)}`)}else edit={k:d.f};hint()}
  else if(d.s){const o=panel==='avatar'?me.avatar:panel==='house'?me.house:me.room;o[d.s]=+d.v;if(panel==='avatar')avatarP();else if(panel==='house'){houseP();solidYards()}else roomP();const n=$(`#pan [data-s="${d.s}"][data-v="${d.v}"]`);if(n)n.focus({preventScroll:true})}
  else if(d.dm){const m=members.find(m=>m.id===d.dm);closeP();if(EMB)post('dm',{id:d.dm});else dlg(`In Sankyo Chat this opens a private chat with ${m?m.name:'them'}.`)}
  else if(d.pf){if(EMB)post('profile',{id:d.pf});else dlg('In Sankyo Chat this shows their full profile.')}
  else if(d.v){const m=members.find(m=>m.id===d.v);closeP();if(m)enter(m)}save()};
$('#bM').onclick=()=>mapMode?closeMap():(closeP(),mapP('view'));$('#bB').onclick=()=>panel==='book'?closeP():(closeP(),bookP());$('#bG').onclick=()=>panel==='guest'?closeP():(closeP(),guestP());
$('#bE').onclick=()=>{$('#emo').hidden=!$('#emo').hidden};EMO.forEach((n,i)=>{const b=document.createElement('button');b.title=n+' ('+(i+1)+')';b.setAttribute('aria-label',n);const c=mk(15,15);c.getContext('2d').drawImage(emoC[i],0,0);b.append(c);b.onclick=e=>{doEmote(i);b.blur()};$('#emo').append(b)});$('#bE').append((()=>{const c=mk(15,15);c.getContext('2d').drawImage(emoC[1],0,0);return c})());
function nav(){const nn=newNotes()+newGifts().length;$('#bG').hidden=!scene||!!scene.bot;$('#bG').textContent='Guestbook'+(scene===me&&nn?` (${nn})`:'');$('#bC').hidden=FARM.on||!!scene&&scene!==me;$('#bC').textContent=scene===me?'Edit room':'House';$('#bH').textContent=scene?'Leave house':'Go home';FARM.ui()}
$('#bA').onclick=()=>panel==='avatar'?closeP():(closeP(),avatarP());$('#bC').onclick=()=>panel==='house'||panel==='room'?closeP():(closeP(),scene===me?roomP():houseP());$('#bP').onclick=()=>panel==='people'?closeP():(closeP(),people());$('#bH').onclick=()=>scene?leave():(closeP(),enter(me));
$('#mis').onclick=e=>{if(e.target.id==='hh'){post('hunt');return}if(e.target.id==='nw'){if(panel==='news')closeP();else{closeP();newsP()}return}const k=e.target.dataset.go;if(k){closeP();goMission(k)}};
$('#bS').onclick=e=>{setSound(!snd);e.currentTarget.blur()};setSound(snd,true);
$('#say').onsubmit=sendF;$('#bT').onclick=()=>panel==='chat'?closeP():(closeP(),chatP());
const act=()=>{if(busy)return;const a=action();if(a)a.f()};$('#act').onclick=e=>{act();e.currentTarget.blur()};
const KM={ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d',KeyW:'w',KeyS:'s',KeyA:'a',KeyD:'d'};
const typing=()=>/INPUT/.test(document.activeElement.tagName);
addEventListener('keydown',e=>{if(mapMode==='choose')return;if(e.key==='Escape'){if(mapMode){closeMap();return}closeP();$('#emo').hidden=true;document.activeElement.blur();return}if(typing()||e.ctrlKey||e.altKey||e.metaKey)return;if(e.code==='KeyM'){setSound(!snd);return}if(/^Digit[1-8]$/.test(e.code)&&!edit){doEmote(+e.code[5]-1);return}if(KM[e.code]){keys[KM[e.code]]=1;e.preventDefault()}else if((e.code==='Space'||e.code==='KeyE')&&!(document.activeElement.tagName==='BUTTON'&&e.code==='Space')){if(!e.repeat)act();e.preventDefault()}else if(e.key==='Enter'&&!/BUTTON|SUMMARY/.test(document.activeElement.tagName)){if(EMB)post('composer');else $('#say input').focus();e.preventDefault()}});
document.addEventListener('click',e=>{const b=e.target.closest('#top button,#top summary,#say button,#bE');if(b&&e.detail)b.blur()});
addEventListener('keyup',e=>{if(KM[e.code])keys[KM[e.code]]=0});addEventListener('blur',()=>{for(const k in keys)keys[k]=0});

/* ===== RENDER ===== */
const gc=$('#g'),oc=$('#o'),g=gc.getContext('2d'),o=oc.getContext('2d');let sc=3,dpr=1,vw,vh,cx=0,cy=0;
function size(){dpr=window.devicePixelRatio||1;const w=innerWidth,h=innerHeight;sc=Math.max(2,Math.min(6,Math.round(Math.min(w/(T*15),h/(T*14)))));if(scene)sc=Math.min(sc,w/(RW*T+14));vw=Math.ceil(w/sc);vh=Math.ceil(h/sc);gc.width=vw;gc.height=vh;gc.style.width=vw*sc+'px';gc.style.height=vh*sc+'px';oc.width=w*dpr;oc.height=h*dpr}addEventListener('resize',size);size();
/* Name tags: mine opens my Sankyo Chat profile; a member's opens their card. */
const tagAt=(x,y)=>tags.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y-2&&y<=r.y+r.h+2);
oc.addEventListener('pointermove',e=>{const tg=tagAt(e.clientX,e.clientY);oc.style.cursor=tg&&(tg.m===me||!tg.m.bot)?'pointer':''});
oc.addEventListener('pointerdown',e=>{if(typing())document.activeElement.blur();if(busy)return;if(fishing){act();return}
  const tg=edit?null:tagAt(e.clientX,e.clientY);if(tg&&tg.m===me){if(EMB)post('profile',{id:me.id});else dlg('In Sankyo Chat this opens your chat profile.');return}if(tg&&!tg.m.bot){personP(tg.m);return}const x=Math.floor((e.clientX/sc+cx)/T),y=Math.floor((e.clientY/sc+cy)/T);
  if(FARM.on){FARM.tap((e.clientX/sc+cx)/T,(e.clientY/sc+cy)/T);return}
  if(scene){if(edit){place(x,y);return}if(x<0||y<0||x>=RW)return;if(y>=RH-1&&x===RD[0]){goTo(RD[0],RD[1],leave);return}if(y<RH)goTo(x,y);return}
  if(x<0||y<0||x>=W||y>=H)return;
  const m=members.find(m=>m.at&&!m.at.in&&Math.abs(m.at.x-x)<.8&&(Math.abs(m.at.y-y)<.8||Math.abs(m.at.y-1-y)<.6));if(m){const a=m.at;goTo(Math.round(a.x),Math.round(a.y)+(a.act==='fish'?0:0),()=>{const b=m.at;if(Math.abs(b.x-pl.x)+Math.abs(b.y-pl.y)<=2)greet(m)});return}
  const P=PLOTS.find(p=>owner(p.i)&&x>p.x&&x<p.x+6&&y>p.y-1&&y<p.y+5);if(P){goTo(...door(P));return}
  const doable=litter.some(l=>l.x===x&&l.y===y&&!me.done[l.id])||G[I(x,y)]===2||BEDS.some(b=>b[0]===x&&b[1]===y)||plots(PLOTS[me.plot]).some(p=>p[0]===x&&p[1]===y);
  goTo(x,y,doable?act:null)});
function place(x,y){const r=me.room;if(edit.pv||edit.big)return;if(!edit.k){const i=rItemAt(r,x,y);if(i>=0)edit={k:r.items[i].k,mv:i};hint();return}
  const f=F[edit.k],X=x-Math.floor((f.w-1)/2),Y=f.wall?(y>=0&&y<2?0:-1):y-(f.h-1);if(!canPlace(r,edit.k,X,Y,edit.mv)){hint();const h=$('#hint');h.prepend(f.wall?'Hang this on the wall, in a free spot. ':"It doesn't fit there. ");return}
  if(edit.mv==null){edit.at=[X,Y];hint();return}
  if(!f.flat&&pl.x>=X&&pl.x<X+f.w&&pl.y>=Y&&pl.y<Y+f.h){pl.x=RD[0];pl.y=RD[1]-1;stop()}
  Object.assign(r.items[edit.mv],{x:X,y:Y});edit={k:null};hint();save()}
const hourNow=()=>{const m=/h=([\d.]+)/.exec(location.hash);if(m)return+m[1];const d=new Date();return d.getHours()+d.getMinutes()/60};
const dark=()=>{const h=hourNow();return h<5||h>=19?1:h<6.5?(6.5-h)/1.5:h>=17.5?(h-17.5)/1.5:0};
function drawChar(m,x,y,dir,mv,a,t,off){const f=mv?[1,0,2,0][Math.floor(t/110)%4]:(t+hs(m.id)%3000)%3400<130?3:0,X=Math.round(x*T-2-cx),Y=Math.round(y*T-11-cy+(a==='dance'?-Math.abs(Math.sin(t/160))*3:0));
  disc(g,'rgba(25,45,60,.26)',X+10,Y+24,7,2);const d=a==='dance'?[0,2,1,3][Math.floor(t/320)%4]:dir;g.drawImage(chr(m.avatar,d,a==='stretch'?[1,2][Math.floor(t/350)%2]:f),X,Y);
  if(a==='sweep'){const s=Math.round(Math.sin(t/180)*4);R(g,'#8a5a30',X+16+s/2,Y+10,2,11);R(g,'#ecc04a',X+13+s,Y+20,7,4);R(g,'#c0942c',X+13+s,Y+23,7,1)}
  if(a==='water'){const L=dir===2?-1:1,b=X+(L>0?16:-3);R(g,'#4a86e8',b,Y+14,6,5);R(g,'#3563b8',b+(L>0?6:-3),Y+14,3,1);for(let i=0;i<3;i++)R(g,'#8fd0fa',b+(L>0?8:-4)+i%2,Y+16+(Math.floor(t/60)+i*4)%9,1,2)}
  if(a==='fish'){const v=DV[dir];g.strokeStyle='#6b4526';g.beginPath();g.moveTo(X+10+v[0]*5,Y+15);g.lineTo(X+10+v[0]*14,Y+6+v[1]*3);g.stroke();const bx=X+10+v[0]*20,by=Y+14+v[1]*18+Math.round(Math.sin(t/400));g.strokeStyle='rgba(255,255,255,.8)';g.beginPath();g.moveTo(X+10+v[0]*14,Y+6+v[1]*3);g.lineTo(bx,by);g.stroke();R(g,'#fff',bx-1,by,3,2);R(g,'#d9483b',bx-1,by-2,3,2)}
  if(a==='read'){R(g,'#fff',X+6,Y+16,8,5);R(g,'#4350af',X+5,Y+20,10,1);R(g,'#9aa0b8',X+10,Y+16,1,4)}
  const em=m.emo||(m.pos&&m.pos.emo);if(em&&emoC[em.k]&&t>=em.t-6e4&&t<em.t+(m===me?4e3:12e3))emos.push([X+10,Y,em]);
  if(!off)labels.push({x:(X+10)*sc,y:(Y-1)*sc,m,a,t})}
let labels=[],tags=[];
/* Reduce motion (Windows: Settings → Accessibility → Visual effects → Animation effects off): no clouds, petals,
   butterflies, chimney smoke or water shimmer. */
const rmq=matchMedia('(prefers-reduced-motion: reduce)');let RM=rmq.matches;rmq.addEventListener('change',()=>{RM=rmq.matches});
function draw(t){const d=dark(),[px,py]=pos();labels=[];emos=[];petsShown=[];if(petScene!==scene){petScene=scene;petSt.clear()}g.imageSmoothingEnabled=false;
  if(scene){const pw=panel&&innerWidth>640?370/sc:0,ph=panel&&innerWidth<=640?vh*(panel==='room'?.45:.62):0;cx=Math.round(RW*T/2-(vw-pw)/2);cy=Math.round(RH*T/2-(vh-ph)/2+(ph?-16:0));R(g,'#1c2340',0,0,vw,vh);g.drawImage(roomC(edit&&edit.pv?{...scene.room,[edit.pv.k]:edit.pv.i}:scene.room),-6-cx,-6-cy);
    const L=[];[...scene.room.items.keys()].sort((a,b)=>(layer(F[scene.room.items[b].k]||{})-layer(F[scene.room.items[a].k]||{}))||a-b).forEach(i=>{const it=scene.room.items[i],f=F[it.k];if(!f)return;const dr=()=>{g.globalAlpha=edit&&edit.mv===i?.55:1;if(!f.flat&&!f.wall)R(g,'rgba(40,30,60,.2)',it.x*T+2-cx,(it.y+f.h)*T-2-cy,f.w*T-1,3);g.drawImage(fc(it),it.x*T-cx,it.y*T-f.up-cy);g.globalAlpha=1};f.wall||f.flat?dr():L.push([(it.y+f.h)*T-1,dr])});
    if(scene.ox){const[x,y]=scene.ox;L.push([(y+1)*T,()=>drawChar(scene,x,y,0,false,'read',t)]);queuePet(L,scene,x,y,t,scene.id)}
    queuePet(L,me,px,py,t,'me');
    L.push([(py+1)*T,()=>drawChar(me,px,py,pl.dir,!!pl.nx,null,t)]);L.sort((a,b)=>a[0]-b[0]).forEach(l=>l[1]());
    if(edit&&edit.at){const f=F[edit.k];g.globalAlpha=.7;g.drawImage(f.c,edit.at[0]*T-cx,edit.at[1]*T-f.up-cy);g.globalAlpha=1}
    if(edit){g.fillStyle='rgba(67,80,175,.25)';for(let y=2;y<=RH;y++)g.fillRect(-cx,y*T-cy,RW*T,1);for(let x=0;x<=RW;x++)g.fillRect(x*T-cx,32-cy,1,(RH-2)*T)}overlay(t);return}
  if(FARM.on){FARM.draw(t,px,py,d);return}
  cx=Math.round(Math.max(0,Math.min(W*T-vw,px*T+8-vw/2)));cy=Math.round(Math.max(0,Math.min(H*T-vh,py*T+8-vh/2)));
  const wx=weather(t),fe=fest(t);g.drawImage(groundC,cx,cy,vw,vh,0,0,vw,vh);const vis=(x,y,w,h)=>x+w>cx&&y+h>cy&&x<cx+vw&&y<cy+vh,q=t/500;
  for(let y=24;y<36;y++)for(let x=8;x<28;x++)if(G[I(x,y)]===2&&vis(x*T,y*T,T,T)&&(x*5+y*3)%4===0){const s=RM?x%4:Math.floor(q+x)%4;R(g,'#a9dcfa',x*T+3+s-cx,y*T+7-cy,6,1);R(g,'#e3f6ff',x*T+4+s-cx,y*T+7-cy,2,1);R(g,'#8fccf5',x*T+7-s-cx,y*T+11-cy,4,1)}
  for(const l of litter)if(!me.done[l.id]&&vis(l.x*T,l.y*T,T,T)){const X=l.x*T-cx,Y=l.y*T-cy;if(l.k==='weed'){R(g,'#2f6f35',X+4,Y+4,2,9);R(g,'#2f6f35',X+8,Y+2,2,11);R(g,'#2f6f35',X+12,Y+5,2,8);R(g,'#a46fc0',X+7,Y+1,4,3);R(g,'#a46fc0',X+3,Y+3,3,2)}else{R(g,'#8f5420',X+3,Y+11,11,2);for(const[a,b,c]of[[3,8,0],[7,6,1],[10,8,2],[6,9,3],[9,4,0],[4,5,2]])R(g,['#e0923c','#c9572e','#ecbb42','#b8772c'][c],X+a,Y+b,4,3)}}
  drawHunt(px,py);
  BEDS.forEach(([x,y],i)=>{if(vis(x*T,y*T-8,T,24)){const w=!bedDry(i);if(w)soil(g,x*T-cx,y*T-cy,1);plant(g,x*T-cx,y*T-cy,3,i%4)}});
  const L=[],add=(b,x,y,w,h,f)=>{if(vis(x,y,w,h))L.push([b,f])},im=(c,x,y,b)=>add(b,x,y,c.width,c.height,()=>g.drawImage(c,x-cx,y-cy));
  for(const[x,y,k]of TREES){if(vis(x*T-8,y*T-20,60,60))disc(g,'rgba(20,50,55,.24)',x*T+19-cx,y*T+29-cy,17,5);im(treeC[k],x*T-6,y*T-22,(y+2)*T)}
  const lit=[];
  for(const p of PLOTS){if(!vis(p.x*T,p.y*T-20,8*T,9*T))continue;const w=owner(p.i);im(signC,(p.x+2)*T,(p.y+6)*T-3,(p.y+7)*T-2);
    if(!w){labels.push({x:((p.x+3.5)*T-cx)*sc,y:((p.y+5)*T-cy)*sc,sign:'Empty lot'});continue}
    const hh=w.house,HX=(p.x+1)*T-8-cx,HY=(p.y+5)*T-97-cy;g.fillStyle='rgba(20,45,55,.2)';g.beginPath();g.moveTo(HX+86,HY+58);g.lineTo(HX+102,HY+70);g.lineTo(HX+102,HY+101);g.lineTo(HX+12,HY+101);g.lineTo(HX+12,HY+95);g.lineTo(HX+86,HY+95);g.fill();
    if(hh.path)g.drawImage(pathC[hh.path],(p.x+3)*T-cx,(p.y+5)*T-cy);im(houseC(hh),HX+cx,HY+cy,(p.y+5)*T-2);if(hh.top===0&&w&&!RM)for(let i=0;i<4;i++){const u=((t/2600+i/4+p.i*.37)%1),sx=HX+73+Math.sin(u*5+p.i)*3+u*9,sy=HY+(hh.style===4?14:0)-u*24;L.push([(p.y+5)*T+1,()=>disc(g,`rgba(245,247,252,${.42*(1-u)})`,Math.round(sx),Math.round(sy),1+Math.floor(u*4))])}
    if(hh.yard)im(yardC[hh.yard],(p.x+1)*T-4,(p.y+6)*T-33,(p.y+6)*T);if(hh.yard2)im(yardC[hh.yard2],(p.x+1)*T-4,(p.y+7)*T-33,(p.y+7)*T-3);
    if(hh.fence){const f=fenceC(hh.fence,hh.trim);im(f,(p.x+1)*T-1,(p.y+7)*T-18,(p.y+7)*T-1);im(f,(p.x+4)*T-1,(p.y+7)*T-18,(p.y+7)*T-1)}
    plots(p).forEach(([x,y],i)=>{const q=w.garden[i];soil(g,x*T-cx,y*T-cy,wx==='rain'||(q&&!ready(q,t)));if(q)plant(g,x*T-cx,y*T-cy,Math.min(3,stage(q,t)),q.k)});
    if(d>.3)lit.push([p,hh]);labels.push({x:((p.x+3.5)*T-cx)*sc,y:((p.y+7)*T+1-cy)*sc,sign:(w===me?'My house':w.name+"'s house"),hearts:heartsFor(w)})}
  for(const[x,y]of BENCH)im(benchC,x*T-1,y*T-4,(y+1)*T);for(const[x,y]of LAMPS){im(lampC,x*T+1,y*T-22,(y+1)*T);if(xmasOn(t))im(parolC,x*T+1,y*T-39,(y+1)*T+.1);if(fe==='halloween')im(pumpC,x*T+13,y*T+4,(y+1)*T+.2)}im(boardC,BOARD[0]*T-2,BOARD[1]*T-16,(BOARD[1]+1)*T);
  if(xmasOn(t))im(xmasC,FTN[0]*T-8,FTN[1]*T-46,(FTN[1]+2)*T);else im(ftnC,FTN[0]*T-4,FTN[1]*T-12,(FTN[1]+2)*T);
  im(FARM.gateC,45*T,69*T-46,69*T+2);if(vis(45*T,66*T,4*T,4*T))labels.push({x:(47*T-cx)*sc,y:(69*T-cy)*sc-17,sign:'Farm'});
  if(statueOn)im(statueC,STATUE[0]*T-1,STATUE[1]*T-18,(STATUE[1]+1)*T);
  if(EVENTS.length){L.push([29*T-1,()=>bunting(28,t,wx)],[32*T-1,()=>bunting(31,t,wx)]);if(EVENTS.some(e=>/birthday|bday|kaarawan/i.test(e.title)))L.push([(BOARD[1]+1)*T+.1,()=>balloons(t)]);
    if(vis(BOARD[0]*T-60,BOARD[1]*T-40,160,60)){const e0=EVENTS[0].title;labels.push({x:((BOARD[0]+1)*T-cx)*sc,y:(BOARD[1]*T-12-cy)*sc,sign:'📅 '+(e0.length>26?e0.slice(0,25)+'…':e0)+(EVENTS.length>1?` +${EVENTS.length-1}`:'')})}}
  for(const m of members){const a=m.at=locate(m,t);if(!a.in)add((a.y+1)*T,a.x*T-4,a.y*T-14,24,34,()=>drawChar(m,a.x,a.y,a.dir,a.mv,a.act,t));if(!a.in)queuePet(L,m,a.x,a.y,t,m.id)}
  add((py+1)*T+.5,px*T-4,py*T-14,24,34,()=>drawChar(me,px,py,pl.dir,!!pl.nx,fishing?'fish':null,t));queuePet(L,me,px,py,t,'me');
  L.sort((a,b)=>a[0]-b[0]).forEach(l=>l[1]());
  for(const p of parts)R(g,p.c,Math.round(p.x-cx),Math.round(p.y-cy),2,2);
  if(d<.6&&!RM){const grey=wx==='cloud'||wx==='rain';g.fillStyle=`rgba(24,52,84,${(grey?.15:.09)*(1-d)})`;for(let i=0;i<(grey?15:7);i++){const X=((i*337+t/(wx==='wind'?30:90))%(W*T+400))-200-cx,Y=(i*211+(i>6?97:0))%(H*T)-cy;if(X<-150||X>vw+150||Y<-60||Y>vh+60)continue;g.beginPath();g.ellipse(X,Y,74,24,0,0,7);g.ellipse(X+46,Y+13,58,20,0,0,7);g.ellipse(X-40,Y+11,48,17,0,0,7);g.fill()}
    if(wx==='sun')for(let i=0;i<9;i++){const X=Math.round((i*173+Math.sin(t/1700+i)*46+Math.sin(t/900+i*2)*16)%(W*T)+300+i*70-cx),Y=Math.round((i*131)%(H*T-300)+150+Math.sin(t/1100+i*3)*26-cy);if(X<0||Y<0||X>vw||Y>vh)continue;const w0=Math.floor(t/130+i)%2?2:1,co=['#fff','#ffcf3d','#ff9ecb'][i%3];R(g,co,X-w0,Y-1,w0,2);R(g,co,X+1,Y-1,w0,2);R(g,INK,X,Y-1,1,3)}}
  if(!RM){const snow=(fe==='xmas'||fe==='newyear')&&wx!=='rain';
    if(snow)for(let i=0;i<46;i++){const X=Math.round(((i*89)%(vw+20))-10+Math.sin(t/900+i)*10),Y=Math.round((i*53+t/(40+i%6*8))%(vh+10)-5),z=i%3?1:2;R(g,'#fff',X,Y,z,z)}
    if(fe==='valentine'&&wx!=='rain')for(let i=0;i<16;i++){const X=Math.round(((i*97+t/60)%(vw+20))-10+Math.sin(t/800+i)*8),Y=Math.round((i*61+t/(50+i%5*6))%(vh+10)-5),hc=i%2?'#f2577a':'#ff9ecb';R(g,hc,X,Y);R(g,hc,X+2,Y);R(g,hc,X,Y+1,3,1);R(g,hc,X+1,Y+2)}
    if(wx!=='rain'&&!snow){const n=wx==='wind'?36:12,f=wx==='wind'?3:1;for(let i=0;i<n;i++){const X=Math.round(((i*97+t/38*f)%(vw+20))-10+Math.sin(t/800+i)*8),Y=Math.round((i*61+t/(46+i%5*6)*(wx==='wind'?.7:1))%(vh+10)-5);R(g,['#f7a8c4','#f2c14e','#9ed86f'][i%3],X,Y,2,Math.floor(t/260+i)%2?2:1)}}}
  if(wx==='cloud'||wx==='rain'){g.fillStyle=wx==='rain'?'rgba(40,60,100,.18)':'rgba(80,90,110,.1)';g.fillRect(0,0,vw,vh)}
  if(wx==='rain'&&!RM){g.fillStyle='rgba(205,225,255,.55)';for(let i=0;i<140;i++){const X=Math.round((i*131+t/7)%(vw+40))-20,Y=Math.round((i*71+t/2.2*(1+i%3*.2))%(vh+20))-10;g.fillRect(X,Y,1,5)}}
  {const h0=hourNow(),su=Math.max(0,1-Math.abs(h0-17.8)/1.3)*.22+Math.max(0,1-Math.abs(h0-5.9)/1.1)*.16;if(su>0){g.fillStyle=`rgba(255,150,80,${su})`;g.fillRect(0,0,vw,vh)}}
  if(d>0){g.globalCompositeOperation='multiply';g.fillStyle=`rgba(92,104,190,${.72*d})`;g.fillRect(0,0,vw,vh);g.globalCompositeOperation='source-over';
    for(const[p,hh]of lit){const HX=(p.x+1)*T-8-cx,HY=(p.y+5)*T-97-cy;for(const x of[26,70]){for(const[q,a]of[[15,.1],[10,.14]])disc(g,`rgba(255,214,120,${a*d})`,HX+x,HY+70,q);for(const[a,b]of[[-6,63],[1,63],[-6,70],[1,70]])R(g,`rgba(255,226,138,${.9*d})`,HX+x+a,HY+b,5,5)}
      if(hh.light===1)for(let i=0;i<14;i++)if((Math.floor(t/450)+i)%3){disc(g,'rgba(255,240,190,.16)',HX+11+i*6,HY+59,3);R(g,FL[i%4],HX+10+i*6,HY+58,3,3)}
      if(hh.light===2)for(const x of[12,36,60,84]){disc(g,'rgba(255,140,90,.2)',HX+x,HY+61,8);disc(g,'#ff8d6b',HX+x,HY+61,3)}
      if(hh.light===3)for(let i=0;i<26;i++)if((i+Math.floor(t/300))%4)R(g,'#e8f6ff',HX+10+i*3,HY+55,1,3+(i*7)%5)}
    for(const[x,y]of LAMPS)if(vis(x*T-30,y*T-50,80,80)){const X=x*T+8-cx,Y=y*T-14-cy;for(const[r,a]of[[26,.1],[17,.13],[9,.2]])disc(g,`rgba(255,226,138,${a*d})`,X,Y,r);R(g,'#fff4c4',X-3,Y-4,6,7);
      if(xmasOn(t)){disc(g,`rgba(255,120,90,${.22*d})`,X-1,Y-20,9);disc(g,`rgba(255,226,138,${.5*d})`,X-1,Y-20,3)}
      if(fe==='halloween'){const PX=x*T+13-cx,PY=y*T+4-cy;disc(g,`rgba(255,170,60,${.2*d})`,PX+7,PY+7,9);R(g,'#ffcf3d',PX+4,PY+6,2,2);R(g,'#ffcf3d',PX+9,PY+6,2,2);R(g,'#ffcf3d',PX+5,PY+9,5,1)}}}
  if(fe==='newyear'&&d>.3&&!RM)for(let k=0;k<3;k++){const P=1700,s=Math.floor(t/P)-k,u=(t-s*P)/P/1.6;if(u>1)continue;const r=rng('fw'+s),X=Math.round(r()*vw),Y=Math.round(20+r()*vh*.4),col=FL[Math.floor(r()*4)],R0=6+u*34;g.globalAlpha=Math.max(0,1-u);for(let i=0;i<18;i++){const a=i/18*6.283;R(g,col,Math.round(X+Math.cos(a)*R0),Math.round(Y+Math.sin(a)*R0+u*u*10),2,2)}g.globalAlpha=1}
  if(xmasOn(t)&&vis(FTN[0]*T-8,FTN[1]*T-44,48,76))for(let i=0;i<16;i++){const y=14+(i*17)%50,w=4+y*.28,x=24+Math.round(Math.sin(i*2.4)*w*.62);if((Math.floor(t/500)+i)%3)R(g,FL[i%4],FTN[0]*T-8+x-cx,FTN[1]*T-44+y-cy,2,2)}
  overlay(t)}
/* Festive bunting between the plaza lamps on days with a calendar event, and balloons on the board for a birthday. */
function bunting(y,t,wx){const x0=37*T+8-cx,x1=56*T+8-cx,y0=y*T-19-cy;if(x1<0||x0>vw||y0>vh+10||y0<-30)return;const n=x1-x0;
  for(let i=0;i<=n;i++){const sg=Math.round(Math.sin(i/n*Math.PI)*9);R(g,'#59606f',x0+i,y0+sg);if(i%9===4){const col=FL[Math.floor(i/9)%4],fl=wx==='wind'&&!RM?Math.round(Math.sin(t/140+i)):0;for(let j=0;j<5;j++)R(g,col,x0+i-2+Math.floor(j/2)+(j>2?fl:0),y0+sg+1+j,5-j,1)}}}
function balloons(t){const bx=BOARD[0]*T-cx,by=BOARD[1]*T-16-cy;[['#f2577a',0,0],['#ffcf3d',10,-5],['#4f9df0',20,-1]].forEach(([c,dx,dy],i)=>{const b=RM?0:Math.round(Math.sin(t/600+i*2)*2),X=bx+dx+6,Y=by+dy-14+b;
  for(let j=0;j<14;j++)R(g,'rgba(60,60,80,.6)',X+Math.round(Math.sin(j/3+i)),Y+5+j);disc(g,sh(c,-.2),X,Y,4,5);disc(g,c,X-1,Y-1,3,4);R(g,'#fff',X-2,Y-3,1,2)})}
function rr(x,y,w,h,r){o.beginPath();o.roundRect(x,y,w,h,r)}
function overlay(t){drawEmos(t);tags=[];o.setTransform(dpr,0,0,dpr,0,0);o.clearRect(0,0,innerWidth,innerHeight);o.textAlign='center';o.textBaseline='middle';const fnt=(n,b)=>o.font=`${b} ${n}px "Trebuchet MS","Segoe UI",sans-serif`;
  for(const l of labels)if(l.sign){fnt(11,700);const tx=l.sign+(l.hearts?`  \u2665${l.hearts}`:'');const w=o.measureText(tx).width+10;o.fillStyle='rgba(74,47,24,.88)';rr(l.x-w/2,l.y,w,16,3);o.fill();o.fillStyle='#fff3d8';o.fillText(tx,l.x,l.y+8.5)}
  for(const l of labels)if(!l.sign){const on=l.m===me||l.m.online;fnt(11,700);const nb=l.m.bot&&!CONFIG.DEMO,w=o.measureText(l.m.name).width+(l.m===me||nb?10:20),y=l.y-15;o.fillStyle=l.m===me?'rgba(67,80,175,.94)':nb?'rgba(116,86,58,.86)':on?'rgba(28,35,64,.84)':'rgba(92,98,118,.84)';rr(l.x-w/2,y,w,15,7);o.fill();tags.push({m:l.m,x:l.x-w/2,y,w,h:15});o.fillStyle='#fff';o.fillText(l.m.name,l.x+(l.m===me||nb?0:5),y+8);if(l.m!==me&&!nb){o.fillStyle=on?(l.m.away?'#f2b81f':'#4be07c'):'#c5c9d6';o.beginPath();o.arc(l.x-w/2+8,y+7.5,3,0,7);o.fill()}
    if(l.a==='nap'||(l.m!==me&&l.m.online&&l.m.away)){fnt(13,700);o.fillStyle='#fff';o.strokeStyle='#25305a';o.lineWidth=3;const s='z'.repeat(1+Math.floor(t/600)%3);o.strokeText(s,l.x+22,y-6);o.fillText(s,l.x+22,y-6)}}
  for(const l of labels)if(!l.sign&&l.m.bub&&l.m.bub.t>t){const b=l.m.bub;fnt(13,600);const w=o.measureText(b.s).width+18,y=l.y-45;const x=Math.max(w/2+4,Math.min(innerWidth-w/2-4,l.x));o.globalAlpha=Math.min(1,(b.t-t)/500);o.fillStyle='#fff';o.strokeStyle='#25305a';o.lineWidth=2;rr(x-w/2,y,w,25,8);o.fill();o.stroke();o.beginPath();o.moveTo(l.x-5,y+24);o.lineTo(l.x,y+31);o.lineTo(l.x+5,y+24);o.fill();o.stroke();o.fillStyle='#25305a';o.fillText(b.s,x,y+13);o.globalAlpha=1}
  if(fishing&&fishing.bite){const[px,py]=pos();fnt(34,900);o.fillStyle='#d9483b';o.strokeStyle='#fff';o.lineWidth=6;const X=(px*T+8-cx)*sc,Y=(py*T-34-cy)*sc;o.strokeText('!',X,Y);o.fillText('!',X,Y)}}
let last=performance.now(),lastA='',tick=0;
function loop(n){requestAnimationFrame(loop);if(n-last<30)return;const dt=Math.min(.1,(n-last)/1000),t=now();last=n;
  if(fishing){if(!fishing.bite&&t>fishing.at){fishing.bite=1;fishing.end=t+1600;SFX.bite()}else if(fishing.bite&&t>fishing.end){fishing=null;SFX.miss();dlg('It got away. Press the button when you see the "!".')}}
  step(dt);if(FARM.on)FARM.roam(dt);for(const p of parts){p.t-=dt;p.vy+=160*dt;p.x+=p.vx*dt;p.y+=p.vy*dt}parts=parts.filter(p=>p.t>0);
  if(CONFIG.DEMO)demoTick(t);if(t>tick){tick=t+1000;if(mapMode==='view')drawMap(t);chatter(t);daily();nxt();huntLine();sharePos();FARM.tick();rainCare(t);if(saleRaw&&saleLive(saleRaw)!==!!SALE){priceSale();hud()}goalCheck();goalRefresh();const so=statueNow();if(so!==statueOn){statueOn=so;S[I(...STATUE)]=so?1:0}const w=weather(t);$('#clock').innerHTML=`${tName(t)}<small title="${WX[w][2]}">${WX[w][1]} ${WX[w][0]} · ${new Date(t).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</small>`}
  huntCheck();draw(t);const a=busy||edit?null:action(),s=a?a.l:'';if(s!==lastA){lastA=s;const b=$('#act');b.hidden=!s;b.textContent=s}}

/* ===== THE FARM (js/village-farm.js) ===== */
const FARM=makeFarm();

/* ===== TALKING TO SANKYO CHAT (js/village.js) =====
   Every message is {sv:1, t:<type>, ...}. Only the app window that holds this page is listened to.
   App → village
     init     {me:{id,name}, plot, data, members, mod, gone, hunt, events, rules, loyalty}   data = my saved progress, or null the first time;
              plot null = I have no lot yet: the map opens to choose one
     members  {list:[{id,name,online,away,status,plot,avatar,house,room,garden,notes,hearts,hide,pet,gifts,wk,won,fg,fb,pos}]}
              online = in the village right now; away/status = their Sankyo Chat presence; pos {x,y,dir,act,emo} comes
              from their presence file; gifts/wk/won = gifts they gave, their village goal count, weeks the goal was reached;
              fg/fb = crops they gave to the farm's bridge, and whether they have seen it finished
     events   {list:[{title,time,place}]}   today's calendar events I can see
     rules    {rules}           the super admin changed the village rules (prices, missions, goal, timing); also in init
     loyalty  {days}            workdays (Mon–Fri) I have logged in to Sankyo Chat: exclusive pets and roofs; also in init
     say      {id, text}        a new #village message (or a treasure hunt find): a bubble over that person's head
     hunt     {items:[{n,x,y,found,px}], reveal, pick, hot, warm, text, done}   today's treasure hunt
     gone     {keys, mod}       guestbook notes an admin removed, and whether I may remove notes
     plot     {plot}            my claim went through: move in
     claimFail {plot}           someone took that lot a moment earlier
     choose   {}                someone claimed my lot a moment before me: choose another
   Village → app
     ready                      this page has loaded
     save     {data}            my progress changed: write it to my file
     pos      {pos, now}        where I am; now = true when it should be shared at once (emote, entering a house)
     claim    {plot}            I chose this lot (it must not belong to a member)
     profile  {id}              show someone's Sankyo Chat profile (my own id too: I clicked my name tag)
     dm       {id}              open a private chat with them
     huntPick {x, y}            I'm standing on a treasure hunt item
     hunt                       open the treasure hunt leaderboard
     removeNote {key}           an admin removes a guestbook note
     composer                   Enter was pressed: move to the message box */
const post=(t,o)=>{if(EMB)parent.postMessage(Object.assign({sv:1,t},o),'*')};
let GONE=new Set(),MOD=false,HUNT=null,EVENTS=[],started=false,lastPos='',lastNow='',picked='';
function huntLine(){const e=$('#hh');if(!e)return;if(!HUNT||scene||FARM.on){e.hidden=true;return}e.hidden=false;let s;
  if(HUNT.done)s=HUNT.text.done;else{const[px,py]=pos();let d=Infinity;for(const it of HUNT.items)if(!it.found)d=Math.min(d,Math.hypot(px-it.x,py-it.y));s=d<=HUNT.reveal?HUNT.text.here:d<=HUNT.hot?HUNT.text.hot:d<=HUNT.warm?HUNT.text.warm:HUNT.text.cold}
  e.textContent=s}
function huntCheck(){if(!HUNT||scene||FARM.on||pl.nx)return;const it=HUNT.items.find(it=>!it.found&&Math.hypot(pl.x-it.x,pl.y-it.y)<=HUNT.pick);const k=it?it.n+':'+pl.x+','+pl.y:'';if(k&&k!==picked)post('huntPick',{x:pl.x,y:pl.y});picked=k}
function drawHunt(px,py){if(!HUNT)return;for(const it of HUNT.items){if(it.found||Math.hypot(px-it.x,py-it.y)>HUNT.reveal)continue;const X=it.x*T+8-cx,Y=it.y*T+13-cy;R(g,'rgba(0,0,0,.18)',X-7,Y,14,2);for(const[a,b,w,h,c]of it.px)R(g,c,X+a,Y+b,w,h);R(g,'#fff',X-8,Y-13,1,3);R(g,'#fff',X-9,Y-12,3,1)}}
const myPos=()=>window.SankyoVillage.getPos();
function sharePos(){const p=myPos(),k=JSON.stringify(p),n=JSON.stringify([p.act,p.emo&&p.emo.t]);if(k===lastPos)return;const urgent=n!==lastNow;lastPos=k;lastNow=n;post('pos',{pos:p,now:urgent})}
function start(){if(started)return;started=true;loyGrant(false);badge();solidYards();daily();hud();nav();if(innerWidth<=640)$('#stat').open=false;
  if(fresh){avatarP();dlg('Welcome to Sankyo Village! Make your avatar, then close the panel to start.')}else if(me.newsDay!==dayKey()||newGifts().length||loyNew.length)newsP();requestAnimationFrame(loop)}
const names=a=>Array.isArray(a)?a.slice(0,1000).map(n=>String(n).slice(0,60)):[];
/* The super admin's village rules (Admin → Village in Sankyo Chat; checked and filled in by js/village.js). */
function applyRules(r){if(!r||typeof r!=='object')return;FARM.rules(r);const n=(v,d,lo=0)=>Number.isFinite(v)&&v>=lo?v:d;
  CONFIG.GROW_MS=n(r.growMin,20,1)*60e3;CONFIG.BATCH_MS=n(r.litterMin,10,1)*60e3;CONFIG.DAILY_EXTRA=n(r.dailyExtra,40);CONFIG.START_COINS=n(r.startCoins,0);CONFIG.SELL_BACK=Math.min(1,n(r.sellBack,50)/100);BONUS=n(r.bonus,50);
  for(const k in MIS){const m=r.mis&&r.mis[k];if(Array.isArray(m)){MIS[k][1]=n(m[0],MIS[k][1],1);MIS[k][2]=n(m[1],MIS[k][2])}}
  const hsc=n(r.houseScale,100,1)/100,fsc=n(r.furnScale,100,1)/100;for(const k in PART)HP0[k]=Math.round(PART[k].p*CONFIG.PRICE_SCALE*hsc);for(const k in F)if(F[k].bp)F[k].lp=Math.max(1,Math.round(F[k].bp*fsc));
  LIST.deco=n(r.deco,LIST.deco);LIST.big=n(r.big,LIST.big);LIST.pet=n(r.pet,LIST.pet);MOVE_P=n(r.move,MOVE_P);saleRaw=r.sale&&typeof r.sale==='object'?r.sale:null;priceSale();
  GOAL_ON=r.goalOn!==false;GOAL_KIND=GOALS[r.goalKind]?r.goalKind:'auto';GOAL_MIN=n(r.goalMin,5,1);GOAL_PAY=n(r.goalPay,100);GOALS.fish[1]=n(r.goalFish,10,1);GOALS.flower[1]=n(r.goalFlower,4,1);GOALS.sweep[1]=n(r.goalSweep,25,1);LOY_AT=[n(r.loy1,30,1),n(r.loy2,60,1),n(r.loy3,90,1)]}
const evs=a=>(Array.isArray(a)?a:[]).filter(e=>e&&typeof e.title==='string').slice(0,6).map(e=>({title:e.title.slice(0,80),time:/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)?e.time:'',place:typeof e.place==='string'?e.place.slice(0,60):''}));
addEventListener('message',e=>{if(!EMB||e.source!==parent)return;const m=e.data;if(!m||m.sv!==1)return;
  if(m.t==='init'){applyRules(m.rules);me.id=String(m.me.id);me.name=String(m.me.name||'Me');me.plot=m.plot;loadMe(m.data);LOY=loyNum(m.loyalty);GONE=new Set(m.gone||[]);MOD=!!m.mod;HUNT=m.hunt||null;NAMES=names(m.names);EVENTS=evs(m.events);setMembers(m.members||[]);giftPing(true);stop();FARM.off();scene=null;sizeRoom();size();[pl.x,pl.y]=homeSpot();pl.dir=0;day='';litter=[];if(me.plot==null){mapP('choose');return}start();solidYards();daily();hud();nav()}
  else if(m.t==='events'){EVENTS=evs(m.list);hud()}
  else if(m.t==='loyalty'){LOY=loyNum(m);if(started){loyGrant(true);if(panel==='avatar')avatarP();else if(panel==='house')houseP()}}
  else if(m.t==='rules'){applyRules(m.rules);if(started){loyGrant(true);hud();if(panel==='house')houseP();else if(panel==='room')roomP();else if(panel==='avatar')avatarP();else if(panel==='gift')giftP()}}
  else if(m.t==='members'){if(m.names)NAMES=names(m.names);setMembers(m.list||[]);giftPing(!started);goalRefresh();if(scene&&scene!==me){const o=members.find(x=>x.id===scene.id);if(o){o.oIn=scene.oIn;o.ox=scene.ox;scene=o}}if(panel==='guest')guestP();nav()}
  else if(m.t==='say'){const o=m.id===me.id?me:members.find(x=>x.id===m.id);if(o)say(o,String(m.text||''))}
  else if(m.t==='hunt'){HUNT=m.hunt||null;huntLine()}
  else if(m.t==='gone'){GONE=new Set(m.keys||[]);MOD=!!m.mod;if(panel==='guest')guestP()}
  else if(m.t==='plot'&&PLOTS[m.plot])movedIn(m.plot);
  else if(m.t==='claimFail'){if(mapMode==='choose'||mapMode==='move')mapP(mapMode,'Someone chose that lot a moment ago.')}
  else if(m.t==='choose')mapP('choose','Someone chose your lot a moment before you did, so please choose another.')});
addEventListener('pagehide',()=>{if(saveT){clearTimeout(saveT);saveT=0;post('save',{data:myData()})}});
window.SankyoVillage={getPos:()=>({...(scene?{x:door(PLOTS[scene.plot])[0],y:door(PLOTS[scene.plot])[1],dir:0,act:'home'}:FARM.on?{x:VM.GATE[0],y:VM.GATE[1]-1,dir:0,act:'farm'}:{x:pl.x,y:pl.y,dir:pl.dir,act:fishing?'fish':null}),emo:me.emo&&now()-me.emo.t<12e3?me.emo:null})};
if(EMB){$('#bT').hidden=true;$('#say').hidden=true;post('ready')}
else{let d=null;try{d=JSON.parse(localStorage.getItem(KEY))}catch(e){}me.name='Me';loadMe(d);me.plot=d&&PLOTS[d.plot]?d.plot:null;[pl.x,pl.y]=homeSpot();demo();if(me.plot==null)mapP('choose');else start()}
