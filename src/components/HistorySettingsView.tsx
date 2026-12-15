import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Database,
  Download,
  Flag,
  History,
  MessageSquare,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  clearPdfCache,
  db,
  exportSyncData,
  getPdfCacheStats,
  importSyncData,
} from '../db/database';
import {
  SUBJECT_LIST,
  SUBJECT_SPECS,
  type AnswerKeyRecord,
  type PracticeSessionRecord,
  type SubjectCode,
  type SyncExportPayload,
  makeAnswerKeyId,
} from '../types/exam';

interface HistorySettingsViewProps {
  onResumeSession: (year: string, subject: SubjectCode, sessionId: string) => void;
}

interface ReviewItem {
  id: string;
  sessionId: string;
  year: string;
  subject: SubjectCode;
  questionNo: number;
  picked?: string;
  correct?: string;
  wrong: boolean;
  flagged: boolean;
  memo: string;
  updatedAt: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const HistorySettingsView: React.FC<HistorySettingsViewProps> = ({
  onResumeSession,
}) => {
  const sessions =
    useLiveQuery(() => db.sessions.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const answerKeys = useLiveQuery(() => db.answerKeys.toArray(), []) ?? [];
  const docCount = useLiveQuery(() => db.documents.count(), []) ?? 0;

  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [filterKind, setFilterKind] = useState<'all' | 'wrong' | 'flagged' | 'memo'>('all');
  const [filterSubject, setFilterSubject] = useState<SubjectCode | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getPdfCacheStats().then(setCacheStats);
  }, [docCount]);

  const answerKeyMap = useMemo(() => {
    const map = new Map<string, AnswerKeyRecord>();
    for (const k of answerKeys) {
      map.set(k.id, k);
    }
    return map;
  }, [answerKeys]);

  const subjectStats = useMemo(() => {
    return SUBJECT_LIST.map((code) => {
      const list = sessions.filter((s) => s.subject === code);
      const graded = list.filter((s) => s.score !== undefined && (s.totalQuestions ?? 0) > 0);
      const avgPct =
        graded.length > 0
          ? Math.round(
              graded.reduce(
                (acc, s) => acc + ((s.score ?? 0) / (s.totalQuestions ?? 1)) * 100,
                0
              ) / graded.length
            )
          : null;
      return { code, count: list.length, avgPct };
    });
  }, [sessions]);

  const reviewItems = useMemo<ReviewItem[]>(() => {
    const items: ReviewItem[] = [];
    for (const s of sessions as PracticeSessionRecord[]) {
      const key =
        s.subject === 'A-1' || s.subject === 'A-2'
          ? answerKeyMap.get(makeAnswerKeyId(s.year, s.subject))?.answers
          : undefined;

      const qSet = new Set<number>();
      for (const q of Object.keys(s.answers)) qSet.add(Number(q));
      for (const q of Object.keys(s.flags)) if (s.flags[Number(q)]) qSet.add(Number(q));
      for (const q of Object.keys(s.memos)) if (s.memos[Number(q)]?.trim()) qSet.add(Number(q));

      for (const q of Array.from(qSet).sort((a, b) => a - b)) {
        const picked = s.answers[q];
        const correct = key?.[q];
        const wrong = Boolean(picked && correct && picked !== correct);
        const flagged = Boolean(s.flags[q]);
        const memo = (s.memos[q] ?? '').trim();

        if (!wrong && !flagged && !memo) continue;

        items.push({
          id: `${s.id}__${q}`,
          sessionId: s.id,
          year: s.year,
          subject: s.subject,
          questionNo: q,
          picked,
          correct,
          wrong,
          flagged,
          memo,
          updatedAt: s.updatedAt,
        });
      }
    }
    return items;
  }, [sessions, answerKeyMap]);

  const filteredReviewItems = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    return reviewItems.filter((item) => {
      if (filterSubject !== 'ALL' && item.subject !== filterSubject) return false;
      if (filterKind === 'wrong' && !item.wrong) return false;
      if (filterKind === 'flagged' && !item.flagged) return false;
      if (filterKind === 'memo' && !item.memo) return false;
      if (qLower) {
        const hay = `${item.year} ${item.subject} 問${item.questionNo} ${item.memo}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [reviewItems, filterKind, filterSubject, query]);

  const handleExportJson = async () => {
    const payload = await exportSyncData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `au-studio-sync-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncMessage(
      `エクスポート完了（履歴 ${payload.sessions.length}件 / 正答キー ${payload.answerKeys.length}件）`
    );
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SyncExportPayload;
      const res = await importSyncData(parsed);
      setSyncMessage(
        `インポート完了（履歴 ${res.sessionsCount}件 / 正答キー ${res.answerKeysCount}件）`
      );
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : 'インポートに失敗しました');
    }
  };

