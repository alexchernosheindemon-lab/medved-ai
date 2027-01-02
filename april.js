// Fictional offers only. No storage beyond the opt-out, no message text or network access.
const offers=[
  ['Мёд без пчёл','Весь вкус. Ни одного «ж-ж-ж».','Мёд достался Медведю. Тебе — банка!','honey'],
  ['Берлога Плюс','Семь месяцев сна без рекламы.','Пробный период закончился, пока ты спал.','moon'],
  ['Голубь Экспресс','Доставим даже «ой, не туда».','Голубь прочитал. Теперь тоже ждёт ответ.','mail'],
  ['Молния в банке','Ускоряет всё, кроме понедельника.','Молния ушла раньше, чем ты нажал.','bolt'],
  ['Орешки для мозга','Две мысли по цене одной.','Первую мысль забрала белка. Вторую тоже.','nut'],
  ['Нюхательная система','Ищем по запаху. Даже без сети.','Нашли мёд. Снова.','honey'],
  ['Карандаши с ГДЗ','Решают сами. Почерк твой.','Карандаш просит показать условие.','pencil'],
  ['Караоке в берлоге','Спой так, чтобы проснулся лес.','Лес проснулся и вызвал дятла.','note'],
  ['Краска «Хамелеон»','Угадывает твой любимый цвет.','Цвет угадан! Доказательства слились с фоном.','paint'],
  ['Копирка 2.0','Копирка 2.0. Копирка 2.0.','Скопировано! Скопировано!','pencil'],
  ['Дятел FM','Сто ударов в минуту. Всё хиты.','Альбом скачался прямо на пенёк.','note'],
  ['Почта улиток','Ответим ещё до следующей весны.','Улитка уже на полпути к конверту.','mail'],
  ['Лесная газета','Вчерашние новости уже завтра!','Сенсация! Медведь снова съел весь мёд.','mail'],
  ['Сон в рассрочку','Поспи сейчас. Зевай потом.','Первый зевок за наш счёт.','moon'],
  ['Лапки напрокат','Печатают сами. Иногда по делу.','Лапки заняты. Держат банку мёда.','honey'],
  ['Ореховое облако','Храни запас на зиму в дупле.','Пароль от дупла вспомнит только белка.','nut'],
  ['Невидимая камера','Снимай то, чего никто не видел.','Фото уже здесь. Ты его не видишь?','paint'],
  ['Стоп-кран для мыслей','Нажми, пока не придумал лишнего.','Мысли остановились. Как теперь запустить?','bolt'],
  ['Эхо Премиум','Ещё раз. Ещё раз. Ещё раз.','Вам ответят дважды. Дважды.','note'],
  ['Курсы по спячке','Первый урок можно проспать.','Поздравляем, зачёт автоматом!','moon']
];
const palette={honey:'#ffdb84',moon:'#d7cbff',mail:'#92e4fa',bolt:'#ffad92',nut:'#b2eac2',pencil:'#ffcd9d',note:'#f7badf',paint:'#a8eada'};
const icons={
 honey:'<path fill="#ff990d" d="M18 20Q3 29 11 51Q14 59 32 59T53 51Q61 29 46 20Z"/><path fill="#fff0b4" d="M12 30Q6 45 13 51H51Q58 37 52 30Z"/><path fill="#f96" d="M16 10H48V21H16Z"/><path fill="#ffce33" d="M16 19H48L53 28Q48 36 43 28V38Q38 46 34 38V27Q29 35 24 28Q15 36 11 28Z"/><path fill="#ef6652" stroke="none" d="M28 51Q14 39 24 39L28 42Q32 35 36 41Q38 44 28 51"/>',
 moon:'<path fill="#ffcf4e" d="M44 8A26 26 0 1 0 57 43Q18 49 44 8Z"/><path fill="#fff" d="M48 9L51 19L61 22L51 25L48 35L45 25L35 22L45 19Z"/><path d="M15 35Q19 41 23 35" fill="none"/>',
 mail:'<rect x="6" y="14" width="52" height="38" rx="5" fill="#fff7df"/><path fill="none" d="M7 50L29 31H36L57 50M7 16L32 36L57 16"/><circle fill="#fc786c" cx="32" cy="35" r="8"/>',
 bolt:'<path fill="#ffed62" d="M36 3L8 36H27L23 61L57 25H37L47 3Z"/>',
 nut:'<path fill="#b86b38" d="M10 28Q11 51 31 59Q53 52 54 28Z"/><path fill="#ffcb71" d="M8 30Q3 14 29 12L33 4L38 6L35 12Q60 13 56 30Z"/><path fill="none" stroke="#ffe7a3" d="M18 36L23 45"/>',
 pencil:'<path fill="#ffd03e" d="M21 7H43V45L32 60L21 45Z"/><path fill="#ff879a" d="M21 7H43V18H21Z"/><path fill="#ffedbd" d="M21 45L32 60L43 45Z"/><path d="M32 18V45"/>',
 note:'<path fill="#6351bf" d="M18 42V15L53 6V44C53 56 30 58 32 45Q33 36 46 37V20L25 26V49C23 61 2 62 5 49Q6 41 18 42Z"/>',
 paint:'<path fill="#fff3ca" d="M32 5C-4 5 -3 58 29 58C46 58 23 37 44 40C71 45 62 5 32 5Z"/><circle cx="17" cy="32" r="5" fill="#f75d62"/><circle cx="27" cy="18" r="5" fill="#ffd539"/><circle cx="44" cy="22" r="5" fill="#719aff"/>'
};
const targets={startBtn:1,sendBtn:2,modeFast:3,modeThink:4,searchBtn:5,hwBtn:6,micBtn:7,landingTheme:8,chatTheme:8,landingMusic:10,supportBtn:11,newsBtn:12,input:14,burger:15,fileInput:16,stopBtn:17,ttsBtn:18,persona:19};
function bindApril(){
  const key='medvedAprilJokes', toggles=document.querySelectorAll('[data-jokes]');
  let enabled=false,index=0,claimed=false,serial=0;
  try{enabled=localStorage.getItem(key)==='on';}catch{}
  const slots=[...document.querySelectorAll('.forest-ad')];
  for(const slot of slots){
    slot.innerHTML='<button type="button" class="forest-offer"><span class="forest-icon" aria-hidden="true"></span><span class="forest-copy"><small></small><strong></strong><span></span></span><b></b></button><button type="button" aria-label="Отключить шуточную рекламу" class="forest-close" title="Отключить шуточную рекламу">×</button>';
    slot.querySelector('.forest-offer').onclick=()=>{if(claimed)next();else{claimed=true;paint();}};
    slot.querySelector('.forest-close').onclick=()=>setEnabled(false);
  }
  function paint(){
    const [name,line,punch,art]=offers[index];
    for(const slot of slots){
      slot.hidden=!enabled;
      if(!enabled)continue;
      slot.style.setProperty('--paper',palette[art]);
      slot.querySelector('.forest-icon').innerHTML='<svg viewBox="0 0 64 64" stroke="#38253d" stroke-linejoin="round" stroke-linecap="round" stroke-width="3.2">'+icons[art]+'</svg>';
      slot.querySelector('small').textContent=claimed?'1 апреля • Попался!':'Шуточная реклама · жми';
      slot.querySelector('strong').textContent=name;
      slot.querySelector('.forest-copy span').textContent=claimed?punch:line;
      slot.querySelector('b').textContent=claimed?'Ещё →':'Забрать →';
      if(slot.getClientRects().length&&document.body.dataset.motion==='on')
        slot.querySelector('.forest-icon').animate?.([{transform:'rotate(-22deg) scale(.7)'},{transform:'rotate(7deg) scale(1.08)'},{transform:'rotate(-9deg)'}],{duration:360});
    }
    for(const btn of toggles){
      btn.setAttribute('aria-pressed',String(enabled));
      btn.textContent='🎪 Шуточная реклама · '+(enabled?'вкл.':'выкл.');
    }
  }
  function setEnabled(value){
    enabled=value;claimed=false;
    try{localStorage.setItem(key,enabled?'on':'off');}catch{}
    paint();
    if(!enabled)toast('Реклама ушла в спячку. Вернуть её можно в меню или новостях.');
    if(stick)scrollDown();
  }
  function next(preferred){
    if(!enabled)return;
    let choice=preferred??((serial++*7+3)%offers.length);
    if(choice===index)choice=(index+1)%offers.length;
    index=choice;claimed=false;paint();
  }
  for(const btn of toggles)btn.onclick=()=>setEnabled(!enabled);
  document.addEventListener('click',e=>{
    if(!enabled||e.target.closest('.forest-ad,[data-jokes],select,option,input,video,label'))return;
    const el=e.target.closest('button,a,summary,.chat-item,textarea,.card,.mascot');
    if(!el||el.id==='sendBtn'||el.matches('.w-card'))return;
    const id=el.matches('.copy-code')||el.matches('.act:not(.regen)')?9:el.matches('.regen')?18:targets[el.id];
    queueMicrotask(()=>next(id));
  },true);
  document.addEventListener('change',e=>{
    if(e.target.id==='replyMode')next(e.target.value==='think'?4:3);else if(e.target.matches('input,select'))next(targets[e.target.id]);
  });
  document.addEventListener('medved-send',()=>next(2));
  paint();
}
bindApril();
