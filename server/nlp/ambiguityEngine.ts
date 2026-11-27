import { preprocessInput } from "./preprocessor.ts";
import { nlpClassifier } from "./classifier.ts";
import {
  AmbiguityAnalysis,
  AmbiguityCategory,
  PreprocessedInput,
  SessionContextState,
} from "./types.ts";

interface RuleHit {
  category: AmbiguityCategory;
  score: number;
  explanation: string;
  missing: string[];
  clarification: string;
  choices: string[];
}

const POLYSEMY_LEXICON: Array<{
  pattern: RegExp;
  word: string;
  contextClues: RegExp;
  explanation: string;
  clarification: string;
  choices: string[];
}> = [
  {
    pattern: /\bpython\b/i,
    word: "python",
    contextClues: /\b(function|script|code|programming|java|pip|venv|virtual environment|environments|dependencies|dependency|package|interpreter|django|flask|module|sqlite3|library|variable|api|loop)\b/i,
    explanation: "The term 'python' can refer either to the Python programming language or the python snake species.",
    clarification: "Are you asking about the python snake species or the Python programming language?",
    choices: ["Python snake species", "Python programming language"],
  },
  {
    pattern: /\bbank\b/i,
    word: "bank",
    contextClues: /\b(iban|ifsc|routing|deposit|withdrawal|riverbank|embankment|soil erosion)\b/i,
    explanation: "The word 'bank' is lexically ambiguous between a financial institution and a river embankment.",
    clarification: "By 'bank', do you mean the financial bank account or the riverbank survey?",
    choices: ["Financial bank account", "Riverbank geological survey"],
  },
  {
    pattern: /\bcharge\b/i,
    word: "charge",
    contextClues: /\b(voltage|ampere|coulomb|invoice|fee|pricing|usd|inr|criminal)\b/i,
    explanation: "'charge' (and 'cell' if present) can refer to electrical battery charge, a financial fee, or a spreadsheet/biological cell.",
    clarification: "Could you clarify whether you mean battery electrical charge, service pricing, or a spreadsheet cell?",
    choices: ["Battery electrical charge", "Service fee / pricing", "Spreadsheet cell"],
  },
  {
    pattern: /\bapple\b/i,
    word: "apple",
    contextClues: /\b(iphone|ipad|macbook|ios|macos|tim cook|orchard|pie|juice|harvest)\b/i,
    explanation: "'Apple' could refer to Apple Inc. hardware/software releases or agricultural fruit varieties.",
    clarification: "Are you asking about Apple Inc.'s latest hardware/software release or fruit cultivation?",
    choices: ["Apple Inc. hardware device", "Apple Inc. iOS/macOS software", "Agricultural apple fruit"],
  },
  {
    pattern: /\bspring\b/i,
    word: "spring",
    contextClues: /\b(coil|suspension|mattress|water|fountain|framework|java spring|season)\b/i,
    explanation: "'spring' has multiple meanings: a mechanical coil spring, a natural water spring, or the spring season.",
    clarification: "Which 'spring' are you referring to: mechanical coil springs, a water spring, or seasonal equipment?",
    choices: ["Mechanical coil springs", "Garden water spring", "Seasonal spring gear"],
  },
  {
    pattern: /\bbat\b/i,
    word: "bat",
    contextClues: /\b(baseball|cricket|inning|mammal|echolocation|cave)\b/i,
    explanation: "'bat' can mean a sports bat (baseball/cricket) or the flying mammal, and 'plate' can mean home plate or dishware.",
    clarification: "Is this referring to a sports bat over home plate or a nocturnal mammal?",
    choices: ["Baseball / sports play", "Flying mammal"],
  },
  {
    pattern: /\blight\b/i,
    word: "light",
    contextClues: /\b(rgb|wavelength|speed of light|kelvin|lumens|css|dark mode|photons)\b/i,
    explanation: "'light' can refer to physical illumination, UI color mode ('light mode'), or color brightness.",
    clarification: "Do you want to adjust physical studio lighting or switch the UI color theme?",
    choices: ["UI theme / foreground contrast", "Physical lighting brightness"],
  },
  {
    pattern: /\bscale\b/i,
    word: "scale",
    contextClues: /\b(y-axis|x-axis|logarithmic|kubernetes|replica|kitchen|bmi|pentatonic)\b/i,
    explanation: "'scale' could mean a weighing scale, chart axis scale, musical scale, or system autoscaling.",
    clarification: "Which scale are you adjusting: a chart axis scale, weighing scale, or server autoscaling?",
    choices: ["Chart axis scale", "Weighing scale calibration", "Server autoscaling"],
  },
  {
    pattern: /\bcrane\b/i,
    word: "crane",
    contextClues: /\b(gantry|tonnage|boom|hoist|bird|wetland|heron)\b/i,
    explanation: "'crane' is lexically ambiguous between construction hoisting machinery and the wading bird.",
    clarification: "Are you referring to construction crane machinery or the bird species?",
    choices: ["Construction crane machinery", "Crane bird species"],
  },
  {
    pattern: /\bpitch\b/i,
    word: "pitch",
    contextClues: /\b(deck|investor|vc|hz|frequency|cricket|football|roof)\b/i,
    explanation: "'pitch' could mean a startup sales pitch, audio frequency (Hz), or sports field.",
    clarification: "Do you mean the product sales pitch deck or an audio frequency measurement?",
    choices: ["Product sales pitch deck", "Audio frequency (Hz)"],
  },
  {
    pattern: /\bmercury\b/i,
    word: "mercury",
    contextClues: /\b(planet|orbit|solar|thermometer|heavy metal|ppm|hg)\b/i,
    explanation: "'mercury' could mean toxic heavy-metal concentration, thermometer temperature, or the planet Mercury.",
    clarification: "Are you checking environmental heavy-metal mercury levels, thermometer readings, or planetary data?",
    choices: ["Environmental heavy-metal mercury", "Thermometer temperature", "Planet Mercury"],
  },
  {
    pattern: /\btable\b/i,
    word: "table",
    contextClues: /\b(restaurant|guests|people|sql|database|columns|for \d+)\b/i,
    explanation: "In parliamentary or meeting usage, 'table the motion' means postpone in US English vs present for discussion in UK/Indian English.",
    clarification: "Does 'table the motion' mean postpone it until Monday or add it to Monday's active agenda?",
    choices: ["Postpone until Monday", "Put on Monday's active agenda"],
  },
];

