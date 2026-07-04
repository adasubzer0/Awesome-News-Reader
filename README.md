# Awesome News Reader

Daily news digest for cybersecurity, HIPAA breach, and CVE/KEV intelligence, with a select-and-export RTF workflow. Zero runtime dependencies; runs locally or on Vercel.

## Run locally

```bash
npm start
```

Open http://localhost:5170 and switch between the Cybersecurity, HIPAA/Healthcare, and CVE/KEV tabs.

## Deploy on Vercel

The repo is Vercel-ready: static UI in `public/`, serverless functions in `api/`. No environment variables are required — all sources are public feeds.

```bash
npx vercel        # first deploy (link the project)
npx vercel --prod # production deploy
```

Or import the GitHub repo at https://vercel.com/new with the default settings ("Other" framework preset).

## Daily workflow

1. Pick a category tab and press **Refresh** to pull the latest stories (bypasses the 15-minute cache).
2. Use **Add to RTF** on the stories you want in the daily update.
3. Press **Generate RTF** to download `YYYY-MM-DD-daily-security-update.rtf` containing every selected story across all categories.
4. Published stories move to **Published History** and are hidden from the Current view. **Latest RTF** re-downloads the most recent export.

Selections and published history are stored in the browser (localStorage), so they are per-device. The server side is fully stateless.

## Configuration

- `config/app.json` — app name, timezone, per-source story cap, lookback window in days.
- `config/sources.json` — source sites and feeds per category.
- `software/software.json` — tracked software names that boost story scores.
- `public/logo.png` — optional logo shown in the header and embedded in the RTF.

## API

- `GET /api/stories?category=cybersecurity|hipaa|cve` — fetches, scores, and ranks current stories. Cached at the CDN for 15 minutes; add `&fresh=1` to bypass.
- `GET /api/meta` — app metadata and per-category source counts.

## Tests

```bash
npm test
```

Validates configuration and exercises feed parsing, KEV extraction, severity classification, and the lookback filter.

## Notes

Some sites change feed URLs or block automated access. Per-source failures are reported in the API response (`errors`) and shown in the status strip; they do not stop other sources from loading.
