import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Download, Plus } from 'lucide-react';
import type { B1Draft, B2Draft, PracticeSessionRecord } from '../types/exam';

interface DescriptivePanelProps {
  session: PracticeSessionRecord;
  onUpdateSession: (updater: (prev: PracticeSessionRecord) => PracticeSessionRecord) => void;
  compactMobile?: boolean;
}

const DEFAULT_B1: B1Draft = {
  selectedQuestions: [1, 2],
  structureMemo: '',
  responses: { '設問1': '', '設問2': '', '設問3': '' },
};

const DEFAULT_B2: B2Draft = {
  selectedQuestion: 1,
  outlineMemo: '',
  sectionA: '',
  sectionB: '',
  sectionC: '',
  targetA: 700,
  targetB: 1000,
  targetC: 900,
};

function countChars(text: string): number {
  return text.replace(/\s+/g, '').length;
}

export const DescriptivePanel: React.FC<DescriptivePanelProps> = ({
  session,
  onUpdateSession,
  compactMobile = false,
}) => {
  const [fullEditorOpen, setFullEditorOpen] = useState(!compactMobile);

  if (session.subject === 'B-1') {
    const draft: B1Draft = {
      ...DEFAULT_B1,
      ...(session.b1Draft ?? {}),
      responses:
        session.b1Draft && Object.keys(session.b1Draft.responses).length > 0
          ? session.b1Draft.responses
          : DEFAULT_B1.responses,
    };

    const updateB1 = (patch: Partial<B1Draft>) => {
      onUpdateSession((prev) => ({
        ...prev,
        b1Draft: { ...draft, ...patch },
        updatedAt: Date.now(),
      }));
    };

    const toggleQuestion = (q: number) => {
      const exists = draft.selectedQuestions.includes(q);
      const next = exists
        ? draft.selectedQuestions.filter((n) => n !== q)
        : [...draft.selectedQuestions, q].slice(-2);
      updateB1({ selectedQuestions: next });
    };

    const addPromptField = () => {
      const idx = Object.keys(draft.responses).length + 1;
      updateB1({ responses: { ...draft.responses, [`設問${idx}`]: '' } });
    };

    return (
      <div className="flex flex-col h-full overflow-y-auto p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#c5ccdb]">選択問題（3問中2問選択）</span>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((q) => {
              const active = draft.selectedQuestions.includes(q);
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => toggleQuestion(q)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                    active
                      ? 'bg-[#4f8cff] border-[#4f8cff] text-white'
                      : 'bg-[#12151b] border-[#2a303f] text-[#8b93a6]'
                  }`}
                >
                  問{q}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#e6e9ef]">
              構成メモ（リスク → コントロール → 監査手続）
            </label>
            <span className="text-[11px] text-[#8b93a6]">{countChars(draft.structureMemo)}字</span>
          </div>
          <textarea
            rows={5}
            value={draft.structureMemo}
            onChange={(e) => updateB1({ structureMemo: e.target.value })}
            placeholder="例:&#10;・リスク: ...&#10;・コントロール: ...&#10;・監査手続（閲覧・質問・再実施など）: ..."
            className="w-full rounded-lg bg-[#12151b] border border-[#2a303f] p-2.5 text-xs leading-relaxed text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
          />
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setFullEditorOpen((v) => !v)}
            className="w-full flex items-center justify-between rounded-lg bg-[#1c202a] border border-[#2a303f] px-3 py-2 text-xs font-semibold text-[#e6e9ef] cursor-pointer"
          >
            <span>設問別記述欄</span>
            {fullEditorOpen ? (
              <ChevronDown className="w-4 h-4 text-[#8b93a6]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#8b93a6]" />
            )}
          </button>

          {fullEditorOpen && (
            <div className="space-y-3">
              {Object.entries(draft.responses).map(([label, value]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#c5ccdb]">{label}</span>
                    <span className="text-[11px] text-[#8b93a6]">{countChars(value)}字</span>
                  </div>
                  <textarea
                    rows={3}
                    value={value}
                    onChange={(e) =>
                      updateB1({
                        responses: { ...draft.responses, [label]: e.target.value },
                      })
                    }
                    placeholder={`${label}の解答を記述...`}
                    className="w-full rounded-lg bg-[#12151b] border border-[#2a303f] p-2.5 text-xs leading-relaxed text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={addPromptField}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-2.5 py-1.5 text-xs text-[#c5ccdb] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#4f8cff]" />
                設問欄を追加
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const draft: B2Draft = { ...DEFAULT_B2, ...(session.b2Draft ?? {}) };
  const updateB2 = (patch: Partial<B2Draft>) => {
    onUpdateSession((prev) => ({
      ...prev,
      b2Draft: { ...draft, ...patch },
      updatedAt: Date.now(),
    }));
  };

  const countA = countChars(draft.sectionA);
  const countB = countChars(draft.sectionB);
  const countC = countChars(draft.sectionC);
  const totalCount = countA + countB + countC;
  const totalTarget = draft.targetA + draft.targetB + draft.targetC;

  const exportMarkdown = () => {
    const md = [
      `# ${session.year} 科目B-2（問${draft.selectedQuestion}）論文`,
      '',
      `- 合計文字数: ${totalCount}字（目標 ${totalTarget}字）`,
      '',
      '## 骨子メモ',
      draft.outlineMemo || '（未記入）',
      '',
      `## 設問ア（${countA}字 / 目標${draft.targetA}字）`,
      draft.sectionA || '（未記入）',
      '',
      `## 設問イ（${countB}字 / 目標${draft.targetB}字）`,
      draft.sectionB || '（未記入）',
      '',
      `## 設問ウ（${countC}字 / 目標${draft.targetC}字）`,
      draft.sectionC || '（未記入）',
      '',
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AU_${session.year}_B2_Q${draft.selectedQuestion}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-[#c5ccdb] mr-1">選択（2問中1問）</span>
          {[1, 2].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => updateB2({ selectedQuestion: q })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                draft.selectedQuestion === q
                  ? 'bg-[#4f8cff] border-[#4f8cff] text-white'
                  : 'bg-[#12151b] border-[#2a303f] text-[#8b93a6]'
              }`}
            >
              問{q}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#c5ccdb]">
            合計 <strong className="text-[#4f8cff]">{totalCount}</strong> / {totalTarget}字
          </span>
          <button
            type="button"
            onClick={exportMarkdown}
            className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-2.5 py-1 text-xs text-[#e6e9ef] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#4f8cff]" />
            MD出力
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-[#e6e9ef]">骨子メモ（章立て・監査観点）</label>
          <span className="text-[11px] text-[#8b93a6]">{countChars(draft.outlineMemo)}字</span>
        </div>
        <textarea
          rows={5}
          value={draft.outlineMemo}
          onChange={(e) => updateB2({ outlineMemo: e.target.value })}
          placeholder="ア: 対象システム・組織背景・リスク&#10;イ: 監査計画・監査手続・発見事項&#10;ウ: 改善勧告・フォローアップ・評価"
          className="w-full rounded-lg bg-[#12151b] border border-[#2a303f] p-2.5 text-xs leading-relaxed text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
        />
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setFullEditorOpen((v) => !v)}
          className="w-full flex items-center justify-between rounded-lg bg-[#1c202a] border border-[#2a303f] px-3 py-2 text-xs font-semibold text-[#e6e9ef] cursor-pointer"
        >
          <span>論文エディタ（設問ア・イ・ウ）</span>
          {fullEditorOpen ? (
            <ChevronDown className="w-4 h-4 text-[#8b93a6]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#8b93a6]" />
          )}
        </button>

        {fullEditorOpen && (
          <div className="space-y-3">
            {(
              [
                ['設問ア', 'sectionA', 'targetA', countA],
                ['設問イ', 'sectionB', 'targetB', countB],
                ['設問ウ', 'sectionC', 'targetC', countC],
              ] as const
            ).map(([label, field, targetField, count]) => (
              <div key={field} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#c5ccdb]">{label}</span>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8b93a6]">
                    <span className={count >= draft[targetField] ? 'text-emerald-400 font-medium' : ''}>
                      {count}字
                    </span>
                    <span>/ 目標</span>
                    <input
                      type="number"
                      step={100}
                      min={100}
                      value={draft[targetField]}
                      onChange={(e) => updateB2({ [targetField]: Number(e.target.value) || 0 })}
                      className="w-16 rounded bg-[#101318] border border-[#2a303f] px-1.5 py-0.5 text-right text-[11px] text-[#e6e9ef]"
                    />
                  </div>
                </div>
                <textarea
                  rows={6}
                  value={draft[field]}
                  onChange={(e) => updateB2({ [field]: e.target.value })}
                  placeholder={`${label}の本文を記述...`}
                  className="w-full rounded-lg bg-[#12151b] border border-[#2a303f] p-2.5 text-xs leading-relaxed text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
