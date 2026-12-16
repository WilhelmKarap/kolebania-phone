import {coefficients} from './experimental.js?v=6';
export const TAU=2*Math.PI;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const defaults=()=>({mode:'tone',shape:'circle',x:{f:60,a:10,p:0,on:true},y:{f:60,a:10,p:90,on:true},duration:10,start:30,end:240,step:30,dwell:1,pause:0.25,repeats:1,law:'linear',limit:30,correction:false,profile:null});
export function validate(s,sr=48000){
 for(const c of [s.x,s.y]){if(![c.f,c.a,c.p].every(Number.isFinite)||c.f<0.1||c.f>=sr/2||c.a<0||c.a>100)throw Error('Проверьте частоту, уровень и фазу каналов.');}
 if(![s.duration,s.start,s.end,s.step,s.dwell,s.pause,s.repeats,s.limit].every(Number.isFinite))throw Error('Заполните числовые поля.');
 if(s.duration<0.1||s.duration>300||s.start<0.1||s.end<0.1||Math.max(s.start,s.end)>=sr/2||s.step<0.1||s.dwell<0.1||s.pause<0||!Number.isInteger(s.repeats)||s.repeats<1||s.repeats>20||s.limit<1||s.limit>100)throw Error('Параметры вне допустимого диапазона.');
 if(totalTime(s)>300)throw Error('Один запуск — не более 300 секунд. Уменьшите время или число повторов.');
 if(s.correction&&!s.profile)throw Error('Сначала загрузите или рассчитайте профиль коррекции.');
 return s;
}
export function frequencies(s){const a=[],sign=Math.sign(s.end-s.start)||1;for(let f=s.start;sign*(s.end-f)>=-1e-8;f+=sign*s.step){a.push(f);if(a.length>4096)throw Error('Слишком много ступеней.');}if(Math.abs(a.at(-1)-s.end)>1e-6)a.push(s.end);return a;}
export function cycleTime(s){return s.mode==='steps'?frequencies(s).length*(s.dwell+s.pause):s.duration;}
export function totalTime(s){return s.mode==='tone'?s.duration:cycleTime(s)*s.repeats+(s.mode==='sweep'?s.pause*(s.repeats-1):0);}
export function schedule(s,t,steps=null){
 if(s.mode==='tone')return {f:s.x.f,t,active:t<s.duration,edge:Math.min(t,s.duration-t)};
 const list=s.mode==='steps'?(steps||frequencies(s)):null,T=list?list.length*(s.dwell+s.pause):s.duration,rep=s.mode==='sweep'?T+s.pause:T,u=t%rep;
 if(t>=T*s.repeats+(s.mode==='sweep'?s.pause*(s.repeats-1):0)||u>=T)return {f:s.end,t:u,active:false,edge:0};
 if(s.mode==='steps'){const f=list[Math.floor(u/(s.dwell+s.pause))],q=u%(s.dwell+s.pause);return {f,t:q,active:q<s.dwell,edge:Math.min(q,s.dwell-q)};}
 const r=u/s.duration,f=s.law==='log'?s.start*Math.pow(s.end/s.start,r):s.start+(s.end-s.start)*r;
 return {f,t:u,active:true,edge:Math.min(u,s.duration-u)};
}
export function interpolate(points,f,key='k'){
 if(!points?.length||f<points[0].f||f>points.at(-1).f)return null;
 const j=points.findIndex(p=>p.f>=f);if(j===0)return points[0][key];const a=points[j-1],b=points[j];return a[key]+(b[key]-a[key])*(f-a.f)/(b.f-a.f);
}
export function correction(s,ch,f){if(!s.correction)return 1;if(s.profile?.source==='experiment-185cm')return coefficients(s.profile.measurements,f)?.[ch]??1;return interpolate(s.profile?.[ch],f)??0;}
export class Generator{
 constructor(s,sr){this.s=JSON.parse(JSON.stringify(s));this.sr=sr;this.i=0;this.ph=[0,0];this.cur=[{...s.x,a:s.x.on?s.x.a:0},{...s.y,a:s.y.on?s.y.a:0}];this.amps=[0,0];this.set(s);}
 set(s){this.s=JSON.parse(JSON.stringify(s));this.steps=s.mode==='steps'?frequencies(s):null;}
 next(){const s=this.s,t=this.i/this.sr,q=schedule(s,t,this.steps),out=[0,0],smooth=1-Math.exp(-1/(.025*this.sr));
 for(let c=0;c<2;c++){const name=c?'y':'x',v=s[name],cur=this.cur[c];cur.f+=(v.f-cur.f)*smooth;cur.a+=((v.on?v.a:0)-cur.a)*smooth;
 // Phase is smoothed along the shortest angular distance.
 const dp=((v.p-cur.p+540)%360)-180;cur.p+=dp*smooth;
 const f=s.mode==='tone'?cur.f:q.f,wanted=Math.min(cur.a/100*correction(s,name,f),s.limit/100);
 this.amps[c]+=(wanted-this.amps[c])*smooth;const fade=clamp(q.edge/.02,0,1);
 out[c]=q.active?this.amps[c]*fade*Math.sin(this.ph[c]+cur.p*Math.PI/180):0;
 this.ph[c]=(this.ph[c]+TAU*f/this.sr)%TAU;
 }this.i++;return out;}
}
export function render(s,sr=48000){validate(s,sr);const n=Math.ceil(totalTime(s)*sr);if(n>sr*120)throw Error('Для WAV выберите не более 120 секунд.');const x=new Float32Array(n),y=new Float32Array(n),g=new Generator(s,sr);for(let i=0;i<n;i++){const a=g.next();x[i]=a[0];y[i]=a[1];}return [x,y];}
export function wav(ch,sr=48000){const n=ch[0].length,b=new ArrayBuffer(44+n*4),v=new DataView(b);const str=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+n*4,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,sr,true);v.setUint32(28,sr*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*4,true);for(let i=0;i<n;i++)for(let c=0;c<2;c++){const a=clamp(ch[c][i],-1,1);v.setInt16(44+4*i+2*c,Math.round(a*(a<0?32768:32767)),true);}return b;}
export function fft(re,im,inverse=false){const n=re.length;if(n<2||(n&(n-1)))throw Error('FFT: требуется степень двойки.');for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}for(let len=2;len<=n;len<<=1){const a=(inverse?1:-1)*TAU/len,cr=Math.cos(a),ci=Math.sin(a);for(let k=0;k<n;k+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const p=k+j,q=p+len/2,tr=wr*re[q]-wi*im[q],ti=wr*im[q]+wi*re[q];re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;[wr,wi]=[wr*cr-wi*ci,wr*ci+wi*cr];}}}if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}}
export function spectrum(data,sr,size=2048){let n=2;while(n*2<=Math.min(size,data.length))n*=2;if(data.length<2)return [];const re=new Float64Array(n),im=new Float64Array(n);let sum=0,power=0,mean=data.slice(0,n).reduce((a,b)=>a+b,0)/n;for(let i=0;i<n;i++){const w=.5-.5*Math.cos(TAU*i/(n-1));re[i]=(data[i]-mean)*w;sum+=w;power+=w*w;}fft(re,im);return Array.from({length:n/2+1},(_,i)=>({f:i*sr/n,a:Math.hypot(re[i],im[i])*(i===0||i===n/2?1:2)/sum,psd:(re[i]**2+im[i]**2)*(i===0||i===n/2?1:2)/(sr*power)}));}
export function fit(t,y,f){if(t.length<8||t.length!==y.length)throw Error('Мало отсчётов.');const M=Array.from({length:3},()=>[0,0,0,0]);for(let i=0;i<t.length;i++){if(!Number.isFinite(t[i])||!Number.isFinite(y[i]))throw Error('Недостоверные координаты.');const b=[Math.sin(TAU*f*t[i]),Math.cos(TAU*f*t[i]),1];for(let j=0;j<3;j++){for(let k=0;k<3;k++)M[j][k]+=b[j]*b[k];M[j][3]+=b[j]*y[i];}}for(let j=0;j<3;j++){let p=j;for(let k=j+1;k<3;k++)if(Math.abs(M[k][j])>Math.abs(M[p][j]))p=k;[M[j],M[p]]=[M[p],M[j]];if(Math.abs(M[j][j])<1e-10)throw Error('Вырожденная аппроксимация.');const a=M[j][j];for(let k=j;k<4;k++)M[j][k]/=a;for(let i=0;i<3;i++)if(i!==j){const a=M[i][j];for(let k=j;k<4;k++)M[i][k]-=a*M[j][k];}}
 const [a,b,c]=M.map(r=>r[3]),mean=y.reduce((a,b)=>a+b,0)/y.length;let err=0,ss=0;for(let i=0;i<t.length;i++){err+=(y[i]-a*Math.sin(TAU*f*t[i])-b*Math.cos(TAU*f*t[i])-c)**2;ss+=(y[i]-mean)**2;}return {amplitude:Math.hypot(a,b),phase:Math.atan2(b,a)*180/Math.PI,r2:ss>1e-12?1-err/ss:0,offset:c};}
