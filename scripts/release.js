'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PKG_PATH = path.join(ROOT, 'package.json');
const VERSION_JSON_PATH = path.join(ROOT, 'public', 'version.json');
const VERSION_JS_PATH = path.join(ROOT, 'public', 'js', 'versionInfo.js');
const SW_PATH = path.join(ROOT, 'public', 'sw.js');
const CHANGELOG_PATH = path.join(ROOT, 'CHANGELOG.md');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const CACHE_NAME_RE = /const\s+CACHE_NAME\s*=\s*(['"])([^'"]+)\1\s*;/;

function getKstDateString(date) {
  const d = date || new Date();
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, obj) {
  fs.writeFileSync(filePath, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
}

function parseSemver(ver) {
  const m = String(ver || '').trim().match(SEMVER_RE);
  if (!m) {
    throw new Error(`유효하지 않은 시맨틱 버전 형식입니다: "${ver}" (예: 1.0.0)`);
  }
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    raw: m[0]
  };
}

function bumpSemver(currentVer, target) {
  const cur = parseSemver(currentVer);
  if (target === 'patch') return `${cur.major}.${cur.minor}.${cur.patch + 1}`;
  if (target === 'minor') return `${cur.major}.${cur.minor + 1}.0`;
  if (target === 'major') return `${cur.major + 1}.0.0`;
  return parseSemver(target).raw;
}

function extractSwCacheName() {
  const swText = fs.readFileSync(SW_PATH, 'utf8');
  const m = swText.match(CACHE_NAME_RE);
  if (!m) {
    throw new Error('public/sw.js에서 CACHE_NAME 상수를 찾을 수 없습니다.');
  }
  return { swText, cacheName: m[2] };
}

function syncVersionFiles(options) {
  const opts = options || {};
  const pkg = readJson(PKG_PATH);
  const ver = parseSemver(pkg.version).raw;
  const expectedCache = `masil-v${ver}`;
  const releasedAt = opts.releasedAt || getKstDateString();

  // 1. public/sw.js CACHE_NAME 동기화
  const { swText } = extractSwCacheName();
  const nextSwText = swText.replace(CACHE_NAME_RE, `const CACHE_NAME = '${expectedCache}';`);
  if (nextSwText !== swText) {
    fs.writeFileSync(SW_PATH, nextSwText, 'utf8');
  }

  // 2. public/version.json 동기화
  let existingReleasedAt = releasedAt;
  if (!opts.forceDate && fs.existsSync(VERSION_JSON_PATH)) {
    try {
      const prev = readJson(VERSION_JSON_PATH);
      if (prev.version === ver && prev.releasedAt) {
        existingReleasedAt = prev.releasedAt;
      }
    } catch (_) { /* overwrite invalid json cleanly */ }
  }

  writeJson(VERSION_JSON_PATH, {
    name: 'masil',
    version: ver,
    cacheName: expectedCache,
    releasedAt: existingReleasedAt
  });

  // 3. public/js/versionInfo.js 동기화 (브라우저 상단 버전 즉시 렌더링용)
  fs.writeFileSync(VERSION_JS_PATH, `'use strict';\n\nwindow.MASIL_VERSION = '${ver}';\n`, 'utf8');

  return { version: ver, cacheName: expectedCache, releasedAt: existingReleasedAt };
}

function verifyVersionConsistency() {
  const pkg = readJson(PKG_PATH);
  const ver = parseSemver(pkg.version).raw;
  const expectedCache = `masil-v${ver}`;

  if (!fs.existsSync(VERSION_JSON_PATH)) {
    throw new Error('public/version.json 파일이 없습니다. npm run version:sync 를 실행하세요.');
  }
  const verJson = readJson(VERSION_JSON_PATH);
  if (verJson.version !== ver) {
    throw new Error(`버전 불일치: package.json(${ver}) != public/version.json(${verJson.version})`);
  }
  if (verJson.cacheName !== expectedCache) {
    throw new Error(`캐시명 불일치: expected(${expectedCache}) != public/version.json(${verJson.cacheName})`);
  }

  const { cacheName } = extractSwCacheName();
  if (cacheName !== expectedCache) {
    throw new Error(`서비스워커 캐시 불일치: expected(${expectedCache}) != public/sw.js(${cacheName})`);
  }

  if (!fs.existsSync(VERSION_JS_PATH)) {
    throw new Error('public/js/versionInfo.js 파일이 없습니다. npm run version:sync 를 실행하세요.');
  }
  const verJs = fs.readFileSync(VERSION_JS_PATH, 'utf8');
  if (!verJs.includes(`'${ver}'`) && !verJs.includes(`"${ver}"`)) {
    throw new Error(`클라이언트 버전 스크립트 불일치: expected(${ver}) != public/js/versionInfo.js`);
  }

  if (!fs.existsSync(CHANGELOG_PATH)) {
    throw new Error('CHANGELOG.md 파일이 없습니다.');
  }
  const changelog = fs.readFileSync(CHANGELOG_PATH, 'utf8');
  if (!changelog.includes(`## [v${ver}]`)) {
    throw new Error(`CHANGELOG.md에 현재 버전 [v${ver}] 항목이 없습니다.`);
  }

  return { version: ver, cacheName: expectedCache };
}

function runGit(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function collectGitNotesSinceLastTag() {
  try {
    const tags = runGit(['tag', '--sort=-v:refname']).split(/\r?\n/).filter(Boolean);
    const range = tags.length > 0 ? `${tags[0]}..HEAD` : 'HEAD';
    const subjects = runGit(['log', range, '--no-merges', '--format=%s'])
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !/^chore\(release\):/i.test(s));
    return subjects;
  } catch (_) {
    return [];
  }
}

function prependChangelog(ver, dateStr, notesList) {
  const header = '# 변경 이력 (CHANGELOG)\n\n마실(Masil) 프로젝트의 모든 주요 변경 사항을 [Semantic Versioning](https://semver.org/) 기준으로 기록합니다.\n';
  const bullets = (notesList && notesList.length > 0 ? notesList : ['유지보수 및 안정화 업데이트'])
    .map((line) => `- ${line}`)
    .join('\n');
  const entry = `## [v${ver}] - ${dateStr}\n\n${bullets}\n`;

  if (!fs.existsSync(CHANGELOG_PATH)) {
    fs.writeFileSync(CHANGELOG_PATH, `${header}\n${entry}`, 'utf8');
    return;
  }

  const current = fs.readFileSync(CHANGELOG_PATH, 'utf8');
  if (current.includes(`## [v${ver}]`)) {
    throw new Error(`CHANGELOG.md에 이미 [v${ver}] 섹션이 존재합니다.`);
  }

  const firstSectionIdx = current.indexOf('\n## [');
  if (firstSectionIdx >= 0) {
    const headPart = current.slice(0, firstSectionIdx).trimEnd();
    const restPart = current.slice(firstSectionIdx + 1);
    fs.writeFileSync(CHANGELOG_PATH, `${headPart}\n\n${entry}\n${restPart}`, 'utf8');
  } else {
    fs.writeFileSync(CHANGELOG_PATH, `${current.trimEnd()}\n\n${entry}`, 'utf8');
  }
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const cmd = args[0] || 'check';
  const target = args[1] && !args[1].startsWith('--') ? args[1] : '';
  let notes = '';
  let doTag = false;
  let doPush = false;

  for (let i = 1; i < args.length; i += 1) {
    if (args[i] === '--notes' && args[i + 1]) {
      notes = args[i + 1];
      i += 1;
    } else if (args[i] === '--tag') {
      doTag = true;
    } else if (args[i] === '--push') {
      doPush = true;
      doTag = true;
    }
  }
  return { cmd, target, notes, doTag, doPush };
}

function main() {
  const { cmd, target, notes, doTag, doPush } = parseCliArgs(process.argv);

  if (cmd === 'sync') {
    const info = syncVersionFiles();
    console.log(`[Release Sync] v${info.version} (${info.cacheName}) 동기화 완료`);
    return;
  }

  if (cmd === 'check') {
    const info = verifyVersionConsistency();
    console.log(`[Release Check] 버전 일치 확인 완료: v${info.version} (${info.cacheName})`);
    return;
  }

  if (cmd === 'bump') {
    if (!target) {
      throw new Error('사용법: node scripts/release.js bump <patch|minor|major|X.Y.Z> [--notes "내용"] [--tag] [--push]');
    }

    if (doTag) {
      const dirty = runGit(['status', '--porcelain']);
      if (dirty) {
        throw new Error('Git 작업 트리에 커밋되지 않은 변경 사항이 있어 태그 릴리스를 진행할 수 없습니다.');
      }
    }

    const pkg = readJson(PKG_PATH);
    const nextVer = bumpSemver(pkg.version, target);
    const tagName = `v${nextVer}`;

    if (doTag && runGit(['tag', '-l', tagName])) {
      throw new Error(`이미 존재하는 Git 태그입니다: ${tagName}`);
    }

    const noteItems = notes
      ? notes.split('|').map((s) => s.trim()).filter(Boolean)
      : collectGitNotesSinceLastTag();

    pkg.version = nextVer;
    writeJson(PKG_PATH, pkg);
    const info = syncVersionFiles({ forceDate: true });
    prependChangelog(nextVer, info.releasedAt, noteItems);

    // 빌드 및 일치성 검증 실행
    execFileSync(process.execPath, [path.join(__dirname, 'verify-build.js')], { cwd: ROOT, stdio: 'inherit' });

    if (doTag) {
      runGit(['add', 'package.json', 'public/sw.js', 'public/version.json', 'public/js/versionInfo.js', 'CHANGELOG.md']);
      runGit(['commit', '-m', `chore(release): ${tagName}`]);
      runGit(['tag', '-a', tagName, '-m', `Release ${tagName}`]);
      console.log(`[Release] 커밋 및 태그 생성 완료: ${tagName}`);
      if (doPush) {
        runGit(['push', 'origin', 'main', '--follow-tags']);
        console.log(`[Release] origin main 및 태그(${tagName}) 푸시 완료`);
      }
    } else {
      console.log(`[Release] v${nextVer} 버전 준비 완료 (태그 생성 시 --tag 옵션 추가)`);
    }
    return;
  }

  throw new Error(`알 수 없는 명령입니다: ${cmd} (sync | check | bump)`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`[Release ERROR] ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  parseSemver,
  bumpSemver,
  syncVersionFiles,
  verifyVersionConsistency,
  prependChangelog
};
