/* 게임 방법: 말로 길게 쓰는 대신 작은 큐브가 직접 움직여 보여준다. 화면에 보이는 그림만 그린다. */
(function(){
  'use strict';
  if(!CUBEX.stage) return;
  const { $, clamp, lerp, mix, rgba, easeInOut, easeOutBack, inSpareTime, calmMotion } = CUBEX.util;
  const { MiniCube, mini, ui } = CUBEX;
  const { STEPS, parse, apply, reverse } = CUBEX.lessons;
  const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const palette = () => ui.night ? ui.themeNow().night : ui.themeNow().day;
  const part = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const TURN = Math.PI / 2;

  // ---------- 그림을 돌리는 장치 ----------
  // 화면에 보이는 그림만, 바뀐 것이 있을 때만 그린다
  const scenes = [];                       // { canvas, step(dt): 지금 모습을 적은 글자, draw(ctx, w, h), visible, t }
  const watcher = new IntersectionObserver(list => { list.forEach(e => { const s = scenes.find(x => x.canvas === e.target); if(s) s.visible = e.isIntersecting; }); run(); }, { threshold: .15 });
  const sizer = new ResizeObserver(list => list.forEach(e => { const s = scenes.find(x => x.canvas === e.target); if(s){ s.w = e.contentRect.width; s.h = e.contentRect.height; s.drawn = ''; } }));
  let shown = false, frame = 0, last = 0;
  let cost = 0, odd = false;               // cost: 한 장면을 그리는 데 든 시간의 평균(ms). 느린 기기에서는 한 장면씩 걸러 그린다
  function add(canvas, scene){
    scene.canvas = canvas; scene.t = 0; scene.visible = false; scene.w = scene.h = 0; scene.drawn = '';
    scenes.push(scene);
    watcher.observe(canvas); sizer.observe(canvas);
    return scene;
  }
  function run(){ if(shown && !frame){ last = performance.now(); frame = requestAnimationFrame(tick); } }
  function tick(now){
    const active = scenes.filter(s => s.visible);
    frame = shown && active.length ? requestAnimationFrame(tick) : 0;
    odd = !odd;
    if(cost > 4 && odd) return;
    const dt = clamp((now - last) / 1000, 0, .1), from = performance.now(), look = `${ui.themeNow().name} ${ui.night}`;
    last = now;
    active.forEach(s => {
      if(!s.w) return;
      if(!calmMotion() || s.asked) s.t += dt;
      const pose = `${look} ${s.step()}`;
      if(pose === s.drawn) return;
      s.drawn = pose;
      const ctx = mini.prepare(s.canvas, s.w, s.h);
      ctx.clearRect(0, 0, s.w, s.h);
      s.draw(ctx, s.w, s.h);
    });
    cost = cost * .9 + (performance.now() - from) * .1;
  }

  // ---------- 조작 시범 ----------
  function finger(ctx, x, y, down, alpha){
    const p = palette();
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(x, y, lerp(13, 9.5, down), 0, 7); ctx.fillStyle = rgba('#ffffff', .82); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = ui.night ? '#1b1b1b' : p.ink; ctx.stroke();
    ctx.restore();
  }
  // 한 바퀴를 다 보여주면 cycle을 올리고 처음부터 다시 한다. 큐브는 돌린 채로 이어진다
  function looped(period, draw){
    const cube = new MiniCube(ui.themeNow().cube);
    cube.view = mini.FRONT;
    const scene = { cube, cycle: 0,
      step(){
        while(scene.t >= period){ scene.t -= period; scene.cycle++; draw.end(cube, scene.cycle - 1); }
        return `${scene.cycle} ${clamp(scene.t, draw.from, draw.to)}`;   // from 전과 to 뒤에는 멈춰 있다
      },
      draw(ctx, w, h){ cube.look = ui.themeNow().cube; cube.turning = null; draw.frame(ctx, w, h, scene.t, cube, scene.cycle); }
    };
    return scene;
  }
  const DEMOS = [
    { title: '층 돌리기', text: '큐브 위를 밀면 그 줄이 손끝을 따라 돌아요. 조금만 밀었다 놓으면 제자리로 돌아와요.',
      period: 2.2, make: { from: .12, to: 1.5,
        frame(ctx, w, h, t, cube, n){
          const s = h * .60, cx = w / 2, cy = h / 2, row = n % 2 === 0, drag = easeInOut(part(t, .45, 1.15)), snap = easeOutBack(part(t, 1.2, 1.38));
          const a = t < 1.2 ? drag * 1.12 : lerp(1.12, TURN, snap);
          cube.turning = row ? { axis: 'y', layer: 1, angle: a } : { axis: 'x', layer: 1, angle: -a };
          cube.draw(ctx, cx, cy, s);
          const c = s / 3, go = drag * c * 2.0, x = row ? cx - c * 1.1 + go : cx + c, y = row ? cy - c : cy + c * 1.1 - go;
          finger(ctx, x, y, part(t, .25, .42) - part(t, 1.2, 1.3), part(t, .12, .3) * (1 - part(t, 1.25, 1.5)));
        },
        end(cube, n){ n % 2 === 0 ? cube.commit('y', 1, 1) : cube.commit('x', 1, -1); }
      } },
    { title: '시점 돌리기', text: '큐브 바깥을 밀면 큐브 전체가 돌아가요. 밀고 있으면 옆면까지 함께 보이고, 손을 떼면 가까운 면이 정면으로 와요.',
      period: 2.6, make: { from: .12, to: 1.8,
        frame(ctx, w, h, t, cube, n){
          const s = h * .52, cx = w / 2, cy = h / 2, side = n % 2 === 0, drag = easeInOut(part(t, .45, 1.35)), snap = easeInOut(part(t, 1.5, 1.8));
          const a = lerp(drag * 1.05, TURN, snap);
          cube.turning = side ? { axis: 'y', angle: -a } : { axis: 'x', angle: -a };
          cube.draw(ctx, cx, cy - (side ? h * .06 : 0), s);
          const go = drag * s * .95, x = side ? cx + s * .5 - go : cx + s * .80, y = side ? h * .90 : cy + s * .45 - go;
          finger(ctx, x, y, part(t, .25, .42) - part(t, 1.45, 1.55), part(t, .12, .3) * (1 - part(t, 1.5, 1.75)));
        },
        end(cube, n){ cube.commit(n % 2 === 0 ? 'y' : 'x', undefined, -1); }
      } },
    { title: '기울이기', text: '양옆의 세로선을 누르면 보고 있는 면이 90도씩 기울어요.',
      period: 2.4, make: { from: .2, to: 1.6,
        frame(ctx, w, h, t, cube){
          const p = palette(), s = h * .52, cx = w / 2, tap = part(t, .5, .62) - part(t, .72, .9), a = easeInOut(part(t, .7, 1.15)) * TURN;
          for(const side of [0, 1]){ ctx.fillStyle = side ? mix(p.sub, p.accent, Math.max(tap, 1 - part(t, .9, 1.6)) * (t > .5 ? 1 : 0)) : p.sub; ctx.globalAlpha = side && tap > 0 ? 1 : .55; ctx.fillRect(side ? w - 7 : 4, h * .24, 3, h * .52); }
          ctx.globalAlpha = 1;
          cube.turning = { axis: 'z', angle: -a };
          cube.draw(ctx, cx, h / 2, s);
          finger(ctx, w - 13, h * .56, tap, part(t, .2, .42) * (1 - part(t, .95, 1.2)));
        },
        end(cube){ cube.commit('z', undefined, -1); }
      } },
    { title: mouse ? '크게 보기, 작게 보기' : '확대와 축소', text: mouse ? '마우스 휠을 굴리면 큐브가 커지거나 작아져요. 터치 화면에서는 두 손가락을 벌리거나 오므려요.' : '두 손가락을 벌리면 커지고, 오므리면 작아져요.',
      period: 3.4, make: { from: .15, to: 3.1,
        frame(ctx, w, h, t, cube){
          const p = palette(), k = easeInOut(part(t, .5, 1.3)) - easeInOut(part(t, 1.9, 2.7)), s = h * lerp(.40, .66, k);
          cube.draw(ctx, w / 2, h / 2, s);
          if(mouse){
            const x = w - 17, y = h - 25, roll = (t > .5 && t < 1.3 ? -1 : t > 1.9 && t < 2.7 ? 1 : 0) * ((t * 3.2) % 1) * 5;
            ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = p.ink; ctx.fillStyle = p.surface; ctx.beginPath(); ctx.ellipse(x, y, 9.5, 14, 0, 0, 7); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = p.accent; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y - 6 + roll * .6); ctx.lineTo(x, y - 2 + roll * .6); ctx.stroke(); ctx.restore();
          } else {
            const d = lerp(.16, .36, k) * h, a = part(t, .15, .4) * (1 - part(t, 2.8, 3.1));
            finger(ctx, w / 2 - d, h / 2 + d, 1, a); finger(ctx, w / 2 + d, h / 2 - d, 1, a);
          }
        },
        end(){}
      } }
  ];

  const BUTTONS = [['되돌리기', '방금 돌린 층을 하나씩 거꾸로 되돌려요.'], ['섞기', '새로 섞은 큐브로 다시 시작해요.'], ['초기화', '다 맞춰진 큐브로 돌아가요. 놀이 모드에만 있어요.']];
  const KEYS = [['W A S D, 방향키', '시점 돌리기'], ['Space', '기울이기 (Shift와 함께 누르면 반대로)'], ['Ctrl + Z', '되돌리기'], ['M', '소리 끄고 켜기'], ['Esc', '창 닫기, 타임어택 일시정지']];
  const MODES = [
    ['놀이', false, '시간에 쫓기지 않고 느긋하게 맞춰요. 잔잔한 음악이 흐르고, 하던 큐브는 저절로 저장돼서 창을 닫았다 열어도 이어서 할 수 있어요.'],
    ['타임어택', true, '섞인 큐브를 얼마나 빨리 맞추는지 재요. 첫 층을 돌리는 순간 시간이 흐르니, 그 전에 시점을 돌려 가며 충분히 살펴보세요. 멈춰 두면 색이 가려지고, 가장 빠른 기록이 남아요.']
  ];

  // ---------- 맞추는 법 시범 ----------
  // 다 된 모습에서 공식을 거꾸로 돌려 시작 모습을 만들고, 공식을 따라 돌리며 다 된 모습으로 돌아간다.
  // 노란 면이 위로 온 모습이라, 테마 색에서 위아래와 좌우를 맞바꿔 칠한다 (같은 큐브를 뒤집어 든 것과 같다)
  const FLIPPED = [1, 0, 3, 2, 4, 5];
  function lesson(step, formula, chips){
    const cube = new MiniCube(ui.themeNow().cube), moves = formula ? parse(formula.demo || formula.moves) : [], count = formula ? parse(formula.moves).length : 0;
    cube.view = step.look === 'below' ? mini.BELOW : mini.CORNER;
    const start = () => { cube.model.reset(); apply(cube.model, reverse(moves)); cube.turning = null; };
    start();
    let plain = '';                        // 아직 신경 쓰지 않아도 되는 조각의 색
    cube.colorOf = (i, face) => step.colored(mini.HOME[i], face) ? cube.look.colors[FLIPPED[face]] : plain;
    let at = -1;                           // 지금 돌리는 동작
    const REST = 1.1, HOLD = 1.7, pace = moves.length > 14 ? .34 : .52;
    const mark = n => { if(chips && n !== at){ at = n; chips.forEach((c, i) => c.classList.toggle('now', n >= 0 && i === n % count)); } };
    return {
      cube, done: 0,
      replay(){ this.t = REST * .7; this.done = 0; this.asked = true; start(); },
      step(){
        if(moves.length){
          const total = REST + moves.length * pace + HOLD;
          if(this.t >= total){ this.t = 0; this.done = 0; this.asked = false; start(); }
          const n = clamp(Math.floor((this.t - REST) / pace), -1, moves.length);
          while(this.done < Math.min(n, moves.length)){ const m = moves[this.done++]; cube.commit(m.axis, m.view ? undefined : m.layer, m.dir); }
          if(n >= 0 && n < moves.length){ const m = moves[n]; cube.turning = { axis: m.axis, layer: m.view ? undefined : m.layer, angle: easeInOut(part((this.t - REST) / pace - n, 0, .74)) * TURN * m.dir }; mark(n); }
          else { cube.turning = null; mark(-1); }
        } else cube.turning = { axis: 'y', angle: Math.sin(this.t * .5) * .5 };
        return `${this.done} ${cube.turning ? cube.turning.angle.toFixed(3) : ''}`;
      },
      draw(ctx, w, h){
        cube.look = ui.themeNow().cube;
        plain = mix(cube.look.body, ui.night ? '#9a9a9a' : '#b9b9b9', .55);
        cube.draw(ctx, w / 2, h / 2, h * .52);
      }
    };
  }

  // 동작 하나를 그린 그림: 3×3 가운데 밀 줄과 방향
  function chip(move){
    if(move.view) return `<span class="chip view"><svg viewBox="0 0 24 24"><path d="M5 9.5A8 8 0 0 1 19.5 10"/><path d="${move.dir > 0 ? 'M19.7 5.5V10H15' : 'M4.7 5v4.5h4.5'}"/></svg>${move.view}</span>`;
    const across = move.axis === 'y', line = across ? 1 - move.layer : move.layer + 1, dots = [];
    for(let r = 0; r < 3; r++) for(let c = 0; c < 3; c++) if((across ? r : c) !== line) dots.push(`<rect x="${4 + c * 11.5}" y="${4 + r * 11.5}" width="9" height="9" rx="2.2"/>`);
    const p = 8.5 + line * 11.5, back = move.push === '←' || move.push === '↑', a = back ? 36 : 4, b = back ? 5 : 35, k = back ? 5.5 : -5.5;
    const d = across ? `M${a} ${p}H${b}M${b + k} ${p - 5.5}L${b} ${p}L${b + k} ${p + 5.5}` : `M${p} ${a}V${b}M${p - 5.5} ${b + k}L${p} ${b}L${p + 5.5} ${b + k}`;
    return `<span class="chip"><svg viewBox="0 0 40 40" role="img" aria-label="${where(move)}"><g>${dots.join('')}</g><path d="${d}"/></svg></span>`;
  }
  const where = m => ({ R: '오른쪽 세로줄', L: '왼쪽 세로줄', M: '가운데 세로줄', U: '윗줄', D: '아랫줄' })[m.letter] + ({ '↑': ' 위로', '↓': ' 아래로', '←': ' 왼쪽으로', '→': ' 오른쪽으로' })[m.push];

  // ---------- 내용 만들기 ----------
  let built = false;
  function build(){
    built = true;
    const page = (name, html) => { const el = document.createElement('div'); el.className = 'page'; el.id = 'page-' + name; el.setAttribute('role', 'tabpanel'); el.setAttribute('aria-labelledby', 'tab-' + name); el.innerHTML = html; $('guide-body').appendChild(el); return el; };

    const play = page('play', DEMOS.map(d => `<article class="demo"><canvas></canvas><div><h3>${d.title}</h3><p>${d.text}</p></div></article>`).join('')
      + `<h3 class="sub">버튼</h3><dl class="list">${BUTTONS.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
      + `<div class="keys"><h3 class="sub">키보드</h3><dl class="list">${KEYS.map(([k, v]) => `<div><dt>${k.split(', ').map(x => x.split(' + ').map(y => `<kbd>${y}</kbd>`).join(' ')).join(' ')}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`);
    play.querySelectorAll('canvas').forEach((c, i) => add(c, looped(DEMOS[i].period, DEMOS[i].make)));

    const modes = page('modes', MODES.map(([name, , text]) => `<article class="mode"><canvas></canvas><h3>${name}</h3><p>${text}</p></article>`).join(''));
    modes.querySelectorAll('canvas').forEach((c, i) => {
      const dark = MODES[i][1], cube = new MiniCube(ui.themeNow().cube);
      let key = '', back = null, count = 0;
      const beat = dark ? 1.15 : 2.6, turn = [['y', 1, 1], ['x', 1, -1], ['y', -1, -1], ['x', -1, 1]];
      add(c, {
        step(){
          const n = Math.floor(this.t / beat), f = this.t / beat - n, [a, l, d] = turn[n % 4];
          while(count < n) cube.commit(...turn[count++ % 4]);
          cube.turning = { axis: a, layer: l, angle: easeInOut(part(f, .45, dark ? .75 : .85)) * TURN * d };
          return `${n} ${cube.turning.angle.toFixed(3)} ${back ? 1 : 0}`;
        },
        draw(ctx, w, h){                       // 풍경은 틈틈이 한 번만 그려 두고 다시 쓴다
          const theme = ui.themeNow(), now = `${theme.name} ${w}`;
          if(now !== key){
            key = now;
            const next = document.createElement('canvas'), strokes = CUBEX.backdrop.brush(next, w, h, Math.min(window.devicePixelRatio || 1, 2), theme, dark, { x: w * .5, y: h * .45, size: h * .74 }, true);
            inSpareTime(() => strokes).then(() => { if(key === now){ back = next; this.drawn = ''; } });
          }
          if(back) ctx.drawImage(back, 0, 0, w, h);
          cube.look = theme.cube;
          cube.draw(ctx, w / 2, h * .53, h * .40);
        }
      });
    });

    const solve = page('solve', `<p class="lead">처음이라면 아래층부터 한 층씩 쌓는 방법이 가장 쉬워요. 화살표는 정면에서 그 줄을 미는 방향이에요. 윗면이 궁금하면 큐브 바깥을 아래로 살짝 밀어 보고, 그대로 놓으면 정면으로 돌아와요. 그림을 누르면 처음부터 다시 보여줘요.</p>`
      + STEPS.map((s, i) => `<article class="step"><h3><b>${i + 1}</b>${s.title}</h3><p>${s.text}</p>${(s.formulas || [null]).map(f =>
        `<figure>${f && f.label ? `<figcaption>${f.label}</figcaption>` : ''}<button class="stage" aria-label="${s.title} 다시 보기"><canvas></canvas></button>${f ? `<div class="chips">${parse(f.moves).map(chip).join('')}</div>` : ''}</figure>`).join('')}</article>`).join('')
      + `<p class="lead end">한 번에 외우지 않아도 괜찮아요. <span class="if-wide">놀이 모드에서는 이 창을 열어 둔 채로 큐브를 돌릴 수 있으니,</span><span class="if-narrow">놀이 모드에서 창을 닫았다 다시 열면 읽던 곳부터 보이니,</span> 한 단계씩 따라 해 보세요.</p>`);
    const figures = [...solve.querySelectorAll('figure')];
    STEPS.forEach(s => (s.formulas || [null]).forEach(f => {
      const el = figures.shift(), chips = [...el.querySelectorAll('.chip')], scene = add(el.querySelector('canvas'), lesson(s, f, chips));
      el.querySelector('button').addEventListener('click', () => { if(f){ scene.replay(); CUBEX.sound.sfx('tap'); run(); } });
    }));
    select('play');
  }

  // ---------- 탭 ----------
  const tabs = [...document.querySelectorAll('#guide-sheet [role=tab]')];
  const readTo = {};                       // 탭마다 읽던 자리
  let open = '';
  function select(name){
    if(open) readTo[open] = $('guide-body').scrollTop;
    open = name;
    tabs.forEach(t => { const on = t.id === 'tab-' + name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== 'page-' + name; });
    $('guide-body').scrollTop = readTo[name] || 0;
    run();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => { select(tab.id.slice(4)); CUBEX.sound.sfx('tap'); });
    tab.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if(step){ const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); next.click(); }
    });
  });

  CUBEX.guide = {
    show(on){ shown = on; if(on && !built) build(); if(on) run(); }
  };
})();
