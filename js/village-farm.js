/* Sankyo Fields (1.23): the farm outside the village gate. An original farm game, part of Sankyo Village.
 *  - Loaded by assets/village.html before js/village-game.js, which calls makeFarm() once and uses the village's own
 *    drawing, walking, panels and saving. Nothing here touches the shared drive.
 *  - Everyone has their own farm. It is saved in their village file as `farm`:
 *      p      28 field squares: null or {k: crop, g: days grown, w: day number it was last watered}
 *      seeds, bag   {crop or item number: how many}
 *      an, fr       day number each animal and the persimmon tree was last collected
 *      last         last day the plants grew;  sold [day number, coins earned from selling that day]
 *      given, br    crops I gave to the bridge, and whether I have seen it finished
 *  - Plants grow one real day at a time: watered (or rained on) one day, taller the next. They never die.
 *  - The season follows the real month (December is winter). Weather is the village's own weather.
 *  - The bridge is shared: its total adds up `given` from everyone's files, like the weekly village goal.
 *  - The super admin sets the daily limit on farm sales and the size of the bridge project in Admin → Village → Farm. */
"use strict";
function makeFarm(){
const MW=40,MH=26,at0=(x,y)=>y*MW+x,Gr=new Uint8Array(MW*MH),So=new Uint8Array(MW*MH),rnd=n=>Math.floor(Math.random()*n);
const SEAS=['Spring','Summer','Autumn','Winter'],SI=['🌸','🌻','🍁','❄️'];
/* crops: name, season, days to grow, seed price, selling price */
const CROP=[['Strawberry',0,2,6,14],['Snow pea',0,1,4,8],['Tomato',1,2,7,16],['Corn',1,3,9,24],['Pumpkin',2,3,10,28],['Sweet potato',2,2,7,16],['Daikon',3,2,6,14],['Leek',3,1,4,8]];
const ITEM=[...CROP.map(c=>[c[0],c[4]]),['Egg',8],['Milk',12],['Wool',15],['Persimmon',12],['Berry jam',36],['Pea omelette',22],['Garden soup',52],['Pumpkin pudding',62],['Winter stew',30]];
const DISH=[[12,{0:2}],[13,{1:1,8:1}],[14,{2:1,3:1}],[15,{4:1,8:1,9:1}],[16,{6:1,7:1}]];
const icons=ITEM.map((_,k)=>{const c=mk(18,18).getContext('2d');
 if(k===0){disc(c,'#d93a4a',9,9,5);R(c,'#d93a4a',7,13,5,2);R(c,'#ef6a72',6,7,3,3);for(const[x,y]of[[7,11],[11,8],[11,12],[8,8]])R(c,'#ffe08a',x,y);R(c,'#4aa045',5,3,9,2);R(c,'#3f8f3c',8,2,2,2)}
 if(k===1){for(let i=0;i<9;i++){R(c,'#5fae4a',4+i,4+i,4,3);R(c,'#a5e283',4+i,4+i,2,1)}for(const q of[6,9,12])disc(c,'#c8f0a0',q+1,q+1,1)}
 if(k===2){disc(c,'#c83a2c',9,10,6);disc(c,'#e85a45',8,9,4);R(c,'#ffb09a',6,7,2,2);R(c,'#3f8f3c',6,3,7,2);R(c,'#3f8f3c',9,2,1,4)}
 if(k===3){for(let y=2;y<15;y++)for(let x=0;x<6;x++)if(y>3||x%5)R(c,(x+y)%2?'#ffd34a':'#f0b429',6+x,y);R(c,'#5fae4a',4,8,3,8);R(c,'#7cc25e',11,7,3,9);R(c,'#5fae4a',6,14,6,2)}
 if(k===4){disc(c,'#d9701f',9,10,7,5);disc(c,'#ef8d35',9,10,4,5);disc(c,'#f7a94f',9,10,1,5);R(c,'#4a7a35',8,2,3,4)}
 if(k===5){for(let i=0;i<9;i++)disc(c,'#9c3f63',4+i,13-i,i>1&&i<7?3:1);for(let i=2;i<7;i++)R(c,'#c76688',3+i,11-i,2,2)}
 if(k===6){for(let y=6;y<17;y++){const w=y<13?3:y<15?2:1;R(c,'#fbfaf2',9-w,y,w*2,1);R(c,'#d9dccb',8+w,y,1,1)}R(c,'#4aa045',5,1,2,5);R(c,'#6cc254',8,0,2,6);R(c,'#4aa045',11,1,2,5)}
 if(k===7){R(c,'#fbfaf2',7,8,4,9);R(c,'#dfe6cf',10,8,1,9);R(c,'#7cc25e',6,4,6,5);R(c,'#3f8f3c',4,1,3,5);R(c,'#3f8f3c',11,1,3,5);R(c,'#5fae4a',8,1,2,5)}
 if(k===8){disc(c,'#ecd9bd',9,10,5,6);disc(c,'#fdf5e6',8,9,3,4)}
 if(k===9){R(c,'#dff0fa',5,6,8,10);R(c,'#fff',6,8,6,7);R(c,'#4f7fd1',5,10,8,3);R(c,'#4f7fd1',7,2,4,3);R(c,'#dff0fa',6,5,6,1)}
 if(k===10){disc(c,'#e3dccb',9,10,6);for(const[x,y]of[[6,8],[11,7],[9,12],[12,12],[6,12]])disc(c,'#fbf7ec',x,y,2)}
 if(k===11){disc(c,'#e0681f',9,10,6,5);disc(c,'#f58c3c',7,9,3,2);R(c,'#3f8f3c',5,4,8,2);R(c,'#6b4429',8,2,2,3)}
 if(k===12){R(c,'#c23f56',4,6,10,10);R(c,'#e8697c',5,8,3,6);R(c,'#fbf5e8',7,9,6,4);R(c,'#e9b93a',4,3,10,3)}
 if(k>12){const q=[['#ffe08a','#7cc25e'],['#e0683a','#ffd34a'],['#f0a040','#fff3d6'],['#e6d9b0','#6cb05a']][k-13];disc(c,'#4350af',9,11,7,5);R(c,'#4350af',6,15,7,2);disc(c,'#fbfaf2',9,8,7,3);disc(c,q[0],9,8,5,2);for(const x of[6,9,12])R(c,q[1],x-1,7+x%2,2,2);R(c,'#7d8be0',4,12,2,2)}
 outline(c);return c.canvas});
const beast=k=>{const c=mk(36,30).getContext('2d'),eye=(x,y)=>{R(c,INK,x,y,2,3);R(c,'#fff',x,y)};
 if(k===0){disc(c,'#e9ddc6',19,20,8,7);disc(c,'#fffaf0',17,19,7,6);disc(c,'#c98a4a',21,20,4,3);R(c,'#b9743a',26,12,3,7);R(c,'#fffaf0',9,10,8,9);R(c,'#d9483b',10,7,3,3);R(c,'#d9483b',14,8,2,2);R(c,'#f2a93b',6,14,3,2);R(c,'#d9483b',8,16,2,3);eye(11,12);R(c,'#f2a93b',15,26,2,3);R(c,'#f2a93b',20,26,2,3)}
 if(k===1){R(c,'#fbf5e8',11,9,20,13);R(c,'#e4d9c6',11,20,20,2);disc(c,'#8a5a3c',20,12,4,3);disc(c,'#8a5a3c',28,17,3,4);for(const x of[12,17,24,28]){R(c,'#fbf5e8',x,22,3,5);R(c,'#5a4038',x,26,3,2)}R(c,'#fbf5e8',3,6,11,11);R(c,'#8a5a3c',3,6,4,6);R(c,'#f2b3a6',3,14,10,5);R(c,'#c67f74',5,16,1,1);R(c,'#c67f74',10,16,1,1);R(c,'#d9c49a',3,3,2,3);R(c,'#d9c49a',12,3,2,3);R(c,'#8a5a3c',14,8,3,3);eye(5,9);eye(10,9);R(c,'#e9b93a',7,19,3,3);R(c,'#8a5a3c',31,11,1,9)}
 if(k===2){disc(c,'#e3dccb',21,16,11,9);for(const[x,y]of[[14,11],[20,9],[27,12],[29,18],[14,19],[21,17]])disc(c,'#fbf7ec',x,y,5,4);for(const x of[14,19,25,28])R(c,'#5a4a48',x,24,2,5);R(c,'#6d5a58',4,10,9,10);R(c,'#fbf7ec',4,7,9,4);R(c,'#5a4a48',12,12,4,2);eye(6,13);eye(10,13);R(c,'#e9a79c',7,18,3,1)}
 outline(c);return c.canvas};
const BEAST=[0,1,2].map(beast);
/* A wooden gate with two lanterns: at the south end of the village's main road, and at the top of the farm. */
const gateC=(()=>{const v=mk(64,46),c=v.getContext('2d');for(const x of[3,51]){R(c,'#4350af',x,12,9,33);R(c,'#7d8be0',x,12,3,33);R(c,'#f2c23a',x-1,41,11,4);R(c,'#ffe08a',x+2,20,5,6);R(c,'#fff6c4',x+3,21,2,3)}R(c,'#8a5a30',1,4,62,9);R(c,'#c99a5b',1,4,62,3);R(c,'#fbfaf2',20,6,24,9);R(c,'#4aa045',31,8,2,5);R(c,'#7ccb65',28,8,3,2);R(c,'#7ccb65',33,7,3,2);outline(c);return v})();
const kitchenC=houseC({roof:7,wall:0,door:3,style:1,mat:4,win:1,top:0,dst:1});

/* ===== THE FARM MAP ===== */
const box=(x,y,w,h,v,a=So)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)a[at0(i,j)]=v};
const FX=14,FY=10,FCOL=7,FROW=4,N=FCOL*FROW,PEN=[4,17,9,6];
box(12,0,2,10,1,Gr);box(2,9,26,1,1,Gr);box(2,15,38,1,1,Gr);box(12,9,1,8,1,Gr);box(22,9,1,7,1,Gr);box(8,16,1,2,1,Gr);box(7,8,1,1,1,Gr);box(17,7,1,2,1,Gr);box(27,13,13,2,1,Gr);
for(let y=0;y<MH;y++){const x=28+Math.round(Math.sin(y/4)*.6);box(x,y,3,1,2,Gr);box(x,y,3,1,1)}
const STREAM=So.slice(); // the stream without the bridge
box(4,4,6,4,1);So[at0(7,7)]=0; /* the kitchen door */box(16,5,3,2,1);box(24,11,2,1,1);box(34,9,2,2,1);So[at0(11,2)]=So[at0(14,2)]=1;
for(let x=PEN[0];x<PEN[0]+PEN[2];x++){if(x!==8)So[at0(x,PEN[1])]=1;So[at0(x,PEN[1]+PEN[3]-1)]=1}for(let y=PEN[1];y<PEN[1]+PEN[3];y++)So[at0(PEN[0],y)]=So[at0(PEN[0]+PEN[2]-1,y)]=1;
const trees=[],tree=(x,y,k)=>{for(let j=0;j<2;j++)for(let i=0;i<2;i++)if(x+i>=MW||y+j>=MH||So[at0(x+i,y+j)]||Gr[at0(x+i,y+j)])return;trees.push([x,y,k]);box(x,y,2,2,1)};
for(let x=0;x<MW;x+=2){tree(x,0,x%3?0:1);tree(x,MH-2,x%3?1:0)}for(let y=2;y<MH-2;y+=2){tree(0,y,y%3?0:1);tree(MW-2,y,y%3?1:0)}
for(const[x,y,k]of[[21,3,0],[25,5,1],[25,18,0],[15,20,1],[22,21,2],[32,4,0],[36,6,1],[32,19,2],[36,18,0]])tree(x,y,k);
for(let x=0;x<MW;x++){if(x!==12&&x!==13)So[at0(x,0)]=1;So[at0(x,MH-1)]=1}for(let y=0;y<MH;y++)So[at0(0,y)]=So[at0(MW-1,y)]=1;
const ffree=(x,y)=>x>=0&&y>=0&&x<MW&&y<MH&&!So[at0(x,y)],inField=(x,y)=>x>=FX&&x<FX+FCOL&&y>=FY&&y<FY+FROW,slot=(x,y)=>inField(x,y)?(y-FY)*FCOL+x-FX:-1;
const GP=[['#62b356','#6fc05d','#7ccb65','#8ad66f','#99e07c'],['#4a9c4e','#57ab53','#66b957','#79c65c','#90d468'],['#a8963f','#b9a548','#c9b252','#d6c062','#e3d07a'],['#c3d3e2','#d2dfeb','#e0e9f2','#ecf2f8','#f8fbff']],gCache=[];
function groundOf(s){if(gCache[s])return gCache[s];const cv=mk(MW*T,MH*T),c=cv.getContext('2d'),at=(x,y)=>Gr[at0(Math.max(0,Math.min(MW-1,x)),Math.max(0,Math.min(MH-1,y)))],P=a=>a.map(RGB),gr=P(GP[s]),pa=P(s===3?['#c9bda6','#d8cdb8','#e6ddcb']:['#d6ba7e','#e4cc92','#efdcaa']),wa=P(['#3f86cf','#4c98dc','#5cabe8','#71bdf1']),im=c.createImageData(MW*T,MH*T),r=rng('fields'+s);
  const f=(k,X,Y)=>{const u=(X+.5)/T-.5,v=(Y+.5)/T-.5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,q=(m,n)=>at(m,n)===k?1:0;return(q(i,j)*(1-a)+q(i+1,j)*a)*(1-b)+(q(i,j+1)*(1-a)+q(i+1,j+1)*a)*b};
  for(let Y=0;Y<MH*T;Y++)for(let X=0;X<MW*T;X++){const wob=(vn(X/5,Y/5,3)-.5)*.3,w=f(2,X,Y),p=f(1,X,Y),w2=w?w+wob:0,p2=p?p+wob:0,q=w2>.5?(w2<.6?[205,236,250]:shade(wa,.3+vn(X/8,Y/14,5)*.6,X,Y)):w2>.34?[214,194,140]:p2>.5?shade(pa,.25+vn(X/22,Y/14,6)*.6,X,Y,.6):shade(gr,vn(X/70,Y/60,1)*.6+vn(X/20,Y/18,2)*.35,X,Y,.8);im.data.set([q[0],q[1],q[2],255],(Y*MW*T+X)*4)}c.putImageData(im,0,0);
  const fl=[FL,['#ffcf3d','#ff8a3c','#ffffff'],['#cf6f28','#a34a1f','#f7c152'],null][s];
  for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){if(Gr[at0(x,y)]||inField(x,y))continue;const X=x*T,Y=y*T;for(let i=0;i<2;i++){const a=X+1+Math.floor(r()*12),b=Y+3+Math.floor(r()*9);R(c,sh(GP[s][0],-.18),a,b,1,3);R(c,sh(GP[s][4],.25),a+1,b-1,1,3)}
    if(fl&&vn(x/5,y/5,21)>.57&&r()<.7){const col=fl[Math.floor(r()*fl.length)];for(const[a,b]of[[3,4],[11,8]]){if(s<2)R(c,'#3f8f3c',X+a,Y+b+2,1,3);R(c,col,X+a-1,Y+b-1,3,s<2?3:2);if(s<2)R(c,'#fff2a8',X+a,Y+b)}}}
  return gCache[s]=cv}
