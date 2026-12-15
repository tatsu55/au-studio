import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ExternalLink, EyeOff, Plus, ShieldCheck } from 'lucide-react';
import { db, DEFAULT_SETTINGS, updateSettings } from '../db/database';
import {
  DEFAULT_YEARS,
  IPA_PAST_EXAMS_URL,
  SUBJECT_LIST,
  SUBJECT_SPECS,
  type DocKind,
  type PdfDocumentRecord,
  type PracticeSessionRecord,
  type SubjectCode,
  sortYearsDesc,
} from '../types/exam';
import { BatchUploadHub } from './BatchUploadHub';

interface LibraryViewProps {
  onOpenPractice: (year: string, subject: SubjectCode) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({ onOpenPractice }) => {
  const documents = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];
  const settings = useLiveQuery(() => db.settings.get('global'), []) ?? DEFAULT_SETTINGS;

  const [hideExemptA1, setHideExemptA1] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');

  const allYears = useMemo(() => {
    const set = new Set<string>(DEFAULT_YEARS);
    for (const y of settings.customYears ?? []) set.add(y);
    for (const d of documents) set.add(d.year);
    for (const s of sessions) set.add(s.year);
    return sortYearsDesc(set);
  }, [documents, sessions, settings.customYears]);

  const docMap = useMemo(() => {
    const map = new Map<string, Set<DocKind>>();
    for (const d of documents as PdfDocumentRecord[]) {
      const key = `${d.year}__${d.subject}`;
      const set = map.get(key) ?? new Set<DocKind>();
      set.add(d.kind);
      map.set(key, set);
    }
    return map;
  }, [documents]);

  const latestSessionMap = useMemo(() => {
    const map = new Map<string, PracticeSessionRecord>();
    for (const s of sessions) {
      const key = `${s.year}__${s.subject}`;
      const prev = map.get(key);
      if (!prev || s.updatedAt > prev.updatedAt) {
        map.set(key, s);
      }
    }
    return map;
  }, [sessions]);

  const visibleSubjects = useMemo(
    () => (settings.a1Exempt && hideExemptA1 ? SUBJECT_LIST.filter((s) => s !== 'A-1') : SUBJECT_LIST),
    [settings.a1Exempt, hideExemptA1]
  );

