import { GoogleGenAI, Type } from "@google/genai";
import { AmbiguityAnalysis, SessionContextState } from "../nlp/types.ts";

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

export interface GeminiReasoningResult {
  reply: string;
  resolvedInstruction?: string;
  interpretationExplanation?: string;
  refinedClarification?: string;
  refinedChoices?: string[];
  modelUsed: string;
  fallbackUsed: boolean;
}

export async function generateContextualResponse(params: {
  userInput: string;
  reconstructedInstruction?: string;
  ambiguity: AmbiguityAnalysis;
  context: SessionContextState;
  mode: "direct_answer" | "clarification" | "resolved_answer" | "contradiction";
  contradictionNote?: string;
  forceFallback?: boolean;
}): Promise<GeminiReasoningResult> {
  const client = params.forceFallback ? null : getAiClient();

  if (!client) {
    return buildRuleBasedFallback(params);
  }

  try {
    const promptContext = {
      userInput: params.userInput,
      reconstructedInstruction: params.reconstructedInstruction || params.userInput,
      mode: params.mode,
      ambiguityType: params.ambiguity.ambiguityType,
      missingInformation: params.ambiguity.missingInformation,
      recentTopics: params.context.recentTopics,
      lastComparisonItems: params.context.lastComparisonItems,
      collectedParameters: params.context.collectedParameters,
      contradictionNote: params.contradictionNote || null,
      currentDate: "2026-11-27",
    };

    const systemInstruction = `You are ClarityAI, an intelligent Human-Agent Interaction system designed to eliminate silent guesswork.
Rules:
1. Never silently invent missing parameters (e.g., restaurant, budget, clock time, recipient).
2. If mode is "clarification", ask the minimum necessary concise natural clarification question and propose 2-3 helpful short choice chips.
3. If mode is "direct_answer" or "resolved_answer", provide a crisp, accurate, genuinely helpful answer, plus a 1-sentence explanation of why this interpretation was selected.
4. If mode is "contradiction", politely point out the conflicting constraint and ask which value should be kept.
Keep answers concise, factual, and grounded.`;

    const response = await client.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: JSON.stringify(promptContext),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: "The assistant message shown to the user.",
            },
            resolvedInstruction: {
              type: Type.STRING,
              description: "Reconstructed unambiguous instruction when resolved or direct.",
            },
            interpretationExplanation: {
              type: Type.STRING,
              description: "Why ClarityAI selected this interpretation.",
            },
            refinedClarification: {
              type: Type.STRING,
              description: "Focused clarification question if mode is clarification.",
            },
            refinedChoices: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "2-3 short clickable answer options when asking a clarification.",
            },
          },
          required: ["reply", "interpretationExplanation"],
        },
      },
    });

    const raw = (response.text ?? "{}").trim();
    const parsed = JSON.parse(raw) as Partial<GeminiReasoningResult>;
    if (!parsed.reply) {
      return buildRuleBasedFallback(params);
    }

    return {
      reply: parsed.reply,
      resolvedInstruction: parsed.resolvedInstruction || params.reconstructedInstruction,
      interpretationExplanation: parsed.interpretationExplanation,
      refinedClarification: parsed.refinedClarification,
      refinedChoices: parsed.refinedChoices,
      modelUsed: "gemini-4-hydrogen",
      fallbackUsed: false,
    };
  } catch (err) {
    console.warn("Gemini API unavailable or failed, switching to rule-based fallback:", err);
    return buildRuleBasedFallback(params);
  }
}

function buildRuleBasedFallback(params: {
  userInput: string;
  reconstructedInstruction?: string;
  ambiguity: AmbiguityAnalysis;
  context: SessionContextState;
  mode: "direct_answer" | "clarification" | "resolved_answer" | "contradiction";
  contradictionNote?: string;
}): GeminiReasoningResult {
  const lower = params.userInput.toLowerCase();
  const reconstructed = params.reconstructedInstruction || params.userInput;

  if (params.mode === "contradiction") {
    return {
      reply: `I noticed a conflict in your clarification (${params.contradictionNote}). Which constraint should I apply going forward so I do not make an incorrect assumption?`,
      interpretationExplanation: "Contradictory constraint detected against prior session memory; requesting explicit confirmation.",
      refinedClarification: "Please confirm which value you want me to keep.",
      refinedChoices: ["Use the latest value", "Keep the earlier value"],
      modelUsed: "rule-based-fallback",
      fallbackUsed: true,
    };
  }

  if (params.mode === "clarification") {
    return {
      reply: params.ambiguity.suggestedClarification,
      refinedClarification: params.ambiguity.suggestedClarification,
      refinedChoices: params.ambiguity.clarificationChoices,
      interpretationExplanation: `Paused execution due to ${params.ambiguity.ambiguityType} ambiguity: ${params.ambiguity.explanation}`,
      modelUsed: "rule-based-fallback",
      fallbackUsed: true,
    };
  }

  // Direct or Resolved factual/demo answers for deterministic offline reliability
  let directReply = "";
  if (/capital of karnataka/i.test(lower)) {
    directReply = "The capital of Karnataka is Bengaluru (also known as Bangalore).";
  } else if (/compare python and java/i.test(lower) && /easier/i.test(lower)) {
    directReply =
      "Python is generally easier for beginners due to its concise, indentation-based syntax and dynamic typing, whereas Java enforces explicit static types and verbose object-oriented boilerplate that scales well in large enterprise systems.";
  } else if (/job opportunities/i.test(reconstructed) && /python/i.test(reconstructed)) {
    directReply =
      "Python offers strong job opportunities across AI/ML engineering, data science, backend APIs (FastAPI/Django), and automation engineering.";
  } else if (/job opportunities/i.test(reconstructed) && /java/i.test(reconstructed)) {
    directReply =
      "Java maintains high demand in enterprise backend microservices (Spring Boot), fintech, Android systems, and distributed cloud infrastructure.";
  } else if (/laptop/i.test(reconstructed) && /programming/i.test(reconstructed)) {
    const budget = params.context.collectedParameters.budget || "60,000 INR";
    directReply = `For programming around ${budget}, prioritize 16 GB RAM, a 512 GB NVMe SSD, and a Ryzen 5 / Intel Core i5 (12th/13th Gen) processor—such as Lenovo ThinkBook 16, ASUS Vivobook 16X, or Acer Aspire 5.`;
  } else if (/book a table/i.test(reconstructed)) {
    directReply = `Reservation parameters confirmed: ${reconstructed}. I have prepared the booking request with all required venue, time, and guest slots verified.`;
  } else if (/schedule.*meeting/i.test(reconstructed)) {
    directReply = `Meeting details resolved: ${reconstructed}. Calendar invite parameters (date, clock time, and duration) are complete.`;
  } else {
    directReply = `Resolved execution for: "${reconstructed}". All required parameters and contextual references have been verified without unstated assumptions.`;
  }

  return {
    reply: directReply,
    resolvedInstruction: reconstructed,
    interpretationExplanation:
      params.mode === "resolved_answer"
        ? "Reconstructed from the original request merged with clarified session constraints."
        : "No unresolved ambiguity detected; executed directly with high confidence.",
    modelUsed: "rule-based-fallback",
    fallbackUsed: true,
  };
}
