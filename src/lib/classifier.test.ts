import { describe, expect, it } from 'vitest';
import { classifyExamPdf } from './classifier';
import { extractAnswerKey } from './answerKeyParser';
import { sortYearsDesc } from '../types/exam';

describe('classifyExamPdf', () => {
  it('classifies standard IPA A-2 question PDF with high confidence', () => {
    const res = classifyExamPdf(
      '2025r07a_au_am2_qs.pdf',
      '令和7年度 秋期 システム監査技術者試験 午前Ⅱ 問題冊子 注意事項'
    );
    expect(res.year).toBe('令和7年度');
    expect(res.subject).toBe('A-2');
    expect(res.kind).toBe('question');
    expect(res.confidence).toBe('high');
  });

  it('classifies A-1 answer PDF with legacy label variation', () => {
    const res = classifyExamPdf(
      '2024r06a_koudo_am1_ans.pdf',
      '令和６年度 高度試験 午前Ⅰ 解答例 問1 ア 問2 イ'
    );
    expect(res.year).toBe('令和6年度');
    expect(res.subject).toBe('A-1');
    expect(res.kind).toBe('answer');
    expect(res.confidence).toBe('high');
  });

  it('classifies B-1 commentary PDF from Heisei era', () => {
    const res = classifyExamPdf(
      '2018h30h_au_pm1_cmnt.pdf',
      '平成30年度 春期 システム監査技術者試験 午後Ⅰ 採点講評'
    );
    expect(res.year).toBe('平成30年度');
    expect(res.subject).toBe('B-1');
    expect(res.kind).toBe('commentary');
    expect(res.confidence).toBe('high');
  });

  it('supports new CBT subject notation (科目B-2)', () => {
    const res = classifyExamPdf(
      '2026r08a_au_b2_qs.pdf',
      '令和8年度 後期 システム監査技術者試験 科目B-2 問題冊子'
    );
    expect(res.year).toBe('令和8年度');
    expect(res.subject).toBe('B-2');
    expect(res.kind).toBe('question');
    expect(res.confidence).toBe('high');
  });

  it('flags low confidence when filename and body conflict', () => {
    const res = classifyExamPdf(
      '2024r06a_au_pm1_qs.pdf',
      '令和7年度 システム監査技術者試験 午後Ⅰ 問題冊子'
    );
    expect(res.year).toBe('令和7年度');
    expect(res.confidence).toBe('low');
    expect(res.reasons.length).toBeGreaterThan(0);
  });

  it('flags low confidence when metadata is missing', () => {
    const res = classifyExamPdf('scan_001.pdf', 'システム監査の一般資料');
    expect(res.year).toBeNull();
    expect(res.subject).toBeNull();
    expect(res.kind).toBeNull();
    expect(res.confidence).toBe('low');
  });
});

describe('extractAnswerKey', () => {
  it('extracts 問N ア format including full-width digits', () => {
    const text = '問１ ア 問2 イ 問3 ウ 問4 エ 問5 ア 問25 ウ';
    const keys = extractAnswerKey(text, 25);
    expect(keys[1]).toBe('ア');
    expect(keys[2]).toBe('イ');
    expect(keys[3]).toBe('ウ');
    expect(keys[4]).toBe('エ');
    expect(keys[5]).toBe('ア');
    expect(keys[25]).toBe('ウ');
  });

  it('extracts tabular IPA answer list format', () => {
    const text = [
      'システム監査技術者試験 午前Ⅱ 正解',
      '1 2 3 4 5',
      'ア イ ウ エ ア',
      '6 7 8 9 10',
      'イ ウ エ ア イ',
    ].join('\n');
    const keys = extractAnswerKey(text, 25);
    expect(keys[1]).toBe('ア');
    expect(keys[5]).toBe('ア');
    expect(keys[6]).toBe('イ');
    expect(keys[10]).toBe('イ');
  });

  it('ignores question numbers exceeding subject limit', () => {
    const text = '問1 ア 問2 イ 問3 ウ 問4 エ 問25 ア 問26 イ 問30 ウ';
    const keys = extractAnswerKey(text, 25);
    expect(keys[25]).toBe('ア');
    expect(keys[26]).toBeUndefined();
    expect(keys[30]).toBeUndefined();
  });
});

describe('sortYearsDesc', () => {
  it('sorts Reiwa and Heisei years descending', () => {
    const sorted = sortYearsDesc(['平成30年度', '令和7年度', '令和元年度', '令和8年度', '令和2年度']);
    expect(sorted).toEqual(['令和8年度', '令和7年度', '令和2年度', '令和元年度', '平成30年度']);
  });
});
