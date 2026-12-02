# Shared environment-variable list (all components)

Maintained by Member 2. **Names only, never values.** Real values live in gitignored `.env` files or in the
platform secret stores. `.env.example` files hold placeholders.

| Variable | Used by | Local (gitignored file) | Online (secret store) |
|---|---|---|---|
| `VITE_SUPABASE_URL` (proposed) | Website | `frontend/.env` | Vercel env (`https://kmotcjgskbwdovseyzcz.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` (proposed) | Website | `frontend/.env` | Vercel env (publishable/anon key; safe in a browser with RLS) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions | set by Supabase | set by Supabase (never in the website) |
| `OCR_SERVICE_URL` | Edge Functions | `backend/supabase/functions/.env` | Supabase secret |
| `ML_SERVICE_URL` | Edge Functions | same | Supabase secret |
| `MEDTRAIL_SERVICE_KEY` | Edge Functions, OCR, ML | same; containers get it with `--env-file` | Supabase secret + Render env (both services) |
| `USE_MOCK_OCR` | Edge Functions | same (`true` = no OCR service needed) | Supabase secret (`false`) |
| `MEDTRAIL_PUBLIC_API_URL` | Edge Functions | same (local only) | not set |
| `MEDTRAIL_DEMO_DATA` | Edge Functions (`load-demo-data`) | same (`true`) | Supabase secret (`true` for the college demo; `false` for real use) |
| `MEDTRAIL_SYNTHETIC_ONLY` | Edge Functions | optional (default true) | optional |
| `GEMINI_API_KEY` | ML service | `ai-ml-service/.env` | Render env (`medtrail-ml`) |
| `MEDTRAIL_CORS_ORIGINS`, `MEDTRAIL_CACHE_DIR` | ML service | optional | optional |
| `PORT` | OCR, ML containers | 7860 (image default) | Render env `10000` |
| `RENDER_API_KEY` | `deploy/render_deploy.py` | `deploy/.env` | — |
| Gmail app password (login emails) | Supabase Auth SMTP | — | Supabase dashboard only |

Rotating a leaked key: `deploy/README.md` ("If a key leaks").