const snowT=treeC.map(t=>{const v=mk(44,56),c=v.getContext('2d');c.drawImage(t,0,0);const d=c.getImageData(0,0,44,56).data;for(let x=0;x<44;x++){let n=0;for(let y=1;y<40;y++){const on=d[(y*44+x)*4+3]>0,up=d[((y-1)*44+x)*4+3]>0;if(on&&!up)n=5+x%3;else if(on&&n-->0)R(c,n<2?'#cfdeee':'#fbfdff',x,y)}}return v});
const treeOf=(k,s)=>s===3?snowT[k===1?1:0]:s===2&&k!==1?treeC[3]:treeC[k===2&&s!==0?0:k];

/* ===== DAYS AND SAVED DATA ===== */
const dayNo=(t=now())=>{const d=new Date(t);return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)};
const noon=n=>{const d=new Date(n*864e5);return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),12).getTime()};
const seasonNow=()=>new Date(now()).getMonth()%4; // a new season every month: December is always winter
let ON=true,DAY_MAX=100,GOAL=100,sel=-1,bridge=false,tab='',pops=[],splash=[];
const cnum=(v,hi)=>Number.isFinite(v)?Math.max(0,Math.min(hi,Math.floor(v))):0;
const counts=(o,n)=>{const out={};if(o&&typeof o==='object')for(let k=0;k<n;k++){const v=cnum(o[k],9999);if(v)out[k]=v}return out};
/** Check a saved farm, so a damaged file can't break the game. null = never been there. */
function clean(q){if(!q||typeof q!=='object'||Array.isArray(q))return null;const p=Array.isArray(q.p)?q.p:[],an=Array.isArray(q.an)?q.an:[],s=Array.isArray(q.sold)?q.sold:[];
  return{p:Array.from({length:N},(_,i)=>{const c=p[i];return c&&typeof c==='object'&&Number.isInteger(c.k)&&CROP[c.k]?{k:c.k,g:Math.min(CROP[c.k][2],cnum(c.g,99)),w:cnum(c.w,1e6)}:null}),
    seeds:counts(q.seeds,CROP.length),bag:counts(q.bag,ITEM.length),an:[0,1,2,3].map(i=>cnum(an[i],1e6)),fr:cnum(q.fr,1e6),last:cnum(q.last,1e6)||dayNo(),sold:[cnum(s[0],1e6),cnum(s[1],1e7)],given:cnum(q.given,1e5),br:q.br?1:0}}
