'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

const JS_FILES = [
  'server/world.js',
  'server/store.js',
  'server/socketHandler.js',
  'server/index.js',
  'public/sw.js',
  'public/js/versionInfo.js',
  'public/js/worldData.js',
  'public/js/manualData.js',
  'public/js/joystick.js',
  'public/js/renderer.js',
  'public/js/musicStats.js',
  'public/js/musicPlayer.js',
  'public/js/libraryReader.js',
  'public/js/communityStore.js',
  'public/js/adminHubStore.js',
  'public/js/mqttMini.js',
  'public/js/standaloneTransport.js',
  'public/js/app.js',
  'scripts/release.js',
  'scripts/verify-build.js'
];

const REQUIRED_FILES = [
  'package.json',
  'CHANGELOG.md',
  'public/index.html',
  'public/manifest.json',
  'public/version.json',
  'public/data/library_books.json',
  'public/icon.svg',
  'public/css/style.css'
];

let failed = false;

console.log('[Build Verify] 필수 파일 및 JSON 검증 시작...');
for (const rel of REQUIRED_FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.error(`  [FAIL] 파일 없음: ${rel}`);
    failed = true;
  } else if (rel.endsWith('.json')) {
    try {
      JSON.parse(fs.readFileSync(full, 'utf8'));
      console.log(`  [OK] JSON 검증 통과: ${rel}`);
    } catch (err) {
      console.error(`  [FAIL] JSON 파싱 오류 (${rel}): ${err.message}`);
      failed = true;
    }
  } else {
    console.log(`  [OK] 파일 확인: ${rel}`);
  }
}

console.log('[Build Verify] JavaScript 구문 검증 시작...');
for (const rel of JS_FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.error(`  [FAIL] 파일 없음: ${rel}`);
    failed = true;
    continue;
  }
  try {
    execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
    console.log(`  [OK] 구문 정상: ${rel}`);
  } catch (err) {
    console.error(`  [FAIL] 구문 오류 (${rel}):\n${err.stderr ? err.stderr.toString() : err.message}`);
    failed = true;
  }
}

console.log('[Build Verify] 의존성 모듈 로딩 검증 시작...');
try {
  require.resolve('express', { paths: [ROOT] });
  require.resolve('socket.io', { paths: [ROOT] });
  console.log('  [OK] express, socket.io 모듈 확인 완료');
} catch (err) {
  console.error(`  [FAIL] 의존성 누락: ${err.message}`);
  failed = true;
}

try {
  const { verifyVersionConsistency } = require('./release');
  const vInfo = verifyVersionConsistency();
  console.log(`  [OK] 버전 일치성 확인 완료: v${vInfo.version} (${vInfo.cacheName})`);
} catch (err) {
  console.error(`  [FAIL] 버전 일치성 오류: ${err.message}`);
  failed = true;
}

if (failed) {
  console.error('[Build Verify] 검증 실패');
  process.exit(1);
}

console.log('[Build Verify] 모든 검증 통과!');
