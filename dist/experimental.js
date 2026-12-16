// Raw readings in mm at 185 cm, full phone volume and 30% signal.
export const initialMeasurements=[
 [0,0],[24,8],[36,11],[56,18],[65,25],[103,40],[175,80],[120,140],
 [55,50],[37,35],[30,22],[18,20],[14,7],[10,4],[13,3],[15,6],
 [10,5],[10,25],[5,15],[6,10],[4,10],[3,8],[3,3],[5,2],[3,2]
].map(([x,y],i)=>({f:i*5,x,y}));
export const validMeasurements=rows=>Array.isArray(rows)&&rows.length===25&&rows.every((r,i)=>
 r?.f===i*5&&[r.x,r.y].every(v=>Number.isFinite(v)&&(i?v>0:v===0)));

function effective(rows,i,ch){
 const measured=rows[i][ch];
 if(i!==6&&i!==7)return measured;
 // Retain one fifth of the departure from the 25–40 Hz baseline.
 const baseline=rows[5][ch]+(rows[8][ch]-rows[5][ch])*(i-5)/3;
 return baseline+.2*(measured-baseline);
}
export function response(rows,f){
 if(!Number.isFinite(f)||f<5||f>120)return null;
 const i=Math.floor(f/5),j=Math.ceil(f/5),t=f/5-i;
 const at=ch=>(1-t)*effective(rows,i,ch)+t*effective(rows,j,ch);
 return {x:at('x'),y:at('y')};
}
export function coefficients(rows,f){const b=response(rows,f);if(!b)return null;const target=Math.min(b.x,b.y);return {x:target/b.x,y:target/b.y,target,bx:b.x,by:b.y};}
export function channelAt(rows,ch,f,user,limit=30){const c=coefficients(rows,f);const input=Math.max(0,Math.min(user,limit));const k=c?c[ch]:1;return {input,k,output:input*k,swingMm:c?c[ch==='x'?'bx':'by']*input*k/30:null,corrected:!!c};}
export function profileFromMeasurements(rows){
 if(!validMeasurements(rows))throw Error('Проверьте таблицу измерений.');
 const points=ch=>rows.slice(1).map(({f})=>{
  const c=coefficients(rows,f);
  return {f,k:c[ch],h:ch==='x'?c.bx:c.by};
 });
 return {version:1,kind:'amplitude',name:'Коррекция, 185 см, 30%',source:'experiment-185cm',measurements:rows,x:points('x'),y:points('y')};
}
