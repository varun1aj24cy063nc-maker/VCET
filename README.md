# ClarityAI – Intelligent Human-Agent Interaction System

ClarityAI is a hybrid Human-Agent Interaction (HAI) system that detects linguistic ambiguity, identifies missing parameters, asks the minimum necessary clarification questions, maintains session memory in SQLite, resolves user intent with explainable reasoning, and evaluates performance scientifically against a conventional direct-answer baseline.

---

## 1. Architecture Overview

ClarityAI implements a six-stage hybrid pipeline:

1. **NLP Preprocessing**: Contraction expansion, normalization, lemmatization, bigrams, and entity extraction (dates, relative dates, clock times, numbers, currencies, pronouns, demonstratives, emails, topics).
2. **TF-IDF + Logistic Regression Classifier**: Trained on an independent 82-sample corpus (disjoint from the 120-case evaluation benchmark) to estimate ambiguity probability and classify primary user intent.
3. **7-Category Ambiguity Detection Engine**: Evaluates **Lexical**, **Syntactic**, **Semantic**, **Referential**, **Temporal**, **Contextual**, and **Incomplete** ambiguities while preserving ordinary polite linguistic variations.
4. **Session Context Memory Engine (SQLite)**: Persists users, sessions, messages, ambiguity logs, clarifications, and subjective user ratings in `clarityai.db`, resolves follow-up pronouns (`"its"`, `"that one"`, `"the second one"`), and detects contradictory clarifications.
5. **Google Gemini Reasoning + Rule-Based Fallback**: Uses `gemini-4-hydrogen` server-side with structured JSON schemas (`@google/genai`), automatically falling back to deterministic rules if `GEMINI_API_KEY` is unavailable or rate-limited.
6. **Reproducible Baseline Comparison Engine**: Evaluates both a direct-answer **Baseline** chatbot and **ClarityAI** on the identical 120-case dataset (`datasets/ambiguity_dataset.csv`, seed `42`).

---

## 2. Runtime Architecture & Environment Note

- **Live Web Application (AI Studio / Node.js Runtime on Port 3000)**:
  - `server.ts` (Express + Node 22 built-in `node:sqlite` + `@google/genai` + Vite middleware) serves the full-stack React/TypeScript/Tailwind/Recharts application directly on port 3000 with live SQLite persistence and real Gemini API calls.
- **Local Python FastAPI + spaCy + scikit-learn + Pytest Suite (`backend/` & `evaluation/`)**:
  - In environments where `pip` is restricted (such as the hosted Node preview container), the Node/Express engine executes the exact same SQLite schema, 120-case dataset, TF-IDF + Logistic Regression math, and Gemini calls.
  - To run the Python FastAPI backend and `pytest` suite locally:
    ```bash
    cd backend
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env
    uvicorn app.main:app --reload --port 8000
    ```
  - Run automated Python tests and evaluation:
    ```bash
    python3 -m unittest backend/tests/test_clarityai.py -v
    python3 evaluation/run_evaluation.py
    ```

---

## 3. REST API Documentation

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Service status, SQLite check, Gemini availability |
| `/api/chat` | `POST` | Full hybrid turn (`sessionId`, `message`, optional `forceFallback`) |
| `/api/detect-ambiguity` | `POST` | Standalone 7-category ambiguity detector |
| `/api/clarify` | `POST` | Submit clarification answer & update session memory |
| `/api/resolve` | `POST` | Reconstruct final intent from instruction + clarifications |
| `/api/history/{session_id}` | `GET` | Fetch persisted messages, ambiguity logs, and clarifications |
| `/api/evaluation/run` | `POST` | Execute complete Baseline vs ClarityAI benchmark on 120 cases |
| `/api/evaluation/metrics` | `GET` | Return computed Precision, Recall, F1, Accuracy, Latency |
| `/api/evaluation/results` | `GET` | Latest summary + SQLite experiment history |
| `/api/evaluation/failures` | `GET` | False Positives and False Negatives failure-case table |
| `/api/evaluation/export` | `GET` | Download evaluation results as `?format=csv` or `?format=json` |
| `/api/feedback` | `POST`/`GET` | Save/query subjective 1–5 user satisfaction ratings |

---

## 4. Hackathon Demonstration Guide

1. **DEMO 1 (Clear Request)**: `"What is the capital of Karnataka?"` → Direct answer without unnecessary clarification.
2. **DEMO 2 (Incomplete Request)**: `"Book a table for tomorrow."` → Detects missing restaurant, clock time, and party size.
3. **DEMO 3 (Referential Ambiguity)**: `"Compare Python and Java. Which one is easier?"` followed by `"What about its job opportunities?"` → Identifies `"its"` refers to either Python or Java from memory and asks before answering.
4. **DEMO 4 (Temporal Ambiguity)**: `"Schedule the meeting next Friday."` → Anchors calendar date (Dec 4) and asks for missing time and duration.
5. **DEMO 5 (Multi-Turn Context)**: `"I need a laptop."` → `"Programming."` → `"Around 60,000."` → Reconstructs complete request using all collected slots.
6. **DEMO 6 (Evaluation)**: Open the **Evaluation** tab and click **RUN COMPLETE EVALUATION** to compare Baseline vs ClarityAI across all 120 test cases with confusion matrices and exportable CSV/JSON reports.

---

## 5. Scientific Evaluation Report Template

- **Objective**: Measure whether hybrid ambiguity detection and targeted clarification improve intent resolution accuracy over a conventional direct-answer baseline without introducing excessive false-positive interruptions.
- **Dataset**: `datasets/ambiguity_dataset.csv` (`n = 120`, 40 `CLEAR`, 80 `AMBIGUOUS` across Lexical, Syntactic, Semantic, Referential, Temporal, Contextual, and Incomplete categories; random seed `42`).
- **Automated Metrics**: Precision `TP/(TP+FP)`, Recall `TP/(TP+FN)`, F1 `2·P·R/(P+R)`, Resolution Accuracy, Unnecessary Clarification Rate, Average Clarification Turns, Average Processing Latency (ms).
- **Subjective HAI Metrics**: User Satisfaction (1–5 scale for Clarity, Usefulness, Quality), persisted separately in `user_ratings`.
- **Limitations**: Simulated evaluation relies on canonical ground-truth clarification replies; live user deployments introduce noisy phrasing and domain shift requiring periodic calibration of the TF-IDF classifier and rule thresholds.
