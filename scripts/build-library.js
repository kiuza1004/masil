'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE_PATH = path.join(ROOT, 'data', '가상도서관-전체작품집-140편.txt');
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'library_books.json');

const CATEGORY_META = {
  '01-판타지': { id: 'fantasy', label: '판타지', icon: '🧙' },
  '02-전래동화': { id: 'folktale', label: '전래동화', icon: '🏯' },
  '03-국내위인전': { id: 'kr_biography', label: '국내위인전', icon: '🇰🇷' },
  '04-세계위인전': { id: 'world_biography', label: '세계위인전', icon: '🌍' },
  '05-연애소설-시': { id: 'romance_poem', label: '연애소설·시', icon: '💌' },
  '06-무협': { id: 'martial_arts', label: '무협', icon: '⚔️' },
  '07-코믹스': { id: 'comic', label: '코믹스', icon: '😂' }
};

function parseLibraryText(rawText) {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  // 첫 번째 본문 카테고리(# 01-판타지 등) 시작 지점 탐색 (목차 구간 제외)
  let bodyStartIdx = lines.findIndex((line, idx) => idx > 5 && /^#\s+\d{2}-/.test(line.trim()));
  if (bodyStartIdx < 0) bodyStartIdx = 0;

  const categories = [];
  const catMap = new Map();
  const books = [];

  let currentCatKey = null;
  let blockLines = [];

  function flushBookBlock() {
    if (!currentCatKey) {
      blockLines = [];
      return;
    }
    const trimmedLines = blockLines.slice();
    while (trimmedLines.length > 0 && !trimmedLines[0].trim()) trimmedLines.shift();
    while (trimmedLines.length > 0 && !trimmedLines[trimmedLines.length - 1].trim()) trimmedLines.pop();
    blockLines = [];
    if (trimmedLines.length === 0) return;

    const title = trimmedLines[0].trim();
    const restText = trimmedLines.slice(1).join('\n').trim();
    const paragraphs = restText
      .split(/\n\s*\n/)
      .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join('\n'))
      .filter(Boolean);

    if (!title || paragraphs.length === 0) return;

    const meta = CATEGORY_META[currentCatKey] || {
      id: currentCatKey.replace(/[^a-zA-Z0-9_-]/g, '_'),
      label: currentCatKey.replace(/^\d+-/, ''),
      icon: '📖'
    };

    let catEntry = catMap.get(meta.id);
    if (!catEntry) {
      catEntry = {
        id: meta.id,
        rawKey: currentCatKey,
        label: meta.label,
        icon: meta.icon,
        count: 0
      };
      catMap.set(meta.id, catEntry);
      categories.push(catEntry);
    }

    catEntry.count += 1;
    const seqInCat = String(catEntry.count).padStart(2, '0');
    const preview = paragraphs[0].replace(/\s+/g, ' ').slice(0, 72);

    books.push({
      id: `${meta.id}_${seqInCat}`,
      number: books.length + 1,
      categoryId: meta.id,
      categoryLabel: meta.label,
      categoryIcon: meta.icon,
      title,
      preview: preview + (paragraphs[0].length > 72 ? '...' : ''),
      paragraphs
    });
  }

  for (let i = bodyStartIdx; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const catMatch = trimmed.match(/^#\s+(\d{2}-.+)$/);
    if (catMatch) {
      flushBookBlock();
      currentCatKey = catMatch[1].trim();
      continue;
    }
    if (trimmed === '---') {
      flushBookBlock();
      continue;
    }
    blockLines.push(lines[i]);
  }
  flushBookBlock();

  return { categories, books };
}

function main() {
  if (!fs.existsSync(SOURCE_PATH)) {
    console.error(`[build-library] Source file not found: ${SOURCE_PATH}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(SOURCE_PATH, 'utf8');
  const { categories, books } = parseLibraryText(raw);

  const outDir = path.dirname(OUTPUT_PATH);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    totalBooks: books.length,
    categories,
    books
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload), 'utf8');
  console.log(`[build-library] Generated ${OUTPUT_PATH} (${categories.length} categories, ${books.length} books).`);
  categories.forEach((c) => console.log(`  - ${c.icon} ${c.label}: ${c.count}권`));
}

main();
