import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  FolderOpen,
  KeyRound,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_YEARS,
  DOC_KIND_LABELS,
  SUBJECT_LIST,
  SUBJECT_SPECS,
  type Choice,
  type DocKind,
  type SubjectCode,
  sortYearsDesc,
} from '../types/exam';
import { classifyExamPdf, type ConfidenceLevel } from '../lib/classifier';
import { extractAnswerKey } from '../lib/answerKeyParser';
import { extractPdfText } from '../lib/pdfWorker';
import { saveAnswerKey, savePdfDocument } from '../db/database';

interface StagedPdfItem {
  id: string;
  file: File;
  pageCount: number;
  year: string;
  subject: SubjectCode | '';
  kind: DocKind | '';
  confidence: ConfidenceLevel;
  reasons: string[];
  extractedAnswers?: Record<number, Choice>;
  fullText: string;
}

interface BatchUploadHubProps {
  existingYears: string[];
  onSaved?: (count: number) => void;
}

export const BatchUploadHub: React.FC<BatchUploadHubProps> = ({
  existingYears,
  onSaved,
}) => {
  const [staged, setStaged] = useState<StagedPdfItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; fileName: string } | null>(
    null
  );
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const yearSuggestions = useMemo(
    () => sortYearsDesc([...DEFAULT_YEARS, ...existingYears, ...staged.map((s) => s.year).filter(Boolean)]),
    [existingYears, staged]
  );

  const processFiles = async (rawFiles: FileList | File[]) => {
    const pdfs = Array.from(rawFiles).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfs.length === 0) {
      setNotice('PDFファイルが見つかりませんでした。');
      return;
    }

    setNotice(null);
    const parsedItems: StagedPdfItem[] = [];

    for (let i = 0; i < pdfs.length; i++) {
      const file = pdfs[i];
      setProgress({ current: i + 1, total: pdfs.length, fileName: file.name });

      let pageCount = 0;
      let headText = '';
      let fullText = '';

      try {
        const extracted = await extractPdfText(file, { headPages: 2, maxFullPages: 6 });
        pageCount = extracted.pageCount;
        headText = extracted.headText;
        fullText = extracted.fullText;
      } catch {
        headText = '';
        fullText = '';
      }

      const cls = classifyExamPdf(file.name, headText);
      let extractedAnswers: Record<number, Choice> | undefined;

      if (cls.kind === 'answer' && (cls.subject === 'A-1' || cls.subject === 'A-2')) {
        const limit = SUBJECT_SPECS[cls.subject].questionCount;
        const keys = extractAnswerKey(fullText, limit);
        if (Object.keys(keys).length > 0) {
          extractedAnswers = keys;
        }
      }

      parsedItems.push({
        id: `${file.name}-${file.size}-${Date.now()}-${i}`,
        file,
        pageCount,
        year: cls.year ?? '',
        subject: cls.subject ?? '',
        kind: cls.kind ?? '',
        confidence: cls.confidence,
        reasons: cls.reasons,
        extractedAnswers,
        fullText,
      });
    }

    setProgress(null);
    setStaged((prev) => [...prev, ...parsedItems]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const updateItem = (id: string, patch: Partial<Pick<StagedPdfItem, 'year' | 'subject' | 'kind'>>) => {
    setStaged((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (next.kind === 'answer' && (next.subject === 'A-1' || next.subject === 'A-2')) {
          const limit = SUBJECT_SPECS[next.subject].questionCount;
          const keys = extractAnswerKey(next.fullText, limit);
          next.extractedAnswers = Object.keys(keys).length > 0 ? keys : undefined;
        } else {
          next.extractedAnswers = undefined;
        }
        const complete = Boolean(next.year.trim() && next.subject && next.kind);
        next.confidence = complete ? 'high' : 'low';
        next.reasons = complete ? [] : ['年度・科目・種別を指定してください'];
        return next;
      })
    );
  };

  const removeItem = (id: string) => {
    setStaged((prev) => prev.filter((item) => item.id !== id));
  };

  const grouped = useMemo(() => {
    const map = new Map<string, StagedPdfItem[]>();
    for (const item of staged) {
      const key = item.year.trim() || '未判定（年度を入力）';
      const arr = map.get(key) ?? [];
      arr.push(item);
      map.set(key, arr);
    }
    const entries = Array.from(map.entries());
    entries.sort(([a], [b]) => {
      if (a.startsWith('未判定')) return -1;
      if (b.startsWith('未判定')) return 1;
      return sortYearsDesc([a, b])[0] === a ? -1 : 1;
    });
    return entries;
  }, [staged]);

  const invalidCount = staged.filter((s) => !s.year.trim() || !s.subject || !s.kind).length;
  const warningCount = staged.filter((s) => s.confidence === 'low').length;

  const handleBulkSave = async () => {
    const valid = staged.filter((s) => s.year.trim() && s.subject && s.kind);
    if (valid.length === 0) return;

    setIsSaving(true);
    let keyCount = 0;

    try {
      for (const item of valid) {
        const year = item.year.trim();
        const subject = item.subject as SubjectCode;
        const kind = item.kind as DocKind;

        await savePdfDocument({
          year,
          subject,
          kind,
          fileName: item.file.name,
          fileSize: item.file.size,
          pageCount: item.pageCount,
          data: item.file,
        });

        if (
          kind === 'answer' &&
          (subject === 'A-1' || subject === 'A-2') &&
          item.extractedAnswers &&
          Object.keys(item.extractedAnswers).length > 0
        ) {
          await saveAnswerKey({
            year,
            subject,
            answers: item.extractedAnswers,
            source: 'extracted',
          });
          keyCount++;
        }
      }

      const savedIds = new Set(valid.map((v) => v.id));
      setStaged((prev) => prev.filter((s) => !savedIds.has(s.id)));
      setNotice(
        `${valid.length}件のPDFを保存しました${keyCount > 0 ? `（正答キー ${keyCount}科目自動抽出）` : ''}。`
      );
      onSaved?.(valid.length);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#262b36] bg-[#171a21] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-[#e6e9ef] flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#4f8cff]" />
            一括PDFアップロード＆自動振り分け
          </h2>
          <p className="text-xs text-[#8b93a6] mt-0.5">
            IPA公式過去問PDFをまとめて投入すると、本文とファイル名から年度・科目・種別とA-1/A-2正答キーを自動判定します。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] px-3 py-1.5 text-xs font-medium text-[#e6e9ef] transition-colors cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5 text-[#4f8cff]" />
            複数PDF選択
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e222b] hover:bg-[#262c38] border border-[#2d3342] px-3 py-1.5 text-xs font-medium text-[#e6e9ef] transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#4f8cff]" />
            フォルダ一括
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void processFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void processFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
          isDragging
            ? 'border-[#4f8cff] bg-[#4f8cff]/10'
            : 'border-[#2e3545] bg-[#12151b] hover:border-[#3d465c]'
        }`}
      >
        {progress ? (
          <div className="space-y-2 max-w-md mx-auto">
            <div className="flex items-center justify-center gap-2 text-xs text-[#e6e9ef]">
              <Loader2 className="w-4 h-4 animate-spin text-[#4f8cff]" />
              <span className="truncate">
                解析中 ({progress.current}/{progress.total}): {progress.fileName}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#222733] overflow-hidden">
              <div
                className="h-full bg-[#4f8cff] transition-all duration-200"
                style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#8b93a6]">
            ここに過去問PDF（問題・解答例・採点講評）をドラッグ＆ドロップ
          </p>
        )}
      </div>

      {notice && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#4f8cff]/10 border border-[#4f8cff]/30 px-3 py-2 text-xs text-[#b8d0ff]">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#4f8cff]" />
          <span>{notice}</span>
        </div>
      )}

      {staged.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-medium text-[#e6e9ef]">解析プレビュー: {staged.length}件</span>
              {warningCount > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  要確認 {warningCount}件
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStaged([])}
                className="rounded-lg border border-[#2d3342] px-2.5 py-1.5 text-xs text-[#8b93a6] hover:text-[#e6e9ef] cursor-pointer"
              >
                すべてクリア
              </button>
              <button
                type="button"
                disabled={isSaving || staged.length - invalidCount === 0}
                onClick={() => void handleBulkSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4f8cff] hover:bg-[#3d7bf0] disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                この内容で一括保存 ({staged.length - invalidCount}件)
              </button>
            </div>
          </div>

          <datalist id="au-year-options">
            {yearSuggestions.map((y) => (
              <option key={y} value={y} />
            ))}
          </datalist>

          <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
            {grouped.map(([groupYear, items]) => (
              <div
                key={groupYear}
                className="rounded-lg border border-[#262b36] bg-[#12151b] overflow-hidden"
              >
                <div className="px-3 py-1.5 bg-[#1a1e27] border-b border-[#262b36] text-xs font-semibold text-[#c5ccdb]">
                  {groupYear} ({items.length})
                </div>
                <div className="divide-y divide-[#20242f]">
                  {items.map((item) => {
                    const needsAttention =
                      item.confidence === 'low' || !item.year.trim() || !item.subject || !item.kind;
                    const answerCount = item.extractedAnswers
                      ? Object.keys(item.extractedAnswers).length
                      : 0;

                    return (
                      <div
                        key={item.id}
                        className={`p-2.5 flex flex-col lg:flex-row lg:items-center gap-2 ${
                          needsAttention ? 'bg-amber-500/10' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {needsAttention ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                            )}
                            <span className="text-xs font-medium text-[#e6e9ef] truncate">
                              {item.file.name}
                            </span>
                            {item.pageCount > 0 && (
                              <span className="text-[11px] text-[#8b93a6] shrink-0">
                                {item.pageCount}p
                              </span>
                            )}
                            {answerCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#4f8cff]/20 px-1.5 py-0.5 text-[10px] font-medium text-[#8ab4ff] shrink-0">
                                <KeyRound className="w-2.5 h-2.5" />
                                正答{answerCount}問
                              </span>
                            )}
                          </div>
                          {item.reasons.length > 0 && (
                            <p className="text-[11px] text-amber-300/90 mt-0.5 pl-5">
                              {item.reasons.join(' / ')}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pl-5 lg:pl-0">
                          <input
                            type="text"
                            list="au-year-options"
                            value={item.year}
                            placeholder="例: 令和7年度"
                            onChange={(e) => updateItem(item.id, { year: e.target.value })}
                            className="w-28 rounded bg-[#1b1f29] border border-[#2f3646] px-2 py-1 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                          />
                          <select
                            value={item.subject}
                            onChange={(e) =>
                              updateItem(item.id, { subject: e.target.value as SubjectCode | '' })
                            }
                            className="rounded bg-[#1b1f29] border border-[#2f3646] px-2 py-1 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                          >
                            <option value="">科目未定</option>
                            {SUBJECT_LIST.map((code) => (
                              <option key={code} value={code}>
                                {code} ({SUBJECT_SPECS[code].legacyLabel})
                              </option>
                            ))}
                          </select>
                          <select
                            value={item.kind}
                            onChange={(e) =>
                              updateItem(item.id, { kind: e.target.value as DocKind | '' })
                            }
                            className="rounded bg-[#1b1f29] border border-[#2f3646] px-2 py-1 text-xs text-[#e6e9ef] focus:outline-none focus:border-[#4f8cff]"
                          >
                            <option value="">種別未定</option>
                            {(['question', 'answer', 'commentary'] as DocKind[]).map((k) => (
                              <option key={k} value={k}>
                                {DOC_KIND_LABELS[k]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label="削除"
                            className="p-1 text-[#8b93a6] hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
