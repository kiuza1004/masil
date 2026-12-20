'use strict';

window.MasilWorld = (function () {
  const TOWN_CONFIG = {
    width: 1600,
    height: 1200,
    park: {
      x: 610,
      y: 450,
      width: 380,
      height: 300,
      fountain: { x: 800, y: 585, radius: 48 }
    },
    objects: [
      { id: 'board_town', type: 'board', label: '마을 게시판', x: 800, y: 478, interactRadius: 72 },
      { id: 'bench_1', type: 'bench', label: '공원 벤치', x: 675, y: 585, interactRadius: 56 },
      { id: 'bench_2', type: 'bench', label: '공원 벤치', x: 925, y: 585, interactRadius: 56 },
      { id: 'bench_3', type: 'bench', label: '남쪽 벤치', x: 800, y: 710, interactRadius: 56 }
    ],
    trees: [
      { x: 90, y: 390 }, { x: 375, y: 390 }, { x: 545, y: 390 },
      { x: 1055, y: 390 }, { x: 1225, y: 390 }, { x: 1510, y: 390 },
      { x: 90, y: 810 }, { x: 375, y: 810 }, { x: 545, y: 810 },
      { x: 1055, y: 810 }, { x: 1225, y: 810 }, { x: 1510, y: 810 },
      { x: 635, y: 475 }, { x: 965, y: 475 }, { x: 635, y: 725 }, { x: 965, y: 725 }
    ]
  };

  const HOUSE_INTERIOR = {
    width: 720,
    height: 540,
    walkBounds: { minX: 64, maxX: 656, minY: 108, maxY: 484 },
    exitDoor: { x: 360, y: 492, radius: 64 },
    objects: [
      { id: 'sofa_main', type: 'sofa', label: '거실 소파', x: 360, y: 205, interactRadius: 68 },
      { id: 'chair_desk', type: 'chair', label: '창가 의자', x: 165, y: 185, interactRadius: 56 },
      { id: 'guestbook_home', type: 'guestbook', label: '집 방명록', x: 565, y: 185, interactRadius: 64 }
    ]
  };

  const WALLPAPER_MAP = {
    cream: { name: '따뜻한 크림', wall: '#f6efe2', floor: '#d9b99b' },
    mint: { name: '산뜻한 민트', wall: '#e4f2ec', floor: '#cfa987' },
    sky: { name: '포근한 하늘', wall: '#e6eff8', floor: '#cbb39a' },
    peach: { name: '아늑한 피치', wall: '#faeae3', floor: '#d3aa8b' }
  };

  const ROOF_PALETTE = [
    '#e06d53', '#5b8fb9', '#6ba368', '#d99b43',
    '#9c78b8', '#d97288', '#4fa3a5', '#c4835a'
  ];

  const HAIR_COLORS = ['#3b2f2f', '#6b4226', '#212529', '#b5651d', '#7c4d8c'];
  const SHIRT_COLORS = ['#4a90d9', '#e06d53', '#58a477', '#e0a443', '#966fd6', '#e07a9a'];
  const ACCESSORIES = [
    { id: 'none', label: '없음' },
    { id: 'cap', label: '모자' },
    { id: 'glasses', label: '안경' },
    { id: 'ribbon', label: '리본' }
  ];

  const EMOTE_EMOJI = {
    wave: '👋',
    heart: '❤️',
    laugh: '😄',
    clap: '👏',
    coffee: '☕',
    wow: '😮'
  };

  return {
    TOWN_CONFIG,
    HOUSE_INTERIOR,
    WALLPAPER_MAP,
    ROOF_PALETTE,
    HAIR_COLORS,
    SHIRT_COLORS,
    ACCESSORIES,
    EMOTE_EMOJI
  };
})();
