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
