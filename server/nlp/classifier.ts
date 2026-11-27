import { preprocessInput } from "./preprocessor.ts";

interface TrainingSample {
  text: string;
  ambiguous: 0 | 1;
  intent: string;
}

// Independent labeled training corpus (kept strictly disjoint from datasets/ambiguity_dataset.csv)
const TRAINING_CORPUS: TrainingSample[] = [
  // CLEAR training samples
  { text: "What is the population of Tokyo Japan?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Could you tell me the capital of Tamil Nadu?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Convert 100 kilometers to miles.", ambiguous: 0, intent: "unit_conversion" },
  { text: "Write a JavaScript function to reverse an array.", ambiguous: 0, intent: "code_generation" },
  { text: "Explain the difference between RAM and SSD storage.", ambiguous: 0, intent: "concept_explanation" },
  { text: "Book a table for 3 people at Empire Restaurant Koramangala on Saturday Dec 5 at 8:00 PM.", ambiguous: 0, intent: "restaurant_booking" },
  { text: "Schedule a 45-minute design review with Arjun via Zoom on Tuesday Dec 1 at 3:00 PM IST.", ambiguous: 0, intent: "calendar_scheduling" },
  { text: "Recommend two gaming laptops under 85000 INR with RTX 4060 GPU and 16 GB RAM.", ambiguous: 0, intent: "product_recommendation" },
  { text: "Send an email to hr@company.org with subject Leave Request for Dec 8 to Dec 10.", ambiguous: 0, intent: "email_composition" },
  { text: "Compare PostgreSQL and MongoDB for transactional ACID consistency.", ambiguous: 0, intent: "comparison" },
  { text: "Calculate 15 percent tip on a dinner bill of 2400 INR.", ambiguous: 0, intent: "math_calculation" },
  { text: "What is the speed of light in a vacuum in meters per second?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Translate Good night into German and Italian.", ambiguous: 0, intent: "translation" },
  { text: "List five sorting algorithms and their average time complexities.", ambiguous: 0, intent: "technical_reference" },
  { text: "How does HTTPS TLS handshake authenticate a web server?", ambiguous: 0, intent: "technical_explanation" },
  { text: "I was wondering if you could explain what an SQL inner join returns?", ambiguous: 0, intent: "concept_explanation" },
  { text: "Please compute the area of a circle with radius 7 centimeters.", ambiguous: 0, intent: "math_calculation" },
  { text: "Draft a two-sentence thank you note to a mentor after a mock interview.", ambiguous: 0, intent: "text_drafting" },
  { text: "Sort these scores from lowest to highest: 91, 45, 78, 62.", ambiguous: 0, intent: "data_processing" },
  { text: "Create a SQL query to count active users grouped by country.", ambiguous: 0, intent: "code_generation" },
  { text: "What are the symptoms of vitamin D deficiency according to medical textbooks?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Define Newton's second law of motion with an everyday example.", ambiguous: 0, intent: "concept_explanation" },
  { text: "Compare SSD NVMe and SATA drives for sequential read throughput.", ambiguous: 0, intent: "comparison" },
  { text: "How many ounces are in 2 liters of water?", ambiguous: 0, intent: "unit_conversion" },
  { text: "Could you please list the three branches of the Indian government?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Write a Python script using sqlite3 to create a notes table with id and body.", ambiguous: 0, intent: "code_generation" },
  { text: "Explain why gradient descent uses a learning rate hyperparameter.", ambiguous: 0, intent: "concept_explanation" },
  { text: "What year did Tim Berners-Lee propose the World Wide Web?", ambiguous: 0, intent: "factual_lookup" },
  { text: "Convert 500 USD to INR assuming an exchange rate of 84 INR per USD.", ambiguous: 0, intent: "financial_calculation" },
  { text: "Give me a quick 20-minute bodyweight workout with zero equipment.", ambiguous: 0, intent: "fitness_planning" },

  // AMBIGUOUS training samples across all 7 categories
  { text: "Book a flight tomorrow.", ambiguous: 1, intent: "flight_booking" },
  { text: "Book a table tonight.", ambiguous: 1, intent: "restaurant_booking" },
  { text: "Send the report.", ambiguous: 1, intent: "email_composition" },
  { text: "Transfer 2000.", ambiguous: 1, intent: "financial_transfer" },
  { text: "Schedule a call next Thursday.", ambiguous: 1, intent: "calendar_scheduling" },
  { text: "Set a timer for 6.", ambiguous: 1, intent: "alarm_creation" },
  { text: "Remind me about the demo later.", ambiguous: 1, intent: "reminder_creation" },
  { text: "I need a phone.", ambiguous: 1, intent: "product_recommendation" },
  { text: "I need a monitor.", ambiguous: 1, intent: "product_recommendation" },
  { text: "Check the logs.", ambiguous: 1, intent: "status_lookup" },
  { text: "Approve the invoice.", ambiguous: 1, intent: "workflow_action" },
  { text: "Deploy it now.", ambiguous: 1, intent: "workflow_action" },
  { text: "What about its pricing?", ambiguous: 1, intent: "follow_up_detail" },
  { text: "Tell me about its battery life.", ambiguous: 1, intent: "follow_up_detail" },
  { text: "Send it to him.", ambiguous: 1, intent: "email_action" },
  { text: "Pick the third one.", ambiguous: 1, intent: "booking_action" },
  { text: "Compare those two.", ambiguous: 1, intent: "comparison" },
  { text: "Do the same for Asia.", ambiguous: 1, intent: "action_repetition" },
  { text: "Make the app better.", ambiguous: 1, intent: "ui_improvement" },
  { text: "Make the API faster.", ambiguous: 1, intent: "performance_tuning" },
  { text: "Fix the bug.", ambiguous: 1, intent: "troubleshooting" },
  { text: "Is this architecture okay?", ambiguous: 1, intent: "evaluation_judgment" },
  { text: "Give me something useful for work.", ambiguous: 1, intent: "content_recommendation" },
  { text: "Summarize it briefly.", ambiguous: 1, intent: "summarization" },
  { text: "Check the bank near the bridge.", ambiguous: 1, intent: "information_lookup" },
  { text: "How fast is a python?", ambiguous: 1, intent: "domain_disambiguation" },
  { text: "Is the battery charge free?", ambiguous: 1, intent: "measurement_or_pricing" },
  { text: "Look at the crane by the dock.", ambiguous: 1, intent: "entity_disambiguation" },
  { text: "What is the pitch today?", ambiguous: 1, intent: "business_or_audio" },
  { text: "I spotted the hiker with binoculars.", ambiguous: 1, intent: "sentence_interpretation" },
  { text: "Hunting lions can be risky.", ambiguous: 1, intent: "sentence_interpretation" },
  { text: "Remove stale caches and records older than 7 days.", ambiguous: 1, intent: "cleanup_rule" },
  { text: "Invite senior analysts and interns in Mumbai.", ambiguous: 1, intent: "routing_rule" },
  { text: "Notify subscribers who paid or admins.", ambiguous: 1, intent: "logic_specification" },
  { text: "Order lunch for the office.", ambiguous: 1, intent: "food_order" },
  { text: "Create a new profile.", ambiguous: 1, intent: "account_creation" },
  { text: "Plot the metrics.", ambiguous: 1, intent: "data_visualization" },
  { text: "Run the benchmark.", ambiguous: 1, intent: "evaluation_execution" },
  { text: "Translate this text.", ambiguous: 1, intent: "translation" },
  { text: "Export the table.", ambiguous: 1, intent: "data_export" },
  { text: "Cancel the subscription.", ambiguous: 1, intent: "subscription_change" },
  { text: "Meeting next week.", ambiguous: 1, intent: "calendar_scheduling" },
  { text: "See you around noon.", ambiguous: 1, intent: "calendar_scheduling" },
  { text: "Fetch data from last quarter.", ambiguous: 1, intent: "analytics_query" },
  { text: "Update the config on the other node.", ambiguous: 1, intent: "infrastructure_config" },
  { text: "Explain the recent Apple announcement.", ambiguous: 1, intent: "information_lookup" },
  { text: "Change the light in the scene.", ambiguous: 1, intent: "design_or_lighting" },
  { text: "Adjust the scale for this graph.", ambiguous: 1, intent: "configuration" },
  { text: "She bought her friend glasses.", ambiguous: 1, intent: "sentence_interpretation" },
  { text: "Should I lease or purchase?", ambiguous: 1, intent: "financial_advice" },
  { text: "Write tests for the handler.", ambiguous: 1, intent: "code_generation" },
  { text: "Handle failures gracefully.", ambiguous: 1, intent: "software_specification" },
];

