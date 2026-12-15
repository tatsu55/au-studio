import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

export interface ExtractedPdfInfo {
  pageCount: number;
  headText: string;
  fullText: string;
}

export async function extractPdfText(
  file: Blob,
  options: { maxFullPages?: number; headPages?: number } = {}
): Promise<ExtractedPdfInfo> {
  const { maxFullPages = 6, headPages = 2 } = options;
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    const headParts: string[] = [];
    const fullParts: string[] = [];
    const limit = Math.min(pageCount, maxFullPages);

    for (let pageNum = 1; pageNum <= limit; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      const pageText = strings.join(' ');
      if (pageNum <= headPages) {
        headParts.push(pageText);
      }
      fullParts.push(pageText);
    }

    return {
      pageCount,
      headText: headParts.join('\n'),
      fullText: fullParts.join('\n'),
    };
  } finally {
    await loadingTask.destroy();
  }
}
