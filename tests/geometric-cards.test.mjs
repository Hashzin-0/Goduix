import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const html=readFileSync(new URL("../public/editor-cards-css/index.html",import.meta.url),"utf8");
const script=html.match(/<script>([\s\S]+)<\/script>/)[1];
new vm.Script(script);
const context=vm.createContext({});
vm.runInContext(script.slice(0,script.indexOf("const mobileDock="))+script.slice(script.indexOf("function stylize"),script.indexOf("const stage=$('stage'),canvas="))+script.slice(script.indexOf("function compactContour("),script.indexOf("function refreshExport()")), context);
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
