/* 테마: 한 테마는 배경 그림, UI 색, 큐브의 재질과 모양, 돌아가는 소리를 함께 바꾼다.
   day는 놀이 모드, night는 타임어택에서 쓰인다. 색은 테마마다 한 가지 색조와 강조색 하나로만 이룬다. */
(function(){
  'use strict';

  // cube.colors 순서: 오른쪽, 왼쪽, 위, 아래, 앞, 뒤
  const THEMES = {
    paper: {
      name: '종이', scene: 'paper', sound: 'plastic',
      day:   { sky: ['#f8f4ec','#f5efe4','#efe6d6'], disc: '#f0c3a3', layers: ['#ecdfca','#e4d3b9','#d9c4a5','#ccb38f','#bda078'],
               ink: '#2c2925', sub: '#6e655a', accent: '#c8481f', surface: '#fdfbf6' },
      night: { sky: ['#1a1816','#1f1c19','#27221d'], disc: '#d8c4a0', layers: ['#2c2721','#352d25','#3e342a','#483c2f','#524434'],
               ink: '#f4ede1', sub: '#aea291', accent: '#ff7a4f', surface: '#2b2621' },
      cube: { body: '#2a2724', colors: ['#d8432f','#ef8a26','#fbf8f0','#f4c430','#3d9c5d','#2e76b5'],
              size: .79, radius: .11, bevel: .020, height: .024, dome: 0, corner: .09,
              rough: .62, coat: 0, bodyRough: .7, bodyCoat: 0, grain: 'paper' }
    },
    mist: {
      name: '안개', scene: 'mist', sound: 'soft',
      day:   { sky: ['#f0f4f6','#e5ecf0','#d7e1e7'], disc: '#fbfdfe', layers: ['#cad6de','#b5c5d0','#9bb0be','#7f98a9','#637e91'],
               ink: '#1f2d37', sub: '#51646f', accent: '#2a688f', surface: '#fafcfd' },
      night: { sky: ['#0f161c','#14202a','#1c2c39'], disc: '#c3d3de', layers: ['#243848','#1f3140','#1a2a37','#15232e','#111c25'],
               ink: '#eaf1f5', sub: '#95a9b7', accent: '#8fc7ec', surface: '#1c2933' },
      cube: { body: '#9fb0bc', colors: ['#c93f4b','#ee8c48','#fbfdfe','#f3d463','#4aa283','#4280be'],
              size: .81, radius: .17, bevel: .035, height: .03, dome: .008, corner: .13,
              rough: .38, coat: .15, bodyRough: .5, bodyCoat: 0, grain: 'frost' }
    },
    forest: {
      name: '숲', scene: 'forest', sound: 'wood',
      day:   { sky: ['#f2f4ea','#e8eddd','#d9e2cb'], disc: '#fcfbf2', layers: ['#c8d5b8','#adbf9c','#8ea67f','#6e8b64','#516f4c'],
               ink: '#222b1f', sub: '#55624e', accent: '#44703a', surface: '#fbfcf6' },
      night: { sky: ['#0e1512','#131e19','#1b2b23'], disc: '#dbe3c4', layers: ['#24382d','#1e3026','#19281f','#132018','#0e1812'],
               ink: '#ecf2e7', sub: '#96a899', accent: '#b6de8d', surface: '#1b2821' },
      cube: { body: '#7a5637', colors: ['#a93327','#dd7624','#f5eddb','#ebc13f','#4a8641','#2f628f'],
              size: .74, radius: .07, bevel: .016, height: .014, dome: 0, corner: .07,
              rough: .55, coat: 0, bodyRough: .62, bodyCoat: 0, grain: 'wood' }
    },
    blossom: {
      name: '벚꽃', scene: 'blossom', sound: 'pebble',
      day:   { sky: ['#fcf3f3','#f9e8ea','#f4dae0'], disc: '#fffbfb', layers: ['#f1d1d8','#eac1cb','#e1aebb','#d79bab','#cb889a'],
               ink: '#3a2028', sub: '#7d545f', accent: '#bf3f62', surface: '#fffafa' },
      night: { sky: ['#1a1117','#23161f','#2f1e2a'], disc: '#f3d6dc', layers: ['#3c2633','#34202c','#2c1b25','#25171f','#1e1319'],
               ink: '#faedf0', sub: '#bb99a6', accent: '#ff98b3', surface: '#2b1d26' },
      cube: { body: '#dfa9b4', colors: ['#d63f60','#f4945c','#fffdfb','#f8d76a','#6ab888','#669bd9'],
              size: .77, radius: .27, bevel: .11, height: .055, dome: .018, corner: .17,
              rough: .3, coat: .35, bodyRough: .55, bodyCoat: .1, grain: null }
    },
    sea: {
      name: '바다', scene: 'sea', sound: 'glass',
      day:   { sky: ['#f0f7f6','#e3f0f0','#cfe5e6'], disc: '#fffdf5', layers: ['#b0d4d7','#8fc0c5','#69a7af','#478c96','#2e737e'],
               ink: '#10303a', sub: '#40656e', accent: '#0a7181', surface: '#f8fdfd' },
      night: { sky: ['#07121a','#0b1c27','#122c3b'], disc: '#dbeae7', layers: ['#163748','#122e3d','#0e2532','#0b1d28','#08161f'],
               ink: '#e8f4f5', sub: '#8cacb6', accent: '#6bd6df', surface: '#122532' },
      cube: { body: '#0e2f3e', colors: ['#e3364a','#ff8b3d','#f5fbfb','#ffd54d','#159b77','#1f6fd0'],
              size: .80, radius: .10, bevel: .045, height: .04, dome: 0, corner: .08,
              rough: .1, coat: 1, bodyRough: .3, bodyCoat: .6, grain: 'glass' }
    },
    ink: {
      name: '먹', scene: 'ink', sound: 'stone',
      day:   { sky: ['#f6f5f1','#f0efeb','#e6e5e0'], disc: '#dcdbd5', layers: ['#c9c8c3','#a9a8a4','#807f7c','#565553','#31302f'],
               ink: '#1d1d1c', sub: '#5e5d59', accent: '#ab2f24', surface: '#fcfbf8' },
      night: { sky: ['#0d0d0e','#131314','#1c1c1d'], disc: '#e2e1dc', layers: ['#5a5a5a','#444445','#303031','#212122','#151516'],
               ink: '#f3f2ee', sub: '#a3a29d', accent: '#f0705c', surface: '#222223' },
      cube: { body: '#161617', colors: ['#a82a24','#d9702b','#f2efe6','#e6bf45','#477a52','#2c5a88'],
              size: .84, radius: .035, bevel: .012, height: .016, dome: 0, corner: .045,
              rough: .34, coat: .7, bodyRough: .22, bodyCoat: 1, grain: null }
    }
  };

  CUBEX.themes = THEMES;
  CUBEX.themeOrder = ['paper', 'mist', 'forest', 'blossom', 'sea', 'ink'];
})();
