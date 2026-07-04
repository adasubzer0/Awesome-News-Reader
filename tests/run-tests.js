import {
  buildStory,
  categories,
  classifySeverity,
  extractFeedItems,
  extractKevItems,
  normalizeUrl,
  softwareConfig,
  sortStories,
  sourcesConfig,
  withinLookback
} from '../lib/news.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Configuration checks
assert(categories.length >= 3, 'Expected at least three categories.');
assert(Array.isArray(softwareConfig.trackedSoftware), 'Tracked software must be an array.');
assert(softwareConfig.trackedSoftware.length >= 10, 'Tracked software list should have useful defaults.');

for (const category of categories) {
  assert(Array.isArray(sourcesConfig[category]), `${category} sources must be configured.`);
  assert(sourcesConfig[category].length > 0, `${category} needs at least one source.`);
  for (const source of sourcesConfig[category]) {
    assert(source.name, `${category} source is missing a name.`);
    assert(source.url, `${source.name} is missing a public URL.`);
    assert(/^https?:\/\//.test(source.url), `${source.name} URL must be absolute.`);
  }
}

const allSources = Object.values(sourcesConfig).flat();
assert(allSources.some((source) => source.kevJson), 'CVE sources should include the CISA KEV JSON feed.');
assert(allSources.some((source) => /hipaajournal/i.test(source.url)), 'HIPAA sources should include HIPAA Journal.');

// URL normalization
assert(normalizeUrl('https://example.com/a?utm_source=x&id=2') === 'https://example.com/a?id=2',
  'normalizeUrl should strip tracking parameters.');
assert(!normalizeUrl('https://example.com/story#section').includes('#'), 'normalizeUrl should drop fragments.');

// Severity classification
assert(classifySeverity('Actively exploited zero-day', 'cybersecurity') === 'critical', 'Zero-day should be critical.');
assert(classifySeverity('Vendor fixes flaw after data theft', 'cybersecurity') === 'high', 'Data theft should be high.');
assert(classifySeverity('Quarterly newsletter roundup', 'cve') === 'medium', 'CVE default should be medium.');

// Feed parsing
const sampleRss = `<rss><channel>
  <item><title>Ransomware attack hits hospital network</title>
    <link>https://example.com/story-1</link>
    <description>Patient data stolen in breach.</description>
    <pubDate>${new Date().toUTCString()}</pubDate></item>
  <item><title>Old vulnerability report</title>
    <link>https://example.com/story-2</link>
    <description>Exploit details.</description>
    <pubDate>Mon, 01 Jan 2001 00:00:00 GMT</pubDate></item>
</channel></rss>`;
const feedStories = extractFeedItems(sampleRss, { name: 'Test', url: 'https://example.com' }, 'cybersecurity');
assert(feedStories.length === 1, 'Feed parser should keep recent stories and drop items older than the lookback window.');
assert(feedStories[0].severity === 'critical', 'Ransomware story should classify as critical.');

// KEV items must produce unique story keys (regression: all KEV items once shared one key)
const kevPayload = {
  vulnerabilities: [
    { cveID: 'CVE-2026-0001', vendorProject: 'VendorA', product: 'ProductA', vulnerabilityName: 'RCE', dateAdded: new Date().toISOString().slice(0, 10) },
    { cveID: 'CVE-2026-0002', vendorProject: 'VendorB', product: 'ProductB', vulnerabilityName: 'Auth bypass', dateAdded: new Date().toISOString().slice(0, 10) }
  ]
};
const kevStories = extractKevItems(kevPayload, { name: 'CISA KEV', url: 'https://www.cisa.gov' }, 'cve');
assert(kevStories.length === 2, 'Both KEV items should be extracted.');
assert(new Set(kevStories.map((story) => story.story_key)).size === 2, 'KEV stories must have unique story keys.');
assert(kevStories[0].url.includes('nvd.nist.gov'), 'KEV stories should link to the NVD record.');

// Lookback filter
assert(withinLookback(new Date().toISOString()), 'Today should be within lookback.');
assert(!withinLookback('2001-01-01'), 'Ancient dates should be outside lookback.');
assert(withinLookback('not a date'), 'Unparseable dates should be kept.');

// Sorting
const sorted = sortStories([
  buildStory({ title: 'A phishing advisory notice sent for staff awareness', description: '', link: 'https://e.com/1', source: { name: 'S', url: 'https://e.com' }, category: 'cybersecurity' }),
  buildStory({ title: 'Critical zero-day actively exploited in the wild now', description: '', link: 'https://e.com/2', source: { name: 'S', url: 'https://e.com' }, category: 'cybersecurity' })
]);
assert(sorted[0].severity === 'critical', 'Critical stories should sort first.');

console.log('All tests passed.');
