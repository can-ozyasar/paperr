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
 * Main API function to translate a single word with engineering context
 */
export const translateWord = async (word: string, context?: string): Promise<{ meaning: string; etymology?: string }> => {
  const cleanWord = word.trim();
  if (!cleanWord) return { meaning: "" };

  const cacheKey = generateKey(cleanWord, "trans_v2");
  const cached = getFromCache(cacheKey);
  
  if (cached) {
    const data = JSON.parse(cached);
    console.log("🟢 Serving from Cache:", cleanWord);
    saveToVocabulary(cleanWord, data.meaning, data.etymology, context);
    return data;
  }

  console.log("🟠 Fetching from API:", cleanWord);
  
  // Real API Fetch (Free Dictionary API as fallback for real users)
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
    console.error("API Error", e);
  }

  const fallbackResult = { meaning: `"${cleanWord}" için sözlükte sonuç bulunamadı.` };
  return fallbackResult;
};

/**
 * Main API function to simplify complex text
 */
export const simplifyText = async (text: string): Promise<string> => {
  const cleanText = text.trim();
  if (!cleanText) return "";

  const cacheKey = generateKey(cleanText, "simp");
  const cached = getFromCache(cacheKey);
  
  if (cached) {
    console.log("🟢 Serving from Cache (Simplification)");
    return cached;
  }

  console.log("🟠 Fetching from API (Simplification)");
  
  // Gerçek kullanıcı için LLM API Entegrasyon uyarısı
  const result = `Metin basitleştirme/özetleme işlemi için Yapay Zeka (LLM) API bağlantısı gereklidir. Lütfen sistem ayarlarından geçerli bir API anahtarı ekleyin.`;

  saveToCache(cacheKey, result);
  return result;
};
