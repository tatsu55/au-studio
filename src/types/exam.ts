export type SubjectCode = 'A-1' | 'A-2' | 'B-1' | 'B-2';

export type DocKind = 'question' | 'answer' | 'commentary';

export type Choice = 'ア' | 'イ' | 'ウ' | 'エ';

export const CHOICES: Choice[] = ['ア', 'イ', 'ウ', 'エ'];

export interface SubjectSpec {
  code: SubjectCode;
  label: string;
  legacyLabel: string;
  format: 'objective' | 'descriptive' | 'essay';
  questionCount: number;
  selectCount?: number;
  durationMinutes: number;
  exemptible?: boolean;
}

export const SUBJECT_SPECS: Record<SubjectCode, SubjectSpec> = {
  'A-1': {
    code: 'A-1',
    label: '科目A-1',
    legacyLabel: '旧・午前Ⅰ',
    format: 'objective',
    questionCount: 30,
    durationMinutes: 50,
    exemptible: true,
  },
  'A-2': {
    code: 'A-2',
    label: '科目A-2',
    legacyLabel: '旧・午前Ⅱ',
    format: 'objective',
    questionCount: 25,
    durationMinutes: 40,
  },
  'B-1': {
    code: 'B-1',
    label: '科目B-1',
    legacyLabel: '旧・午後Ⅰ',
    format: 'descriptive',
    questionCount: 3,
    selectCount: 2,
    durationMinutes: 90,
  },
  'B-2': {
    code: 'B-2',
    label: '科目B-2',
    legacyLabel: '旧・午後Ⅱ',
    format: 'essay',
    questionCount: 2,
    selectCount: 1,
    durationMinutes: 120,
  },
};

export const SUBJECT_LIST: SubjectCode[] = ['A-1', 'A-2', 'B-1', 'B-2'];

export const DOC_KIND_LABELS: Record<DocKind, string> = {
  question: '問題',
  answer: '解答例',
  commentary: '採点講評',
};

export const DEFAULT_YEARS: string[] = [
  '令和8年度',
  '令和7年度',
  '令和6年度',
  '令和5年度',
  '令和4年度',
  '令和3年度',
  '令和2年度',
  '令和元年度',
];

export const IPA_PAST_EXAMS_URL =
  'https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html';

export interface PdfDocumentRecord {
  id: string;
  year: string;
  subject: SubjectCode;
  kind: DocKind;
  fileName: string;
  fileSize: number;
  pageCount: number;
  data: Blob;
  uploadedAt: number;
}

export interface QuestionSlice {
  questionNo: number;
  pageNumber: number;
  yStart: number;
  yEnd: number;
}

export interface QuestionIndexRecord {
  id: string;
  year: string;
  subject: 'A-1' | 'A-2';
  docUploadedAt: number;
  slices: QuestionSlice[];
  updatedAt: number;
}

export interface AnswerKeyRecord {
  id: string;
  year: string;
  subject: 'A-1' | 'A-2';
  answers: Record<number, Choice>;
  source: 'extracted' | 'manual';
  updatedAt: number;
}

export interface B1Draft {
  selectedQuestions: number[];
  structureMemo: string;
  responses: Record<string, string>;
}

export interface B2Draft {
  selectedQuestion: number;
  outlineMemo: string;
  sectionA: string;
  sectionB: string;
  sectionC: string;
  targetA: number;
  targetB: number;
  targetC: number;
}

export interface PracticeSessionRecord {
  id: string;
  year: string;
  subject: SubjectCode;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  elapsedSeconds: number;
  answers: Record<number, Choice>;
  flags: Record<number, boolean>;
  memos: Record<number, string>;
  score?: number;
  totalQuestions?: number;
  b1Draft?: B1Draft;
  b2Draft?: B2Draft;
}

export interface AppSettings {
  id: 'global';
  a1Exempt: boolean;
  pdfInvertDefault: boolean;
  customYears: string[];
}

export interface SyncExportPayload {
  version: 1;
  exportedAt: number;
  settings: AppSettings;
  answerKeys: AnswerKeyRecord[];
  sessions: PracticeSessionRecord[];
}

export function makeDocId(year: string, subject: SubjectCode, kind: DocKind): string {
  return `${year}__${subject}__${kind}`;
}

export function makeAnswerKeyId(year: string, subject: 'A-1' | 'A-2'): string {
  return `${year}__${subject}`;
}

export function yearToSortKey(year: string): number {
  const reiwa = year.match(/^令和(元|\d+)年度/);
  if (reiwa) {
    const n = reiwa[1] === '元' ? 1 : parseInt(reiwa[1], 10);
    return 2018 + n;
  }
  const heisei = year.match(/^平成(\d+)年度/);
  if (heisei) {
    return 1988 + parseInt(heisei[1], 10);
  }
  const western = year.match(/(\d{4})/);
  if (western) {
    return parseInt(western[1], 10);
  }
  return 0;
}

export function sortYearsDesc(years: Iterable<string>): string[] {
  const unique = Array.from(new Set(years));
  return unique.sort((a, b) => {
    const diff = yearToSortKey(b) - yearToSortKey(a);
    return diff !== 0 ? diff : b.localeCompare(a, 'ja');
  });
}
