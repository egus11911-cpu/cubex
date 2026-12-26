/* CUBEX 공용 도구와 저장소. 모든 파일은 전역 CUBEX 아래에 자기 몫을 붙인다. */
(function(){
  'use strict';
  const CUBEX = window.CUBEX = { audioData: {} };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- 색 ----------
  function toRgb(hex){
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const toHex = rgb => '#' + rgb.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  function mix(a, b, t){
    const p = toRgb(a), q = toRgb(b);
    return toHex(p.map((v, i) => lerp(v, q[i], t)));
  }
  function rgba(hex, alpha){ return `rgba(${toRgb(hex).join(',')},${alpha})`; }

  // ---------- 움직임 ----------
  const easeInOut = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  // 살짝 넘어갔다가 제자리로 돌아오는 스냅
  function easeOutBack(t){
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }

  // 같은 씨앗이면 늘 같은 그림이 나오는 난수 (배경을 다시 그려도 모양이 변하지 않는다)
  function random(seed){
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 틈틈이 하는 일 ----------
  // 오래 걸리는 준비는 잘게 나눠, 화면이 쉬는 틈에 조금씩 한다. job은 쉬어 갈 수 있는 곳마다 yield하는 함수다
  const chores = [], SLICE = 5;            // SLICE: 한 번에 일하는 시간(ms)
  const nap = window.requestIdleCallback ? run => window.requestIdleCallback(run, { timeout: 500 }) : run => setTimeout(run, 30);
  function inSpareTime(job){
    return new Promise((done, fail) => { chores.push({ steps: job(), done, fail }); if(chores.length === 1) nap(work); });
  }
  function work(idle){
    const left = idle && !idle.didTimeout ? Math.min(idle.timeRemaining(), SLICE) : SLICE, from = performance.now();
    do{
      const { steps, done, fail } = chores[0];
      try{ const step = steps.next(); if(step.done){ chores.shift(); done(step.value); } }
      catch(e){ chores.shift(); fail(e); }
    } while(chores.length && performance.now() - from < left);
    if(chores.length) nap(work);
  }

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  CUBEX.util = {
    $: id => document.getElementById(id),
    clamp, lerp, toRgb, toHex, mix, rgba, easeInOut, easeOut, easeOutBack, random, inSpareTime,
    calmMotion: () => motionQuery.matches
  };

  // ---------- 저장소 ----------
  // 저장소가 막혀 있거나(시크릿 모드 등) 값이 깨져 있어도 게임은 기본값으로 그대로 시작한다.
  const KEY = 'cubex';
  const DEFAULTS = {
    best: null,          // 타임어택 최고 기록(ms)
    recent: [],          // 최근 타임어택 기록(ms), 새것이 앞
    showMoves: true, showTimer: true,
    theme: 'paper',
    music: 70, sfx: 80,  // 0~100
    muted: false, haptic: true,
    play: null           // 놀이 모드에서 맞추던 큐브
  };
  const VALID = {
    best: v => Number.isFinite(v) && v > 0,
    recent: v => Array.isArray(v) && v.every(t => Number.isFinite(t) && t > 0),
    music: v => Number.isFinite(v) && v >= 0 && v <= 100,
    sfx: v => Number.isFinite(v) && v >= 0 && v <= 100,
    theme: v => typeof v === 'string',
    play: v => typeof v === 'object'
  };
  function load(){
    let data = null;
    try{ data = JSON.parse(localStorage.getItem(KEY)); }catch(e){ /* 기본값 사용 */ }
    const out = Object.assign({}, DEFAULTS, { recent: [] });
    if(!data || typeof data !== 'object') return out;
    for(const key in DEFAULTS){
      const valid = VALID[key] || (v => typeof v === 'boolean');
      if(key in data && valid(data[key])) out[key] = data[key];
    }
    return out;
  }
  CUBEX.saved = load();
  CUBEX.save = function(){
    try{ localStorage.setItem(KEY, JSON.stringify(CUBEX.saved)); }catch(e){ /* 이번 판에서만 유지 */ }
  };
})();
