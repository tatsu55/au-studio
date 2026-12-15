import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const INDEX_URL = 'https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html';

function parseArgs(argv) {
  let years = 5;
  let outDir = path.join(os.homedir(), 'Downloads', 'AU-Past-Exams');
  let includeA1 = true;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--years' && argv[i + 1]) {
      years = Math.max(1, Number(argv[++i]) || 5);
    } else if (arg === '--out' && argv[i + 1]) {
      outDir = path.resolve(argv[++i]);
    } else if (arg === '--no-a1') {
      includeA1 = false;
    }
  }
  return { years, outDir, includeA1 };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AU-Studio-Local-Downloader/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

async function downloadFile(url, destPath) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AU-Studio-Local-Downloader/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

function detectAuSeasonPrefix(auUrls) {
  for (const u of auUrls) {
    const fileName = path.basename(u).toLowerCase();
    const m = fileName.match(/^(\d{4}[rh]\d{2}[ah])_au_/);
    if (m) return m[1];
  }
  return null;
}

async function main() {
  const { years, outDir, includeA1 } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`保存先: ${outDir}`);
  console.log(`対象年度数: 直近 ${years} 年度（科目A-1/午前Ⅰ: ${includeA1 ? '含む' : '除外'}）`);
  console.log('IPA公式過去問一覧を取得中...');

  const indexHtml = await fetchText(INDEX_URL);
  const yearLinks = [
    ...new Set(
      [...indexHtml.matchAll(/href="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((h) => /mondai-kaiotu\/\d{4}[rh]\d{2}\.html$/i.test(h))
    ),
  ].slice(0, years);

  if (yearLinks.length === 0) {
    console.error('年度別ページが見つかりませんでした。');
    process.exit(1);
  }

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const relLink of yearLinks) {
    const pageUrl = new URL(relLink, INDEX_URL).href;
    const yearSlug = path.basename(relLink, '.html');
    console.log(`\n[${yearSlug}] ページ解析中...`);

    let yearHtml;
    try {
      yearHtml = await fetchText(pageUrl);
    } catch (err) {
      console.error(`  取得失敗: ${err.message}`);
      failed++;
      continue;
    }

    const allPdfs = [
      ...new Set(
        [...yearHtml.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) =>
          new URL(m[1], pageUrl).href
        )
      ),
    ];

    const auPdfs = allPdfs.filter((u) => /_au_(am2|pm1|pm2|a2|b1|b2)_(qs|ans|cmnt)\.pdf$/i.test(u));
    const seasonPrefix = detectAuSeasonPrefix(auPdfs);

    let a1Pdfs = [];
    if (includeA1) {
      const candidates = allPdfs.filter((u) =>
        /_(koudo_am1|au_am1|au_a1)_(qs|ans)\.pdf$/i.test(u)
      );
      if (seasonPrefix) {
        a1Pdfs = candidates.filter((u) =>
          path.basename(u).toLowerCase().startsWith(`${seasonPrefix}_`)
        );
      }
      if (a1Pdfs.length === 0) {
        a1Pdfs = candidates.slice(0, 2);
      }
    }

    const targets = [...a1Pdfs, ...auPdfs];
    if (targets.length === 0) {
      console.log('  対象のAU過去問PDFが見つかりませんでした。');
      continue;
    }

    const yearDir = path.join(outDir, yearSlug);
    fs.mkdirSync(yearDir, { recursive: true });

    for (const pdfUrl of targets) {
      const fileName = path.basename(new URL(pdfUrl).pathname);
      const destPath = path.join(yearDir, fileName);

      if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
        console.log(`  [skip] ${fileName}`);
        skipped++;
        continue;
      }

      try {
        const bytes = await downloadFile(pdfUrl, destPath);
        console.log(`  [ok]   ${fileName} (${Math.round(bytes / 1024)} KB)`);
        downloaded++;
      } catch (err) {
        console.error(`  [err]  ${fileName}: ${err.message}`);
        failed++;
      }
      await sleep(300);
    }
  }

  console.log(`\n完了: 新規取得 ${downloaded}件 / スキップ ${skipped}件 / エラー ${failed}件`);
  console.log(`保存先フォルダ: ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
