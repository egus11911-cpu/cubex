/* 처음 맞추는 사람을 위한 순서. 이 게임은 정면을 보고 하니까, 정면에서 가로줄과 세로줄을 미는 동작만으로
   끝까지 맞출 수 있는 공식을 골랐다. 무작위로 섞은 큐브를 이 순서대로만 돌려 모두 맞춰지는 것을 확인했다. */
(function(){
  'use strict';

  // 기호: R 오른쪽 세로줄 위로, L 왼쪽 세로줄 아래로, M 가운데 세로줄 아래로, U 윗줄 왼쪽으로, D 아랫줄 오른쪽으로.
  // '가 붙으면 반대 방향, 2가 붙으면 두 번. y는 시점을 돌려 오른쪽 면을, y'는 왼쪽 면을 정면에 두는 것.
  const LAYER = { R: ['x', 1, -1], L: ['x', -1, 1], M: ['x', 0, 1], U: ['y', 1, -1], D: ['y', -1, 1] };
  const PUSH = { R: '↑', "R'": '↓', L: '↓', "L'": '↑', M: '↓', "M'": '↑', U: '←', "U'": '→', D: '→', "D'": '←' };

  /** 공식 글을 한 동작씩 나눈다. 시점을 돌리는 동작은 layer가 없다 */
  function parse(text){
    return text.trim().split(/\s+/).flatMap(token => {
      const letter = token[0], back = token.includes("'"), times = token.includes('2') ? 2 : 1;
      const step = letter === 'y'
        ? { axis: 'y', dir: back ? 1 : -1, view: back ? '왼쪽 면을 정면으로' : '오른쪽 면을 정면으로' }
        : { axis: LAYER[letter][0], layer: LAYER[letter][1], dir: LAYER[letter][2] * (back ? -1 : 1), letter, push: PUSH[letter + (back ? "'" : '')] };
      return Array.from({ length: times }, () => Object.assign({}, step));
    });
  }
  function apply(cube, steps){
    steps.forEach(s => (s.view ? [-1, 0, 1] : [s.layer]).forEach(layer => cube.turn(s.axis, layer, s.dir)));
    return cube;
  }
  const reverse = steps => steps.slice().reverse().map(s => Object.assign({}, s, { dir: -s.dir }));

  // colored: 그림에서 색을 칠할 조각. 나머지는 아직 신경 쓰지 않아도 된다는 뜻으로 흐리게 둔다.
  // h는 조각의 원래 자리 [x, y, z], face는 면 번호(0 오른쪽, 1 왼쪽, 2 위, 3 아래, 4 앞, 5 뒤)
  const kind = h => 3 - h.filter(v => v === 0).length;     // 1 가운데, 2 변, 3 모서리
  const below = h => h[1] < 1;
  const STEPS = [
    {
      title: '아래에 흰 십자 만들기',
      text: '큐브 바깥을 밀어 가운데가 흰색인 면을 아래로 보내요. 흰색이 있는 변 조각 네 개를 아래로 모아 십자를 만드는데, 조각의 옆 색이 그 옆면의 가운데 색과 같아야 해요. 공식 없이 하나씩 옮겨 보세요.',
      colored: h => kind(h) === 1 || (kind(h) === 2 && h[1] === -1), look: 'below'
    },
    {
      title: '아래층 모서리 채우기',
      text: '흰색이 있는 모서리 조각을 윗줄에서 찾아, 들어갈 자리의 바로 위인 정면 오른쪽에 둬요. 자리에 꼭 맞게 들어갈 때까지 아래 동작을 되풀이해요. 많아도 다섯 번이면 돼요. 윗줄에 없으면 잘못 들어간 모서리를 정면 오른쪽 아래에 두고 한 번 해서 꺼내요.',
      formulas: [{ moves: "R U R' U'", demo: "R U R' U' R U R' U' R U R' U'" }],
      colored: h => h[1] === -1 || kind(h) === 1
    },
    {
      title: '가운데 층 채우기',
      text: '윗줄에서 노란색이 없는 변 조각을 찾아, 옆 색을 정면의 가운데 색과 맞춰요. 윗면에 보이는 색이 어느 쪽 면의 색인지에 따라 넣는 방향을 골라요. 윗줄에 없으면 잘못 들어간 변을 정면 오른쪽에 두고 오른쪽으로 넣기를 한 번 해서 꺼내요.',
      formulas: [{ label: '오른쪽으로 넣기', moves: "U R U' R' y U' L' U L" }, { label: '왼쪽으로 넣기', moves: "U' L' U L y' U R U' R'" }],
      colored: h => below(h) || kind(h) === 1
    },
    {
      title: '위에 노란 십자 만들기',
      text: '윗면에 노란 십자가 보일 때까지 되풀이해요. 노란 칸이 가운데뿐이면 그냥 시작하고, ㄱ자면 뒤쪽과 왼쪽에, 한 줄이면 가로로 오게 두고 시작해요. 옆 색은 아직 달라도 괜찮아요.',
      formulas: [{ moves: "R U R' U' M' U R U' R' M" }],
      colored: (h, face) => below(h) || kind(h) === 1 || (kind(h) === 2 && face === 2)
    },
    {
      title: '십자의 옆 색 맞추기',
      text: '윗줄을 돌려 옆 색이 맞는 변이 두 개가 되게 해요. 둘이 서로 이웃하면 시점을 돌려 오른쪽과 뒤쪽에 오게 하고, 마주 보면 그대로 한 번 한 뒤 다시 찾아요.',
      formulas: [{ moves: "R U R' U R U2 R' U" }],
      colored: h => below(h) || kind(h) < 3
    },
    {
      title: '위 모서리 자리 찾기',
      text: '색 세 개가 둘레의 가운데 색들과 같은 모서리를 찾아요. 방향은 틀려도 괜찮아요. 시점을 돌려 그 모서리를 정면 오른쪽 위에 두고, 네 모서리가 모두 제자리에 올 때까지 되풀이해요. 하나도 없으면 아무 데서나 한 번 해요.',
      formulas: [{ moves: "U R U' L' U R' U' L" }],
      colored: () => true
    },
    {
      title: '위 모서리 돌려 맞추기',
      text: '정면 오른쪽 위 모서리의 노란색이 위를 볼 때까지 두 번 또는 네 번 되풀이해요. 그다음 시점은 그대로 두고 윗줄만 돌려, 남은 모서리를 같은 자리로 데려와 똑같이 해요. 도중에 아래가 흐트러져 보여도 끝나면 돌아와요.',
      formulas: [{ moves: "R' D' R D", demo: "R' D' R D R' D' R D U R' D' R D R' D' R D R' D' R D R' D' R D U'" }],
      colored: () => true
    }
  ];

  CUBEX.lessons = { STEPS, parse, apply, reverse };
})();
