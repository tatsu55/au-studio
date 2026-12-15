import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Flag,
  Loader2,
  Maximize2,
  MessageSquare,
  RefreshCw,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  createOrLoadLatestSession,
  db,
  DEFAULT_SETTINGS,
  updateSettings,
} from '../db/database';
import {
  CHOICES,
  SUBJECT_SPECS,
  type AnswerKeyRecord,
  type Choice,
  type PdfDocumentRecord,
  type PracticeSessionRecord,
  type QuestionIndexRecord,
  type QuestionSlice,
  makeAnswerKeyId,
  makeDocId,
  sortYearsDesc,
} from '../types/exam';
import { extractQuestionSlicesFromPdf } from '../lib/questionExtractor';
import { pdfjsLib } from '../lib/pdfWorker';

type DojoMode = 'sequential' | 'random' | 'weak' | 'flagged';

interface DojoQuestionItem {
  id: string;
  year: string;
  subject: 'A-1' | 'A-2';
  docId: string;
  slice: QuestionSlice;
  correct?: Choice;
}

const QuestionCropCanvas: React.FC<{
  doc?: PdfDocumentRecord;
  slice: QuestionSlice;
  showFullPage: boolean;
  invertColors: boolean;
}> = ({ doc, slice, showFullPage, invertColors }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const pdfCacheRef = useRef<{ docKey: string; pdf: PDFDocumentProxy; destroy: () => Promise<void> } | null>(
    null
  );
  const [containerWidth, setContainerWidth] = useState(360);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(Math.max(240, el.clientWidth - 8));
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (pdfCacheRef.current) {
        void pdfCacheRef.current.destroy();
        pdfCacheRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!doc?.data || !canvasRef.current) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        const docKey = `${doc.id}__${doc.uploadedAt}`;
        let pdf: PDFDocumentProxy;

        if (pdfCacheRef.current?.docKey === docKey) {
          pdf = pdfCacheRef.current.pdf;
        } else {
          if (pdfCacheRef.current) {
            await pdfCacheRef.current.destroy();
            pdfCacheRef.current = null;
          }
          const buffer = await doc.data.arrayBuffer();
          const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
          pdf = await task.promise;
          if (cancelled) {
            await task.destroy();
            return;
          }
          pdfCacheRef.current = { docKey, pdf, destroy: () => task.destroy() };
        }

        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
        }

        const page = await pdf.getPage(slice.pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        // Trim left/right white margins slightly in cropped mode so text is larger on phone screens
        const xLeftRatio = showFullPage ? 0 : 0.08;
        const xRightRatio = showFullPage ? 1 : 0.94;
        const yTopRatio = showFullPage ? 0 : slice.yStart;
        const yBottomRatio = showFullPage ? 1 : slice.yEnd;

        const cropWidthPt = baseVp.width * (xRightRatio - xLeftRatio);
        const scale = containerWidth / cropWidthPt;
        const vp = page.getViewport({ scale });

        const sx = Math.floor(vp.width * xLeftRatio);
        const sy = Math.floor(vp.height * yTopRatio);
        const sw = Math.max(10, Math.floor(vp.width * (xRightRatio - xLeftRatio)));
        const sh = Math.max(10, Math.floor(vp.height * (yBottomRatio - yTopRatio)));

        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const offscreen = document.createElement('canvas');
        offscreen.width = Math.floor(vp.width * dpr);
        offscreen.height = Math.floor(vp.height * dpr);
        const offCtx = offscreen.getContext('2d');
        if (!offCtx) return;
        offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: offCtx, viewport: vp, canvas: offscreen });
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.floor(sw * dpr);
        canvas.height = Math.floor(sh * dpr);
        canvas.style.width = `${sw}px`;
        canvas.style.height = `${sh}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(
          offscreen,
          Math.floor(sx * dpr),
          Math.floor(sy * dpr),
          Math.floor(sw * dpr),
          Math.floor(sh * dpr),
          0,
          0,
          canvas.width,
          canvas.height
        );
        setLoading(false);
      } catch (err) {
        if (!cancelled && err && (err as { name?: string }).name !== 'RenderingCancelledException') {
          setError('問題画像の描画に失敗しました。');
          setLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [doc?.id, doc?.uploadedAt, slice.pageNumber, slice.yStart, slice.yEnd, showFullPage, containerWidth]);

  return (
    <div
      ref={containerRef}
      className={`relative rounded-xl border border-[#262b36] bg-[#12151b] p-1 overflow-x-auto ${
        invertColors ? 'pdf-invert' : ''
      }`}
    >
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#12151b]/70 z-10 rounded-xl">
          <Loader2 className="w-5 h-5 animate-spin text-[#4f8cff]" />
        </div>
      )}
      {error ? (
        <p className="text-xs text-rose-400 p-4 text-center">{error}</p>
      ) : (
        <canvas ref={canvasRef} className="block mx-auto rounded-lg bg-white" />
      )}
    </div>
  );
};

export const DojoView: React.FC = () => {
  const documents = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const answerKeys = useLiveQuery(() => db.answerKeys.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];
  const questionIndexes = useLiveQuery(() => db.questionIndexes.toArray(), []) ?? [];
  const settings = useLiveQuery(() => db.settings.get('global'), []) ?? DEFAULT_SETTINGS;

  const [subject, setSubject] = useState<'A-1' | 'A-2'>('A-2');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [mode, setMode] = useState<DojoMode>('random');
  const [shuffleSeed, setShuffleSeed] = useState(1);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [pickedNow, setPickedNow] = useState<Choice | null>(null);
  const [showFullPage, setShowFullPage] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoDraft, setMemoDraft] = useState('');
  const [streak, setStreak] = useState(0);
  const [sessionStats, setSessionStats] = useState({ correct: 0, total: 0 });
  const [indexingState, setIndexingState] = useState<{
    label: string;
    current: number;
    total: number;
  } | null>(null);

  const subjectDocs = useMemo(
    () =>
      (documents as PdfDocumentRecord[]).filter(
        (d) => d.kind === 'question' && d.subject === subject
      ),
    [documents, subject]
  );

  const availableYears = useMemo(
    () => sortYearsDesc(subjectDocs.map((d) => d.year)),
    [subjectDocs]
  );

  const docById = useMemo(() => {
    const map = new Map<string, PdfDocumentRecord>();
    for (const d of subjectDocs) map.set(d.id, d);
    return map;
  }, [subjectDocs]);

  const indexMap = useMemo(() => {
    const map = new Map<string, QuestionIndexRecord>();
    for (const idx of questionIndexes as QuestionIndexRecord[]) map.set(idx.id, idx);
    return map;
  }, [questionIndexes]);

  const keyMap = useMemo(() => {
    const map = new Map<string, AnswerKeyRecord>();
    for (const k of answerKeys as AnswerKeyRecord[]) map.set(k.id, k);
    return map;
  }, [answerKeys]);

  const latestSessionByYear = useMemo(() => {
    const map = new Map<string, PracticeSessionRecord>();
    for (const s of sessions as PracticeSessionRecord[]) {
      if (s.subject !== subject) continue;
      const prev = map.get(s.year);
      if (!prev || s.updatedAt > prev.updatedAt) map.set(s.year, s);
    }
    return map;
  }, [sessions, subject]);

  // Automatically index unindexed uploaded PDFs for the active subject
  useEffect(() => {
    let cancelled = false;
    const unindexed = subjectDocs.filter((d) => {
      const existing = indexMap.get(d.id);
      return !existing || existing.docUploadedAt !== d.uploadedAt;
    });
    if (unindexed.length === 0) return;

    (async () => {
      for (const doc of unindexed) {
        if (cancelled) return;
        const expected = SUBJECT_SPECS[subject].questionCount;
        setIndexingState({ label: `${doc.year} ${subject}`, current: 0, total: doc.pageCount || 1 });
        try {
          const slices = await extractQuestionSlicesFromPdf(doc.data, expected, (cur, tot) => {
            if (!cancelled) {
              setIndexingState({ label: `${doc.year} ${subject}`, current: cur, total: tot });
            }
          });
          if (!cancelled) {
            await db.questionIndexes.put({
              id: doc.id,
              year: doc.year,
              subject,
              docUploadedAt: doc.uploadedAt,
              slices,
              updatedAt: Date.now(),
            });
          }
        } catch {
          // skip failing PDF
        }
      }
      if (!cancelled) setIndexingState(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [subjectDocs, indexMap, subject]);

  const deck = useMemo<DojoQuestionItem[]>(() => {
    const items: DojoQuestionItem[] = [];
    const targetYears =
      selectedYear === 'ALL' ? availableYears : availableYears.filter((y) => y === selectedYear);

    for (const year of targetYears) {
      const docId = makeDocId(year, subject, 'question');
      const idxRec = indexMap.get(docId);
      if (!idxRec) continue;
      const ak = keyMap.get(makeAnswerKeyId(year, subject))?.answers;
      const sess = latestSessionByYear.get(year);

      for (const slice of idxRec.slices) {
        const q = slice.questionNo;
        const correct = ak?.[q];
        const prevPicked = sess?.answers[q];
        const flagged = Boolean(sess?.flags[q]);

        if (mode === 'weak') {
          const alreadyCorrect = Boolean(prevPicked && correct && prevPicked === correct);
          if (alreadyCorrect) continue;
        } else if (mode === 'flagged') {
          if (!flagged) continue;
        }

        items.push({
          id: `${docId}__${q}`,
          year,
          subject,
          docId,
          slice,
          correct,
        });
      }
    }

    if (mode === 'random') {
      // Deterministic Fisher-Yates seeded by shuffleSeed
      const arr = [...items];
      let seed = shuffleSeed * 9301 + 49297;
      for (let i = arr.length - 1; i > 0; i--) {
        seed = (seed * 9301 + 49297) % 233280;
        const j = seed % (i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }
    return items;
  }, [availableYears, selectedYear, subject, indexMap, keyMap, latestSessionByYear, mode, shuffleSeed]);

  const safeIndex = deck.length > 0 ? Math.min(currentIndex, deck.length - 1) : 0;
  const currentItem = deck[safeIndex];
  const currentSession = currentItem ? latestSessionByYear.get(currentItem.year) : undefined;
  const currentFlagged = currentItem
    ? Boolean(currentSession?.flags[currentItem.slice.questionNo])
    : false;

  useEffect(() => {
    setPickedNow(null);
    setShowFullPage(false);
    setMemoOpen(false);
    if (currentItem) {
      const existingMemo =
        latestSessionByYear.get(currentItem.year)?.memos[currentItem.slice.questionNo] ?? '';
      setMemoDraft(existingMemo);
    } else {
      setMemoDraft('');
    }
  }, [currentItem?.id]);

  const handleAnswer = async (choice: Choice) => {
    if (!currentItem || pickedNow) return;
    setPickedNow(choice);

    const isCorrect = currentItem.correct ? choice === currentItem.correct : null;
    if (isCorrect === true) {
      setStreak((s) => s + 1);
      setSessionStats((st) => ({ correct: st.correct + 1, total: st.total + 1 }));
    } else if (isCorrect === false) {
      setStreak(0);
      setSessionStats((st) => ({ correct: st.correct, total: st.total + 1 }));
    }

    const sess = await createOrLoadLatestSession(currentItem.year, currentItem.subject);
    const nextAnswers = { ...sess.answers, [currentItem.slice.questionNo]: choice };
    const ak = keyMap.get(makeAnswerKeyId(currentItem.year, currentItem.subject))?.answers;
    let score = sess.score;
    let totalQuestions = sess.totalQuestions;
    if (ak && Object.keys(ak).length > 0) {
      let c = 0;
      let denom = 0;
      for (const [qStr, ans] of Object.entries(ak)) {
        denom++;
        if (nextAnswers[Number(qStr)] === ans) c++;
      }
      score = c;
      totalQuestions = denom;
    }
    await db.sessions.put({
      ...sess,
      answers: nextAnswers,
      score,
      totalQuestions,
      updatedAt: Date.now(),
    });
  };

  const handleToggleFlag = async () => {
    if (!currentItem) return;
    const sess = await createOrLoadLatestSession(currentItem.year, currentItem.subject);
    const q = currentItem.slice.questionNo;
    await db.sessions.put({
      ...sess,
      flags: { ...sess.flags, [q]: !sess.flags[q] },
      updatedAt: Date.now(),
    });
  };

  const handleSaveMemo = async (text: string) => {
    setMemoDraft(text);
    if (!currentItem) return;
    const sess = await createOrLoadLatestSession(currentItem.year, currentItem.subject);
    await db.sessions.put({
      ...sess,
      memos: { ...sess.memos, [currentItem.slice.questionNo]: text },
      updatedAt: Date.now(),
    });
  };

  const goNext = () => {
    if (deck.length === 0) return;
    setCurrentIndex((i) => (i + 1 < deck.length ? i + 1 : 0));
  };

  const goPrev = () => {
    if (deck.length === 0) return;
    setCurrentIndex((i) => (i > 0 ? i - 1 : deck.length - 1));
  };

  const accuracyPct =
    sessionStats.total > 0 ? Math.round((sessionStats.correct / sessionStats.total) * 100) : null;

  return (
    <div className="space-y-3 pb-4">
      <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#101318] p-0.5 border border-[#242936]">
            {(['A-1', 'A-2'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setSubject(code);
                  setSelectedYear('ALL');
                  setCurrentIndex(0);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  subject === code
                    ? 'bg-[#4f8cff] text-white'
                    : 'text-[#8b93a6] hover:text-[#e6e9ef]'
                }`}
              >
                {code} ({code === 'A-1' ? '午前Ⅰ' : '午前Ⅱ'})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {accuracyPct !== null && (
              <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-emerald-300 font-semibold">
                正答率 {accuracyPct}% ({sessionStats.correct}/{sessionStats.total})
              </span>
            )}
            {streak >= 2 && (
              <span className="inline-flex items-center gap-1 rounded bg-[#4f8cff]/20 px-2 py-0.5 text-[#9bc0ff] font-semibold">
                <Sparkles className="w-3 h-3" />
                {streak}連続
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(e.target.value);
              setCurrentIndex(0);
            }}
            className="rounded-lg bg-[#12151b] border border-[#262b36] px-2.5 py-1.5 text-xs text-[#e6e9ef]"
          >
            <option value="ALL">全年度 ({availableYears.length}年分)</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-[#12151b] p-0.5 border border-[#262b36]">
            {(
              [
                ['random', 'ランダム'],
                ['sequential', '順番'],
                ['weak', '未解・誤答'],
                ['flagged', '見直し'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setCurrentIndex(0);
                }}
                className={`px-2 py-1 rounded text-xs cursor-pointer ${
                  mode === m
                    ? 'bg-[#262d3d] text-[#9bc0ff] font-medium'
                    : 'text-[#8b93a6] hover:text-[#e6e9ef]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'random' && (
            <button
              type="button"
              onClick={() => {
                setShuffleSeed((s) => s + 1);
                setCurrentIndex(0);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-2.5 py-1.5 text-xs text-[#c5ccdb] cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#4f8cff]" />
              シャッフル
            </button>
          )}
        </div>

        {indexingState && (
          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-2 text-xs text-[#9bc0ff]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                問題を自動切り出し中: {indexingState.label} ({indexingState.current}/
                {indexingState.total}p)
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#222733] overflow-hidden">
              <div
                className="h-full bg-[#4f8cff] transition-all"
                style={{
                  width: `${Math.round(
                    (indexingState.current / Math.max(1, indexingState.total)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {subjectDocs.length === 0 ? (
        <div className="rounded-xl border border-[#262b36] bg-[#171a21] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[#e6e9ef]">
            {subject} の問題PDFがまだ登録されていません
          </p>
          <p className="text-xs text-[#8b93a6]">
            「ライブラリ」タブから過去問PDFをアップロードすると、自動的に1問ずつ切り出されて一問一答で解けるようになります。
          </p>
        </div>
      ) : !currentItem ? (
        <div className="rounded-xl border border-[#262b36] bg-[#171a21] p-8 text-center space-y-2">
          {indexingState ? (
            <p className="text-xs text-[#8b93a6]">問題インデックスを作成しています...</p>
          ) : (
            <>
              <p className="text-sm font-medium text-[#e6e9ef]">条件に一致する問題がありません</p>
              <p className="text-xs text-[#8b93a6]">
                フィルタを「ランダム」または「順番」に変更してください。
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#4f8cff]/15 border border-[#4f8cff]/35 px-2 py-0.5 text-xs font-semibold text-[#9bc0ff]">
                {currentItem.year} {currentItem.subject} 問{currentItem.slice.questionNo}
              </span>
              <span className="text-xs text-[#8b93a6]">
                {safeIndex + 1} / {deck.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleToggleFlag()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs cursor-pointer ${
                  currentFlagged
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                    : 'border-[#2d3342] bg-[#171a21] text-[#8b93a6]'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                見直し
              </button>
              <button
                type="button"
                onClick={() => setShowFullPage((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs cursor-pointer ${
                  showFullPage
                    ? 'border-[#4f8cff] bg-[#4f8cff]/15 text-[#9bc0ff]'
                    : 'border-[#2d3342] bg-[#171a21] text-[#8b93a6]'
                }`}
                title="ページ全体を表示"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                全体
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateSettings({ pdfInvertDefault: !settings.pdfInvertDefault })
                }
                className={`p-1.5 rounded-lg border cursor-pointer ${
                  settings.pdfInvertDefault
                    ? 'border-[#4f8cff] bg-[#4f8cff]/15 text-[#9bc0ff]'
                    : 'border-[#2d3342] bg-[#171a21] text-[#8b93a6]'
                }`}
                title="夜間色反転"
              >
                <Contrast className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <QuestionCropCanvas
            doc={docById.get(currentItem.docId)}
            slice={currentItem.slice}
            showFullPage={showFullPage}
            invertColors={settings.pdfInvertDefault}
          />

          <div className="rounded-xl border border-[#262b36] bg-[#171a21] p-3 space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {CHOICES.map((c) => {
                const isSelected = pickedNow === c;
                const isRight = Boolean(pickedNow && currentItem.correct === c);
                const isWrong = Boolean(
                  pickedNow && isSelected && currentItem.correct && currentItem.correct !== c
                );

                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => void handleAnswer(c)}
                    className={`h-13 rounded-xl text-base font-bold border transition-colors cursor-pointer ${
                      isRight
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : isWrong
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : isSelected
                        ? 'bg-[#4f8cff] border-[#4f8cff] text-white'
                        : 'bg-[#1e222b] border-[#2d3342] text-[#e6e9ef] hover:border-[#4f8cff]/60 active:bg-[#2a3142]'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>

            {pickedNow && (
              <div
                className={`rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold border ${
                  !currentItem.correct
                    ? 'bg-[#1e222b] border-[#2d3342] text-[#c5ccdb]'
                    : pickedNow === currentItem.correct
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {!currentItem.correct ? (
                    <span>解答を記録しました（解答例PDF未登録のため正誤判定なし）</span>
                  ) : pickedNow === currentItem.correct ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>正解！（{currentItem.correct}）</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>不正解（正解: {currentItem.correct}）</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPickedNow(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-normal text-[#8b93a6] hover:text-[#e6e9ef] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  やり直す
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-3 py-2 text-xs font-medium text-[#e6e9ef] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                前の問題
              </button>

              <button
                type="button"
                onClick={() => setMemoOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                  memoDraft.trim() || memoOpen
                    ? 'border-[#4f8cff]/50 bg-[#4f8cff]/10 text-[#9bc0ff]'
                    : 'border-[#2d3342] bg-[#1e222b] text-[#8b93a6]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                メモ
              </button>

              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center gap-1 rounded-lg bg-[#4f8cff] hover:bg-[#3d7bf0] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                次の問題
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {memoOpen && (
              <textarea
                rows={2}
                value={memoDraft}
                onChange={(e) => void handleSaveMemo(e.target.value)}
                placeholder="この問題の解説メモ・暗記ポイント..."
                className="w-full rounded-lg bg-[#12151b] border border-[#2a303f] px-2.5 py-2 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