export function makeProfile(rows,target=null,maxGain=1){const result={version:1,name:'Коррекция',kind:'amplitude',x:[],y:[],target:{},maxGain};for(const ch of ['x','y']){const pts=rows.filter(r=>r.channel===ch&&r.valid!==false&&r.h>1e-8&&Number.isFinite(r.f)&&r.f>0&&Number.isFinite(r.h)).sort((a,b)=>a.f-b.f);if(pts.length<2)continue;if(new Set(pts.map(p=>p.f)).size!==pts.length)throw Error('Частоты в одном канале должны быть уникальны.');const goal=target??Math.min(...pts.map(r=>r.h));result.target[ch]=goal;result[ch]=pts.map(r=>({f:r.f,h:r.h,k:Math.min(maxGain,goal/r.h),limited:goal/r.h>maxGain}));}if(!result.x.length&&!result.y.length)throw Error('Нужно хотя бы две достоверные точки одного канала.');return result;}
export function checkProfile(p){if(p.version!==1||p.kind!=='amplitude')throw Error('Неверный формат профиля.');for(const ch of ['x','y']){if(!Array.isArray(p[ch])||p[ch].length>4096)throw Error('Неверные точки профиля.');let prev=0;for(const r of p[ch]){if(!Number.isFinite(r.f)||r.f<=prev||!Number.isFinite(r.k)||r.k<0||r.k>4)throw Error('Проверьте частоты и коэффициенты профиля (0…4).');prev=r.f;}}return p;}
export function firKernel(points,n=513,sr=48000){const N=2048,re=new Float64Array(N),im=new Float64Array(N);for(let i=0;i<=N/2;i++){const a=interpolate(points,i*sr/N)??0;re[i]=a;if(i>0&&i<N/2)re[N-i]=a;}fft(re,im,true);return Float64Array.from({length:n},(_,i)=>{const j=i-(n-1)/2;return re[(j+N)%N]*(.5-.5*Math.cos(TAU*i/(n-1)));});}
export function convolve(data,kernel){const N=2048,L=N-kernel.length+1,hr=new Float64Array(N),hi=new Float64Array(N),out=new Float32Array(data.length),delay=(kernel.length-1)/2;hr.set(kernel);fft(hr,hi);for(let start=0;start<data.length;start+=L){const re=new Float64Array(N),im=new Float64Array(N);re.set(data.subarray(start,Math.min(start+L,data.length)));fft(re,im);for(let i=0;i<N;i++){const a=re[i]*hr[i]-im[i]*hi[i];im[i]=re[i]*hi[i]+im[i]*hr[i];re[i]=a;}fft(re,im,true);for(let i=0;i<N;i++){const j=start+i-delay;if(j>=0&&j<out.length)out[j]+=re[i];}}return out;}
