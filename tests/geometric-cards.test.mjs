import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const html=readFileSync(new URL("../public/editor-cards-css/index.html",import.meta.url),"utf8");
const script=html.match(/<script>([\s\S]+)<\/script>/)[1];
new vm.Script(script);
const context=vm.createContext({});
const vendor=html.match(/<script data-vendor="polygon-clipping@[^"]+">([\s\S]+?)<\/script>/)[1];
vm.runInContext(vendor,context);
vm.runInContext(script.slice(0,script.indexOf("const mobileDock="))+script.slice(script.indexOf("function vertexLimit"),script.indexOf("const stage=$('stage'),canvas="))+script.slice(script.indexOf("function compactContour("),script.indexOf("function refreshExport()")), context);
function run(source){return vm.runInContext(source,context);}

test("CSS-ish corners proceed clockwise and preserve asymmetric radii",()=>{
 assert.ok(run(`(()=>{const c=cardAt(0,0);c.corners.tl={...corner(),rx:72,ry:26,shape:'round'};
  const g=geometry(c),a=g.polygon[0],b=g.polygon[24];
  return a.x===0&&a.y===26&&b.x===72&&b.y===0&&inside({x:140,y:90},g.polygon)&&!inside({x:1,y:1},g.polygon);
 })()`));
});
test("dense notches stay in bounds without crossing neighboring cuts",()=>{
 assert.ok(run(`(()=>{const c=cardAt(0,0),n=()=>({pos:85,width:180,depth:120,vertices:Array.from({length:4},vertex)});
  c.notches.top=[n(),n(),n()];c.notches.left=[n()];c.notches.right=[n()];c.notches.bottom=[n()];
  const {polygon:p,handles}=geometry(c);
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){
    if(i===0&&j===p.length-1)continue;
    const a=p[i],b=p[(i+1)%p.length],c=p[j],d=p[(j+1)%p.length];
    if(cross(a,b,c)*cross(a,b,d)<-1e-7&&cross(c,d,a)*cross(c,d,b)<-1e-7)return false;
  }
  return handles.length===6&&p.every(v=>v.x>=0&&v.x<=280&&v.y>=0&&v.y<=180);
 })()`));
});
test("SDF closes contours, can split a narrow bridge, and removes impossible borders",()=>{
 const result=run(`(()=>{const rect=[point(0,0),point(80,0),point(80,30),point(0,30)];
  const dumbbell=[point(0,0),point(40,0),point(40,14),point(60,14),point(60,0),point(100,0),point(100,36),point(60,36),point(60,22),point(40,22),point(40,36),point(0,36)];
  const loops=erodedLoops(rect,80,30,7);
  return [loops.length,loops.every(p=>p.every(v=>inside(v,rect))),erodedLoops(rect,80,30,20).length,erodedLoops(dumbbell,100,36,6).length];
 })()`);
 assert.deepEqual(Array.from(result),[1,true,0,2]);
});
test("both exports are pure CSS with separate contour modes and no SVG",()=>{
 const out=run(`(()=>{const c=cardAt(1.25,2.35);c.mode='double-dashed';c.inset.alpha=.5;c.corners.tl={...corner(),rx:38,ry:25,shape:'superellipse',power:2};
  c.notches.top.push({pos:120,width:34,depth:16,vertices:Array.from({length:4},vertex)});
  return [exportCSS([c],'native'),exportCSS([c],'clip')];})()`);
 assert.match(out[0],/border-shape: shape\(/);
 assert.match(out[0],/corner-shape: superellipse\(2\.00\)/);
 assert.match(out[0],/left: 1\.25px/);
 assert.doesNotMatch(out[1],/border-shape:|corner-shape:/);
 assert.match(out[0],/border: 2\.00px dashed/);
 assert.doesNotMatch(out[0],/clip-path:|::before|::after|\.gc-mask/);
 assert.match(out[1],/clip-path: polygon\(/);
 for(const css of out){assert.doesNotMatch(css,/<svg|data:image|<script|path\("/i);assert.ok(css.length<2400,css.length);}
});

test("simple native cards emit direct declarations and no contour payload",()=>{
 const text=run(`exportCSS([cardAt(42,48)],'native')`);
 assert.match(text,/border: 2\.00px solid/);
 assert.doesNotMatch(text,/shape\(|clip-path|path\(/);
 assert.ok(text.length<540,text.length);
});
test("compact notch retains all elbows in both formats",()=>{
 const result=run(`(()=>{const c=cardAt(0,0);c.notches.top.push({pos:130,width:40,depth:15,vertices:Array.from({length:4},vertex)});return compactContour(geometry(c).polygon);})()`);
 for(const [x,y] of [[110,0],[110,15],[150,15],[150,0]])assert.ok(result.some(p=>p.x===x&&p.y===y));
});

test("nested cuts support both directions without intersecting the parent mouth",()=>{
 const result=run(`(()=>{
  const c=cardAt(0,0);c.w=260;c.h=200;
  const root=newNotch(50,40),child=newNotch(50,50),inner=newNotch(50,25);
  root.direction='out';root.depth=20;child.direction='in';child.depth=80;inner.depth=10;inner.direction='out';
  c.notches.top=[root];root.children.push(child);child.children.push(inner);
  const g=geometry(c);
  return [g.handles.length,g.handles[0].raw[1].y,g.handles[1].raw[1].y,
    g.handles[2].raw[1].y,inside(point(130,-39),g.polygon),inside(point(60,-25),g.polygon)];
 })()`);
 assert.deepEqual(Array.from(result).slice(0,2),[3,-40]);
 assert.ok(result[2]<0&&result[3]<0);
 assert.equal(result[4],false);
 assert.equal(result[5],false);
});

test("50% stays centered after changing card size; child proportions follow the parent",()=>{
 const actual=run(`(()=>{
   const c=cardAt(0,0),root=newNotch(50,40),child=newNotch(50,60);
   root.children=[child];c.notches.bottom=[root];
   return [260,520].map(w=>{
     c.w=w;const {handles}=geometry(c);
     return handles.map(h=>[(h.raw[1].x+h.raw[2].x)/2,h.width]);
   });
 })()`);
 assert.deepEqual(JSON.parse(JSON.stringify(actual)),[[[130,104],[130,62.4]],[[260,208],[260,124.8]]]);
});

test("protrusions paint inside an enlarged clip box and retain proportional coordinates",()=>{
 const [native,clip,fixed]=run(`(()=>{
   const c=cardAt(50,60), n=newNotch(50,35);n.direction='out';n.depth=25;c.notches.left=[n];
   return [exportCSS([c],'native','percent'),exportCSS([c],'clip','percent'),exportCSS([c],'clip','px')];
 })()`);
 assert.match(native,/border-shape: shape\(.*-25\.00%.*\) border-box/);
 assert.match(native,/left: 50\.00px/);
 assert.match(clip,/left: -20\.00px/);
 assert.match(clip,/width: 350\.00px/);
 assert.match(clip,/clip-path: polygon\(20\.00% /);
 assert.match(fixed,/clip-path: polygon\(70\.00px /);
 assert.doesNotMatch(clip,/-\d+\.\d+%/);
});

test("snap prioritizes valid peer features and falls back to the grid",()=>{
 const out=run(`(()=>{
  const peer={x:96,w:60,features:{x:[22]}};
  return [
   snapAxis(99,100,[peer],'x','w'),
   snapAxis(38,30,[],'x','w'),
   snapAxis(46,30,[],'x','w'),
   snapAxis(91,10,[peer],'x','w',[26])
  ];
 })()`);
 assert.deepEqual(JSON.parse(JSON.stringify(out)),[{value:96,guide:96},{value:40,guide:40},{value:46,guide:null},{value:91,guide:96}]);
});

test("adjacent and opposite edges fit mixed nested cuts on narrow and rescaled cards",()=>{
 const result=run(`(()=>{
  const intersects=(a,b,c,d)=>{
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    return cross(a,b,c)*cross(a,b,d)<-1e-8&&cross(c,d,a)*cross(c,d,b)<-1e-8;
  };
  let seed=791;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const notch=(level=0)=>{
    const n=newNotch(10+80*rnd(),5+45*rnd());n.depth=50*rnd();n.direction=rnd()<.5?'out':'in';
    for(const v of n.vertices)if(rnd()<.6){v.style='round';v.unit='percent';v.size=100*rnd();}
    if(level<2)n.children=Array.from({length:Math.floor(3*rnd())},()=>notch(level+1));
    return n;
  };
  for(let i=0;i<100;i++){
    const c=cardAt(0,0);c.w=20+510*rnd();c.h=20+350*rnd();
    for(const k of edges)c.notches[k]=Array.from({length:2},()=>notch());
    const p=geometry(c).polygon;
    if(p.some(v=>!Number.isFinite(v.x+v.y)))return 'coordinate '+i;
    for(let a=0;a<p.length;a++)for(let z=a+2;z<p.length;z++){
      if(a===0&&z===p.length-1)continue;
      if(intersects(p[a],p[(a+1)%p.length],p[z],p[(z+1)%p.length]))return 'intersection '+i;
    }
  }
  return 'ok';
 })()`);
 assert.equal(result,'ok');
});

test("a silhouette follows the icon through the border, then becomes an internal hole",()=>{
 const out=run(`(()=>{
   const card=cardAt(20,20),m=iconAt('circle',120,0);
   const includes=(cut,p)=>cut.rings.reduce((insideIt,r)=>insideIt!==inside(p,r),false);
   const edge=dynamicCut(card,[card,m]);
   m.y=70;
   const hole=dynamicCut(card,[card,m]);
   m.x=500;
   const clear=dynamicCut(card,[card,m]);
   return [edge.active,edge.rings.length,includes(edge,point(133,10)),includes(edge,point(100,2)),
       hole.active,hole.rings.length,includes(hole,point(133,83)),includes(hole,point(104,55)),
       clear.active,clear.rings.length,includes(clear,point(133,10))];
 })()`);
 assert.deepEqual(Array.from(out),[true,1,false,true,true,2,false,true,false,1,true]);
});

test("an opted-in card uses its edited contour, including a corner cut, and cannot cut itself",()=>{
 const result=run(`(()=>{
   const c=cardAt(0,0), mold=cardAt(70,60);mold.w=100;mold.h=80;
   mold.corners.tl={...corner(),rx:30,ry:30,shape:'notch'};
   const clear=dynamicCut(c,[c,mold]);mold.cut=true;
   const cut=dynamicCut(c,[c,mold]);
   const includes=(p)=>cut.rings.reduce((a,r)=>a!==inside(p,r),false);
   return [clear.active,cut.active,includes(point(75,65)),includes(point(120,105)),dynamicCut(mold,[c,mold]).active];
 })()`);
 assert.deepEqual(Array.from(result),[false,true,true,false,false]);
});

test("moving multiple cutters composes one CSS variable with subpaths, even in selected-only export",()=>{
 const out=run(`(()=>{
   const c=cardAt(0,0), a=iconAt('diamond',60,60), b=iconAt('circle',92,62);
   const scene=[c,a,b];
   const all=exportCSS(scene,'clip','percent'), one=exportCSS([c],'native','px',scene);
   b.x=400;a.x=410;
   return [all,one,exportCSS([c],'clip','px',scene)];
 })()`);
 assert.match(out[0],/--goduix-contorno: shape\(evenodd from .*move to/);
 assert.match(out[0],/clip-path: var\(--goduix-contorno\)/);
 assert.match(out[0],/\.geometric-card-3/);
 assert.match(out[1],/border-shape: var\(--goduix-contorno\) border-box/);
 assert.doesNotMatch(out[1],/\.geometric-card-2/);
 assert.doesNotMatch(out[2],/--goduix-contorno/);
});

test("a full cover emits an empty visual rather than restoring the card",()=>{
 const out=run(`(()=>{
   const c=cardAt(20,20), m=cardAt(0,0);m.cut=true;m.w=500;m.h=500;
   return [dynamicCut(c,[c,m]).rings.length,exportCSS([c],'clip','percent',[c,m])];
 })()`);
 assert.equal(out[0],0);
 assert.match(out[1],/--goduix-contorno: polygon\(0 0, 0 0, 0 0\)/);
});

test("eight resize handles preserve the opposite sides and minimum size",()=>{
 assert.ok(run(`(()=>{
 const r={x:100,y:90,w:180,h:130};
 if(new Set(resizeHandles(r).map(h=>h.side)).size!==8)return false;
 for(const {side} of resizeHandles(r)){
  const out=resizeBounds(r,side,37,28);
  if(out.w<20||out.h<20)return false;
  if(side.includes('w')&&out.x+out.w!==r.x+r.w||side.includes('n')&&out.y+out.h!==r.y+r.h)return false;
  if(side.includes('e')&&out.x!==r.x||side.includes('s')&&out.y!==r.y)return false;
 }
 return resizeBounds(r,'nw',800,800).w===20&&resizeBounds(r,'nw',800,800).h===20;
 })()`));
});

test("manual profiles expose independent markers and a true semicircle when room permits",()=>{
 assert.ok(run(`(()=>{
 const c=cardAt(0,0);c.w=200;c.h=190;
 c.corners.tl={...corner(),shape:'notch',rx:20,ry:20};
 for(const [profile] of notchProfiles){
  c.notches.top=[{...newNotch(125,70),unit:'px',depth:30,profile}];
  const g=geometry(c),h=g.handles[0];
  if(g.cornerHandles[0].length!==3||!h||h.raw.length!==4)return false;
  if(profile==='semicircle'&&(h.d!==35||inside(point(125,20),g.polygon)||!inside(point(125,38),g.polygon)))return false;
 }
 return true;
 })()`));
});

test("gap expands a silhouette and elevated items affect only lower peers",()=>{
 assert.ok(run(`(()=>{
 const c=cardAt(0,0),icon=iconAt('avatar',80,40);
 icon.cutGap=0;const clean=dynamicCut(c,[c,icon]);
 icon.cutGap=14;const roomy=dynamicCut(c,[c,icon]);
 const mask=(g,p)=>g.rings.reduce((insideAny,r)=>insideAny!==inside(p,r),false);
 if(!mask(clean,point(113,40))||mask(roomy,point(113,40)))return false;
 icon.z=0;if(dynamicCut(c,[c,icon]).active)return false;
 icon.z=9;c.receiveCut=false;
 return !dynamicCut(c,[c,icon]).active;
 })()`));
});

test("automatic raise extends the outline and Gooey bridges only within reach",()=>{
 assert.ok(run(`(()=>{
 const c=cardAt(0,0),source=cardAt(260,55);
 Object.assign(source,{w:60,h:54,cut:true,cutMode:'raise',cutGap:5});
 const extension=dynamicCut(c,[c,source]);
 const includes=(result,x,y)=>result.rings.reduce((inResult,r)=>inResult!==inside(point(x,y),r),false);
 if(!extension.active||!includes(extension,316,80)||includes(extension,316,121))return false;
 source.cutMode='goo';source.bridgeRange=40;source.x=302;
 const bridge=dynamicCut(c,[c,source]);
 if(!bridge.active||!includes(bridge,290,80)||includes(bridge,344,80))return false;
 if(!exportCSS([c],'clip','percent',[c,source]).includes('--goduix-contorno'))return false;
 source.x=390;return !dynamicCut(c,[c,source]).active;
 })()`));
});

test("icon holes, editable presets and alpha contours remain distinguishable",()=>{
 assert.ok(run(`(()=>{
 const c=iconAt('camera',0,0),g=outline(c);
 const s={...cardAt(0,0),shape:'star'};const outer=outline(s);
 const grid=new Float32Array([-.5,-.5,-.5,-.5,.5,-.5,-.5,-.5,-.5]);
 return g.polys[0].length===2&&outer.custom&&outer.polygon.length>=8&&traceGrid(grid,3,3,.5,.5,1).length===1;
 })()`));
});
