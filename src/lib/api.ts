/**
 * Smart Reader API Layer
 * Handles caching and simulated LLM requests.
 */

// Cache Keys
const CACHE_PREFIX = "paperr_cache_";

export type ApiResult = {
  text: string;
  type: "translation" | "simplification";
};

/**
 * Gets data from LocalStorage
 */
const getFromCache = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(CACHE_PREFIX + key);
};

/**
 * Saves data to LocalStorage
 */
const saveToCache = (key: string, data: string) => {
  if (typeof window === "undefined") return;
  localStorage.setItem(CACHE_PREFIX + key, data);
};

/**
 * Generates a consistent hash for a string to use as a cache key
 */
const generateKey = (text: string, type: string) => {
  const clean = text.trim().toLowerCase().replace(/\s+/g, "_");
  // Basic hashing for long texts
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    const char = clean.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return `${type}_${Math.abs(hash)}`;
};

export type VocabItem = { 
  word: string; 
  meaning: string; 
  etymology?: string;
  context?: string;
  timestamp: number;
};

export const getVocabulary = (): VocabItem[] => {
  if (typeof window === "undefined") return [];
  const stored = localStorage.getItem("paperr_vocabulary");
  return stored ? JSON.parse(stored) : [];
};

const saveToVocabulary = (word: string, meaning: string, etymology?: string, context?: string) => {
  if (typeof window === "undefined") return;
  const vocab = getVocabulary();
  // Avoid duplicates
  if (!vocab.some(v => v.word.toLowerCase() === word.toLowerCase())) {
    vocab.push({ word, meaning, etymology, context, timestamp: Date.now() });
    localStorage.setItem("paperr_vocabulary", JSON.stringify(vocab));
  }
};

/**
 * Helper to call Gemini API
 */
const callGemini = async (prompt: string, aiToken: string): Promise<string> => {
  const model = "gemini-3.5-flash-lite"; // Updated model
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${aiToken}`;
  
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3 }
    })
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || "Gemini API Hatası");
  }

  const data = await response.json();
  return data.candidates[0].content.parts[0].text;
};

/**
 * Main API function to translate a single word with engineering context
 */
export const translateWord = async (word: string, context?: string): Promise<{ meaning: string; etymology?: string }> => {
  const cleanWord = word.trim();
  if (!cleanWord) return { meaning: "" };

  const cacheKey = generateKey(cleanWord + (context || ""), "trans_gemini");
  const cached = getFromCache(cacheKey);
  
  if (cached) {
    const data = JSON.parse(cached);
    console.log("🟢 Serving from Cache:", cleanWord);
    saveToVocabulary(cleanWord, data.meaning, data.etymology, context);
    return data;
  }

  console.log("🟠 Fetching from API:", cleanWord);
  
  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;

  if (aiToken) {
    try {
      const prompt = `Sen uzman bir çevirmen ve yerelleştirme (localization) uzmanısın. Bana şu kelimenin/cümlenin Türkçe çevirisini ve etimolojisini (türünü) JSON formatında dön. Başka hiçbir açıklama yapma, sadece JSON dön. Lütfen kelimesi kelimesine (kitabi) çeviri yapmaktan kaçın; bağlama en uygun, en doğal ve ana dili Türkçe olan birinin kullanacağı kaliteli tam karşılıkları ver.

Kelime/Cümle: "${cleanWord}"
İçinde geçtiği bağlam (context): "${context || 'Yok'}"

Beklenen JSON Formatı:
{
  "meaning": "Türkçe anlamı (bağlama ve doğal kullanıma en uygun olan)",
  "etymology": "Kelimenin türü (isim, sıfat vs) veya kökeni kısa bilgi"
}`;
      
      const rawResponse = await callGemini(prompt, aiToken);
      // Remove markdown json blocks if any
      const jsonStr = rawResponse.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(jsonStr);
      
      const result = {
        meaning: parsed.meaning || "Çeviri bulunamadı",
        etymology: parsed.etymology || "Yapay Zeka"
      };
      
      saveToCache(cacheKey, JSON.stringify(result));
      saveToVocabulary(cleanWord, result.meaning, result.etymology, context);
      return result;
    } catch (e) {
      console.error("Gemini Translation Error", e);
    }
  }

  // Fallback to free dictionary API if no AI token
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`);
    if (response.ok) {
      const data = await response.json();
      const firstMeaning = data[0]?.meanings[0]?.definitions[0]?.definition || "Anlam bulunamadı.";
      const partOfSpeech = data[0]?.meanings[0]?.partOfSpeech || "";
      
      const result = {
        meaning: firstMeaning,
        etymology: partOfSpeech ? `Tür: ${partOfSpeech}` : "API'den alındı"
      };
      
      saveToCache(cacheKey, JSON.stringify(result));
      saveToVocabulary(cleanWord, result.meaning, result.etymology, context);
      return result;
    }
  } catch (e) {
    console.error("Dictionary API Error", e);
  }

  return { meaning: aiToken ? `Çeviri yapılamadı (API Hatası).` : `Cümle çevirisi veya Türkçe kelimeler için lütfen 'Bulut' sekmesinden ücretsiz Gemini API anahtarınızı ekleyin.` };
};

/**
 * Main API function to simplify complex text
 */
