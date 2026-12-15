import { describe, expect, it } from 'vitest';
import {
  detectQuestionSlicesFromProfiles,
  type PageLineProfile,
} from './questionExtractor';

describe('detectQuestionSlicesFromProfiles', () => {
  it('detects multiple questions per page using left-margin protrusion', () => {
    const profile: PageLineProfile = {
      pageNumber: 3,
      sampleHeight: 400,
      totalInk: 1000,
      lines: [
        // Question 1 heading at x=0.115
        { yStart: 40, yEnd: 46, minLeft: 0.115 },
        { yStart: 50, yEnd: 56, minLeft: 0.162 },
        { yStart: 60, yEnd: 66, minLeft: 0.164 },
        { yStart: 75, yEnd: 81, minLeft: 0.165 },
        // Gap then Question 2 heading at x=0.118
        { yStart: 180, yEnd: 186, minLeft: 0.118 },
        { yStart: 190, yEnd: 196, minLeft: 0.161 },
        { yStart: 200, yEnd: 206, minLeft: 0.163 },
        { yStart: 240, yEnd: 246, minLeft: 0.162 },
      ],
    };

    const slices = detectQuestionSlicesFromProfiles([profile], 25);
    expect(slices).toHaveLength(2);
    expect(slices[0].questionNo).toBe(1);
    expect(slices[0].pageNumber).toBe(3);
    expect(slices[0].yStart).toBeLessThan(0.11);
    expect(slices[0].yEnd).toBeLessThan(0.45);
    expect(slices[1].questionNo).toBe(2);
    expect(slices[1].yStart).toBeGreaterThan(0.42);
    expect(slices[1].yEnd).toBeGreaterThan(0.60);
  });

  it('caps slices to expectedCount', () => {
    const pages: PageLineProfile[] = Array.from({ length: 4 }, (_, idx) => ({
      pageNumber: idx + 3,
      sampleHeight: 400,
      totalInk: 1000,
      lines: [
        { yStart: 40, yEnd: 46, minLeft: 0.115 },
        { yStart: 52, yEnd: 58, minLeft: 0.162 },
        { yStart: 200, yEnd: 206, minLeft: 0.116 },
        { yStart: 212, yEnd: 218, minLeft: 0.162 },
      ],
    }));

    const slices = detectQuestionSlicesFromProfiles(pages, 5);
    expect(slices).toHaveLength(5);
    expect(slices.map((s) => s.questionNo)).toEqual([1, 2, 3, 4, 5]);
  });
});
