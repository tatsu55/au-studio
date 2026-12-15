import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Pause, Play, RotateCcw } from 'lucide-react';
import { createOrLoadLatestSession, db, DEFAULT_SETTINGS, updateSettings } from '../db/database';
import {
  SUBJECT_SPECS,
  type DocKind,
  type PdfDocumentRecord,
  type PracticeSessionRecord,
  type SubjectCode,
  makeAnswerKeyId,
} from '../types/exam';
import { PdfViewer } from './PdfViewer';
import { ObjectivePanel } from './ObjectivePanel';
import { DescriptivePanel } from './DescriptivePanel';

interface PracticeWorkspaceProps {
  year: string;
  subject: SubjectCode;
  initialSessionId?: string;
  onBack: () => void;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const PracticeWorkspace: React.FC<PracticeWorkspaceProps> = ({
  year,
  subject,
  initialSessionId,
  onBack,
}) => {
  const spec = SUBJECT_SPECS[subject];
  const totalDurationSec = spec.durationMinutes * 60;

  const docsList = useLiveQuery(
    () => db.documents.where('[year+subject]').equals([year, subject]).toArray(),
    [year, subject]
  );

  const answerKey = useLiveQuery(async () => {
    if (subject !== 'A-1' && subject !== 'A-2') return undefined;
    return db.answerKeys.get(makeAnswerKeyId(year, subject));
  }, [year, subject]);

  const settings = useLiveQuery(() => db.settings.get('global'), []) ?? DEFAULT_SETTINGS;

  const docsMap = useMemo(() => {
    const map: Partial<Record<DocKind, PdfDocumentRecord>> = {};
    for (const d of docsList ?? []) {
      map[d.kind] = d;
    }
    return map;
  }, [docsList]);

  const [session, setSession] = useState<PracticeSessionRecord | null>(null);
  const [activeKind, setActiveKind] = useState<DocKind>('question');
  const [mobileTab, setMobileTab] = useState<'question' | 'editor' | 'review'>('question');
  const [reviewKind, setReviewKind] = useState<'answer' | 'commentary'>('answer');
  const [timerRunning, setTimerRunning] = useState(false);
  const [leftPanePct, setLeftPanePct] = useState(56);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  const draggingSplit = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      let loaded: PracticeSessionRecord | undefined;
      if (initialSessionId) {
        loaded = await db.sessions.get(initialSessionId);
      }
      if (!loaded) {
        loaded = await createOrLoadLatestSession(year, subject);
      }
      if (active) {
        setSession(loaded);
        setTimerRunning(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [year, subject, initialSessionId]);

  const updateSession = useCallback(
    (updater: (prev: PracticeSessionRecord) => PracticeSessionRecord) => {
      setSession((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        void db.sessions.put(next);
        return next;
      });
    },
    []
  );

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      updateSession((prev) => ({
        ...prev,
        elapsedSeconds: prev.elapsedSeconds + 1,
      }));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, updateSession]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingSplit.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.max(30, Math.min(75, pct)));
    };
    const onMouseUp = () => {
      draggingSplit.current = false;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const remainingSec = Math.max(0, totalDurationSec - (session?.elapsedSeconds ?? 0));
  const isObjective = subject === 'A-1' || subject === 'A-2';

  const toggleInvert = () => {
    void updateSettings({ pdfInvertDefault: !settings.pdfInvertDefault });
  };

  if (!session) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-[#8b93a6]">
        セッションを読み込み中...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#0f1115]">
      <header className="shrink-0 border-b border-[#262b36] bg-[#171a21] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg hover:bg-[#232836] text-[#c5ccdb] cursor-pointer"
            aria-label="ライブラリへ戻る"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-[#e6e9ef] truncate">
              {year} {spec.label}
              <span className="ml-1.5 text-[11px] font-normal text-[#8b93a6]">
                {spec.legacyLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`font-mono text-xs sm:text-sm font-semibold px-2 py-1 rounded bg-[#101318] border border-[#262b36] ${
              remainingSec <= 300 ? 'text-rose-400' : 'text-[#e6e9ef]'
            }`}
          >
            {formatTimer(remainingSec)}
          </span>
          <button
            type="button"
            onClick={() => setTimerRunning((v) => !v)}
            className="p-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] text-[#e6e9ef] cursor-pointer"
            title={timerRunning ? '一時停止' : '開始'}
          >
            {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              updateSession((prev) => ({ ...prev, elapsedSeconds: 0, updatedAt: Date.now() }));
            }}
            className="p-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] text-[#8b93a6] hover:text-[#e6e9ef] cursor-pointer"
            title="タイマーリセット"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {isDesktop ? (
        <div ref={containerRef} className="flex-1 flex min-h-0 overflow-hidden">
          <div style={{ width: `${leftPanePct}%` }} className="h-full min-w-0">
            <PdfViewer
              year={year}
              subject={subject}
              docs={docsMap}
              activeKind={activeKind}
              onChangeKind={setActiveKind}
              invertColors={settings.pdfInvertDefault}
              onToggleInvert={toggleInvert}
            />
          </div>

          <div
            onMouseDown={() => {
              draggingSplit.current = true;
              document.body.style.cursor = 'col-resize';
            }}
            className="w-1.5 shrink-0 bg-[#1c202b] hover:bg-[#4f8cff]/60 cursor-col-resize transition-colors"
          />

          <div style={{ width: `${100 - leftPanePct}%` }} className="h-full min-w-0 bg-[#171a21]">
            {isObjective ? (
              <ObjectivePanel
                session={session}
                answerKey={answerKey}
                onUpdateSession={updateSession}
              />
            ) : (
              <DescriptivePanel session={session} onUpdateSession={updateSession} />
            )}
          </div>
        </div>
      ) : isObjective ? (
        <div className="flex-1 relative min-h-0 pb-40">
          <PdfViewer
            year={year}
            subject={subject}
            docs={docsMap}
            activeKind={activeKind}
            onChangeKind={setActiveKind}
            invertColors={settings.pdfInvertDefault}
            onToggleInvert={toggleInvert}
          />
          <ObjectivePanel
            session={session}
            answerKey={answerKey}
            onUpdateSession={updateSession}
            mobileBottomSheet
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 grid grid-cols-3 border-b border-[#262b36] bg-[#14171f] text-xs font-medium">
            {(
              [
                ['question', '問題PDF'],
                ['editor', 'メモ・解答'],
                ['review', '解答例・講評'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMobileTab(key)}
                className={`py-2.5 border-b-2 transition-colors ${
                  mobileTab === key
                    ? 'border-[#4f8cff] text-[#e6e9ef] bg-[#1a1e29]'
                    : 'border-transparent text-[#8b93a6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0">
            {mobileTab === 'question' && (
              <PdfViewer
                year={year}
                subject={subject}
                docs={docsMap}
                activeKind="question"
                onChangeKind={() => undefined}
                allowedKinds={['question']}
                hideKindTabs
                invertColors={settings.pdfInvertDefault}
                onToggleInvert={toggleInvert}
              />
            )}
            {mobileTab === 'editor' && (
              <DescriptivePanel
                session={session}
                onUpdateSession={updateSession}
                compactMobile
              />
            )}
            {mobileTab === 'review' && (
              <PdfViewer
                year={year}
                subject={subject}
                docs={docsMap}
                activeKind={reviewKind}
                onChangeKind={(k) => setReviewKind(k as 'answer' | 'commentary')}
                allowedKinds={['answer', 'commentary']}
                invertColors={settings.pdfInvertDefault}
                onToggleInvert={toggleInvert}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
