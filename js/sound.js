/* 소리: 배경음악과 효과음을 함께 다룬다.
   음악은 assets/audio의 녹음 파일을, 효과음은 테마의 재질에 맞춰 그 자리에서 만들어 쓴다.
   브라우저는 사용자가 화면을 한 번 건드리기 전에는 소리를 내지 못하게 하므로, 첫 조작 때 켜진다. */
(function(){
  'use strict';
  const { saved, util: { clamp, lerp, random, inSpareTime } } = CUBEX;

  // ---------- 믹서 ----------
  // 음악: 곡 → 먹먹하게(tone) → 잠깐 낮추기(duck) → 음악 크기 ┐
  // 효과음: 소리 → 효과음 크기 ───────────────────────────────┴→ 전체 → 안전장치 → 스피커
  let ctx = null, master, musicVolume, sfxVolume, tone, duck, friction = null;

  const loudness = percent => Math.pow(clamp(percent, 0, 100) / 100, 1.7); // 귀에는 이 곡선이 고르게 커지는 것으로 들린다
  const glide = (param, value, time = .06) => param.setTargetAtTime(value, ctx.currentTime, time);
  const audible = () => !saved.muted && (saved.music > 0 || saved.sfx > 0);
  const live = () => ctx && ctx.state === 'running' && !saved.muted;

  function start(){
    if(ctx){ wake(); return; }
    if(!audible()) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if(!Context) return;
    try{
      if(navigator.audioSession) navigator.audioSession.type = 'ambient'; // 듣고 있던 다른 음악을 끊지 않는다
      ctx = new Context();
    }catch(e){ ctx = null; return; }
    master = ctx.createGain();
    musicVolume = ctx.createGain();
    sfxVolume = ctx.createGain();
    tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = muffled ? 380 : OPEN; tone.Q.value = .4;
    duck = ctx.createGain(); duck.gain.value = muffled ? .55 : 1;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 4; limiter.ratio.value = 14; limiter.attack.value = .002; limiter.release.value = .12;
    tone.connect(duck); duck.connect(musicVolume); musicVolume.connect(master);
    sfxVolume.connect(master); master.connect(limiter); limiter.connect(ctx.destination);
    master.gain.value = saved.muted ? 0 : 1;
    musicVolume.gain.value = loudness(saved.music);
    sfxVolume.gain.value = loudness(saved.sfx);
    rehearse();
    wake();
    if(wanted) play(wanted, { fade: 1.6 });
  }

  // 들리지 않을 때는 아예 멈춰 배터리를 아낀다
  let napping = 0;
  function wake(){
    if(!ctx) return;
    clearTimeout(napping);
    if(!document.hidden && audible()){ if(ctx.state !== 'running') ctx.resume().catch(() => {}); }
    else napping = setTimeout(() => ctx.suspend().catch(() => {}), document.hidden ? 0 : 400);
  }

  for(const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
    window.addEventListener(type, () => { if(!ctx || (ctx.state !== 'running' && audible())) start(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', wake);

  // 설정에서 크기를 바꾸거나 소리를 껐을 때
  function refresh(){
    if(!ctx){ if(audible()) start(); return; }
    wake();
    glide(master.gain, saved.muted ? 0 : 1, .04);
    glide(musicVolume.gain, loudness(saved.music));
    glide(sfxVolume.gain, loudness(saved.sfx));
  }

  // ---------- 음악 ----------
  // 반복되는 곡은 네 마디(13.3초)씩 잘라 담았다. 2분짜리 곡을 통째로 풀면 47MB나 되고 그 순간 화면도 멈칫하므로,
  // 들려줄 때가 되기 전에 한 토막씩만 푼다. 토막 앞뒤에는 이웃한 소리가 덧대어 있어서, 살짝 겹쳐 이으면 한 곡으로 들린다.
  const PART = 40 / 3, LEAD = .1;         // 한 토막의 길이와 그 앞에 덧댄 길이(초)
  const EARLY = .06, LAP = .03;           // 박자보다 이만큼 먼저, 이만큼 겹쳐서 다음 토막으로 넘어간다
  const BEAT = 60 / 144, OPEN = 20000;
  const STING = { clear: .95, done: .9 }; // 완성했을 때 나오는 짧은 음악의 크기
  let wanted = null, playing = null;

  function fetchTrack(name){
    if(CUBEX.audioData[name]) return Promise.resolve();
    return new Promise((ok, fail) => {
      const script = document.createElement('script');
      script.src = `assets/audio/${name}.js`;
      script.onload = () => { script.remove(); CUBEX.audioData[name] ? ok() : fail(new Error(name)); };
      script.onerror = () => { script.remove(); fail(new Error(name)); };
      document.head.appendChild(script);
    });
  }
  const fetching = {};
  const ready = name => fetching[name] || (fetching[name] = fetchTrack(name).then(() => [].concat(CUBEX.audioData[name])).catch(e => { delete fetching[name]; throw e; }));

  // i번째 토막을 푼다. 푸는 일은 브라우저가 뒤에서 한다
  const opened = new Map();
  function open(name, i){
    const key = `${name} ${i}`;
    if(!opened.has(key)) opened.set(key, ready(name).then(parts => {
      const text = atob(parts[i]), bytes = new Uint8Array(text.length);
      for(let k = 0; k < text.length; k++) bytes[k] = text.charCodeAt(k);
      return new Promise((ok, fail) => { const p = ctx.decodeAudioData(bytes.buffer, ok, fail); if(p) p.catch(() => {}); });
    }).catch(e => { opened.delete(key); throw e; }));
    return opened.get(key);
  }

  /** 곡을 바꾼다. onBeat면 지금 곡의 박자에 맞춰 이어 붙인다 (출발 전 박동 → 본곡) */
  function play(name, { fade = .9, onBeat = false } = {}){
    wanted = name;
    if(!ctx || (playing && playing.name === name)) return;
    if(!name){ fadeOut(playing, fade); playing = null; return; }
    open(name, 0).then(buffer => {
      if(wanted !== name || (playing && playing.name === name)) return;
      // 들어올 때와 나갈 때의 크기를 따로 두어, 들어오는 도중에 나가도 소리가 튀지 않는다
      const rise = ctx.createGain(), fall = ctx.createGain(), old = playing;
      let when = ctx.currentTime + .03;
      if(onBeat && old && old.beat) when = old.origin + Math.ceil((when - old.origin) / BEAT) * BEAT;
      rise.connect(fall); fall.connect(tone);
      rise.gain.setValueAtTime(0, when); rise.gain.linearRampToValueAtTime(1, when + (onBeat ? .008 : fade));
      playing = { name, rise, fall, origin: when, beat: name !== 'calm', sources: new Set(), over: false };
      splice(playing, 0, buffer);
      follow(playing, 1);
      fadeOut(old, onBeat ? .3 : fade, when);
      if(name === 'wait') open('rush', 0).catch(() => {});     // 첫 층을 돌리면 바로 이어지도록 미리 풀어 둔다
      if(name === 'calm') opened.clear();                      // 타임어택에서 쓰던 곡은 비운다
    }).catch(() => {});
  }

  // 처음부터 세어 i번째 차례의 토막을 앞 토막에 이어 붙인다
  function splice(track, i, buffer){
    const source = ctx.createBufferSource(), gain = ctx.createGain(), from = track.origin + i * PART - EARLY, to = from + PART;
    source.buffer = buffer; source.connect(gain); gain.connect(track.rise);
    if(!i) source.start(track.origin, LEAD + EARLY);
    else {
      const late = Math.max(0, ctx.currentTime + .005 - from);  // 기기가 바빠 늦었으면 그만큼 건너뛰어 박자를 지킨다
      gain.gain.setValueAtTime(0, from + late); gain.gain.linearRampToValueAtTime(1, from + late + LAP);
      source.start(from + late, LEAD + late);
    }
    gain.gain.setValueAtTime(1, to); gain.gain.linearRampToValueAtTime(0, to + LAP);
    source.stop(to + LAP + .01);
    track.sources.add(source);
    source.onended = () => { track.sources.delete(source); follow(track, i + 2); };   // 다음 토막은 이미 이어 두었으니, 그다음 것을 준비한다
  }
  function follow(track, i){
    if(track.over) return;
    ready(track.name).then(parts => open(track.name, i % parts.length).then(buffer => {
      if(parts.length > 1){ opened.delete(`${track.name} ${i % parts.length}`); opened.delete(`${track.name} 0`); }   // 이어 붙인 토막은 다 들리고 나면 메모리에서 비워진다
      if(!track.over) splice(track, i, buffer);
    })).catch(() => {});
  }

  function fadeOut(track, time, when){
    if(!track) return;
    track.over = true;
    const from = Math.max(when || 0, ctx.currentTime), g = track.fall.gain;
    g.setValueAtTime(1, from); g.linearRampToValueAtTime(0, from + time);
    track.sources.forEach(source => source.stop(from + time + .05));
  }

  // 일시정지 중에는 옆방에서 들리는 것처럼 먹먹하게 낮춘다
  let muffled = false;
  function setMuffled(on){
    if(muffled === on) return;
    muffled = on;
    if(!ctx) return;
    const t = ctx.currentTime;
    tone.frequency.cancelScheduledValues(t);
    tone.frequency.setValueAtTime(Math.max(60, tone.frequency.value), t);
    tone.frequency.exponentialRampToValueAtTime(on ? 380 : OPEN, t + (on ? .35 : .5));
    glide(duck.gain, on ? .55 : 1, .12);
  }

  // 완성했을 때 나오는 짧은 음악. 놀이 모드에서는 흐르던 음악을 잠깐 낮추고 그 위에 얹는다.
  // 배경음악만 꺼 둔 사람에게는 효과음으로 들려준다
  function sting(name, lower){
    if(!live()) return;
    open(name, 0).then(buffer => {
      if(!live()) return;
      const source = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime + .02;
      source.buffer = buffer; gain.gain.value = STING[name];
      source.connect(gain); gain.connect(saved.music ? musicVolume : sfxVolume);
      source.start(t);
      if(lower){
        duck.gain.cancelScheduledValues(t);
        duck.gain.setTargetAtTime(.28, t, .12);
        duck.gain.setTargetAtTime(1, t + 3.4, .7);
      }
    }).catch(() => {});
  }

  // ---------- 효과음 만들기 ----------
  // 부딪힌 물체는 저마다의 진동수로 울리다 잦아든다. 재질마다 다른 진동수와 여운을 겹쳐 '딸깍'을 만든다.
  const MATERIALS = {
    plastic: { f: [310, 860, 1480, 2350, 3700, 5200], t: [22, 11, 8, 6, 4, 3], a: [.75, .8, .6, .5, .36, .22], noise: .34, bright: .62 },
    soft:    { f: [270, 700, 1200, 1900], t: [18, 9, 6, 4], a: [1, .5, .22, .10], noise: .16, bright: .30 },
    wood:    { f: [240, 620, 1130, 1760, 2600], t: [45, 28, 16, 9, 5], a: [.7, 1, .55, .32, .18], noise: .16, bright: .40 },
    pebble:  { f: [520, 1340, 2480, 3900], t: [18, 16, 10, 6], a: [.7, .85, .45, .22], noise: .18, bright: .5 },
    glass:   { f: [980, 1890, 2790, 4300, 6200], t: [40, 55, 40, 25, 15], a: [.45, .55, .42, .28, .16], noise: .16, bright: .8 },
    stone:   { f: [180, 430, 1050, 2100, 3400, 5600], t: [38, 30, 14, 8, 5, 3], a: [.6, .5, .8, .62, .42, .26], noise: .26, bright: .75 }
  };
  const VARIANTS = 6;
  let material = 'plastic', last = -1, rehearsed = false;

  // 파형은 화면이 뜬 뒤 틈틈이 만들어 두고, 처음 쓸 때 버퍼에 담는다
  const RATE = 44100;
  function wave(seconds, fill){
    const data = new Float32Array(Math.ceil(seconds * RATE));
    fill(data);
    return { data, buffer: null };
  }
  function toBuffer(w){
    if(!w.buffer){ w.buffer = ctx.createBuffer(1, w.data.length, RATE); w.buffer.getChannelData(0).set(w.data); }
    return w.buffer;
  }
  function normalize(data, peak){
    let m = 0;
    for(let i = 0; i < data.length; i++) m = Math.max(m, Math.abs(data[i]));
    if(m) for(let i = 0; i < data.length; i++) data[i] *= peak / m;
  }

  // 잦아드는 소리굽쇠 하나를 from 자리부터 더한다. 사인파는 앞의 두 값으로 다음 값을 셈할 수 있어, 값마다 sin을 부르지 않아도 된다
  function ring(data, from, freq, seconds, amp, phase = 0, rise = 0){
    const w = 2 * Math.PI * freq / RATE, twice = 2 * Math.cos(w), decay = Math.exp(-1 / (seconds * RATE));
    let before = Math.sin(phase - w), now = Math.sin(phase);
    for(let k = 0; from + k < data.length && amp > 1e-5; k++){
      data[from + k] += amp * now * (k < rise ? k / rise : 1);
      amp *= decay;
      const next = twice * now - before; before = now; now = next;
    }
  }
  function strike(data, m, rnd, at, power){
    const from = Math.floor(at * RATE);
    m.f.forEach((f, i) => {
      const freq = f * lerp(.965, 1.035, rnd()), phase = rnd() * .6;
      ring(data, from, freq, m.t[i] / 1000, m.a[i] * lerp(.8, 1.15, rnd()) * power, phase, RATE * .00035);
    });
    let low = 0, amp = m.noise * power;         // 닿는 순간의 짧은 마찰음
    const decay = Math.exp(-1 / (.0016 * RATE));
    for(let k = 0; from + k < data.length && amp > 1e-4; k++){ low += (rnd() * 2 - 1 - low) * m.bright; data[from + k] += low * amp * 1.6; amp *= decay; }
  }

  // 재질마다 조금씩 다른 딸깍 소리를 여섯 개씩 둔다
  const clicks = {};
  function clicksOf(name){ return clicks[name] || (clicks[name] = { list: [], rnd: random(name.length * 97 + 11) }); }
  function addClick({ list, rnd }, name){
    const m = MATERIALS[name];
    list.push(wave(.26, data => {
      strike(data, m, rnd, 0, 1);
      strike(data, m, rnd, lerp(.004, .010, rnd()), lerp(.25, .42, rnd()));       // 조각 아홉 개가 아주 살짝 어긋나며 맞물린다
      normalize(data, .62);
      const fade = Math.floor(RATE * .02);
      for(let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;
    }));
  }
  function* fillClicks(name){ for(const set = clicksOf(name); set.list.length < VARIANTS;){ addClick(set, name); yield; } }

  // 낮은 종 모양 음색: 마림바처럼 짧은 것(tok)과 종처럼 긴 것(bell). A음으로 만들어 두고 빠르기로 음높이를 바꾼다
  const BELLS = {
    tok: [.34, [[1, 1, .060], [3.93, .20, .016], [9.2, .06, .006]]],
    bell: [1.5, [[1, 1, .34], [2.756, .26, .16], [5.40, .10, .07], [.5, .18, .30]]]
  };
  const tones = {};
  const toneOf = kind => tones[kind] || (tones[kind] = wave(BELLS[kind][0], data => {
    BELLS[kind][1].forEach(([ratio, amp, decay]) => ring(data, 0, 880 * ratio, decay, amp));
    const attack = RATE * .002;
    for(let k = 0; k < attack; k++) data[k] *= k / attack;
    for(let k = 0; k < RATE * .02; k++) data[data.length - 1 - k] *= k / (RATE * .02);
    normalize(data, .6);
  }));
  let noise = null;
  const hiss = () => noise || (noise = wave(1.2, data => { const rnd = random(5); let a = 0; for(let i = 0; i < data.length; i++){ a += (rnd() * 2 - 1 - a) * .7; data[i] = a; } }));

  // 쓰기 전에 틈틈이 만들어 둔다. 아직 못 만든 소리가 필요해지면 그 자리에서 만든다
  function rehearse(){
    if(rehearsed) return;
    rehearsed = true;
    inSpareTime(function*(){ yield* fillClicks(material); toneOf('tok'); yield; hiss(); yield; toneOf('bell'); });
  }

  function voice(source, { volume = 1, rate = 1, pan = 0, delay = 0, filter = null }){
    const node = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime + delay;
    node.buffer = toBuffer(source); node.playbackRate.value = rate; gain.gain.value = volume;
    let out = node;
    if(filter){ const f = ctx.createBiquadFilter(); f.type = filter[0]; f.frequency.value = filter[1]; f.Q.value = filter[2]; out.connect(f); out = f; }
    out.connect(gain); out = gain;
    if(pan && ctx.createStereoPanner){ const p = ctx.createStereoPanner(); p.pan.value = pan; out.connect(p); out = p; }
    out.connect(sfxVolume);
    node.start(t);
    return { node, gain, t };
  }
  const NOTE = { D: 587.33, F: 698.46, G: 783.99, A: 880, C: 1046.5, D2: 1174.66, Fs: 1479.98, A2: 1760, D3: 2349.32 };
  const note = (kind, name, volume, delay = 0, pan = 0) => voice(toneOf(kind), { volume, rate: NOTE[name] / 880, delay, pan });

  // 스치는 바람 소리. from에서 to로 음색이 미끄러진다
  function air(volume, seconds, from, to, delay = 0){
    const { node, gain, t } = voice(hiss(), { volume: 0, delay, rate: 1 }), f = ctx.createBiquadFilter();
    node.disconnect(); node.connect(f); f.connect(gain);
    f.type = 'bandpass'; f.Q.value = .8;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(volume, t + seconds * .35); gain.gain.linearRampToValueAtTime(0, t + seconds);
    node.stop(t + seconds + .02);
  }

  function click(volume, rate, pan, delay){
    const set = clicksOf(material);
    if(!set.list.length) addClick(set, material);
    let i; do i = Math.floor(shuffle() * set.list.length); while(i === last && set.list.length > 1); last = i;
    voice(set.list[i], { volume: volume * lerp(.86, 1, shuffle()), rate: rate * lerp(.97, 1.03, shuffle()), pan, delay });
  }
  const shuffle = random(2024);

  // 층마다 정해진 음이 아주 작게 섞인다. 음악의 으뜸음들이라 어떤 순서로 돌려도 음악과 어울린다
  const LAYER_NOTE = { x: ['D', 'F', 'A'], y: ['F', 'G', 'C'], z: ['D', 'G', 'A'] };

  // 이름은 언제 나는 소리인지를 뜻한다
  const effects = {
    turn({ axis, layer, pan = 0, delay = .045 }){
      air(.07, delay + .05, 1500, 3200);
      click(.86, 1, pan, delay);
      note('tok', LAYER_NOTE[axis][layer + 1], .13, delay, pan);
    },
    release(){ click(.34, .84, 0, .05); },                                   // 돌리다 말고 놓았을 때
    undo({ pan = 0 } = {}){ air(.06, .10, 3000, 1300); click(.62, .86, pan, .045); },
    scramble({ step, pan = 0 }){ click(.42, lerp(.92, 1.10, step), pan, 0); },
    view(){ air(.26, .20, 420, 1250); },
    tap(){ note('tok', 'A', .22); },
    sample(){ click(.86, 1, 0, 0); },                                         // 효과음 크기를 맞춰 볼 때
    on(){ note('tok', 'F', .22); note('tok', 'C', .22, .07); },
    off(){ note('tok', 'C', .20); note('tok', 'F', .20, .07); },
    open(){ air(.10, .22, 700, 2100); note('tok', 'G', .13, .03); },
    close(){ air(.09, .20, 1900, 700); note('tok', 'D', .12, .02); },
    pause(){ note('tok', 'A', .24); note('tok', 'D', .24, .09); },
    resume(){ note('tok', 'D', .24); note('tok', 'A', .24, .09); },
    theme(){ click(.8, 1, 0, 0); note('bell', 'F', .13, .02); note('bell', 'A', .12, .10); note('bell', 'C', .11, .18); },
    record(){ ['D', 'A', 'D2', 'Fs', 'A2', 'D3'].forEach((n, i) => note('bell', n, .16, i * .075, (i % 2 ? .3 : -.3))); }
  };
  function sfx(name, options){
    if(!live() || !saved.sfx || document.hidden) return;
    effects[name](options || {});
  }

  // 손가락으로 층을 끄는 동안, 끄는 빠르기만큼 커지는 마찰음
  function drag(speed){
    if(!live() || !saved.sfx) return;
    if(!friction){
      const node = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      node.buffer = toBuffer(hiss()); node.loop = true; filter.type = 'bandpass'; filter.Q.value = 1.1; gain.gain.value = 0;
      node.connect(filter); filter.connect(gain); gain.connect(sfxVolume); node.start();
      friction = { node, filter, gain };
    }
    const v = clamp(speed / 9, 0, 1), t = ctx.currentTime, g = friction.gain.gain;   // speed는 초당 라디안
    glide(friction.filter.frequency, lerp(700, 2600, v), .03);
    g.cancelScheduledValues(t);
    g.setTargetAtTime(.16 * v, t, .018);
    g.setTargetAtTime(0, t + .06, .03);                                              // 손이 멈추면 소리도 멈춘다
  }
  function dragEnd(){
    if(!friction) return;
    const { node, gain } = friction, t = ctx.currentTime;
    friction = null;
    gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, .015);
    node.stop(t + .12);
  }

  // 화면이 뜬 뒤 한가할 때 음악 파일을 미리 받아 둔다. 지금 모드의 곡이 먼저다
  function prefetch(names){
    rehearse();
    if(!audible()) return;                 // 소리를 꺼 둔 사람은 받지 않는다. 켜면 그때 받는다
    names.reduce((p, n) => p.then(() => ready(n)).catch(() => {}), Promise.resolve());
  }

  CUBEX.sound = {
    refresh, prefetch, sfx, drag, dragEnd,
    music: play, muffle: setMuffled, sting,
    setMaterial(name){ material = name; if(rehearsed) inSpareTime(() => fillClicks(name)); },
    get context(){ return ctx; }, get playing(){ return playing && playing.name; }, get muffled(){ return muffled; },
    get mixer(){ return { master, musicVolume, sfxVolume, tone, duck }; }
  };
})();
