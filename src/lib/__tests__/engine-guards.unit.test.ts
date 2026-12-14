import { describe, it, expect } from 'vitest';
import {
  isLogisticReportable,
  beatsRandomVerdict,
  MIN_LOGISTIC_TRAIN_SAMPLE,
} from '../engine-guards';

describe('isLogisticReportable', () => {
  it('withholds the saturated 14-outcome model seen in production', () => {
    expect(isLogisticReportable({ score: 1, ciLow: 1, ciHigh: 1, trainSample: 14 })).toBe(false);
  });

  it('withholds any model trained on too few outcomes, even with a sane score', () => {
    expect(
      isLogisticReportable({ score: 0.55, ciLow: 0.4, ciHigh: 0.7, trainSample: MIN_LOGISTIC_TRAIN_SAMPLE - 1 }),
    ).toBe(false);
  });

  it('withholds a saturated score regardless of sample size', () => {
    expect(isLogisticReportable({ score: 0.999, ciLow: 0.9, ciHigh: 1, trainSample: 500 })).toBe(false);
    expect(isLogisticReportable({ score: 0, ciLow: 0, ciHigh: 0.2, trainSample: 500 })).toBe(false);
  });

  it('withholds a collapsed interval', () => {
    expect(isLogisticReportable({ score: 0.6, ciLow: 0.6, ciHigh: 0.6, trainSample: 500 })).toBe(false);
  });

  it('withholds a missing or non-finite score', () => {
    expect(isLogisticReportable({ score: null, trainSample: 500 })).toBe(false);
    expect(isLogisticReportable({ score: NaN, trainSample: 500 })).toBe(false);
  });

  it('reports a well-trained, unsaturated model', () => {
    expect(isLogisticReportable({ score: 0.58, ciLow: 0.44, ciHigh: 0.71, trainSample: 120 })).toBe(true);
    // No interval supplied (the combined 12-d score) is still reportable.
    expect(isLogisticReportable({ score: 0.58, trainSample: 120 })).toBe(true);
  });
});

describe('beatsRandomVerdict', () => {
  it('calls the production case a tie, not a win', () => {
    // These differ only at the 16th decimal — the old `<` comparison said YES.
    expect(beatsRandomVerdict(0.1851880401301287, 0.1851880401301289)).toBe('tie');
    expect(beatsRandomVerdict(0.25, 0.25)).toBe('tie');
  });

  it('requires a lead visible at two decimals', () => {
    expect(beatsRandomVerdict(0.246, 0.25)).toBe('tie');
    expect(beatsRandomVerdict(0.21, 0.25)).toBe('yes');
    expect(beatsRandomVerdict(0.29, 0.25)).toBe('no');
  });

  it('returns unknown when either score is missing', () => {
    expect(beatsRandomVerdict(null, 0.25)).toBe('unknown');
    expect(beatsRandomVerdict(0.2, undefined)).toBe('unknown');
    expect(beatsRandomVerdict(NaN, 0.25)).toBe('unknown');
  });
});
