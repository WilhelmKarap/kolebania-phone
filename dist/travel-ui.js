import {plan,correctedSteps} from './travel.js?v=9';
const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',');
export function setupTravel(change,save){
 for(const id of ['flat','stair']){
  const test=id==='stair',box=$(id);
  box.innerHTML=`<div class="card">
   <h2>${test?'Ступенчатый тест · 2 минуты':'Постоянный размах'}</h2>
   <p class="badge">${test?'10–120 Гц · шаг 10 Гц · по 10 с без пауз':'5–120 Гц · до 2 мм от края до края'}</p>
   <label>Направление<select id="${id}Axis">
    <option value="x">По горизонтали (X)</option><option value="y">По вертикали (Y)</option>
    <option value="xy">X и Y синфазно</option>${test?'':'<option value="circle">Круг (сдвиг 90°)</option>'}
   </select></label>
   ${test?'':'<label>Частота, Гц<input type="number" id="flatHz" min="5" max="120" step="0.1" value="60"></label><input aria-label="Изменить частоту" id="flatSlide" type="range" min="5" max="120" step="0.1" value="60" style="width:100%">'}
   ${test?`<label>Режим сигнала<select id="stairMode">
    <option value="mm">Постоянный размах, мм</option>
    <option value="local">Ручной уровень с коррекцией АЧХ</option>
    <option value="level">Ручной уровень, %</option>
   </select></label>
   <div id="stairManual" hidden>
    <label>Уровень сигнала · <strong id="stairLevelText"></strong>
     <input type="range" min="0" max="30" step="0.5" value="3" id="stairLevel"></label>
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
   <div id="${id}Read" class="badge" style="max-width:none;text-align:left;font-variant-numeric:tabular-nums"></div>
   <progress id="${id}Progress" max="120" value="0"></progress>
   <p class="muted small">${test?'Уровень в процентах можно менять на ходу. Для смены режима или направления остановите тест. WAV сохраняет выбранную настройку на все 12 ступеней.':'Длительность запуска 120 с. Частоту и размах можно менять на ходу.'}</p>
   <button id="${id}Wav">Скачать WAV · 120 с</button></div>
   <div class="card"><h3>Уровни на выходе</h3><div id="${id}Calibration"><h3>Расчёт для экрана на расстоянии 185 см</h3>
   <p class="small">За ноль принят центр движения. При размахе 2 мм крайние положения равны ±1 мм по каждой включённой оси. X идёт в левый канал, Y в правый.</p>
   <p class="notice">Калибровка при максимальной громкости телефона и сигнале 30 %. Уровни рассчитаны по исходным замерам с шагом 5 Гц. Между точками используется линейная интерполяция. Фактический размах зависит от линейности механизма и громкости. Фаза механизма и поперечное движение не компенсируются.</p></div>
   <div id="${id}Table"></div></div>`;
  const update=e=>{
   if(e?.target.id==='flatSlide')$('flatHz').value=$('flatSlide').value;
   if(!test&&$('flatHz').validity.valid&&$('flatHz').value)$('flatSlide').value=$('flatHz').value;
   $(id+'MmText').textContent=fmt(+$(id+'Mm').value,1)+' мм';
   if(test){
    const manual=$('stairMode').value!=='mm',local=$('stairMode').value==='local';
    $('stairLocal').hidden=!local;
    $('stairRaw').hidden=local;
    const ref=+$('stairRef').value;
    $('stairRefText').textContent=fmt(ref,1)+' мм';
    $('stairPrediction').textContent='Расчётный размах в корректируемых точках при выбранном уровне ≈ '+fmt(ref*+$('stairLevel').value/8.5)+' мм. Оценка предполагает линейный отклик.';
    $('stairManual').hidden=!manual;
    $('stairTravelLabel').hidden=manual;
    $('stairCalibration').hidden=manual;
    $('stairLevelText').textContent=fmt(+$('stairLevel').value,1)+' %';
   }
   let s;
   try{s=readPlan(id);}catch(err){$(id+'Read').textContent=err.message;$(id+'Wav').disabled=true;return;}
   $(id+'Wav').disabled=test&&$('stairMode').disabled;
   showStep(id,s,test&&$('stairMode').disabled?$('stairProgress').value:0);
   if(test)$(id+'Table').innerHTML='<table style="width:100%;text-align:center"><thead><tr><th>с</th><th>Гц</th><th>X, %</th><th>Y, %</th></tr></thead><tbody>'+s.points.map(({hz,gain},i)=>`<tr><td>${10*i}–${10*i+10}</td><td>${hz}</td><td>${fmt(100*gain[0],3)}</td><td>${fmt(100*gain[1],3)}</td></tr>`).join('')+'</tbody></table>';
   if(e)change(id,s);
  };
  box.addEventListener('input',update);
  $(id+'Wav').onclick=()=>save(readPlan(id));
  update();
 }
}
export function readPlan(id){
 if(id==='flat'&&!$('flatHz').validity.valid)throw Error('Выберите 5–120 Гц с шагом 0,1 Гц.');
 if(id==='stair'&&$('stairMode').value==='local')return correctedSteps($('stairAxis').value,+$('stairLevel').value,+$('stairRef').value);
 if(id==='stair'&&$('stairMode').value==='level')return plan(true,0,null,$('stairAxis').value,+$('stairLevel').value);
 return plan(id==='stair',+$('flatHz').value,+$(id+'Mm').value,$(id+'Axis').value);
}
export function showStep(id,s,seconds){
 const i=s.mode==='steps'?Math.min(11,Math.floor(seconds/10)):0;
 const {hz,gain}=s.points[i];
 $(id+'Read').textContent=(s.mode==='steps'?'Шаг '+(i+1)+'/12 · ':'')+hz+' Гц · X '+fmt(gain[0]*100,3)+' % · Y '+fmt(gain[1]*100,3)+' %';
 $(id+'Progress').value=seconds;
}
export function lockTest(on){
 for(const el of $('stair').querySelectorAll('input,select,button'))el.disabled=on&&!['stairLevel','stairRef'].includes(el.id);
}