class TfidfLogisticClassifier {
  private vocab: Map<string, number> = new Map();
  private idf: number[] = [];
  private weights: number[] = [];
  private bias = 0;

  // Intent centroids in TF-IDF space for fast multi-class intent scoring
  private intentVectors: Map<string, Map<number, number>> = new Map();

  constructor() {
    this.train();
  }

  private extractFeatures(text: string): string[] {
    const prep = preprocessInput(text);
    const lengthBucket =
      prep.wordCount <= 4
        ? "__LEN_SHORT__"
        : prep.wordCount <= 9
        ? "__LEN_MED__"
        : "__LEN_LONG__";
    const structFeatures: string[] = [lengthBucket];
    if (prep.entities.pronouns.length > 0) structFeatures.push("__HAS_PRONOUN__");
    if (prep.entities.demonstratives.length > 0) structFeatures.push("__HAS_DEMO__");
    if (prep.entities.relativeDates.length > 0) structFeatures.push("__HAS_RELDATE__");
    if (prep.entities.ambiguousTimes.length > 0) structFeatures.push("__HAS_AMBTIME__");
    if (prep.entities.times.length > 0) structFeatures.push("__HAS_EXACTTIME__");
    if (prep.entities.dates.length > 0) structFeatures.push("__HAS_EXACTDATE__");
    if (prep.entities.numbers.length > 0) structFeatures.push("__HAS_NUM__");
    if (prep.isPoliteWrapper) structFeatures.push("__POLITE__");
    if (prep.isQuestion) structFeatures.push("__QUESTION__");
    if (prep.isImperative) structFeatures.push("__IMPERATIVE__");

    return [...prep.tokens, ...prep.bigrams, ...structFeatures];
  }

