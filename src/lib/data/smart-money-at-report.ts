// src/lib/data/smart-money-at-report.ts
//
// Resolves the insider (Form 4) and institutional (13F) snapshots shown in a
// report's "Institutional & Insider Activity" section.
//
// Until this existed the analysis route never attached either snapshot, so the
// section rendered its "No recent filings" empty state on every report — even
// for tickers where the scan had just recorded real filings.
//
// Resolution order mirrors engine-context.ts (§ Phase 17-04) so the section
// shows the same filings the Engine Calibration panel reasoned over:
//   1. the most recent SentimentSnapshot for the ticker, if recent enough
//   2. a live fetch (Finnhub/Yahoo → EDGAR), bounded by a timeout
//   3. null → the section's "nothing filed" empty state, which is then true
//
// @knowable_at  Form 4s are public within 2 business days of the trade; 13Fs
// within 45 days of quarter end. Each snapshot carries its own filing dates
// and `computed_at`; nothing here looks past `asOf`.

import type { InsiderSnapshot, InstitutionalSnapshot } from '@/lib/types';
import { fetchInsiderData } from './insider';
import { fetchInstitutionalData } from './institutional';

/** A stored snapshot older than this is refreshed live instead of reused. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 86_400_000;
/** Ceiling on the live fallback so a slow filing API cannot stall a report. */
export const LIVE_FETCH_TIMEOUT_MS = 8_000;

export interface SmartMoneyAtReport {
  insider: InsiderSnapshot | null;
  institutional: InstitutionalSnapshot | null;
}

function asInsider(raw: unknown): InsiderSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const snap = raw as Partial<InsiderSnapshot>;
  // filings_count === 0 means the window was checked and was empty: that is
  // the empty state, not a card full of zeros.
  if (typeof snap.filings_count !== 'number' || snap.filings_count <= 0) return null;
  return snap as InsiderSnapshot;
}

function asInstitutional(raw: unknown): InstitutionalSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const snap = raw as Partial<InstitutionalSnapshot>;
  if (typeof snap.fund_count_current !== 'number' || typeof snap.filing_date !== 'string') return null;
  return snap as InstitutionalSnapshot;
}

async function withTimeout<T>(work: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work.catch(() => null), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function resolveSmartMoneyAtReport(
  ticker: string,
  asOf: Date = new Date(),
): Promise<SmartMoneyAtReport> {
  const upper = ticker.toUpperCase();
  let insider: InsiderSnapshot | null = null;
  let institutional: InstitutionalSnapshot | null = null;

  try {
    const { prisma } = await import('@/lib/db');
    const snap = await prisma.sentimentSnapshot.findFirst({
      where: {
        ticker: upper,
        scanned_at: { lte: asOf, gte: new Date(asOf.getTime() - SNAPSHOT_MAX_AGE_MS) },
      },
      orderBy: { scanned_at: 'desc' },
      select: { insider_data: true, institutional_data: true },
    });
    insider = asInsider(snap?.insider_data);
    institutional = asInstitutional(snap?.institutional_data);
  } catch {
    // No database (local mode) or a transient error — fall through to live.
  }

  const [liveInsider, liveInstitutional] = await Promise.all([
    insider ? null : withTimeout(fetchInsiderData(upper, asOf), LIVE_FETCH_TIMEOUT_MS),
    institutional ? null : withTimeout(fetchInstitutionalData(upper, asOf), LIVE_FETCH_TIMEOUT_MS),
  ]);

  return {
    insider: insider ?? asInsider(liveInsider),
    institutional: institutional ?? asInstitutional(liveInstitutional),
  };
}