const cropsOf=s=>CROP.map((c,k)=>k).filter(k=>CROP[k][1]===s);
function newFarm(){const[a,b]=cropsOf(seasonNow());return clean({p:[],seeds:{[a]:6,[b]:8},bag:{},last:dayNo()})}
const wet=p=>weather()==='rain'||!!p&&p.w===dayNo(),ripe=p=>!!p&&p.g>=CROP[p.k][2];
/** Let the plants grow for every day that has passed. Rainy days count even when I was away. @returns true if a day passed */
function grow(){const f=me.farm;if(!f)return false;const today=dayNo();if(f.last===today)return false;
  if(f.last<today)for(let d=Math.max(f.last,today-60);d<today;d++){const rain=weather(noon(d))==='rain';for(const p of f.p)if(p&&!ripe(p)&&(rain||p.w===d))p.g++}
  f.last=today;save();return true}
const cnt=k=>me.farm.bag[k]||0,addTo=(o,k,n)=>{o[k]=(o[k]||0)+n;if(o[k]<=0)delete o[k]};
const leftToday=()=>Math.max(0,DAY_MAX-(me.farm.sold[0]===dayNo()?me.farm.sold[1]:0));
function sell(k){const f=me.farm;if(!cnt(k)||leftToday()<=0)return 0;const t=dayNo(),p=ITEM[k][1];if(f.sold[0]!==t)f.sold=[t,0];f.sold[1]+=p;me.coins+=p;addTo(f.bag,k,-1);return p}
/** The bridge: everybody's gifts together. Once anyone has seen it finished it stays. */
function given(){let n=0;for(const m of everyone())n+=m===me?(me.farm?me.farm.given:0):cnum(m.fg,1e5);return Math.min(n,GOAL)}
function checkBridge(){const done=!!(me.farm&&me.farm.br)||given()>=GOAL||everyone().some(m=>m!==me&&m.fb===true);
  if(done!==bridge){bridge=done;for(let y=13;y<15;y++)for(let x=26;x<33;x++)So[at0(x,y)]=done?0:STREAM[at0(x,y)]}
  if(done&&me.farm&&!me.farm.br){me.farm.br=1;save();SFX.catch();dlg('🌉 The bridge on the farm is finished! Cross the stream to find the persimmon tree.')}}

