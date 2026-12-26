/* 큐브의 겉모습: 테마에 맞는 조각 모양과 재질을 만든다.
   몸통 27개와 색 조각 54개를 저마다 한 묶음으로 만들어 한 번에 그린다. 조각마다 다른 자리, 색, 밝기는 stage.js가 적어 넣는다. */
(function(){
  'use strict';
  const { clamp, lerp, mix, random } = CUBEX.util;

  const SPACING = 0.88;
  const BODY = 0.87;                      // 조각 몸통의 크기. 조각 사이에 아주 가는 틈이 남는다
  const HALF = SPACING + BODY / 2;        // 큐브 중심에서 바깥 면까지의 거리

  const linear = hex => new THREE.Color(hex).convertSRGBToLinear();

  // 모서리를 둥글린 정육면체. 상자 표면의 점들을 안쪽 상자에서 반지름만큼만 떨어지도록 옮긴다
  function bodyGeometry(size, radius){
    const steps = clamp(Math.ceil(radius * 28), 3, 5), segments = steps * 2 + 1;
    const geometry = new THREE.BoxGeometry(size, size, size, segments, segments, segments);
    const { position: pos, normal, uv } = geometry.attributes;
    const half = size / 2, inner = half - radius;
    const bend = k => radius * (1 - Math.tan(Math.PI / 4 * (1 - k / steps)));   // 둥근 모서리를 같은 각도로 나눈다
    const place = c => {                  // 균일한 눈금을 양 끝 모서리 쪽으로 몰아준다
      const i = Math.round((c + half) / size * segments);
      return i <= steps ? bend(i) - half : half - bend(segments - i);
    };
    const p = new THREE.Vector3(), core = new THREE.Vector3();
    for(let i = 0; i < pos.count; i++){
      const face = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      p.set(place(pos.getX(i)), place(pos.getY(i)), place(pos.getZ(i)));
      const flat = Math.abs(face[0]) > .5 ? [p.z, p.y] : Math.abs(face[1]) > .5 ? [p.x, p.z] : [p.x, p.y];
      uv.setXY(i, flat[0] / size + .5, flat[1] / size + .5);
      core.set(clamp(p.x, -inner, inner), clamp(p.y, -inner, inner), clamp(p.z, -inner, inner));
      p.sub(core).normalize();
      normal.setXYZ(i, p.x, p.y, p.z);
      p.multiplyScalar(radius).add(core);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    return geometry;
  }

  // 색 조각: 모서리가 둥근 사각형에 비스듬한 테두리(bevel)와 볼록한 정도(dome)를 준다. +z를 바라본다
  function tileGeometry({ size, radius, height, bevel, dome }){
    const ARC = 7, rings = [];
    const outline = inset => {
      const h = size / 2 - inset, r = Math.max(radius - inset, Math.min(.012, h * .5)), points = [];
      for(let corner = 0; corner < 4; corner++){
        const cx = (corner === 0 || corner === 3 ? 1 : -1) * (h - r), cy = (corner < 2 ? 1 : -1) * (h - r);
        for(let k = 0; k <= ARC; k++){
          const a = (corner + k / ARC) * Math.PI / 2;
          points.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
        }
      }
      return points;
    };
    const position = [], normals = [], uv = [], index = [];
    const vertex = (x, y, z, nx, ny, nz) => {
      const l = Math.hypot(nx, ny, nz);
      position.push(x, y, z - .004); normals.push(nx / l, ny / l, nz / l); uv.push(x / size + .5, y / size + .5);
    };
    const flat = size / 2 - bevel, BEVEL = 6, DOME = dome ? 9 : 0;
    // 볼록면의 높이와 기울기. s는 가운데 0, 테두리 1인 둥근 네모꼴 거리라서 모서리에도 각이 지지 않는다
    const POWER = 3.2;
    const bulge = (x, y) => {
      const u = Math.abs(x) / flat, v = Math.abs(y) / flat, s = Math.pow(u ** POWER + v ** POWER, 1 / POWER) || 1e-6;
      const slope = w => 2 * dome * s * Math.pow(w / s, POWER - 1) / flat;
      return { z: dome * Math.max(0, 1 - s * s), dx: Math.sign(x) * slope(u), dy: Math.sign(y) * slope(v) };
    };
    for(let k = 0; k <= BEVEL; k++){
      const a = k / BEVEL * Math.PI / 2, blend = dome ? Math.pow(k / BEVEL, 3) : 0;
      rings.push(k);
      outline(bevel * (1 - Math.cos(a))).forEach(([x, y, ox, oy]) => {
        const out = Math.cos(a) / bevel, top = Math.max(Math.sin(a), .02) / height, d = bulge(x, y);
        vertex(x, y, height * Math.sin(a) + (k === BEVEL && dome ? d.z : 0), ox * out + d.dx * top * blend, oy * out + d.dy * top * blend, top);
      });
    }
    for(let k = 1; k <= DOME; k++){
      const q = 1 - k / (DOME + 1);
      rings.push(k);
      outline(bevel).forEach(([x, y]) => { const d = bulge(x * q, y * q); vertex(x * q, y * q, height + d.z, d.dx, d.dy, 1); });
    }
    const n = 4 * (ARC + 1), last = (rings.length - 1) * n;
    for(let r = 0; r < rings.length - 1; r++) for(let i = 0; i < n; i++){
      const a = r * n + i, b = r * n + (i + 1) % n;
      index.push(a, b, b + n, a, b + n, a + n);
    }
    const center = position.length / 3;
    vertex(0, 0, height + (dome || 0), 0, 0, 1);
    for(let i = 0; i < n; i++) index.push(last + i, last + (i + 1) % n, center);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return geometry;
  }

  // ---------- 결 무늬 (그림 파일 없이 그때그때 그린다) ----------
  function canvasTexture(size, draw, color){
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'), size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    if(color) texture.encoding = THREE.sRGBEncoding;
    return texture;
  }
  const speckle = (low, high, cells) => (ctx, size) => {
    const rnd = random(cells * 7 + 3), step = size / cells, image = ctx.createImageData(size, size), pixels = new Uint32Array(image.data.buffer);
    for(let y = 0; y < cells; y++) for(let x = 0; x < cells; x++){
      const v = Math.round(lerp(low, high, rnd()));
      for(let j = 0; j < step; j++) pixels.fill(0xff000000 | v << 16 | v << 8 | v, (y * step + j) * size + x * step, (y * step + j) * size + (x + 1) * step);
    }
    ctx.putImageData(image, 0, 0);
  };
  function woodGrain(base){
    return (ctx, size) => {
      const rnd = random(41);
      ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
      for(let i = 0; i < 150; i++){
        const y = rnd() * size, dark = rnd() < .62, phase = rnd() * 6, amp = lerp(1, 7, rnd());
        ctx.strokeStyle = dark ? `rgba(40,22,10,${lerp(.05, .30, rnd())})` : `rgba(255,214,160,${lerp(.03, .16, rnd())})`;
        ctx.lineWidth = lerp(.6, 3.2, rnd() * rnd());
        ctx.beginPath();
        for(let x = -4; x <= size + 4; x += 8) ctx.lineTo(x, y + Math.sin(x / size * 5 + phase) * amp + Math.sin(x / size * 13 + phase * 2) * amp * .3);
        ctx.stroke();
      }
    };
  }
  // 유리 조각: 가운데는 맑고 테두리로 갈수록 짙어져 두께가 느껴진다
  function glassDepth(ctx, size){
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, size * .10, size / 2, size / 2, size * .70);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, 'rgba(0,0,0,.06)'); g.addColorStop(1, 'rgba(0,10,30,.36)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  }

  const FACES = CUBEX.cubeInfo.FACES;
  const GRAIN = {
    paper: () => ({ bump: canvasTexture(256, speckle(90, 165, 128)), tileBump: .0022, bodyBump: .002 }),
    frost: () => ({ bump: canvasTexture(256, speckle(110, 150, 256)), tileBump: .0022, bodyBump: .0015 }),
    wood: cube => ({ bodyMap: canvasTexture(512, woodGrain('#ffffff'), true), bump: canvasTexture(512, woodGrain('#808080')), tileBump: .004, bodyBump: .008 }),
    glass: () => ({ tileMap: canvasTexture(256, glassDepth, true) })
  };

  // 조각마다 따로 받는 값(piece). x: 제 색으로 더 밝아지는 정도(돌아가는 층, 빛이 훑을 때), y: 그림자가 질 수 있는지.
  // 그림자가 질 수 없는 조각과 빛을 등진 곳은 그림자 계산을 건너뛴다
  const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/all\(\s*bvec2\(\s*directLight\.visible,\s*receiveShadow\s*\)\s*\)/g, '(vPiece.y > 0. && dot(geometry.normal, directLight.direction) > 0.)');
  function perPiece(shader){
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 piece;\nvarying vec2 vPiece;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPiece = piece;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPiece;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor * vPiece.x;').replace('#include <lights_fragment_begin>', LIGHTS);
  }

  const DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.BackSide });   // 그림자 지도를 그릴 때 쓴다

  // 같은 모양을 count개까지 한 번에 그리는 묶음
  function bundle(geometry, params, count, order){
    const material = new THREE.MeshPhysicalMaterial(params), mesh = new THREE.InstancedMesh(geometry, material, count);
    material.onBeforeCompile = perPiece;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('piece', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
    for(const attribute of [mesh.instanceMatrix, mesh.instanceColor, geometry.attributes.piece]) attribute.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = DEPTH;
    mesh.renderOrder = order;
    return mesh;
  }

  /** 테마 하나의 겉모습. 한 번 만들면 계속 쓰고, 낮과 밤은 setNight()으로 바꾼다 */
  const made = new Map();
  function skinOf(theme){
    if(made.has(theme)) return made.get(theme);
    const c = theme.cube, grain = c.grain ? GRAIN[c.grain](c) : {};
    // 색 조각을 먼저 그리면 그 뒤에 가려질 몸통은 칠하지 않고 건너뛴다
    const tiles = bundle(tileGeometry(c), {
      roughness: c.rough, metalness: 0, clearcoat: c.coat, clearcoatRoughness: c.coat > .9 ? .04 : .18,
      map: grain.tileMap || null, bumpMap: grain.tileBump ? grain.bump : null, bumpScale: grain.tileBump || 0
    }, 54, 0);
    const bodies = bundle(bodyGeometry(BODY, c.corner), {
      roughness: c.bodyRough, metalness: 0, clearcoat: c.bodyCoat, clearcoatRoughness: .12,
      map: grain.bodyMap || null, bumpMap: grain.bodyBump ? grain.bump : null, bumpScale: grain.bodyBump || 0
    }, 27, 1);
    const skin = { tiles, bodies, color: { body: linear(c.body) }, veil: null, light: 0, ready: false };   // ready: 셰이더까지 준비됐는지
    FACES.forEach((face, i) => { skin.color[face] = linear(c.colors[i]); });
    skin.setNight = night => { skin.veil = linear(mix(c.body, night ? '#8a8a8a' : '#d8d8d8', .42)); };   // veil: 일시정지 중 색을 가릴 때 쓰는 색
    skin.setLight = value => { skin.light = tiles.material.envMapIntensity = bodies.material.envMapIntensity = value; };
    made.set(theme, skin);
    return skin;
  }

  CUBEX.skin = { SPACING, BODY, HALF, skinOf, isMade: theme => made.has(theme) };
})();
