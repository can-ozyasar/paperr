export type PdfPage = { pageNumber: number; text: string };
export type TextChunk = {
  pageNumber: number;
  text: string;
  score?: number;
  title?: string;
  section?: string;
};

// ─── Stopwords (English) ─────────────────────────────────────────────
const STOP = new Set([
  "the","and","a","to","of","in","is","that","it","with","as","for","on",
  "this","by","an","we","be","are","from","which","or","can","at","was",
  "were","has","have","been","not","but","its","our","they","their","more",
  "also","such","than","will","into","used","using","each","these","those",
  "about","would","other","may","between","when","over","most","only","been",
  "where","how","some","all","do","does","did","then","so","no","if","there",
]);

// ─── Tokenizer ───────────────────────────────────────────────────────
const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));

// ─── Chunking (sliding-window sentences, ~80 words per chunk) ────────
const chunkText = (pages: PdfPage[]): TextChunk[] => {
  const chunks: TextChunk[] = [];
  pages.forEach((page) => {
    const sentences = page.text.match(/[^.!?]+[.!?]+/g) || [page.text];
    let buf = "";
    let wc = 0;
    sentences.forEach((s) => {
      const words = s.trim().split(/\s+/).length;
      if (wc + words > 80) {
        if (buf.trim().length > 30) chunks.push({ pageNumber: page.pageNumber, text: buf.trim() });
        buf = s + " ";
        wc = words;
      } else {
        buf += s + " ";
        wc += words;
      }
    });
    if (buf.trim().length > 30) chunks.push({ pageNumber: page.pageNumber, text: buf.trim() });
  });
  return chunks;
};

// ═══════════════════════════════════════════════════════════════════════
//  SECTION DETECTION  — regex-based academic section labeling
// ═══════════════════════════════════════════════════════════════════════
type SectionLabel =
  | "abstract"
  | "introduction"
  | "related_work"
  | "background"
  | "method"
  | "experiments"
  | "results"
  | "discussion"
  | "conclusion"
  | "unknown";

const SECTION_PATTERNS: { label: SectionLabel; re: RegExp }[] = [
  { label: "abstract",      re: /\babstract\b/i },
  { label: "introduction",  re: /\b(introduction|1\.\s*introduction)\b/i },
  { label: "related_work",  re: /\b(related\s*work|literature\s*review|prior\s*work|background\s*and\s*related)\b/i },
  { label: "background",    re: /\b(background|preliminaries|problem\s*(statement|formulation|definition))\b/i },
  { label: "method",        re: /\b(method(ology|s)?|proposed\s*(method|approach|framework|model|system)|our\s*approach|architecture|framework|model\s*design|algorithm)\b/i },
  { label: "experiments",   re: /\b(experiment(s|al)?|evaluation|empirical|setup|implementation\s*details|training\s*details)\b/i },
  { label: "results",       re: /\b(result(s)?|findings|performance|comparison|ablation)\b/i },
  { label: "discussion",    re: /\b(discussion|analysis|limitations|future\s*work)\b/i },
  { label: "conclusion",    re: /\b(conclusion(s)?|summary|concluding\s*remarks)\b/i },
];

/** Assign a section label to each chunk by scanning headings in the text. */
const detectSections = (chunks: TextChunk[], pages: PdfPage[]): void => {
  // Build a page-to-section map by scanning full page text for heading-like lines
  const pageSections: Record<number, SectionLabel> = {};
  let lastSection: SectionLabel = "abstract"; // first pages default

  pages.forEach((page) => {
    // Look for lines that look like section headings (short lines, sometimes numbered)
    const lines = page.text.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length < 80) {
        // short line → possible heading
        for (const sp of SECTION_PATTERNS) {
          if (sp.re.test(trimmed)) {
            lastSection = sp.label;
            break;
          }
        }
      }
    }
    pageSections[page.pageNumber] = lastSection;
  });

  chunks.forEach((c) => {
    c.section = pageSections[c.pageNumber] || "unknown";
  });
};

