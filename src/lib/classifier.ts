import type { DocKind, SubjectCode } from '../types/exam';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ClassificationResult {
  year: string | null;
  subject: SubjectCode | null;
  kind: DocKind | null;
  confidence: ConfidenceLevel;
  reasons: string[];
}

function toHalfWidth(input: string): string {
  return input
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[－ー―‐]/g, '-')
    .replace(/　/g, ' ');
}

function westernToJapaneseYear(western: number): string | null {
  if (western >= 2019 && western <= 2040) {
    const r = western - 2018;
    return r === 1 ? '令和元年度' : `令和${r}年度`;
  }
  if (western >= 1989 && western <= 2018) {
    const h = western - 1988;
    return `平成${h}年度`;
  }
  return null;
}

function detectYearFromText(raw: string): string | null {
  const text = toHalfWidth(raw);

  const reiwa = text.match(/令和\s*(元|\d{1,2})\s*年(?:度)?/);
  if (reiwa) {
    const n = reiwa[1] === '元' || Number(reiwa[1]) === 1 ? '元' : String(Number(reiwa[1]));
    return `令和${n}年度`;
  }

  const heisei = text.match(/平成\s*(\d{1,2})\s*年(?:度)?/);
  if (heisei) {
    const n = Number(heisei[1]);
    if (n >= 1 && n <= 31) {
      return `平成${n}年度`;
    }
  }

  const westernNendo = text.match(/(20[0-3]\d)\s*年(?:度)?/);
  if (westernNendo) {
    return westernToJapaneseYear(Number(westernNendo[1]));
  }

  return null;
}

function detectYearFromFileName(fileName: string): string | null {
  const name = toHalfWidth(fileName).toLowerCase();

  const fromJa = detectYearFromText(fileName);
  if (fromJa) return fromJa;

  const ipaReiwa = name.match(/(?:20\d{2})?r0?(\d{1,2})[ha_.-]/);
  if (ipaReiwa) {
    const n = Number(ipaReiwa[1]);
    if (n >= 1 && n <= 30) {
      return n === 1 ? '令和元年度' : `令和${n}年度`;
    }
  }

  const ipaHeisei = name.match(/(?:20\d{2})?h0?(\d{1,2})[ha_.-]/);
  if (ipaHeisei) {
    const n = Number(ipaHeisei[1]);
    if (n >= 1 && n <= 31) {
      return `平成${n}年度`;
    }
  }

  const plainWestern = name.match(/(20[0-3]\d)/);
  if (plainWestern) {
    return westernToJapaneseYear(Number(plainWestern[1]));
  }

  return null;
}

function detectSubjectFromText(raw: string): SubjectCode | null {
  const text = toHalfWidth(raw);

  if (/科目\s*A\s*-?\s*1\b/i.test(text) || /午前\s*(?:Ⅰ|I(?!I)|1(?!\d))/.test(text)) {
    return 'A-1';
  }
  if (/科目\s*A\s*-?\s*2\b/i.test(text) || /午前\s*(?:Ⅱ|II|2(?!\d))/.test(text)) {
    return 'A-2';
  }
  if (/科目\s*B\s*-?\s*1\b/i.test(text) || /午後\s*(?:Ⅰ|I(?!I)|1(?!\d))/.test(text)) {
    return 'B-1';
  }
  if (/科目\s*B\s*-?\s*2\b/i.test(text) || /午後\s*(?:Ⅱ|II|2(?!\d))/.test(text)) {
    return 'B-2';
  }
  return null;
}

function detectSubjectFromFileName(fileName: string): SubjectCode | null {
  const fromJa = detectSubjectFromText(fileName);
  if (fromJa) return fromJa;

  const name = toHalfWidth(fileName).toLowerCase();
  if (/(?:^|[_\-.])(?:am1|am-1|a1|a-1)(?:[_\-.]|$)/.test(name)) return 'A-1';
  if (/(?:^|[_\-.])(?:am2|am-2|a2|a-2)(?:[_\-.]|$)/.test(name)) return 'A-2';
  if (/(?:^|[_\-.])(?:pm1|pm-1|p1|b1|b-1)(?:[_\-.]|$)/.test(name)) return 'B-1';
  if (/(?:^|[_\-.])(?:pm2|pm-2|p2|b2|b-2)(?:[_\-.]|$)/.test(name)) return 'B-2';
  return null;
}

function detectKindFromText(raw: string): DocKind | null {
  const text = toHalfWidth(raw);

  if (/採点講評/.test(text)) {
    return 'commentary';
  }
  if (/解答例|正解一覧|正解表|出題趣旨/.test(text) || (/問\s*1\s*[アイウエ]/.test(text) && !/問題冊子/.test(text))) {
    return 'answer';
  }
  if (/問題冊子|注意事項|試験時間|次の記述のうち/.test(text)) {
    return 'question';
  }
  return null;
}

function detectKindFromFileName(fileName: string): DocKind | null {
  const name = toHalfWidth(fileName).toLowerCase();
  if (/講評|cmnt|comment|kouhyou/.test(name)) return 'commentary';
  if (/解答|正解|kaitou|(?:^|[_\-.])ans(?:[_\-.]|$)/.test(name)) return 'answer';
  if (/問題|mondai|(?:^|[_\-.])qs(?:[_\-.]|$)/.test(name)) return 'question';
  return null;
}

export function classifyExamPdf(fileName: string, bodyText: string): ClassificationResult {
  const reasons: string[] = [];

  const fnYear = detectYearFromFileName(fileName);
  const txtYear = detectYearFromText(bodyText);
  const year = txtYear ?? fnYear;

  const fnSubject = detectSubjectFromFileName(fileName);
  const txtSubject = detectSubjectFromText(bodyText);
  const subject = txtSubject ?? fnSubject;

  const fnKind = detectKindFromFileName(fileName);
  const txtKind = detectKindFromText(bodyText);
  const kind = txtKind ?? fnKind;

  let conflict = false;
  if (fnYear && txtYear && fnYear !== txtYear) {
    conflict = true;
    reasons.push(`年度がファイル名(${fnYear})と本文(${txtYear})で不一致`);
  }
  if (fnSubject && txtSubject && fnSubject !== txtSubject) {
    conflict = true;
    reasons.push(`科目がファイル名(${fnSubject})と本文(${txtSubject})で不一致`);
  }
  if (fnKind && txtKind && fnKind !== txtKind) {
    conflict = true;
    reasons.push(`種別がファイル名(${fnKind})と本文(${txtKind})で不一致`);
  }

  if (!year) reasons.push('年度を自動判定できませんでした');
  if (!subject) reasons.push('科目を自動判定できませんでした');
  if (!kind) reasons.push('種別を自動判定できませんでした');

  let confidence: ConfidenceLevel = 'high';
  if (!year || !subject || !kind || conflict) {
    confidence = 'low';
  } else if (!(fnYear && txtYear) || !(fnSubject && txtSubject) || !(fnKind && txtKind)) {
    confidence = 'medium';
  }

  return { year, subject, kind, confidence, reasons };
}