/* ===== ANIMALS (they live only on this screen; what they give is saved) ===== */
const animals=[[0,6,19,'Miso',8],[0,10,20,'Mochi',8],[1,7,20,'Hanako',9],[2,10,18,'Momo',10]].map((a,i)=>({i,k:a[0],x:a[1],y:a[2],px:a[1],py:a[2],n:a[3],gives:a[4],t:rnd(3),f:1}));
const gift=a=>me.farm.an[a.i]!==dayNo(),fruit=()=>me.farm.fr!==dayNo();
function roam(dt){for(const m of animals){const dx=m.x-m.px,dy=m.y-m.py,d=Math.hypot(dx,dy);if(d>.02){const s=Math.min(d,dt*1.2);m.px+=dx/d*s;m.py+=dy/d*s;if(Math.abs(dx)>.05)m.f=dx<0?1:-1}
  else if((m.t-=dt)<0){m.t=2+Math.random()*4;const[a,b]=DV[rnd(4)],x=m.x+a,y=m.y+b;if(x>PEN[0]&&x<PEN[0]+PEN[2]-1&&y>PEN[1]&&y<PEN[1]+PEN[3]-1&&!(pl.x===x&&pl.y===y)){m.x=x;m.y=y}}}}

/* ===== PANELS ===== */
const row=(k,t,s,b)=>`<div class="fl"><canvas width="18" height="18" data-fi="${k}" aria-hidden="true"></canvas><div><b>${t}</b><small>${s}</small></div>${b||''}</div>`;
const btn=(cmd,label,off,cls)=>`<button data-fm="${cmd}"${off?' disabled':''}${cls?` class="${cls}"`:''}>${label}</button>`,days=n=>n+(n===1?' day':' days');
function show(kind,html){tab=kind;openP('farm',html);$('#pan').querySelectorAll('[data-fi]').forEach(c=>c.getContext('2d').drawImage(icons[+c.dataset.fi],0,0))}
const mine=()=>Object.keys(me.farm.bag).map(Number);
function market(){const s=seasonNow(),L=mine(),left=leftToday();show('market',hd('Roadside stall')+`<p>You have ${coin(me.coins)}.</p><h3>${SI[s]} ${SEAS[s]} seeds</h3>`+
  cropsOf(s).map(k=>row(k,`${CROP[k][0]} <small>(you have ${me.farm.seeds[k]||0})</small>`,`Ready in ${days(CROP[k][2])}, sells for ${CROP[k][4]}`,btn('buy:'+k,`5 for ${CROP[k][3]*5}`,me.coins<CROP[k][3]*5))).join('')+
  `<h3>Sell</h3><p>${left?`The stall can buy about ${coin(left)} worth from you today.`:DAY_MAX?'The stall has bought enough from you today. Come back tomorrow. Your goods stay fresh.':'The stall isn’t buying right now.'}</p>`+
  (L.length?L.map(k=>row(k,`${ITEM[k][0]} ×${cnt(k)}`,`${ITEM[k][1]} coins each`,btn('sell:'+k,'Sell 1',!left))).join('')+`<p>${btn('all:0','Sell everything',!left,'pri')}</p>`:'<p>Your farm bag is empty. Harvest something first.</p>'))}
function kitchen(){show('kitchen',hd('Farm kitchen')+'<p>Dishes sell for more than their ingredients.</p>'+DISH.map(([k,need],i)=>row(k,ITEM[k][0]+(cnt(k)?` ×${cnt(k)}`:''),Object.entries(need).map(([q,n])=>`${ITEM[q][0]} ${Math.min(cnt(q),n)}/${n}`).join(', ')+`. Sells for ${ITEM[k][1]}`,btn('cook:'+i,'Cook',!Object.entries(need).every(([q,n])=>cnt(q)>=n)))).join(''))}
function bagP(){const s=seasonNow(),other=Object.keys(me.farm.seeds).map(Number).filter(k=>CROP[k][1]!==s);show('bag',hd('Farm bag')+(mine().map(k=>row(k,`${ITEM[k][0]} ×${cnt(k)}`,`Sells for ${ITEM[k][1]}`)).join('')||'<p>Nothing harvested yet.</p>')+(other.length?'<h3>Seeds for other seasons</h3>'+other.map(k=>row(k,`${CROP[k][0]} ×${me.farm.seeds[k]}`,`Plant in ${SEAS[CROP[k][1]].toLowerCase()}`)).join(''):'')+`<p>${btn('help:0','How the farm works')}</p>`)}
function board(){const n=bridge?GOAL:given(),L=mine().filter(k=>k<CROP.length);show('board',hd('Bridge project')+`<p>The whole village is saving crops to build a bridge over the stream. A persimmon tree grows on the other side.</p><div class="goal"><span>🌉 Crops together</span><small>${n}/${GOAL}</small><span class="bar" aria-hidden="true"><i style="width:${Math.round(n/GOAL*100)}%"></i></span></div><p>You gave ${me.farm.given}.</p>`+
  (bridge?'<p><b>Finished! Everyone can cross the stream now.</b></p>':L.length?L.map(k=>row(k,`${ITEM[k][0]} ×${cnt(k)}`,'Each one counts as 1',`<span class="row">${btn('give:'+k,'Give 1')}${cnt(k)>1?btn('gall:'+k,'All'):''}</span>`)).join(''):'<p>Bring crops from your field to help.</p>'))}