  private vectorize(features: string[]): Map<number, number> {
    const tf = new Map<number, number>();
    for (const f of features) {
      const idx = this.vocab.get(f);
      if (idx !== undefined) {
        tf.set(idx, (tf.get(idx) ?? 0) + 1);
      }
    }
    let normSq = 0;
    const vec = new Map<number, number>();
    for (const [idx, count] of tf.entries()) {
      const val = (1 + Math.log(count)) * this.idf[idx];
      vec.set(idx, val);
      normSq += val * val;
    }
    const norm = Math.sqrt(normSq) || 1;
    for (const [idx, val] of vec.entries()) {
      vec.set(idx, val / norm);
    }
    return vec;
  }

  private train() {
    const docFeatures = TRAINING_CORPUS.map((s) => this.extractFeatures(s.text));
    const df = new Map<string, number>();

    for (const feats of docFeatures) {
      const unique = new Set(feats);
      for (const f of unique) {
        df.set(f, (df.get(f) ?? 0) + 1);
      }
    }

    let idx = 0;
    const N = TRAINING_CORPUS.length;
    for (const [term, docFreq] of df.entries()) {
      this.vocab.set(term, idx++);
      this.idf.push(Math.log((1 + N) / (1 + docFreq)) + 1);
    }

    const X = docFeatures.map((feats) => this.vectorize(feats));
    const y = TRAINING_CORPUS.map((s) => s.ambiguous);

    this.weights = new Array(this.vocab.size).fill(0);
    this.bias = 0;

    const epochs = 260;
    const lr = 0.5;
    const l2 = 0.002;

    for (let epoch = 0; epoch < epochs; epoch++) {
      for (let i = 0; i < X.length; i++) {
        let z = this.bias;
        for (const [fIdx, val] of X[i].entries()) {
          z += this.weights[fIdx] * val;
        }
        const pred = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
        const err = pred - y[i];
        this.bias -= lr * err * 0.05;
        for (const [fIdx, val] of X[i].entries()) {
          this.weights[fIdx] -= lr * (err * val + l2 * this.weights[fIdx]) * 0.1;
        }
      }
    }

    // Build normalized intent centroids
    const intentSums = new Map<string, Map<number, number>>();
    for (let i = 0; i < TRAINING_CORPUS.length; i++) {
      const intent = TRAINING_CORPUS[i].intent;
      if (!intentSums.has(intent)) intentSums.set(intent, new Map());
      const sumMap = intentSums.get(intent)!;
      for (const [fIdx, val] of X[i].entries()) {
        sumMap.set(fIdx, (sumMap.get(fIdx) ?? 0) + val);
      }
    }
    for (const [intent, sumMap] of intentSums.entries()) {
      let normSq = 0;
      for (const val of sumMap.values()) normSq += val * val;
      const norm = Math.sqrt(normSq) || 1;
      const normed = new Map<number, number>();
      for (const [k, v] of sumMap.entries()) normed.set(k, v / norm);
      this.intentVectors.set(intent, normed);
    }
  }

  public predictAmbiguityProbability(text: string): number {
    const vec = this.vectorize(this.extractFeatures(text));
    let z = this.bias;
    for (const [fIdx, val] of vec.entries()) {
      z += this.weights[fIdx] * val;
    }
    const prob = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    return Number(prob.toFixed(4));
  }

  public predictIntent(text: string): { intent: string; confidence: number } {
    const vec = this.vectorize(this.extractFeatures(text));
    let bestIntent = "general_inquiry";
    let bestScore = -1;

    for (const [intent, centroid] of this.intentVectors.entries()) {
      let dot = 0;
      for (const [fIdx, val] of vec.entries()) {
        const cVal = centroid.get(fIdx);
        if (cVal !== undefined) dot += val * cVal;
      }
      if (dot > bestScore) {
        bestScore = dot;
        bestIntent = intent;
      }
    }

    const calibrated = Math.min(0.96, Math.max(0.42, 0.45 + bestScore * 0.8));
    return {
      intent: bestIntent,
      confidence: Number(calibrated.toFixed(3)),
    };
  }
}

export const nlpClassifier = new TfidfLogisticClassifier();
