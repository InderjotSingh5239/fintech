import React, { useState } from "react";
import type {
  AiInsightsState,
  CurrencyCode,
  Holding,
  QuantDiagnostics,
  SavedAiInsight,
} from "../types/investment";
import { apiFetch } from "../utils/api";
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
  savedInsights: SavedAiInsight[];
  insightsLoading: boolean;
  insightsError: string | null;
  quantDiagnostics: QuantDiagnostics | null;
  onRefreshInsights: () => void;
  onSaveInsight: (input: Omit<SavedAiInsight, "id" | "createdAt">) => Promise<void>;
  onDeleteSavedInsight: (id: string) => Promise<void>;
  buildSummaryPayload: () => Record<string, unknown>;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const PROMPT_SUGGESTIONS = [
  "Summarize my portfolio performance, concentration risk, and Sharpe efficiency.",
  "Explain any statistical anomalies or momentum regimes detected across my holdings.",
  "Interpret my 90-day P10/P50/P90 probabilistic range without assuming guaranteed returns.",
  "Summarize how recent market news and USD/INR exposure affect my portfolio.",
];

export const AiIntelligenceView: React.FC<AiIntelligenceViewProps> = ({
  authToken,
  userName,
  metrics,
  holdings,
  currency,
  fxRate,
  aiInsights,
  savedInsights,
  insightsLoading,
  insightsError,
  quantDiagnostics,
  onRefreshInsights,
  onSaveInsight,
  onDeleteSavedInsight,
  buildSummaryPayload,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [newsSummarizing, setNewsSummarizing] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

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
      const data = await apiFetch<{ answer: string }>("/api/ai/analyze", {
        method: "POST",
        token: authToken,
        body: JSON.stringify({
          question: trimmed,
          portfolioSummary: buildSummaryPayload(),
          quantContext: quantDiagnostics ?? undefined,
          history: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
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

  const handleSummarizeNews = async () => {
    if (newsSummarizing) return;
    setNewsSummarizing(true);
    setChatError(null);
    try {
      const data = await apiFetch<{ summary: string; keyThemes: string[] }>("/api/ai/news-summary", {
        method: "POST",
        token: authToken,
      });
      const content = `${data.summary}${
        data.keyThemes?.length ? `\n\nKey Themes: ${data.keyThemes.join(" · ")}` : ""
      }`;
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", content: "Summarize latest financial news for my portfolio." },
        { id: `a-${Date.now() + 1}`, role: "assistant", content },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Unable to summarize market news.");
    } finally {
      setNewsSummarizing(false);
    }
  };

  const handlePinMessage = async (msg: Message) => {
    setSavingId(msg.id);
    try {
      await onSaveInsight({
        category: "chat_analysis",
        title: `AI Analysis · ${new Date().toLocaleDateString()}`,
        body: msg.content.slice(0, 1200),
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Verified Context & Insights */}
        <aside className="xl:col-span-4 flex flex-col gap-4">
          <article className="fs-card p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Verified Portfolio Context
              </h2>
              <span className="px-2 py-0.5 rounded-full font-mono text-[11px] bg-dark-violet/15 text-light-violet dark:text-dark-violet border border-dark-violet/30">
                {aiInsights.confidencePct}% conf.
              </span>
            </div>
            <div className="flex flex-col gap-2 border-y border-light-outline-variant dark:border-white/10 py-3">
              <div className="flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Total Value</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Beta / Risk Score</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  β {metrics.weightedBeta.toFixed(2)} · {metrics.riskScore}/100
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">FX Exposure</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {metrics.inrExposurePct.toFixed(0)}% INR / {metrics.usdExposurePct.toFixed(0)}% USD
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Holdings / Return</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {holdings.filter((h) => h.qty > 0).length} ({formatPct(metrics.totalReturnsPct)})
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {aiInsights.insights.map((ins, i) => (
                <div
                  key={i}
                  className="p-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                      {ins.title}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveInsight({
                          category: "portfolio_insight",
                          title: ins.title,
                          body: ins.body,
                          confidencePct: aiInsights.confidencePct,
                        })
                      }
                      title="Save insight to library"
                      className="font-label text-[11px] text-light-primary dark:text-dark-primary hover:underline shrink-0 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    {ins.body}
                  </p>
                </div>
              ))}
            </div>

            {insightsError && (
              <p className="font-body text-body-sm text-light-error dark:text-dark-error">{insightsError}</p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRefreshInsights}
                disabled={insightsLoading}
                className="py-2 px-3 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-white/10 font-label text-label-sm text-light-primary dark:text-dark-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {insightsLoading ? "Generating..." : "Regenerate Insights"}
              </button>
              <button
                type="button"
                onClick={handleSummarizeNews}
                disabled={newsSummarizing}
                className="py-2 px-3 rounded-lg bg-dark-violet/15 border border-dark-violet/30 font-label text-label-sm text-light-violet dark:text-dark-violet hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {newsSummarizing ? "Summarizing..." : "Summarize News"}
              </button>
            </div>
          </article>
        </aside>

        {/* Right: Interactive Gemini Quantitative Analyst */}
        <section className="xl:col-span-8 fs-card p-5 flex flex-col gap-4 min-h-[540px] justify-between">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-light-outline-variant dark:border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px] text-light-violet dark:text-dark-violet">
                  auto_awesome
                </span>
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    Gemini Financial Intelligence Assistant
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Separates verified portfolio calculations from AI-generated explanations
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
              <div className="flex flex-col gap-3 py-2">
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Select a diagnostic prompt or enter a custom question grounded in your live NSE &amp; NASDAQ positions:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PROMPT_SUGGESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendQuestion(prompt)}
                      className="p-3.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 text-left font-body text-body-md hover:border-light-primary dark:hover:border-dark-primary transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 max-h-[420px] overflow-y-auto pr-1">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-4 rounded-xl border ${
                      msg.role === "user"
                        ? "bg-light-primary/10 dark:bg-dark-primary/10 border-dark-primary/30 self-end max-w-[85%]"
                        : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-white/10 self-start w-full"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {msg.role === "user" ? userName : "FinSight AI Explanation"}
                      </p>
                      {msg.role === "assistant" && (
                        <button
                          type="button"
                          disabled={savingId === msg.id}
                          onClick={() => handlePinMessage(msg)}
                          className="font-label text-[11px] text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                        >
                          {savingId === msg.id ? "Saving..." : "Save Insight"}
                        </button>
                      )}
                    </div>
                    <div className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="p-4 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
                    <p className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                      Analyzing verified portfolio &amp; market data...
                    </p>
                  </div>
                )}
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm"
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
            className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-white/10"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about sector concentration, INR/USD hedge, or risk-adjusted returns..."
                aria-label="Ask AI Intelligence"
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Analyze
              </button>
            </div>
            <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Disclaimer: AI responses interpret provided portfolio data and are for informational purposes only — not personalized financial advice or guaranteed returns.
            </p>
          </form>
        </section>
      </div>

      {/* Saved AI Insights Library */}
      <section className="fs-card p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Saved AI Insights ({savedInsights.length})
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Persisted AI briefings and portfolio explanations
            </p>
          </div>
        </div>
        {savedInsights.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No saved insights yet. Click &ldquo;Save&rdquo; on any insight or assistant explanation above.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedInsights.map((item) => (
              <article
                key={item.id}
                className="p-4 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-md">{item.title}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedInsight(item.id)}
                      className="font-label text-label-sm text-light-error dark:text-dark-error hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 whitespace-pre-wrap line-clamp-4">
                    {item.body}
                  </p>
                </div>
                <span className="font-mono text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {new Date(item.createdAt).toLocaleString()}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