  const toggleA1Exempt = async () => {
    await updateSettings({ a1Exempt: !settings.a1Exempt });
  };

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newYearInput.trim();
    if (!trimmed) return;
    const nextYears = Array.from(new Set([...(settings.customYears ?? []), trimmed]));
    await updateSettings({ customYears: nextYears });
    setNewYearInput('');
  };

  return (
    <div className="space-y-5">
      <BatchUploadHub existingYears={allYears} />

      <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-[#e6e9ef]">
              過去問ライブラリ（年度 × 科目）
            </h2>
            <p className="text-xs text-[#8b93a6] mt-0.5">
              セルをクリックすると演習ワークスペースを開きます。未登録PDFは演習画面からも追加可能です。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleA1Exempt()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                settings.a1Exempt
                  ? 'border-[#4f8cff]/50 bg-[#4f8cff]/15 text-[#9ec0ff]'
                  : 'border-[#2d3342] bg-[#1e222b] text-[#8b93a6] hover:text-[#e6e9ef]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              科目A-1 免除: {settings.a1Exempt ? 'ON' : 'OFF'}
            </button>

            {settings.a1Exempt && (
              <button
                type="button"
                onClick={() => setHideExemptA1((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                  hideExemptA1
                    ? 'border-[#4f8cff]/50 bg-[#4f8cff]/15 text-[#9ec0ff]'
                    : 'border-[#2d3342] bg-[#1e222b] text-[#8b93a6] hover:text-[#e6e9ef]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                A-1を隠す
              </button>
            )}

            <a
              href={IPA_PAST_EXAMS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-2.5 py-1.5 text-xs text-[#c5ccdb] transition-colors"
            >
              IPA公式過去問
              <ExternalLink className="w-3 h-3 text-[#4f8cff]" />
            </a>
          </div>
        </div>

        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#262b36] text-xs text-[#8b93a6]">
                <th className="py-2.5 pr-3 font-medium w-28">年度</th>
                {visibleSubjects.map((code) => {
                  const spec = SUBJECT_SPECS[code];
                  const dimmed = code === 'A-1' && settings.a1Exempt;
                  return (
                    <th
                      key={code}
                      className={`py-2.5 px-2 font-medium ${dimmed ? 'opacity-45' : ''}`}
                    >
                      <div className="text-[#e6e9ef]">{spec.label}</div>
                      <div className="text-[11px] font-normal text-[#8b93a6]">
                        {spec.legacyLabel} / {spec.durationMinutes}分
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#20242f]">
              {allYears.map((year) => (
                <tr key={year} className="hover:bg-[#1b1f29]/50">
                  <td className="py-2.5 pr-3 text-xs font-semibold text-[#d5dbe7] whitespace-nowrap">
                    {year}
                  </td>
                  {visibleSubjects.map((subject) => {
                    const key = `${year}__${subject}`;
                    const kinds = docMap.get(key) ?? new Set<DocKind>();
                    const latest = latestSessionMap.get(key);
                    const dimmed = subject === 'A-1' && settings.a1Exempt;

                    let scoreText: string | null = null;
                    if (latest) {
                      if (latest.score !== undefined && latest.totalQuestions) {
                        const pct = Math.round((latest.score / latest.totalQuestions) * 100);
                        scoreText = `${pct}% (${latest.score}/${latest.totalQuestions})`;
                      } else if (subject === 'B-1' || subject === 'B-2') {
                        const answered =
                          subject === 'B-1'
                            ? Boolean(
                                latest.b1Draft?.structureMemo ||
                                  Object.values(latest.b1Draft?.responses ?? {}).some((v) => v.trim())
                              )
                            : Boolean(
                                latest.b2Draft?.outlineMemo ||
                                  latest.b2Draft?.sectionA ||
                                  latest.b2Draft?.sectionB ||
                                  latest.b2Draft?.sectionC
                              );
                        if (answered) scoreText = '記述あり';
                      } else if (Object.keys(latest.answers).length > 0) {
                        scoreText = `解答中 ${Object.keys(latest.answers).length}問`;
                      }
                    }

                    return (
                      <td key={subject} className={`py-2 px-2 align-top ${dimmed ? 'opacity-40' : ''}`}>
                        <button
                          type="button"
                          onClick={() => onOpenPractice(year, subject)}
                          className="w-full text-left rounded-lg border border-[#262b36] bg-[#12151b] hover:border-[#4f8cff]/60 hover:bg-[#191e29] p-2.5 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            {(['question', 'answer', 'commentary'] as DocKind[]).map((k) => {
                              const has = kinds.has(k);
                              const shortLabel = k === 'question' ? '問題' : k === 'answer' ? '解答' : '講評';
                              return (
                                <span
                                  key={k}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    has
                                      ? 'bg-[#4f8cff]/20 text-[#9bc0ff] border border-[#4f8cff]/30'
                                      : 'bg-[#1b1f29] text-[#5c6478] border border-transparent'
                                  }`}
                                >
                                  {shortLabel}
                                </span>
                              );
                            })}
                          </div>
                          <div className="mt-1.5 h-4 text-[11px] flex items-center justify-between">
                            {scoreText ? (
                              <span className="text-emerald-400 font-medium">{scoreText}</span>
                            ) : (
                              <span className="text-[#5c6478]">未実施</span>
                            )}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={(e) => void handleAddYear(e)} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={newYearInput}
            onChange={(e) => setNewYearInput(e.target.value)}
            placeholder="年度行を手動追加（例: 平成30年度）"
            className="w-56 rounded-lg bg-[#12151b] border border-[#262b36] px-2.5 py-1.5 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg border border-[#2d3342] bg-[#1e222b] hover:bg-[#262c38] px-2.5 py-1.5 text-xs text-[#e6e9ef] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#4f8cff]" />
            年度追加
          </button>
        </form>
      </section>
    </div>
  );
};