// ═══════════════════════════════════════════════════════════════════════
//  80+ ACADEMIC PHRASE DICTIONARY
// ═══════════════════════════════════════════════════════════════════════
type PhraseCategory = "motivation" | "contribution" | "method" | "experiment" | "result" | "conclusion";

const ACADEMIC_PHRASES: Record<PhraseCategory, string[]> = {
  motivation: [
    // Problem / Gap
    "the main challenge", "a critical gap", "remains unclear", "remains a challenge",
    "has not been fully explored", "has received little attention", "surprisingly little",
    "despite its importance", "to address this issue", "to bridge this gap",
    "the need for", "a major limitation", "poses significant challenges",
    "however, existing", "the objective of this", "motivation behind",
    "an open problem", "is still lacking", "there is a growing need",
    "current approaches suffer from", "a fundamental question",
    "the key bottleneck", "hinders the performance", "existing methods fail to",
    "limitations of prior", "suffers from", "lack of",
  ],
  contribution: [
    // Ownership / Novelty
    "in this paper, we propose", "our main contributions are", "we introduce a novel",
    "we present a", "to this end, we", "we propose a", "our approach",
    "the core contribution", "the key insight is", "we demonstrate that",
    "our results indicate", "the novelty lies in", "unlike prior work",
    "we are the first to", "we make the following contributions",
    "distinguishes our work", "a new paradigm", "the main advantage of",
    "we design a", "we develop a", "our framework", "our model",
    "this work introduces", "we put forward", "a principled approach",
  ],
  method: [
    // Architecture / Formulation
    "is composed of", "the overall architecture", "we employ", "can be defined as",
    "the proposed method", "we utilize", "is formulated as", "algorithmic framework",
    "the pipeline consists of", "given an input", "we first compute",
    "is trained with", "the loss function", "objective function",
    "we optimize", "forward pass", "the key component", "module consists of",
    "attention mechanism", "encoder-decoder", "feature extraction",
    "we incorporate", "inspired by", "is parameterized by",
  ],
  experiment: [
    // Data / Setup
    "dataset used in", "experimental setup", "implementation details",
    "we evaluate our", "metrics used", "baseline models", "data collection",
    "training parameters", "we train on", "hyperparameter", "learning rate",
    "batch size", "we compare with", "benchmark datasets", "we conduct experiments",
    "held-out test set", "cross-validation", "split into training",
    "we report results on", "evaluated on", "we follow the protocol",
  ],
  result: [
    // Performance / Findings
    "results show that", "outperforms the state-of-the-art", "we achieve",
    "experimental results demonstrate", "it is evident that", "superior performance",
    "compared to the baselines", "our findings suggest", "consistently outperforms",
    "statistically significant", "ablation study", "confirms the hypothesis",
    "achieves a new state-of-the-art", "improvements over", "gains of",
    "notable improvement", "reduces the error", "boosts the performance",
    "significantly better", "surpasses all", "on par with",
    "competitive results", "robust performance", "generalizes well",
  ],
  conclusion: [
    "in conclusion", "we have presented", "future work includes",
    "we have shown that", "this paper presented", "to summarize",
    "we plan to extend", "promising directions", "remaining challenges",
    "opens new avenues", "we envision", "we believe that",
  ],
};

// Flat list of all phrases for quick iteration
const ALL_PHRASES = Object.values(ACADEMIC_PHRASES).flat();

