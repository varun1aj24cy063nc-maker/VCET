export type AmbiguityCategory =
  | "None"
  | "Lexical"
  | "Syntactic"
  | "Semantic"
  | "Referential"
  | "Temporal"
  | "Contextual"
  | "Incomplete";

export interface ExtractedEntities {
  dates: string[];
  relativeDates: string[];
  times: string[];
  ambiguousTimes: string[];
  numbers: string[];
  currencies: string[];
  pronouns: string[];
  demonstratives: string[];
  topics: string[];
  locations: string[];
  emails: string[];
}

export interface PreprocessedInput {
  original: string;
  normalized: string;
  tokens: string[];
  lemmas: string[];
  bigrams: string[];
  wordCount: number;
  isQuestion: boolean;
  isPoliteWrapper: boolean;
  isImperative: boolean;
  entities: ExtractedEntities;
}

export interface AmbiguityAnalysis {
  isAmbiguous: boolean;
  ambiguityType: AmbiguityCategory;
  secondaryTypes: AmbiguityCategory[];
  confidence: number;
  nlpProbability: number;
  ruleScore: number;
  explanation: string;
  missingInformation: string[];
  suggestedClarification: string;
  clarificationChoices: string[];
  predictedIntent: string;
  intentConfidence: number;
  ordinaryVariationDetected: boolean;
}

export interface PendingClarification {
  id: string;
  originalInput: string;
  ambiguityType: AmbiguityCategory;
  predictedIntent: string;
  question: string;
  missingSlots: string[];
  choices: string[];
  turnsAsked: number;
}

export interface SessionContextState {
  sessionId: string;
  recentTopics: string[];
  lastComparisonItems: string[];
  collectedParameters: Record<string, string>;
  resolvedAmbiguities: string[];
  pendingClarification: PendingClarification | null;
  turnCount: number;
  contradictionDetected: boolean;
}

export interface PipelineTraceStep {
  stage: string;
  outcome: string;
  detail: string;
}

export interface ChatTurnResponse {
  sessionId: string;
  status: "direct_answer" | "clarification_needed" | "resolved" | "error_recovery";
  reply: string;
  ambiguity: AmbiguityAnalysis;
  resolvedInstruction?: string;
  interpretationExplanation?: string;
  clarificationQuestion?: string;
  clarificationChoices?: string[];
  contextState: SessionContextState;
  latencyMs: number;
  modelUsed: string;
  fallbackUsed: boolean;
  contradictionNote?: string;
  pipelineTrace?: PipelineTraceStep[];
}

export interface NlpInspectionResult {
  preprocessed: PreprocessedInput;
  analysis: AmbiguityAnalysis;
}

export interface ThresholdSweepPoint {
  threshold: number;
  precision: number;
  recall: number;
  f1Score: number;
  unnecessaryClarificationRate: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
}

export interface BaselineSideResponse {
  reply: string;
  assumedParameters: string[];
  latencyMs: number;
  riskWarning: string | null;
}

export interface CompareTurnResponse {
  clarityAI: ChatTurnResponse;
  baseline: BaselineSideResponse;
}

export interface SystemMetrics {
  systemName: "Baseline" | "ClarityAI";
  sampleSize: number;
  clearCount: number;
  ambiguousCount: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1Score: number;
  resolutionAccuracy: number;
  unnecessaryClarificationRate: number;
  avgClarificationTurns: number;
  avgLatencyMs: number;
}

export interface CategoryPerformance {
  category: AmbiguityCategory;
  total: number;
  baselineDetected: number;
  clarityDetected: number;
  clarityResolved: number;
  clarityRecall: number;
  clarityResolutionRate: number;
}

export interface FailureCaseRecord {
  testId: string;
  systemName: "Baseline" | "ClarityAI";
  originalInput: string;
  expectedLabel: string;
  predictedLabel: string;
  ambiguityCategory: string;
  expectedInterpretation: string;
  actualInterpretation: string;
  reasonForFailure: string;
  possibleImprovement: string;
}

export interface EvaluationRunSummary {
  experimentId: string;
  timestamp: string;
  sampleSize: number;
  randomSeed: number;
  baseline: SystemMetrics;
  clarityAI: SystemMetrics;
  categoryBreakdown: CategoryPerformance[];
  failures: FailureCaseRecord[];
  perCaseResults: Array<{
    id: string;
    inputText: string;
    expectedLabel: string;
    ambiguityCategory: string;
    baselinePredicted: string;
    baselineCorrect: boolean;
    clarityPredicted: string;
    clarityCategory: string;
    clarityCorrect: boolean;
    clarityResolved: boolean;
    clarityTurns: number;
    baselineLatencyMs: number;
    clarityLatencyMs: number;
  }>;
}