export const simplifyText = async (text: string): Promise<string> => {
  const cleanText = text.trim();
  if (!cleanText) return "";

  const cacheKey = generateKey(cleanText, "simp_gemini");
  const cached = getFromCache(cacheKey);
  
  if (cached) {
    console.log("🟢 Serving from Cache (Simplification)");
    return cached;
  }

  console.log("🟠 Fetching from API (Simplification)");
  
  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;

  if (aiToken) {
    try {
      const prompt = `You are an expert academic and teacher. Rewrite the following complex academic English text into much simpler, easy-to-understand English (B1/B2 level) as if you are explaining it to a high school student. Only return the simplified result without any extra explanation or formatting.

Text:
"${cleanText}"`;
      
      const result = await callGemini(prompt, aiToken);
      saveToCache(cacheKey, result);
      return result;
    } catch (e: any) {
      console.error("Gemini Simplification Error", e);
      return `Yapay Zeka Hatası: ${e.message}`;
    }
  }

  // Gerçek kullanıcı için LLM API Entegrasyon uyarısı
  const result = `Metin basitleştirme/özetleme işlemi için Yapay Zeka (LLM) API bağlantısı gereklidir. Lütfen sistem ayarlarından geçerli bir Gemini API anahtarı ekleyin.`;
  return result;
};

/**
 * Main API function to analyze an image using Gemini Vision
 */
export const analyzeImage = async (base64Image: string): Promise<string> => {
  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;
  if (!aiToken) {
    return `Görsel analizi için Yapay Zeka (LLM) API bağlantısı gereklidir. Lütfen sistem ayarlarından geçerli bir Gemini API anahtarı ekleyin.`;
  }

  try {
    const prompt = "Sen uzman bir bilim insanı ve akademisyensin. Lütfen bu görseli (grafik, tablo veya figür olabilir) detaylı bir şekilde analiz et ve akademik bir dille ancak anlaşılır şekilde Türkçe olarak açıkla. Görseldeki ana bulguları, eksenleri, trendleri veya tablo verilerini madde madde veya akıcı bir paragraf halinde sun. Sadece analizi yaz, başka giriş cümlesi kullanma.";
    const model = "gemini-1.5-pro"; // Use 1.5 pro for vision capabilities
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${aiToken}`;
    
    const base64Content = base64Image.includes(',') ? base64Image.split(',')[1] : base64Image;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: "image/png",
                data: base64Content
              }
            }
          ]
        }],
        generationConfig: { temperature: 0.4 }
      })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error?.message || "Gemini Vision API Hatası");
    }

    const data = await response.json();
    return data.candidates[0].content.parts[0].text;
  } catch (e: any) {
    console.error("Gemini Vision Error", e);
    return `Yapay Zeka Hatası: ${e.message}`;
  }
};

import { localRadarSearch } from "./nlpUtils";

/**
 * Radar API: Finds specific information in the paper text using Local RAG.
 */
export const findInPaper = async (query: string, pdfText: {pageNumber: number, text: string}[]): Promise<{pageNumber: number, quote: string}[]> => {
  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;
  if (!aiToken) throw new Error("Radar için Gemini API Anahtarı gereklidir.");

  // LOCAL RAG: Pre-filter the 30-page PDF to just the top 3 most relevant chunks
  const topChunks = localRadarSearch(query, pdfText);
  if (topChunks.length === 0) return [];
  
  const contextStr = topChunks.map(c => `--- PAGE ${c.pageNumber} ---\n${c.text}`).join("\n\n");
  
  const prompt = `You are a helpful academic librarian. Your job is to find the exact pages and original English quotes from the following paper that answer the user's query.
Do NOT summarize the answer. Instead, extract the most relevant sentences or paragraphs directly from the paper.

User Query: "${query}"

Return the result STRICTLY as a JSON array of objects. Each object must have:
- "pageNumber" (integer)
- "quote" (string, the exact original English text from that page)

Max 3 results. If no results found, return [].

Paper Content:
${contextStr}
`;

  try {
    const rawRes = await callGemini(prompt, aiToken);
    
    // Attempt to parse JSON from the markdown block or raw text
    const jsonMatch = rawRes.match(/```json\n([\s\S]*?)\n```/);
    const jsonStr = jsonMatch ? jsonMatch[1] : rawRes;
    
    const parsed = JSON.parse(jsonStr.trim());
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch (e: any) {
    console.error("Gemini Radar Error:", e);
    throw new Error(e.message || "Radar taraması başarısız oldu.");
  }
};

/**
 * X-Ray API: Generates a 5-7 point reading list for 80% understanding.
 */
export const generateXRayMap = async (pdfText: {pageNumber: number, text: string}[]): Promise<{title: string, pageNumber: number, quote: string}[]> => {
  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;
  if (!aiToken) throw new Error("X-Ray için Gemini API Anahtarı gereklidir.");

  const contextStr = pdfText.map(p => `--- PAGE ${p.pageNumber} ---\n${p.text}`).join("\n\n");
  
  const prompt = `You are an expert academic researcher. Your task is to identify the absolute most critical 5 to 7 paragraphs in this paper that are required to achieve 80% understanding of its core contribution, methodology, and results (the Pareto principle 80/20 rule).
Do NOT summarize the text. Extract the exact original English paragraphs or sentences from the paper.

Return the result STRICTLY as a JSON array of objects, ordered logically for reading (e.g., Problem, Contribution, Method, Results).
Each object must have:
- "title" (string, a short Turkish label describing what this part is, e.g., "Ana Katkı", "Veri Seti", "Kritik Formül")
- "pageNumber" (integer)
- "quote" (string, the exact original English text from that page)

Max 7 results.

Paper Content:
${contextStr}
`;

  try {
    const rawRes = await callGemini(prompt, aiToken);
    const jsonMatch = rawRes.match(/```json\n([\s\S]*?)\n```/);
    const jsonStr = jsonMatch ? jsonMatch[1] : rawRes;
    
    const parsed = JSON.parse(jsonStr.trim());
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch (e: any) {
    console.error("Gemini X-Ray Error:", e);
    throw new Error(e.message || "X-Ray taraması başarısız oldu.");
  }
};
