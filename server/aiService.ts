import { GoogleGenAI, Type } from "@google/genai";
import type { Holding, MarketNewsItem, QuantDiagnostics } from "../src/types/investment.ts";
import { computeQuantDiagnostics } from "./analytics.ts";

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey === "Gemini key") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add a valid Gemini API key in environment variables to run live AI analysis."
    );
  }
  return new GoogleGenAI({ apiKey });
}

export async function generatePortfolioInsights(input: {
  portfolioSummary: Record<string, unknown>;
  holdings: Holding[];
  fxRate: number;
}): Promise<{ confidencePct: number; insights: Array<{ title: string; body: string }> }> {
  const quantDiagnostics = await computeQuantDiagnostics(input.holdings, input.fxRate);
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: DEFAULT_MODEL,
    contents: `Analyze this multi-market (India NSE + US NASDAQ) portfolio snapshot and quantitative ML diagnostics to produce 2 high-signal insights grounded directly in the numbers provided. Clearly separate observed facts from probabilistic forward estimates. Keep each summary concise (1-2 sentences, max 36 words). Never invent stock prices, returns, or statistics, and never guarantee returns.

Portfolio Snapshot (Verified Calculations):
${JSON.stringify(input.portfolioSummary, null, 2)}

Quantitative ML Diagnostics (OLS Trends, Z-Score Anomalies, Probabilistic P10/P50/P90 Forecasts):
${JSON.stringify(quantDiagnostics, null, 2)}`,
    config: {
      systemInstruction:
        "You are FinSight AI's quantitative portfolio analyst. Ground every claim in exact portfolio metrics provided. Distinguish verified historical/current calculations from probabilistic forward estimates and never invent figures or promise guaranteed returns.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          confidencePct: {
            type: Type.INTEGER,
            description: "Model confidence percentage between 70 and 92.",
          },
          insights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: "Short insight title (3-6 words).",
                },
                body: {
                  type: Type.STRING,
                  description: "Concise quantitative analysis (1-2 sentences).",
                },
              },
              required: ["title", "body"],
            },
          },
        },
        required: ["confidencePct", "insights"],
      },
    },
  });

  const raw = (response.text ?? "{}").trim();
  const parsed = JSON.parse(raw) as {
    confidencePct?: number;
    insights?: Array<{ title: string; body: string }>;
  };

  return {
    confidencePct: typeof parsed.confidencePct === "number" ? parsed.confidencePct : 82,
    insights: Array.isArray(parsed.insights) ? parsed.insights.slice(0, 2) : [],
  };
}

export async function analyzePortfolioQuestion(input: {
  question: string;
  portfolioSummary: Record<string, unknown>;
  holdings: Holding[];
  fxRate: number;
  quantContext?: QuantDiagnostics;
  newsContext?: MarketNewsItem[];
  history?: Array<{ role: string; content: string }>;
}): Promise<string> {
  const quantDiagnostics =
    input.quantContext ?? (await computeQuantDiagnostics(input.holdings, input.fxRate));
  const ai = getGeminiClient();

  const historyContext = Array.isArray(input.history)
    ? input.history
        .slice(-6)
        .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
        .join("\n")
    : "";

  const newsSnippet =
    Array.isArray(input.newsContext) && input.newsContext.length > 0
      ? `\nRecent Market Headlines:\n${input.newsContext
          .slice(0, 5)
          .map((n) => `- [${n.source}] ${n.headline}`)
          .join("\n")}`
      : "";

  const prompt = `Verified Portfolio Metrics (Observed Facts):
${JSON.stringify(input.portfolioSummary, null, 2)}

Quantitative ML Diagnostics (Trends, Anomalies & P10/P50/P90 Scenarios):
${JSON.stringify(quantDiagnostics, null, 2)}
${newsSnippet}

${historyContext ? `Prior Conversation:\n${historyContext}\n\n` : ""}User Question: ${input.question}`;

  const response = await ai.models.generateContent({
    model: DEFAULT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        "You are FinSight AI, an institutional-grade quantitative investment intelligence assistant covering Indian (NSE) and US (NASDAQ) portfolios. Always structure your response into two clear sections: (1) Observed Portfolio Facts (referencing exact figures from the provided context) and (2) AI Interpretation & Risk Context (probabilistic, informational only). Never invent stock prices, returns, financial statements, or statistics not present in the context. Include a brief disclaimer that analysis is informational and not financial advice.",
    },
  });

  return response.text ?? "No analysis returned.";
}

export async function summarizeMarketNews(
  newsItems: MarketNewsItem[],
  portfolioSymbols: string[]
): Promise<{ summary: string; keyThemes: string[] }> {
  if (newsItems.length === 0) {
    throw new Error("No live financial news headlines available to summarize.");
  }
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: DEFAULT_MODEL,
    contents: `Summarize these recent financial news headlines concisely for an investor holding [${portfolioSymbols.join(
      ", "
    )}]. Do not invent facts outside these headlines.

Headlines:
${newsItems
  .slice(0, 8)
  .map((n, i) => `${i + 1}. [${n.source}] ${n.headline} — ${n.summary}`)
  .join("\n")}`,
    config: {
      systemInstruction:
        "You summarize provided financial headlines accurately without inventing prices or external facts. Return concise executive takeaways and 3 short theme tags.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          keyThemes: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["summary", "keyThemes"],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? "{}").trim()) as {
    summary?: string;
    keyThemes?: string[];
  };
  return {
    summary: parsed.summary || "Unable to summarize headlines.",
    keyThemes: Array.isArray(parsed.keyThemes) ? parsed.keyThemes.slice(0, 4) : [],
  };
}