function help(){show('help',hd('Welcome to your farm')+`<p>Sankyo Fields is just outside the village gate. This farm is yours, and it saves by itself.</p><p><b>1. Plant and water.</b> Choose a seed at the bottom, then click a square of soil. Click it again to water it.</p><p><b>2. Come back tomorrow.</b> Watered plants grow one day at a time, in real days. Rain waters them for you.</p><p><b>3. Harvest.</b> Sell at the stall, cook in the kitchen, or give crops to the bridge project.</p><p>Collect eggs, milk and wool once a day. Plants never die: over weekends and holidays they simply wait.</p><p>The season changes every month, and each season has its own crops.</p><p>${btn('close:0','Start farming',false,'pri')}</p>`)}
/** Farm buttons in the side panel. @returns true if it was one */
function click(d){if(!('fm'in d))return false;const[c,a]=d.fm.split(':'),k=+a,f=me.farm;if(c==='close'){closeP();return true}if(c==='help'){help();return true}if(!f||panel!=='farm')return true;
  if(c==='buy'&&CROP[k]&&me.coins>=CROP[k][3]*5){me.coins-=CROP[k][3]*5;addTo(f.seeds,k,5);sel=k;SFX.click()}
  else if(c==='sell'){if(sell(k))SFX.coin()}
  else if(c==='all'){let n=0,p;for(const q of mine().sort((x,y)=>ITEM[y][1]-ITEM[x][1]))while((p=sell(q)))n+=p;if(n){SFX.coin();dlg(`Sold for ${coin(n)}.${mine().length?' The rest can wait until tomorrow.':''}`)}}
  else if(c==='cook'&&DISH[k]){const[q,need]=DISH[k];if(Object.entries(need).every(([i,n])=>cnt(i)>=n)){for(const i in need)addTo(f.bag,i,-need[i]);addTo(f.bag,q,1);SFX.catch();dlg(`You made ${ITEM[q][0].toLowerCase()}.`)}}
  else if((c==='give'||c==='gall')&&k<CROP.length&&!bridge){const n=Math.min(c==='gall'?cnt(k):1,cnt(k),GOAL-given());if(n>0){addTo(f.bag,k,-n);f.given+=n;SFX.coin();checkBridge()}}
  const from=tab;({market,kitchen,board})[from]?.();const again=$(`#pan [data-fm="${d.fm}"]`);if(again&&!again.disabled)again.focus({preventScroll:true});hud();ui();save();return true}

/* ===== WHAT THE ACTION BUTTON DOES ===== */
const near=(x,y,d)=>Math.hypot(x-pl.x,y-pl.y)<d;
function action(){const f=me.farm;if(!f)return null;if(inside)return roomAction();const i=slot(pl.x,pl.y);
  if(i>=0){const p=f.p[i],x=pl.x,y=pl.y;
    if(!p){const s=seasonNow();if(!f.seeds[sel]||CROP[sel][1]!==s)return{l:'No seeds',f:()=>dlg('Choose a seed at the bottom, or buy more at the roadside stall above the field.')};
      return{l:'Plant '+CROP[sel][0].toLowerCase(),f:()=>{f.p[i]={k:sel,g:0,w:0};addTo(f.seeds,sel,-1);SFX.click();ui();save()}}}
    if(ripe(p))return{l:'Harvest '+CROP[p.k][0].toLowerCase(),f:()=>{addTo(f.bag,p.k,1);f.p[i]=null;pops.push({k:p.k,x,y,t:now()});SFX.catch();ui();save()}};
    if(!wet(p))return{l:'Water',f:()=>{p.w=dayNo();splash.push({x,y,t:now()});SFX.splash();save()}};
    const n=CROP[p.k][2]-p.g;return{l:`Ready in ${days(n)}`,f:()=>dlg(`${CROP[p.k][0]}: ready in ${days(n)}${n>1?' if it gets water each day':''}. It’s watered for today.`)}}
  const a=animals.filter(a=>near(a.px,a.py,1.8)).sort((a,b)=>gift(b)-gift(a)||Math.hypot(a.px-pl.x,a.py-pl.y)-Math.hypot(b.px-pl.x,b.py-pl.y))[0];
  if(a)return gift(a)?{l:`Collect ${ITEM[a.gives][0].toLowerCase()}`,f:()=>{f.an[a.i]=dayNo();addTo(f.bag,a.gives,1);pops.push({k:a.gives,x:a.px,y:a.py-1,t:now()});SFX.catch();ui();save()}}:{l:'Pet '+a.n,f:()=>dlg(`${a.n} leans in happily. More ${ITEM[a.gives][0].toLowerCase()} tomorrow.`)};
  if(near(7,8,1.3))return{l:'Go inside',f:goInside};if(near(17,7,1.9))return{l:'Visit the stall',f:market};if(near(24.5,11.5,1.9))return{l:'Bridge project',f:board};
  if(near(34.5,10,2.3))return fruit()?{l:'Pick persimmons',f:()=>{f.fr=dayNo();addTo(f.bag,11,3);pops.push({k:11,x:34,y:9,t:now()});SFX.catch();dlg('You picked 3 persimmons.');ui();save()}}:{l:'Persimmon tree',f:()=>dlg('More fruit will be ready tomorrow.')};
  return petAction()}
/** A click on the farm, in tiles. */
function tap(fx,fy){if(inside)return roomTap(Math.floor(fx),Math.floor(fy));const x=Math.floor(fx),y=Math.floor(fy),A=animals.find(m=>Math.abs(m.px+.5-fx)<.9&&fy>m.py-1&&fy<m.py+1);
  if(A){const ax=Math.round(A.px),ay=Math.round(A.py),s=[1,-1].map(q=>ax+q).find(q=>ffree(q,ay));goTo(s??ax,ay,act);return}
  if(x>=4&&x<10&&y>=2&&y<8)return void goTo(7,7);if(x>=15&&x<20&&y>=4&&y<7)return void goTo(17,7,act);if(x>=24&&x<26&&y>=9&&y<12)return void goTo(24,12,act);
  if(x>=33&&x<37&&y>=7&&y<11&&bridge)return void goTo(34,11,act);if(x<0||y<0||x>=MW||y>=MH)return;
  if(!goTo(x,y,slot(x,y)>=0?act:null)&&x>27&&!bridge)dlg('The stream is too wide to cross. The board nearby has a plan for a bridge.')}

/* ===== INSIDE THE KITCHEN =====
   A small room behind the farmhouse door: stove, sink and fridge along the back wall, a table in the middle (dishes
   from the farm bag stand on it), and the way out at the bottom. */
