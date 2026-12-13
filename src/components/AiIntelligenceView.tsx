import React, { useState } from "react";
import type { AiInsightsState, CurrencyCode, Holding, QuantDiagnostics } from "../types/investment";
import { convertFromInr, formatCurrency, formatPct } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface AiIntelligenceViewProps {
  authToken: string | null;
  userName: string;
  metrics: PortfolioMetrics;
  holdings: Holding[];
  currency: CurrencyCode;
  fxRate: number;
  aiInsights: AiInsightsState;
  insightsLoading: boolean;
  insightsError: string | null;
  quantDiagnostics: QuantDiagnostics | null;
  onRefreshInsights: () => void;
  buildSummaryPayload: () => Record<string, unknown>;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const PROMPT_SUGGESTIONS = [
  "Summarize my portfolio performance, top risk drivers, and Sharpe efficiency.",
  "Explain any statistical anomalies or momentum shifts detected across my holdings.",
  "Interpret my 90-day P10/P50/P90 probabilistic range without assuming guaranteed returns.",
  "How does a 3% INR appreciation affect my USD vs NSE allocation?",
];

export const AiIntelligenceView: React.FC<AiIntelligenceViewProps> = ({
  authToken,
  userName,
  metrics,
  holdings,
  currency,
  fxRate,
  aiInsights,
  insightsLoading,
  insightsError,
  quantDiagnostics,
  onRefreshInsights,
  buildSummaryPayload,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    setChatError(null);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers,
        body: JSON.stringify({
          question: trimmed,
          portfolioSummary: buildSummaryPayload(),
          quantContext: quantDiagnostics ?? undefined,
          history: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to complete AI portfolio analysis.");
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.answer,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
      {/* Left: Live Quantitative Context & Snapshot Insights */}
      <aside className="xl:col-span-4 flex flex-col gap-gutter-lg">
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Portfolio Context
            </h2>
            <span className="font-mono text-mono-sm text-light-tertiary dark:text-dark-tertiary">
              {aiInsights.confidencePct}% conf.
            </span>
          </div>
          <div className="flex flex-col gap-gutter-sm border-y border-light-outline-variant dark:border-dark-outline-variant py-gutter-md">
            <div className="flex items-center justify-between">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Total Value
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Portfolio Beta / Score
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                β {metrics.weightedBeta.toFixed(2)} · {metrics.riskScore}/100
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                FX Exposure
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {metrics.inrExposurePct.toFixed(0)}% INR / {metrics.usdExposurePct.toFixed(0)}% USD
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Active Positions
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {holdings.filter((h) => h.qty > 0).length} ({formatPct(metrics.totalReturnsPct)})
              </span>
            </div>
            {quantDiagnostics && (
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ML Regimes / Alerts
                </span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {quantDiagnostics.trends.filter((t) => t.regime === "Uptrend").length} uptrend ·{" "}
                  {quantDiagnostics.anomalies.length} anomalies
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-gutter-sm">
            {aiInsights.insights.map((ins, i) => (
              <div
                key={i}
                className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
              >
                <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  {ins.title}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                  {ins.body}
                </p>
              </div>
            ))}
          </div>

          {insightsError && (
            <p className="font-body text-body-sm text-light-error dark:text-dark-error">
              {insightsError}
            </p>
          )}

          <button
            type="button"
            onClick={onRefreshInsights}
            disabled={insightsLoading}
            className="w-full py-gutter-sm px-gutter-md rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {insightsLoading ? "Regenerating Insights..." : "Regenerate Live Insights"}
          </button>
        </article>
      </aside>

      {/* Right: Interactive Gemini Quantitative Analyst */}
      <section className="xl:col-span-8 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg min-h-[540px] justify-between">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between flex-wrap gap-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant pb-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[22px] text-light-primary dark:text-dark-primary">
                auto_awesome
              </span>
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Portfolio Intelligence Analyst
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Ask quantitative questions grounded in your live NSE &amp; NASDAQ holdings
                </p>
              </div>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setChatError(null);
                }}
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
              >
                Clear Thread
              </button>
            )}
          </div>

          {messages.length === 0 ? (
            <div className="flex flex-col gap-gutter-md py-gutter-md">
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Select an analytical prompt below or enter your own query to evaluate factor exposure, FX sensitivity, or rebalancing scenarios.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                {PROMPT_SUGGESTIONS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendQuestion(prompt)}
                    className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-left font-body text-body-md text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md max-h-[420px] overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-gutter-lg rounded-md border ${
                    msg.role === "user"
                      ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-outline-variant dark:border-dark-outline-variant self-end max-w-[85%]"
                      : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant self-start w-full"
                  }`}
                >
                  <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                    {msg.role === "user" ? userName : "FinSight Intelligence"}
                  </p>
                  <div className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <p className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    Running quantitative portfolio analysis...
                  </p>
                </div>
              )}
            </div>
          )}

          {chatError && (
            <div
              role="alert"
              className="p-gutter-md rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm"
            >
              {chatError}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant"
        >
          <div className="flex items-center gap-gutter-sm">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about sector drawdown, INR/USD hedge, or position sizing..."
              aria-label="Ask AI Intelligence"
              className="flex-1 px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              Analyze
            </button>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Probabilistic estimates for informational analysis only — not financial advice or guaranteed returns.
          </p>
        </form>
      </section>
    </div>
  );
};
