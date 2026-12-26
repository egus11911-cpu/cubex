CUBEX에 쓰인 것들과 이용 허락

배경음악 (assets/audio)
  「느린 오후」(놀이 모드), 「남은 시간」(타임어택), 완성 음악은 이 게임을 위해 새로 만든 곡이다.
  녹음에 쓴 악기 소리는 다음과 같다.

  - 피아노: Salamander Grand Piano V3, Alexander Holm 녹음
    CC BY 3.0  https://creativecommons.org/licenses/by/3.0/
    원본  https://archive.org/details/SalamanderGrandPianoV3
    바꾼 점: 음높이와 크기, 음색을 조절해 곡으로 연주하고 MP3로 저장했다.

  - 나머지 악기: MuseScore_General 사운드폰트, S. Christian Collins 외
    MIT  MuseScore_General-MIT.txt

효과음
  녹음 파일 없이 js/sound.js가 그 자리에서 만들어 낸다.

글꼴 (css/fonts.css, assets/fonts/CubexText.woff2)
  - Cubex Text: Pretendard에서 필요한 글자만 남기고 이름을 바꾼 것, 길형진
    SIL OFL 1.1  Pretendard-OFL.txt
    fonts.css에는 화면에 나오는 글자만 담았다. CubexText.woff2는 자주 쓰는 한글 2,350자를 담은 것으로,
    글을 고쳐 써서 fonts.css에 없는 글자가 생겼을 때만 브라우저가 불러온다.
  - Space Grotesk: 숫자와 로고에 필요한 글자만 남긴 것, The Space Grotesk Project Authors
    SIL OFL 1.1  SpaceGrotesk-OFL.txt

입체 화면 (lib/three.min.js)
  three.js r128
  MIT  three.js-MIT.txt
  바꾼 점: 이 게임에 쓰이는 부분만 남겨 크기를 줄였다. 셰이더 정보를 처음 그릴 때 읽도록 미뤄서,
  셰이더를 만드는 동안 화면이 멈추지 않게 했다.
