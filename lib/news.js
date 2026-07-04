import crypto from 'node:crypto';

import appConfig from '../config/app.json' with { type: 'json' };
import sourcesConfig from '../config/sources.json' with { type: 'json' };
import softwareConfig from '../software/software.json' with { type: 'json' };

export const categories = Object.keys(sourcesConfig);
export { appConfig, sourcesConfig, softwareConfig };

const severityWeight = {
  critical: 50,
  high: 40,
  medium: 30,
  low: 20,
  informational: 10
};

const FETCH_TIMEOUT_MS = 8000;

export function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_)/i.test(key)) parsed.searchParams.delete(key);
    }
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return String(url || '').trim();
  }
}

export function storyKey(category, url, title) {
  const base = `${category}|${normalizeUrl(url)}|${String(title).toLowerCase().trim()}`;
  return crypto.createHash('sha256').update(base).digest('hex');
}

export function decodeHtml(value = '') {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);?/gi, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_match, decimal) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ');
}

export function stripTags(value = '') {
  return decodeHtml(value)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wordLimit(value, limit = 25) {
  const words = stripTags(value).split(/\s+/).filter(Boolean);
  if (words.length <= limit) return words.join(' ');
  return `${words.slice(0, limit).join(' ')}...`;
}

function getTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeHtml(match[1]).trim() : '';
}

function getAtomLink(block) {
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch) return decodeHtml(hrefMatch[1]).trim();
  return getTag(block, 'link');
}

function safeResolve(url, base) {
  if (!url) return base;
  try {
    return new URL(url, base).toString();
  } catch {
    return url;
  }
}

export function isLikelyNewsText(value, category) {
  const text = value.toLowerCase();
  const common = /(security|breach|attack|malware|ransomware|vulnerab|exploit|patch|cve|zero-day|cyber|data|ai|model|llm|privacy|cisa|hipaa|healthcare)/;
  if (category === 'hipaa') return /(hipaa|healthcare|patient|hospital|clinic|medical|breach|ransomware|data)/.test(text);
  if (category === 'cve') return /(cve-\d{4}|vulnerab|exploit|patch|kev|cisa|zero-day)/.test(text);
  return common.test(text);
}

export function findTrackedSoftware(text) {
  const lower = text.toLowerCase();
  return softwareConfig.trackedSoftware.filter((name) => lower.includes(name.toLowerCase()));
}

export function classifySeverity(text, category, forced) {
  if (forced) return forced;
  const lower = text.toLowerCase();
  if (/(critical|actively exploited|known exploited|zero-day|0-day|ransomware|mass exploitation|emergency patch|cve-\d{4}-\d+)/.test(lower)) return 'critical';
  if (/(breach|data theft|stolen|leak|exploit|vulnerability|malware|backdoor|supply chain|patient data|health records|patch now)/.test(lower)) return 'high';
  if (/(phishing|advisory|warning|patch|privacy|exposure|misconfiguration|ai security|jailbreak|prompt injection)/.test(lower)) return 'medium';
  if (category === 'cve') return 'medium';
  return 'informational';
}

export function scoreStory(text, severity, matchedSoftware, category) {
  let score = severityWeight[severity] || 0;
  const lower = text.toLowerCase();
  if (matchedSoftware.length) score += 12;
  if (/cisa|known exploited|kev|actively exploited|zero-day|critical/.test(lower)) score += 12;
  if (/ransomware|breach|patient|healthcare|hipaa|stolen|extortion/.test(lower)) score += 10;
  if (/openai|anthropic|gemini|llm|prompt injection|model|ai/.test(lower)) score += category === 'cybersecurity' ? 8 : 2;
  return score;
}

export function buildStory({ title, description, link, source, category, sourcePublishedAt = '', forceSeverity = '' }) {
  const cleanTitle = wordLimit(title, 24);
  if (!cleanTitle) return null;
  const combined = `${cleanTitle}. ${description || ''}`;
  const matchedSoftware = findTrackedSoftware(combined);
  const severity = classifySeverity(combined, category, forceSeverity);
  const url = normalizeUrl(link || source.url);
  return {
    story_key: storyKey(category, url, cleanTitle),
    title: cleanTitle,
    summary: wordLimit(description || cleanTitle, 25),
    url,
    source: source.name,
    category,
    severity,
    source_published_at: sourcePublishedAt ? String(sourcePublishedAt) : '',
    matched_software: matchedSoftware.join(', '),
    score: scoreStory(combined, severity, matchedSoftware, category)
  };
}

