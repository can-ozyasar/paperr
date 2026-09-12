export type PdfPage = { pageNumber: number; text: string };
export type TextChunk = { pageNumber: number; text: string; score?: number; title?: string; section?: SectionLabel };

type SectionLabel = "abstract" | "introduction" | "related_work" | "background" | "method" | "experiments" | "results" | "discussion" | "conclusion" | "unknown";
type PhraseCategory = "motivation" | "contribution" | "method" | "experiment" | "result" | "conclusion";

const STOP = new Set(["the", "and", "a", "to", "of", "in", "is", "that", "it", "with", "as", "for", "on", "this", "by", "an", "we", "be", "are", "from", "which", "or", "can", "at", "was", "were", "has", "have", "been", "not", "but", "its", "our", "they", "their", "more", "also", "such", "than", "will", "into", "used", "using", "each", "these", "those", "about", "would", "other", "may", "between", "when", "over", "most", "only", "where", "how", "some", "all", "do", "does", "did", "then", "so", "no", "if", "there"]);
const tokenize = (text: string): string[] => text.toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((word) => word.length > 2 && !STOP.has(word));
const normalizeWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

const SECTION_PATTERNS: { label: SectionLabel; re: RegExp }[] = [
  { label: "abstract", re: /^(?:\d+[.)]?\s*)?abstract\.?$/i },
  { label: "introduction", re: /^(?:\d+[.)]?\s*)?introduction\.?$/i },
  { label: "related_work", re: /^(?:\d+[.)]?\s*)?(?:related|prior) work|literature review$/i },
  { label: "background", re: /^(?:\d+[.)]?\s*)?(?:background|preliminaries|problem formulation)\.?$/i },
  { label: "method", re: /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:method(?:ology)?|approach|proposed method|model|framework|architecture)\.?$/i },
  { label: "experiments", re: /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:experiments?|experimental setup|evaluation|implementation details|datasets?)\.?$/i },
  { label: "results", re: /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:results?|findings|ablation(?: study)?)\.?$/i },
  { label: "discussion", re: /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:discussion|analysis|limitations?)\.?$/i },
  { label: "conclusion", re: /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:conclusions?|concluding remarks|future work)\.?$/i },
];
const sectionForHeading = (line: string): SectionLabel | null => {
  const compact = normalizeWhitespace(line);
  return compact.length > 90 ? null : SECTION_PATTERNS.find(({ re }) => re.test(compact))?.label ?? null;
};
const splitSentences = (text: string): string[] => (normalizeWhitespace(text).match(/[^.!?]+(?:[.!?]+|$)/g) || [text]).map(normalizeWhitespace).filter(Boolean);

/**
 * Builds paragraph-sized, exact excerpts. X-Ray uses these same strings to
 * mark the PDF, so every recommended item starts and ends at a natural reading
 * boundary instead of in the middle of an idea.
 */
const chunkText = (pages: PdfPage[]): TextChunk[] => {
  const chunks: TextChunk[] = [];
  for (const page of pages) {
    const text = page.text.trim();
    if (!text) continue;
    const paragraphs = text.includes("\n") ? text.split(/\n\s*\n+/) : [text];
    let section: SectionLabel = page.pageNumber === 1 ? "abstract" : "unknown";
    for (const rawParagraph of paragraphs) {
      const paragraphLines = rawParagraph.split(/\n+/).map(normalizeWhitespace).filter(Boolean);
      const heading = paragraphLines[0] ? sectionForHeading(paragraphLines[0]) : null;
      if (heading) section = heading;
      const paragraph = normalizeWhitespace((heading ? paragraphLines.slice(1) : paragraphLines).join(" "));
      if (!paragraph) continue;
      const nextSection = sectionForHeading(paragraph);
      if (nextSection) { section = nextSection; continue; }

      const sentences = splitSentences(paragraph);
      let excerpt: string[] = [];
      let wordCount = 0;
      const pushExcerpt = () => {
        const text = normalizeWhitespace(excerpt.join(" "));
        if (text.length >= 40) chunks.push({ pageNumber: page.pageNumber, text, section });
        excerpt = [];
        wordCount = 0;
      };

      // A normal academic paragraph is retained as one unit. Exceptionally long
      // paragraphs are split only between complete sentences, never at 55-word
      // sliding-window boundaries.
      for (const sentence of sentences) {
        const sentenceWords = sentence.split(/\s+/).length;
        if (wordCount > 0 && wordCount + sentenceWords > 170) pushExcerpt();
        excerpt.push(sentence);
        wordCount += sentenceWords;
      }
      pushExcerpt();
    }
  }
  return chunks;
};

