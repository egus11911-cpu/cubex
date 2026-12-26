/* 배경 그림: 테마마다 풍경 하나를 2D 캔버스에 그린다.
   전체 화면과 설정의 작은 미리보기에 똑같이 쓰인다. 큰 그림을 한 번에 그리면 그동안 화면이 멈추므로,
   풍경은 그리다가 쉬어 갈 수 있게(yield) 적어 둔다. brush()는 한 걸음씩, paint()는 한 번에 그린다. */
(function(){
  'use strict';
  const { clamp, lerp, mix, rgba, random } = CUBEX.util;
  const TAU = Math.PI * 2;

  // 여러 크기의 물결을 겹쳐 만든 부드러운 능선 (0을 중심으로 대략 -1~1)
  function ridge(rnd, waves){
    const parts = waves.map(([freq, amp]) => [freq * lerp(.85, 1.15, rnd()), amp, rnd() * TAU]);
    return t => parts.reduce((sum, [f, a, p]) => sum + a * Math.sin(t * f * TAU + p), 0);
  }

  // 이어지는 1차원 잡음 (대략 -1~1). 산등성이의 잔굴곡과 먹의 농담에 쓴다
  function noise(rnd, octaves, gain){
    const table = Float32Array.from({ length: 256 }, () => rnd() * 2 - 1);
    const at = x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return lerp(table[i & 255], table[(i + 1) & 255], s); };
    return x => { let sum = 0, amp = 1, total = 0; for(let o = 0; o < octaves; o++){ sum += amp * at(x * 2 ** o + o * 37.7); total += amp; amp *= gain; } return sum / total; };
  }

  // 봉우리 몇 개와 잔굴곡으로 이루어진 산줄기의 높이 (0~1). t는 가로 위치를 u로 나눈 값
  function mountains(rnd, span, { count, sharp, wide, rough }){
    const tops = [], n = Math.ceil(span * count) + 2;
    for(let i = -1; i < n; i++) tops.push([(i + lerp(.1, .9, rnd())) / count, lerp(.42, 1, rnd()), wide * lerp(.7, 1.35, rnd()) / count]);
    const detail = noise(rnd, 6, .52);
    return t => {
      let h = 0;
      for(const [c, height, w] of tops){ const d = 1 - Math.abs(t - c) / w; if(d > 0) h = Math.max(h, height * Math.pow(d, sharp)); }
      return clamp(h + rough * detail(t * count * 2.2), 0, 1.2);
    };
  }

  // 같은 능선을 여러 번 따라 그릴 때: 한 번 구한 높이는 적어 두고 다시 쓴다
  function traced(y, step){
    const known = new Map();
    return x => { const i = Math.round(x / step); let v = known.get(i); if(v === undefined) known.set(i, v = y(x)); return v; };
  }

  // 능선 아래를 채우는 도형. y(x)는 화면 좌표를 돌려준다
  function land(ctx, W, H, y, step){
    ctx.beginPath();
    ctx.moveTo(-20, H + 40);
    for(let x = -20; x <= W + 20 + step; x += step) ctx.lineTo(x, y(x));
    ctx.lineTo(W + 40, H + 40);
    ctx.closePath();
  }

  const unit = (W, H) => Math.min(Math.max(W, H * .9), H * 1.7); // 풍경의 가로 눈금. 세로 화면에서도 언덕이 뾰족해지지 않는다

  function sky(ctx, W, H, p){
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, p.sky[0]); g.addColorStop(.5, p.sky[1]); g.addColorStop(1, p.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function disc(ctx, x, y, r, color){
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = color; ctx.fill();
  }

  // 해와 달 둘레로 옅게 번지는 빛
  function halo(ctx, x, y, r, color, alpha){
    const g = ctx.createRadialGradient(x, y, r * .9, x, y, r * 2.4);
    g.addColorStop(0, rgba(color, alpha)); g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
  }

  const SCENES = {
    // 종이: 오려 붙인 언덕. 겹마다 얇은 그림자와 밝은 종이 단면이 있다
    *paper(ctx, W, H, p, geo, rnd, night){
      const u = unit(W, H), k = H / 800;
      ctx.save();
      ctx.shadowColor = rgba(night ? '#000000' : '#7a5b38', night ? .5 : .22);
      ctx.shadowBlur = 26 * k * geo.dpr; ctx.shadowOffsetY = 5 * k * geo.dpr;
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      ctx.shadowOffsetY = -3 * k * geo.dpr;
      for(const [i, base] of [.635, .70, .765, .835, .905].entries()){
        yield;
        const f = ridge(rnd, [[.55, .62], [1.25, .30], [2.6, .08]]);
        const amp = H * lerp(.050, .034, i / 4);
        const y = x => H * base + amp * f(x / u);
        land(ctx, W, H, y, 6);
        ctx.shadowColor = rgba(night ? '#000000' : '#6b4d2c', night ? .42 : .20);
        ctx.fillStyle = p.layers[i]; ctx.fill();
        ctx.save(); ctx.shadowColor = 'transparent';
        ctx.lineWidth = Math.max(1, 1.3 * k); ctx.strokeStyle = rgba('#ffffff', night ? .07 : .42); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    },

    // 안개: 뒤로 갈수록 옅어지는 산줄기, 산자락마다 안개가 차오른다
    *mist(ctx, W, H, p, geo, rnd, night){
      const u = unit(W, H);
      halo(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc, night ? .10 : .75);
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      for(const [i, base] of [.60, .67, .745, .825, .90].entries()){
        yield;
        const tall = H * lerp(.20, .125, i / 4);
        const h = mountains(rnd, W / u, { count: lerp(5, 2.6, i / 4), sharp: 1.12, wide: 1.25, rough: .10 });
        const y = x => H * base - tall * h(x / u);
        land(ctx, W, H, y, 3);
        const g = ctx.createLinearGradient(0, H * base - tall, 0, H * (base + .085));
        const fog = mix(p.sky[2], p.layers[i], night ? .30 : .10);
        g.addColorStop(0, p.layers[i]); g.addColorStop(.45, mix(p.layers[i], fog, .30)); g.addColorStop(1, fog);
        ctx.fillStyle = g; ctx.fill();
      }
      const g = ctx.createLinearGradient(0, H * .86, 0, H);
      g.addColorStop(0, rgba(p.layers[2], 0)); g.addColorStop(1, rgba(p.layers[2], night ? .6 : .55));
      ctx.fillStyle = g; ctx.fillRect(0, H * .86, W, H * .14);
    },

    // 숲: 겹겹이 선 전나무 숲
    *forest(ctx, W, H, p, geo, rnd, night){
      const u = unit(W, H);
      halo(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc, night ? .10 : .7);
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      const fir = (x, y, h) => {           // 층층이 처진 가지를 가진 나무 한 그루
        const w = h * lerp(.17, .23, rnd()), tiers = 6 + Math.floor(rnd() * 3);
        ctx.moveTo(x, y - h);
        for(let side = 1; side >= -1; side -= 2){
          const steps = [];
          for(let t = 1; t <= tiers; t++){
            const d = t / tiers, reach = w * Math.pow(d, .85);
            steps.push([reach * lerp(.88, 1.08, rnd()), -h * (1 - d) + h * .02], [reach * .46, -h * (1 - d) - h * .015]);
          }
          steps.pop();
          const list = side > 0 ? steps : steps.reverse();
          list.forEach(([dx, dy]) => ctx.lineTo(x + side * dx, y + dy));
        }
        ctx.closePath();
      };
      for(const [i, base] of [.60, .675, .755, .845, .945].entries()){
        yield;
        const f = ridge(rnd, [[.6, .7], [1.7, .3]]);
        const y = x => H * base + H * .022 * f(x / u);
        const g = ctx.createLinearGradient(0, H * (base - .14), 0, H * (base + .10));
        g.addColorStop(0, p.layers[i]); g.addColorStop(.55, p.layers[i]); g.addColorStop(1, mix(p.layers[i], p.sky[2], night ? .25 : .5));
        ctx.fillStyle = g;
        land(ctx, W, H, y, 8); ctx.fill();
        const size = H * lerp(.055, .15, i / 4);
        ctx.beginPath();
        const crowd = noise(rnd, 3, .6);
        let trees = 0;
        for(let x = -size * rnd(); x < W + size;){
          const c = clamp(.5 + crowd(x / u * 5) * 1.1, 0, 1);          // 0이면 트인 곳, 1이면 빽빽한 곳
          fir(x, y(x) + size * .06, size * lerp(.45, 1.22, clamp(c * .75 + rnd() * .5 - .15, 0, 1)));
          x += size * lerp(.85, .17, c) * lerp(.75, 1.3, rnd());
          if(++trees % 12 === 0) yield;
        }
        ctx.fill();
      }
    },

    // 벚꽃: 둥근 언덕과, 옆에서 뻗어 든 꽃가지
    *blossom(ctx, W, H, p, geo, rnd, night){
      const u = unit(W, H);
      halo(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc, night ? .12 : .8);
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      for(const [i, base] of [.66, .73, .80, .875, .945].entries()){
        yield;
        const f = ridge(rnd, [[.7, .66], [1.6, .28], [3.1, .05]]);
        const y = x => H * base + H * .040 * f(x / u);
        const g = ctx.createLinearGradient(0, H * (base - .05), 0, H * (base + .13));
        g.addColorStop(0, p.layers[i]); g.addColorStop(1, mix(p.layers[i], p.sky[2], night ? .3 : .45));
        ctx.fillStyle = g; land(ctx, W, H, y, 6); ctx.fill();
      }
      if(geo.small) return;
      yield;
      const wood = mix(p.layers[4], p.ink, night ? .16 : .34), tips = [];
      ctx.lineCap = 'round'; ctx.strokeStyle = wood;
      const grow = (x, y, a, len, w, depth) => {
        const bend = (rnd() - .5) * .5, x2 = x + Math.cos(a + bend) * len, y2 = y + Math.sin(a + bend) * len;
        ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + Math.cos(a) * len * .5, y + Math.sin(a) * len * .5, x2, y2); ctx.stroke();
        for(let t = .35; t < 1; t += .22) if(depth < 3) tips.push([lerp(x, x2, t) + (rnd() - .5) * 8, lerp(y, y2, t) + (rnd() - .5) * 8]);
        if(!depth){ tips.push([x2, y2]); return; }
        grow(x2, y2, a + bend * .5 + lerp(-.2, .15, rnd()), len * .80, w * .72, depth - 1);
        if(rnd() < .92) grow(x2, y2, a + (rnd() < .5 ? -1 : 1) * lerp(.45, .85, rnd()), len * .62, w * .55, depth - 1);
      };
      const s = clamp(Math.min(W, H) / 800, .5, 1.15), side = W * .5 - geo.cube.size * .5;
      const reach = clamp(side / (330 * s), .55, 1.15);
      grow(W + 14, H * .30, Math.PI * .955, 96 * s * reach, 7.5 * s, 4);
      if(!geo.flat) grow(-14, H * .47, -Math.PI * .10, 64 * s * reach, 5 * s, 3);
      const petal = [mix(p.disc, p.accent, night ? .28 : .10), mix(p.disc, p.accent, night ? .42 : .24), mix(p.disc, p.accent, night ? .56 : .40)];
      for(const [i, [x, y]] of tips.entries()){
        if(i % 8 === 0) yield;
        const n = 1 + Math.floor(rnd() * 3);
        for(let i = 0; i < n; i++) flower(ctx, x + (rnd() - .5) * 26 * s, y + (rnd() - .5) * 22 * s, lerp(4.5, 8.8, rnd()) * s, rnd() * TAU, petal[Math.floor(rnd() * 3)], rgba(p.accent, .55), rnd() < .3);
      }
    },

    // 바다: 수평선과 물결, 물 위로 길게 내려온 빛
    *sea(ctx, W, H, p, geo, rnd, night){
      const top = Math.round(H * .60), k = H / 800;
      halo(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc, night ? .12 : .8);
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      const g = ctx.createLinearGradient(0, top, 0, H);
      p.layers.forEach((c, i) => g.addColorStop(i / 4, c));
      ctx.fillStyle = g; ctx.fillRect(0, top, W, H - top);
      ctx.fillStyle = rgba(p.disc, night ? .16 : .55); ctx.fillRect(0, top, W, Math.max(1, 1.2 * k));
      ctx.lineCap = 'round';
      yield;
      for(let i = 0; i < 46; i++){        // 빛이 부서지는 길
        const t = Math.pow((i + .5) / 46, 1.25), y = top + 5 * k + (H - top) * t, spread = geo.sun.r * lerp(.55, 1.0, t);
        const n = 1 + Math.floor(rnd() * 2);
        for(let j = 0; j < n; j++){
          const w = spread * lerp(.12, .62, rnd()) * lerp(1, .8, t), x = geo.sun.x + (rnd() + rnd() - 1) * spread * .72;
          ctx.strokeStyle = rgba(p.disc, lerp(night ? .34 : .72, night ? .06 : .14, t) * lerp(.5, 1, rnd()));
          ctx.lineWidth = lerp(1, 2.6, t) * k; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x + w / 2, y); ctx.stroke();
        }
      }
      for(let i = 0; i < 6; i++){         // 앞으로 올수록 커지는 물결 띠
        yield;
        const t = i / 5, base = lerp(top + 26 * k, H * .965, Math.pow(t, 1.25)), len = lerp(90, 300, t) * k, amp = lerp(1.6, 8, t) * k, phase = rnd() * TAU;
        const y = x => { const q = x / len + phase; return base + amp * (Math.abs(Math.sin(q * Math.PI)) * -1.3 + .5 * Math.sin(q * 1.7)); };
        land(ctx, W, H, y, 3);
        ctx.fillStyle = rgba(i < 2 ? p.layers[Math.min(4, i + 1)] : p.layers[Math.min(4, i)], lerp(.35, .55, t)); ctx.fill();
        ctx.lineWidth = lerp(.8, 1.4, t) * k; ctx.strokeStyle = rgba(p.disc, night ? .10 : .34); ctx.stroke();
      }
    },

    // 먹: 번진 먹으로 그린 산수화와 붉은 낙관
    *ink(ctx, W, H, p, geo, rnd, night){
      const u = unit(W, H);
      halo(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc, night ? .10 : .35);
      disc(ctx, geo.sun.x, geo.sun.y, geo.sun.r, p.disc);
      for(const [i, base] of [.615, .70, .79, .88].entries()){
        yield;
        const tall = H * lerp(.30, .15, i / 3);
        const h = mountains(rnd, W / u, { count: lerp(6.5, 2.4, i / 3), sharp: lerp(.92, 1.1, i / 3), wide: lerp(.95, 1.3, i / 3), rough: lerp(.11, .08, i / 3) });
        const y = x => H * base - tall * h(x / u);
        const line = traced(y, 2), tone = p.layers[night ? i : i + 1], under = mix(p.sky[2], p.layers[night ? 4 : 0], night ? .15 : .10);
        const wet = noise(rnd, 3, .55), dry = noise(rnd, 4, .7);
        for(let x = -20; x <= W + 22; x += 2){ line(x); if(x % 160 === 0) yield; }   // 높이를 미리 구해 둔다
        land(ctx, W, H, line, 2); ctx.fillStyle = under; ctx.fill();                // 뒤쪽 산을 가리는 여백
        ctx.save(); ctx.clip();
        const stroke = washed(tone);
        for(let x = -2; x < W + 2; x += 2){                                          // 등성이는 짙게, 산자락은 물에 풀리듯 옅게
          const top = line(x), t = x / u, w = .5 + .5 * wet(t * 9), d = lerp(.07, .19, w) * H;
          ctx.globalAlpha = lerp(.62, .95, .5 + .5 * dry(t * 34));
          const over = Math.min(BRIM, 2 * WASH / d);
          ctx.drawImage(stroke, 0, BRIM - over, 1, WASH + over, x, top - 2, 2.6, d + 2);
          if(x % 160 === 158) yield;
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'round';
        for(let j = 0; j < 90 * W / u; j++){                                         // 바위 결: 마른 붓으로 그은 짧은 선
          if(j % 30 === 0) yield;
          const x = rnd() * W, slope = y(x + 4) - y(x - 4), top = y(x) + H * .004 + rnd() * rnd() * H * .075, l = H * lerp(.008, .034, rnd());
          ctx.strokeStyle = rgba(tone, lerp(.05, .30, rnd())); ctx.lineWidth = lerp(.6, 2.4, rnd());
          ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + Math.sign(slope) * l * .25, top + l * .5, x + Math.sign(slope) * l * .7, top + l); ctx.stroke();
        }
        ctx.restore();
      }
      if(geo.small) return;
      const k = clamp(H / 800, .6, 1.2), birds = [[0, 0, 9], [20, 9, 7], [38, 3, 6], [31, 20, 5]];
      ctx.strokeStyle = rgba(p.ink, night ? .45 : .6); ctx.lineCap = 'round';
      birds.forEach(([dx, dy, s]) => {                                              // 멀리 나는 새
        const x = geo.sun.x + geo.sun.r * .95 + dx * k, y = geo.sun.y - geo.sun.r * .55 + dy * k; ctx.lineWidth = 1.4 * k;
        ctx.beginPath(); ctx.moveTo(x - s * k, y - s * .38 * k); ctx.quadraticCurveTo(x - s * .35 * k, y - s * .5 * k, x, y); ctx.quadraticCurveTo(x + s * .35 * k, y - s * .5 * k, x + s * k, y - s * .38 * k); ctx.stroke();
      });
      if(geo.seal){                                                                 // 낙관: 3×3 큐브를 새긴 도장
        const { x, y, s } = geo.seal;
        ctx.fillStyle = p.accent; ctx.globalAlpha = .88; roundRect(ctx, x, y, s, s, s * .12); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = p.sky[2];
        const pad = s * .17, c = (s - pad * 2) / 3;
        for(let i = 0; i < 9; i++) if(i !== 2 && i !== 6){ roundRect(ctx, x + pad + (i % 3) * c + c * .09, y + pad + Math.floor(i / 3) * c + c * .09, c * .82, c * .82, c * .12); ctx.fill(); }
      }
    }
  };

  // 위는 짙고 아래로 갈수록 물에 풀리는 붓 자국 한 줄. 줄마다 새로 만들지 않고 이 그림을 늘여 찍는다
  const WASH = 256, BRIM = 96;             // 옅어지는 부분의 길이와, 그 위로 이어지는 가장 짙은 부분의 길이
  function washed(tone){
    const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = BRIM + WASH;
    const c = canvas.getContext('2d'), g = c.createLinearGradient(0, BRIM, 0, BRIM + WASH);
    g.addColorStop(0, tone); g.addColorStop(.16, rgba(tone, .74)); g.addColorStop(.5, rgba(tone, .28)); g.addColorStop(1, rgba(tone, 0));
    c.fillStyle = g; c.fillRect(0, 0, 1, BRIM + WASH);
    return canvas;
  }

  function roundRect(ctx, x, y, w, h, r){
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // 다섯 잎 벚꽃. bud면 봉오리만 그린다
  function flower(ctx, x, y, r, turn, color, core, bud){
    ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillStyle = color;
    if(bud){ ctx.beginPath(); ctx.ellipse(0, 0, r * .42, r * .6, 0, 0, TAU); ctx.fill(); ctx.restore(); return; }
    for(let i = 0; i < 5; i++){
      ctx.rotate(TAU / 5);
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.bezierCurveTo(r * .62, -r * .25, r * .55, -r * 1.02, r * .10, -r * .98);
      ctx.lineTo(0, -r * .84); ctx.lineTo(-r * .10, -r * .98);
      ctx.bezierCurveTo(-r * .55, -r * 1.02, -r * .62, -r * .25, 0, 0); ctx.fill();
    }
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, r * .17, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 종이결처럼 아주 고운 입자. 넓은 단색 면이 띠지지 않고 부드러워 보이게 한다
  let grainTile = null;
  function grain(ctx, W, H, alpha){
    if(!grainTile){
      grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 160;
      const c = grainTile.getContext('2d'), data = c.createImageData(160, 160), rnd = random(77);
      for(let i = 0; i < data.data.length; i += 4){
        const v = rnd() < .5 ? 0 : 255;
        data.data[i] = data.data[i + 1] = data.data[i + 2] = v; data.data[i + 3] = rnd() * 255;
      }
      c.putImageData(data, 0, 0);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha;
    ctx.fillStyle = ctx.createPattern(grainTile, 'repeat'); ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  /** 한 걸음씩 그리는 붓. next()를 부를 때마다 조금씩 그린다.
      cube: {x, y, size} 큐브가 놓인 자리. 해와 달은 늘 큐브 뒤에서 살짝 비켜 떠 있다 */
  function* brush(canvas, W, H, dpr, theme, night, cube, small){
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d', { alpha: false }), p = night ? theme.night : theme.day;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const size = cube.size, geo = {
      dpr, cube, small, flat: H <= 520,   // flat: 가로로 눕힌 휴대폰. 왼쪽에 글자가 놓인다
      sun: { x: cube.x + size * .47, y: cube.y - size * .10, r: size * .41 },
      seal: small || W < 560 || H <= 520 ? null : { x: W - 84, y: H * .60, s: 30 }
    };
    sky(ctx, W, H, p);
    yield;
    yield* SCENES[theme.scene](ctx, W, H, p, geo, random(theme.name.charCodeAt(0) * 31 + 5), night);
    yield;
    grain(ctx, W, H, night ? .028 : .038);
  }
  function paint(...args){ for(const step of brush(...args)); }

  CUBEX.backdrop = { brush, paint };
})();