  const handleClearCache = async () => {
    const removed = await clearPdfCache();
    setConfirmClear(false);
    setSyncMessage(`PDFキャッシュ ${removed}件を削除しました（解答履歴・メモは保持されます）。`);
  };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {subjectStats.map(({ code, count, avgPct }) => (
          <div
            key={code}
            className="rounded-xl border border-[#262b36] bg-[#171a21] p-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#e6e9ef]">
                {SUBJECT_SPECS[code].label}
              </span>
              <span className="text-[11px] text-[#8b93a6]">{SUBJECT_SPECS[code].legacyLabel}</span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-xl font-bold text-[#4f8cff]">
                {avgPct !== null ? `${avgPct}%` : '—'}
              </span>
              <span className="text-xs text-[#8b93a6]">{count}回実施</span>
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#e6e9ef] flex items-center gap-2">
            <Search className="w-4 h-4 text-[#4f8cff]" />
            弱点・見直しフラグ・メモ横断検索
          </h2>
          <span className="text-xs text-[#8b93a6]">{filteredReviewItems.length}件</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="キーワード・年度・問番号で検索..."
            className="flex-1 min-w-[200px] rounded-lg bg-[#12151b] border border-[#262b36] px-3 py-1.5 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
          />

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value as SubjectCode | 'ALL')}
            className="rounded-lg bg-[#12151b] border border-[#262b36] px-2.5 py-1.5 text-xs text-[#e6e9ef]"
          >
            <option value="ALL">全科目</option>
            {SUBJECT_LIST.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-[#12151b] p-0.5 border border-[#262b36]">
            {(
              [
                ['all', 'すべて'],
                ['wrong', '誤答'],
                ['flagged', '見直し'],
                ['memo', 'メモ'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterKind(key)}
                className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                  filterKind === key
                    ? 'bg-[#4f8cff] text-white font-medium'
                    : 'text-[#8b93a6] hover:text-[#e6e9ef]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredReviewItems.length === 0 ? (
          <p className="text-xs text-[#8b93a6] py-6 text-center">
            該当する誤答・見直しフラグ・メモはまだありません。
          </p>
        ) : (
          <div className="divide-y divide-[#20242f] max-h-72 overflow-y-auto rounded-lg border border-[#262b36] bg-[#12151b]">
            {filteredReviewItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onResumeSession(item.year, item.subject, item.sessionId)}
                className="w-full text-left px-3 py-2.5 hover:bg-[#1a1f2b] transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#e6e9ef]">
                    {item.year} {item.subject} 問{item.questionNo}
                  </span>
                  {item.wrong && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                      <XCircle className="w-3 h-3" />
                      解答 {item.picked} → 正解 {item.correct}
                    </span>
                  )}
                  {item.flagged && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                      <Flag className="w-3 h-3" />
                      見直し
                    </span>
                  )}
                  {item.memo && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#8ab4ff]">
                      <MessageSquare className="w-3 h-3" />
                      メモあり
                    </span>
                  )}
                </div>
                {item.memo && (
                  <p className="text-xs text-[#a5aec2] mt-1 line-clamp-2">{item.memo}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#e6e9ef] flex items-center gap-2">
          <History className="w-4 h-4 text-[#4f8cff]" />
          実施履歴（クリックで演習再開）
        </h2>

        {sessions.length === 0 ? (
          <p className="text-xs text-[#8b93a6] py-4 text-center">実施履歴はまだありません。</p>
        ) : (
          <div className="divide-y divide-[#20242f] rounded-lg border border-[#262b36] bg-[#12151b] max-h-64 overflow-y-auto">
            {sessions.map((s) => {
              const dateStr = new Date(s.updatedAt).toLocaleString('ja-JP', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });
              const pct =
                s.score !== undefined && s.totalQuestions
                  ? `${Math.round((s.score / s.totalQuestions) * 100)}% (${s.score}/${s.totalQuestions})`
                  : null;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onResumeSession(s.year, s.subject, s.id)}
                  className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-[#1a1f2b] transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#e6e9ef]">
                      {s.year} {SUBJECT_SPECS[s.subject].label}
                      <span className="ml-1.5 font-normal text-[#8b93a6]">
                        {SUBJECT_SPECS[s.subject].legacyLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8b93a6] mt-0.5">
                      更新: {dateStr} / 経過 {Math.floor(s.elapsedSeconds / 60)}分
                    </div>
                  </div>
                  <div className="text-xs font-semibold text-emerald-400 shrink-0">
                    {pct ?? '進行中'}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#e6e9ef] flex items-center gap-2">
          <Database className="w-4 h-4 text-[#4f8cff]" />
          データ移行（PC ⇄ スマホ同期）・キャッシュ管理
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] px-3 py-2 text-xs font-medium text-[#e6e9ef] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#4f8cff]" />
            履歴・メモ・正答キーをJSON出力
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] px-3 py-2 text-xs font-medium text-[#e6e9ef] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#4f8cff]" />
            JSONインポート
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportJson(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="pt-2 border-t border-[#262b36] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[#8b93a6]">
            保存済みPDFキャッシュ: <strong className="text-[#e6e9ef]">{cacheStats.count}件</strong>（
            {formatBytes(cacheStats.totalBytes)}）
          </div>

          {!confirmClear ? (
            <button
              type="button"
              disabled={cacheStats.count === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 px-3 py-1.5 text-xs text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              PDFキャッシュを削除
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">PDF本体のみ削除しますか？</span>
              <button
                type="button"
                onClick={() => void handleClearCache()}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
              >
                削除する
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-[#2d3342] px-2.5 py-1 text-xs text-[#8b93a6] cursor-pointer"
              >
                キャンセル
              </button>
            </div>
          )}
        </div>

        {syncMessage && (
          <p className="text-xs text-[#9bc0ff] bg-[#4f8cff]/10 border border-[#4f8cff]/30 rounded-lg px-3 py-2">
            {syncMessage}
          </p>
        )}
      </section>
    </div>
  );
};
