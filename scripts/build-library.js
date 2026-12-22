'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE_DIR = path.join(ROOT, 'data', '대표작');
const ANTHOLOGY_FILENAME = '가상도서관-전체작품집-260편.txt';
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'library_books.json');

const CATEGORY_META = {
  '01-판타지': { id: 'fantasy', label: '판타지', icon: '🧙' },
  '02-전래동화': { id: 'folktale', label: '전래동화', icon: '🏯' },
  '03-국내위인전': { id: 'kr_biography', label: '국내위인전', icon: '🇰🇷' },
  '04-세계위인전': { id: 'world_biography', label: '세계위인전', icon: '🌍' },
  '05-연애소설-시': { id: 'romance_poem', label: '연애소설·시', icon: '💌' },
  '06-무협': { id: 'martial_arts', label: '무협', icon: '⚔️' },
  '07-코믹스': { id: 'comic', label: '코믹스', icon: '😂' },
  '08-추리미스터리': { id: 'mystery', label: '추리미스터리', icon: '🕵️' },
  '09-공포': { id: 'horror', label: '공포', icon: '👻' },
  '10-SF': { id: 'sf', label: 'SF', icon: '🚀' },
  '11-역사소설': { id: 'history', label: '역사소설', icon: '📜' },
  '12-동화': { id: 'fairytale', label: '동화', icon: '🐣' },
  '13-자기계발': { id: 'self_help', label: '자기계발', icon: '🌱' }
};

const FEATURED_GENRE_ORDER = [
  '판타지', '전래동화', '국내위인전', '세계위인전', '연애소설', '시',
  '무협', '코믹스', '추리미스터리', '공포', 'SF', '역사소설', '동화', '자기계발'
];

function splitParagraphs(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join('\n'))
    .filter(Boolean);
}

function buildPreview(paragraphs, prefixLabel) {
  const joined = paragraphs.slice(0, 2).join(' ').replace(/\s+/g, ' ').trim();
  const base = prefixLabel ? `[${prefixLabel}] ${joined}` : joined;
  return base.length > 76 ? `${base.slice(0, 76)}...` : base;
}

function parseFeaturedStandaloneFiles(sourceDir) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.txt') && d.name !== ANTHOLOGY_FILENAME)
    .map((d) => {
      const dashIdx = d.name.indexOf('-');
      const genre = dashIdx > 0 ? d.name.slice(0, dashIdx).trim() : '대표작';
      const orderIdx = FEATURED_GENRE_ORDER.indexOf(genre);
      return {
        name: d.name,
        genre,
        sortKey: orderIdx >= 0 ? orderIdx : 999,
        fullPath: path.join(sourceDir, d.name)
      };
    })
    .sort((a, b) => (a.sortKey - b.sortKey) || a.name.localeCompare(b.name, 'ko'));

  if (entries.length === 0) return { category: null, books: [] };

  const catEntry = {
    id: 'featured',
    rawKey: '00-대표작',
    label: '장편 대표작',
    icon: '⭐',
    count: 0
  };

  const books = [];
  entries.forEach((item) => {
    const raw = fs.readFileSync(item.fullPath, 'utf8').replace(/\r\n/g, '\n');
    const lines = raw.split('\n');
    let firstIdx = 0;
    while (firstIdx < lines.length && !lines[firstIdx].trim()) firstIdx += 1;
    if (firstIdx >= lines.length) return;

    const title = lines[firstIdx].trim();
    const bodyText = lines.slice(firstIdx + 1).join('\n').trim();
    const paragraphs = splitParagraphs(bodyText);
    if (!title || paragraphs.length === 0) return;

    catEntry.count += 1;
    const seq = String(catEntry.count).padStart(2, '0');
    books.push({
      id: `featured_${seq}`,
      number: catEntry.count,
      categoryId: catEntry.id,
      categoryLabel: catEntry.label,
      categoryIcon: catEntry.icon,
      genreLabel: item.genre,
      title,
      preview: buildPreview(paragraphs, item.genre),
      paragraphs
    });
  });

  return { category: catEntry.count > 0 ? catEntry : null, books };
}

function parseAnthology260(rawText, startNumber) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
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
    const paragraphs = splitParagraphs(restText);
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
    books.push({
      id: `${meta.id}_${seqInCat}`,
      number: startNumber + books.length + 1,
      categoryId: meta.id,
      categoryLabel: meta.label,
      categoryIcon: meta.icon,
      title,
      preview: buildPreview(paragraphs, ''),
      paragraphs
    });
  }

  for (let i = 0; i < lines.length; i += 1) {
    const isTopRule = /^={10,}$/.test(lines[i].trim());
    const nextLine = i + 1 < lines.length ? lines[i + 1].trim() : '';
    const thirdLine = i + 2 < lines.length ? lines[i + 2].trim() : '';
    const hdrMatch = isTopRule && /^={10,}$/.test(thirdLine)
      ? nextLine.match(/^\[(\d{2}-[^\]]+)\]\s*(.+)$/)
      : null;

    if (hdrMatch) {
      flushBookBlock();
      currentCatKey = hdrMatch[1].trim();
      i += 2;
      continue;
    }

    if (currentCatKey) {
      blockLines.push(lines[i]);
    }
  }
  flushBookBlock();

  return { categories, books };
}

function main() {
  if (!fs.existsSync(SOURCE_DIR)) {
    console.error(`[build-library] Source directory not found: ${SOURCE_DIR}`);
    process.exit(1);
  }

  const featured = parseFeaturedStandaloneFiles(SOURCE_DIR);
  const categories = [];
  const books = [];

  if (featured.category) {
    categories.push(featured.category);
    books.push(...featured.books);
  }

  const anthologyPath = path.join(SOURCE_DIR, ANTHOLOGY_FILENAME);
  if (fs.existsSync(anthologyPath)) {
    const raw260 = fs.readFileSync(anthologyPath, 'utf8');
    const parsed260 = parseAnthology260(raw260, books.length);
    categories.push(...parsed260.categories);
    books.push(...parsed260.books);
  }

  if (books.length === 0) {
    console.error('[build-library] No books parsed from data/대표작');
    process.exit(1);
  }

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
