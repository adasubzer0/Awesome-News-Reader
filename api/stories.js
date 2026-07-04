import { categories, fetchCategoryStories } from '../lib/news.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const category = url.searchParams.get('category') || categories[0];

  if (!categories.includes(category)) {
    res.statusCode = 400;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: `Unknown category: ${category}` }));
    return;
  }

  try {
    const data = await fetchCategoryStories(category);
    const fresh = url.searchParams.has('fresh');
    res.setHeader('cache-control', fresh ? 'no-store' : 's-maxage=900, stale-while-revalidate=3600');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, ...data }));
  } catch (error) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: error.message }));
  }
}
