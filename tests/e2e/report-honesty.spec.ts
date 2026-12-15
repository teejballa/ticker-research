// tests/e2e/report-honesty.spec.ts
//
// Regression spec for the Dec 2026 pre-demo health check. Each test loads a
// report fixture carrying the exact bad inputs seen on production and asserts
// the report no longer states something the data cannot support:
//
//   1. Community tier cards readable in BOTH themes (were dark-only zinc/white)
//   2. Bull/Bear chips sum to 100 ("40% / 61%" rounding) + "from 1 source"
//   3. Missing put/call shows "—", never "0.00 NEUTRAL"
//   4. Engine panel withholds a 14-example logistic "100%" and calls a
//      Brier tie a tie, not "✓ YES"
//   5. Source list never shows a link under a name that is not its publisher
//   6. Insider + institutional snapshots render when attached
//
// Fixture pattern follows smart-money-asymmetric.spec.ts: written to
// ~/.cipher/reports at run time (local mode), loaded via ?report=, removed
// afterwards. Run with the app in local mode:
//   DEPLOYMENT_MODE=local NEXT_PUBLIC_DEPLOYMENT_MODE=local npx playwright test tests/e2e/report-honesty.spec.ts --project=chromium

import { test, expect, type Page, type Locator } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const SCREENSHOT_DIR = 'test-results';
const FIXTURE = 'mock-aapl-report-honesty.json';
const REPORT_URL = `/research/AAPL?report=${FIXTURE}`;

const TIPRANKS = 'https://www.tipranks.com/news/apple-stock-upgraded';
const TIKR = 'https://www.tikr.com/blog/morgan-stanley-raises-its-apple-target';

