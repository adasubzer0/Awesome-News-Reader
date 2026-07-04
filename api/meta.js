import { appConfig, categories, sourcesConfig } from '../lib/news.js';

export default function handler(_req, res) {
  res.setHeader('cache-control', 's-maxage=3600');
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({
    ok: true,
    appName: appConfig.appName,
    categories,
    timezone: appConfig.timezone,
    lookbackDays: appConfig.lookbackDays,
    sourceCounts: Object.fromEntries(categories.map((category) => [category, sourcesConfig[category].length]))
  }));
}
