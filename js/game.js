/* 게임 진행: 두 모드, 시간과 횟수, 섞기와 되돌리기, 일시정지, 이어하기, 완성. */
(function(){
  'use strict';
  if(!CUBEX.stage) return;
  const { $, clamp, calmMotion } = CUBEX.util;
  const { saved, save, stage, scenery, sound, controls, ui } = CUBEX;
  const body = document.body;

  const MOVE_DURATION = 80;       // 되돌리기 한 번에 걸리는 시간(ms)
  const SCRAMBLE_DURATION = 40;   // 섞을 때 한 번 돌리는 시간
  const SCRAMBLE_MOVES = 22;

  let mode = 'play';              // 'play' | 'timeattack'
  let started = false;            // 처음 큐브가 준비되기 전까지는 조작을 막아 둔다
  let scrambling = false;
  let paused = false;             // 타임어택 일시정지
  let solved = false;             // 이번 판을 다 맞춘 상태
  let moves = 0, history = [];
  let previous = null;            // 새로 섞거나 초기화하기 전에 맞추던 큐브
  const TA = () => mode === 'timeattack';
  const finished = () => TA() && solved;
  const canPlay = () => started && stage.ready && !scrambling && !paused && !ui.blocking && !finished();

  // ---------- 시계 ----------
  const clock = {
    elapsed: 0, running: false, from: 0, timer: 0, held: false,
    start(){
      if(this.running) return;
      this.running = true;
      this.from = performance.now() - this.elapsed;
      this.timer = setInterval(() => this.tick(), 100);
    },
    stop(){
      if(!this.running) return;
      this.tick();                // 마지막 표시 이후 흐른 시간까지 정확히 기록한다
      this.running = false;
      clearInterval(this.timer);
    },
    set(ms){ this.stop(); this.elapsed = ms; this.held = false; this.show(); },
    tick(){ this.elapsed = performance.now() - this.from; this.show(); },
    show(){
      $('timer-value').textContent = ui.clockText(this.elapsed);
      if(saved.best) $('pace').firstElementChild.style.transform = `scaleX(${clamp(this.elapsed / saved.best, 0, 1)})`;
      $('pace').classList.toggle('over', !!saved.best && this.elapsed > saved.best);
    },
    // 창을 열거나 다른 앱으로 가 있는 동안에는 시간이 흐르지 않는다
    hold(){ if(this.running){ this.stop(); this.held = true; } },
    release(){ if(this.held){ this.held = false; this.start(); } }
  };

  // ---------- 표시 ----------
  function show(){
    $('moves-value').textContent = String(moves);
    $('undo-btn').disabled = !moves || scrambling || paused || finished();
    $('scramble-btn').disabled = scrambling;
    $('reset-btn').disabled = scrambling;
    $('pause-btn').disabled = scrambling || finished();
    $('pause-btn').querySelector('span').textContent = paused ? '계속하기' : '일시정지';
    body.classList.toggle('paused', paused);
  }
  function showBest(){
    $('best-value').textContent = saved.best === null ? '--:--.-' : ui.clockText(saved.best);
    body.classList.toggle('no-best', saved.best === null);
    clock.show();
  }

  // ---------- 하던 큐브 저장 ----------
  // 돌린 순서는 한 번에 한 글자씩 적는다: 축 3 × 층 3 × 방향 2 = 18가지
  const encode = list => list.slice(-400).map(m => String.fromCharCode(97 + 'xyz'.indexOf(m.axis) * 6 + (m.layer + 1) * 2 + (m.dir > 0 ? 1 : 0))).join('');
  const decode = text => [...text].map(c => { const n = c.charCodeAt(0) - 97; return { axis: 'xyz'[Math.floor(n / 6)], layer: Math.floor(n % 6 / 2) - 1, dir: n % 2 ? 1 : -1 }; });
  const snapshot = () => ({ cube: stage.model.toString(), view: stage.getView(), moves, time: Math.round(clock.elapsed), history: encode(history) });

  function keep(){
    if(TA() || scrambling || !started) return;
    if(clock.running) clock.tick();
    saved.play = moves && !solved ? snapshot() : null;
    save();
  }
  function restore(s, text, smooth){
    if(!s || typeof s.cube !== 'string' || !(s.moves > 0) || !(s.time >= 0) || !/^[a-r]*$/.test(s.history || '') || !stage.model.load(s.cube)) return false;
    if(stage.model.isSolved()) return false;
    stage.setView(String(s.view));
    stage.placeAll(smooth);
    history = decode(s.history || '');
    moves = Math.max(Math.floor(s.moves), history.length);
    clock.set(s.time);
    started = true;
    show();
    keep();
    ui.hint(text);
    return true;
  }

  // ---------- 한 판 ----------
  // 진행 중이던 끌기와 회전, 연출을 정리하고 새 판의 상태로 되돌린다
  let confetti = null, reveal = 0;
  function clearRound(){
    controls.cancel();
    stage.finishTurn();
    stage.endShow();
    stage.endShimmer();
    if(confetti){ confetti(); confetti = null; }
    clearTimeout(reveal);
    ui.showResult(false);
    if(paused){ paused = false; stage.setLook('rest', true); sound.muffle(false); $('menu-overlay').classList.remove('show'); }
    solved = false;
    moves = 0; history = [];
    clock.set(0);
    show();
  }

  function moved(axis, layer, dir, touch){
    solved = false;               // 완성한 뒤에도 계속 돌리면 '완성'을 풀고 시계를 이어간다
    history.push({ axis, layer, dir });
    moves++;
    previous = null;
    if(touch) ui.buzz(7);
    ui.hint('');
    if(TA() && !clock.elapsed) sound.music('rush', { onBeat: true });   // 첫 층을 돌리는 순간 음악도 달리기 시작한다
    clock.start();
    show();
    check();
    keep();
  }

  function check(){
    if(!stage.model.isSolved()) return;
    solved = true;
    clock.stop();
    show();
    if(TA()) win(); else quietWin();
  }

  // 놀이 모드에서는 축하 창을 띄우지 않는다. 조용히 시계가 멈추고, 빛이 큐브를 한 번 훑고 지나간다
  function quietWin(){
    ui.hint('다 맞췄어요');
    sound.sting('done', true);
    if(!calmMotion()) stage.shimmer();
  }

  function win(){
    const time = clock.elapsed, before = saved.best, record = before === null || time < before;
    if(record) saved.best = time;
    saved.recent = [time, ...saved.recent].slice(0, 5);
    save();
    showBest(); ui.showRecord();
    sound.music(null, { fade: .15 });
    sound.sting('clear');
    if(record && before !== null) setTimeout(() => { if(finished()) sound.sfx('record'); }, 1500);

    const seconds = ms => (Math.floor(ms / 100) / 10).toFixed(1), list = saved.recent;
    $('win-time').textContent = ui.clockText(time);
    $('win-moves').textContent = String(moves);
    $('win-best').textContent = ui.clockText(saved.best);
    $('win-average').textContent = ui.clockText(list.reduce((a, b) => a + b, 0) / list.length);
    $('win-average-box').hidden = list.length < 2;
    $('win-badge').classList.toggle('show', record);
    $('win-sub').textContent = before === null ? '첫 기록이에요' : record ? `지난 최고 기록보다 ${seconds(before - time)}초 빨라요` : time === before ? '최고 기록과 똑같아요' : `최고 기록과 ${seconds(time - before)}초 차이예요`;

    // 큐브가 한 바퀴 돌며 여섯 면을 보여준 다음 결과가 나온다
    ui.hint('');
    const card = () => { if(finished()){ ui.showResult(true); $('win-again-btn').focus({ preventScroll: true }); } };
    if(calmMotion()){ card(); return; }
    confetti = scenery.celebrate(ui.themeNow().cube.colors, stage.spot);
    stage.showOff(1700);
    reveal = setTimeout(card, 1150);
  }

  let round = 0;                  // 섞는 도중에 다른 큐브로 바뀌면 남은 섞기를 그만둔다
  async function scrambleCube(){
    if(scrambling) return;
    const before = !TA() && moves && !solved ? snapshot() : null;
    clearRound();
    const mine = ++round;
    scrambling = true;
    started = true;
    ui.hint('');
    show();
    sound.music(TA() ? 'wait' : 'calm');

    const axes = ['x', 'y', 'z'], layers = [-1, 0, 1];
    let lastAxis = null, lastLayer = null;
    for(let i = 0; i < SCRAMBLE_MOVES; i++){
      let axis, layer;
      do{
        axis = axes[Math.floor(Math.random() * 3)];
        layer = layers[Math.floor(Math.random() * 3)];
      } while(axis === lastAxis && layer === lastLayer);
      lastAxis = axis; lastLayer = layer;
      const dir = Math.random() < 0.5 ? 1 : -1;
      if(i % 2 === 0) sound.sfx('scramble', { step: i / SCRAMBLE_MOVES, pan: stage.panOf(axis, layer) });
      stage.beginTurn(axis, layer, true);
      await new Promise(done => stage.settleTurn(dir, SCRAMBLE_DURATION, done));
      if(mine !== round) return;
    }

    scrambling = false;
    show();
    keep();
    offerBack(before, TA() ? '첫 층을 돌리면 시간이 시작돼요' : before ? '새로 섞었어요' : '큐브를 밀면 층이, 바깥을 밀면 시점이 돌아요');
  }

  // 맞추던 큐브를 실수로 날렸을 때 한 번에 돌아갈 수 있게 한다
  function offerBack(before, text){
    previous = before;
    if(!before){ ui.hint(text); return; }
    ui.hint(text, '하던 큐브로 돌아가기', () => {
      if(!previous || scrambling || TA()) return;
      const s = previous;
      previous = null;
      clearRound();
      restore(s, '하던 큐브로 돌아왔어요', true);
      sound.sfx('undo');
    });
  }

  function resetCube(){
    if(scrambling || TA()) return;
    const before = moves && !solved ? snapshot() : null;
    clearRound();
    stage.model.reset();
    stage.placeAll(true);
    sound.sfx('undo');
    keep();
    offerBack(before, '다 맞춰진 큐브예요');
  }

  function undoMove(){
    if(!canPlay() || controls.turning) return;
    stage.finishTurn();           // 연달아 눌러도 하나도 놓치지 않는다
    if(finished() || !history.length){ show(); return; }
    const last = history.pop();
    moves--;
    show();
    ui.hint('');
    sound.sfx('undo', { pan: stage.panOf(last.axis, last.layer) });
    stage.beginTurn(last.axis, last.layer);
    stage.settleTurn(-last.dir, MOVE_DURATION, () => {
      solved = false;
      if(!paused && !ui.blocking) clock.start(); else clock.held = !TA();
      check();
      keep();
    });
  }

  // ---------- 일시정지 (타임어택) ----------
  // 멈춘 동안 답을 궁리하지 못하도록 큐브의 색을 가린다. 아직 첫 층을 돌리기 전이면 가리지 않는다.
  let resume = false;
  function pause(){
    if(!TA() || paused || scrambling || !started) return;
    controls.cancel();
    stage.finishTurn();
    if(solved) return;
    paused = true;
    resume = clock.running;
    clock.stop();
    if(resume) stage.setLook('mask');
    $('menu-overlay').classList.add('show');
    $('menu-primary-btn').focus({ preventScroll: true });
    sound.sfx('pause');
    sound.muffle(true);
    show();
  }
  function goOn(){
    if(!paused) return;
    paused = false;
    stage.setLook('rest');
    $('menu-overlay').classList.remove('show');
    sound.sfx('resume');
    sound.muffle(false);
    show();
    if(resume) clock.start();
  }
  const togglePause = () => paused ? goOn() : pause();

  // 다른 탭이나 앱으로 가면 저절로 멈춘다
  document.addEventListener('visibilitychange', () => {
    if(document.hidden){
      if(TA()){ if(clock.running) pause(); } else { clock.hold(); keep(); }
    } else if(!TA() && !ui.sheet) clock.release();
  });
  window.addEventListener('pagehide', keep);

  ui.on.open = () => { controls.cancel(); if(TA()){ if(clock.running) pause(); } else clock.hold(); sound.muffle(false); };
  ui.on.close = () => { if(TA()) sound.muffle(paused); else clock.release(); };
  ui.on.cleared = showBest;

  // ---------- 모드와 테마 ----------
  function applyTheme(instant){
    const theme = ui.themeNow(), night = TA();
    sound.setMaterial(theme.sound);
    ui.dress(night);
    ui.layout(!instant);          // 큐브 자리를 먼저 정해야 배경을 두 번 그리지 않는다
    stage.setSkin(theme, night, instant);
    scenery.show(theme, night, instant);
  }
  ui.on.theme = () => { applyTheme(false); sound.sfx('theme'); };

  function setMode(next){
    if(next === mode) return;     // 이미 고른 모드를 눌러도 진행 중인 판을 날리지 않는다
    ui.close();
    keep();
    round++;
    clearRound();
    scrambling = false;
    previous = null;
    mode = next;
    body.classList.toggle('mode-timeattack', TA());
    body.classList.toggle('mode-play', !TA());
    for(const [id, on] of [['mode-play-btn', !TA()], ['mode-timeattack-btn', TA()]]){ $(id).classList.toggle('active', on); $(id).setAttribute('aria-pressed', on); }
    $('scramble-btn').querySelector('span').textContent = TA() ? '새로 섞기' : '섞기';
    applyTheme(false);
    sound.sfx('on');
    if(!TA() && restore(saved.play, '하던 큐브를 이어서 맞춰요', true)){ sound.music('calm'); return; }
    stage.setView('42');
    scrambleCube();
  }

  // ---------- 버튼과 키보드 ----------
  const click = (id, run) => $(id).addEventListener('click', run);
  click('scramble-btn', () => { if(!ui.blocking) scrambleCube(); });
  click('reset-btn', resetCube);
  click('undo-btn', undoMove);
  click('pause-btn', togglePause);
  click('mode-play-btn', () => setMode('play'));
  click('mode-timeattack-btn', () => setMode('timeattack'));
  click('roll-ccw-btn', () => { if(canPlay()){ stage.roll(-1); sound.sfx('view'); } });
  click('roll-cw-btn', () => { if(canPlay()){ stage.roll(1); sound.sfx('view'); } });
  click('menu-primary-btn', goOn);
  click('menu-restart-btn', scrambleCube);
  click('win-again-btn', scrambleCube);
  click('help-btn', () => { sound.sfx(ui.sheet === 'guide' ? 'close' : 'open'); ui.open('guide'); });
  click('settings-btn', () => { sound.sfx(ui.sheet === 'settings' ? 'close' : 'open'); ui.open('settings'); });

  // Tab으로 옮겨 다니며 쓰는 사람에게는 Space가 '버튼 누르기'로 남아 있어야 한다
  const reading = e => !!(e.target.closest && e.target.closest('.sheet'));
  const tabbed = () => { const el = document.activeElement; try{ return !!el && el !== body && el.matches('button:focus-visible, input:focus-visible, summary:focus-visible'); }catch(e){ return false; } };

  let held = '';                  // 시점을 돌리느라 누르고 있는 키
  window.addEventListener('keyup', () => { held = ''; });
  window.addEventListener('keydown', e => {
    if(e.repeat || e.altKey){ if(e.repeat && e.code === held) e.preventDefault(); return; }
    if(e.key === 'Escape'){
      e.preventDefault();
      if(ui.sheet) ui.closeWithSound();
      else if(TA()) togglePause();
      return;
    }
    if(e.ctrlKey || e.metaKey){
      if(e.code === 'KeyZ' && !e.shiftKey){ e.preventDefault(); undoMove(); }
      return;
    }
    if(e.code === 'KeyM'){ $('sound-btn').click(); return; }
    if(ui.blocking || paused || finished() || reading(e) || (e.code === 'Space' && tabbed())) return;
    if(controls.viewKey(e)){ held = e.code; e.preventDefault(); } // 페이지 스크롤이나, 방금 누른 버튼이 Space로 다시 눌리는 것을 막는다
  });

  // ---------- 시작 ----------
  // 글자와 버튼부터 띄운다. 배경과 큐브는 그 장면이 화면에 나간 다음에 준비하고, 다 되면 서서히 나타난다
  controls.start({ canPlay, moved });
  ui.dress(TA());
  ui.layout(false);
  showBest();
  show();
  const back = restore(saved.play, '지난번 큐브를 이어서 맞춰요', false);
  sound.music(TA() ? 'wait' : 'calm');
  requestAnimationFrame(() => {
    body.classList.remove('loading');
    setTimeout(() => { document.documentElement.classList.add('live'); applyTheme(true); }, 0);
  });
  if(!back) stage.whenReady(() => setTimeout(() => { if(!started) scrambleCube(); }, 250));
  setTimeout(() => sound.prefetch(['calm', 'done', 'wait', 'rush', 'clear']), 900);

  CUBEX.game = { get mode(){ return mode; }, get paused(){ return paused; }, get scrambling(){ return scrambling; }, get solved(){ return solved; }, get clock(){ return clock; } };
})();
