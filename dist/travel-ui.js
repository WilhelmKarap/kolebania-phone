import {plan,correctedSteps,interpolatedSteps,timedSteps,stepIndex,steps,multiplySteps,parseMultiplier} from './travel.js?v=12';
const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',');
const storageKey='kolebania-step-multipliers-v1';
function multiplierPanel(){
 return `<label class="inline"><input id="useFactors" type="checkbox">Коэффициенты по частотам</label>
 <div id="factorPanel" hidden>
  <p class="small">Множитель применяется после коррекции к каждой включённой оси. 0 отключает ступень, 0,5 уменьшает уровень вдвое, 1 оставляет его прежним, 2 удваивает. Длительность ступени сохраняется.</p>
  <p class="notice">Предел на выходе 30 %. В таблице указан итоговый уровень сигнала.</p>
  <table style="table-layout:fixed;font-variant-numeric:tabular-nums">
  <thead><tr><th style="width:18%">Гц</th><th style="width:32%">×</th><th>X, %</th><th>Y, %</th></tr></thead>
  <tbody>${steps.map(hz=>`<tr><th scope="row">${hz}</th><td style="padding:4px"><input aria-label="Множитель ${hz} Гц" id="factor${hz}" type="text" inputmode="decimal" autocomplete="off" value="1" style="width:100%;padding:6px;font-size:16px"></td><td style="padding:3px" id="outX${hz}"></td><td style="padding:3px" id="outY${hz}"></td></tr>`).join('')}</tbody></table>
  <p id="factorInfo" role="status" class="small"></p>
  <button type="button" id="resetFactors">Вернуть все к ×1</button>
 </div>`;
}
function readFactors(){
 return steps.map(hz=>{
  const field=$('factor'+hz);
  try{
   const value=parseMultiplier(field.value);
   field.removeAttribute('aria-invalid');
   return value;
  }catch{
   field.setAttribute('aria-invalid','true');
   throw Error(hz+' Гц. Введите число от 0, например 1,5.');
  }
 });
}
function displayFactors(s){
 const clipped=[];
 for(const p of s.points){
  if(p.limited)clipped.push(p.hz);
  for(const [i,ch] of ['X','Y'].entries()){
   const cell=$('out'+ch+p.hz);
   cell.textContent=fmt(p.gain[i]*100,3).replace(/,?0+$/,'')||'0';
   cell.style.color=p.limited&&p.gain[i]===.3?'var(--yellow)':'';
  }
 }
 let info=clipped.length?'Ограничено до 30 % на частотах '+clipped.join(', ')+' Гц. ':'';
 try{
  localStorage.setItem(storageKey,JSON.stringify(steps.map(hz=>$('factor'+hz).value)));
  info+='Значения сохранены в этом браузере.';
 }catch{info+='Сохранение в браузере недоступно.';}
 $('factorInfo').textContent=info;
}
export function setupTravel(change,save){
 for(const id of ['flat','stair']){
  const test=id==='stair',box=$(id);
  box.innerHTML=`<div class="card">
   <h2>${test?'Ступенчатый тест':'Постоянный размах'}</h2>
   <p class="badge">${test?'10–120 Гц · 12 ступеней без пауз':'5–120 Гц · до 2 мм от края до края'}</p>
   <label>Направление<select id="${id}Axis">
    <option value="x">По горизонтали (X)</option><option value="y">По вертикали (Y)</option>
    <option value="xy">X и Y синфазно</option>${test?'':'<option value="circle">Круг (сдвиг 90°)</option>'}
   </select></label>
   ${test?'':'<label>Частота, Гц<input type="number" id="flatHz" min="5" max="120" step="0.1" value="60"></label><input aria-label="Изменить частоту" id="flatSlide" type="range" min="5" max="120" step="0.1" value="60" style="width:100%">'}
   ${test?`<label>Общая длительность · <strong id="stairTimeText"></strong>
    <input id="stairTime" type="range" min="10" max="120" step="10" value="120">
    <small id="stairDwell"></small>
   </label>
   <label>Режим сигнала<select id="stairMode">
    <option value="mm">Постоянный размах, мм</option>
    <option value="interp">Коррекция по соседним частотам</option>
    <option value="local">Ручной уровень с коррекцией АЧХ</option>
    <option value="level">Ручной уровень, %</option>
   </select></label>
   <div id="stairManual" hidden>
    <label>Уровень сигнала · <strong id="stairLevelText"></strong>
     <input type="range" min="0" max="30" step="0.5" value="3" id="stairLevel"></label>
    <p id="stairInterp" class="notice" hidden>По замерам при 30 % сигнал X на 30 Гц составляет 30,5 % заданного уровня, на 40 Гц 75,8 %. Y без ослабления. Начните с малого уровня. Размах может зависеть от частоты.</p>
    <div id="stairLocal" hidden>
     <label>Опорный размах при 8,5 % · <strong id="stairRefText"></strong>
      <input id="stairRef" type="range" min="0.5" max="5" step="0.5" value="2"></label>
     <p class="small">Коррекция только для X на 30 Гц (20 мм), X на 40 Гц (5 мм) и Y на 40 Гц (10 мм). На остальных частотах сохраняется выбранный уровень.</p>
     <p class="notice" id="stairPrediction"></p>
    </div>
    <p id="stairRaw" class="notice">Без коррекции АЧХ. Размах зависит от частоты. Начните с малого уровня и повышайте постепенно. На 30–35 Гц возможен большой ход проекции.</p>
   </div>`:''}
   <label id="${id}TravelLabel">Размах по каждой оси · <strong id="${id}MmText"></strong>
    <input id="${id}Mm" type="range" min="0.1" max="2" step="0.1" value="2"></label>
   ${test?multiplierPanel():''}
   <div id="${id}Read"  class="badge" style="max-width:none;text-align:left;font-variant-numeric:tabular-nums"></div>
   <progress id="${id}Progress" max="120" value="0"></progress>
   <p class="muted small">${test?'Уровень в процентах можно менять на ходу. Для смены режима или направления остановите тест. WAV сохраняет выбранную настройку на все 12 ступеней.':'Длительность запуска 120 с. Частоту и размах можно менять на ходу.'}</p>
   <button id="${id}Wav">Скачать WAV · 120 с</button></div>
   <div class="card"><h3>Уровни на выходе</h3><div id="${id}Calibration"><h3>Расчёт для экрана на расстоянии 185 см</h3>
   <p class="small">За ноль принят центр движения. При размахе 2 мм крайние положения равны ±1 мм по каждой включённой оси. X идёт в левый канал, Y в правый.</p>
   <p class="notice">Калибровка при максимальной громкости телефона и сигнале 30 %. Уровни рассчитаны по исходным замерам с шагом 5 Гц. Между точками используется линейная интерполяция. Фактический размах зависит от линейности механизма и громкости. Фаза механизма и поперечное движение не компенсируются.</p></div>
   <div id="${id}Table"></div></div>`;
  if(test){
   try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(saved)&&saved.length===steps.length){
     saved.forEach(parseMultiplier);
     steps.forEach((hz,i)=>$('factor'+hz).value=saved[i]);
    }
   }catch{}
   $('resetFactors').onclick=()=>{
    steps.forEach(hz=>$('factor'+hz).value='1');
    update({target:$('resetFactors')});
   };
  }
  const update=e=>{
   if(e?.target.id==='flatSlide')$('flatHz').value=$('flatSlide').value;
   if(!test&&$('flatHz').validity.valid&&$('flatHz').value)$('flatSlide').value=$('flatHz').value;
   $(id+'MmText').textContent=fmt(+$(id+'Mm').value,1)+' мм';
   if(test){
    $('factorPanel').hidden=!$('useFactors').checked;
    $('stairTable').parentElement.hidden=$('useFactors').checked;
    const manual=$('stairMode').value!=='mm',local=$('stairMode').value==='local';
    $('stairLocal').hidden=!local;
    $('stairPrediction').hidden=$('useFactors').checked;
    $('stairRaw').hidden=$('stairMode').value!=='level';
    $('stairInterp').hidden=$('stairMode').value!=='interp';
    const duration=+$('stairTime').value;
    $('stairTimeText').textContent=duration+' с';
    $('stairDwell').textContent=duration%12?'В среднем '+fmt(duration/12)+' с на частоту':'По '+duration/12+' с на частоту';
    $('stairWav').textContent='Скачать WAV · '+duration+' с';
    $('stairProgress').max=duration;
    const ref=+$('stairRef').value;
    $('stairRefText').textContent=fmt(ref,1)+' мм';
    $('stairPrediction').textContent='Расчётный размах в корректируемых точках при выбранном уровне ≈ '+fmt(ref*+$('stairLevel').value/8.5)+' мм. Оценка предполагает линейный отклик.';
    $('stairManual').hidden=!manual;
    $('stairTravelLabel').hidden=manual;
    $('stairCalibration').hidden=manual;
    $('stairLevelText').textContent=fmt(+$('stairLevel').value,1)+' %';
   }
   let s;
   try{s=readPlan(id);}catch(err){
    if(test){
     $('factorInfo').textContent=err.message;
     for(const hz of steps)for(const ch of ['X','Y'])$('out'+ch+hz).textContent='·';
    }
    $(id+'Read').textContent=err.message;$(id+'Wav').disabled=true;return;}
   if(s.custom)displayFactors(s);
   $(id+'Wav').disabled=test&&$('stairMode').disabled;
   showStep(id,s,test&&$('stairMode').disabled?$('stairProgress').value:0);
   if(test)$(id+'Table').innerHTML='<table style="width:100%;text-align:center"><thead><tr><th>с</th><th>Гц</th><th>X, %</th><th>Y, %</th></tr></thead><tbody>'+s.points.map(({hz,gain},i)=>`<tr><td>${fmt(s.boundaries[i],1)}–${fmt(s.boundaries[i+1],1)}</td><td>${hz}</td><td>${fmt(100*gain[0],3)}</td><td>${fmt(100*gain[1],3)}</td></tr>`).join('')+'</tbody></table>';
   if(e)change(id,s);
  };
  box.addEventListener('input',update);
  $(id+'Wav').onclick=()=>{try{save(readPlan(id));}catch{update();}};
  update();
 }
}
export function readPlan(id){
 if(id==='flat'&&!$('flatHz').validity.valid)throw Error('Выберите 5–120 Гц с шагом 0,1 Гц.');
 if(id==='flat')return plan(false,+$('flatHz').value,+$('flatMm').value,$('flatAxis').value);
 const mode=$('stairMode').value,axis=$('stairAxis').value,pct=+$('stairLevel').value;
 const s=mode==='interp'?interpolatedSteps(axis,pct):
  mode==='local'?correctedSteps(axis,pct,+$('stairRef').value):
  mode==='level'?plan(true,0,null,axis,pct):plan(true,0,+$('stairMm').value,axis);
 return timedSteps($('useFactors').checked?multiplySteps(s,readFactors()):s,+$('stairTime').value);
}
export function showStep(id,s,seconds){
 const i=s.mode==='steps'?stepIndex(s,seconds):0;
 const {hz,gain}=s.points[i];
 $(id+'Read').textContent=(s.mode==='steps'?'Шаг '+(i+1)+'/12 · ':'')+hz+' Гц · X '+fmt(gain[0]*100,3)+' % · Y '+fmt(gain[1]*100,3)+' %';
 $(id+'Progress').value=seconds;
}
export function lockTest(on){
 for(const el of $('stair').querySelectorAll('input,select,button'))el.disabled=on&&!['stairLevel','stairRef'].includes(el.id);
 if(!on&&$('useFactors').checked){
  try{readFactors();}catch{$('stairWav').disabled=true;}
 }
}
