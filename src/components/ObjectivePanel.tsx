import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flag,
  KeyRound,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import {
  CHOICES,
  SUBJECT_SPECS,
  type AnswerKeyRecord,
  type Choice,
  type PracticeSessionRecord,
} from '../types/exam';
import { saveAnswerKey } from '../db/database';

interface ObjectivePanelProps {
  session: PracticeSessionRecord;
  answerKey?: AnswerKeyRecord;
  onUpdateSession: (updater: (prev: PracticeSessionRecord) => PracticeSessionRecord) => void;
  mobileBottomSheet?: boolean;
}

export const ObjectivePanel: React.FC<ObjectivePanelProps> = ({
  session,
  answerKey,
  onUpdateSession,
  mobileBottomSheet = false,
}) => {
  const subject = session.subject as 'A-1' | 'A-2';
  const total = SUBJECT_SPECS[subject].questionCount;
  const questionNumbers = useMemo(
    () => Array.from({ length: total }, (_, i) => i + 1),
    [total]
  );

  const [graded, setGraded] = useState(session.score !== undefined);
  const [editingKey, setEditingKey] = useState(false);
  const [openMemoQ, setOpenMemoQ] = useState<number | null>(null);
  const [activeQ, setActiveQ] = useState(1);
  const [sheetExpanded, setSheetExpanded] = useState(true);

  const keyMap = answerKey?.answers ?? {};
  const hasKey = Object.keys(keyMap).length > 0;

  const answeredCount = Object.keys(session.answers).length;
  const flaggedCount = Object.values(session.flags).filter(Boolean).length;

  const handleSelectChoice = (q: number, choice: Choice, autoAdvance = false) => {
    onUpdateSession((prev) => ({
      ...prev,
      answers: { ...prev.answers, [q]: choice },
      updatedAt: Date.now(),
    }));
    if (autoAdvance && q < total) {
      setActiveQ(q + 1);
    }
  };

  const handleToggleFlag = (q: number) => {
    onUpdateSession((prev) => ({
      ...prev,
      flags: { ...prev.flags, [q]: !prev.flags[q] },
      updatedAt: Date.now(),
    }));
  };

  const handleMemoChange = (q: number, text: string) => {
    onUpdateSession((prev) => ({
      ...prev,
      memos: { ...prev.memos, [q]: text },
      updatedAt: Date.now(),
    }));
  };

  const handleEditAnswerKey = async (q: number, choice: Choice) => {
    const next = { ...keyMap, [q]: choice };
    await saveAnswerKey({
      year: session.year,
      subject,
      answers: next,
      source: 'manual',
    });
  };

  const handleGrade = () => {
    let correct = 0;
    let comparable = 0;
    for (const q of questionNumbers) {
      if (keyMap[q]) {
        comparable++;
        if (session.answers[q] === keyMap[q]) {
          correct++;
        }
      }
    }
    const denom = comparable > 0 ? comparable : total;
    setGraded(true);
    onUpdateSession((prev) => ({
      ...prev,
      score: correct,
      totalQuestions: denom,
      completedAt: Date.now(),
      updatedAt: Date.now(),
    }));
  };

  if (mobileBottomSheet) {
    const currentChoice = session.answers[activeQ];
    const currentFlag = Boolean(session.flags[activeQ]);
    const currentCorrect = keyMap[activeQ];

    return (
      <div
        className={`fixed inset-x-0 bottom-14 z-30 rounded-t-2xl border-t border-[#2d3342] bg-[#171a21]/95 backdrop-blur-md shadow-2xl transition-all ${
          sheetExpanded ? 'pb-3' : 'pb-1'
        }`}
      >
        <button
          type="button"
          onClick={() => setSheetExpanded((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-2 text-xs text-[#c5ccdb] cursor-pointer"
        >
          <span className="font-semibold">
            問 {activeQ} / {total}
            <span className="ml-2 text-[#8b93a6] font-normal">
              (解答済 {answeredCount}/{total})
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#8b93a6]">
            {sheetExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </span>
        </button>

        {sheetExpanded && (
          <div className="px-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={activeQ <= 1}
                onClick={() => setActiveQ((q) => Math.max(1, q - 1))}
                className="p-2 rounded-lg bg-[#1e222b] border border-[#2d3342] disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex-1 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFlag(activeQ)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs border ${
                    currentFlag
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                      : 'border-[#2d3342] bg-[#1e222b] text-[#8b93a6]'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  見直し
                </button>
                <button
                  type="button"
                  onClick={handleGrade}
                  disabled={!hasKey}
                  className="rounded-lg bg-[#4f8cff] disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {graded && session.score !== undefined
                    ? `${session.score}/${session.totalQuestions ?? total}`
                    : '採点'}
                </button>
              </div>

              <button
                type="button"
                disabled={activeQ >= total}
                onClick={() => setActiveQ((q) => Math.min(total, q + 1))}
                className="p-2 rounded-lg bg-[#1e222b] border border-[#2d3342] disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {CHOICES.map((c) => {
                const selected = currentChoice === c;
                const isRight = graded && currentCorrect === c;
                const isWrong = graded && selected && currentCorrect && currentCorrect !== c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleSelectChoice(activeQ, c, true)}
                    className={`h-12 rounded-xl text-base font-bold border transition-colors ${
                      isRight
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : isWrong
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : selected
                        ? 'bg-[#4f8cff] border-[#4f8cff] text-white'
                        : 'bg-[#1e222b] border-[#2d3342] text-[#e6e9ef] active:bg-[#2a3142]'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={session.memos[activeQ] ?? ''}
              onChange={(e) => handleMemoChange(activeQ, e.target.value)}
              placeholder={`問${activeQ}のメモ...`}
              className="w-full rounded-lg bg-[#12151b] border border-[#262b36] px-2.5 py-1.5 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 border-b border-[#262b36] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#171a21]">
        <div className="flex items-center gap-3 text-xs">
          <span className="text-[#c5ccdb]">
            解答済 <strong className="text-[#e6e9ef]">{answeredCount}</strong>/{total}
          </span>
          {flaggedCount > 0 && (
            <span className="text-amber-400 inline-flex items-center gap-1">
              <Flag className="w-3 h-3" /> {flaggedCount}
            </span>
          )}
          {graded && session.score !== undefined && (
            <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 font-semibold text-emerald-300">
              {Math.round((session.score / (session.totalQuestions || total)) * 100)}% ({session.score}/
              {session.totalQuestions || total})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditingKey((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
              editingKey
                ? 'border-[#4f8cff] bg-[#4f8cff]/15 text-[#9bc0ff]'
                : 'border-[#2d3342] bg-[#1e222b] text-[#8b93a6] hover:text-[#e6e9ef]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            正答キー({Object.keys(keyMap).length})
          </button>
          <button
            type="button"
            disabled={!hasKey}
            onClick={handleGrade}
            className="rounded-lg bg-[#4f8cff] hover:bg-[#3d7bf0] disabled:opacity-40 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
          >
            自動採点
          </button>
        </div>
      </div>

      {editingKey && (
        <div className="shrink-0 bg-[#141821] border-b border-[#262b36] px-4 py-2 text-[11px] text-[#9bc0ff]">
          正答キー編集モード：各問の正解をクリックして手動設定・修正できます（自動保存）。
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-[#20242f]">
        {questionNumbers.map((q) => {
          const picked = session.answers[q];
          const correct = keyMap[q];
          const flagged = Boolean(session.flags[q]);
          const memo = session.memos[q] ?? '';
          const memoOpen = openMemoQ === q;

          return (
            <div key={q} className="px-4 py-2 hover:bg-[#1a1e27]/60">
              <div className="flex items-center gap-2">
                <span className="w-9 text-xs font-mono text-[#8b93a6] shrink-0">問{q}</span>

                <div className="flex items-center gap-1.5">
                  {CHOICES.map((c) => {
                    if (editingKey) {
                      const isKey = correct === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => void handleEditAnswerKey(q, c)}
                          className={`w-8 h-7 rounded text-xs font-semibold border cursor-pointer ${
                            isKey
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : 'bg-[#12151b] border-[#2a303f] text-[#8b93a6] hover:text-[#e6e9ef]'
                          }`}
                        >
                          {c}
                        </button>
                      );
                    }

                    const selected = picked === c;
                    const isRight = graded && correct === c;
                    const isWrong = graded && selected && correct && correct !== c;

                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => handleSelectChoice(q, c)}
                        className={`w-8 h-7 rounded text-xs font-semibold border transition-colors cursor-pointer ${
                          isRight
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : isWrong
                            ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                            : selected
                            ? 'bg-[#4f8cff] border-[#4f8cff] text-white'
                            : 'bg-[#12151b] border-[#2a303f] text-[#c5ccdb] hover:border-[#4f8cff]/60'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>

                {graded && correct && (
                  <span className="ml-1">
                    {picked === correct ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-400" />
                    )}
                  </span>
                )}

                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    title="見直しフラグ"
                    onClick={() => handleToggleFlag(q)}
                    className={`p-1 rounded cursor-pointer ${
                      flagged ? 'text-amber-400 bg-amber-500/10' : 'text-[#5c6478] hover:text-[#c5ccdb]'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="メモ"
                    onClick={() => setOpenMemoQ(memoOpen ? null : q)}
                    className={`p-1 rounded cursor-pointer ${
                      memo.trim()
                        ? 'text-[#4f8cff] bg-[#4f8cff]/10'
                        : 'text-[#5c6478] hover:text-[#c5ccdb]'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {memoOpen && (
                <textarea
                  rows={2}
                  value={memo}
                  onChange={(e) => handleMemoChange(q, e.target.value)}
                  placeholder={`問${q}の気づき・根拠メモ...`}
                  className="mt-2 w-full rounded-lg bg-[#101318] border border-[#2a303f] px-2.5 py-1.5 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
