// Unit tests for reconcileSources — the guard that keeps a report's source
// links attached to the publisher they actually belong to.

import { describe, it, expect } from 'vitest';
import {
  reconcileSources,
  nameMatchesHost,
  normalizeUrl,
  hostLabel,
  extractUrls,
} from '../source-reconcile';

const TIPRANKS = 'https://www.tipranks.com/news/apple-stock-upgraded';
const TIKR = 'https://www.tikr.com/blog/morgan-stanley-raises-its-apple-target-to-373';

describe('normalizeUrl / hostLabel', () => {
  it('ignores www, trailing slash and hash', () => {
    expect(normalizeUrl('https://www.CNBC.com/2026/11/13/story/#top')).toBe('cnbc.com/2026/11/13/story');
    expect(normalizeUrl('https://cnbc.com/2026/11/13/story')).toBe('cnbc.com/2026/11/13/story');
  });

  it('rejects non-http and malformed input', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
  });

  it('reduces a hostname to its publisher label', () => {
    expect(hostLabel('https://finance.yahoo.com/quote/AAPL')).toBe('yahoo');
    expect(hostLabel('https://www.bbc.co.uk/news')).toBe('bbc');
    expect(hostLabel('https://news.ycombinator.com/item?id=1')).toBe('ycombinator');
  });
});

describe('nameMatchesHost', () => {
  it.each([
    ['TIKR.com Dec 10 2026', TIKR],
    ['CNBC Nov 13 2026', 'https://www.cnbc.com/2026/11/13/x.html'],
    ['US News Pulse Dec 09 2026', 'https://usnewspulse.com/technology/apple'],
    ['MacRumors Dec 08 2026 via HackerNews', 'https://www.macrumors.com/2026/12/08/apple/'],
    ['SEC 10-K filing', 'https://www.sec.gov'],
    ['Apple 10-K', 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000123.htm'],
    ['The Motley Fool', 'https://www.fool.com/investing/2026/12/01/apple/'],
    ['Wall Street Journal', 'https://www.wsj.com/articles/apple-1'],
    ['Yahoo Finance', 'https://finance.yahoo.com/news/apple-1.html'],
    ['HackerNews Community', 'https://news.ycombinator.com/item?id=42'],
    ['r/stocks', 'https://www.reddit.com/r/stocks/comments/abc/'],
    ['Finnhub market data', 'https://finnhub.io'],
  ])('%s owns %s', (name, url) => {
    expect(nameMatchesHost(name, url)).toBe(true);
  });

  it.each([
    ['Finnhub Supplementary', TIPRANKS],
    ['Polygon News', 'https://www.cnbc.com/2026/11/13/x.html'],
    ['Insecure Markets Daily', 'https://www.sec.gov/Archives/x.htm'],
    ['Software Weekly', 'https://www.ft.com/content/abc'],
  ])('%s does not own %s', (name, url) => {
    expect(nameMatchesHost(name, url)).toBe(false);
  });
});

describe('reconcileSources', () => {
  it('leaves already-consistent sources untouched', () => {
    const sources = [
      { name: 'TIKR.com Dec 10 2026', key_fact: 'MS raises target to $373', url: TIKR },
      { name: 'Yahoo Finance', key_fact: 'Quote + fundamentals.' },
    ];
    expect(reconcileSources(sources, { knownUrls: [TIKR] })).toEqual(sources);
  });

  it('drops a link whose host does not belong to the row name', () => {
    const out = reconcileSources([
      { name: 'Finnhub Supplementary', key_fact: 'Analyst upgrade noted.', url: TIPRANKS },
    ]);
    expect(out).toEqual([{ name: 'Finnhub Supplementary', key_fact: 'Analyst upgrade noted.' }]);
    expect('url' in out[0]).toBe(false);
  });

  it('re-lists a detached retrieved article under its real publisher and headline', () => {
    const out = reconcileSources(
      [{ name: 'Finnhub Supplementary', key_fact: 'Analyst upgrade noted.', url: TIPRANKS }],
      {
        knownUrls: [TIPRANKS],
        newsItems: [{ url: TIPRANKS, headline: 'Apple Stock Upgraded', source: 'tipranks.com' }],
      },
    );
    expect(out).toEqual([
      { name: 'Finnhub Supplementary', key_fact: 'Analyst upgrade noted.' },
      { name: 'tipranks.com', key_fact: 'Apple Stock Upgraded', url: TIPRANKS },
    ]);
  });

  it('does not re-list a detached article that a correctly-named row already links', () => {
    const out = reconcileSources(
      [
        { name: 'Finnhub Supplementary', key_fact: 'Upgrade.', url: TIPRANKS },
        { name: 'TipRanks', key_fact: 'Upgraded to Buy.', url: TIPRANKS },
      ],
      { newsItems: [{ url: TIPRANKS, headline: 'Apple Stock Upgraded' }] },
    );
    expect(out.filter((s) => s.url === TIPRANKS)).toHaveLength(1);
    expect(out.find((s) => s.url === TIPRANKS)?.name).toBe('TipRanks');
    expect(out).toHaveLength(2);
  });

  it('keeps a shared link on the first matching row only', () => {
    const out = reconcileSources([
      { name: 'TIKR.com', key_fact: 'Target raised.', url: TIKR },
      { name: 'TIKR blog', key_fact: 'Same article again.', url: `${TIKR}/` },
    ]);
    expect(out[0].url).toBe(TIKR);
    expect(out[1].url).toBeUndefined();
  });

  it('drops a deep link the model was never shown, but allows a publisher homepage', () => {
    const invented = 'https://www.cnbc.com/2026/12/01/made-up-story.html';
    const out = reconcileSources(
      [
        { name: 'CNBC', key_fact: 'Something.', url: invented },
        { name: 'Finnhub market data', key_fact: 'ROE 127%.', url: 'https://finnhub.io' },
      ],
      { knownUrls: [TIKR] },
    );
    expect(out[0].url).toBeUndefined();
    expect(out[1].url).toBe('https://finnhub.io');
  });

  it('never drops a row and never mutates its input', () => {
    const sources = [
      { name: 'Polygon News', key_fact: 'A', url: 'https://www.cnbc.com/a' },
      { name: 'Exa', key_fact: 'B', url: 'notaurl' },
      { name: 'Reuters', key_fact: 'C' },
    ];
    const snapshot = JSON.parse(JSON.stringify(sources));
    const out = reconcileSources(sources);
    expect(out.map((s) => s.name)).toEqual(['Polygon News', 'Exa', 'Reuters']);
    expect(out.every((s) => s.url === undefined)).toBe(true);
    expect(sources).toEqual(snapshot);
  });
});

describe('extractUrls', () => {
  it('pulls URLs out of prompt text and trims trailing punctuation', () => {
    const text = `[2026-12-10] Headline (tikr.com)\n  URL: ${TIKR}\nSee also (${TIPRANKS}).`;
    expect(extractUrls(text)).toEqual([TIKR, TIPRANKS]);
  });
});
