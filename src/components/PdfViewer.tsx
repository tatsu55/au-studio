import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  FilePlus2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DOC_KIND_LABELS,
  SUBJECT_SPECS,
  type DocKind,
  type PdfDocumentRecord,
  type SubjectCode,
} from '../types/exam';
import { extractPdfText, pdfjsLib } from '../lib/pdfWorker';
import { extractAnswerKey } from '../lib/answerKeyParser';
import { saveAnswerKey, savePdfDocument } from '../db/database';

interface PdfViewerProps {
  year: string;
  subject: SubjectCode;
  docs: Partial<Record<DocKind, PdfDocumentRecord>>;
  activeKind: DocKind;
  onChangeKind: (kind: DocKind) => void;
  allowedKinds?: DocKind[];
  invertColors: boolean;
  onToggleInvert: () => void;
  hideKindTabs?: boolean;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({
  year,
  subject,
  docs,
  activeKind,
  onChangeKind,
  allowedKinds = ['question', 'answer', 'commentary'],
  invertColors,
  onToggleInvert,
  hideKindTabs = false,
}) => {
  const activeDoc = docs[activeKind];
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [jumpInput, setJumpInput] = useState('1');
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [scale, setScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(600);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setContainerWidth(Math.max(240, el.clientWidth - 24));
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let currentTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    setRenderError(null);
    setPdfDoc(null);
    setNumPages(0);
    setPageNumber(1);
    setJumpInput('1');

    if (!activeDoc?.data) return;

    (async () => {
      try {
        const buffer = await activeDoc.data.arrayBuffer();
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        currentTask = task;
        const doc = await task.promise;
        if (cancelled) {
          await task.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch {
        if (!cancelled) {
          setRenderError('PDFの読み込みに失敗しました。');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (currentTask) {
        void currentTask.destroy();
      }
    };
  }, [activeDoc?.id, activeDoc?.uploadedAt]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore cancellation error
        }
      }

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const effectiveScale =
          zoomMode === 'fit' ? containerWidth / baseViewport.width : scale;
        const viewport = page.getViewport({ scale: Math.max(0.4, effectiveScale) });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if (!cancelled && err && (err as { name?: string }).name !== 'RenderingCancelledException') {
          setRenderError('ページの描画に失敗しました。');
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoomMode, scale, containerWidth]);

  const goToPage = useCallback(
    (next: number) => {
      if (numPages <= 0) return;
      const clamped = Math.max(1, Math.min(numPages, next));
      setPageNumber(clamped);
      setJumpInput(String(clamped));
      scrollContainerRef.current?.scrollTo({ top: 0 });
    },
    [numPages]
  );

  const handleQuickUpload = async (file: File) => {
    setUploading(true);
    try {
      let pageCount = 0;
      let fullText = '';
      try {
        const info = await extractPdfText(file, { headPages: 2, maxFullPages: 6 });
        pageCount = info.pageCount;
        fullText = info.fullText;
      } catch {
        // fallback if text extraction fails
      }

      await savePdfDocument({
        year,
        subject,
        kind: activeKind,
        fileName: file.name,
        fileSize: file.size,
        pageCount,
        data: file,
      });

      if (activeKind === 'answer' && (subject === 'A-1' || subject === 'A-2') && fullText) {
        const keys = extractAnswerKey(fullText, SUBJECT_SPECS[subject].questionCount);
        if (Object.keys(keys).length > 0) {
          await saveAnswerKey({
            year,
            subject,
            answers: keys,
            source: 'extracted',
          });
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 55) {
      if (dx < 0) goToPage(pageNumber + 1);
      else goToPage(pageNumber - 1);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#12151b] overflow-hidden">
      <div className="shrink-0 border-b border-[#262b36] bg-[#171a21] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
        {!hideKindTabs && (
          <div className="flex items-center gap-1 rounded-lg bg-[#101318] p-0.5 border border-[#242936]">
            {allowedKinds.map((kind) => {
              const registered = Boolean(docs[kind]);
              const active = activeKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onChangeKind(kind)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                    active
                      ? 'bg-[#4f8cff] text-white'
                      : 'text-[#8b93a6] hover:text-[#e6e9ef]'
                  }`}
                >
                  <span>{DOC_KIND_LABELS[kind]}</span>
                  {!registered && (
                    <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white/60' : 'bg-[#464f63]'}`} />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            title="縮小"
            onClick={() => {
              setZoomMode('custom');
              setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
            }}
            className="p-1.5 rounded hover:bg-[#232836] text-[#c5ccdb] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="幅フィット"
            onClick={() => {
              setZoomMode('fit');
              setScale(1);
            }}
            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
              zoomMode === 'fit'
                ? 'bg-[#262c3a] text-[#8ab4ff]'
                : 'text-[#8b93a6] hover:bg-[#232836]'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5 inline mr-0.5" />
            幅
          </button>
          <button
            type="button"
            title="拡大"
            onClick={() => {
              setZoomMode('custom');
              setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))));
            }}
            className="p-1.5 rounded hover:bg-[#232836] text-[#c5ccdb] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="夜間用色反転"
            onClick={onToggleInvert}
            className={`p-1.5 rounded cursor-pointer ${
              invertColors
                ? 'bg-[#4f8cff]/20 text-[#8ab4ff]'
                : 'text-[#8b93a6] hover:bg-[#232836]'
            }`}
          >
            <Contrast className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleQuickUpload(f);
          e.target.value = '';
        }}
      />

      <div
        ref={scrollContainerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex-1 overflow-auto p-3 flex flex-col items-center ${
          invertColors ? 'pdf-invert' : ''
        }`}
      >
        {!activeDoc ? (
          <div className="my-auto text-center max-w-xs space-y-3 py-10">
            <p className="text-xs text-[#8b93a6]">
              {year} {SUBJECT_SPECS[subject].label} の「{DOC_KIND_LABELS[activeKind]}」PDFは未登録です。
            </p>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4f8cff] hover:bg-[#3d7bf0] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              {uploading ? '登録中...' : 'この枠にPDFを追加'}
            </button>
          </div>
        ) : renderError ? (
          <div className="my-auto text-xs text-rose-400">{renderError}</div>
        ) : (
          <canvas ref={canvasRef} className="rounded shadow-lg bg-white max-w-none" />
        )}
      </div>

      {activeDoc && numPages > 0 && (
        <div className="shrink-0 border-t border-[#262b36] bg-[#171a21] px-3 py-1.5 flex items-center gap-2">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => goToPage(pageNumber - 1)}
            className="p-1 rounded hover:bg-[#232836] disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="range"
            min={1}
            max={numPages}
            value={pageNumber}
            onChange={(e) => goToPage(Number(e.target.value))}
            className="flex-1 accent-[#4f8cff] h-1.5 cursor-pointer"
          />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              goToPage(Number(jumpInput));
            }}
            className="flex items-center gap-1 text-xs text-[#8b93a6]"
          >
            <input
              type="number"
              min={1}
              max={numPages}
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              onBlur={() => goToPage(Number(jumpInput))}
              className="w-11 rounded bg-[#101318] border border-[#2a303f] px-1.5 py-0.5 text-center text-xs text-[#e6e9ef]"
            />
            <span>/ {numPages}</span>
          </form>

          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => goToPage(pageNumber + 1)}
            className="p-1 rounded hover:bg-[#232836] disabled:opacity-30 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
