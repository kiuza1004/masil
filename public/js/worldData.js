'use strict';

window.MasilWorld = (function () {
  const TOWN_CONFIG = {
    width: 1800,
    height: 1400,
    spawnX: 900,
    spawnY: 710,
    park: {
      x: 585,
      y: 460,
      width: 610,
      height: 400,
      fountain: { x: 900, y: 650, radius: 52 }
    },
    buildings: [
      { id: 'library', type: 'library', label: '마실 도서관', x: 90, y: 470, width: 185, height: 155, doorX: 182, doorY: 652 },
      { id: 'driving_school', type: 'driving_school', label: '마실 운전교습소', x: 380, y: 470, width: 185, height: 155, doorX: 472, doorY: 652 },
      { id: 'sleep_room', type: 'sleep_room', label: '마실 수면방', x: 382, y: 822, width: 175, height: 130, doorX: 470, doorY: 970 },
      { id: 'arcade', type: 'arcade', label: '마실 오락실', x: 1215, y: 460, width: 175, height: 145, doorX: 1302, doorY: 632 },
      { id: 'music_room', type: 'music_room', label: '마실 음악방', x: 1215, y: 710, width: 175, height: 145, doorX: 1302, doorY: 882 },
      { id: 'tarot_house', type: 'tarot_house', label: '달빛 타로의 집', x: 1500, y: 455, width: 180, height: 150, doorX: 1590, doorY: 632 },
      { id: 'admin_room', type: 'admin_room', label: '마실 관리자 방', x: 1500, y: 710, width: 180, height: 145, doorX: 1590, doorY: 882 }
    ],
    objects: [
      { id: 'board_town', type: 'board', label: '마을 게시판', x: 900, y: 510, interactRadius: 76 },
      { id: 'manual_town', type: 'room_manual', label: '가상공간 사용설명서', x: 745, y: 510, interactRadius: 74 },
      { id: 'bench_1', type: 'bench', label: '공원 서쪽 벤치', x: 745, y: 650, interactRadius: 60 },
      { id: 'bench_2', type: 'bench', label: '공원 동쪽 벤치', x: 1055, y: 650, interactRadius: 60 },
      { id: 'bench_3', type: 'bench', label: '공원 남쪽 벤치', x: 900, y: 795, interactRadius: 60 },
      { id: 'library_bench', type: 'bench', label: '도서관 야외 독서석', x: 182, y: 705, interactRadius: 62 }
    ],
    trees: [
      { x: 60, y: 345 }, { x: 400, y: 345 }, { x: 610, y: 345 }, { x: 890, y: 345 }, { x: 1170, y: 345 }, { x: 1380, y: 345 }, { x: 1730, y: 345 },
      { x: 60, y: 1045 }, { x: 400, y: 1045 }, { x: 610, y: 1045 }, { x: 890, y: 1045 }, { x: 1170, y: 1045 }, { x: 1380, y: 1045 }, { x: 1730, y: 1045 },
      { x: 615, y: 495 }, { x: 1165, y: 495 }, { x: 615, y: 825 }, { x: 1165, y: 825 }
    ]
  };

  const BASE_HOUSE_LOTS = [
    { lotIndex: 0, address: '마실길 101호', x: 90, y: 90, width: 190, height: 160, doorX: 185, doorY: 278, roofDefault: '#e06d53' },
    { lotIndex: 1, address: '마실길 102호', x: 370, y: 90, width: 190, height: 160, doorX: 465, doorY: 278, roofDefault: '#5b8fb9' },
    { lotIndex: 2, address: '마실길 103호', x: 650, y: 90, width: 190, height: 160, doorX: 745, doorY: 278, roofDefault: '#6ba368' },
    { lotIndex: 3, address: '마실길 104호', x: 930, y: 90, width: 190, height: 160, doorX: 1025, doorY: 278, roofDefault: '#d99b43' },
    { lotIndex: 4, address: '마실길 105호', x: 1210, y: 90, width: 190, height: 160, doorX: 1305, doorY: 278, roofDefault: '#9c78b8' },
    { lotIndex: 5, address: '마실길 106호', x: 1490, y: 90, width: 190, height: 160, doorX: 1585, doorY: 278, roofDefault: '#d97288' },
    { lotIndex: 6, address: '마실길 201호', x: 90, y: 1140, width: 190, height: 160, doorX: 185, doorY: 1112, roofDefault: '#4fa3a5' },
    { lotIndex: 7, address: '마실길 202호', x: 370, y: 1140, width: 190, height: 160, doorX: 465, doorY: 1112, roofDefault: '#c4835a' },
    { lotIndex: 8, address: '마실길 203호', x: 650, y: 1140, width: 190, height: 160, doorX: 745, doorY: 1112, roofDefault: '#e08b53' },
    { lotIndex: 9, address: '마실길 204호', x: 930, y: 1140, width: 190, height: 160, doorX: 1025, doorY: 1112, roofDefault: '#5b9fb9' },
    { lotIndex: 10, address: '마실길 205호', x: 1210, y: 1140, width: 190, height: 160, doorX: 1305, doorY: 1112, roofDefault: '#7aa368' },
    { lotIndex: 11, address: '마실길 206호', x: 1490, y: 1140, width: 190, height: 160, doorX: 1585, doorY: 1112, roofDefault: '#b8789c' }
  ];

  const HOUSE_INTERIOR = {
    width: 720,
    height: 540,
    walkBounds: { minX: 64, maxX: 656, minY: 108, maxY: 484 },
    spawnX: 360,
    spawnY: 360,
    exitDoor: { x: 360, y: 492, radius: 68 },
    objects: [
      { id: 'sofa_main', type: 'sofa', label: '거실 소파', x: 360, y: 205, interactRadius: 68 },
      { id: 'chair_desk', type: 'chair', label: '창가 의자', x: 165, y: 185, interactRadius: 56 },
      { id: 'manual_house', type: 'room_manual', label: '집 사용설명서', x: 135, y: 355, interactRadius: 68 },
      { id: 'guestbook_home', type: 'guestbook', label: '집 방명록', x: 565, y: 185, interactRadius: 64 }
    ]
  };

  const DRIVING_SCHOOL_URL = 'https://kiuza1004.github.io/motion_driver1/';

  const DRIVING_SCHOOL_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'sim_1', type: 'simulator', label: '운전연습 시뮬레이터 1번', x: 220, y: 245, interactRadius: 86 },
      { id: 'sim_2', type: 'simulator', label: '운전연습 시뮬레이터 2번', x: 540, y: 245, interactRadius: 86 },
      { id: 'driving_chair', type: 'chair', label: '교습소 대기 의자', x: 380, y: 205, interactRadius: 58 },
      { id: 'manual_driving_school', type: 'room_manual', label: '운전교습소 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_driving_school', type: 'guestbook', label: '운전교습소 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const ARCADE_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      {
        id: 'arcade_defense',
        type: 'arcade_machine',
        label: '디펜스게임',
        url: 'https://kiuza1004.github.io/defenders4/',
        accent: '#4ea8de',
        x: 230,
        y: 250,
        interactRadius: 88
      },
      {
        id: 'arcade_fighter',
        type: 'arcade_machine',
        label: '모션 격투기게임',
        url: 'https://kiuza1004.github.io/motion_fighter2/',
        accent: '#ff6b6b',
        x: 530,
        y: 250,
        interactRadius: 88
      },
      { id: 'arcade_sofa', type: 'chair', label: '오락실 대기 의자', x: 380, y: 205, interactRadius: 58 },
      { id: 'manual_arcade', type: 'room_manual', label: '오락실 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_arcade', type: 'guestbook', label: '오락실 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const MUSIC_REPO_CONFIG = {
    owner: 'kiuza1004',
    repo: 'masil-music',
    pagesBase: 'https://kiuza1004.github.io/masil-music/',
    catalogUrl: 'https://kiuza1004.github.io/masil-music/songs.json'
  };

  const MUSIC_ROOM_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'jukebox_main', type: 'jukebox', label: '마실 주크박스 (음악 듣기)', x: 380, y: 235, interactRadius: 96 },
      { id: 'music_chair_l', type: 'chair', label: '감상 소파 (좌)', x: 205, y: 295, interactRadius: 60 },
      { id: 'music_chair_r', type: 'chair', label: '감상 소파 (우)', x: 555, y: 295, interactRadius: 60 },
      { id: 'manual_music_room', type: 'room_manual', label: '음악방 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_music_room', type: 'guestbook', label: '음악방 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const LIBRARY_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'library_kiosk', type: 'library_kiosk', label: '도서 열람대 (274편 책장)', x: 380, y: 235, interactRadius: 96 },
      { id: 'library_chair_l', type: 'chair', label: '독서 테이블 (좌)', x: 200, y: 295, interactRadius: 60 },
      { id: 'library_chair_r', type: 'chair', label: '독서 테이블 (우)', x: 560, y: 295, interactRadius: 60 },
      { id: 'manual_library', type: 'room_manual', label: '도서관 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_library', type: 'guestbook', label: '도서관 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const TAROT_HOUSE_URL = 'https://tarotmate-anti.vercel.app/';

  const TAROT_HOUSE_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'tarot_table_main', type: 'tarot_table', label: '신비의 타로점 테이블', x: 380, y: 235, interactRadius: 96 },
      { id: 'tarot_chair_l', type: 'chair', label: '달빛 상담석 (좌)', x: 205, y: 295, interactRadius: 60 },
      { id: 'tarot_chair_r', type: 'chair', label: '별빛 상담석 (우)', x: 555, y: 295, interactRadius: 60 },
      { id: 'manual_tarot_house', type: 'room_manual', label: '달빛 타로의 집 설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_tarot_house', type: 'guestbook', label: '달빛 타로의 집 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const SLEEP_ROOM_URL = 'https://kiuza1004.github.io/anti_cool_jam/';

  const SLEEP_ROOM_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'sleep_pod_main', type: 'sleep_pod', label: '수면 음악 침대 (편안한 잠·Anti Cool Jam)', x: 380, y: 235, interactRadius: 96 },
      { id: 'sleep_chair_l', type: 'chair', label: '포근한 빈백 (좌)', x: 205, y: 295, interactRadius: 60 },
      { id: 'sleep_chair_r', type: 'chair', label: '포근한 빈백 (우)', x: 555, y: 295, interactRadius: 60 },
      { id: 'manual_sleep_room', type: 'room_manual', label: '수면방 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_sleep_room', type: 'guestbook', label: '수면방 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const ADMIN_ROOM_INTERIOR = {
    width: 760,
    height: 560,
    walkBounds: { minX: 64, maxX: 696, minY: 108, maxY: 504 },
    spawnX: 380,
    spawnY: 410,
    exitDoor: { x: 380, y: 512, radius: 68 },
    objects: [
      { id: 'admin_desk_main', type: 'admin_desk', label: '관리자 의견함 & 운영 데스크', x: 380, y: 235, interactRadius: 96 },
      { id: 'admin_chair_l', type: 'chair', label: '민원 상담 의자 (좌)', x: 205, y: 295, interactRadius: 60 },
      { id: 'admin_chair_r', type: 'chair', label: '민원 상담 의자 (우)', x: 555, y: 295, interactRadius: 60 },
      { id: 'manual_admin_room', type: 'room_manual', label: '관리자 방 사용설명서', x: 115, y: 410, interactRadius: 72 },
      { id: 'guestbook_admin_room', type: 'guestbook', label: '관리자 방 방명록', x: 645, y: 410, interactRadius: 72 }
    ]
  };

  const PUBLIC_INTERIORS = {
    library: LIBRARY_INTERIOR,
    driving_school: DRIVING_SCHOOL_INTERIOR,
    sleep_room: SLEEP_ROOM_INTERIOR,
    arcade: ARCADE_INTERIOR,
    music_room: MUSIC_ROOM_INTERIOR,
    tarot_house: TAROT_HOUSE_INTERIOR,
    admin_room: ADMIN_ROOM_INTERIOR
  };

  const ROOF_PALETTE = [
    '#e06d53', '#5b8fb9', '#6ba368', '#d99b43',
    '#9c78b8', '#d97288', '#4fa3a5', '#c4835a'
  ];

  function getLotByIndex(lotIndex) {
    const safeIndex = Math.max(0, Number(lotIndex) || 0);
    if (safeIndex < BASE_HOUSE_LOTS.length) return BASE_HOUSE_LOTS[safeIndex];
    const extraIdx = safeIndex - BASE_HOUSE_LOTS.length;
    const x = 90;
    const y = 735 + (extraIdx % 2) * 110;
    return {
      lotIndex: safeIndex,
      address: `마실길 ${301 + extraIdx}호`,
      x,
      y,
      width: 190,
      height: 130,
      doorX: x + 95,
      doorY: y + 148,
      roofDefault: ROOF_PALETTE[safeIndex % ROOF_PALETTE.length]
    };
  }

  const WALLPAPER_MAP = {
    cream: { name: '따뜻한 크림', wall: '#f6efe2', floor: '#d9b99b' },
    mint: { name: '산뜻한 민트', wall: '#e4f2ec', floor: '#cfa987' },
    sky: { name: '포근한 하늘', wall: '#e6eff8', floor: '#cbb39a' },
    peach: { name: '아늑한 피치', wall: '#faeae3', floor: '#d3aa8b' }
  };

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
    BASE_HOUSE_LOTS,
    HOUSE_INTERIOR,
    DRIVING_SCHOOL_INTERIOR,
    DRIVING_SCHOOL_URL,
    ARCADE_INTERIOR,
    MUSIC_ROOM_INTERIOR,
    LIBRARY_INTERIOR,
    TAROT_HOUSE_INTERIOR,
    TAROT_HOUSE_URL,
    SLEEP_ROOM_INTERIOR,
    SLEEP_ROOM_URL,
    ADMIN_ROOM_INTERIOR,
    MUSIC_REPO_CONFIG,
    PUBLIC_INTERIORS,
    WALLPAPER_MAP,
    ROOF_PALETTE,
    HAIR_COLORS,
    SHIRT_COLORS,
    ACCESSORIES,
    EMOTE_EMOJI,
    getLotByIndex
  };
})();