const KW=11,KH=8,KD=[5,7];let inside=false;
const kfree=(x,y)=>x===KD[0]&&y===KD[1]||x>=0&&x<KW&&y>=3&&y<KH-1&&!(x>=4&&x<=6&&y===4);
const roomC=(()=>{const v=mk(KW*T+12,KH*T+12),c=v.getContext('2d');c.translate(6,6);R(c,INK,-6,-6,KW*T+12,KH*T+12);R(c,'#8a5a30',-4,-4,KW*T+8,KH*T+8);
  R(c,'#f7ecd0',0,0,KW*T,34);for(let x=0;x<KW*T;x+=16)R(c,'#efdfb8',x,0,8,34);R(c,'#2f8c86',0,32,KW*T,2);
  for(let y=0;y<6;y++)for(let x=0;x<KW;x++){R(c,(x+y)%2?'#e6c48e':'#d9b27a',x*T,34+y*T-(y?2:0),T,T);R(c,'#c99f66',x*T,47+y*T,T,1)}R(c,'#8a5a30',0,KH*T-14,KW*T,14);R(c,'#e6c48e',KD[0]*T,KH*T-16,T,16);R(c,'#b8463c',KD[0]*T+1,KH*T-13,14,11);R(c,'#e0806f',KD[0]*T+3,KH*T-11,10,7);
  // window with curtains
  R(c,INK,72,4,34,20);R(c,'#fff',73,5,32,18);R(c,'#9ad4f2',75,7,28,14);R(c,'#d2effc',78,9,8,2);R(c,'#fff',88,7,2,14);for(const x of[73,97]){R(c,'#e8694a',x,5,8,12);R(c,'#f2947c',x+2,5,2,12)}
  // shelf with jars
  R(c,INK,8,20,40,4);R(c,'#a8703a',9,21,38,2);['#d93a4a','#ffd34a','#7ccb65','#ef8d35'].forEach((q,i)=>{const x=11+i*9;R(c,INK,x-1,11,8,10);R(c,q,x,13,6,7);R(c,'#fbfaf2',x,12,6,2)});
  // counter: stove, worktop, sink
  R(c,INK,1,25,140,24);R(c,'#a8703a',2,34,138,14);R(c,'#ecd9b8',2,26,138,8);for(let x=2;x<138;x+=23){R(c,'#7b4a22',x+22,35,1,13);R(c,'#e9b93a',x+10,39,4,2)}
  R(c,INK,31,24,42,25);R(c,'#d5dae4',32,25,40,8);R(c,'#aab2c2',32,33,40,15);for(const x of[37,55]){R(c,'#3a3f55',x,27,12,4);R(c,'#ff8a3c',x+3,28,6,2)}R(c,INK,38,37,28,9);R(c,'#5a3a2a',39,38,26,7);R(c,'#ffb35a',42,41,20,3);
  R(c,INK,38,14,14,13);R(c,'#3f7fd6',39,16,12,10);R(c,'#7db0f0',40,17,3,7);R(c,'#cfd6e2',38,14,14,2);
  R(c,INK,96,26,30,7);R(c,'#aab2c2',97,27,28,5);R(c,'#7cc0e8',99,29,24,2);R(c,INK,109,18,3,9);R(c,INK,109,18,8,2);
  // fridge
  R(c,INK,145,2,28,47);R(c,'#dff0ee',146,3,26,44);R(c,'#b8d6d2',167,3,5,44);R(c,INK,146,19,26,1);R(c,'#5d6484',149,10,2,6);R(c,'#5d6484',149,23,2,9);R(c,'#ffcf3d',157,24,5,5);R(c,'#e8485f',160,9,4,4);return v})();
const table=()=>{const X=4*T-cx,Y=4*T-cy;R(g,'rgba(40,30,60,.2)',X+1,Y+15,48,4);R(g,INK,X-1,Y-5,50,16);R(g,'#c98f52',X,Y-4,48,11);R(g,'#e0ad70',X,Y-4,48,2);R(g,'#8a5a30',X,Y+7,48,3);for(const x of[2,42])R(g,'#6b4429',X+x,Y+10,4,7);
  const D=mine().filter(k=>k>=12).slice(0,3);if(D.length)D.forEach((k,i)=>g.drawImage(icons[k],X+15*i+(3-D.length)*7,Y-13));else{R(g,INK,X+20,Y-9,8,9);R(g,'#4f7fd1',X+21,Y-8,6,7);for(const[a,b,q]of[[18,-14,'#ffcf3d'],[23,-17,'#f2577a'],[28,-13,'#ffcf3d']])disc(g,q,X+a,Y+b,2)}};
function goInside(){if(busy||inside)return;busy=true;stop();SFX.door();closeP();fade(()=>{busy=false;inside=true;petSt.clear();pl.x=KD[0];pl.y=KD[1]-1;pl.dir=1;nav();dlg('The farm kitchen. Cook at the stove.')})}
function goOutside(){if(busy||!inside)return;busy=true;stop();SFX.door();closeP();fade(()=>{busy=false;inside=false;petSt.clear();pl.x=7;pl.y=8;pl.dir=0;nav()})}
/** Called on every tile I step onto: doors and the gate. */
function arrive(){if(inside){if(pl.x===KD[0]&&pl.y===KD[1])goOutside()}else if(pl.y===0)leaveFarm();else if(pl.x===7&&pl.y===7)goInside()}
function roomAction(){if(pl.y===3&&pl.dir!==0||pl.y===3&&(pl.x<4||pl.x>6)){if(pl.x>=9)return{l:'Open the fridge',f:bagP};if(pl.x<=4)return{l:'Cook',f:kitchen};if(pl.x>=6)return{l:'Wash hands',f:()=>{SFX.splash();dlg('Squeaky clean.')}}}
  if(pl.x>=3&&pl.x<=7&&pl.y>=3&&pl.y<=5)return{l:'Look at the table',f:()=>{const D=mine().filter(k=>k>=12);dlg(D.length?`On the table: ${D.map(k=>ITEM[k][0].toLowerCase()+' ×'+cnt(k)).join(', ')}.`:'Dishes you cook will stand here.')}};return petAction()}
function roomTap(x,y){if(x===KD[0]&&y>=KD[1])return void goTo(KD[0],KD[1]);if(x<0||x>=KW||y<0||y>=KH)return;if(y<3){const X=x>=9?9:x>=6?7:3;return void goTo(X,3,()=>{pl.dir=1;act()})}if(kfree(x,y))goTo(x,y)}
function roomDraw(t,px,py){const wide=innerWidth>640,pw=panel&&wide?370/sc:0,ph=panel&&!wide?vh*.62:0;cx=Math.round(KW*T/2-(vw-pw)/2);cy=Math.round(KH*T/2-(vh-ph)/2);R(g,'#1c2340',0,0,vw,vh);g.drawImage(roomC,-6-cx,-6-cy);
  if(!RM)for(let i=0;i<3;i++){const u=(t/1800+i/3)%1;disc(g,`rgba(255,255,255,${.55*(1-u)})`,Math.round(45+Math.sin(u*6+i)*2)-cx,Math.round(12-u*12)-cy,1+Math.floor(u*2))}
  const L=[[5*T,table]];queuePet(L,me,px,py,t,'me');L.push([(py+1)*T+.5,()=>drawChar(me,px,py,pl.dir,!!pl.nx,null,t)]);L.sort((a,b)=>a[0]-b[0]).forEach(e=>e[1]());overlay(t)}

