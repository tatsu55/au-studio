import type { Choice } from '../types/exam';

function normalize(raw: string): string {
  return raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ');
}

function isChoice(v: string): v is Choice {
  return v === 'ア' || v === 'イ' || v === 'ウ' || v === 'エ';
}

export function extractAnswerKey(
  rawText: string,
  maxQuestions: number
): Record<number, Choice> {
  const text = normalize(rawText);

  const explicitMatches: Record<number, Choice> = {};
  const explicitPattern = /問[ \t]*(\d{1,2})[ \t]*[:：.\)）]?[ \t]*([アイウエ])/g;
  for (const match of text.matchAll(explicitPattern)) {
    const q = Number(match[1]);
    const c = match[2];
    if (q >= 1 && q <= maxQuestions && isChoice(c)) {
      explicitMatches[q] = c;
    }
  }

  const pairMatches: Record<number, Choice> = {};
  const pairPattern = /(?:^|[ \t|｜])(\d{1,2})[ \t]*[:：.\)）]?[ \t]+([アイウエ])(?=$|[ \t|｜,、\r\n])/gm;
  for (const match of text.matchAll(pairPattern)) {
    const q = Number(match[1]);
    const c = match[2];
    if (q >= 1 && q <= maxQuestions && isChoice(c)) {
      pairMatches[q] = c;
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tableMatches: Record<number, Choice> = {};
  for (let i = 0; i < lines.length - 1; i++) {
    const nums = lines[i].match(/\b\d{1,2}\b/g)?.map(Number) ?? [];
    const choices = lines[i + 1].match(/[アイウエ]/g) ?? [];
    if (nums.length >= 3 && nums.length === choices.length) {
      for (let j = 0; j < nums.length; j++) {
        const q = nums[j];
        const c = choices[j];
        if (q >= 1 && q <= maxQuestions && isChoice(c)) {
          tableMatches[q] = c;
        }
      }
    }
  }

  const candidates = [explicitMatches, tableMatches, pairMatches];
  let best = candidates[0];
  for (const candidate of candidates) {
    if (Object.keys(candidate).length > Object.keys(best).length) {
      best = candidate;
    }
  }
  return best;
}
