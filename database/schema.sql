-- =============================================================================
-- FinSight AI — Production PostgreSQL & Supabase Schema
-- Includes Supabase Auth integration, foreign keys, indexes, and RLS policies.
-- Run this script in the Supabase SQL Editor (or PostgreSQL migrations).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. User Profiles (1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Investor',
  email TEXT NOT NULL UNIQUE,
  tier TEXT NOT NULL DEFAULT 'Pro Intelligence',
  risk_tolerance TEXT NOT NULL DEFAULT 'Moderate' CHECK (risk_tolerance IN ('Conservative', 'Moderate', 'Aggressive')),
  market_focus TEXT NOT NULL DEFAULT 'Both' CHECK (market_focus IN ('Both', 'NSE', 'NASDAQ')),
  onboarded BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User Preferences (display currency, theme, FX rate, notification settings)
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  fx_rate NUMERIC(10, 4) NOT NULL DEFAULT 84.1778 CHECK (fx_rate > 10 AND fx_rate < 500),
  live_feed_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Portfolios
CREATE TABLE IF NOT EXISTS public.portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Primary Multi-Market Portfolio',
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_portfolios_user_id ON public.portfolios(user_id);

-- 4. Portfolio Holdings
CREATE TABLE IF NOT EXISTS public.holdings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL CHECK (exchange IN ('NSE', 'NASDAQ', 'LIQUID')),
  asset_class TEXT NOT NULL CHECK (asset_class IN ('Indian Equities', 'US Equities', 'Index ETFs', 'Cash & Liquid')),
  sector TEXT NOT NULL,
  native_currency TEXT NOT NULL CHECK (native_currency IN ('INR', 'USD')),
  qty NUMERIC(18, 6) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  avg_cost_native NUMERIC(18, 4) NOT NULL CHECK (avg_cost_native >= 0),
  ltp_native NUMERIC(18, 4) NOT NULL DEFAULT 0,
  change_24h_pct NUMERIC(8, 4) NOT NULL DEFAULT 0,
  beta NUMERIC(6, 3) NOT NULL DEFAULT 1.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (portfolio_id, symbol)
);
CREATE INDEX IF NOT EXISTS idx_holdings_portfolio_id ON public.holdings(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_holdings_user_id ON public.holdings(user_id);

-- 5. Transactions Ledger
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL CHECK (exchange IN ('NSE', 'NASDAQ', 'LIQUID')),
  tx_type TEXT NOT NULL CHECK (tx_type IN ('BUY', 'SELL')),
  qty NUMERIC(18, 6) NOT NULL CHECK (qty > 0),
  execution_price_native NUMERIC(18, 4) NOT NULL CHECK (execution_price_native > 0),
  native_currency TEXT NOT NULL CHECK (native_currency IN ('INR', 'USD')),
  notes TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transactions_portfolio_executed ON public.transactions(portfolio_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id);

-- 6. Watchlists
CREATE TABLE IF NOT EXISTS public.watchlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL CHECK (exchange IN ('NSE', 'NASDAQ', 'LIQUID')),
  native_currency TEXT NOT NULL CHECK (native_currency IN ('INR', 'USD')),
  target_price_native NUMERIC(18, 4),
  sector TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, symbol)
);
CREATE INDEX IF NOT EXISTS idx_watchlists_user_id ON public.watchlists(user_id);

-- 7. Price Alerts
CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  condition_type TEXT NOT NULL CHECK (condition_type IN ('above', 'below')),
  target_price NUMERIC(18, 4) NOT NULL CHECK (target_price > 0),
  condition_text TEXT NOT NULL,
  triggered BOOLEAN NOT NULL DEFAULT FALSE,
  triggered_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_alerts_user_active ON public.alerts(user_id, active);

-- 8. Saved AI Insights & Analysis History
CREATE TABLE IF NOT EXISTS public.saved_ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'portfolio_insight' CHECK (category IN ('portfolio_insight', 'chat_analysis', 'news_summary')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  confidence_pct INTEGER CHECK (confidence_pct >= 0 AND confidence_pct <= 100),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_ai_insights_user_created ON public.saved_ai_insights(user_id, created_at DESC);

-- 9. Reports Audit Log
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  report_type TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('CSV', 'JSON', 'HTML', 'PRINT')),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reports_user_generated ON public.reports(user_id, generated_at DESC);

-- =============================================================================
-- Row Level Security (RLS) Policies
-- Ensures every authenticated user can ONLY read/write their own financial records.
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holdings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "Users manage own profile" ON public.profiles;
CREATE POLICY "Users manage own profile" ON public.profiles
  FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- User Preferences
DROP POLICY IF EXISTS "Users manage own preferences" ON public.user_preferences;
CREATE POLICY "Users manage own preferences" ON public.user_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Portfolios
DROP POLICY IF EXISTS "Users manage own portfolios" ON public.portfolios;
CREATE POLICY "Users manage own portfolios" ON public.portfolios
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Holdings
DROP POLICY IF EXISTS "Users manage own holdings" ON public.holdings;
CREATE POLICY "Users manage own holdings" ON public.holdings
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Transactions
DROP POLICY IF EXISTS "Users manage own transactions" ON public.transactions;
CREATE POLICY "Users manage own transactions" ON public.transactions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Watchlists
DROP POLICY IF EXISTS "Users manage own watchlists" ON public.watchlists;
CREATE POLICY "Users manage own watchlists" ON public.watchlists
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Alerts
DROP POLICY IF EXISTS "Users manage own alerts" ON public.alerts;
CREATE POLICY "Users manage own alerts" ON public.alerts
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Saved AI Insights
DROP POLICY IF EXISTS "Users manage own saved ai insights" ON public.saved_ai_insights;
CREATE POLICY "Users manage own saved ai insights" ON public.saved_ai_insights
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Reports
DROP POLICY IF EXISTS "Users manage own reports" ON public.reports;
CREATE POLICY "Users manage own reports" ON public.reports
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_holdings_updated_at ON public.holdings;
CREATE TRIGGER trg_holdings_updated_at
  BEFORE UPDATE ON public.holdings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
