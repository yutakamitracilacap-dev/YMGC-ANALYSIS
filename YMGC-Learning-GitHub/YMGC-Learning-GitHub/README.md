# YMGC Learning — Cloudflare Workers + Supabase

This repository contains the staged migration source for YMGC Learning. It is a migration checkpoint, not a declaration that the application is production-ready or a replacement for the existing Apps Script system.

## Included modules
- Student and Admin/Guru authentication through Supabase Auth.
- Exam listing, timed sessions, answer autosave, submission, scoring, and category results.
- Admin dashboard and question-bank management.
- Student flashcards and Admin/Guru flashcard management.
- Read-only placement information.
- Weekly student report API and report logic.

## Database migrations
Run the SQL files in order in the Supabase SQL Editor:
1. `database/001_sesi_ujian.sql`
2. `database/002_flashcard.sql`
3. `database/003_raport.sql`

The existing core tables (`peserta`, `admin_akun`, `ujian`, `soal`, `soal_kunci`, `hasil_ujian`, `hasil_kategori`, and `penempatan`) must already exist with the schema expected by `src/index.js`.

## Flashcard seed
`database/flashcard_seed_bab1-5.csv` contains 98 draft flashcards. The seed status is `NONAKTIF` so students cannot see them before teacher review. Do not activate the cards in bulk without validation.

## Worker secrets
Set secrets in Cloudflare/Wrangler, not in source code or Git:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DATA_SISWA_SUPABASE_URL` and `DATA_SISWA_SERVICE_ROLE_KEY` only if the separate Data Siswa integration is enabled.
- `SYNC_SECRET` only if the account/siswa synchronization endpoints are used.

Never commit `.dev.vars` or `.env` files. This GitHub package intentionally excludes them and excludes real student records. See `SECURITY.md`.

## Local development and tests
```bash
npm install
npm test
node --check src/index.js
node --check src/exam-core.js
node --check src/report-core.js
node --check public/app.js
npm run dev
```

Tests currently use mocks. They do not prove live Supabase Auth, database/RLS, Data Siswa connectivity, browser end-to-end behavior, or production readiness.

## Deployment status
Do not deploy to production or retire the existing Apps Script application until live Supabase integration, browser acceptance tests, data migration, report-template validation, security review, and load testing have passed.