const analysis = {
  ticker: 'AAPL',
  company_name: 'Apple Inc.',
  analyzed_at: '2026-12-10T18:17:41.144Z',
  security_type: 'equity',
  market_sentiment: 'neutral',
  sentiment_reasoning: 'Report-honesty fixture.',
  bullish_signals: [{ signal: 'Fixture bullish signal.', source_citation: 'Fixture' }],
  bearish_signals: [{ signal: 'Fixture bearish signal.', source_citation: 'Fixture' }],
  assessment: {
    buy_pct: 40, hold_pct: 45, sell_pct: 15,
    buy_rationale: 'Buy.', hold_rationale: 'Hold.', sell_rationale: 'Sell.',
  },
  confidence_level: 'Medium',
  confidence_explanation: 'Fixture.',
  executive_summary: 'Fixture summary.',
  investment_thesis: 'Fixture thesis.',
  key_risks: 'Fixture risk.',
  valuation_context: 'Fixture valuation.',
  catalyst_watch: [],
  // One mislabelled link, one duplicate link, one correct link.
  sources_used: [
    { name: 'Finnhub Supplementary', key_fact: 'Analyst upgrade noted.', url: TIPRANKS },
    { name: 'TIKR.com Dec 10 2026', key_fact: 'Morgan Stanley raises target.', url: TIKR },
    { name: 'TIKR blog', key_fact: 'Same article listed twice.', url: TIKR },
    { name: 'Yahoo Finance', key_fact: 'Quote and fundamentals.' },
  ],
  source_warnings: ['anthropic-search: credit balance is too low'],
  market_snapshot: {
    price: 248.96, percent_change_today: -0.0039,
    market_cap: 3659195744256, fifty_two_week_high: 288.62,
    fifty_two_week_low: 169.21, pe_ratio: 28.5, eps: 7.9, revenue: 435617005568,
  },
  // 39.5 / 60.5 is the pair that used to render as "40% / 61%".
  sentiment_intelligence: {
    stocktwits_bull_pct: 36, stocktwits_bear_pct: 64,
    stocktwits_message_count: 30, stocktwits_is_trending: false,
    put_call_ratio: null, put_call_interpretation: null,
    aggregated_bull_pct: 39.5, aggregated_bear_pct: 60.5,
    sentiment_source_count: 1,
    sentiment_components: [{ source: 'stocktwits', bullish_pct: 36, weight: 30, raw_mention_count: 30 }],
  },
  community_highlights: [
    { community_name: 'r/stocks', community_type: 'mainstream', audience: 'retail', sentiment: 'neutral', theme: 'earnings', engagement_signal: 'high', standout_quote: 'Fixture quote.', unique_to_community: [] },
    { community_name: 'r/investing', community_type: 'mainstream', audience: 'retail', sentiment: 'neutral', theme: 'valuation', engagement_signal: 'medium', standout_quote: 'Fixture quote.', unique_to_community: [] },
    { community_name: 'HackerNews', community_type: 'middle', audience: 'tech', sentiment: 'neutral', theme: 'hardware', engagement_signal: 'medium', standout_quote: 'Fixture quote.', unique_to_community: [] },
    { community_name: 'r/AAPL', community_type: 'niche', audience: 'holders', sentiment: 'bullish', theme: 'services', engagement_signal: 'low', standout_quote: 'Fixture quote.', unique_to_community: [] },
  ],
  community_analysis: 'Fixture community analysis.',
  // Values copied from the production report of 2026-12-10: a logistic fit on
  // 14 outcomes saturated at 1.0, and Brier scores equal to 15 decimals.
  engine_calibration: {
    cycle_count: 52, flow_pattern: 'simultaneous', cap_class: 'large_cap',
    trace_window_size: 4, posterior_mean: 0.413, ci_low: 0.147, ci_high: 0.679,
    sample_size: 243, effective_sample_size: 5.1, status: 'EXPLORATORY',
    brier_in_sample: 0.1851880401301289, brier_null: 0.1851880401301287,
    drift_z: 0.2, logistic_score: 1, logistic_ci_low: 1, logistic_ci_high: 1,
    logistic_sample_size: 14, logistic_ess: 0, combined_logistic_score: 1,
    predicted_at: '2026-12-10T18:15:31.611Z',
    engine_alignment: null, engine_disagreement: null, diffusion_sparkline: [],
    technical_pattern: 'consolidation', technical_posterior_mean: 0.44,
    technical_ci: [0.12, 0.76], technical_sample_size: 126, technical_ess: 356,
    technical_status: 'DEPRECATED', technical_alignment: null, technical_disagreement: null,
    insider_pattern: 'cluster_selling', insider_status: 'EXPLORATORY',
    insider_posterior_mean: 0.39, insider_ci: [0.21, 0.56], insider_sample_size: 68, insider_ess: 55,
    institutional_pattern: null, institutional_status: 'NO_DATA',
    institutional_posterior_mean: null, institutional_ci: null, institutional_sample_size: 0, institutional_ess: 0,
    agreement: 'unknown', primary_sector_etf: 'XLK', primary_sector_etf_is_current: false,
    spy_alpha_hit_rate: 0.51,
  },
  // Shape copied from the production report of 2026-12-14.
  technical_at_report: {
    rsi_14: 36.27, macd_line: -1.462, macd_signal: 0.7853, macd_histogram: -2.2473,
    sma_50: 345.95, sma_200: 309.3, atr_14: 7.479, avg_volume_20d: 42380012.8,
    volume_ratio: 1.0957, trend_regime: 'sideways', momentum_regime: 'neutral',
    cross_state: 'none', bar_count: 251, computed_at: '2026-12-10T18:17:41.668Z',
    data_source: 'yahoo', tech_pattern: 'consolidation',
  },
  // Shapes copied from a real SentimentSnapshot row (AAPL, 2026-12-12).
  insider_at_report: {
    insider_bucket: 'cluster_selling', distinct_buyers: 0, distinct_sellers: 3,
    net_buy_share_count: 0, net_sell_share_count: 259592,
    buy_value_usd: null, sell_value_usd: 73936962.1,
    has_ceo_buy: false, has_cfo_buy: false, has_director_buy: false, is_planned_10b5_1: false,
    filings_count: 9, earliest_filing_date: '2026-11-18', latest_filing_date: '2026-12-10',
    data_age_days: 2, computed_at: '2026-12-12T14:34:30.240Z', data_source: 'finnhub',
    insider_sentiment_mspr: -100,
  },
  institutional_at_report: {
    institutional_bucket: null, total_institutional_share: 4698556512,
    total_institutional_share_prev: 4655271645, net_share_change: 43284866,
    net_share_change_pct: 0.0093, fund_count_current: 7806, fund_count_prev: 7806,
    fund_count_delta: 0, top10_concentration_pct: 0.3233, top10_concentration_pct_prev: 0.3203,
    ticker_30d_return_pct: -4.57, spy_30d_return_pct: -6.85,
    report_date: '2026-09-30', filing_date: '2026-09-30', data_age_days: 73,
    computed_at: '2026-12-12T14:34:30.242Z', data_source: 'yahoo',
  },
};

