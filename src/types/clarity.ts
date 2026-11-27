export type PageId = "landing" | "workspace" | "evaluation" | "lab" | "architecture";

export type AmbiguityCategory =
  | "None"
  | "Lexical"
  | "Syntactic"
  | "Semantic"
  | "Referential"
  | "Temporal"
  | "Contextual"
  | "Incomplete";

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
  preprocessed: {
    original: string;
    normalized: string;
    tokens: string[];
    lemmas: string[];
    bigrams: string[];
    wordCount: number;
    isQuestion: boolean;
    isPoliteWrapper: boolean;
    isImperative: boolean;
    entities: {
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
    };
  };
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

export interface EvaluationHistoryItem {
  experiment_id: string;
  system_name: string;
  metric_name: string;
  metric_value: number;
  sample_size: number;
  timestamp: string;
}

export interface SuiteTestCaseResult {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  latencyMs: number;
}

export interface SuiteRunResponse {
  total: number;
  passed: number;
  failed: number;
  totalLatencyMs: number;
  results: SuiteTestCaseResult[];
}

export interface SessionAuditData {
  ambiguityLogs: Array<{
    id: string;
    input_text: string;
    ambiguity_type: string;
    confidence: number;
    detected_status: string;
    resolved_status: string;
    created_at: string;
  }>;
  clarifications: Array<{
    id: string;
    question: string;
    user_answer: string | null;
    ambiguity_type: string;
    resolved: number;
    timestamp: string;
  }>;
}

export interface BatchAmbiguityItem {
  index: number;
  inputText: string;
  isAmbiguous: boolean;
  ambiguityType: AmbiguityCategory;
  confidence: number;
  nlpProbability: number;
  ruleScore: number;
  predictedIntent: string;
  missingInformation: string[];
  suggestedClarification: string;
  explanation: string;
  latencyMs: number;
}

export interface BatchAmbiguityResponse {
  total: number;
  ambiguousCount: number;
  clearCount: number;
  avgConfidence: number;
  items: BatchAmbiguityItem[];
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

export interface PerCaseEvalResult {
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
  perCaseResults: PerCaseEvalResult[];
}

export interface TestCaseRow {
  id: string;
  input_text: string;
  expected_label: string;
  ambiguity_category: string;
  expected_intent: string;
  missing_information: string;
  expected_clarification: string;
  expected_resolution: string;
  difficulty_level: string;
  simulated_user_reply: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  created_at: string;
  message_count: number;
}

export interface FeedbackStats {
  totalRatings: number;
  avgClarity: number | null;
  avgUsefulness: number | null;
  avgQuality: number | null;
  avgOverall: number | null;
}