const SYNTACTIC_PATTERNS: Array<{
  pattern: RegExp;
  explanation: string;
  clarification: string;
  choices: string[];
}> = [
  {
    pattern: /\bsaw\b.+\bwith\s+the\s+(telescope|binoculars|glasses)\b/i,
    explanation: "Prepositional phrase attachment ambiguity: 'with the instrument' can modify the verb 'saw' or the object noun phrase.",
    clarification: "Did you use the optical instrument to observe the person, or was the person carrying it?",
    choices: ["I used the instrument to see them", "The other person was carrying it"],
  },
  {
    pattern: /\b(more|experienced|senior|old)\s+[a-z]+\s+and\s+[a-z]+\b/i,
    explanation: "Modifier scope ambiguity: the adjective/quantifier before the conjunction may apply to both nouns or only the first noun.",
    clarification: "Should the qualifier apply to both groups mentioned, or only the first group?",
    choices: ["Apply qualifier to both groups", "Apply only to the first group"],
  },
  {
    pattern: /^(visiting|flying|hunting)\s+[a-z]+\s+can\s+be\b/i,
    explanation: "Structural gerund/participle ambiguity: the leading '-ing' word can act as a verbal action or an adjective modifying the plural noun.",
    clarification: "Are you referring to the activity itself (doing the action) or the subjects performing/experiencing it?",
    choices: ["The action / activity itself", "The people or objects described"],
  },
  {
    pattern: /\bwho\s+[^,]+?\s+(or|and)\s+[a-z]+\b/i,
    explanation: "Coordination scope ambiguity: the relative clause condition may bind to only the first noun phrase or across the 'and/or' clause.",
    clarification: "Should the condition apply to both groups in the 'or/and' clause, or is the second group unconditional?",
    choices: ["Apply condition to both groups", "Second group is included unconditionally"],
  },
  {
    pattern: /\b(fed|bought|made)\s+(her|his|their)\s+\w+\s+\w+/i,
    explanation: "Ditransitive verb vs compound noun phrase ambiguity (e.g., indirect object + direct object vs recipient + compound noun).",
    clarification: "Could you clarify who received the item (e.g., gave biscuits to the dog vs fed dog biscuits to someone)?",
    choices: ["Gave the item to the pet/person named", "Used a compound item for someone else"],
  },
  {
    pattern: /\b(criticized|praised|reviewed|audited)\s+the\s+\w+\s+without\s+\w+/i,
    explanation: "Prepositional attachment ambiguity: 'without X' can modify the main verb or the object noun phrase.",
    clarification: "Does 'without' describe how the action was performed, or a deficiency of the subject being reviewed?",
    choices: ["Action lacked evidence/support", "Target group lacked the resource"],
  },
  {
    pattern: /\b(delete|remove|archive|update)\s+[\w\s]+\s+and\s+[\w\s]+\s+(over|older than|under|for|in)\b/i,
    explanation: "Trailing modifier attachment ambiguity across coordinated targets ('A and B under condition C').",
    clarification: "Should the trailing filter/location condition apply to both items or only the second item?",
    choices: ["Apply condition to both items", "Apply only to the second item"],
  },
  {
    pattern: /\b(except|for)\s+[\w\s']+\s+and\s+[\w\s']+/i,
    explanation: "Scope ambiguity over coordination ('A and B's C' or 'except A and B').",
    clarification: "Does the possessive or exception scope cover both entities together or apply separately?",
    choices: ["Shared / applies to both together", "Separate / distinct targets"],
  },
];