// ═══════════════════════════════════════════════════════════════════════
//  LOCAL X-RAY  (Comprehensive Multi-Signal Scoring)
// ═══════════════════════════════════════════════════════════════════════
export const localXRay = (pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  if (chunks.length === 0) return [];

  // 0. Section detection
  detectSections(chunks, pages);

  // 1. Dynamic Topic Extraction (top bigrams + trigrams)
  const allTokens = chunks.flatMap((c) => tokenize(c.text));
  const ngramFreq: Record<string, number> = {};
  for (let i = 0; i < allTokens.length - 1; i++) {
    const bg = `${allTokens[i]} ${allTokens[i + 1]}`;
    ngramFreq[bg] = (ngramFreq[bg] || 0) + 1;
    if (i < allTokens.length - 2) {
      const tg = `${allTokens[i]} ${allTokens[i + 1]} ${allTokens[i + 2]}`;
      ngramFreq[tg] = (ngramFreq[tg] || 0) + 1;
    }
  }
  const topNgrams = Object.entries(ngramFreq)
    .filter(([, count]) => count >= 3) // must appear at least 3 times
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([gram]) => gram);

  const totalPages = pages.length;

  // 2. Score every chunk with 6 signals
  chunks.forEach((chunk) => {
    const lower = chunk.text.toLowerCase();

    // ── Signal 1: Phrase Score (weight 0.30) ──
    let phraseHits = 0;
    ALL_PHRASES.forEach((phrase) => {
      if (lower.includes(phrase)) phraseHits++;
    });
    const phraseScore = Math.min(phraseHits / 3, 1.0); // normalize: 3+ hits = 1.0

    // ── Signal 2: Section Score (weight 0.20) ──
    const sectionScoreMap: Record<string, number> = {
      abstract: 1.0,
      introduction: 0.9,
      conclusion: 0.95,
      method: 0.7,
      results: 0.85,
      experiments: 0.6,
      discussion: 0.5,
      background: 0.3,
      related_work: 0.1,
      unknown: 0.4,
    };
    const sectionScore = sectionScoreMap[chunk.section || "unknown"] || 0.4;

    // ── Signal 3: Topic Score (weight 0.15) ──
    let topicHits = 0;
    topNgrams.forEach((ng) => {
      if (lower.includes(ng)) topicHits++;
    });
    const topicScore = Math.min(topicHits / 3, 1.0);

    // ── Signal 4: Ownership Score (weight 0.15) ──
    const ownershipMatches = (lower.match(/\b(we |our |this paper |this work |the proposed )/g) || []).length;
    const citationMatches = (chunk.text.match(/et al\.|(\[\d+([-–,]\s*\d+)*\])|(\(\w+,?\s*\d{4}\))/g) || []).length;
    // ownership ratio: positive means author's own work, negative means literature
    const ownershipScore = Math.max(0, Math.min(1.0, (ownershipMatches - citationMatches * 0.8) / 3 + 0.5));

    // ── Signal 5: Density Score (weight 0.10) ──
    // How information-dense is this chunk? Count numbers, technical terms, equations
    const numbersCount = (chunk.text.match(/\d+\.?\d*/g) || []).length;
    const capsWords = (chunk.text.match(/\b[A-Z]{2,}\b/g) || []).length; // acronyms
    const wordCount = chunk.text.split(/\s+/).length;
    const densityScore = Math.min((numbersCount * 0.3 + capsWords * 0.5) / Math.max(wordCount / 10, 1), 1.0);

    // ── Signal 6: Position Score (weight 0.10) ──
    // First 15% and last 15% of pages get bonus
    const pageRatio = chunk.pageNumber / Math.max(totalPages, 1);
    const positionScore = pageRatio <= 0.15 || pageRatio >= 0.85 ? 1.0 : pageRatio <= 0.3 || pageRatio >= 0.7 ? 0.6 : 0.3;

    // ── Weighted combination ──
    chunk.score =
      phraseScore   * 0.30 +
      sectionScore  * 0.20 +
      topicScore    * 0.15 +
      ownershipScore * 0.15 +
      densityScore  * 0.10 +
      positionScore * 0.10;
  });

  // 3. Dynamic result count based on paper length
  const resultCount = Math.min(Math.max(Math.floor(totalPages * 0.4), 5), 12);

  // 4. Sort by score descending, then apply diversity filter (max 2 per page)
  const sorted = chunks
    .filter((c) => (c.score || 0) > 0.15) // minimum quality threshold
    .sort((a, b) => (b.score || 0) - (a.score || 0));

  const selected: TextChunk[] = [];
  const pageCount: Record<number, number> = {};

  for (const chunk of sorted) {
    if (selected.length >= resultCount) break;
    const pc = pageCount[chunk.pageNumber] || 0;
    if (pc >= 2) continue; // max 2 chunks from same page
    pageCount[chunk.pageNumber] = pc + 1;

    // Assign a human-readable Turkish label based on highest phrase category match
    chunk.title = assignLabel(chunk);
    selected.push(chunk);
  }

  // 5. Sort final results by page number for logical reading order
  return selected.sort((a, b) => a.pageNumber - b.pageNumber);
};

