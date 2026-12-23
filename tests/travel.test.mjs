import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMeasurements} from '../dist/experimental.js';
import {levels,plan,TravelGenerator} from '../dist/travel.js';
test('flat response at all measured frequencies and 30% cap',()=>{
 for(const {f,x,y} of initialMeasurements.slice(1)){
  for(const mm of [.1,1,2]){
   const [a,b]=levels(f,mm,'xy');
   assert.ok(Math.abs(a*x/.3-mm)<1e-10&&Math.abs(b*y/.3-mm)<1e-10);
  }
 }
 for(let i=50;i<=1200;i++)assert.ok(levels(i/10,2,'xy').every(v=>v>0&&v<=.3));
 for(const f of [0,4.9,120.1,NaN])assert.throws(()=>levels(f,2,'x'));
 assert.throws(()=>levels(30,2.1,'y'));
});
test('12 exact sine steps, zero DC, stereo output and stop',()=>{
 const sr=48000,g=new TravelGenerator(plan(true,0,2,'xy'),sr);
 for(let f=10;f<=120;f+=10){
  let x=0,y=0,cross=0,prev=0;
  for(let n=0;n<10*sr;n++){
   const [a,b]=g.next();
   if(n===0)assert.ok(a===0&&b===0);
   if(a>0&&prev<=0)cross++;
   prev=a;x+=a;y+=b;
  }
  assert.equal(cross,10*f);assert.ok(Math.abs(x)+Math.abs(y)<1e-8);
 }
 assert.deepEqual(g.next(),[0,0]);
});
test('worklet dispatches all 12 steps, completion once and silence afterwards',async()=>{
 globalThis.sampleRate=44100;
 const events=[];
 globalThis.AudioWorkletProcessor=class {port={postMessage:e=>events.push(e)}};
 let Processor;
 globalThis.registerProcessor=(_,c)=>Processor=c;
 await import('../dist/generator-worklet.js');
 const w=new Processor({processorOptions:plan(true,10,2,'y')});
 const x=new Float32Array(128),y=new Float32Array(128);
 for(let i=0;i<120*44100+256;i+=128){
  w.process([],[[x,y]]);
  if(i===0){assert.ok(x.every(v=>v===0));assert.ok(y.some(v=>v!==0));}
 }
 assert.ok(y.every(v=>v===0));
 assert.deepEqual(events,[...Array.from({length:121},(_,seconds)=>({seconds})),'done']);
});
test('tone level follows live frequency and channel selection',()=>{
 const g=new TravelGenerator(plan(false,30,2,'x'),48000);
 for(const f of [30,35,85,120]){
  g.set(plan(false,f,2,'xy'));
  for(let i=0;i<24000;i++)g.next();
  for(let c=0;c<2;c++)assert.ok(Math.abs(g.current[c]-levels(f,2,'xy')[c])<1e-10);
 }
});
test('manual output bypasses correction on every step, for each direction',()=>{
 for(const axis of ['x','y','xy'])for(const level of [0,3,12.5,30]){
  const s=plan(true,0,null,axis,level);
  assert.equal(s.points.length,12);
  for(const p of s.points)assert.deepEqual(p.gain,[axis==='y'?0:level/100,axis==='x'?0:level/100]);
 }
 for(const v of [-1,30.1,NaN])assert.throws(()=>plan(true,0,null,'x',v));
});
test('live level change waits for a new cycle, preserves time and pauses neither channel',()=>{
 const g=new TravelGenerator(plan(true,0,null,'xy',3),48000);
 g.i=480000+600;
 g.set(plan(true,0,null,'xy',20));
 assert.ok(Math.abs(g.next()[0]-.03)<1e-10);
 while(g.i<483000)g.next();
 assert.ok(g.next().every(x=>Math.abs(x-.20)<1e-10));
 assert.equal(g.i,483001);
});
import {correctedSteps} from '../dist/travel.js';
test('local compensation only changes three measured axis/frequency pairs',()=>{
 const s=correctedSteps('xy',8.5,2);
 for(const {hz,gain} of s.points){
  const wanted=hz===30?[.0085,.085]:hz===40?[.034,.017]:[.085,.085];
  gain.forEach((v,i)=>assert.ok(Math.abs(v-wanted[i])<1e-12));
 }
 for(const axis of ['x','y','xy'])for(const pct of [0,3,8.5,30])for(const mm of [.5,2,5]){
  const raw=plan(true,0,null,axis,pct);
  correctedSteps(axis,pct,mm).points.forEach(({gain},i)=>gain.forEach((g,c)=>assert.ok(g>=0&&g<=raw.points[i].gain[c])));
 }
 for(const bad of [0,5.1,NaN])assert.throws(()=>correctedSteps('xy',8.5,bad));
});
test('corrected step playback at 40 Hz accepts a live adjustment without restarting',()=>{
 const g=new TravelGenerator(correctedSteps('xy',8.5,2),48000);
 g.i=30*48000+300;
 assert.ok(Math.abs(g.next()[0]-.034)<1e-10);
 g.set(correctedSteps('xy',8.5,3));
 while(g.i<30*48000+1500)g.next();
 const [x,y]=g.next();
 assert.ok(Math.abs(x-.051)<1e-10&&Math.abs(y-.0255)<1e-10);
});
import {interpolatedSteps,timedSteps,stepIndex} from '../dist/travel.js';
test('interpolate within one calibration, never boost or activate muted channels',()=>{
 for(const axis of ['x','y','xy']){
  const s=interpolatedSteps(axis,8.5);
  for(const {hz,gain} of s.points){
   const k=hz===30?160/525:hz===40?125/165:1;
   assert.ok(Math.abs(gain[0]-(axis==='y'?0:.085*k))<1e-10);
   assert.equal(gain[1],axis==='x'?0:.085);
  }
 }
});
test('all durations preserve 12 steps, zero-phase boundaries and exact stop',()=>{
 const base=interpolatedSteps('xy',8.5);
 for(const d of [0,5,11,130])assert.throws(()=>timedSteps(base,d));
 for(let d=10;d<=120;d+=10)for(const sr of [44100,48000]){
  const s=timedSteps(base,d),g=new TravelGenerator(s,sr);
  assert.equal(s.boundaries[12],d);
  for(let i=0;i<12;i++){
   const t=s.boundaries[i];
   assert.equal(stepIndex(s,t),i);
   assert.ok(Math.abs(t-d*i/12)<.051);
   g.i=Math.round(t*sr);
   assert.deepEqual(g.next(),[0,0]);
   assert.equal(g.step,i);
   assert.ok(Math.abs(g.next()[0]-s.points[i].gain[0]*Math.sin(2*Math.PI*s.points[i].hz/sr))<1e-12);
  }
  g.i=d*sr;assert.deepEqual(g.next(),[0,0]);
 }
});
import {multiplySteps,parseMultiplier} from '../dist/travel.js';
test('apply each multiplier once after calibration and cap both outputs',()=>{
 const factors=['0','0,5','2','4',...Array(8).fill(1)];
 for(const s of [plan(true,0,null,'xy',10),plan(true,0,2,'x'),correctedSteps('y',8.5,2),interpolatedSteps('xy',8.5)]){
  const result=multiplySteps(s,factors);
  result.points.forEach((p,i)=>assert.deepEqual(p.gain,s.points[i].gain.map(v=>Math.min(.3,v*([0,.5,2,4][i]??1)))));
 }
 const s=multiplySteps(plan(true,0,null,'xy',10),factors);
 assert.equal(s.points[3].limited,true);
 assert.equal(s.points[2].limited,false);
 assert.equal(parseMultiplier(' 1,25 '),1.25);
 for(const bad of ['','-1','1,2.3','x','Infinity'])assert.throws(()=>parseMultiplier(bad));
 assert.throws(()=>multiplySteps(s,[1]));
});
test('multipliers survive timed playback and level changes',()=>{
 const values=Array(12).fill(1);values[0]=2;values[1]=0;
 const build=p=>timedSteps(multiplySteps(plan(true,0,null,'x',p),values),60);
 const g=new TravelGenerator(build(5),48000);
 g.i=1200;assert.deepEqual(g.next(),[.1,0]);
 g.set(build(10));while(g.i<6000)g.next();
 assert.deepEqual(g.next(),[.2,0]);
 g.i=5*48000+600;assert.deepEqual(g.next(),[0,0]);
});