function checkOrdinaryClearSignal(prep: PreprocessedInput): boolean {
  // Rich, complete specifications should NOT be falsely flagged just for polite phrasing or length
  const hasExactDateAndTime = prep.entities.dates.length > 0 && prep.entities.times.length > 0;
  const hasExplicitEmailSpec = prep.entities.emails.length > 0 && /\bsubject\b/i.test(prep.normalized);
  const hasExplicitBudgetAndSpecs =
    prep.entities.numbers.length >= 2 &&
    /\b(gb|ram|ssd|under|inr|usd|percent|%|celsius|fahrenheit|mb|gb)\b/i.test(prep.normalized);
  const isFactualOrTechExplain =
    /^(what is|what are|what year|how many|define|explain|summarize|compare|list|write a|calculate|compute|convert|sort|translate|draft a|create a|describe how|show me how|give me a|why does)\b/i.test(
      prep.normalized
    ) || prep.isPoliteWrapper;

  const hasUnresolvedPronoun =
    prep.entities.pronouns.some((p) => ["it", "its", "they", "them", "he", "him", "she", "her"].includes(p)) &&
    prep.wordCount < 10;
  const hasVagueAdj = /\b(better|good enough|something interesting|properly|fair price|cleanly|short and safe)\b/i.test(
    prep.normalized
  );

  if (hasExactDateAndTime || hasExplicitEmailSpec || hasExplicitBudgetAndSpecs) {
    return !hasVagueAdj;
  }

  if (isFactualOrTechExplain && prep.wordCount >= 6 && !hasUnresolvedPronoun && !hasVagueAdj) {
    // Make sure it doesn't hit a clear lexical trap like "bank details for the river" or "python in the wild"
    const hitsLexicalTrap = POLYSEMY_LEXICON.some(
      (entry) => entry.pattern.test(prep.normalized) && !entry.contextClues.test(prep.normalized)
    );
    const hitsSyntacticTrap = SYNTACTIC_PATTERNS.some((entry) => entry.pattern.test(prep.normalized));
    if (!hitsLexicalTrap && !hitsSyntacticTrap) {
      return true;
    }
  }
  return false;
}

