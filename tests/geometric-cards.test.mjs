import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const html=readFileSync(new URL("../public/editor-cards-css/index.html",import.meta.url),"utf8");
const script=html.match(/<script>([\s\S]+)<\/script>/)[1];
new vm.Script(script);
const context=vm.createContext({});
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
