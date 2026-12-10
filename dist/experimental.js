export const initialMeasurements=[
 {f:5,x:6,y:2},{f:10,x:8,y:3},{f:15,x:12,y:4},
 {f:20,x:14,y:4},{f:25,x:23,y:4},{f:40,x:20,y:18},
 {f:60,x:5,y:4},{f:80,x:4,y:.5,estimatedY:true},
 {f:100,x:3,y:4},{f:120,x:1,y:1}
];
export const validMeasurements=rows=>Array.isArray(rows)&&rows.length>=2&&rows.every((r,i)=>
 ['f','x','y'].every(k=>Number.isFinite(r[k])&&r[k]>0)&&
 (i===0||r.f>rows[i-1].f));
export function response(rows,f){
 if(!validMeasurements(rows)||!Number.isFinite(f)||f<rows[0].f||f>rows.at(-1).f)return null;
 const j=rows.findIndex(r=>r.f>=f);if(j===0)return {x:rows[0].x,y:rows[0].y};
 const a=rows[j-1],b=rows[j],t=(f-a.f)/(b.f-a.f);
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
export function coefficients(rows,f){const b=response(rows,f);if(!b)return null;const target=Math.min(b.x,b.y);return {x:target/b.x,y:target/b.y,target,bx:b.x,by:b.y};}
export function channelAt(rows,ch,f,user,limit=30){const c=coefficients(rows,f);const input=Math.max(0,Math.min(user,limit));const k=c?c[ch]:1;return {input,k,output:input*k,swingMm:c?c[ch==='x'?'bx':'by']*input*k/30:null,corrected:!!c};}
export function profileFromMeasurements(rows){if(!validMeasurements(rows))throw Error('Проверьте таблицу: частоты должны возрастать, размахи быть больше нуля.');return {version:1,kind:'amplitude',name:'Экспериментальная коррекция, 186 см, 30%',source:'experiment-186cm',measurements:rows,x:rows.map(r=>({f:r.f,k:coefficients(rows,r.f).x,h:r.x})),y:rows.map(r=>({f:r.f,k:coefficients(rows,r.f).y,h:r.y}))};}