const ACADEMIC_PHRASES: Record<PhraseCategory, string[]> = {
  motivation: ["main challenge", "critical gap", "remains unclear", "remains a challenge", "has not been fully explored", "little attention", "despite its", "to address this", "major limitation", "open problem", "still lacking", "current approaches", "research question"],
  contribution: ["in this paper, we", "our main contributions", "we introduce", "we present", "we propose", "our approach", "key insight", "we demonstrate", "novel", "we develop", "this work introduces"],
  method: ["proposed method", "our method", "our approach", "framework", "architecture", "algorithm", "pipeline", "objective function", "loss function", "we optimize", "we employ", "is trained"],
  experiment: ["dataset", "experimental setup", "implementation details", "we evaluate", "metrics", "baseline", "data collection", "hyperparameter", "learning rate", "benchmark", "cross-validation", "test set"],
  result: ["results show", "outperforms", "we achieve", "experimental results", "performance", "compared to", "significant", "ablation", "improvement", "reduces", "accuracy", "findings suggest"],
  conclusion: ["in conclusion", "we have presented", "future work", "we have shown", "to summarize", "limitations", "remaining challenges", "future research"],
};
const sectionToCategory: Record<SectionLabel, PhraseCategory> = { abstract: "contribution", introduction: "motivation", related_work: "motivation", background: "motivation", method: "method", experiments: "experiment", results: "result", discussion: "conclusion", conclusion: "conclusion", unknown: "motivation" };
const labels: Record<PhraseCategory, string> = { motivation: "Temel Problem / Motivasyon", contribution: "Önerilen Çözüm / Ana Katkı", method: "Metodoloji / Mimari", experiment: "Deney / Veri Seti", result: "Sonuçlar / Performans", conclusion: "Sonuç / Sınırlılıklar" };
const categoryForChunk = (chunk: TextChunk): PhraseCategory => {
  const lower = chunk.text.toLowerCase();
  let best: PhraseCategory | null = null; let bestCount = 0;
  for (const [category, phrases] of Object.entries(ACADEMIC_PHRASES) as [PhraseCategory, string[]][]) {
    const count = phrases.reduce((total, phrase) => total + (lower.includes(phrase) ? 1 : 0), 0);
    if (count > bestCount) { best = category; bestCount = count; }
  }
  return best ?? sectionToCategory[chunk.section ?? "unknown"];
};
const citationPenalty = (text: string) => Math.min((text.match(/\[(?:\d+[\s,;–-]*)+\]|\bet al\.?,?|\([A-Z][A-Za-z-]+(?:\s+and\s+[A-Z][A-Za-z-]+)?,?\s*\d{4}[a-z]?\)/g) || []).length * 0.08, 0.32);
const textOverlap = (a: string, b: string) => {
  const left = new Set(tokenize(a)); const right = new Set(tokenize(b));
  if (!left.size || !right.size) return 0;
  let shared = 0; for (const term of left) if (right.has(term)) shared++;
  return shared / Math.min(left.size, right.size);
};

/** A diverse, ordered reading route made only of original PDF text. */
export const localXRay = (pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  if (!chunks.length) return [];
  const totalPages = Math.max(pages.length, 1);
  const scored = chunks.map((chunk) => {
    const lower = chunk.text.toLowerCase(); const category = categoryForChunk(chunk);
    const phraseHits = Object.values(ACADEMIC_PHRASES).flat().reduce((total, phrase) => total + (lower.includes(phrase) ? 1 : 0), 0);
    const ownWorkHits = (lower.match(/\b(?:we|our|this paper|this work|the proposed)\b/g) || []).length;
    const numericEvidence = (chunk.text.match(/\b\d+(?:\.\d+)?(?:%|x|×)?\b/g) || []).length;
    const sectionBonus: Record<SectionLabel, number> = { abstract: 0.38, introduction: 0.20, related_work: -0.08, background: 0.03, method: 0.18, experiments: 0.12, results: 0.24, discussion: 0.10, conclusion: 0.26, unknown: 0 };
    const edge = chunk.pageNumber / totalPages;
    const score = 0.18 + Math.min(phraseHits, 4) * 0.10 + Math.min(ownWorkHits, 3) * 0.06 + Math.min(numericEvidence, 4) * 0.025 + sectionBonus[chunk.section ?? "unknown"] + (edge <= 0.12 || edge >= 0.88 ? 0.08 : 0) - citationPenalty(chunk.text);
    return { ...chunk, title: labels[category], score: Math.max(0.01, score), category };
  });
  const requestedCount = Math.min(Math.max(5, Math.ceil(totalPages / 3)), 8, scored.length);
  const selected: (TextChunk & { category: PhraseCategory })[] = []; const usedByPage = new Map<number, number>();
  for (const category of ["motivation", "contribution", "method", "experiment", "result", "conclusion"] as PhraseCategory[]) {
    const candidate = scored.filter((item) => item.category === category && (usedByPage.get(item.pageNumber) ?? 0) < 2 && !selected.some((chosen) => textOverlap(chosen.text, item.text) > 0.72)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
    if (candidate && selected.length < requestedCount) { selected.push(candidate); usedByPage.set(candidate.pageNumber, (usedByPage.get(candidate.pageNumber) ?? 0) + 1); }
  }
  for (const candidate of [...scored].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))) {
    if (selected.length >= requestedCount) break;
    if ((usedByPage.get(candidate.pageNumber) ?? 0) >= 2 || selected.some((chosen) => textOverlap(chosen.text, candidate.text) > 0.72)) continue;
    selected.push(candidate); usedByPage.set(candidate.pageNumber, (usedByPage.get(candidate.pageNumber) ?? 0) + 1);
  }
  return selected.sort((a, b) => a.pageNumber - b.pageNumber || (b.score ?? 0) - (a.score ?? 0));
};