/* ===== COMING AND GOING ===== */
function enterFarm(){if(busy||FARM.on||!started||me.plot==null)return;if(!ON){dlg('The farm is closed for now.');return}busy=true;stop();SFX.door();closeP();
  fade(()=>{busy=false;scene=null;inside=false;FARM.on=true;petSt.clear();const first=!me.farm;if(first){me.farm=newFarm();save()}grow();checkBridge();size();pl.x=12;pl.y=3;pl.dir=0;nav();huntLine();
    if(first)help();else{const r=me.farm.p.filter(ripe).length,s=seasonNow();dlg(`${SI[s]} ${SEAS[s]} on the farm. ${r?`${r} ${r===1?'plant is':'plants are'} ready to harvest!`:me.farm.p.some(p=>p&&!wet(p))?'Your plants would like some water.':'Everything looks good.'}`)}})}
function leaveFarm(){if(busy||!FARM.on)return;busy=true;stop();SFX.door();closeP();fade(()=>{busy=false;off();size();pl.x=VM.GATE[0];pl.y=VM.GATE[1]-1;pl.dir=1;nav();huntLine()})}
function off(){inside=false;if(FARM.on){FARM.on=false;petSt.clear();if(panel==='farm')closeP()}}
/** Seeds, the farm bag and the button that goes back and forth. */
function ui(){const f=me.farm,here=FARM.on&&!!f,e=$('#seeds'),L=cropsOf(seasonNow());e.hidden=!here||inside;$('#bK').hidden=!here;$('#bF').hidden=!ON&&!FARM.on;$('#bF').textContent=FARM.on?'Village':'Farm';if(!here)return;
  $('#bK').textContent=`Farm bag (${mine().reduce((n,k)=>n+cnt(k),0)})`;if(!L.includes(sel))sel=L.find(k=>f.seeds[k])??L[0];
  if(!f.seeds[sel])sel=L.find(k=>f.seeds[k])??sel;
  e.innerHTML=L.map(k=>`<button data-seed="${k}" class="${k===sel?'on':''}" aria-pressed="${k===sel}" title="${CROP[k][0]}: ready in ${days(CROP[k][2])}"><canvas width="18" height="18" aria-hidden="true"></canvas><span><b>${CROP[k][0]}</b><small>${f.seeds[k]||0} ${f.seeds[k]===1?'seed':'seeds'}</small></span></button>`).join('');
  e.querySelectorAll('button').forEach(b=>{b.querySelector('canvas').getContext('2d').drawImage(icons[+b.dataset.seed],0,0);b.onclick=()=>{sel=+b.dataset.seed;ui()}})}
$('#bF').onclick=()=>{if(busy)return;closeP();FARM.on?leaveFarm():enterFarm()};$('#bK').onclick=()=>panel==='farm'&&tab==='bag'?closeP():(closeP(),bagP());
/** Once a second: a new day, and the shared bridge. */
function tickFarm(){if(!started||me.plot==null)return;if(me.farm&&grow()&&FARM.on){ui();if(panel==='farm')closeP();dlg('A new day on the farm! Your watered plants have grown.')}checkBridge()}
/** Lines for "What's new today". */
function news(){if(!ON)return'';const f=me.farm;if(!f)return'<h3>New: your own farm</h3><p>🌱 Follow the main road south to the gate, or press <b>Farm</b>.</p>';grow();const r=f.p.filter(ripe).length,d=f.p.filter(p=>p&&!ripe(p)&&!wet(p)).length;
  return`<h3>Your farm</h3><p>🌱 ${r?`${r} ${r===1?'plant is':'plants are'} ready to harvest.`:'Nothing to harvest yet.'}${d?` ${d} ${d===1?'needs':'need'} water today.`:''}</p>${bridge?'':`<p>🌉 Bridge project: ${given()}/${GOAL} crops.</p>`}`}
function rules(r){const n=(v,d,lo)=>Number.isFinite(v)&&v>=lo?v:d;ON=r.farmOn!==false;DAY_MAX=n(r.farmDay,100,0);GOAL=n(r.farmGoal,100,1);if(!ON&&FARM.on)leaveFarm();if(started)ui()}

/* ===== DRAWING ===== */
function crop(p,x,y,t){const X=x*T-cx,Y=y*T-cy,q=p.g/CROP[p.k][2],leaf=p.k===7?'#4f9a78':'#4aa045',lt=p.k===6?'#8fd86f':'#7ccb65';if(p.g===0){R(g,'#4aa045',X+7,Y+8,2,4);R(g,'#a5e283',X+5,Y+7,2,2);R(g,'#a5e283',X+9,Y+6,2,2);return}
  const h=q<1?5+Math.round(q*4):8;R(g,'#2f7d3c',X+7,Y+13-h,2,h);for(const[a,b]of[[2,10],[9,9],[4,7],[9,5]]){R(g,INK,X+a-1,Y+b-1,7,5);R(g,leaf,X+a,Y+b,5,3);R(g,lt,X+a,Y+b,3,1)}if(q>=1)g.drawImage(icons[p.k],X-1,Y-6+(RM?0:Math.round(Math.sin(t/300+x))))}
function beastAt(a,t){const c=BEAST[a.k],X=Math.round(a.px*T+8-cx),Y=Math.round(a.py*T+14-cy),hop=RM?0:Math.round(Math.abs(Math.sin(t/300+a.i)));disc(g,'rgba(25,45,60,.24)',X,Y,9,2);g.save();g.translate(X,Y-hop);g.scale(a.f,1);g.drawImage(c,-c.width/2,-c.height+2);g.restore();
  if(gift(a))g.drawImage(icons[a.gives],X-9,Y-c.height-16+(RM?0:Math.round(Math.sin(t/350+a.i)*1.5)))}
