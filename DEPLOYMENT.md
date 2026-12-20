# FinSight AI — Production Deployment Guide (Vercel + Render + Supabase)

FinSight AI uses a split production architecture from a single repository:
- **Frontend**: Deployed on **Vercel** (Vite + React 19 + TradingView Lightweight Charts)
- **Backend API**: Deployed on **Render** (Node + Express + TypeScript)
- **Database & Auth**: **Supabase** (PostgreSQL + Row Level Security + Supabase Auth)

---

## 1. Supabase Setup (Database & Authentication)

1. Create or open your project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** and run the full contents of [`database/schema.sql`](database/schema.sql).
   This creates:
   - `profiles`, `user_preferences`, `portfolios`, `holdings`, `transactions`, `watchlists`, `alerts`, `saved_ai_insights`, `reports`
   - Foreign keys, performance indexes, `updated_at` triggers, and strict **Row Level Security (RLS)** policies (`auth.uid() = user_id`).
3. In **Project Settings → API**, copy:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (or Publishable key)
   - `SUPABASE_SECRET_KEY` (Service Role / Secret key — **server-side only, never expose in Vercel/frontend**)

---

## 2. Backend Deployment on Render

1. Create a new **Web Service** on [Render](https://render.com) connected to this repository (or use the included `render.yaml` Blueprint).
2. Configure the service settings:
   - **Root Directory**: `.`
   - **Runtime**: `Node` (Node 22+ / 24+)
   - **Build Command**: `npm install`
   - **Start Command**: `npm run start`
   - **Health Check Path**: `/api/health`
3. Add the following **Environment Variables** in Render:
   - `NODE_ENV` = `production`
   - `SERVE_STATIC` = `false`
   - `GEMINI_API_KEY` = `<your-rotated-gemini-api-key>`
   - `GEMINI_MODEL` = `gemini-4-hydrogen`
   - `FINNHUB_API_KEY` = `<your-finnhub-api-key>`
   - `ALPHA_VANTAGE_API_KEY` = `<your-alpha-vantage-api-key>` *(optional secondary historical provider)*
   - `JWT_SECRET` = `<strong-random-64-char-secret>`
   - `SUPABASE_URL` = `<your-supabase-url>`
   - `SUPABASE_ANON_KEY` = `<your-supabase-anon-key>`
   - `SUPABASE_SECRET_KEY` = `<your-supabase-secret-key>`
   - `FRONTEND_URL` = `https://<your-vercel-domain>.vercel.app`
   - `ALLOWED_ORIGINS` = `https://<your-vercel-domain>.vercel.app`
4. Deploy and verify `GET https://<your-render-service>.onrender.com/api/health` returns `"ok": true`.

---

## 3. Frontend Deployment on Vercel

1. Import this repository into [Vercel](https://vercel.com).
2. Configure the project settings (`vercel.json` is already included):
   - **Root Directory**: `.`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add the **Frontend Environment Variable** in Vercel:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Deploy. `vercel.json` includes SPA fallback rewrites (`/(.*) -> /index.html`) and security headers.
5. Copy your production Vercel URL and set it as `FRONTEND_URL` / `ALLOWED_ORIGINS` in Render so CORS allows browser requests.

---

## 4. Security & Git Hygiene Checklist

- Never commit `.env`, `.env.local`, or `data/` (already excluded in `.gitignore`).
- If any secrets were previously pushed to Git history, rotate all exposed keys (`GEMINI_API_KEY`, `FINNHUB_API_KEY`, `SUPABASE_SECRET_KEY`, `JWT_SECRET`) immediately.
- Never place `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, or `FINNHUB_API_KEY` in `VITE_*` variables.
