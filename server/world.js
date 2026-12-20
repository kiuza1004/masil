'use strict';

/**
 * 단독 주택가(마을) 및 개인 주택(실내) 맵/좌표 정의
 * 서버와 클라이언트가 동일한 좌표 체계를 공유하여 이동 검증 및 상호작용 판정을 수행한다.
 */

const TOWN_CONFIG = {
  width: 1600,
  height: 1200,
  spawnX: 800,
  spawnY: 660,
  // 중앙 광장(공원)
  park: {
    x: 610,
    y: 450,
    width: 380,
    height: 300,
    fountain: { x: 800, y: 585, radius: 48 }
  },
  // 공용 상호작용 오브젝트
  objects: [
    { id: 'board_town', type: 'board', label: '마을 게시판', x: 800, y: 478, interactRadius: 72 },
    { id: 'bench_1', type: 'bench', label: '공원 벤치', x: 675, y: 585, interactRadius: 56 },
    { id: 'bench_2', type: 'bench', label: '공원 벤치', x: 925, y: 585, interactRadius: 56 },
    { id: 'bench_3', type: 'bench', label: '남쪽 벤치', x: 800, y: 710, interactRadius: 56 }
  ]
};

// 기본 8개의 단독 주택 필지 (위쪽 4채, 아래쪽 4채 - 중앙 공원과 가로수길 배치)
// 사용자가 8명을 초과하면 동적으로 추가 필지를 계산해 배정한다.
const BASE_HOUSE_LOTS = [
  { lotIndex: 0, address: '마실길 101호', x: 120, y: 120, width: 220, height: 170, doorX: 230, doorY: 318, roofDefault: '#e06d53' },
  { lotIndex: 1, address: '마실길 102호', x: 460, y: 120, width: 220, height: 170, doorX: 570, doorY: 318, roofDefault: '#5b8fb9' },
  { lotIndex: 2, address: '마실길 103호', x: 920, y: 120, width: 220, height: 170, doorX: 1030, doorY: 318, roofDefault: '#6ba368' },
  { lotIndex: 3, address: '마실길 104호', x: 1260, y: 120, width: 220, height: 170, doorX: 1370, doorY: 318, roofDefault: '#d99b43' },
  { lotIndex: 4, address: '마실길 201호', x: 120, y: 880, width: 220, height: 170, doorX: 230, doorY: 852, roofDefault: '#9c78b8' },
  { lotIndex: 5, address: '마실길 202호', x: 460, y: 880, width: 220, height: 170, doorX: 570, doorY: 852, roofDefault: '#d97288' },
  { lotIndex: 6, address: '마실길 203호', x: 920, y: 880, width: 220, height: 170, doorX: 1030, doorY: 852, roofDefault: '#4fa3a5' },
  { lotIndex: 7, address: '마실길 204호', x: 1260, y: 880, width: 220, height: 170, doorX: 1370, doorY: 852, roofDefault: '#c4835a' }
];

const HOUSE_INTERIOR = {
  width: 720,
  height: 540,
  walkBounds: { minX: 64, maxX: 656, minY: 108, maxY: 484 },
  spawnX: 360,
  spawnY: 380,
  exitDoor: { x: 360, y: 492, radius: 64 },
  objects: [
    { id: 'sofa_main', type: 'sofa', label: '거실 소파', x: 360, y: 205, interactRadius: 68 },
    { id: 'chair_desk', type: 'chair', label: '창가 의자', x: 165, y: 185, interactRadius: 56 },
    { id: 'guestbook_home', type: 'guestbook', label: '집 방명록', x: 565, y: 185, interactRadius: 64 }
  ]
};

const ROOF_PALETTE = [
  '#e06d53', '#5b8fb9', '#6ba368', '#d99b43',
  '#9c78b8', '#d97288', '#4fa3a5', '#c4835a'
];

const WALLPAPER_PALETTE = [
  { id: 'cream', name: '따뜻한 크림', wall: '#f6efe2', floor: '#d9b99b' },
  { id: 'mint', name: '산뜻한 민트', wall: '#e4f2ec', floor: '#cfa987' },
  { id: 'sky', name: '포근한 하늘', wall: '#e6eff8', floor: '#cbb39a' },
  { id: 'peach', name: '아늑한 피치', wall: '#faeae3', floor: '#d3aa8b' }
];

function getLotByIndex(lotIndex) {
  if (lotIndex < BASE_HOUSE_LOTS.length) {
    return BASE_HOUSE_LOTS[lotIndex];
  }
  // 9번째 이상 주민을 위한 확장 필지 (기존 필지 구역에 순환 배치 대신 측면/보조 필지)
  const extraIdx = lotIndex - BASE_HOUSE_LOTS.length;
  const col = extraIdx % 2;
  const row = Math.floor(extraIdx / 2);
  const x = col === 0 ? 120 : 1260;
  const y = 470 + (row % 2) * 180;
  return {
    lotIndex,
    address: `마실길 ${301 + extraIdx}호`,
    x,
    y,
    width: 220,
    height: 150,
    doorX: x + 110,
    doorY: y + 172,
    roofDefault: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length]
  };
}

function clampPosition(roomId, x, y) {
  const numX = Number(x);
  const numY = Number(y);
  if (!Number.isFinite(numX) || !Number.isFinite(numY)) {
    return roomId === 'town'
      ? { x: TOWN_CONFIG.spawnX, y: TOWN_CONFIG.spawnY }
      : { x: HOUSE_INTERIOR.spawnX, y: HOUSE_INTERIOR.spawnY };
  }

  if (roomId === 'town') {
    return {
      x: Math.max(40, Math.min(TOWN_CONFIG.width - 40, Math.round(numX))),
      y: Math.max(40, Math.min(TOWN_CONFIG.height - 40, Math.round(numY)))
    };
  }

  const b = HOUSE_INTERIOR.walkBounds;
  return {
    x: Math.max(b.minX, Math.min(b.maxX, Math.round(numX))),
    y: Math.max(b.minY, Math.min(b.maxY, Math.round(numY)))
  };
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

module.exports = {
  TOWN_CONFIG,
  BASE_HOUSE_LOTS,
  HOUSE_INTERIOR,
  ROOF_PALETTE,
  WALLPAPER_PALETTE,
  getLotByIndex,
  clampPosition,
  distance
};