const storedReport = {
  ticker: 'AAPL',
  company_name: 'Apple Inc.',
  analyzed_at: analysis.analyzed_at,
  market_sentiment: 'neutral',
  confidence_level: 'Medium',
  analysis,
};

async function loadReport(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(REPORT_URL);
  await page.addStyleTag({
    content: `*, *::before, *::after {
      animation-duration: 0s !important; animation-delay: 0s !important;
      transition-duration: 0s !important; transition-delay: 0s !important;
    }`,
  });
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-testid="sources-footer-list"]')).toBeVisible({ timeout: 60_000 });
}

/**
 * WCAG contrast ratio between an element's text colour and the colour actually
 * painted behind it. Colours are resolved through a canvas so oklch()/color()
 * values are handled, and translucent ancestors are composited outermost-in.
 */
async function contrastRatio(target: Locator): Promise<number> {
  return target.evaluate((el) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (css: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const over = (top: [number, number, number, number], base: [number, number, number]) =>
      [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])) as [number, number, number];

    const chain: Element[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
    let bg: [number, number, number] = [255, 255, 255];
    for (const n of chain) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) bg = over(c, bg);
    }
    const fg = over(rgba(getComputedStyle(el).color), bg);

    const lum = (c: [number, number, number]) => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  });
}