const QUERY_EXPANSIONS: Record<string, string[]> = {
  "ana katkı": ["main contribution", "contributions", "we propose", "we introduce", "novelty"], "katkı": ["contribution", "contributions", "we propose", "we introduce"],
  "metodoloji": ["method", "methodology", "approach", "framework", "architecture", "algorithm"], "yöntem": ["method", "methodology", "approach", "framework", "algorithm"],
  "veri seti": ["dataset", "data set", "data collection", "benchmark"], "dataset": ["dataset", "data set", "data collection", "benchmark"],
  "sonuç": ["results", "findings", "performance", "outperforms", "accuracy"], "bulgu": ["results", "findings", "performance"],
  "sınırlılık": ["limitation", "limitations", "challenge", "future work"], "problem": ["problem", "challenge", "gap", "motivation", "limitation"], "deney": ["experiment", "evaluation", "experimental setup", "baseline", "metrics"],
};
const expandQuery = (query: string) => [...tokenize(query), ...Object.entries(QUERY_EXPANSIONS).filter(([turkish]) => query.toLocaleLowerCase("tr-TR").includes(turkish)).flatMap(([, terms]) => terms.flatMap(tokenize))];

/** Local BM25-style search. An absent query returns no result instead of unrelated pages. */
export const localRadarSearch = (query: string, pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages); const directTerms = tokenize(query); const queryTerms = [...new Set(expandQuery(query))];
  if (!chunks.length || !queryTerms.length) return [];
  const documents = chunks.map((chunk) => tokenize(chunk.text)); const df = new Map<string, number>();
  documents.forEach((tokens) => new Set(tokens).forEach((term) => df.set(term, (df.get(term) ?? 0) + 1)));
  const averageLength = documents.reduce((sum, tokens) => sum + tokens.length, 0) / documents.length || 1;
  const results = chunks.map((chunk, index) => {
    const tokens = documents[index]; const frequencies = new Map<string, number>(); tokens.forEach((term) => frequencies.set(term, (frequencies.get(term) ?? 0) + 1));
    let score = 0; let matchedTerms = 0;
    for (const term of queryTerms) {
      const frequency = frequencies.get(term) ?? 0; if (!frequency) continue;
      matchedTerms++; const docFrequency = df.get(term) ?? 0; const idf = Math.log(1 + (documents.length - docFrequency + 0.5) / (docFrequency + 0.5));
      score += idf * (frequency * 2.2) / (frequency + 1.2 * (0.25 + 0.75 * tokens.length / averageLength));
    }
    const exactQuery = normalizeWhitespace(query.toLowerCase());
    if (exactQuery.length >= 5 && normalizeWhitespace(chunk.text.toLowerCase()).includes(exactQuery)) score += 2.5;
    score -= citationPenalty(chunk.text) * 0.5;
    return { ...chunk, score, matchedTerms };
  });
  // Turkish intent expansion adds several English alternatives; requiring all of
  // them would wrongly hide a page that contains just the precise term “dataset”.
  const minimumMatches = directTerms.length > 3 && directTerms.length === queryTerms.length ? 2 : 1;
  return results.filter((item) => item.matchedTerms >= minimumMatches && (item.score ?? 0) > 0.15).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).reduce<TextChunk[]>((selected, item) => {
    if (selected.length >= 5 || selected.some((chosen) => textOverlap(chosen.text, item.text) > 0.75)) return selected;
    selected.push(item); return selected;
  }, []);
};
