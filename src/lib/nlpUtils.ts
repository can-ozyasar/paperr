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

// Heuristic TextRank/Scoring for X-Ray (Professional Academic NLP Engine)
export const localXRay = (pages: PdfPage[]): TextChunk[] => {
  const chunks = chunkText(pages);
  
  // 1. Dynamic Topic Extraction (Extract top Bigrams)
  const allTokens = chunks.flatMap(c => tokenize(c.text));
  const bigramFreq: Record<string, number> = {};
  for (let i = 0; i < allTokens.length - 1; i++) {
    const bg = `${allTokens[i]} ${allTokens[i+1]}`;
    bigramFreq[bg] = (bigramFreq[bg] || 0) + 1;
  }
  const topBigrams = Object.entries(bigramFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(entry => entry[0]);

  // 2. Academic Phraseology
  const rules = [
    { 
      label: "Temel Problem / Motivasyon", 
      phrases: ["the main challenge", "to address this issue", "has not been fully explored", "remains a challenge", "the objective of this", "motivation behind", "however, existing", "a major limitation"] 
    },
    { 
      label: "Önerilen Çözüm / Katkı", 
      phrases: ["in this paper, we propose", "our main contributions are", "we introduce a novel", "we present a", "to this end, we", "we propose a", "our approach", "the core contribution"] 
    },
    { 
      label: "Metodoloji", 
      phrases: ["is composed of", "the overall architecture", "we employ", "can be defined as", "the proposed method", "we utilize", "is formulated as", "algorithmic framework"] 
    },
    { 
      label: "Veri Seti / Deney", 
      phrases: ["dataset used in", "experimental setup", "implementation details", "we evaluate our", "metrics used", "baseline models", "data collection", "training parameters"] 
    },
    { 
      label: "Sonuçlar", 
      phrases: ["results show that", "outperforms the state-of-the-art", "we achieve", "experimental results demonstrate", "it is evident that", "superior performance", "compared to the baselines"] 
    }
  ];
  
  const selectedChunks: TextChunk[] = [];
  const usedPages = new Set<number>();
  
  rules.forEach(rule => {
    let bestChunk: TextChunk | null = null;
    let maxScore = 0;
    
    chunks.forEach(chunk => {
      const lowerText = chunk.text.toLowerCase();
      
      // Penalty: Too many citations (Literature Review Filter)
      const citationMatches = chunk.text.match(/et al\.|\[\d+(,\s*\d+)*\]|\(\w+,\s*\d{4}\)/g);
      const citationCount = citationMatches ? citationMatches.length : 0;
      const citationPenalty = citationCount > 2 ? 0.3 : 1.0;

      // Ownership Bonus
      const ownershipBonus = (lowerText.match(/\b(we|our)\b/g) || []).length > 1 ? 1.5 : 1.0;

      // Dynamic Topic Bonus
      let topicBonus = 1.0;
      topBigrams.forEach(bg => {
        if (lowerText.includes(bg)) topicBonus += 0.2;
      });

      // Page Penalty (Variety)
      const pagePenalty = usedPages.has(chunk.pageNumber) ? 0.2 : 1.0;
      
      let matchCount = 0;
      rule.phrases.forEach(phrase => {
        if (lowerText.includes(phrase)) matchCount += 2; // Exact phrase match is very strong
      });
      // Fallback: Also check individual words if no phrases match, but weaker
      if (matchCount === 0) {
        const words = rule.phrases.map(p => p.split(" ")[0]);
        words.forEach(w => {
          if (lowerText.includes(w) && w.length > 4) matchCount += 0.5;
        });
      }
      
      // Location Boost
      let locationBoost = 1.0;
      if (rule.label.includes("Problem") || rule.label.includes("Katkı")) {
        if (chunk.pageNumber <= 2) locationBoost = 2.0;
      }
      if (rule.label.includes("Sonuçlar")) {
        if (chunk.pageNumber >= pages.length - 2) locationBoost = 2.0;
      }
      
      const score = matchCount * locationBoost * pagePenalty * citationPenalty * ownershipBonus * topicBonus;
      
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
  
  return selectedChunks.sort((a, b) => a.pageNumber - b.pageNumber);
};