/** Assign a Turkish label based on which phrase category the chunk matches best. */
const assignLabel = (chunk: TextChunk): string => {
  const lower = chunk.text.toLowerCase();
  let bestCat: PhraseCategory = "motivation";
  let bestCount = 0;

  (Object.entries(ACADEMIC_PHRASES) as [PhraseCategory, string[]][]).forEach(([cat, phrases]) => {
    let count = 0;
    phrases.forEach((p) => { if (lower.includes(p)) count++; });
    if (count > bestCount) { bestCount = count; bestCat = cat; }
  });

  // Section-based fallback if no phrases matched
  if (bestCount === 0 && chunk.section) {
    const sectionToCategory: Record<string, PhraseCategory> = {
      abstract: "motivation", introduction: "motivation", related_work: "motivation",
      background: "motivation", method: "method", experiments: "experiment",
      results: "result", discussion: "conclusion", conclusion: "conclusion",
    };
    bestCat = sectionToCategory[chunk.section] || "motivation";
  }

  const labels: Record<PhraseCategory, string> = {
    motivation:   "Temel Problem / Motivasyon",
    contribution: "Önerilen Çözüm / Katkı",
    method:       "Metodoloji / Mimari",
    experiment:   "Deney / Veri Seti",
    result:       "Sonuçlar / Performans",
    conclusion:   "Sonuç / Gelecek Çalışma",
  };
  return labels[bestCat];
};

// ═══════════════════════════════════════════════════════════════════════
//  LOCAL RADAR SEARCH (TF-IDF with Bigram Support)
// ═══════════════════════════════════════════════════════════════════════
export const localRadarSearch = (query: string, pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return chunks.slice(0, 5);

  // Build bigrams from query
  const qBigrams: string[] = [];
  for (let i = 0; i < qTokens.length - 1; i++) {
    qBigrams.push(`${qTokens[i]} ${qTokens[i + 1]}`);
  }

  // Calculate Document Frequency for unigrams and bigrams
  const df: Record<string, number> = {};
  const chunkTokenData = chunks.map((c) => {
    const tokens = tokenize(c.text);
    const bigrams: string[] = [];
    for (let i = 0; i < tokens.length - 1; i++) {
      bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
    }
    const unique = new Set([...tokens, ...bigrams]);
    unique.forEach((t) => { df[t] = (df[t] || 0) + 1; });
    return { tokens, bigrams };
  });

  const N = chunks.length;

  // Score each chunk
  chunks.forEach((chunk, i) => {
    const { tokens, bigrams } = chunkTokenData[i];
    let score = 0;

    // Unigram TF-IDF
    qTokens.forEach((qt) => {
      const tf = tokens.filter((t) => t === qt).length;
      if (tf > 0) {
        const idf = Math.log(N / (df[qt] || 1));
        score += tf * idf;
      }
    });

    // Bigram TF-IDF (weighted 1.5x because phrase match is stronger)
    qBigrams.forEach((qb) => {
      const tf = bigrams.filter((b) => b === qb).length;
      if (tf > 0) {
        const idf = Math.log(N / (df[qb] || 1));
        score += tf * idf * 1.5;
      }
    });

    chunk.score = score;
  });

  return chunks.sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 7);
};
