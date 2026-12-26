/* 배경 화면: 풍경을 갈아 끼우고, 그 위에 꽃잎이나 반딧불처럼 아주 잔잔한 움직임을 얹는다. */
(function(){
  'use strict';
  const { $, clamp, lerp, mix, random, calmMotion } = CUBEX.util;
  const TAU = Math.PI * 2;

  const root = $('scenery'), air = $('air'), fogs = [...root.querySelectorAll('.fog')];
  const density = () => Math.min(window.devicePixelRatio || 1, 2);
  let now = null, W = 0, H = 0, spot = null, pending = 0;

  // ---------- 풍경 ----------
  // 새 풍경은 지금 그림 아래에 숨겨 두고, 화면이 멈칫하지 않게 장면마다 조금씩 그린다. 다 그리면 위의 그림을 서서히 걷어 낸다.
  // 걷어 낸 그림 한 장은 숨겨 두었다가, 놀이와 타임어택을 오갈 때 다시 그리지 않고 쓴다.
  const FADE = 800;                        // css의 .sky와 같다
  const SLICE = 4, LATE = 26;              // 한 장면에서 풍경을 그리는 데 쓰는 시간과, 장면이 밀렸다고 보는 간격(ms)
  const skies = [];                        // { canvas, key: 무엇을 그렸는지, used: 마지막으로 보인 차례 }
  let front = null, work = null, turns = 0, sweeping = 0;

  const keyOf = () => `${now.theme.name} ${now.night} ${W}x${H} ${density()} ${[spot.x, spot.y, spot.size].map(Math.round)}`;
  const hidden = sky => sky.canvas.style.visibility === 'hidden';
  const above = (a, b) => !!(b.canvas.compareDocumentPosition(a.canvas) & Node.DOCUMENT_POSITION_FOLLOWING);

  function newSky(){
    const canvas = document.createElement('canvas'), sky = { canvas, key: '', used: 0 };
    canvas.className = 'sky';
    skies.push(sky);
    return sky;
  }
  function layUnder(sky, blank){           // 맨 아래에 깐다. 아직 빈 그림이면 다 그릴 때까지 숨겨 둔다
    const { style } = sky.canvas;
    style.transition = 'none'; style.opacity = 1; style.visibility = blank ? 'hidden' : '';
    root.prepend(sky.canvas);
    void sky.canvas.offsetWidth;
    style.transition = '';
  }
  function reveal(sky){
    front = sky; sky.used = ++turns;
    sky.canvas.style.opacity = 1;
    skies.forEach(other => { if(above(other, sky)) other.canvas.style.opacity = 0; });
    clearTimeout(sweeping);
    sweeping = setTimeout(sweep, FADE + 80);
  }
  // 다 걷히면 숨긴다. 숨긴 그림은 화면을 합칠 때 빠지고, 가장 최근 것 하나만 남긴다
  function sweep(){
    const rest = skies.filter(sky => sky !== front && !(work && work.sky === sky)).sort((a, b) => b.used - a.used);
    rest.forEach((sky, i) => {
      sky.canvas.style.visibility = 'hidden';
      if(i){ sky.canvas.remove(); sky.canvas.width = 0; skies.splice(skies.indexOf(sky), 1); }
    });
  }
  function drop(){                         // 그리던 그림을 그만둔다
    if(!work) return;
    cancelAnimationFrame(work.frame);
    work.sky.canvas.style.visibility = 'hidden';
    work = null;
  }

  function show(theme, night, instant){
    now = { theme, night };
    if(!W) return;
    clearTimeout(pending); pending = 0;
    drop();
    fillAir(instant ? 0 : 500);
    if(!front){                            // 처음에는 하늘색 한 칸짜리 그림을 덮어 두었다가 걷어 낸다
      front = newSky(); layUnder(front);
      const c = front.canvas.getContext('2d'); front.canvas.width = front.canvas.height = 1;
      c.fillStyle = (night ? theme.night : theme.day).sky[0]; c.fillRect(0, 0, 1, 1);
    }
    const key = keyOf(), had = skies.find(sky => sky.key === key);
    if(had){ if(hidden(had)) layUnder(had); reveal(had); return; }
    const sky = skies.find(hidden) || newSky(), strokes = CUBEX.backdrop.brush(sky.canvas, W, H, density(), theme, night, spot, false);
    sky.key = '';
    layUnder(sky, true);
    work = { sky, frame: requestAnimationFrame(stroke) };
    let room = 1, last = 0;                // room: 이번 장면에 그을 붓질 수
    function stroke(at){
      // 캔버스에 실제로 칠하는 일은 여기서 잰 시간 뒤에 일어난다. 그래서 지난 장면이 제때 끝났으면 더 긋고, 밀렸으면 줄인다
      if(last) room = at - last < LATE ? room * 2 : Math.max(1, room >> 1);
      last = at;
      const from = performance.now();
      let done = false;
      for(let i = 0; i < room && !done && performance.now() - from < SLICE; i++) done = strokes.next().done;
      if(!done){ work.frame = requestAnimationFrame(stroke); return; }
      sky.canvas.style.visibility = '';                                    // 이 장면에 그림을 화면으로 넘기고
      work.frame = requestAnimationFrame(() => { work = null; sky.key = key; reveal(sky); });   // 다음 장면부터 걷어 낸다
    }
  }

  // 화면 크기가 바뀌는 동안에는 있던 그림을 늘려 쓰고, 멈추면 한 번만 다시 그린다
  function resize(w, h, next){
    const same = w === W && h === H && spot && Math.abs(next.x - spot.x) + Math.abs(next.y - spot.y) + Math.abs(next.size - spot.size) < 3;
    if(same) return;
    W = w; H = h; spot = next;
    clearTimeout(pending);
    if(now) pending = setTimeout(() => show(now.theme, now.night, true), 140);
  }

  // ---------- 잔잔한 움직임 ----------
  // 조각은 저마다 작은 그림(SVG) 한 장이다. 자리와 밝기만 바꾸고 화면은 다시 칠하지 않으므로 부담이 거의 없다.
  const rnd = random(31);
  const between = (a, b) => lerp(a, b, rnd());

  // bw, bh: 그림 안에서 가운데부터 가장자리까지의 길이
  function sprite(w, h, bw, bh, shape){
    const el = new Image();
    el.className = 'bit'; el.alt = '';
    el.style.cssText = `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px`;
    el.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-bw} ${-bh} ${bw * 2} ${bh * 2}">${shape}</svg>`);
    return el;
  }
  const put = (el, x, y, rest = '') => { el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${rest}`; };

  // 저마다 step(지난 시간, 지금)으로 스스로 움직인다
  const KINDS = {
    // 벚꽃: 바람에 흔들리며 떨어지는 꽃잎
    blossom(p, night){
      const colors = [.12, .24, .38].map(t => mix(p.disc, p.accent, t + (night ? .14 : 0)));
      const petal = r => sprite(r * 2.4, r * 2.4, 1.2, 1.2, `<path d="M0 1C.95 .3 .7 -1 .16 -.92L0 -.7L-.16 -.92C-.7 -1 -.95 .3 0 1Z" fill="${colors[Math.floor(rnd() * 3)]}" fill-opacity=".92"/>`);
      const fall = b => Object.assign(b, { x: between(-.05, 1.05) * W, y: -20, vy: between(20, 38), a: rnd() * TAU, spin: between(-1.1, 1.1), sway: between(12, 30), phase: rnd() * TAU });
      return Array.from({ length: clamp(Math.round(W / 70), 7, 18) }, () => {
        const b = fall({ el: petal(between(4.5, 8.5)) });
        b.y = rnd() * H;
        b.step = (dt, t) => {
          b.y += b.vy * dt; b.x += (Math.sin(t * .9 + b.phase) * b.sway - 9) * dt; b.a += b.spin * dt;
          if(b.y > H + 20) fall(b);
          put(b.el, b.x, b.y, ` rotate(${b.a.toFixed(2)}rad) scaleY(${(.35 + .65 * Math.abs(Math.cos(t * 1.1 + b.phase))).toFixed(2)})`);
        };
        return b;
      });
    },
    // 숲: 낮에는 떠다니는 씨앗, 밤에는 반딧불
    forest(p, night){
      const color = night ? '#e4f29a' : '#ffffff';
      const stops = night ? [[0, .95], [.16, .75], [.42, .18], [1, 0]] : [[0, .85], [.35, .5], [.42, .2], [1, 0]];
      const glow = `<radialGradient id="g">${stops.map(([at, alpha]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</radialGradient><circle r="1" fill="url(#g)"/>`;
      return Array.from({ length: clamp(Math.round(W / 80), 7, 16) }, () => {
        const r = night ? between(7, 11) : between(3.2, 5);
        const b = { el: sprite(r * 2, r * 2, 1, 1, glow), x: rnd() * W, y: between(.42, .96) * H, vx: between(-9, 9), vy: between(-5, 5), phase: rnd() * TAU, speed: between(.5, 1.1) };
        b.step = (dt, t) => {
          b.vx = clamp(b.vx + Math.sin(t * .7 + b.phase * 3) * 6 * dt, -11, 11); b.vy = clamp(b.vy + Math.cos(t * .6 + b.phase * 2) * 6 * dt, -7, 7);
          b.x += b.vx * dt; b.y += b.vy * dt;
          if(b.x < -15) b.x = W + 15; if(b.x > W + 15) b.x = -15;
          if(b.y < H * .38) b.vy = Math.abs(b.vy); if(b.y > H - 8) b.vy = -Math.abs(b.vy);
          put(b.el, b.x, b.y);
          b.el.style.opacity = (night ? Math.pow(.5 + .5 * Math.sin(t * b.speed * 1.6 + b.phase), 3) : .55 + .25 * Math.sin(t + b.phase)).toFixed(2);
        };
        return b;
      });
    },
    // 바다: 물결에 반짝이는 빛
    sea(p, night){
      const top = H * .605, sun = spot.x + spot.size * .47, LINE = 48;
      const place = b => { const d = Math.pow(rnd(), 1.4); return Object.assign(b, { y: lerp(top + 6, H - 10, d), x: rnd() < .6 ? sun + (rnd() + rnd() - 1) * spot.size * .5 : rnd() * W, w: between(10, 30) * lerp(.7, 1.6, d), life: between(1.6, 3.4), age: 0 }); };
      return Array.from({ length: clamp(Math.round(W / 45), 9, 24) }, () => {
        const b = place({ el: sprite(LINE + 4, 4, LINE / 2 + 2, 2, `<path d="M${-LINE / 2} 0H${LINE / 2}" stroke="${p.disc}" stroke-width="1.7" stroke-linecap="round"/>`) });
        b.age = rnd() * b.life;
        b.step = dt => {
          b.age += dt; b.x += 4 * dt;
          if(b.age > b.life) place(b);
          const a = Math.sin(b.age / b.life * Math.PI);
          put(b.el, b.x, b.y, ` scaleX(${(b.w * a / LINE).toFixed(3)})`);
          b.el.style.opacity = (a * (night ? .5 : .8)).toFixed(2);
        };
        return b;
      });
    },
    mist: drifting, ink: drifting
  };
  // 안개: 넓고 흐린 띠 두 개가 아주 느리게 오간다. 워낙 흐려서 1초에 열다섯 번만 옮겨도 매끄럽다
  function drifting(){
    return fogs.map((el, i) => ({ el, step(dt, t){ el.style.transform = `translate3d(${(-22 * Math.cos(t / [46, 63][i] * Math.PI) * (i ? -1 : 1)).toFixed(3)}%,0,0)`; } }));
  }

  let bits = [], pace = 33, timer = 0, frame = 0, last = 0, waiting = 0, resting = false;   // pace: 몇 ms마다 움직일지
  function fillAir(delay){
    clearTimeout(waiting);
    air.style.opacity = 0;
    if(now.theme.scene !== root.dataset.drift) root.dataset.drift = '';
    waiting = setTimeout(() => {
      const { scene } = now.theme, make = KINDS[scene], foggy = make === drifting;
      bits = make && !calmMotion() ? make(now.night ? now.theme.night : now.theme.day, now.night) : [];
      pace = foggy ? 66 : 33;
      root.dataset.drift = foggy ? scene : '';
      air.replaceChildren(...(foggy ? [] : bits.map(b => b.el)));
      air.style.opacity = resting ? 0 : 1;
      last = 0;
      move(performance.now());
    }, delay);
  }
  function move(time){
    clearTimeout(timer); cancelAnimationFrame(frame); frame = 0;
    if(!bits.length || resting) return;
    const dt = last ? Math.min((time - last) / 1000, .1) : 0;
    last = time;
    bits.forEach(b => b.step(dt, time / 1000));
    timer = setTimeout(() => { frame = requestAnimationFrame(move); }, pace - 8);
  }
  // 창이 화면을 덮고 있는 동안에는 쉰다
  function rest(on){
    if(resting === on) return;
    resting = on;
    air.style.opacity = on ? 0 : 1;
    last = 0;
    move(performance.now());
  }

  // ---------- 타임어택을 끝냈을 때 흩날리는 색종이 ----------
  function celebrate(colors, center){
    if(calmMotion()) return;
    const box = document.createElement('div'), start = performance.now(), power = clamp(H / 800, .62, 1.1);
    box.className = 'confetti';
    const pieces = Array.from({ length: 54 }, (_, i) => {
      const a = -Math.PI / 2 + between(-.95, .95), v = between(420, 880) * power, s = between(6, 11), el = document.createElement('i');
      el.style.cssText = `width:${s}px;height:${s}px;margin:${-s / 2}px;background:${colors[i % colors.length]}`;
      box.appendChild(el);
      return { el, x: center.x + between(-.3, .3) * center.size, y: center.y - center.size * .1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: rnd() * TAU, spin: between(-7, 7), flip: between(4, 9), phase: rnd() * TAU };
    });
    document.body.appendChild(box);
    let before = start;
    (function fall(time){
      const t = (time - start) / 1000, dt = clamp((time - before) / 1000, 0, .05);
      before = time;
      if(t > 2.6 || !box.isConnected){ box.remove(); return; }
      if(t > 1.9) box.style.opacity = clamp((2.6 - t) / .7, 0, 1);
      pieces.forEach(p => {
        p.vx *= 1 - 1.5 * dt; p.vy = p.vy * (1 - 1.5 * dt) + 780 * power * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
        put(p.el, p.x, p.y, ` rotate(${p.a.toFixed(2)}rad) scaleY(${Math.cos(t * p.flip + p.phase).toFixed(2)})`);
      });
      requestAnimationFrame(fall);
    })(start);
    return () => box.remove();
  }

  CUBEX.scenery = { show, resize, rest, celebrate };
})();
