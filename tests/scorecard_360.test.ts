import { describe, it, expect } from 'vitest';
import { computeCompositeAndRating } from '../src/modules/performance/scorecardService.js';

describe('360-Degree Non-Financial Scorecard & Matrix Engine', () => {
  const defaultWeights = { SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 };
  const defaultBands = [
    { minPct: 90, ratingCode: 6 },
    { minPct: 75, ratingCode: 5 },
    { minPct: 60, ratingCode: 4 },
    { minPct: 45, ratingCode: 3 },
    { minPct: 0, ratingCode: 2 },
  ];

  it('computes weighted composite score and maps to POL-NDA-07 Rating 6 for high performers', () => {
    const res = computeCompositeAndRating({
      formAScore: 28, // 28 / 30 = 93.33%
      formAMax: 30,
      matrixScaleMax: 5,
      directionAverages: {
        PEER: { avg: 4.6, count: 3 }, // 92%
        UPWARD: { avg: 4.5, count: 2 }, // 90%
        DOWNWARD: { avg: 4.8, count: 1 }, // 96%
      },
      directionWeights: defaultWeights,
      ratingBandMapping: defaultBands,
    });

    expect(res.compositePct).toBeGreaterThanOrEqual(90);
    expect(res.suggestedRatingCode).toBe(6);
  });

  it('automatically re-normalizes weights for flat / manager-less departments (no UPWARD or DOWNWARD raters)', () => {
    // Only SELF (weight 40) and PEER (weight 30) exist -> total active weight = 70
    // SELF = 24/30 (80%), PEER = 4.0/5 (80%) -> composite should be 80% -> Rating 5
    const res = computeCompositeAndRating({
      formAScore: 24,
      formAMax: 30,
      matrixScaleMax: 5,
      directionAverages: {
        PEER: { avg: 4.0, count: 3 },
        UPWARD: { avg: 0, count: 0 },
        DOWNWARD: { avg: 0, count: 0 },
      },
      directionWeights: defaultWeights,
      ratingBandMapping: defaultBands,
    });

    expect(res.compositePct).toBe(80);
    expect(res.suggestedRatingCode).toBe(5);
  });

  it('maps underperforming scores (<45%) to Rating 2 (Poor Performance / Mandatory PIP)', () => {
    const res = computeCompositeAndRating({
      formAScore: 12, // 40%
      formAMax: 30,
      matrixScaleMax: 5,
      directionAverages: {
        PEER: { avg: 2.0, count: 2 }, // 40%
      },
      directionWeights: defaultWeights,
      ratingBandMapping: defaultBands,
    });

    expect(res.compositePct).toBe(40);
    expect(res.suggestedRatingCode).toBe(2);
  });

  it('returns null when no Form A or Matrix scores have been submitted yet', () => {
    const res = computeCompositeAndRating({
      formAScore: null,
      formAMax: 30,
      matrixScaleMax: 5,
      directionAverages: {},
      directionWeights: defaultWeights,
      ratingBandMapping: defaultBands,
    });

    expect(res.compositePct).toBeNull();
    expect(res.suggestedRatingCode).toBeNull();
  });
});
