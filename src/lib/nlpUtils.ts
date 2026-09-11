export type PdfPage = { pageNumber: number, text: string };
export type TextChunk = { pageNumber: number, text: string, score?: number, title?: string };

// Stopwords for English
const stopWords = new Set(["the", "and", "a", "to", "of", "in", "is", "that", "it", "with", "as", "for", "on", "this", "by", "an", "we", "be", "are", "from", "which", "or", "can", "at"]);

const tokenize = (text: string): string[] => {
  return text.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word));
};

// Chunking: Sliding window of sentences
const chunkText = (pages: PdfPage[]): TextChunk[] => {
  const chunks: TextChunk[] = [];
  
  pages.forEach(page => {
    // Split by period, question mark, or exclamation followed by space
    const sentences = page.text.match(/[^.!?]+[.!?]+/g) || [page.text];
    let currentChunk = "";
    let currentWordCount = 0;
    
    sentences.forEach(sentence => {
      const words = sentence.trim().split(/\s+/).length;
      if (currentWordCount + words > 80) {
        if (currentChunk.trim().length > 20) {
          chunks.push({ pageNumber: page.pageNumber, text: currentChunk.trim() });
        }
        currentChunk = sentence + " ";
        currentWordCount = words;
      } else {
        currentChunk += sentence + " ";
        currentWordCount += words;
      }
    });
    
    if (currentChunk.trim().length > 20) {
      chunks.push({ pageNumber: page.pageNumber, text: currentChunk.trim() });
    }
  });
  
  return chunks;
};

// TF-IDF Search for Radar
export const localRadarSearch = (query: string, pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  const queryTokens = tokenize(query);
  
  if (queryTokens.length === 0) return chunks.slice(0, 3);
  
  // Calculate Document Frequency
  const df: Record<string, number> = {};
  const chunkTokensList = chunks.map(c => {
    const tokens = tokenize(c.text);
    const uniqueTokens = Array.from(new Set(tokens));
    uniqueTokens.forEach(t => {
      df[t] = (df[t] || 0) + 1;
    });
    return tokens;
  });
  
  const N = chunks.length;
  
  // Score chunks
  chunks.forEach((chunk, i) => {
    const tokens = chunkTokensList[i];
    let score = 0;
    
    queryTokens.forEach(qToken => {
      const tf = tokens.filter(t => t === qToken).length;
      if (tf > 0) {
        const idf = Math.log(N / (df[qToken] || 1));
        score += tf * idf;
      }
    });
    
    chunk.score = score;
  });
  
  // Sort and return top 5
  return chunks.sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
};

// Heuristic TextRank/Scoring for X-Ray
export const localXRay = (pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  
  const rules = [
    { label: "Temel Problem / Motivasyon", keywords: ["problem", "challenge", "motivation", "aim", "address", "lack", "however", "limitation"] },
    { label: "Önerilen Çözüm / Katkı", keywords: ["propose", "introduce", "we present", "novel", "contribution", "our approach", "we develop"] },
    { label: "Metodoloji", keywords: ["method", "architecture", "framework", "model", "equation", "algorithm", "design"] },
    { label: "Veri Seti / Deney", keywords: ["dataset", "experiment", "evaluation", "setup", "data", "metrics", "baseline"] },
    { label: "Sonuçlar", keywords: ["result", "outperform", "state-of-the-art", "demonstrate", "show that", "achieve", "accuracy"] }
  ];
  
  const selectedChunks: TextChunk[] = [];
  const usedPages = new Set<number>();
  
  rules.forEach(rule => {
    let bestChunk: TextChunk | null = null;
    let maxScore = 0;
    
    chunks.forEach(chunk => {
      // Penalize heavily if we already took a chunk from this exact page to ensure variety
      const pagePenalty = usedPages.has(chunk.pageNumber) ? 0.2 : 1.0;
      
      const lowerText = chunk.text.toLowerCase();
      let matchCount = 0;
      rule.keywords.forEach(kw => {
        if (lowerText.includes(kw)) matchCount++;
      });
      
      // Boost first 2 pages for Problem/Contribution, last 2 pages for Results
      let locationBoost = 1.0;
      if (rule.label.includes("Problem") || rule.label.includes("Katkı")) {
        if (chunk.pageNumber <= 2) locationBoost = 2.0;
      }
      if (rule.label.includes("Sonuçlar")) {
        if (chunk.pageNumber >= pages.length - 2) locationBoost = 2.0;
      }
      
      const score = matchCount * locationBoost * pagePenalty;
      if (score > maxScore && score > 0) {
        maxScore = score;
        bestChunk = chunk;
      }
    });
    
    if (bestChunk) {
      const chunk = bestChunk as TextChunk;
      selectedChunks.push({ 
        pageNumber: chunk.pageNumber,
        text: chunk.text,
        title: rule.label, 
        score: maxScore 
      });
      usedPages.add(chunk.pageNumber);
    }
  });
  
  // Sort by page number logically
  return selectedChunks.sort((a, b) => a.pageNumber - b.pageNumber);
};
