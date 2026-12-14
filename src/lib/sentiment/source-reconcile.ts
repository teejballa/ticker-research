/**
 * Source-list reconciliation — keeps every link in a report's source list honest.
 *
 * The analysis model emits `sources_used` as free-form { name, key_fact, url }
 * triples. Nothing forces the three to agree, and in practice they drift: a
 * row named for one provider carrying another publisher's article URL, or the
 * same article listed under two names. Cipher's first design principle is
 * source-grounded reasoning, so a link that does not belong to its label is
 * worse than no link.
 *
 * `reconcileSources` enforces three rules, deterministically, after the model
 * call:
 *   1. A link must have been retrievable — when `knownUrls` is supplied (the
 *      URLs the model was actually shown), any other deep link is dropped.
 *      Bare homepages of the named publisher are allowed.
 *   2. A link's hostname must belong to the row's name. On mismatch the row
 *      keeps its name and fact but loses the link.
 *   3. A link appears at most once.
 * A real retrieved article that loses its row under rule 2 is re-listed under
 * its true publisher with its headline, so no retrieved source disappears.
 *
 * Pure and dependency-free: it runs server-side in gemini-analysis.ts (with
 * the full URL allow-list) and client-side in ResearchReport.tsx (rules 2 + 3
 * only) so reports saved before this guard existed render honestly too.
 */

import type { AnalysisSource } from '@/lib/types';

export interface ReconcileNewsItem {
  url: string;
  headline: string;
  source?: string;
}

export interface ReconcileOptions {
  /** URLs the model was shown. Omit to skip the allow-list rule. */
  knownUrls?: Iterable<string>;
  /** Retrieved news items, used to re-list a detached article correctly. */
  newsItems?: ReconcileNewsItem[];
}

const TWO_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au',
  'co.jp', 'co.kr', 'co.in', 'co.nz', 'com.br', 'com.cn', 'com.hk', 'com.sg',
]);

/**
 * Names a publisher goes by that do not contain its domain label. Values are
 * compared against the row name with everything but [a-z0-9] removed.
 */
const HOST_ALIASES: Record<string, string[]> = {
  fool: ['motleyfool'],
  wsj: ['wallstreetjournal'],
  ft: ['financialtimes'],
  nytimes: ['newyorktimes'],
  investors: ['investorsbusinessdaily'],
  ycombinator: ['hackernews'],
  x: ['twitter'],
  twitter: ['twitter'],
  apnews: ['associatedpress'],
  sec: ['edgar', '10k', '10q', '8k', '13f', 'form4', 'secfiling'],
  reddit: ['wallstreetbets', 'superstonk'],
  spglobal: ['standardpoors'],
  google: ['alphabet'],
  cnn: ['cnnbusiness'],
  thestreet: ['thestreet'],
  marketwatch: ['marketwatch'],
};

function parse(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

/** Canonical form used for equality: host without `www.`, no hash, no trailing slash. */
export function normalizeUrl(raw: string): string | null {
  const u = parse(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  return `${host}${path}${u.search}`;
}

/** `finance.yahoo.com` → `yahoo`; `www.bbc.co.uk` → `bbc`. */
export function hostLabel(raw: string): string | null {
  const u = parse(raw);
  if (!u) return null;
  const parts = u.hostname.toLowerCase().replace(/^www\./, '').split('.');
  if (parts.length < 2) return parts[0] || null;
  const lastTwo = parts.slice(-2).join('.');
  const idx = TWO_PART_TLDS.has(lastTwo) && parts.length >= 3 ? parts.length - 3 : parts.length - 2;
  return parts[idx] || null;
}

function isHomepage(raw: string): boolean {
  const u = parse(raw);
  return !!u && u.pathname.replace(/\/+$/, '') === '' && u.search === '';
}

/** Does a row named `name` plausibly own a link on this host? */
export function nameMatchesHost(name: string, url: string): boolean {
  const label = hostLabel(url);
  if (!label) return false;
  const lower = name.toLowerCase();
  const collapsed = lower.replace(/[^a-z0-9]/g, '');
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);

  // Short labels (x, ft, sec, wsj) must match a whole word — as substrings
  // they hit unrelated names ("insecure", "soft").
  if (label.length <= 3 ? tokens.includes(label) : collapsed.includes(label)) return true;
  if (label === 'reddit' && /(^|\s)r\//.test(lower)) return true;
  return (HOST_ALIASES[label] ?? []).some((alias) => collapsed.includes(alias));
}

function publisherName(item: ReconcileNewsItem): string {
  const fromItem = item.source?.trim();
  if (fromItem) return fromItem;
  const u = parse(item.url);
  return u ? u.hostname.replace(/^www\./, '') : 'News article';
}

function withoutUrl(src: AnalysisSource): AnalysisSource {
  const copy = { ...src };
  delete copy.url;
  return copy;
}

export function reconcileSources(
  sources: AnalysisSource[],
  opts: ReconcileOptions = {},
): AnalysisSource[] {
  let known: Set<string> | null = null;
  if (opts.knownUrls) {
    known = new Set<string>();
    for (const raw of opts.knownUrls) {
      const norm = normalizeUrl(raw);
      if (norm) known.add(norm);
    }
  }
  const newsByUrl = new Map<string, ReconcileNewsItem>();
  for (const item of opts.newsItems ?? []) {
    const norm = normalizeUrl(item.url);
    if (norm && !newsByUrl.has(norm)) newsByUrl.set(norm, item);
  }

  const used = new Set<string>();
  const detached: string[] = [];
  const out: AnalysisSource[] = [];

  for (const src of sources) {
    if (!src.url) {
      out.push(src);
      continue;
    }
    const norm = normalizeUrl(src.url);
    let keep = norm !== null;
    if (keep && known && !known.has(norm!) && !isHomepage(src.url)) keep = false;
    if (keep && !nameMatchesHost(src.name, src.url)) {
      keep = false;
      if (newsByUrl.has(norm!)) detached.push(norm!);
    }
    if (keep && used.has(norm!)) keep = false;

    if (keep) {
      used.add(norm!);
      out.push(src);
    } else {
      out.push(withoutUrl(src));
    }
  }

  for (const norm of detached) {
    if (used.has(norm)) continue;
    const item = newsByUrl.get(norm)!;
    used.add(norm);
    out.push({ name: publisherName(item), key_fact: item.headline, url: item.url });
  }

  return out;
}

/** Every http(s) URL appearing in a block of prompt text. */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`)\]]+/g) ?? [];
  return matches.map((m) => m.replace(/[.,;:!?]+$/, ''));
}
