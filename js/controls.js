/* 조작: 손가락과 마우스로 층이나 시점을 돌리고, 휠과 핀치로 확대하고, 키보드로 시점을 바꾼다. */
(function(){
  'use strict';
  if(!CUBEX.stage) return;
  const { $, clamp } = CUBEX.util;
  const { stage, sound } = CUBEX;

  const DRAG_THRESHOLD = 0.12;       // 이만큼 끌면 어느 층을 돌릴지 정한다
  const COMMIT_ANGLE = Math.PI / 6;  // 놓았을 때 이 각도를 넘기면 90도까지 돌아간다 (끈 거리 1이 1라디안)
  const FLICK_LOOKAHEAD = 0.12;      // 놓는 순간의 속도를 몇 초 앞까지 내다볼지
  const QUARTER = Math.PI / 2;

  const wrap = $('canvas-wrap');
  let game = null;                   // { canPlay(), moved(axis, layer, dir) }

  // 끌기는 셋 중 하나다: view(빈 곳), pending(큐브를 눌렀지만 방향 미정), turn(층 회전)
  let drag = null;

  function down(e){
    if(e.button > 0 || touches >= 2 || !game.canPlay()) return;
    if(drag){
      if(!e.isPrimary && e.pointerId !== drag.id) return;
      cancel(); // 창 밖에서 손을 떼는 등으로 끝나지 못한 이전 끌기
    }
    stage.finishTurn(); // 앞 회전이 아직 맞춰지는 중이면 바로 끝내고 이어서 받는다
    if(!game.canPlay()) return;

    const hit = stage.pick(e);
    if(!hit){
      stage.holdView(); // 시점이 맞춰지는 중이었다면 그 자리에서 이어받는다
      drag = { kind: 'view', id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
      wrap.classList.add('grabbing');
      return;
    }
    stage.finishView();
    const start = stage.pick(e) || hit;
    drag = {
      kind: 'pending', id: e.pointerId, start, touch: e.pointerType === 'touch',
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(start.normal, start.point),
      samples: [{ t: performance.now(), s: 0 }]
    };
  }

  function move(e){
    if(!drag || e.pointerId !== drag.id) return;
    if(drag.kind !== 'view'){ dragLayer(e); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.hypot(dx, dy);
    if(dx || dy) stage.dragView(dx, dy);
  }

  function dragLayer(e){
    const point = stage.pointOn(e, drag.plane);
    if(!point) return;
    const moved = point.sub(drag.start.point);

    if(drag.kind === 'pending'){
      if(moved.length() < DRAG_THRESHOLD) return;
      const raw = new THREE.Vector3().crossVectors(drag.start.normal, moved);
      const axis = ['x', 'y', 'z'].reduce((a, b) => Math.abs(raw[b]) > Math.abs(raw[a]) ? b : a);
      stage.finishTurn(); // 누르고 있는 사이에 되돌리기가 돌고 있었을 수도 있다
      const turn = stage.beginTurn(axis, drag.start.grid[axis]);
      drag.kind = 'turn';
      drag.axis = axis;
      drag.layer = drag.start.grid[axis];
      drag.tangent = new THREE.Vector3().crossVectors(turn.axisVec, drag.start.normal);
      wrap.classList.add('grabbing');
    }

    const s = moved.dot(drag.tangent), before = drag.samples[drag.samples.length - 1], t = performance.now();
    drag.samples.push({ t, s });
    sound.drag(Math.abs(s - before.s) / Math.max((t - before.t) / 1000, .004));
    // 방향을 정하느라 움직인 만큼은 빼서, 층이 갑자기 튀지 않고 0도부터 따라오게 한다.
    // 손가락이 출발점으로 돌아오면 층도 정확히 0도로 돌아온다.
    const pulled = Math.sign(s) * Math.max(0, Math.abs(s) - DRAG_THRESHOLD);
    stage.setTurn(clamp(pulled, -QUARTER, QUARTER));
  }

  // 놓기 직전 0.1초 동안의 평균 속도 (거리/초)
  function releaseSpeed(samples){
    const last = samples.length - 1, end = samples[last];
    let i = last;
    while(i > 0 && end.t - samples[i - 1].t <= 100) i--;
    if(i === last && i > 0) i--;
    return (end.s - samples[i].s) / Math.max((end.t - samples[i].t) / 1000, 0.008);
  }

  function up(e){
    if(!drag || e.pointerId !== drag.id) return;
    move(e); // 아주 빠른 손짓은 마지막 위치가 pointerup에만 실려 온다
    const ended = drag;
    drag = null;
    wrap.classList.remove('grabbing');
    sound.dragEnd();
    if(ended.kind === 'view'){
      if(ended.far > 6) sound.sfx('view');
      stage.snapView();
      return;
    }
    if(ended.kind !== 'turn') return;

    // 놓은 각도에 속도를 더해 판단한다: 짧아도 빠르게 튕기면 돌아가고,
    // 끝까지 갔다가 되돌리며 놓으면 취소된다.
    const angle = stage.turn.angle;
    const projected = angle + releaseSpeed(ended.samples) * FLICK_LOOKAHEAD;
    const reversed = angle * projected < 0 && Math.abs(angle) > 0.2;
    const quarters = Math.abs(projected) >= COMMIT_ANGLE && !reversed ? Math.sign(projected) : 0;
    const left = Math.abs(quarters * QUARTER - angle) / QUARTER, time = 60 + 80 * left;
    if(quarters) sound.sfx('turn', { axis: ended.axis, layer: ended.layer, pan: stage.panOf(ended.axis, ended.layer), delay: time * .00038 });
    else sound.sfx('release');
    stage.settleTurn(quarters, time, q => { if(q) game.moved(ended.axis, ended.layer, q, ended.touch); });
  }

  // 돌리던 층은 제자리로 돌려놓는다 (횟수에 들어가지 않는다)
  function cancel(){
    if(!drag) return;
    const kind = drag.kind;
    drag = null;
    wrap.classList.remove('grabbing');
    sound.dragEnd();
    if(kind === 'turn') stage.settleTurn(0, 120);
    if(kind === 'view') stage.snapView();
  }

  wrap.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', e => { if(drag && e.pointerId === drag.id) cancel(); });
  wrap.addEventListener('wheel', e => { stage.setZoom(stage.zoom + e.deltaY * .0007); e.preventDefault(); }, { passive: false });

  // ---------- 두 손가락 확대 ----------
  let touches = 0, pinch = null;
  const distance = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  wrap.addEventListener('touchstart', e => {
    touches = e.touches.length;
    if(touches === 2){ // 손가락이 두 개가 되는 순간, 진행 중이던 한 손가락 끌기는 취소한다
      cancel();
      pinch = { from: distance(e.touches), zoom: stage.zoom };
    }
  }, { passive: true });
  wrap.addEventListener('touchmove', e => {
    if(e.touches.length !== 2 || !pinch) return;
    stage.setZoom(pinch.zoom * pinch.from / distance(e.touches));
    e.preventDefault();
  }, { passive: false });
  const lifted = e => { touches = e.touches.length; if(touches < 2) pinch = null; };
  wrap.addEventListener('touchend', lifted);
  wrap.addEventListener('touchcancel', lifted);

  // ---------- 키보드 ----------
  // 글자(e.key)가 아니라 자판 위치(e.code)로 판단해야 한글 입력 상태에서도 WASD가 동작한다
  const VIEW_KEYS = {
    KeyW: () => stage.orbitUp(1),    ArrowUp: () => stage.orbitUp(1),
    KeyS: () => stage.orbitUp(-1),   ArrowDown: () => stage.orbitUp(-1),
    KeyD: () => stage.orbitSide(1),  ArrowRight: () => stage.orbitSide(1),
    KeyA: () => stage.orbitSide(-1), ArrowLeft: () => stage.orbitSide(-1),
    Space: e => stage.roll(e.shiftKey ? -1 : 1)
  };
  function viewKey(e){
    if(!VIEW_KEYS[e.code]) return false;
    if(!drag && game.canPlay()){ VIEW_KEYS[e.code](e); sound.sfx('view'); }
    return true;
  }

  CUBEX.controls = {
    start(g){ game = g; },
    cancel, viewKey,
    get turning(){ return !!drag && drag.kind === 'turn'; }
  };
})();
