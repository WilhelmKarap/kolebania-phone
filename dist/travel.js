import {initialMeasurements as rows} from './experimental.js?v=6';
const tau=2*Math.PI;
export const steps=Array.from({length:12},(_,i)=>10*(i+1));
// Full peak-to-peak travel at 30% digital amplitude, unmodified measurements.
export function levels(f,mm,axis){
 if(!Number.isFinite(f)||f<5||f>120||!Number.isFinite(mm)||mm<.1||mm>2||!['x','y','xy','circle'].includes(axis))throw Error('Частота 5–120 Гц, размах 0,1–2 мм.');
 const i=Math.floor(f/5),t=f/5-i;
 const gain=k=>.30*mm/(rows[i][k]*(1-t)+rows[Math.ceil(f/5)][k]*t);
 return [axis==='y'?0:gain('x'),axis==='x'?0:gain('y')];
}
export function plan(test,f,mm,axis,percent=null){
 if(percent!==null){
  if(!test||!['x','y','xy'].includes(axis)||!Number.isFinite(percent)||percent<0||percent>30)
   throw Error('Уровень должен быть от 0 до 30 %.');
  const a=percent/100;
  const points=steps.map(hz=>({hz,gain:[axis==='y'?0:a,axis==='x'?0:a]}));
  return {travel:true,mode:'steps',duration:120,percent,axis,points};
 }
 const points=(test?steps:[f]).map(hz=>({hz,gain:levels(hz,mm,axis)}));
 return {travel:true,mode:test?'steps':'tone',duration:120,mm,axis,points};
}
// Full travel measured in manual mode at 8.5%. Missing entries pass through.
export function correctedSteps(axis,percent,referenceMm){
 if(!Number.isFinite(referenceMm)||referenceMm<.5||referenceMm>5)
  throw Error('Выберите опорный размах от 0,5 до 5 мм.');
 const s=plan(true,0,null,axis,percent);
 s.referenceMm=referenceMm;
 for(const {hz,gain} of s.points){
  if(hz===30)gain[0]*=referenceMm/20;
  if(hz===40){
   gain[0]*=referenceMm/5;
   gain[1]*=referenceMm/10;
  }
 }
 return s;
}
// Normalize only within the 30% series. Do not mix absolute readings at 8.5%.
export function interpolatedSteps(axis,percent){
 const s=plan(true,0,null,axis,percent);
 s.interpolated=true;
 for(const {hz,gain} of s.points){
  if(hz===30||hz===40){
   const t=(hz-20)/30;
   const target=rows[4].x*(1-t)+rows[10].x*t;
   gain[0]*=Math.min(1,target/rows[hz/5].x);
  }
  if(hz===40)gain[1]*=Math.min(1,(rows[6].y+rows[10].y)/(2*rows[8].y));
 }
 return s;
}
export function timedSteps(s,duration){
 if(s.mode!=='steps'||!Number.isInteger(duration)||duration<10||duration>120||duration%10)
  throw Error('Выберите длительность от 10 до 120 с с шагом 10 с.');
 // Common zero-phase boundaries for all multiples of 10 Hz.
 const boundaries=Array.from({length:13},(_,i)=>Math.round(i*duration*10/12)/10);
 return {...s,duration,boundaries};
}
export function stepIndex(s,seconds){
 if(!s.boundaries)return Math.min(11,Math.floor(seconds/10));
 let i=0;
 while(i<11&&seconds>=s.boundaries[i+1])i++;
 return i;
}
export class TravelGenerator{
 constructor(s,sr){
  this.sr=sr;this.step=0;this.ends=s.boundaries?.slice(1).map(t=>Math.round(t*sr));this.i=0;this.phase=0;this.set(s);
  this.current=[...this.s.points[0].gain];this.smooth=1-Math.exp(-1/(.012*sr));
  this.out=[0,0];this.offset=s.axis==="circle"?Math.PI/2:0;
 }
 set(s){
  // Apply a live level change at the next full cycle, preserving step timing.
  if(this.i && this.s?.mode==='steps' && s.mode==='steps')this.pending=s;
  else this.s=s;
 }
 next(){
  if(this.ends)while(this.step<11&&this.i>=this.ends[this.step])this.step++;
  const index=this.ends?this.step:Math.floor(this.i/(10*this.sr));
  if(this.pending){
   const f=this.s.points[index]?.hz;
   if(f && (this.i%this.sr)*f%this.sr<f){this.s=this.pending;this.pending=null;}
  }
  const {mode,points,duration,axis}=this.s,sr=this.sr,n=this.i++,out=this.out;
  if(n>=sr*duration){out.fill(0);return out;}
  const test=mode==='steps',p=points[test?index:0];
  // Each test step contains an integer number of cycles. Both sine channels
  // cross zero together at boundaries. No pause, DC term or gain carry-over.
  const phase=test?tau*((n%sr)*p.hz%sr)/sr:this.phase;
  const edge=test?1:Math.min(1,n/(.025*sr),(sr*duration-n)/(.025*sr));
  if(!test)this.offset+=((axis==="circle"?Math.PI/2:0)-this.offset)*this.smooth;
  for(let c=0;c<2;c++){
   const gain=test?p.gain[c]:(this.current[c]+=(p.gain[c]-this.current[c])*this.smooth);
   out[c]=gain*edge*Math.sin(phase+c*this.offset);
  }
  if(!test)this.phase=(phase+tau*p.hz/sr)%tau;
  return out;
 }
}

// Apply after calibration, before the identical playback and file rendering paths.
export function parseMultiplier(value){
 const str=String(value).trim().replace(',','.');
 if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(str)||!Number.isFinite(Number(str)))
  throw Error('Введите неотрицательное число.');
 return Number(str);
}
export function multiplySteps(s,values){
 if(s.mode!=='steps'||!Array.isArray(values)||values.length!==steps.length)
  throw Error('Нужны коэффициенты для всех 12 частот.');
 const points=s.points.map((p,i)=>{
  const multiplier=parseMultiplier(values[i]);
  const raw=p.gain.map(v=>v*multiplier);
  return {...p,multiplier,limited:raw.some(v=>v>.3+1e-12),gain:raw.map(v=>Math.min(.3,v))};
 });
 return {...s,custom:true,points};
}
