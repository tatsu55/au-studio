import Dexie, { type EntityTable } from 'dexie';
import {
  type AnswerKeyRecord,
  type AppSettings,
  type Choice,
  type DocKind,
  type PdfDocumentRecord,
  type PracticeSessionRecord,
  type QuestionIndexRecord,
  type SubjectCode,
  type SyncExportPayload,
  makeAnswerKeyId,
  makeDocId,
} from '../types/exam';

class AuStudioDatabase extends Dexie {
  documents!: EntityTable<PdfDocumentRecord, 'id'>;
  answerKeys!: EntityTable<AnswerKeyRecord, 'id'>;
  sessions!: EntityTable<PracticeSessionRecord, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  questionIndexes!: EntityTable<QuestionIndexRecord, 'id'>;

  constructor() {
    super('au-studio-db');
    this.version(1).stores({
      documents: 'id, year, subject, kind, [year+subject], uploadedAt',
      answerKeys: 'id, year, subject, updatedAt',
      sessions: 'id, year, subject, [year+subject], updatedAt, completedAt',
      settings: 'id',
    });
    this.version(2).stores({
      documents: 'id, year, subject, kind, [year+subject], uploadedAt',
      answerKeys: 'id, year, subject, updatedAt',
      sessions: 'id, year, subject, [year+subject], updatedAt, completedAt',
      settings: 'id',
      questionIndexes: 'id, year, subject, updatedAt',
    });
  }
}

export const db = new AuStudioDatabase();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'global',
  a1Exempt: false,
  pdfInvertDefault: false,
  customYears: [],
};

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('global');
  return existing ?? { ...DEFAULT_SETTINGS };
}

export async function updateSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current, ...patch, id: 'global' };
  await db.settings.put(next);
  return next;
}

export async function savePdfDocument(params: {
  year: string;
  subject: SubjectCode;
  kind: DocKind;
  fileName: string;
  fileSize: number;
  pageCount: number;
  data: Blob;
}): Promise<PdfDocumentRecord> {
  const record: PdfDocumentRecord = {
    id: makeDocId(params.year, params.subject, params.kind),
    ...params,
    uploadedAt: Date.now(),
  };
  await db.documents.put(record);
  return record;
}

export async function saveAnswerKey(params: {
  year: string;
  subject: 'A-1' | 'A-2';
  answers: Record<number, Choice>;
  source: 'extracted' | 'manual';
}): Promise<AnswerKeyRecord> {
  const record: AnswerKeyRecord = {
    id: makeAnswerKeyId(params.year, params.subject),
    year: params.year,
    subject: params.subject,
    answers: params.answers,
    source: params.source,
    updatedAt: Date.now(),
  };
  await db.answerKeys.put(record);
  return record;
}

export async function createOrLoadLatestSession(
  year: string,
  subject: SubjectCode,
  forceNew = false
): Promise<PracticeSessionRecord> {
  if (!forceNew) {
    const existing = await db.sessions
      .where('[year+subject]')
      .equals([year, subject])
      .reverse()
      .sortBy('updatedAt');
    if (existing.length > 0) {
      return existing[0];
    }
  }

  const now = Date.now();
  const session: PracticeSessionRecord = {
    id: `${year}__${subject}__${now}`,
    year,
    subject,
    startedAt: now,
    updatedAt: now,
    elapsedSeconds: 0,
    answers: {},
    flags: {},
    memos: {},
    b1Draft:
      subject === 'B-1'
        ? {
            selectedQuestions: [1, 2],
            structureMemo: '',
            responses: {},
          }
        : undefined,
    b2Draft:
      subject === 'B-2'
        ? {
            selectedQuestion: 1,
            outlineMemo: '',
            sectionA: '',
            sectionB: '',
            sectionC: '',
            targetA: 700,
            targetB: 1000,
            targetC: 900,
          }
        : undefined,
  };
  await db.sessions.put(session);
  return session;
}

export async function exportSyncData(): Promise<SyncExportPayload> {
  const [settings, answerKeys, sessions] = await Promise.all([
    getSettings(),
    db.answerKeys.toArray(),
    db.sessions.toArray(),
  ]);
  return {
    version: 1,
    exportedAt: Date.now(),
    settings,
    answerKeys,
    sessions,
  };
}

export async function importSyncData(payload: SyncExportPayload): Promise<{
  answerKeysCount: number;
  sessionsCount: number;
}> {
  if (!payload || payload.version !== 1) {
    throw new Error('対応していないバックアップ形式です');
  }
  await db.transaction('rw', [db.settings, db.answerKeys, db.sessions], async () => {
    if (payload.settings) {
      await db.settings.put({ ...DEFAULT_SETTINGS, ...payload.settings, id: 'global' });
    }
    if (Array.isArray(payload.answerKeys) && payload.answerKeys.length > 0) {
      await db.answerKeys.bulkPut(payload.answerKeys);
    }
    if (Array.isArray(payload.sessions) && payload.sessions.length > 0) {
      await db.sessions.bulkPut(payload.sessions);
    }
  });
  return {
    answerKeysCount: payload.answerKeys?.length ?? 0,
    sessionsCount: payload.sessions?.length ?? 0,
  };
}

export async function clearPdfCache(): Promise<number> {
  const count = await db.documents.count();
  await Promise.all([db.documents.clear(), db.questionIndexes.clear()]);
  return count;
}

export async function getPdfCacheStats(): Promise<{ count: number; totalBytes: number }> {
  const docs = await db.documents.toArray();
  const totalBytes = docs.reduce((sum, d) => sum + (d.fileSize || d.data?.size || 0), 0);
  return { count: docs.length, totalBytes };
}