test.beforeAll(() => {
  const reportsDir = path.join(os.homedir(), '.cipher', 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  fs.writeFileSync(path.join(reportsDir, FIXTURE), JSON.stringify(storedReport));
});

test.afterAll(() => {
  const p = path.join(os.homedir(), '.cipher', 'reports', FIXTURE);
  if (fs.existsSync(p)) fs.unlinkSync(p);
});

test.describe('Report honesty — pre-demo regression', () => {
  test('community tier cards are readable in light and dark themes', async ({ page }) => {
    await loadReport(page);

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.classList.toggle('dark', t === 'dark'), theme);
      await page.waitForTimeout(100);

      for (const tier of ['mainstream', 'middle', 'niche']) {
        const card = page.locator(`[data-testid="community-tier-${tier}"]`);
        await expect(card).toBeVisible();
        const [label, count, desc] = [card.locator('div').nth(0), card.locator('div').nth(1), card.locator('div').nth(2)];
        // All three text rows must clear WCAG AA for normal text (4.5:1).
        expect(await contrastRatio(count), `${theme} ${tier} count`).toBeGreaterThanOrEqual(4.5);
        expect(await contrastRatio(desc), `${theme} ${tier} description`).toBeGreaterThanOrEqual(4.5);
        expect(await contrastRatio(label), `${theme} ${tier} label`).toBeGreaterThanOrEqual(4.5);
      }
      await expect(page.locator('[data-testid="community-tier-mainstream"]')).toContainText('2');
      await page.locator('[data-testid="community-tier-mainstream"]').scrollIntoViewIfNeeded();
      await page.locator('[data-testid="community-tier-middle"]').locator('..').screenshot({
        path: `${SCREENSHOT_DIR}/honesty-tier-cards-${theme}.png`,
      });
    }
  });

  test('bull/bear chips sum to 100 and missing put/call shows a dash', async ({ page }) => {
    await loadReport(page);

    const chips = page.locator('div.flex.gap-2', { has: page.getByText('P/C RATIO', { exact: true }) }).first();
    await expect(chips).toBeVisible();
    const bull = chips.locator('> div').nth(0);
    const bear = chips.locator('> div').nth(1);
    const pc = chips.locator('> div').nth(2);

    await expect(bull).toContainText('40%');
    await expect(bear).toContainText('60%');
    await expect(bear).not.toContainText('61%');
    await expect(bull).toContainText(/from 1 source/i);
    await expect(bull).not.toContainText(/1 sources/i);

    await expect(pc).toContainText('—');
    await expect(pc).not.toContainText('0.00');
    await expect(pc).not.toContainText(/neutral/i);

    await chips.scrollIntoViewIfNeeded();
    await chips.screenshot({ path: `${SCREENSHOT_DIR}/honesty-sentiment-chips.png` });
  });

  test('engine panel withholds an under-trained score and reports a Brier tie as a tie', async ({ page }) => {
    await loadReport(page);

    const panel = page.locator('[data-testid="engine-calibration-panel"]');
    await expect(panel).toBeVisible();
    // The panel ships collapsed; the metric cards live behind the disclosure.
    await panel.getByRole('button', { name: /How does the engine work/i }).click();
    await expect(panel).toContainText('Hide details');

    // Assert on the verdict that follows the card label: the explanatory
    // caption legitimately mentions "✓ YES" and "✗ NO" as possible outcomes.
    await expect(panel).toContainText(/Beats Random\?\s*≈ TIE/);
    await expect(panel).not.toContainText(/Beats Random\?\s*✓ YES/);
    await expect(panel).toContainText('no edge yet');
    await expect(panel).toContainText(/All-Signal Score\s*—\s*not enough data yet · 14 of 30 examples/);
    await expect(panel).not.toContainText(/(^|\D)0 examples/);
    await expect(panel).not.toContainText('100%');

    await panel.scrollIntoViewIfNeeded();
    await panel.screenshot({ path: `${SCREENSHOT_DIR}/honesty-engine-panel.png` });
  });

  test('source list never shows a link under the wrong publisher', async ({ page }) => {
    await loadReport(page);

    const footer = page.locator('[data-testid="sources-footer-list"]');
    const rows = footer.locator('li');
    await expect(rows).toHaveCount(4);

    const finnhubRow = rows.filter({ hasText: 'Finnhub Supplementary' });
    await expect(finnhubRow).toHaveCount(1);
    await expect(finnhubRow.locator('a')).toHaveCount(0);

    await expect(footer.locator(`a[href="${TIPRANKS}"]`)).toHaveCount(0);
    await expect(footer.locator(`a[href="${TIKR}"]`)).toHaveCount(1);
    await expect(rows.filter({ hasText: 'TIKR.com Dec 10 2026' }).locator('a')).toHaveCount(1);

    await expect(page.getByText('1 source failed to load during analysis')).toBeVisible();

    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: `${SCREENSHOT_DIR}/honesty-source-list.png` });
  });

  test('insider and institutional snapshots render when attached', async ({ page }) => {
    await loadReport(page);

    const section = page.locator('[data-testid="smart-money-intelligence"]');
    await expect(section).toBeVisible();
    const insider = section.locator('[data-testid="insider-activity-card"]');
    const institutional = section.locator('[data-testid="institutional-flow-card"]');
    await expect(insider).toBeVisible();
    await expect(institutional).toBeVisible();
    await expect(insider).toContainText('Distinct sellers');
    await expect(institutional).toContainText('7806');
    await expect(section).not.toContainText('No Form 4 data in this report');
    await expect(section).not.toContainText('No 13F data in this report');

    await section.scrollIntoViewIfNeeded();
    await section.screenshot({ path: `${SCREENSHOT_DIR}/honesty-smart-money.png` });
  });
});

test.describe('Report header and technical card', () => {
  test('timestamp names its time zone and the MA stack shows the spot price', async ({ page }) => {
    await loadReport(page);

    // analyzed_at is 18:17 UTC; the label must say so rather than imply local time.
    await expect(page.getByText('December 10, 2026 at 6:17 PM UTC')).toBeVisible();

    const card = page.locator('[data-testid="technical-signals-card"]');
    await expect(card).toBeVisible();
    await expect(card).toContainText('248.96');
    await expect(card).not.toContainText(/PRICE\s*—/);

    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${SCREENSHOT_DIR}/honesty-technical-card.png` });
  });
});

test.describe('Landing hero — no invented performance figures', () => {
  test('corner readouts describe the method, not made-up results', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const corners = page.locator('.hero-corner');
    await expect(corners).toHaveCount(4);
    const text = (await corners.allInnerTexts()).join(' | ');
    expect(text).not.toMatch(/58\.3|0\.196|8 412/);
    expect(text).toMatch(/Graded against/i);
    expect(text).toMatch(/3 to 90 days/i);

    // Each readout must sit inside the viewport (the new copy is longer).
    for (let i = 0; i < 4; i++) {
      const box = await corners.nth(i).boundingBox();
      expect(box, `corner ${i} has a box`).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(1440);
    }
    await page.screenshot({ path: `${SCREENSHOT_DIR}/honesty-landing-hero.png` });
  });
});
