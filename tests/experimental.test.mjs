import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMeasurements,response,coefficients,channelAt,profileFromMeasurements} from '../dist/experimental.js';
import {defaults,render,wav,correction} from '../dist/dsp.js';
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
test('calibration at 185 cm, full volume, 30 percent',()=>{
 const expected=[[5,10,30],[25,1200/103,30],[40,1500/55,30],[60,15,30],[80,15,30],[85,30,12],[100,30,12],[120,20,30]];
 for(const [f,x,y]of expected){near(channelAt(initialMeasurements,'x',f,30).output,x);near(channelAt(initialMeasurements,'y',f,30).output,y);}
 assert.equal(coefficients(initialMeasurements,0),null);
 assert.equal(coefficients(initialMeasurements,4.99),null);
});
test('noise reduction stays local and preserves raw data',()=>{
 const rows=structuredClone(initialMeasurements);
 near(response(rows,30).x,104.6);near(response(rows,30).y,152/3);
 near(response(rows,35).x,80.8);near(response(rows,35).y,196/3);
 near(coefficients(rows,32.5).x,58/92.7);
 assert.deepEqual(rows[6],{f:30,x:175,y:80});
 assert.deepEqual(rows[7],{f:35,x:120,y:140});
 rows[6].x+=100;rows[7].y+=100;
 near(response(rows,30).x,124.6);
 for(const f of [5,24.9,25,40,40.1,85,120])assert.deepEqual(response(rows,f),response(initialMeasurements,f));
 const s={...defaults(),correction:true,profile:profileFromMeasurements(initialMeasurements)};
 near(correction(s,'x',30),152/3/104.6);
 near(correction(s,'y',82.5),10/15);
});
test('same frequency and level gives same predicted swing',()=>{for(let f=5;f<=120;f+=.37){const x=channelAt(initialMeasurements,'x',f,17.4),y=channelAt(initialMeasurements,'y',f,17.4);near(x.swingMm,y.swingMm,1e-9);assert.ok(x.k<=1&&y.k<=1);}});
test('independent frequencies, cap, outside range and bypass',()=>{const x=channelAt(initialMeasurements,'x',80,70),y=channelAt(initialMeasurements,'y',100,70);near(x.output,15);near(y.output,12);assert.equal(x.corrected,true);const o=channelAt(initialMeasurements,'x',121,30);near(o.output,30);assert.equal(o.swingMm,null);const s=defaults();near(correction(s,'x',80),1);});
test('corrected WAV contains expected independent stereo levels',()=>{const s=defaults();s.x.f=80;s.y.f=100;s.x.a=30;s.y.a=30;s.duration=1;s.correction=true;s.profile=profileFromMeasurements(initialMeasurements);const [x,y]=render(s);const rms=a=>Math.sqrt(a.slice(12000,36000).reduce((n,v)=>n+v*v,0)/24000)*Math.SQRT2;near(rms(x),.15,.0001);near(rms(y),.12,.0001);const v=new DataView(wav([x,y]));assert.equal(v.getUint16(22,true),2);assert.equal(v.getUint32(40,true),x.length*4);});
