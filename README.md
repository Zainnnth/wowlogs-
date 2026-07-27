# Private WoW Logs

A static, local-first Warcraft combat log viewer that can be hosted on GitHub Pages.

This does not upload reports to Warcraft Logs. It reads raw `WoWCombatLog.txt` files in the browser, parses basic encounter data, and lets you export/import private report JSON files.

## Run Locally

Open `index.html` in a browser.

## GitHub Pages

Enable GitHub Pages for the repository and serve from the root folder. The app is fully static.

## Current Features

- Import a raw WoW combat log.
- Split reports by `ENCOUNTER_START` / `ENCOUNTER_END` when present.
- Show fight duration, event count, damage, healing, and deaths.
- Export parsed reports as JSON.
- Import previously exported JSON reports.
- Publish report JSON into a GitHub repository through the GitHub Contents API.
- Open published reports with `?report=reports/example.json`.

## Important Limitation

GitHub Pages cannot accept anonymous file uploads because it is static hosting. This MVP uses the GitHub Contents API from the browser, which requires the uploader to provide a fine-grained GitHub token with repository `Contents: Read and write` permission.

For a guild-facing production setup, use one of these instead of asking every uploader for a token:

- GitHub API upload using the user's GitHub token.
- GitHub Actions workflow dispatch with authenticated upload.
- A small backend on Cloudflare Workers, Fly.io, Render, or similar.
- Object storage such as Cloudflare R2 or Supabase Storage.

## Warcraft Logs Comparison

The safe approach is to compare against reports uploaded into this private app, or against Warcraft Logs data available through their official API. Do not copy private Warcraft Logs data or impersonate their uploader.
