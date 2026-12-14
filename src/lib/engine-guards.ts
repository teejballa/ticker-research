// src/lib/engine-guards.ts
//
// Pure guards that decide whether an engine number is fit to show (or to hand
// to the analysis model) at all. Shared by engine-context.ts (the source) and
// EngineCalibrationPanel.tsx (the display, which also renders reports saved
// before these guards existed).
//
// Both guards exist because the panel was stating things the data could not
// support: a logistic model trained on 14 outcomes reported "100%, range
// [100%–100%]", and "Beats random? ✓ YES" was decided by a Brier difference
// in the 16th decimal place.

/**
 * A logistic epoch trained on fewer outcomes than this is withheld. With 6–12
 * features and a couple of dozen outcomes the fit separates the training set,
 * the forward pass saturates, and the propagated-variance interval collapses
 * to zero width — a figure that reads as certainty and carries no information
 * (ISL Ch. 4 on separation; CLAUDE.md load-bearing rule 4 on sparse cells).
 */
export const MIN_LOGISTIC_TRAIN_SAMPLE = 30;

/** Scores this close to 0 or 1 are treated as saturated. */
const SATURATION_EPS = 0.005;
/** A 95% interval narrower than this is treated as collapsed. */
const COLLAPSED_CI_WIDTH = 0.01;

export function isSaturated(score: number): boolean {
  return score <= SATURATION_EPS || score >= 1 - SATURATION_EPS;
}

export function isLogisticReportable(input: {
  score: number | null | undefined;
  ciLow?: number | null;
  ciHigh?: number | null;
  trainSample: number | null | undefined;
}): boolean {
  const { score, ciLow, ciHigh, trainSample } = input;
  if (score == null || !Number.isFinite(score)) return false;
  if ((trainSample ?? 0) < MIN_LOGISTIC_TRAIN_SAMPLE) return false;
  if (isSaturated(score)) return false;
  if (
    ciLow != null && ciHigh != null &&
    Number.isFinite(ciLow) && Number.isFinite(ciHigh) &&
    ciHigh - ciLow < COLLAPSED_CI_WIDTH
  ) {
    return false;
  }
  return true;
}

/**
 * The panel prints Brier scores to two decimals. A lead smaller than that
 * resolution cannot be told apart from no lead, so it is reported as a tie
 * rather than a win. (Lower Brier is better.)
 */
export const BRIER_TIE_TOLERANCE = 0.005;

export type BeatsRandomVerdict = 'yes' | 'no' | 'tie' | 'unknown';

export function beatsRandomVerdict(
  brierInSample: number | null | undefined,
  brierNull: number | null | undefined,
): BeatsRandomVerdict {
  if (
    brierInSample == null || brierNull == null ||
    !Number.isFinite(brierInSample) || !Number.isFinite(brierNull)
  ) {
    return 'unknown';
  }
  const lead = brierNull - brierInSample;
  if (Math.abs(lead) < BRIER_TIE_TOLERANCE) return 'tie';
  return lead > 0 ? 'yes' : 'no';
}
