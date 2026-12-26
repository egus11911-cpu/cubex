/* 3D 무대: 카메라와 조명, 큐브 그리기, 시점 돌리기, 층 돌리기.
   카메라와 조명은 고정돼 있고 큐브(rig)만 돈다. 그래서 어느 면을 보든 정면의 밝기와 반사가 같다. */
(function(){
  'use strict';
  const { $, clamp, lerp, easeInOut, easeOut, easeOutBack } = CUBEX.util;
  const { SPACING, BODY, HALF, skinOf, isMade } = CUBEX.skin;
  const { AXES, FACES, DIRS, HOME, ROTATIONS } = CUBEX.cubeInfo;
  const QUARTER = Math.PI / 2;
  const NORMALS = DIRS.map(d => new THREE.Vector3(...d));

  const wrap = $('canvas-wrap');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  let renderer;
  try{ renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: false }); }
  catch(e){ $('fallback').hidden = false; return; }   // 입체 화면을 못 여는 브라우저: 안내만 보여주고 멈춘다
  const SHARP = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(SHARP);
  renderer.debug.checkShaderErrors = false;   // 오류를 확인하려고 셰이더가 다 될 때까지 멈춰 서지 않는다
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = scene.autoUpdate = false;   // 둘 다 draw()에서 필요할 때만 새로 고친다
  wrap.appendChild(renderer.domElement);

  const rig = new THREE.Group();          // 큐브 전체. 시점은 이 묶음을 돌려서 바꾼다
  scene.add(rig);

  // ---------- 그리기 ----------
  // 바뀐 것이 있을 때만 그린다. 가만히 보고만 있을 때는 배터리를 쓰지 않는다.
  const running = new Set();
  let frameId = 0, dirty = false, asked = 0, ended = 0;  // asked, ended: 다음 장면을 부른 때, 앞 장면을 다 그린 때
  function wake(){ dirty = true; loop(); }
  function loop(){ if(!frameId){ frameId = requestAnimationFrame(tick); asked = performance.now(); } }
  function tick(now){
    const linked = asked - ended < 5;                        // 앞 장면에 바로 이어진 장면인지
    frameId = 0;
    running.forEach(step => step(now));
    keepPace(now, linked);
    if(dirty){ dirty = false; draw(); }
    ended = performance.now();
    if(running.size) loop();
  }

  // 느린 기기: 움직임이 끊기면 움직이는 동안만 해상도를 한 단계씩 낮추고, 멈추면 선명하게 다시 그린다.
  // 한동안 매끄러우면 한 단계씩 되돌려 본다. 되돌렸다가 또 끊기면 다음번에는 더 오래 지켜본다.
  const RATIOS = [SHARP, 1, .66, .45].filter((r, i) => !i || r < SHARP);
  let level = 0, streak = 0, average = 0, before = 0, resting = 0, seen = 0;
  let smooth = 0, patience = 90, raised = false;
  function keepPace(now, linked){
    const gap = now - before;
    before = now;
    clearTimeout(resting);
    if(!linked) streak = 0;
    else if(++seen > 4){                                     // 처음 몇 장면은 준비하느라 느리니 세지 않는다
      average = streak++ ? average * .75 + gap * .25 : gap;
      if(streak > 5 && average > 42 && level < RATIOS.length - 1){
        level = Math.min(level + (average > 110 ? 2 : 1), RATIOS.length - 1);
        streak = smooth = 0;
        if(raised){ raised = false; patience *= 3; }
      } else if(level){
        smooth = average < 36 ? smooth + 1 : 0;
        if(smooth > patience){ level--; streak = smooth = 0; raised = true; }
      }
    }
    if(running.size || linked) setRatio(RATIOS[level]);
    if(renderer.getPixelRatio() < SHARP) resting = setTimeout(() => { if(!running.size){ setRatio(SHARP); wake(); } }, 280);
  }
  function setRatio(ratio){
    if(renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  }
  // step(0~1)을 장면마다 부른다. step이 false를 돌려주면 그 장면은 다시 그리지 않아도 된다는 뜻이다
  function animate(duration, step, done){
    const t0 = performance.now();
    const run = now => {
      const t = clamp((now - t0) / duration, 0, 1);
      if(t >= 1) running.delete(run);
      if(step(t) !== false) dirty = true;
      if(t >= 1 && done) done();
    };
    run.stop = () => running.delete(run);
    running.add(run);
    loop();
    return run;
  }

  // ---------- 조명 ----------
  const ambient = new THREE.HemisphereLight(0xffffff, 0xd8d2cc, .20);
  const key = new THREE.DirectionalLight(0xffffff, .46);
  key.position.set(-3.2, 5.2, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 4, far: 16 });
  key.shadow.normalBias = .025;
  key.shadow.radius = 3;
  scene.add(ambient, key);

  scene.environment = CUBEX.studioLight();
  renderer.domElement.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; wake(); });

  // 큐브 뒤에 깔리는 부드러운 그림자. 큐브가 배경 앞에 떠 있는 깊이를 만든다
  const shade = (function(){
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
    [[0, 1], [.45, .86], [.62, .52], [.78, .20], [.9, .05], [1, 0]].forEach(([t, a]) => g.addColorStop(t, `rgba(0,0,0,${a})`));
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, opacity: .3 }));
    mesh.position.set(.10, -.46, -2.5); mesh.scale.set(5.1, 4.9, 1); mesh.renderOrder = -1;
    scene.add(mesh);
    return mesh;
  })();

  // ---------- 큐브 만들기 ----------
  // 조각(cubie)과 색 조각(tile)은 자리와 방향만 가진다. 실제 모양은 draw()가 겉모습(skin)의 묶음에 모아서 그린다
  const model = new CUBEX.Cube();
  const cubies = [], skins = new Set();   // skins: 지금까지 쓴 겉모습
  let skin = null, look = 'rest';         // look: rest(평소) | mask(일시정지 중 색을 가림)

  HOME.forEach((home, i) => {
    const cubie = new THREE.Object3D();
    cubie.userData = { index: i, gridPos: new THREE.Vector3(), rotMat: new THREE.Matrix4(), skin: null, masked: false, lit: false };
    DIRS.forEach((dir, f) => {
      if(home[0] * dir[0] + home[1] * dir[1] + home[2] * dir[2] !== 1) return;
      const tile = new THREE.Object3D();
      tile.userData.role = FACES[f];
      tile.quaternion.setFromUnitVectors(NORMALS[4], NORMALS[f]);
      tile.position.copy(NORMALS[f]).multiplyScalar(BODY / 2);
      tile.updateMatrix(); tile.matrixAutoUpdate = false;   // 몸통에 붙어 있으니 한 번만 계산한다
      cubie.add(tile);
    });
    rig.add(cubie);
    cubies.push(cubie);
  });

  const isTurning = cubie => !!turn && !turn.silent && turn.cubies.includes(cubie);
  const wear = cubie => { cubie.userData.skin = skin; cubie.userData.masked = look === 'mask'; };   // 지금 겉모습으로 갈아입는다

  // 규칙(model)이 말하는 자리에 조각을 놓는다
  function place(cubie){
    const i = cubie.userData.index, m = ROTATIONS[model.rot[i]], { gridPos, rotMat } = cubie.userData;
    gridPos.set(...model.pos[i]);
    rotMat.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
    cubie.position.copy(gridPos).multiplyScalar(SPACING);
    cubie.quaternion.setFromRotationMatrix(rotMat);
  }
  // smooth면 조각들이 물결처럼 차례로 새 자리에 놓인다 (초기화, 이어하기)
  function placeAll(smooth){
    if(smooth) startWave(place, wake, { depth: -.22, spread: 200, each: 240 });
    else { endWave(); cubies.forEach(place); }
    wake();
  }

  const nearFirst = cubies.slice(), sun = key.position;
  let moved = false;                       // 지난번 그림자 지도를 만든 뒤로 움직인 것이 있는지
  function put(mesh, matrix, color, glow, shaded){
    const i = mesh.count++, to = mesh.instanceMatrix.array, from = matrix.elements, piece = mesh.geometry.attributes.piece.array;
    for(let k = 0, at = i * 16; k < 16; k++, at++){ const v = Math.fround(from[k]); if(to[at] !== v){ to[at] = v; moved = true; } }
    color.toArray(mesh.instanceColor.array, i * 3);
    piece[i * 2] = glow; piece[i * 2 + 1] = shaded;
  }
  function draw(){
    if(!skin || !spot || !H) return;
    aim();
    scene.updateMatrixWorld();
    const eye = camera.position.z, shine = turn ? Math.abs(Math.sin(turn.angle * 2)) * GLOW : 0;
    // 색 조각은 가장 바깥이라, 층이 돌아가 있거나 조각이 부풀어 있거나 빛을 등졌을 때만 그림자가 진다
    const uneven = !!turn || cubies.some(c => c.scale.x !== 1), before = [];
    skins.forEach(s => { before.push(s.tiles.count, s.bodies.count); s.tiles.count = s.bodies.count = 0; });
    // 앞에 있는 조각부터 그려서, 그 뒤에 가려질 곳을 칠하지 않게 한다
    nearFirst.sort((a, b) => b.matrixWorld.elements[14] - a.matrixWorld.elements[14]);
    for(const cubie of nearFirst){
      const { skin: s, masked, lit } = cubie.userData, turning = isTurning(cubie);
      put(s.bodies, cubie.matrixWorld, s.color.body, masked ? 0 : turning ? shine : lit ? .3 : 0, 1);
      // 카메라 반대쪽을 향한 색 조각은 그리지 않는다. 조각이 몸통보다 살짝 튀어나와 있어서,
      // 그대로 두면 정면에서 옆면의 색이 큐브 가장자리에 가는 띠처럼 비친다.
      for(const tile of cubie.children){
        const m = tile.matrixWorld.elements;
        tile.visible = m[10] * (eye - m[14]) - m[8] * m[12] - m[9] * m[13] > 0;
        if(!tile.visible) continue;
        const away = m[8] * sun.x + m[9] * sun.y + m[10] * sun.z < 0;
        put(s.tiles, tile.matrixWorld, masked ? s.veil : s.color[tile.userData.role], masked ? 0 : turning ? shine : lit ? .22 : 0, uneven || away ? 1 : 0);
      }
    }
    skins.forEach(s => { for(const mesh of [s.tiles, s.bodies]){
      if(mesh.count !== before.shift()) moved = true;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = mesh.geometry.attributes.piece.needsUpdate = true;
    } });
    if(moved){ renderer.shadowMap.needsUpdate = true; moved = false; }
    renderer.render(scene, camera);
  }

  // ---------- 물결: 조각들이 차례로 옷을 갈아입는다 ----------
  let wave = null;
  function endWave(){
    if(!wave) return;
    const w = wave; wave = null;
    w.run.stop();
    cubies.forEach((c, i) => { if(!w.done[i]) w.swap(c); c.scale.setScalar(1); });
    w.finish();
  }
  function startWave(swap, finish, { depth = -.15, spread = 260, each = 300, center = true } = {}){
    endWave();
    const total = spread + each, done = [];
    const delay = cubies.map(c => {
      const p = c.getWorldPosition(new THREE.Vector3());
      return clamp(center ? Math.hypot(p.x, p.y) / (SPACING * 1.5) : (p.x - p.y + SPACING * 2) / (SPACING * 4), 0, 1) * spread;
    });
    const w = wave = { swap, finish, done };
    w.run = animate(total, k => {
      if(wave !== w) return;
      cubies.forEach((c, i) => {
        const t = clamp((k * total - delay[i]) / each, 0, 1);
        c.scale.setScalar(1 + depth * Math.sin(t * Math.PI));
        if(t >= .5 && !done[i]){ done[i] = true; swap(c); }
      });
    }, endWave);
  }

  // ---------- 겉모습 준비 ----------
  // 셰이더(그래픽 장치에서 도는 프로그램)는 장치가 뒤에서 만들게 맡기고, 다 될 때까지 화면을 멈추지 않고 기다린다.
  const workshop = new THREE.Scene();     // 셰이더는 조명에 맞춰 만들어지므로, 무대와 조명이 같은 작업대에서 준비한다
  workshop.environment = scene.environment;
  workshop.add(ambient.clone(), key.clone());

  function forge(next, done){
    if(next.ready){ done(); return; }
    const gl = renderer.getContext(), ask = gl.getExtension('KHR_parallel_shader_compile');
    if(!skins.size){                      // 처음 한 번: 뒤 그림자와 그림자 지도에 쓰는 셰이더
      renderer.compile(scene, camera);
      const probe = new THREE.InstancedMesh(next.tiles.geometry, next.tiles.customDepthMaterial, 1), blank = new THREE.WebGLRenderTarget(1, 1);
      probe.instanceColor = next.tiles.instanceColor;
      workshop.add(probe);
      renderer.setRenderTarget(blank); renderer.compile(workshop, camera); renderer.setRenderTarget(null);
      workshop.remove(probe); blank.dispose();
    }
    if(!skins.has(next)){
      workshop.add(next.tiles, next.bodies);
      renderer.compile(workshop, camera);
      skins.add(next);
      scene.add(next.tiles, next.bodies);
    }
    const left = renderer.info.programs.filter(p => !p.built);
    setTimeout(function wait(){
      if(gl.isContextLost()) left.length = 0;
      else if(ask) while(left.length && gl.getProgramParameter(left[0].program, ask.COMPLETION_STATUS_KHR)) left.shift().built = true;
      else if(left.length){ left[0].getUniforms(); left.shift().built = true; }   // 물어볼 방법이 없으면 하나씩 나눠 기다린다
      if(left.length) setTimeout(wait, 10);
      else { next.ready = true; done(); }
    }, 0);
  }

  // 고를 만한 겉모습을 미리 준비해 둔다. 셰이더를 뒤에서 만들 수 있는 기기에서만 한다
  function warm(theme){ if(ready && renderer.getContext().getExtension('KHR_parallel_shader_compile')) forge(skinOf(theme), () => {}); }

  let dimming = null, order = 0;          // order: 겉모습을 바꿔 달라는 부탁의 차례. 기다리는 사이에 새 부탁이 오면 앞의 것은 버린다
  function setSkin(theme, night, instant){
    const mine = ++order;
    // 누르자마자 화면이 반응하도록, 처음 쓰는 모양은 다음 틈에 만든다
    const go = () => { if(mine !== order) return; const next = skinOf(theme); forge(next, () => { if(mine === order) putOn(next, night, instant); }); };
    if(!skin || isMade(theme)) go(); else setTimeout(go, 0);
  }
  function putOn(next, night, instant){
    const old = skin, light = night ? .42 : .50;
    skin = next;
    skin.setNight(night);
    shade.material.opacity = night ? .62 : .30;
    if(dimming){ dimming.stop(); dimming = null; }
    if(instant || !old){
      skin.setLight(light); endWave(); cubies.forEach(wear); wake();
      if(!old) gauge(reveal);
      return;
    }
    if(old === skin){ const from = skin.light; dimming = animate(480, t => skin.setLight(lerp(from, light, t))); }   // 낮과 밤은 밝기만 다르다
    else skin.setLight(light);
    startWave(wear, wake);
  }

  // 큐브를 보여주기 전에 몇 장면을 그려 보고 걸린 시간을 잰다. 느린 기기라면 처음부터 알맞은 해상도로 움직인다
  let ready = false;
  const onReady = [];
  const whenReady = run => { if(ready) run(); else onReady.push(run); };
  function reveal(){ ready = true; wrap.classList.add('ready'); onReady.splice(0).forEach(run => run()); }
  function gauge(done){
    const gl = renderer.getContext();
    if(!gl.fenceSync || document.hidden || !H){ done(); return; }
    let left = 3, best = Infinity;
    (function again(){
      const from = performance.now();
      draw();
      const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      (function wait(){
        const took = performance.now() - from;
        if(!gl.isContextLost() && took < 2000 && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED){ setTimeout(wait, 1); return; }
        if(--left < 2) best = Math.min(best, took);        // 첫 장면은 준비하느라 오래 걸리니 세지 않는다
        if(left && took < 2000){ again(); return; }
        if(!document.hidden && best < Infinity) while(level < RATIOS.length - 1 && best * (RATIOS[level] / SHARP) ** 2 > 40) level++;
        done();
      })();
    })();
  }

  function setLook(next, instant){
    if(look === next) return;
    look = next;
    if(instant){ endWave(); cubies.forEach(wear); wake(); }
    else startWave(wear, () => {}, { depth: -.08, spread: 120, each: 180 });
  }
  // 놀이 모드에서 다 맞췄을 때: 빛이 큐브를 한 번 훑고 지나간다
  function shimmer(){
    const total = 900, order = cubies.map(c => { const p = c.getWorldPosition(new THREE.Vector3()); return (p.x - p.y + SPACING * 2) / (SPACING * 4); });
    endWave(); finishTurn();
    const s = animate(total, k => {
      if(shimmering !== s && shimmering) return;
      cubies.forEach((c, i) => {
        const t = clamp((k * total - order[i] * 520) / 360, 0, 1);
        c.userData.lit = t > .12 && t < .88 && look === 'rest';
        if(!isTurning(c)) c.scale.setScalar(1 + .045 * Math.sin(t * Math.PI));
      });
    }, endShimmer);
    shimmering = s;
  }
  let shimmering = null;
  function endShimmer(){
    if(!shimmering) return;
    shimmering.stop(); shimmering = null;
    cubies.forEach(c => { c.scale.setScalar(1); c.userData.lit = false; });
  }

  // ---------- 시점 ----------
  // dir은 큐브에서 보는 사람 쪽을 향한 방향, up은 화면의 위쪽. 둘 다 큐브를 기준으로 잰다.
  const dir = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
  const rightAxis = () => new THREE.Vector3().crossVectors(up, dir).normalize();

  function basis(d, u){
    const right = new THREE.Vector3().crossVectors(u, d).normalize();
    const top = new THREE.Vector3().crossVectors(d, right).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, top, d));
  }
  const spin = new THREE.Quaternion();     // 완성했을 때 한 바퀴 도는 동작에만 쓰는 추가 회전
  function applyView(){
    rig.quaternion.copy(basis(dir, up)).invert().premultiply(spin);
    wake();
  }
  function tidyView(){
    dir.normalize();
    up.addScaledVector(dir, -up.dot(dir)).normalize();
  }

  // 진행 중인 시점 이동. 새 입력이 들어오면 finishView()로 즉시 끝내기 때문에
  // 키를 빠르게 연달아 눌러도 씹히지 않는다.
  let viewMove = null;
  function moveView(apply, duration){
    finishView();
    const m = viewMove = { apply };
    m.run = animate(duration, t => {
      if(viewMove !== m) return;
      if(t >= 1){ finishView(); return; }
      apply(easeInOut(t));
      applyView();
    });
  }
  function finishView(){
    if(!viewMove) return;
    const m = viewMove;
    viewMove = null;
    m.run.stop();
    m.apply(1);
    tidyView();
    applyView();
  }
  // 손으로 다시 잡았을 때: 맞춰지던 자리에서 그대로 이어받는다
  function holdView(){ if(viewMove){ viewMove.run.stop(); viewMove = null; tidyView(); } }

  function stepView(getAxis, angle){
    finishView();
    const axis = getAxis(), d = dir.clone(), u = up.clone();
    moveView(k => {
      dir.copy(d).applyAxisAngle(axis, angle * k);
      up.copy(u).applyAxisAngle(axis, angle * k);
    }, 150);
  }
  const orbitUp = s => stepView(rightAxis, -s * QUARTER);
  const orbitSide = s => stepView(() => up.clone(), s * QUARTER);
  const roll = s => stepView(() => dir.clone(), -s * QUARTER);

  // 트랙볼 방식: 좌우와 상하 모두 '지금 화면' 기준으로 돈다. 위아래 면을 정면으로 볼 때도 똑같이 반응한다.
  function dragView(dx, dy){
    dir.applyAxisAngle(up, -dx * .005);
    const right = rightAxis();
    dir.applyAxisAngle(right, -dy * .005);
    up.applyAxisAngle(right, -dy * .005);
    tidyView();
    applyView();
  }

  // 가장 가까운 면이 정확히 정면에 오도록 필요한 만큼만 돌린다
  function snapView(){
    const nearest = (v, list) => list.reduce((a, b) => b.dot(v) > a.dot(v) ? b : a);
    const d = nearest(dir, NORMALS).clone();
    const u = nearest(up, NORMALS.filter(n => n.dot(d) === 0)).clone();
    const from = basis(dir, up), to = basis(d, u);
    moveView(k => {
      const q = from.clone().slerp(to, k);
      dir.set(0, 0, 1).applyQuaternion(q);
      up.set(0, 1, 0).applyQuaternion(q);
    }, 220);
  }

  // 지금 보고 있는 면과 위쪽 면을 두 자리 숫자로 적고, 그대로 되돌린다 (하던 큐브를 저장할 때 쓴다)
  function getView(){
    finishView();
    const index = v => NORMALS.reduce((a, n, i) => n.dot(v) > NORMALS[a].dot(v) ? i : a, 0);
    return `${index(dir)}${index(up)}`;
  }
  function setView(text){
    finishView();
    const [d, u] = /^[0-5]{2}$/.test(text) ? [...text].map(c => NORMALS[+c]) : [];
    if(!d || Math.abs(d.dot(u)) > .5){ dir.set(0, 0, 1); up.set(0, 1, 0); }
    else { dir.copy(d); up.copy(u); }
    applyView();
  }

  // 완성한 큐브가 천천히 한 바퀴 돌며 여섯 면을 보여주고 제자리로 온다
  let showing = null;
  function showOff(duration, done){
    endShow();
    const tilt = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
    const s = showing = animate(duration, k => {
      if(showing !== s) return;
      const e = easeInOut(k);
      spin.setFromAxisAngle(yAxis, e * Math.PI * 2);
      spin.premultiply(tilt.setFromAxisAngle(xAxis, Math.sin(k * Math.PI) * .52));
      applyView();
    }, () => { endShow(); if(done) done(); });
  }
  function endShow(){
    if(!showing) return;
    showing.stop(); showing = null;
    spin.identity();
    applyView();
  }

  // ---------- 화면 속 자리 ----------
  // 큐브의 앞면이 화면의 (x, y)를 중심으로 size 픽셀이 되도록 카메라 거리와 중심을 맞춘다.
  // 캔버스는 창 전체가 아니라 큐브와 그림자가 닿는 곳만 덮고 큐브를 따라다닌다. 칠하고 합칠 넓이가 크게 준다.
  const ZOOM_MIN = .65, ZOOM_MAX = 1.55;
  const TAN = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const REACH = 2.3;                      // 큐브를 어떻게 돌려도 이 반지름 안에 든다 (중심에서 꼭짓점까지)
  let W = 0, H = 0, spot = null, sliding = null, zoom = 1; // zoom은 사용자가 휠이나 핀치로 정한 배율
  const plate = { x: 0, y: 0, w: 0, h: 0, r: 0, drawn: null };   // 캔버스의 자리와 크기, 덮고 있는 반지름, 그렸을 때 큐브와의 거리

  const farOf = size => (HALF + HALF * H / (TAN * size)) * zoom;
  function reachOf(size){                 // 큐브와 뒤 그림자가 화면에서 차지하는 반지름(px)
    const far = farOf(size);
    return Math.max(REACH / Math.sqrt(far * far - REACH * REACH), 2.92 / (far + 2.5)) * H / 2 / TAN;
  }
  // 그리기 직전에 부른다. 크기를 바꾸면 캔버스가 지워지므로, 바꾼 다음 바로 이어서 그려야 깜박이지 않는다
  function aim(){
    const need = Math.max(reachOf(spot.size), sliding ? reachOf(sliding.to.size) : 0);
    if(need > plate.r || (!running.size && need < plate.r * .7)) plate.r = need * 1.06;   // 조금 넉넉하게 잡아 자주 바꾸지 않는다
    const unit = evenStep() * 4, side = Math.ceil(plate.r * 2 / unit) * unit, w = Math.min(W, side), h = Math.min(H, side);
    if(w !== plate.w || h !== plate.h){ plate.w = w; plate.h = h; renderer.setSize(w, h); }
    const step = evenStep(), snap = v => Math.round(v / step) * step;
    movePlate(w >= W ? 0 : snap(spot.x - w / 2), h >= H ? 0 : snap(spot.y - h / 2));
    plate.drawn = { x: plate.x - spot.x, y: plate.y - spot.y, top: spot.y };
    camera.position.set(0, 0, farOf(spot.size));
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - spot.x + plate.x, H / 2 - spot.y + plate.y, w, h);
    camera.updateMatrixWorld();
  }
  function movePlate(x, y){
    plate.x = x; plate.y = y;
    renderer.domElement.style.transform = `translate(${x}px, ${y}px)`;
  }
  // 큐브가 크기는 그대로 자리만 옮길 때: 다시 그리지 않고 캔버스째 민다. 창 가장자리에 잘려 있으면 밀 수 없다
  function glide(){
    if(dirty || !plate.drawn || plate.w >= W || (plate.h >= H && spot.y !== plate.drawn.top)) return false;
    movePlate(spot.x + plate.drawn.x, spot.y + plate.drawn.y);
    return true;
  }
  // 배율이 1.5배인 화면처럼 CSS 1픽셀이 화면의 점 몇 개로 딱 떨어지지 않을 때, 둘 다 정수가 되는 가장 작은 폭.
  // 캔버스를 이 폭의 배수에만 놓아야 번지지 않는다
  function evenStep(){
    const dots = window.devicePixelRatio || 1;
    for(let k = 1; k <= 20; k++) if(Math.abs(k * dots - Math.round(k * dots)) < .001) return k;
    return 1;
  }
  function resize(width, height){
    if(width === W && height === H) return;
    W = width; H = height;
    wake();
  }
  function setSpot(next, smooth){
    const goal = sliding ? sliding.to : spot;
    if(goal && smooth && Math.abs(goal.x - next.x) + Math.abs(goal.y - next.y) + Math.abs(goal.size - next.size) < .5) return;   // 이미 그 자리이거나 가는 중이다
    if(sliding){ sliding.run.stop(); sliding = null; }
    if(!smooth || !spot){ spot = next; wake(); return; }
    const from = spot;
    sliding = { to: next };
    sliding.run = animate(420, t => {
      const e = easeOut(t);
      spot = { x: lerp(from.x, next.x, e), y: lerp(from.y, next.y, e), size: lerp(from.size, next.size, e) };
      return !(from.size === next.size && t < 1 && glide());
    }, () => { sliding = null; });
  }
  function setZoom(value){ zoom = clamp(value, ZOOM_MIN, ZOOM_MAX); wake(); }

  // ---------- 누른 자리 찾기 ----------
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(), back = new THREE.Quaternion();
  const box = new THREE.Box3(new THREE.Vector3(-HALF, -HALF, -HALF), new THREE.Vector3(HALF, HALF, HALF));

  function rayAt(e){                        // 큐브를 기준으로 한 시선
    pointer.set((e.clientX - plate.x) / plate.w * 2 - 1, -(e.clientY - plate.y) / plate.h * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const { ray } = raycaster;
    back.copy(rig.quaternion).invert();
    ray.origin.applyQuaternion(back); ray.direction.applyQuaternion(back);
    return ray;
  }
  // 큐브 전체를 하나의 상자로 보고 누른 지점을 찾는다. 조각 사이 틈을 눌러도
  // 안쪽 면이 아니라 눈에 보이는 바깥 면을 잡은 것으로 처리된다.
  function pick(e){
    const point = rayAt(e).intersectBox(box, new THREE.Vector3());
    if(!point) return null;
    const face = NORMALS.reduce((a, b) => b.dot(point) > a.dot(point) ? b : a);
    const cell = c => clamp(Math.round(c / SPACING), -1, 1);
    return { point, normal: face, grid: { x: cell(point.x), y: cell(point.y), z: cell(point.z) } };
  }
  // 그 층이 화면의 왼쪽에 있는지 오른쪽에 있는지 (-0.3~0.3). 소리도 그쪽에서 난다
  const panOf = (axis, layer) => clamp(new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0).applyQuaternion(rig.quaternion).x * layer, -1, 1) * .3;
  const pointOn = (e, plane) => rayAt(e).intersectPlane(plane, new THREE.Vector3());

  // ---------- 층 돌리기 ----------
  // 한 번에 한 층만 돈다. beginTurn()으로 층을 떼어내고, setTurn()으로 손가락을 따라가게 한 뒤,
  // settleTurn()이 목표 각도까지 부드럽게 맞춘다. finishTurn()은 어느 단계에 있든 즉시 마무리하므로,
  // 앞 회전이 끝나기 전에 들어온 입력도 버리지 않고 바로 이어서 처리할 수 있다.
  const GLOW = .14;                       // 도는 층은 중간에 가장 밝고, 시작과 끝에서 은은하게 사그라든다
  let turn = null;

  function beginTurn(axis, layer, silent){
    endWave(); endShimmer();
    const pivot = new THREE.Group();
    rig.add(pivot);
    const list = cubies.filter(c => c.userData.gridPos[axis] === layer);
    list.forEach(c => pivot.add(c));
    turn = {
      axis, layer, silent, pivot, cubies: list, angle: 0, quarters: 0, onDone: null, run: null,
      axisVec: new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
    };
    return turn;
  }
  function setTurn(angle){
    turn.angle = angle;
    turn.pivot.quaternion.setFromAxisAngle(turn.axisVec, angle);
    wake();
  }
  function settleTurn(quarters, duration, onDone){
    const t = turn, from = t.angle, to = quarters * QUARTER;
    t.quarters = quarters;
    t.onDone = onDone;
    t.run = animate(duration, k => {
      if(turn !== t) return;
      if(k >= 1) finishTurn();
      else setTurn(from + (to - from) * easeOutBack(k));
    });
  }
  function finishTurn(){
    if(!turn) return;
    const t = turn;
    turn = null;
    if(t.run) t.run.stop();
    if(t.quarters) model.turn(t.axis, t.layer, t.quarters);
    t.cubies.forEach(c => { rig.add(c); place(c); });
    rig.remove(t.pivot);
    if(!t.silent && t.quarters) pulse(t.cubies);
    wake();
    if(t.onDone) t.onDone(t.quarters);
  }
  // 회전이 끝난 층이 살짝 부풀었다가 원래 크기로 돌아온다
  function pulse(list){
    if(wave) return;
    animate(160, t => { if(!wave) list.forEach(c => c.scale.setScalar(1 + .045 * (1 - Math.abs(t * 2 - 1)))); });
  }

  placeAll();
  applyView();

  CUBEX.stage = {
    model, renderer, wake, animate,
    get ready(){ return ready; }, whenReady, warm, setSkin, setLook, shimmer, endShimmer, showOff, endShow,
    orbitUp, orbitSide, roll, dragView, holdView, finishView, snapView, getView, setView,
    resize, setSpot, setZoom, get zoom(){ return zoom; }, get spot(){ return spot; },
    pick, pointOn, panOf,
    beginTurn, setTurn, settleTurn, finishTurn, placeAll, get turn(){ return turn; }
  };
})();
