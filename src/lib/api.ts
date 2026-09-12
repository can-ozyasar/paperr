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

// Gemini now directs new Developer API users to 3.5 Flash. Keep older Flash
// versions only as fallbacks for existing keys/projects that still expose them.
const PREFERRED_GEMINI_MODELS = ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];
const modelByApiKey = new Map<string, Promise<string>>();

type GeminiModel = { name: string; supportedGenerationMethods?: string[] };

/** Finds a text-generation model that the current API key can actually use. */
const resolveGeminiModel = (aiToken: string, excludedModels: string[] = []): Promise<string> => {
  const cached = excludedModels.length === 0 ? modelByApiKey.get(aiToken) : undefined;
  if (cached) return cached;

  const resolution = (async () => {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${aiToken}`);
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error?.message || "Gemini model listesi alınamadı. API anahtarını kontrol edin.");
    }
    const payload = await response.json() as { models?: GeminiModel[] };
    const available = (payload.models || []).filter((model) => model.supportedGenerationMethods?.includes("generateContent") && !excludedModels.includes(model.name.replace(/^models\//, "")));
    const selected = PREFERRED_GEMINI_MODELS.find((preferred) => available.some((model) => model.name === `models/${preferred}`))
      ?? available.find((model) => /flash/i.test(model.name))?.name.replace(/^models\//, "")
      ?? available[0]?.name.replace(/^models\//, "");
    if (!selected) throw new Error("Bu API anahtarının generateContent kullanabilen bir Gemini modeline erişimi yok.");
    return selected;
  })();

  if (excludedModels.length === 0) {
    modelByApiKey.set(aiToken, resolution);
    resolution.catch(() => modelByApiKey.delete(aiToken));
  }
  return resolution;
};

/** Helper to call Gemini's GenerateContent API. */
const callGemini = async (prompt: string, aiToken: string, maxOutputTokens?: number): Promise<string> => {
  const makeRequest = (model: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${aiToken}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        ...(maxOutputTokens ? { maxOutputTokens } : {}),
      }
    })
  });

  let model = await resolveGeminiModel(aiToken);
  let response = await makeRequest(model);

  if (!response.ok) {
    let errorPayload: { error?: { message?: string } } | null = null;
    try { errorPayload = await response.json(); } catch { /* Use the generic error below. */ }
    const message = errorPayload?.error?.message || "Gemini API Hatası";
    if (/no longer available|not found|not supported/i.test(message)) {
      // Model availability may differ between API projects and can change
      // without notice. Remove the stale selection and retry the next model
      // advertised by this exact API key once.
      modelByApiKey.delete(aiToken);
      const fallbackModel = await resolveGeminiModel(aiToken, [model]);
      response = await makeRequest(fallbackModel);
      if (response.ok) {
        // The retry response is handled below just like the original response.
      } else {
        const fallbackPayload = await response.json().catch(() => null);
        throw new Error(fallbackPayload?.error?.message || message);
      }
    } else {
      throw new Error(message);
    }
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("").trim();
  if (!text) throw new Error("Yapay zeka boş bir yanıt döndürdü.");
  return text;
};

/**
 * Translates a selected sentence or paragraph without treating it as a
 * dictionary lookup. Keeping this separate from translateWord prevents the
 * model from returning only a definition for the first word of a selection.
 */
export const translateText = async (text: string): Promise<string> => {
  const cleanText = text.trim();
  if (!cleanText) return "";

  const cacheKey = generateKey(cleanText, "translation_full_v2");
  const cached = getFromCache(cacheKey);
  if (cached) return cached;

  const aiToken = typeof window !== "undefined" ? localStorage.getItem("paperr_ai_token") : null;
  if (!aiToken) {
    return "Cümle ve paragraf çevirisi için Bulut sekmesinden geçerli bir Gemini API anahtarı ekleyin.";
  }

  const prompt = `You are a professional English-to-Turkish academic translator.
Translate the ENTIRE source text below into natural, accurate Turkish.

Rules:
- Translate every sentence, clause, number, citation, and parenthetical expression; do not summarize, shorten, explain, or omit anything.
- Preserve paragraph breaks, lists, and the original order.
- Return only the Turkish translation. Do not add a heading, quotation marks, notes, or Markdown.

SOURCE TEXT START
${cleanText}
SOURCE TEXT END`;

  try {
    const translation = await callGemini(prompt, aiToken, 4096);
    // A one-line answer for a multi-sentence selection is almost always a
    // summary. Retry once with an explicit completeness check instead of
    // presenting a misleading partial translation.
    const sourceSentences = (cleanText.match(/[.!?]+/g) || []).length;
    const translatedSentences = (translation.match(/[.!?]+/g) || []).length;
    if (sourceSentences >= 3 && translatedSentences === 0) {
      const retry = await callGemini(`${prompt}\n\nYour previous response was incomplete. Return the complete Turkish translation of every sentence now.`, aiToken, 4096);
      saveToCache(cacheKey, retry);
      return retry;
    }
    saveToCache(cacheKey, translation);
    return translation;
  } catch (error: unknown) {
    console.error("Gemini Full Translation Error", error);
    throw new Error(error instanceof Error ? error.message : "Çeviri yapılamadı.");
  }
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

  let aiError: string | null = null;
  if (aiToken) {
    try {
      const prompt = `You are an expert English-to-Turkish academic translator.
Translate the supplied term into its most natural Turkish equivalent for the given context. Do not provide a literal or robotic translation.

TERM: "${cleanWord}"
CONTEXT: "${context || "No additional context"}"

Return valid JSON only, with no Markdown or surrounding explanation:
{
  "meaning": "the natural Turkish translation",
  "etymology": "a concise part-of-speech or origin note in Turkish"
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
    } catch (e: unknown) {
      console.error("Gemini Translation Error", e);
      aiError = e instanceof Error ? e.message : "Bilinmeyen Gemini hatası";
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

  return { meaning: aiToken ? `Çeviri servisi hatası: ${aiError || "Yanıt alınamadı."}` : `Cümle çevirisi veya Türkçe kelimeler için lütfen 'Bulut' sekmesinden ücretsiz Gemini API anahtarınızı ekleyin.` };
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
    const prompt = "You are an expert academic researcher. Analyze this figure, chart, table, or image clearly and accurately. Explain the main findings, axes, trends, and important values in Turkish. Return only the analysis, without an introduction or Markdown heading.";
    const model = await resolveGeminiModel(aiToken);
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
