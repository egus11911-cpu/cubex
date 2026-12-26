/* 화면: 테마 색 입히기, 설정과 게임 방법 창, 설정 값, 큐브가 놓일 자리 계산. 게임 규칙은 모른다. */
(function(){
  'use strict';
  if(!CUBEX.stage) return;
  const { $, clamp, mix, rgba, toRgb, inSpareTime } = CUBEX.util;
  const { saved, save, stage, scenery, sound, themes, themeOrder } = CUBEX;
  const body = document.body, style = document.documentElement.style;

  const on = { theme(){}, open(){}, close(){}, cleared(){} };   // 게임이 채운다

  // ---------- 테마 색 ----------
  const light = hex => { const [r, g, b] = toRgb(hex).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  // 글자로 쓰기에 흐린 색이면 읽힐 때까지 글자색 쪽으로 조금씩 옮긴다
  const legible = (color, ink, backs) => { let c = color; for(let t = .05; t < 1 && backs.some(b => contrast(c, b) < 4.8); t += .05) c = mix(color, ink, t); return c; };
  let night = false;
  const themeNow = () => themes[saved.theme] || themes.paper;

  function dress(isNight){
    night = isNight;
    const p = night ? themeNow().night : themeNow().day;
    const dark = mix(p.ink, '#000000', night ? .92 : .35);
    const vars = {
      sky: p.sky[0], ink: p.ink, sub: p.sub, accent: p.accent, surface: p.surface, link: legible(p.accent, p.ink, [p.sky[1], p.surface]),
      'on-accent': contrast(p.accent, '#ffffff') >= 4.3 ? '#ffffff' : mix(p.accent, '#000000', .84),
      line: rgba(p.ink, night ? .16 : .13), tint: rgba(p.ink, night ? .09 : .06), track: rgba(p.ink, night ? .24 : .18),
      shade: rgba(dark, night ? .5 : .16)
    };
    for(const k in vars) style.setProperty('--' + k, vars[k]);
    body.classList.toggle('night', night);
    document.querySelector('meta[name=theme-color]').content = p.sky[0];
    drawCards();
  }

  // ---------- 테마 고르기 ----------
  const cards = themeOrder.map(name => {
    const label = document.createElement('label');
    label.className = 'theme-card';
    label.innerHTML = `<input type="radio" name="theme" value="${name}"><canvas></canvas><span>${themes[name].name}</span>`;
    $('theme-grid').appendChild(label);
    const input = label.querySelector('input');
    input.checked = themeNow() === themes[name];
    input.addEventListener('change', () => { saved.theme = name; save(); on.theme(); });
    return { name, canvas: label.querySelector('canvas'), drawn: '' };
  });
  // 배경과 큐브를 작게 그린 미리보기. 설정을 처음 열 때, 그리고 낮과 밤이 바뀌었을 때만 틈틈이 한 장씩 그린다
  function drawCards(){
    if(sheet !== 'settings') return;
    const { clientWidth: w, clientHeight: h } = cards[0].canvas, key = `${night} ${w} ${h}`;
    if(!w || cards.every(card => card.drawn === key)) return;
    cards.forEach(card => { card.drawn = key; });
    inSpareTime(function*(){
      for(const { name, canvas } of cards){
        const theme = themes[name], size = h * .46, x = w * .5, y = h * .54;
        yield* CUBEX.backdrop.brush(canvas, w, h, Math.min(window.devicePixelRatio || 1, 2), theme, night, { x, y: y - h * .06, size: size * 1.35 }, true);
        const cube = new CUBEX.MiniCube(theme.cube);
        cube.turning = { axis: 'y', layer: 1, angle: -.42 };
        cube.draw(canvas.getContext('2d'), x, y, size);
        yield;
      }
      for(const name of themeOrder){ stage.warm(themes[name]); yield; }     // 고르는 즉시 갈아입도록 큐브도 준비해 둔다
    });
  }

  // ---------- 창 (설정, 게임 방법) ----------
  let sheet = null, opener = null;
  const sheetOf = name => $(name + '-sheet');
  const sideways = () => window.innerWidth >= 900 || window.innerHeight <= 520;   // 오른쪽에 뜰지, 아래에서 올라올지 (css와 같은 기준)
  // 넓은 화면의 놀이 모드에서는 게임 방법을 옆에 띄워 둔 채로 큐브를 돌리며 따라 할 수 있다
  const beside = () => sheet === 'guide' && !night && window.innerWidth >= 900 && window.innerHeight > 520;

  function open(name){
    if(sheet === name){ close(); return; }
    if(sheet) hide(sheet);
    else { opener = document.activeElement; on.open(); }
    sheet = name;
    body.dataset.sheet = name;
    const el = sheetOf(name);
    clearTimeout(naps[name]);
    el.classList.remove('asleep');
    el.style.transform = '';
    el.classList.add('open');
    if(name === 'settings') el.querySelector('.sheet-body').scrollTop = 0;   // 게임 방법은 읽던 자리를 그대로 둔다
    el.querySelector('h2').focus({ preventScroll: true });
    drawCards();
    if(name === 'guide') CUBEX.guide.show(true);
    layout(true);
  }
  const naps = {};
  function hide(name){
    sheetOf(name).classList.remove('open');
    naps[name] = setTimeout(() => sheetOf(name).classList.add('asleep'), 480);   // 다 내려간 다음에
    if(name === 'guide') CUBEX.guide.show(false);
  }
  function close(){
    if(!sheet) return;
    hide(sheet);
    sheet = null;
    delete body.dataset.sheet;
    if(opener && opener !== body) opener.focus({ preventScroll: true });
    layout(true);
    on.close();
  }
  function closeWithSound(){ if(sheet){ sound.sfx('close'); close(); } }
  $('scrim').addEventListener('click', closeWithSound);
  document.querySelectorAll('.sheet').forEach(el => {
    el.querySelector('.close').addEventListener('click', closeWithSound);
    // 아래에서 올라온 창은 머리를 잡아 끌어내려 닫을 수 있다
    const head = el.querySelector('header');
    let from = null, by = 0;
    head.addEventListener('pointerdown', e => { if(!sideways() && !e.target.closest('button')){ from = e.clientY; by = 0; head.setPointerCapture(e.pointerId); el.style.transition = 'none'; } });
    head.addEventListener('pointermove', e => { if(from !== null){ by = Math.max(0, e.clientY - from); el.style.transform = `translateY(${by}px)`; } });
    const drop = () => { if(from === null) return; from = null; el.style.transition = ''; if(by > 80){ el.style.transform = ''; closeWithSound(); } else el.style.transform = ''; };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);
  });

  // ---------- 설정 값 ----------
  function toggle(id, read, write){
    const input = $(id);
    input.checked = read();
    input.addEventListener('change', () => { write(input.checked); save(); sound.sfx(input.checked ? 'on' : 'off'); });
  }
  const showHide = () => { body.classList.toggle('hide-moves', !saved.showMoves); body.classList.toggle('hide-timer', !saved.showTimer); layout(true); };
  toggle('toggle-moves', () => saved.showMoves, v => { saved.showMoves = v; showHide(); });
  toggle('toggle-timer', () => saved.showTimer, v => { saved.showTimer = v; showHide(); });
  toggle('toggle-haptic', () => saved.haptic, v => { saved.haptic = v; if(v) buzz(18); });
  $('haptic-row').hidden = !(navigator.vibrate && window.matchMedia('(pointer: coarse)').matches);
  function buzz(ms){ if(saved.haptic && navigator.vibrate) try{ navigator.vibrate(ms); }catch(e){ /* 진동이 막혀 있으면 넘어간다 */ } }

  function setMuted(muted){
    saved.muted = muted;
    save();
    sound.refresh();
    showSound();
  }
  function showSound(){
    $('toggle-sound').checked = !saved.muted;
    $('sound-btn').setAttribute('aria-pressed', saved.muted);
    $('sound-btn').setAttribute('aria-label', saved.muted ? '소리 켜기' : '소리 끄기');
    $('sound-btn').title = (saved.muted ? '소리 켜기' : '소리 끄기') + ' (M)';
    body.classList.toggle('muted', saved.muted);
  }
  $('toggle-sound').addEventListener('change', e => { setMuted(!e.target.checked); sound.sfx('on'); });
  $('sound-btn').addEventListener('click', () => { setMuted(!saved.muted); sound.sfx('on'); });

  function slider(id, key, sample){
    const input = $(id), out = document.querySelector(`output[for=${id}]`);
    let last = 0;
    const draw = () => { input.style.setProperty('--at', input.value + '%'); out.textContent = input.value; };
    input.value = saved[key];
    draw();
    input.addEventListener('input', () => {
      saved[key] = +input.value;
      draw();
      if(saved.muted && saved[key] > 0) setMuted(false); else sound.refresh();   // 크기를 올리면 소리도 켠다
      if(sample && performance.now() - last > 130){ last = performance.now(); sound.sfx('sample'); }
    });
    input.addEventListener('change', save);
  }
  slider('music-range', 'music');
  slider('sfx-range', 'sfx', true);

  // 최고 기록 지우기는 한 번 더 눌러야 지워진다
  let asking = 0;
  const calmDown = () => { clearTimeout(asking); asking = 0; $('record-clear').textContent = '지우기'; $('record-clear').classList.remove('sure'); };
  $('record-clear').addEventListener('click', () => {
    if(!asking){ $('record-clear').textContent = '정말 지울까요?'; $('record-clear').classList.add('sure'); asking = setTimeout(calmDown, 3500); sound.sfx('tap'); return; }
    calmDown();
    saved.best = null; saved.recent = []; save();
    sound.sfx('off');
    showRecord();
    on.cleared();
  });
  function showRecord(){
    $('record-row').hidden = saved.best === null;
    $('record-value').textContent = saved.best === null ? '' : clockText(saved.best);
  }

  // 0.1초 단위로 내림한다 (반올림하면 59.97초가 "00:60.0"으로 보인다)
  function clockText(ms){
    const tenths = Math.floor(ms / 100), m = Math.floor(tenths / 600), s = (tenths % 600) / 10;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  }

  // ---------- 한 줄 안내 ----------
  let act = null;
  function hint(text, label, action){
    $('hint').classList.toggle('empty', !text);
    if(text) $('hint').firstElementChild.textContent = text;
    act = action || null;
    $('hint-action').hidden = !label;
    if(label) $('hint-action').textContent = label;
  }
  $('hint-action').addEventListener('click', () => { if(act){ const go = act; act = null; go(); } });

  // ---------- 자리 잡기 ----------
  // 글자와 버튼은 CSS가 놓고, 남는 자리(#slot)를 재서 큐브를 그 안에 맞춘다. transform을 뺀 자리로 재므로
  // 움직이는 도중에도 값이 흔들리지 않는다. 창이나 결과가 떠 있으면 가려지지 않는 곳으로 큐브를 옮긴다.
  const slot = $('slot'), EDGE = 44;                       // EDGE: 양옆 기울이기 선의 폭
  const boxOf = el => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  let result = false;

  function layout(smooth){
    const W = window.innerWidth, H = window.innerHeight, short = H <= 520;
    if(!W || !H) return;
    const s = boxOf(slot), modes = boxOf($('mode-toggle'));
    const base = { x: s.x + s.w / 2, y: s.y + s.h / 2, size: Math.min(W - EDGE * 2, s.w, s.h * .90, Math.max(620, H * .58)) };
    if(short){                                             // 가로로 눕힌 휴대폰: 글자, 선, 큐브, 선, 버튼이 나란히 놓인다
      const text = boxOf($('console')), left = text.x + 8 + $('timer-value').offsetWidth, right = $('controls').offsetLeft;
      base.size = Math.min(s.w * .96, s.h * .78, 2 * (Math.min(base.x - left, right - base.x) - EDGE - 6));
      style.setProperty('--hud', base.x - base.size / 2 - EDGE - 8 - text.x + 'px');
    }
    base.size = Math.max(90, base.size);
    let spot = base, shift = 0;

    if(sheet && sideways()){                               // 오른쪽 창: 가려지는 만큼만 왼쪽으로 비킨다
      const free = W - sheetOf(sheet).offsetWidth - 24;
      shift = clamp(base.x + base.size / 2 + (short ? 16 : 56) - free, 0, Math.max(0, base.x - free / 2));
      spot = Object.assign({}, base, { x: base.x - shift });
      if(short) spot.size = Math.min(spot.size, free * .86);
    } else if(sheet && 'preview' in sheetOf(sheet).dataset){ // 아래 창: 위에 남은 자리로 올라간다
      const top = 60, bottom = H - sheetOf(sheet).offsetHeight, room = bottom - top;
      spot = { x: W / 2, y: top + room / 2, size: Math.max(80, Math.min(W * .62, room * .74)) };
    } else if(result){
      const card = boxOf($('win-overlay').firstElementChild);
      if(short) spot = { x: card.x / 2, y: H / 2, size: Math.min(H * .54, card.x * .6) };
      else { const top = modes.y + modes.h, room = card.y - top; spot = { x: W / 2, y: top + room / 2, size: Math.max(96, Math.min(W * .6, room * .68, 340)) }; }
    }
    body.classList.toggle('beside', beside());
    style.setProperty('--shift', -shift + 'px');
    style.setProperty('--cx', base.x + 'px');
    style.setProperty('--cy', base.y + 'px');
    style.setProperty('--half', base.size / 2 + 'px');
    scenery.rest(!!sheet && !sideways() && !('preview' in sheetOf(sheet).dataset));   // 창이 화면을 덮으면 배경의 움직임도 쉰다
    stage.resize(W, H);
    stage.setSpot(spot, smooth);
    scenery.resize(W, H, base);
    underline();
    drawCards();
  }
  // 고른 모드 아래로 밑줄을 옮긴다
  function underline(){
    const b = document.querySelector('.mode-btn.active');
    document.querySelector('.mode-line').style.transform = `translateX(${b.offsetLeft + 12}px) scaleX(${(b.offsetWidth - 24) / 100})`;
  }
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(() => layout(false));

  function showResult(shown){
    result = shown;
    body.classList.toggle('won', shown);
    $('win-overlay').classList.toggle('show', shown);
    layout(true);
  }

  showSound();
  showRecord();
  body.classList.toggle('hide-moves', !saved.showMoves);
  body.classList.toggle('hide-timer', !saved.showTimer);

  CUBEX.ui = {
    on, dress, open, close, closeWithSound, setMuted, buzz, hint, clockText, contrast, layout, showResult, showRecord, themeNow,
    get sheet(){ return sheet; }, get blocking(){ return !!sheet && !beside(); }, get night(){ return night; }
  };

  // 창 크기, 화면 방향, 글자 크기 변화까지 모두 여기서 감지한다
  new ResizeObserver(() => layout(false)).observe(slot);
  window.addEventListener('resize', () => layout(false));
})();