export function withinLookback(dateValue, lookbackDays = appConfig.lookbackDays, now = new Date()) {
  if (!dateValue) return true;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return true;
  const ageMs = now.getTime() - parsed.getTime();
  return ageMs <= lookbackDays * 24 * 60 * 60 * 1000;
}

export function extractFeedItems(xml, source, category) {
  const blocks = [
    ...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)
  ].map((match) => match[0]);

  return blocks.map((block) => {
    const title = stripTags(getTag(block, 'title'));
    const description = stripTags(getTag(block, 'description') || getTag(block, 'summary') || getTag(block, 'content'));
    if (!isLikelyNewsText(`${title} ${description}`, category)) return null;
    const rawLink = getAtomLink(block);
    const link = safeResolve(rawLink, source.url);
    const sourcePublishedAt = getTag(block, 'pubDate') || getTag(block, 'published') || getTag(block, 'updated');
    if (!withinLookback(sourcePublishedAt)) return null;
    return buildStory({ title, description, link, source, category, sourcePublishedAt });
  }).filter(Boolean);
}

export function extractHtmlItems(html, source, category) {
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const seen = new Set();
  const items = [];
  for (const [, attrs, labelHtml] of anchors) {
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const title = stripTags(labelHtml);
    if (!href || title.length < 20 || title.length > 180) continue;
    if (!isLikelyNewsText(title, category)) continue;
    const link = safeResolve(decodeHtml(href), source.url);
    const key = normalizeUrl(link);
    if (seen.has(key)) continue;
    seen.add(key);
    const story = buildStory({ title, description: title, link, source, category });
    if (story) items.push(story);
    if (items.length >= appConfig.maxStoriesPerSource) break;
  }
  return items;
}

export function extractKevItems(payload, source, category) {
  const vulnerabilities = Array.isArray(payload.vulnerabilities) ? payload.vulnerabilities : [];
  return vulnerabilities
    .filter((item) => withinLookback(item.dateAdded, appConfig.lookbackDays * 4))
    .slice(-80)
    .reverse()
    .map((item) => {
      const title = `${item.cveID}: ${item.vendorProject || 'Unknown vendor'} ${item.product || ''} - ${item.vulnerabilityName || 'Known exploited vulnerability'}`;
      const description = [
        item.shortDescription,
        item.knownRansomwareCampaignUse ? `Ransomware use: ${item.knownRansomwareCampaignUse}.` : '',
        item.requiredAction ? `Action: ${item.requiredAction}.` : ''
      ].filter(Boolean).join(' ');
      return buildStory({
        title,
        description,
        link: item.cveID ? `https://nvd.nist.gov/vuln/detail/${item.cveID}` : source.url,
        source,
        category,
        sourcePublishedAt: item.dateAdded,
        forceSeverity: 'critical'
      });
    })
    .filter(Boolean);
}

async function fetchText(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'user-agent': 'AwesomeNewsReader/2.0 daily security digest',
      'accept': 'application/rss+xml, application/atom+xml, application/json, text/html;q=0.9, */*;q=0.8'
    }
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return await response.text();
}

async function collectSource(source, category) {
  if (source.kevJson) {
    const text = await fetchText(source.kevJson);
    return extractKevItems(JSON.parse(text), source, category);
  }
  const target = source.feed || source.url;
  const text = await fetchText(target);
  const looksLikeFeed = /<(rss|feed|rdf)\b|<item\b|<entry\b/i.test(text);
  const stories = looksLikeFeed ? extractFeedItems(text, source, category) : extractHtmlItems(text, source, category);
  return stories.slice(0, appConfig.maxStoriesPerSource);
}

const severityRank = { critical: 1, high: 2, medium: 3, low: 4, informational: 5 };

export function sortStories(stories) {
  return [...stories].sort((a, b) => {
    const bySeverity = (severityRank[a.severity] || 9) - (severityRank[b.severity] || 9);
    if (bySeverity) return bySeverity;
    if (b.score !== a.score) return b.score - a.score;
    return String(b.source_published_at).localeCompare(String(a.source_published_at));
  });
}

export async function fetchCategoryStories(category) {
  const sources = sourcesConfig[category] || [];
  const results = await Promise.allSettled(sources.map((source) => collectSource(source, category)));

  const byKey = new Map();
  const errors = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      errors.push({ source: sources[index].name, message: result.reason?.message || String(result.reason) });
      return;
    }
    for (const story of result.value) {
      if (!byKey.has(story.story_key)) byKey.set(story.story_key, story);
    }
  });

  return {
    category,
    fetchedAt: new Date().toISOString(),
    stories: sortStories([...byKey.values()]).slice(0, 200),
    errors
  };
}
