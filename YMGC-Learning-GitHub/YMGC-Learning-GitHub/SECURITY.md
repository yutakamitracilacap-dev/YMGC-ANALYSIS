# Security notes

- Keep this repository private unless a separate security review approves public release.
- Never commit `.dev.vars`, `.env` files, API keys, access tokens, passwords, database dumps, or real student records.
- Configure Cloudflare Worker secrets with `wrangler secret put`; do not place secret values in source files.
- Use synthetic data for tests and screenshots. Do not commit student names, NIS, dates of birth, phone numbers, grades, or placement details.
- Restrict Supabase access with Row Level Security (RLS) and least-privilege policies. The service-role key must only be used server-side.
- Rotate any credential immediately if it is accidentally committed or shared.