const post=(x,y,h)=>{const X=x*T-cx,Y=y*T-cy;if(h){R(g,INK,X,Y+3,16,4);R(g,'#d9b07a',X,Y+4,16,2);R(g,INK,X,Y+9,16,4);R(g,'#d9b07a',X,Y+10,16,2)}R(g,INK,X+5,Y,6,16);R(g,'#c99a5b',X+6,Y+1,4,14);R(g,'#ecd0a0',X+6,Y+1,4,2)};
const sign=(x,y,s)=>labels.push({x:(x*T-cx)*sc,y:(y*T-cy)*sc,sign:s});
function draw(t,px,py,d){if(inside)return roomDraw(t,px,py);const f=me.farm,s=seasonNow(),wx=weather(t),cl=(v,m)=>m<0?m/2:Math.max(0,Math.min(m,v));cx=Math.round(cl(px*T+8-vw/2,MW*T-vw));cy=Math.round(cl(py*T+8-vh/2+8,MH*T-vh));R(g,'#2c5b47',0,0,vw,vh);g.drawImage(groundOf(s),-cx,-cy);
  f.p.forEach((p,i)=>soil(g,(FX+i%FCOL)*T-cx,(FY+Math.floor(i/FCOL))*T-cy,wet(p)));
  if(bridge){const X=27*T-cx,Y=13*T-cy;R(g,INK,X-1,Y-3,5*T+2,38);for(let i=0;i<20;i++){R(g,i%2?'#b98250':'#c99a5b',X+i*4,Y,4,32);R(g,'#8a5a30',X+i*4+3,Y,1,32)}for(const y of[-2,30]){R(g,'#7b4a22',X,Y+y,5*T,4);R(g,'#c99a5b',X,Y+y,5*T,1)}}
  if(slot(pl.x,pl.y)>=0&&!pl.nx){g.strokeStyle='#fff6c8';g.lineWidth=1;g.strokeRect(pl.x*T-cx+.5,pl.y*T-cy+.5,15,15)}
  const L=[];for(const[x,y,k]of trees)L.push([(y+2)*T,()=>{disc(g,'rgba(20,50,55,.24)',x*T+16-cx,y*T+29-cy,17,5);g.drawImage(treeOf(k,s),x*T-6-cx,y*T-24-cy)}]);
  L.push([3*T+2,()=>g.drawImage(gateC,11*T-cx,3*T-46-cy)],[8*T,()=>g.drawImage(kitchenC,4*T-cx,8*T-98-cy)]);
  L.push([7*T,()=>{const X=16*T-4-cx,Y=5*T-14-cy;R(g,INK,X+2,Y+8,3,38);R(g,INK,X+51,Y+8,3,38);R(g,INK,X,Y+26,56,20);R(g,'#c99a5b',X+1,Y+27,54,18);R(g,'#8a5a30',X+1,Y+33,54,1);R(g,'#8a5a30',X+1,Y+39,54,1);const C=cropsOf(s);for(let i=0;i<4;i++)g.drawImage(icons[C[i%2]],X+1+i*13,Y+15);R(g,INK,X-3,Y-1,62,13);for(let i=0;i<6;i++){R(g,i%2?'#fbfaf2':'#2f8c86',X-2+i*10,Y,10,9);disc(g,i%2?'#fbfaf2':'#2f8c86',X+3+i*10,Y+9,4,2)}}]);
  L.push([12*T,()=>{const X=24*T-cx,Y=10*T-cy;R(g,INK,X+3,Y+12,4,20);R(g,INK,X+25,Y+12,4,20);R(g,INK,X-2,Y-4,36,22);R(g,'#c99a5b',X-1,Y-3,34,20);R(g,'#fbfaf2',X+3,Y,26,13);R(g,'#8a5a30',X+7,Y+3,18,2);R(g,'#d9d6c4',X+5,Y+8,22,3);R(g,'#2f9e78',X+5,Y+8,Math.round(22*(bridge?1:given()/GOAL)),3)}]);
  for(let x=PEN[0];x<PEN[0]+PEN[2];x++)for(const y of[PEN[1],PEN[1]+PEN[3]-1])if(!(x===8&&y===PEN[1]))L.push([(y+1)*T,()=>post(x,y,1)]);for(let y=PEN[1]+1;y<PEN[1]+PEN[3]-1;y++)for(const x of[PEN[0],PEN[0]+PEN[2]-1])L.push([(y+1)*T,()=>post(x,y,0)]);
  L.push([11*T,()=>{const X=34*T-6-cx,Y=9*T-24-cy;g.drawImage(s===3?snowT[0]:treeC[0],X,Y);if(fruit())for(const[a,b]of[[8,14],[22,8],[27,24],[13,28]])g.drawImage(icons[11],X+a-4,Y+b-4,13,13)}]);
  f.p.forEach((p,i)=>{if(p){const x=FX+i%FCOL,y=FY+Math.floor(i/FCOL);L.push([(y+1)*T-3,()=>crop(p,x,y,t)])}});
  for(const a of animals)L.push([(a.py+1)*T,()=>beastAt(a,t)]);
  queuePet(L,me,px,py,t,'me');L.push([(py+1)*T+.5,()=>drawChar(me,px,py,pl.dir,!!pl.nx,null,t)]);L.sort((a,b)=>a[0]-b[0]).forEach(e=>e[1]());
  splash=splash.filter(p=>t-p.t<400);for(const p of splash)for(let i=0;i<5;i++)R(g,'#bfe6ff',p.x*T+2+i*3-cx,Math.round(p.y*T+2+(t-p.t)/40-(i%2)*4)-cy,1,3);
  pops=pops.filter(p=>t-p.t<900);for(const p of pops){const u=(t-p.t)/900;g.globalAlpha=u>.7?(1-u)/.3:1;g.drawImage(icons[p.k],Math.round(p.x*T-1-cx),Math.round(p.y*T-8-(1-(1-u)**3)*18-cy));g.globalAlpha=1}
  if(wx==='rain'){g.fillStyle='rgba(40,60,100,.18)';g.fillRect(0,0,vw,vh);if(!RM)for(let i=0;i<90;i++)s===3?R(g,'#fff',Math.floor((hi(i,1,1)*vw+Math.sin(t/900+i)*6+vw)%vw),Math.floor((hi(i,2,1)*vh+t*.03)%vh),2,2):R(g,'rgba(205,225,255,.7)',Math.floor((hi(i,1,1)*vw+t*.03)%vw),Math.floor((hi(i,2,1)*vh+t*.32)%vh),1,4)}
  if(d>0){g.globalCompositeOperation='multiply';g.fillStyle=`rgba(92,104,190,${.72*d})`;g.fillRect(0,0,vw,vh);g.globalCompositeOperation='source-over';for(const[x,y]of[[11*T+7,3*T-24],[11*T+55,3*T-24],[4*T+26,8*T-29],[4*T+70,8*T-29]])for(const[r,a]of[[18,.1],[11,.15],[5,.3]])disc(g,`rgba(255,226,138,${a*d})`,x-cx,y-cy,r)}
  sign(7,8.1,'Kitchen');sign(17.2,7,'Stall');sign(25,12.1,'Bridge project');sign(13,.3,'To the village');overlay(t)}

return{on:false,get W(){return inside?KW:MW},get H(){return inside?KH:MH},get free(){return inside?kfree:ffree},get inside(){return inside},arrive,clean,action,tap,click,enter:enterFarm,leave:leaveFarm,off,ui,tick:tickFarm,roam,news,rules,draw,gateC}}
