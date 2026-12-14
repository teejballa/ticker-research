// Unit tests for resolveSmartMoneyAtReport — the snapshots behind a report's
// "Institutional & Insider Activity" section.

import { describe, it, expect, beforeEach, vi } from 'vitest';

const findFirst = vi.fn();
vi.mock('@/lib/db', () => ({ prisma: { sentimentSnapshot: { findFirst } } }));

const fetchInsiderData = vi.fn();
const fetchInstitutionalData = vi.fn();
vi.mock('../insider', () => ({ fetchInsiderData: (...a: unknown[]) => fetchInsiderData(...a) }));
vi.mock('../institutional', () => ({
  fetchInstitutionalData: (...a: unknown[]) => fetchInstitutionalData(...a),
}));

import { resolveSmartMoneyAtReport, SNAPSHOT_MAX_AGE_MS } from '../smart-money-at-report';

const INSIDER = { insider_bucket: 'cluster_selling', filings_count: 9, distinct_sellers: 3 };
const INSTITUTIONAL = { institutional_bucket: null, fund_count_current: 7806, filing_date: '2026-09-30' };
const AS_OF = new Date('2026-12-14T12:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  fetchInsiderData.mockResolvedValue(null);
  fetchInstitutionalData.mockResolvedValue(null);
});

describe('resolveSmartMoneyAtReport', () => {
  it('reuses the most recent stored snapshot without a live fetch', async () => {
    findFirst.mockResolvedValue({ insider_data: INSIDER, institutional_data: INSTITUTIONAL });

    const out = await resolveSmartMoneyAtReport('aapl', AS_OF);

    expect(out).toEqual({ insider: INSIDER, institutional: INSTITUTIONAL });
    expect(fetchInsiderData).not.toHaveBeenCalled();
    expect(fetchInstitutionalData).not.toHaveBeenCalled();
    const where = findFirst.mock.calls[0][0].where;
    expect(where.ticker).toBe('AAPL');
    expect(where.scanned_at.lte).toEqual(AS_OF);
    expect(where.scanned_at.gte).toEqual(new Date(AS_OF.getTime() - SNAPSHOT_MAX_AGE_MS));
  });

  it('live-fetches only the half the stored snapshot is missing', async () => {
    findFirst.mockResolvedValue({ insider_data: INSIDER, institutional_data: null });
    fetchInstitutionalData.mockResolvedValue(INSTITUTIONAL);

    const out = await resolveSmartMoneyAtReport('AAPL', AS_OF);

    expect(out).toEqual({ insider: INSIDER, institutional: INSTITUTIONAL });
    expect(fetchInsiderData).not.toHaveBeenCalled();
    expect(fetchInstitutionalData).toHaveBeenCalledWith('AAPL', AS_OF);
  });

  it('falls back to live fetches when there is no recent snapshot', async () => {
    findFirst.mockResolvedValue(null);
    fetchInsiderData.mockResolvedValue(INSIDER);

    const out = await resolveSmartMoneyAtReport('NEWCO', AS_OF);

    expect(out).toEqual({ insider: INSIDER, institutional: null });
  });

  it('falls back to live fetches when the database is unavailable', async () => {
    findFirst.mockRejectedValue(new Error('no DATABASE_URL'));
    fetchInsiderData.mockResolvedValue(INSIDER);
    fetchInstitutionalData.mockResolvedValue(INSTITUTIONAL);

    const out = await resolveSmartMoneyAtReport('AAPL', AS_OF);

    expect(out).toEqual({ insider: INSIDER, institutional: INSTITUTIONAL });
  });

  it('treats an empty filing window as no data, not a card of zeros', async () => {
    findFirst.mockResolvedValue({
      insider_data: { ...INSIDER, filings_count: 0 },
      institutional_data: INSTITUTIONAL,
    });
    fetchInsiderData.mockResolvedValue({ ...INSIDER, filings_count: 0 });

    const out = await resolveSmartMoneyAtReport('AAPL', AS_OF);

    expect(out.insider).toBeNull();
    expect(out.institutional).toEqual(INSTITUTIONAL);
  });

  it('returns nulls rather than throwing when a live fetch rejects', async () => {
    findFirst.mockResolvedValue(null);
    fetchInsiderData.mockRejectedValue(new Error('finnhub 429'));
    fetchInstitutionalData.mockRejectedValue(new Error('yahoo down'));

    await expect(resolveSmartMoneyAtReport('AAPL', AS_OF)).resolves.toEqual({
      insider: null,
      institutional: null,
    });
  });
});
