# 변경 이력 (CHANGELOG)

마실(Masil) 프로젝트의 모든 주요 변경 사항을 [Semantic Versioning](https://semver.org/) 기준으로 기록합니다.

## [v1.0.2] - 2026-12-23

- 도서관 기존 자료(140편) 전체 삭제 후 대표작 폴더(장편 대표작 14편 + 13개 분야 260편, 총 274편)로 전면 교체

## [v1.0.1] - 2026-12-23

- 도서관 일반 독서 중 문단 클릭 시 음성 읽어주기 자동 진입 차단 (읽어주기 모드 선택 시에만 문단 이동 허용)
- README.md 공식 사용설명서 등록 및 최신 동작 반영

## [v1.0.0] - 2026-12-22

### 정식 릴리스 (Initial Versioned Release)
- **단일 버전 관리 체계 도입**: `package.json`, `public/sw.js` (`CACHE_NAME`), `public/version.json`, `CHANGELOG.md`, `/api/health` 버전 자동 동기화 및 검증 스크립트(`scripts/release.js`) 구축
- **마실 도서관 & 한국어 감정·다중 목소리 TTS**: 7개 카테고리 140편 도서 열람, 6종 목소리 프리셋, 기기 한국어 음성 선택, 문맥·대사 기반 감정 억양/호흡 조절 지원
- **음악방 & 관리자/하트 통계 시스템**: `masil-music` 연동, 혼자 듣기 순차 재생 및 동네 전체 1곡 선곡/예약(차단 포함), 1일 1하트 투표(당일 취소·재선택), 일간/주간/월간 TOP 10 순위표, `kss_admin` 관리자 곡 삭제 권한
- **도시 가상공간 & 시설 연동**: 단독 주택가 아바타 이동/집 꾸미기/실시간 채팅(MQTT-WSS·Socket.IO), 운전교습소(`motion_driver1`), 오락실(`defenders4`, `motion_fighter2`)
