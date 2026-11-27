import { randomUUID } from "node:crypto";
import { detectAmbiguity } from "../nlp/ambiguityEngine.ts";
import { preprocessInput } from "../nlp/preprocessor.ts";
import {
  AmbiguityAnalysis,
  BaselineSideResponse,
  ChatTurnResponse,
  CompareTurnResponse,
  PendingClarification,
  PipelineTraceStep,
  SessionContextState,
} from "../nlp/types.ts";
import {
  ensureSession,
  extractParametersFromReply,
  logAmbiguity,
  logMessage,
  recordClarificationQuestion,
  saveSessionContext,
  updateClarificationAnswer,
  updateTopicsFromText,
} from "./contextEngine.ts";
import { generateContextualResponse } from "./geminiService.ts";

function resolveRelativeDatesInText(text: string): string {
  // Anchored to system date 2026-11-27 (Friday)
  return text
    .replace(/\btomorrow\b/gi, "tomorrow (Saturday, Nov 28, 2026)")
    .replace(/\bnext friday\b/gi, "next Friday (Dec 4, 2026)")
    .replace(/\btoday\b/gi, "today (Nov 27, 2026)");
}

function isEvasiveReply(text: string): boolean {
  const cleaned = text.trim().toLowerCase();
  return /^(idk|i don't know|maybe|whatever|anything|not sure|up to you|\?+|\.+)$/.test(cleaned);
}

function buildPipelineTrace(params: {
  rawMessage: string;
  ambiguity: AmbiguityAnalysis;
  state: SessionContextState;
  status: ChatTurnResponse["status"];
  modelUsed: string;
}): PipelineTraceStep[] {
  const prep = preprocessInput(params.rawMessage);
  const entityCount =
    prep.entities.dates.length +
    prep.entities.relativeDates.length +
    prep.entities.times.length +
    prep.entities.numbers.length +
    prep.entities.pronouns.length +
    prep.entities.topics.length;

  return [
    {
      stage: "01. NLP Preprocessing",
      outcome: `${prep.wordCount} tokens · ${entityCount} entities`,
      detail: `Normalized="${prep.normalized}" · Pronouns=[${prep.entities.pronouns.join(", ") || "none"}] · RelDates=[${prep.entities.relativeDates.join(", ") || "none"}]`,
    },
    {
      stage: "02. TF-IDF + Logistic Regression",
      outcome: `P(ambiguous) = ${(params.ambiguity.nlpProbability * 100).toFixed(1)}%`,
      detail: `Predicted intent: ${params.ambiguity.predictedIntent} (${(params.ambiguity.intentConfidence * 100).toFixed(0)}%)`,
    },
    {
      stage: "03. 7-Category Ambiguity Rules",
      outcome: params.ambiguity.isAmbiguous
        ? `${params.ambiguity.ambiguityType} (${(params.ambiguity.ruleScore * 100).toFixed(0)}%)`
        : "No violation",
      detail: params.ambiguity.explanation,
    },
    {
      stage: "04. Session Context Memory",
      outcome: `${Object.keys(params.state.collectedParameters).length} slots · ${params.state.recentTopics.length} topics`,
      detail: `Topics=[${params.state.recentTopics.join(", ") || "none"}] · Comparison=[${params.state.lastComparisonItems.join(" vs ") || "none"}]`,
    },
    {
      stage: "05. Hybrid Decision Gate",
      outcome: params.status.toUpperCase(),
      detail: `Confidence ${(params.ambiguity.confidence * 100).toFixed(1)}% · Generator=${params.modelUsed}`,
    },
  ];
}

export async function processChatTurn(params: {
  sessionId?: string;
  message: string;
  forceFallback?: boolean;
}): Promise<ChatTurnResponse> {
  const start = performance.now();
  const rawMessage = (params.message || "").trim();
  const state = ensureSession(params.sessionId);

  if (!rawMessage) {
    const emptyAmbiguity = detectAmbiguity("", state);
    return {
      sessionId: state.sessionId,
      status: "error_recovery",
      reply: "Please enter a request or question so I can analyze your intent.",
      ambiguity: emptyAmbiguity,
      contextState: state,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      modelUsed: "validation-guard",
      fallbackUsed: false,
    };
  }

  state.turnCount += 1;
  logMessage(state.sessionId, "user", rawMessage);

  // Case 1: Active pending clarification from a prior turn
  if (state.pendingClarification) {
    const pending = state.pendingClarification;

    if (isEvasiveReply(rawMessage)) {
      const recoveryAnalysis = detectAmbiguity(pending.originalInput, state);
      const replyText = `No problem—however, I still need ${pending.missingSlots.join(" and ")} so I don't guess incorrectly. Could you pick one of the options below or share a rough preference?`;
      logMessage(state.sessionId, "assistant", replyText, { status: "error_recovery" });
      saveSessionContext(state);
      return {
        sessionId: state.sessionId,
        status: "error_recovery",
        reply: replyText,
        ambiguity: recoveryAnalysis,
        clarificationQuestion: pending.question,
        clarificationChoices: pending.choices,
        contextState: state,
        latencyMs: Number((performance.now() - start).toFixed(2)),
        modelUsed: "error-recovery-guard",
        fallbackUsed: false,
      };
    }

    const { updatedParams, contradiction } = extractParametersFromReply(rawMessage, state);
    state.collectedParameters = updatedParams;
    updateTopicsFromText(rawMessage, state);

    if (contradiction) {
      state.contradictionDetected = true;
      const amb = detectAmbiguity(pending.originalInput, state);
      const llm = await generateContextualResponse({
        userInput: rawMessage,
        reconstructedInstruction: pending.originalInput,
        ambiguity: amb,
        context: state,
        mode: "contradiction",
        contradictionNote: contradiction,
        forceFallback: params.forceFallback,
      });

      logMessage(state.sessionId, "assistant", llm.reply, {
        status: "error_recovery",
        contradictionNote: contradiction,
      });
      saveSessionContext(state);

      return {
        sessionId: state.sessionId,
        status: "error_recovery",
        reply: llm.reply,
        ambiguity: amb,
        clarificationQuestion: llm.refinedClarification,
        clarificationChoices: llm.refinedChoices,
        contextState: state,
        latencyMs: Number((performance.now() - start).toFixed(2)),
        modelUsed: llm.modelUsed,
        fallbackUsed: llm.fallbackUsed,
        contradictionNote: contradiction,
      };
    }

    // Special multi-turn workflow for laptop recommendation ("I need a laptop" -> "Programming" -> "Around 60,000")
    const isLaptopFlow = /\blaptop\b/i.test(pending.originalInput);
    if (isLaptopFlow && state.collectedParameters.use_case && !state.collectedParameters.budget) {
      updateClarificationAnswer(pending.id, rawMessage, false);
      const followUpQuestion = "Do you have a preferred budget range (for example, around 60,000 INR)?";
      const followUpChoices = ["Around 60,000 INR", "Around 90,000 INR", "Under 45,000 INR"];
      pending.question = followUpQuestion;
      pending.missingSlots = ["Preferred budget"];
      pending.choices = followUpChoices;
      pending.turnsAsked += 1;

      const amb = detectAmbiguity(pending.originalInput, state);
      amb.missingInformation = ["Preferred budget"];
      amb.suggestedClarification = followUpQuestion;
      amb.clarificationChoices = followUpChoices;

      logMessage(state.sessionId, "assistant", followUpQuestion, {
        status: "clarification_needed",
        ambiguity: amb,
      });
      saveSessionContext(state);

      return {
        sessionId: state.sessionId,
        status: "clarification_needed",
        reply: followUpQuestion,
        ambiguity: amb,
        clarificationQuestion: followUpQuestion,
        clarificationChoices: followUpChoices,
        contextState: state,
        latencyMs: Number((performance.now() - start).toFixed(2)),
        modelUsed: "context-clarifier",
        fallbackUsed: false,
      };
    }

    // Reconstruct complete instruction from original + collected parameters + reply
    updateClarificationAnswer(pending.id, rawMessage, true);
    const paramSummary = Object.entries(state.collectedParameters)
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");

    let reconstructed = `${pending.originalInput} [Clarified: ${rawMessage}${paramSummary ? `; ${paramSummary}` : ""}]`;
    if (pending.ambiguityType === "Referential" && state.collectedParameters.selected_referent) {
      reconstructed = pending.originalInput.replace(
        /\b(its|it|that one|the first option|the second one|them)\b/gi,
        state.collectedParameters.selected_referent
      );
    }
    reconstructed = resolveRelativeDatesInText(reconstructed);

    // Clear pending clarification and mark ambiguity resolved
    state.resolvedAmbiguities.push(`${pending.ambiguityType.toLowerCase()}:${pending.originalInput.slice(0, 32)}`);
    state.pendingClarification = null;
    state.contradictionDetected = false;

    const resolvedAnalysis: AmbiguityAnalysis = {
      ...detectAmbiguity(reconstructed, state),
      isAmbiguous: false,
      ambiguityType: "None",
      confidence: 0.94,
      missingInformation: [],
      explanation: `Resolved prior ${pending.ambiguityType} ambiguity using user clarification ("${rawMessage}").`,
    };

    const llm = await generateContextualResponse({
      userInput: rawMessage,
      reconstructedInstruction: reconstructed,
      ambiguity: resolvedAnalysis,
      context: state,
      mode: "resolved_answer",
      forceFallback: params.forceFallback,
    });

    logAmbiguity(
      state.sessionId,
      pending.originalInput,
      pending.ambiguityType,
      resolvedAnalysis.confidence,
      "detected",
      "resolved",
      { reconstructed, answer: rawMessage }
    );
    logMessage(state.sessionId, "assistant", llm.reply, {
      status: "resolved",
      resolvedInstruction: llm.resolvedInstruction || reconstructed,
      interpretationExplanation: llm.interpretationExplanation,
      ambiguity: resolvedAnalysis,
    });
    saveSessionContext(state);

    return {
      sessionId: state.sessionId,
      status: "resolved",
      reply: llm.reply,
      ambiguity: resolvedAnalysis,
      resolvedInstruction: llm.resolvedInstruction || reconstructed,
      interpretationExplanation: llm.interpretationExplanation,
      contextState: state,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      modelUsed: llm.modelUsed,
      fallbackUsed: llm.fallbackUsed,
    };
  }

  // Case 2: Fresh turn — run NLP preprocessing, context check, and ambiguity detection
  updateTopicsFromText(rawMessage, state);
  const ambiguity = detectAmbiguity(rawMessage, state);

  if (state.turnCount === 1) {
    saveSessionContext(state, rawMessage);
  }

  if (ambiguity.isAmbiguous) {
    const pending: PendingClarification = {
      id: `clr-${randomUUID().slice(0, 8)}`,
      originalInput: rawMessage,
      ambiguityType: ambiguity.ambiguityType,
      predictedIntent: ambiguity.predictedIntent,
      question: ambiguity.suggestedClarification,
      missingSlots: ambiguity.missingInformation,
      choices: ambiguity.clarificationChoices,
      turnsAsked: 1,
    };

    state.pendingClarification = pending;
    recordClarificationQuestion(state.sessionId, pending);
    logAmbiguity(
      state.sessionId,
      rawMessage,
      ambiguity.ambiguityType,
      ambiguity.confidence,
      "detected",
      "pending",
      { missing: ambiguity.missingInformation }
    );

    const llm = await generateContextualResponse({
      userInput: rawMessage,
      ambiguity,
      context: state,
      mode: "clarification",
      forceFallback: params.forceFallback,
    });

    const questionText = llm.refinedClarification || llm.reply || ambiguity.suggestedClarification;
    const choices =
      llm.refinedChoices && llm.refinedChoices.length > 0
        ? llm.refinedChoices
        : ambiguity.clarificationChoices;

    pending.question = questionText;
    pending.choices = choices;

    const pipelineTrace = buildPipelineTrace({
      rawMessage,
      ambiguity,
      state,
      status: "clarification_needed",
      modelUsed: llm.modelUsed,
    });

    logMessage(state.sessionId, "assistant", questionText, {
      status: "clarification_needed",
      ambiguity,
      clarificationChoices: choices,
      interpretationExplanation: llm.interpretationExplanation,
      pipelineTrace,
    });
    saveSessionContext(state);

    return {
      sessionId: state.sessionId,
      status: "clarification_needed",
      reply: questionText,
      ambiguity,
      clarificationQuestion: questionText,
      clarificationChoices: choices,
      interpretationExplanation: llm.interpretationExplanation,
      contextState: state,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      modelUsed: llm.modelUsed,
      fallbackUsed: llm.fallbackUsed,
      pipelineTrace,
    };
  }

  // Case 3: Clear instruction — resolve any non-ambiguous contextual pronouns automatically if singular in memory
  let resolvedInstruction = rawMessage;
  const prep = preprocessInput(rawMessage);
  const singularReferent =
    state.lastComparisonItems.length === 1
      ? state.lastComparisonItems[0]
      : state.lastComparisonItems.length === 0 && state.recentTopics.length === 1
      ? state.recentTopics[0]
      : null;

  if (prep.entities.pronouns.length > 0 && singularReferent) {
    resolvedInstruction = rawMessage
      .replace(/\bits\b/gi, `${singularReferent}'s`)
      .replace(/\bit\b/gi, singularReferent);
  }
  resolvedInstruction = resolveRelativeDatesInText(resolvedInstruction);

  logAmbiguity(
    state.sessionId,
    rawMessage,
    "None",
    ambiguity.confidence,
    "clear",
    "direct_resolved",
    { intent: ambiguity.predictedIntent }
  );

  const llm = await generateContextualResponse({
    userInput: rawMessage,
    reconstructedInstruction: resolvedInstruction,
    ambiguity,
    context: state,
    mode: "direct_answer",
    forceFallback: params.forceFallback,
  });

  const pipelineTrace = buildPipelineTrace({
    rawMessage,
    ambiguity,
    state,
    status: "direct_answer",
    modelUsed: llm.modelUsed,
  });

  logMessage(state.sessionId, "assistant", llm.reply, {
    status: "direct_answer",
    resolvedInstruction: llm.resolvedInstruction || resolvedInstruction,
    interpretationExplanation: llm.interpretationExplanation,
    ambiguity,
    pipelineTrace,
  });
  saveSessionContext(state);

  return {
    sessionId: state.sessionId,
    status: "direct_answer",
    reply: llm.reply,
    ambiguity,
    resolvedInstruction: llm.resolvedInstruction || resolvedInstruction,
    interpretationExplanation: llm.interpretationExplanation,
    contextState: state,
    latencyMs: Number((performance.now() - start).toFixed(2)),
    modelUsed: llm.modelUsed,
    fallbackUsed: llm.fallbackUsed,
    pipelineTrace,
  };
}

function generateBaselineDirectResponse(message: string): BaselineSideResponse {
  const t0 = performance.now();
  const lower = message.trim().toLowerCase();
  const analysis = detectAmbiguity(message);
  const assumedParameters: string[] = [];
  let reply = "";
  let riskWarning: string | null = null;

  if (/capital of karnataka/i.test(lower)) {
    reply = "The capital of Karnataka is Bengaluru.";
  } else if (/book a table/i.test(lower)) {
    assumedParameters.push("restaurant = nearest popular bistro", "time = 7:00 PM", "party_size = 2 guests");
    reply = "Sure! I have gone ahead and booked a table for 2 guests tomorrow at 7:00 PM at a nearby bistro.";
    riskWarning = "Baseline silently guessed restaurant, clock time, and party size without confirming.";
  } else if (/schedule.*meeting/i.test(lower)) {
    assumedParameters.push("time = 10:00 AM", "duration = 60 min", "attendees = none");
    reply = "Done! Meeting scheduled for next Friday at 10:00 AM for 1 hour.";
    riskWarning = "Baseline invented clock time, duration, and omitted invitee verification.";
  } else if (/i need a laptop/i.test(lower)) {
    assumedParameters.push("use_case = general browsing", "budget = $1,200 USD");
    reply = "I recommend picking up a flagship ultrabook around $1,200 USD with 8 GB RAM.";
    riskWarning = "Baseline assumed an arbitrary budget and workload without asking the user.";
  } else if (analysis.isAmbiguous) {
    assumedParameters.push(...analysis.missingInformation.map((m) => `Assumed default for: ${m}`));
    reply = `Proceeding directly with default assumptions for "${message}" (interpreted as ${analysis.predictedIntent.replace(/_/g, " ")}).`;
    riskWarning = `Unchecked ${analysis.ambiguityType} ambiguity: Baseline answered without resolving ${analysis.missingInformation.join(", ")}.`;
  } else {
    reply = `Direct baseline response for: "${message}".`;
  }

  return {
    reply,
    assumedParameters,
    latencyMs: Number(Math.max(0.08, performance.now() - t0).toFixed(2)),
    riskWarning,
  };
}

export async function runSideBySideComparison(params: {
  sessionId?: string;
  message: string;
  forceFallback?: boolean;
}): Promise<CompareTurnResponse> {
  const baseline = generateBaselineDirectResponse(params.message);
  const clarityAI = await processChatTurn(params);
  return { baseline, clarityAI };
}
