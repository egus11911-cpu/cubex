/* 작은 큐브 그림: 3D 화면을 하나 더 띄우지 않고 2D 캔버스에 직접 그린다.
   테마 미리보기와 게임 방법의 움직이는 시범에 쓴다. */
(function(){
  'use strict';
  const { toRgb } = CUBEX.util;
  const { AXES, DIRS, HOME } = CUBEX.cubeInfo;

  const rotation = (axis, a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return axis === 'x' ? [1,0,0, 0,c,-s, 0,s,c] : axis === 'y' ? [c,0,s, 0,1,0, -s,0,c] : [c,-s,0, s,c,0, 0,0,1];
  };
  const multiply = (a, b) => a.map((_, i) => { const r = Math.floor(i / 3) * 3, c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });

  const FRONT = [1,0,0, 0,1,0, 0,0,1];
  const CORNER = multiply(rotation('x', .46), rotation('y', -.62));   // 위와 오른쪽이 함께 보이는 각도
  const BELOW = multiply(rotation('x', -.52), rotation('y', -.62));   // 아래에서 올려다본 각도
  const DISTANCE = 10.5, LIGHT = [-.30, .62, .72];
  const ALL = [null], NEAR_LAST = [-1, 0, 1], NEAR_FIRST = [1, 0, -1], MIDDLE_FIRST = [-1, 1, 0];
  const quad = new Float64Array(8 + 27 * 8), paint = [];   // 그리는 동안 쓰는 자리: 몸통 면 하나, 그 뒤로 색 조각들의 모서리와 색

  // 색을 light배로 어둡게
  const parsed = new Map();
  function shade(hex, light){
    let c = parsed.get(hex);
    if(!c) parsed.set(hex, c = toRgb(hex));
    return `rgb(${Math.round(c[0] * light)},${Math.round(c[1] * light)},${Math.round(c[2] * light)})`;
  }

  class MiniCube {
    constructor(look){
      this.model = new CUBEX.Cube();
      this.look = look;                    // 테마의 cube 항목
      this.view = CORNER;
      this.turning = null;                 // { axis, layer, angle }. layer가 없으면 큐브 전체
      this.colorOf = null;                 // (조각 번호, 면 번호) → 색. 없으면 테마 색 그대로
    }

    /** size는 정면에서 본 한 면의 길이(px). 움직이는 동안 매 장면 부르므로, 도중에 새 배열이나 객체를 거의 만들지 않는다 */
    draw(ctx, cx, cy, size){
      const { model, look, turning } = this, k = size / 3 * (DISTANCE - 1.5);
      const axis = turning && turning.layer !== undefined ? AXES.indexOf(turning.axis) : -1;
      const whole = turning && turning.layer === undefined ? multiply(this.view, rotation(turning.axis, turning.angle)) : this.view;
      const r = Math.min(.48, look.radius / look.size), half = look.size / 2;

      // 돌아가는 층이 있으면 세 겹으로 나누어 먼 쪽부터 그린다. 한 겹 안에서는 서로 가리는 면이 없다.
      let slabs = ALL;
      if(axis >= 0){
        const eye = whole[6 + axis] * DISTANCE;        // 보는 사람이 그 축의 어느 쪽에 있는지
        slabs = eye > .5 ? NEAR_LAST : eye < -.5 ? NEAR_FIRST : MIDDLE_FIRST;
      }
      ctx.lineJoin = 'round'; ctx.lineWidth = size * .022;
      for(const slab of slabs){
        const m = axis >= 0 && slab === turning.layer ? multiply(whole, rotation(turning.axis, turning.angle)) : whole;
        let count = 0;                                 // 이 겹에서 보이는 색 조각의 수
        // 큐브를 기준으로 (x, y, z)인 점이 화면의 어디에 찍히는지
        const spot = (at, x, y, z) => { const s = k / (DISTANCE - m[6] * x - m[7] * y - m[8] * z); quad[at] = cx + (m[0] * x + m[1] * y + m[2] * z) * s; quad[at + 1] = cy - (m[3] * x + m[4] * y + m[5] * z) * s; };
        // 가운데가 (x, y, z)이고 한 변의 절반이 h인 면의 네 모서리. 면은 f번 방향을 바라본다
        const corners = (at, f, x, y, z, h) => {
          const a = f < 2, b = f > 3;                  // 면의 가로축: a면 y, 아니면 x. 세로축: b면 y, 아니면 z
          for(let j = 0; j < 4; j++){ const u = j === 1 || j === 2 ? h : -h, v = j > 1 ? h : -h; spot(at + j * 2, a ? x : x + u, (a ? y + u : y) + (b ? v : 0), b ? z : z + v); }
        };
        for(let f = 0; f < 6; f++){                    // 같은 쪽을 보는 면끼리는 밝기가 같으니 몸통을 한 번에 칠한다
          const d = DIRS[f], nx = m[0] * d[0] + m[1] * d[1] + m[2] * d[2], ny = m[3] * d[0] + m[4] * d[1] + m[5] * d[2], nz = m[6] * d[0] + m[7] * d[1] + m[8] * d[2];
          const inner = axis >= 0 && f >> 1 === axis;  // 층과 층 사이에 드러나는 면
          const light = Math.min(1, .74 + .34 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]));
          let any = false;
          for(let i = 0; i < 27; i++){
            const p = model.pos[i], face = model.facing(i, f);
            if((axis >= 0 && p[axis] !== slab) || (face < 0 && !inner)) continue;
            const x = p[0] + d[0] * .5, y = p[1] + d[1] * .5, z = p[2] + d[2] * .5;
            if(nz * DISTANCE - (nx * (m[0] * x + m[1] * y + m[2] * z) + ny * (m[3] * x + m[4] * y + m[5] * z) + nz * (m[6] * x + m[7] * y + m[8] * z)) <= 0) continue;
            if(!any){ any = true; ctx.beginPath(); }
            corners(0, f, x, y, z, .5);
            ctx.moveTo(quad[0], quad[1]); ctx.lineTo(quad[2], quad[3]); ctx.lineTo(quad[4], quad[5]); ctx.lineTo(quad[6], quad[7]); ctx.closePath();
            if(face < 0) continue;
            corners(8 + count * 8, f, x, y, z, half);
            paint[count++] = shade(this.colorOf ? this.colorOf(i, face) : look.colors[face], light);
          }
          if(any){ ctx.fillStyle = ctx.strokeStyle = shade(look.body, light); ctx.fill(); ctx.stroke(); }
        }
        for(let n = 0; n < count; n++){
          const at = 8 + n * 8;
          ctx.fillStyle = paint[n]; ctx.beginPath();
          for(let j = 0; j < 4; j++){                  // 네 귀퉁이를 둥글린다
            const x = quad[at + j * 2], y = quad[at + j * 2 + 1], a = at + (j + 3) % 4 * 2, b = at + (j + 1) % 4 * 2;
            const sx = x + (quad[a] - x) * r, sy = y + (quad[a + 1] - y) * r;
            j ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(x, y, x + (quad[b] - x) * r, y + (quad[b + 1] - y) * r);
          }
          ctx.closePath(); ctx.fill();
        }
      }
    }

    // 돌리던 동작을 끝맺는다
    commit(axis, layer, dir){
      (layer === undefined ? [-1, 0, 1] : [layer]).forEach(l => this.model.turn(axis, l, dir));
      this.turning = null;
    }
  }

  /** 화면 배율에 맞춘 캔버스를 준비하고 그리기 도구를 돌려준다. 좌표는 CSS 픽셀 */
  function prepare(canvas, w, h){
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if(canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  CUBEX.MiniCube = MiniCube;
  CUBEX.mini = { FRONT, CORNER, BELOW, HOME, prepare };
})();