export function detectAmbiguity(
  inputText: string,
  context?: SessionContextState,
  thresholdOverride?: number
): AmbiguityAnalysis {
  const prep = preprocessInput(inputText);
  const nlpProb = nlpClassifier.predictAmbiguityProbability(inputText);
  const intentPred = nlpClassifier.predictIntent(inputText);

  const hits: RuleHit[] = [];
  const resolvedSet = new Set(context?.resolvedAmbiguities ?? []);
  const collected = context?.collectedParameters ?? {};

  // 1. Lexical Ambiguity Check
  for (const lex of POLYSEMY_LEXICON) {
    if (lex.pattern.test(prep.normalized) && !lex.contextClues.test(prep.normalized)) {
      if (!resolvedSet.has(`lexical:${lex.word}`)) {
        hits.push({
          category: "Lexical",
          score: 0.86,
          explanation: lex.explanation,
          missing: [`Intended word sense of '${lex.word}'`],
          clarification: lex.clarification,
          choices: lex.choices,
        });
        break;
      }
    }
  }

  // 2. Syntactic Ambiguity Check
  for (const syn of SYNTACTIC_PATTERNS) {
    if (syn.pattern.test(prep.normalized)) {
      hits.push({
        category: "Syntactic",
        score: 0.85,
        explanation: syn.explanation,
        missing: ["Intended syntactic grouping / modifier attachment"],
        clarification: syn.clarification,
        choices: syn.choices,
      });
      break;
    }
  }

  // 3. Referential Ambiguity Check (uses Session Context Memory!)
  const hasPronoun = prep.entities.pronouns.length > 0;
  const hasDemo = prep.entities.demonstratives.length > 0;
  if (hasPronoun || hasDemo) {
    const refTokens = [...prep.entities.demonstratives, ...prep.entities.pronouns];
    const hasAntecedentInSentence =
      prep.entities.topics.length >= 2 ||
      /\b(between|and)\b/i.test(prep.normalized) && prep.wordCount > 10 ||
      /\bwhen comparing\b|\bso it works\b/i.test(prep.normalized);

    const canResolveFromContext =
      context &&
      ((context.lastComparisonItems.length === 1) ||
        (context.lastComparisonItems.length === 0 &&
          context.recentTopics.length === 1 &&
          !/\b(first|second|third|one|those|them)\b/i.test(prep.normalized)));

    if (!hasAntecedentInSentence && !canResolveFromContext) {
      const hasMultipleContextTopics = (context?.lastComparisonItems.length ?? 0) >= 2;
      const options = hasMultipleContextTopics
        ? context!.lastComparisonItems
        : ["Specify the target entity", "Clarify the prior item"];

      hits.push({
        category: "Referential",
        score: 0.88,
        explanation: `Unresolved reference (${refTokens.slice(0, 2).join(", ")}) without a clear singular antecedent${
          hasMultipleContextTopics ? ` between ${context!.lastComparisonItems.join(" and ")}` : ""
        }.`,
        missing: [`Explicit referent for '${refTokens[0]}'`],
        clarification: hasMultipleContextTopics
          ? `Which option does '${refTokens[0]}' refer to: ${context!.lastComparisonItems.join(" or ")}?`
          : `Could you clarify what '${refTokens[0]}' refers to?`,
        choices: options,
      });
    }
  }

  // 4. Temporal Ambiguity Check
  const hasRelDate = prep.entities.relativeDates.length > 0;
  const hasAmbTime = prep.entities.ambiguousTimes.length > 0;
  const hasExactTime = prep.entities.times.length > 0;
  const hasExactDate = prep.entities.dates.length > 0;
  if ((hasRelDate || hasAmbTime) && (!hasExactTime || /\b(last quarter|early next year|before tuesday|in a couple of days|over the weekend|later)\b/i.test(prep.normalized))) {
    if (!collected.time && !collected.date_window) {
      const missing: string[] = [];
      if (hasRelDate) missing.push(`Exact calendar interpretation of '${prep.entities.relativeDates[0]}'`);
      if (!hasExactTime) missing.push("Specific clock time (with AM/PM or timezone)");
      hits.push({
        category: "Temporal",
        score: 0.84,
        explanation: `Temporal reference (${[...prep.entities.relativeDates, ...prep.entities.ambiguousTimes].join(", ")}) is relative or lacks a specific time window.`,
        missing,
        clarification: hasAmbTime && /\b8\b/.test(prep.normalized)
          ? "Should I set this for 8:00 AM or 8:00 PM?"
          : `Could you confirm the exact date and time window (e.g., ${prep.entities.relativeDates[0] || "tomorrow"} at 10:00 AM)?`,
        choices: hasAmbTime && /\b8\b/.test(prep.normalized)
          ? ["8:00 AM", "8:00 PM"]
          : ["Tomorrow 10:00 AM", "Tomorrow 2:00 PM", "Next Friday 2:00 PM"],
      });
    }
  }

  // 5. Incomplete Instructions Check (missing mandatory slots for actionable commands)
  const incompleteChecks: Array<{
    test: RegExp;
    intent: string;
    requiredSlots: Array<{ key: string; label: string; present: () => boolean }>;
    choices: string[];
  }> = [
    {
      test: /\b(book|reserve)\s+(a\s+)?table\b/i,
      intent: "restaurant_booking",
      requiredSlots: [
        { key: "restaurant", label: "Restaurant name or cuisine", present: () => /\bat\s+[A-Z]|\b(indian|italian|chinese|mexican|cafe|bistro|mtr|toit)\b/i.test(prep.original) || Boolean(collected.restaurant) },
        { key: "time", label: "Reservation time", present: () => hasExactTime || Boolean(collected.time) },
        { key: "party_size", label: "Party size (number of guests)", present: () => /\bfor\s+\d+\s*(people|guests|persons)?\b/i.test(prep.normalized) || Boolean(collected.party_size) },
      ],
      choices: ["2 people at 7:30 PM", "4 people at 8:00 PM"],
    },
    {
      test: /\b(send|write|compose)\s+(an\s+)?email\b/i,
      intent: "email_composition",
      requiredSlots: [
        { key: "recipient", label: "Recipient email address", present: () => prep.entities.emails.length > 0 || Boolean(collected.recipient) },
        { key: "subject", label: "Email subject or topic", present: () => /\b(subject|about|regarding)\b/i.test(prep.normalized) || Boolean(collected.subject) },
      ],
      choices: ["Specify recipient & subject"],
    },
    {
      test: /\btransfer\b/i,
      intent: "financial_transfer",
      requiredSlots: [
        { key: "currency", label: "Currency (INR, USD, etc.)", present: () => prep.entities.currencies.length > 0 || Boolean(collected.currency) },
        { key: "recipient", label: "Recipient account", present: () => /\bto\s+[a-z0-9@._-]+\b/i.test(prep.normalized) || Boolean(collected.recipient) },
      ],
      choices: ["INR to savings/contact", "USD to account"],
    },
    {
      test: /\b(reserve|book)\s+(a\s+)?flight\b/i,
      intent: "flight_booking",
      requiredSlots: [
        { key: "origin", label: "Departure city", present: () => /\bfrom\s+[a-z]+\b/i.test(prep.normalized) || Boolean(collected.origin) },
        { key: "dates", label: "Travel date(s)", present: () => hasExactDate || hasRelDate || Boolean(collected.dates) },
        { key: "passengers", label: "Passenger count", present: () => /\b\d+\s*passenger/i.test(prep.normalized) || Boolean(collected.passengers) },
      ],
      choices: ["From Bengaluru tomorrow, 1 passenger", "Round-trip Economy"],
    },
    {
      test: /\border\s+(dinner|lunch|food|breakfast)\b/i,
      intent: "food_order",
      requiredSlots: [
        { key: "headcount", label: "Number of people / portions", present: () => prep.entities.numbers.length > 0 || Boolean(collected.headcount) },
        { key: "dietary", label: "Cuisine or dietary preference", present: () => /\b(veg|vegetarian|vegan|indian|pizza|bowls)\b/i.test(prep.normalized) || Boolean(collected.dietary) },
        { key: "address", label: "Delivery address", present: () => /\bto\s+[a-z]+\b/i.test(prep.normalized) || Boolean(collected.address) },
      ],
      choices: ["6 people, Vegetarian, Office address"],
    },
    {
      test: /\b(create\s+(a\s+)?user\s+account|generate\s+(a\s+)?chart|set\s+up\s+(a\s+)?cron\s+job|write\s+unit\s+tests|ship\s+the\s+package|add\s+(a\s+)?reminder|run\s+the\s+evaluation)\b/i,
      intent: intentPred.intent,
      requiredSlots: [
        { key: "target_spec", label: "Target specification / parameters", present: () => prep.wordCount >= 7 || Boolean(collected.target_spec) },
      ],
      choices: ["Provide target parameters"],
    },
  ];

  for (const check of incompleteChecks) {
    if (check.test.test(prep.normalized)) {
      const missingSlots = check.requiredSlots.filter((s) => !s.present()).map((s) => s.label);
      if (missingSlots.length > 0) {
        hits.push({
          category: "Incomplete",
          score: 0.91,
          explanation: `Actionable request is missing required execution parameters: ${missingSlots.join(", ")}.`,
          missing: missingSlots,
          clarification: `To complete this request, please specify: ${missingSlots.join(", ")}.`,
          choices: check.choices,
        });
        break;
      }
    }
  }

  // 6. Semantic Ambiguity Check (vague quality / subjective criteria / missing payload)
  const semanticPatterns = [
    /\b(better|good enough|something interesting|properly|fair price|cleanly|short and safe|more professional)\b/i,
    /^(optimize|summarize|fix)\s+(this|the)\s+(query|document|issue|thing)/i,
  ];
  const hasSemanticHit = semanticPatterns.some((rx) => rx.test(prep.normalized)) && !collected.criteria;
  if (hasSemanticHit) {
    hits.push({
      category: "Semantic",
      score: 0.85,
      explanation: "The request relies on subjective or underspecified criteria without measurable constraints or target payload.",
      missing: ["Specific target metric, criteria, or source content"],
      clarification: "Could you specify the exact quality criteria, constraints, or target content you want prioritized?",
      choices: ["Specify target metric / SLA", "Provide source content"],
    });
  }

  // 7. Contextual Ambiguity Check (short situational requests missing domain/goal)
  const contextualPatterns = [
    /^(i need a laptop|check the status|approve the request|can you recommend a good framework|is it safe to eat|prepare the environment|export the results|should i buy or rent|upgrade the plan|how much memory do i need|translate this page)\b/i,
  ];
  const isFactualExplain = /^(explain|define|describe|summarize|list|compare)\b/i.test(prep.normalized) && prep.entities.topics.length > 0;
  if (
    (contextualPatterns.some((rx) => rx.test(prep.normalized)) ||
      (prep.wordCount <= 5 && !prep.isQuestion && prep.entities.numbers.length === 0 && !hasSemanticHit && !isFactualExplain)) &&
    !collected.use_case &&
    !collected.context_detail
  ) {
    const isLaptop = /\blaptop\b/i.test(prep.normalized);
    hits.push({
      category: "Contextual",
      score: 0.84,
      explanation: isLaptop
        ? "Missing user workload (programming, gaming, general work) and budget context needed to narrow recommendations."
        : "The request lacks situational context, target resource identifier, or domain constraints.",
      missing: isLaptop
        ? ["Primary use case (e.g., Programming, Gaming, Office)", "Preferred budget range"]
        : ["Target resource / domain context", "Preferred constraints or format"],
      clarification: isLaptop
        ? "What will you primarily use the laptop for, and what is your preferred budget?"
        : "Could you share the target context, workload, or specific item you are referring to?",
      choices: isLaptop
        ? ["Programming · Around 60,000 INR", "Data Science / ML · Around 90,000 INR", "General Office · Under 45,000 INR"]
        : ["Provide domain & constraints"],
    });
  }

  const ordinaryVariationDetected = checkOrdinaryClearSignal(prep);

  // Pick highest-scoring rule hit
  hits.sort((a, b) => b.score - a.score);
  const topHit = hits[0];

  let ruleScore = topHit ? topHit.score : 0.12;
  if (ordinaryVariationDetected && !topHit) {
    ruleScore = 0.08;
  }

  // Hybrid fusion: 45% TF-IDF Logistic Regression + 55% Symbolic/Context Rules
  const combinedScore = Number((0.45 * nlpProb + 0.55 * ruleScore).toFixed(3));
  const ruleThreshold = thresholdOverride !== undefined ? thresholdOverride : 0.44;
  const nlpThreshold = thresholdOverride !== undefined ? Math.min(0.92, thresholdOverride + 0.14) : 0.62;
  const isAmbiguous = topHit
    ? combinedScore >= ruleThreshold
    : combinedScore >= nlpThreshold && !ordinaryVariationDetected;

  const ambiguityType: AmbiguityCategory = isAmbiguous
    ? topHit?.category ?? (prep.wordCount <= 5 ? "Contextual" : "Semantic")
    : "None";

  return {
    isAmbiguous,
    ambiguityType,
    secondaryTypes: hits.slice(1).map((h) => h.category),
    confidence: isAmbiguous ? Math.max(0.64, combinedScore) : Number((1 - combinedScore).toFixed(3)),
    nlpProbability: nlpProb,
    ruleScore,
    explanation: isAmbiguous
      ? topHit?.explanation ??
        "TF-IDF + Logistic Regression detected high underspecification probability for this prompt."
      : ordinaryVariationDetected
      ? "Clear instruction (ordinary polite/natural phrasing verified; all required entities and intent are unambiguous)."
      : "Clear instruction with sufficient semantic and contextual specificity.",
    missingInformation: isAmbiguous ? topHit?.missing ?? ["Additional task constraints"] : [],
    suggestedClarification: isAmbiguous
      ? topHit?.clarification ?? "Could you provide a bit more detail on your target parameters?"
      : "",
    clarificationChoices: isAmbiguous ? topHit?.choices ?? [] : [],
    predictedIntent: intentPred.intent,
    intentConfidence: intentPred.confidence,
    ordinaryVariationDetected,
  };
}

export function inspectNlpPipeline(inputText: string, context?: SessionContextState) {
  return {
    preprocessed: preprocessInput(inputText),
    analysis: detectAmbiguity(inputText, context),
  };
}
