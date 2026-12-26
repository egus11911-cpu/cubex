/* 큐브의 규칙: 조각 27개의 위치와 방향만 다룬다. 화면이나 3D와는 아무 관계가 없다.
   모든 조각은 큐브 중심을 축으로만 도니까, 방향(24가지 중 하나)만 알면 위치도 정해진다. */
(function(){
  'use strict';

  const AXES = ['x', 'y', 'z'];
  const FACES = ['right', 'left', 'up', 'down', 'front', 'back'];
  const DIRS = [[1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]];

  const HOME = [];
  for(let x = -1; x <= 1; x++) for(let y = -1; y <= 1; y++) for(let z = -1; z <= 1; z++) HOME.push([x, y, z]);

  // ---------- 90도 회전들로 만들 수 있는 방향 24가지 (3×3 정수 행렬, 행 우선) ----------
  const QUARTER = {
    x: [1,0,0, 0,0,-1, 0,1,0],
    y: [0,0,1, 0,1,0, -1,0,0],
    z: [0,-1,0, 1,0,0, 0,0,1]
  };
  const multiply = (a, b) => a.map((_, i) => {
    const r = Math.floor(i / 3) * 3, c = i % 3;
    return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6] + 0;
  });
  const apply = (m, v) => [0, 3, 6].map(r => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2] + 0);

  const ROTATIONS = [[1,0,0, 0,1,0, 0,0,1]];
  const indexOf = new Map([[ROTATIONS[0].join(), 0]]);
  for(let i = 0; i < ROTATIONS.length; i++){
    for(const axis of AXES){
      const m = multiply(QUARTER[axis], ROTATIONS[i]);
      if(!indexOf.has(m.join())){ indexOf.set(m.join(), ROTATIONS.length); ROTATIONS.push(m); }
    }
  }
  const PRODUCT = ROTATIONS.map(a => ROTATIONS.map(b => indexOf.get(multiply(a, b).join())));
  const TURN = {};
  for(const axis of AXES){
    const one = indexOf.get(QUARTER[axis].join());
    TURN[axis] = { '1': one, '-1': PRODUCT[one][PRODUCT[one][one]] };
  }

  // 조각이 r번 방향일 때 큐브의 d번 방향으로 내보이는 그 조각의 면 번호
  const SHOWN = ROTATIONS.map(m => DIRS.map(dir => {
    const local = [0, 1, 2].map(c => m[c] * dir[0] + m[c + 3] * dir[1] + m[c + 6] * dir[2] + 0);
    return DIRS.findIndex(d => d.every((v, k) => v === local[k]));
  }));

  class Cube {
    constructor(){ this.reset(); }

    reset(){
      this.rot = new Array(27).fill(0);
      this.pos = HOME.map(p => p.slice());
    }

    // axis축의 layer(-1, 0, 1)층을 dir(1 또는 -1) 방향으로 90도
    turn(axis, layer, dir){
      const a = AXES.indexOf(axis), t = TURN[axis][dir];
      this.pos.forEach((p, i) => {
        if(p[a] !== layer) return;
        this.rot[i] = PRODUCT[t][this.rot[i]];
        this.pos[i] = apply(ROTATIONS[this.rot[i]], HOME[i]);
      });
    }

    // 조각 i가 d번 방향으로 내보이는 면 번호 (둘 다 FACES 순서). 스티커가 없는 안쪽 면이면 -1
    facing(i, d){
      const p = this.pos[i], dir = DIRS[d];
      return p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2] === 1 ? SHOWN[this.rot[i]][d] : -1;
    }

    // 어느 방향에서 보든 한 면이 한 색이면 완성이다 (큐브 전체가 돌아가 있어도 된다)
    isSolved(){
      return DIRS.every((_, d) => {
        let color = -1;
        return this.pos.every((_, i) => {
          const face = this.facing(i, d);
          if(face >= 0 && color < 0) color = face;
          return face < 0 || face === color;
        });
      });
    }

    // 저장용 글자 27개. 방향 번호를 a~x로 적는다
    toString(){ return this.rot.map(r => String.fromCharCode(97 + r)).join(''); }
    load(text){
      if(typeof text !== 'string' || !/^[a-x]{27}$/.test(text)) return false;
      const rot = [...text].map(c => c.charCodeAt(0) - 97), pos = rot.map((r, i) => apply(ROTATIONS[r], HOME[i]));
      if(new Set(pos.map(p => p.join())).size !== 27) return false;
      this.rot = rot; this.pos = pos;
      return true;
    }
  }

  CUBEX.Cube = Cube;
  CUBEX.cubeInfo = { AXES, FACES, DIRS, HOME, ROTATIONS };
})();
