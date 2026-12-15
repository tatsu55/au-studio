import type { QuestionSlice } from '../types/exam';
import { pdfjsLib } from './pdfWorker';

export interface InkLine {
  yStart: number;
  yEnd: number;
  minLeft: number;
}

export interface PageLineProfile {
  pageNumber: number;
  sampleHeight: number;
  totalInk: number;
  lines: InkLine[];
}

export function extractLinesFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { totalInk: number; lines: InkLine[] } {
  const y0 = Math.floor(height * 0.07);
  const y1 = Math.floor(height * 0.91);

  const lines: InkLine[] = [];
  let cur: InkLine | null = null;
  let totalInk = 0;

  for (let y = y0; y < y1; y++) {
    let rowInk = 0;
    let rowLeft = -1;
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const lum = (rgba[idx] + rgba[idx + 1] + rgba[idx + 2]) / 3;
      if (lum < 205) {
        rowInk++;
        if (rowLeft === -1) rowLeft = x;
      }
    }
    totalInk += rowInk;
    if (rowInk >= 2) {
      const leftRatio = rowLeft / width;
      if (!cur) {
        cur = { yStart: y, yEnd: y, minLeft: leftRatio };
      } else {
        cur.yEnd = y;
        if (leftRatio < cur.minLeft) cur.minLeft = leftRatio;
      }
    } else if (cur) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);

  return { totalInk, lines };
}

export function detectQuestionSlicesFromProfiles(
  profiles: PageLineProfile[],
  expectedCount: number
): QuestionSlice[] {
  const activePages = profiles.filter((p) => p.totalInk >= 250 && p.lines.length >= 3);
  if (activePages.length === 0) return [];

  const getBodyLeft = (parity: number): number => {
    const buckets = new Int32Array(100);
    for (const pp of activePages) {
      if (pp.pageNumber % 2 !== parity) continue;
      for (const l of pp.lines) {
        const h = (l.yEnd - l.yStart + 1) / pp.sampleHeight;
        if (h > 0.04) continue;
        const pct = Math.floor(l.minLeft * 100);
        if (pct >= 14 && pct <= 20) buckets[pct]++;
      }
    }
    let best = 16;
    let bestCnt = -1;
    for (let b = 15; b <= 19; b++) {
      const sum = buckets[b - 1] + buckets[b] + buckets[b + 1];
      if (sum > bestCnt) {
        bestCnt = sum;
        best = b;
      }
    }
    return best / 100;
  };

  const bodyEven = getBodyLeft(0);
  const bodyOdd = getBodyLeft(1);

  const rawSlices: Omit<QuestionSlice, 'questionNo'>[] = [];

  for (const pp of activePages) {
    const bodyLeft = pp.pageNumber % 2 === 0 ? bodyEven : bodyOdd;
    const minQ = bodyLeft - 0.065;
    const maxQ = bodyLeft - 0.022;
    const starts: number[] = [];

    for (let i = 0; i < pp.lines.length; i++) {
      const l = pp.lines[i];
      const h = (l.yEnd - l.yStart + 1) / pp.sampleHeight;
      const gapBefore = i === 0 ? 1 : (l.yStart - pp.lines[i - 1].yEnd) / pp.sampleHeight;
      if (h <= 0.036 && l.minLeft >= minQ && l.minLeft <= maxQ && gapBefore >= 0.014) {
        const yRatio = l.yStart / pp.sampleHeight;
        if (starts.length === 0 || yRatio - starts[starts.length - 1] > 0.08) {
          starts.push(yRatio);
        }
      }
    }

    if (starts.length === 0) continue;

    const lastLineEnd =
      pp.lines.length > 0
        ? Math.min(0.93, pp.lines[pp.lines.length - 1].yEnd / pp.sampleHeight + 0.025)
        : 0.92;

    for (let i = 0; i < starts.length; i++) {
      const yStart = Math.max(0.05, starts[i] - 0.015);
      const yEnd =
        i + 1 < starts.length
          ? Math.max(yStart + 0.06, starts[i + 1] - 0.015)
          : Math.max(yStart + 0.06, lastLineEnd);
      rawSlices.push({
        pageNumber: pp.pageNumber,
        yStart: Number(yStart.toFixed(4)),
        yEnd: Number(yEnd.toFixed(4)),
      });
    }
  }

  return rawSlices.slice(0, expectedCount).map((s, idx) => ({
    questionNo: idx + 1,
    ...s,
  }));
}

export async function extractQuestionSlicesFromPdf(
  pdfBlob: Blob,
  expectedCount: number,
  onProgress?: (current: number, total: number) => void
): Promise<QuestionSlice[]> {
  const buffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  try {
    const startPage = pdf.numPages >= 4 ? 3 : 1;
    const endPage = pdf.numPages >= 4 ? pdf.numPages - 1 : pdf.numPages;
    const totalPages = Math.max(1, endPage - startPage + 1);
    const profiles: PageLineProfile[] = [];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];

    for (let p = startPage; p <= endPage; p++) {
      onProgress?.(p - startPage + 1, totalPages);
      const page = await pdf.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const targetWidth = 300;
      const scale = targetWidth / baseVp.width;
      const vp = page.getViewport({ scale });

      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { totalInk, lines } = extractLinesFromRgba(
        imageData.data,
        canvas.width,
        canvas.height
      );
      profiles.push({
        pageNumber: p,
        sampleHeight: canvas.height,
        totalInk,
        lines,
      });
    }

    return detectQuestionSlicesFromProfiles(profiles, expectedCount);
  } finally {
    await loadingTask.destroy();
  }
}
