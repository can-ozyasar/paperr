"use client";

import React, { useState, useEffect, useRef } from "react";
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { translateText, translateWord, simplifyText } from "@/lib/api";
import { uploadPdfToGitHub, fetchPdfsFromGitHub } from "@/lib/github";
import { extractPdfText } from "@/lib/pdfUtils";
import { localRadarSearch, localXRay, type PdfPage } from "@/lib/nlpUtils";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, FileText, X, Hand, MousePointer2, Cloud, Highlighter, Plus, Minus, Maximize2, Move, Crop, Sparkles, Radar, Search, Target, Zap } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Mark from 'mark.js';

// Setup PDF worker
if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
}

interface PopupState {
  show: boolean;
  x: number;
  y: number;
  text: string;
}

export function SmartReader({ 
  currentDoc,
  onPdfStateChange,
  onLoadNewDoc,
  onCloseDoc,
  onNewDoc,
  activeDocs,
  onSelectDoc,
}: { 
  currentDoc?: any;
  onPdfStateChange?: (hasPdf: boolean) => void;
  onLoadNewDoc?: (doc: any) => void;
  onCloseDoc?: () => void;
  onNewDoc?: () => void;
  activeDocs?: any[];
  onSelectDoc?: (id: string | null) => void;
}) {
  const [popup, setPopup] = useState<PopupState>({ show: false, x: 0, y: 0, text: "" });
  const [isLoading, setIsLoading] = useState(false);
  const [resultModal, setResultModal] = useState<{show: boolean, title: string, text: string, originalText: string} | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);

  type HighlightRect = { top: number; left: number; width: number; height: number };
  type Highlight = { 
    id: string; 
    rects: HighlightRect[]; 
    scale: number; 
    color: string;
    apiResult?: { type: "translation" | "simplification" | "vision", text: string, originalText: string };
  };
  type XRayOverlay = {
    id: string;
    rects: HighlightRect[];
    backgroundColor: string;
    borderColor: string;
    active: boolean;
  };
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [xRayOverlays, setXRayOverlays] = useState<XRayOverlay[]>([]);
  const [isWidgetMinimized, setIsWidgetMinimized] = useState(false);

  // PDF State from props
  const pdfFile = currentDoc?.url || null;

  useEffect(() => {
    if (onPdfStateChange) {
      onPdfStateChange(pdfFile !== null);
    }
  }, [pdfFile, onPdfStateChange]);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.2);

  // Persist highlights to localStorage
  useEffect(() => {
    if (currentDoc) {
      const saved = localStorage.getItem(`paperr_highlights_${currentDoc.id}_${pageNumber}`);
      if (saved) {
        try {
          setHighlights(JSON.parse(saved));
        } catch (e) {
          setHighlights([]);
        }
      } else {
        setHighlights([]);
      }
    } else {
      setHighlights([]);
    }
  }, [currentDoc, pageNumber]);

  // Auto-save highlights
  useEffect(() => {
    // Only save if there's actually a change to prevent infinite loops from the loader above.
    // We can rely on the highlights state to represent truth for this page.
    if (currentDoc) {
      // Don't override with empty array if we just didn't load yet, but the above effect runs first.
      if (highlights.length > 0) {
        localStorage.setItem(`paperr_highlights_${currentDoc.id}_${pageNumber}`, JSON.stringify(highlights));
      } else {
        // Just checking if we explicitly cleared it (or it's naturally empty)
        localStorage.removeItem(`paperr_highlights_${currentDoc.id}_${pageNumber}`);
      }
    }
  }, [highlights, currentDoc, pageNumber]);

  // GitHub State
  const [githubPdfs, setGithubPdfs] = useState<{name: string, download_url: string}[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [isUrlLoading, setIsUrlLoading] = useState(false);

  // Pan & Crop Mode State
  const [isPanMode, setIsPanMode] = useState(false);
  const [isCropMode, setIsCropMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [startY, setStartY] = useState(0);
  
  // Crop selection coords
  const [cropStart, setCropStart] = useState<{x: number, y: number} | null>(null);
  const [cropCurrent, setCropCurrent] = useState<{x: number, y: number} | null>(null);
  const [cropPopup, setCropPopup] = useState<{show: boolean, x: number, y: number, base64: string, rect: HighlightRect} | null>(null);

  // Radar State
  const [isRadarOpen, setIsRadarOpen] = useState(false);
  const [radarQuery, setRadarQuery] = useState("");
  const [isRadarScanning, setIsRadarScanning] = useState(false);
  const [radarResults, setRadarResults] = useState<{pageNumber: number, quote: string}[] | null>(null);
  const [activeRadarQuote, setActiveRadarQuote] = useState<string | null>(null);
  
  // X-Ray State
  const [isXRayOpen, setIsXRayOpen] = useState(false);
  const [isXRayScanning, setIsXRayScanning] = useState(false);
  const [xRayResults, setXRayResults] = useState<{title?: string, pageNumber: number, text: string, score?: number}[] | null>(null);
  const [xRayHighlightMode, setXRayHighlightMode] = useState(false);

  const markInstanceRef = useRef<any>(null);
  const extractedTextRef = useRef<{ documentId: string; pages: PdfPage[] } | null>(null);
  const analysisRunRef = useRef(0);
  const radarRunRef = useRef(0);
  const xRayRunRef = useRef(0);
  const activeDocIdRef = useRef<string | null>(null);
  const highlightRenderRef = useRef(0);
  
  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    fetchPdfsFromGitHub().then(setGithubPdfs).catch(() => {});
  }, []);

  // A document's text is immutable during a reader session. Keeping it in memory
  // avoids reparsing a potentially large PDF for every Radar/X-Ray action.
  useEffect(() => {
    activeDocIdRef.current = currentDoc?.id ?? null;
    analysisRunRef.current += 1;
    radarRunRef.current += 1;
    xRayRunRef.current += 1;
    extractedTextRef.current = null;
    setRadarResults(null);
    setXRayResults(null);
    setActiveRadarQuote(null);
    setXRayHighlightMode(false);
    setXRayOverlays([]);
    setIsRadarScanning(false);
    setIsXRayScanning(false);
  }, [currentDoc?.id]);

  const getDocumentText = async (): Promise<PdfPage[]> => {
    if (!pdfFile || !currentDoc?.id) throw new Error("Önce bir PDF açın.");
    const cachedText = extractedTextRef.current;
    if (cachedText && cachedText.documentId === currentDoc.id) return cachedText.pages;
    const documentId = currentDoc.id;
    const pages = await extractPdfText(pdfFile);
    const usefulPages = pages.filter((page) => page.text.trim().length > 20);
    if (!usefulPages.length) throw new Error("PDF'de analiz edilebilir seçilebilir metin bulunamadı.");
    if (activeDocIdRef.current === documentId) extractedTextRef.current = { documentId, pages: usefulPages };
    return usefulPages;
  };

  // Spacebar toggle for Pan Mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        setIsPanMode(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsPanMode(false);
        setIsDragging(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type === "application/pdf") {
      if (onLoadNewDoc) {
        const docId = file.name.replace('.pdf', '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        onLoadNewDoc({
          id: docId,
          name: file.name,
          url: file
        });
      }
      setPageNumber(1);
      
      
      const MAX_MB = 20;
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.warning("Dosya çok büyük (20MB+)", {
          description: "Makale başarıyla açıldı ancak GitHub bulutuna yüklenmeyecek (Performans kısıtı).",
          duration: 5000,
        });
        return;
      }

      // Background upload
      setIsUploading(true);
      toast.info("PDF buluta (GitHub) yükleniyor...");
      try {
        await uploadPdfToGitHub(file);
        toast.success("PDF başarıyla buluta yüklendi!");
        fetchPdfsFromGitHub().then(setGithubPdfs);
      } catch (err: any) {
        toast.error("Yükleme hatası: " + (err.message || "Bilinmeyen hata"));
      } finally {
        setIsUploading(false);
      }
    } else {
      toast.error("Lütfen geçerli bir PDF dosyası seçin.");
    }
  };

  const handleUrlLoad = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!urlInput.trim()) return;

    try {
      setIsUrlLoading(true);
      toast.info("PDF URL'den indiriliyor...");

      const res = await fetch(`/api/proxy-pdf?url=${encodeURIComponent(urlInput.trim())}`);
      if (!res.ok) {
        throw new Error(`İndirme başarısız: ${res.statusText}`);
      }

      const blob = await res.blob();
      let filename = urlInput.split('/').pop() || "makale.pdf";
      if (!filename.toLowerCase().endsWith('.pdf')) filename += ".pdf";

      const file = new File([blob], filename, { type: "application/pdf" });

      if (onLoadNewDoc) {
        const docId = file.name.replace('.pdf', '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        onLoadNewDoc({
          id: docId,
          name: file.name,
          url: file
        });
      }
      setPageNumber(1);
      

      const MAX_MB = 20;
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.warning("Dosya çok büyük (20MB+)", {
          description: "Makale başarıyla açıldı ancak GitHub bulutuna yüklenmeyecek (Performans kısıtı).",
          duration: 5000,
        });
        return;
      }

      setIsUploading(true);
      toast.info("PDF buluta (GitHub) yükleniyor...");
      try {
        await uploadPdfToGitHub(file);
        toast.success("PDF başarıyla buluta yüklendi!");
        fetchPdfsFromGitHub().then(setGithubPdfs);
      } catch (ghError: any) {
        toast.error("GitHub Yükleme Hatası", {
          description: "PDF okuyucuya yüklendi fakat buluta yedeklenemedi. 'Bulut' sekmesindeki yetkilerinizi kontrol edin.",
          duration: 7000,
        });
      }
      
      setUrlInput("");
    } catch (error: any) {
      toast.error("URL'den indirme hatası: " + (error.message || "Bilinmeyen hata"));
    } finally {
      setIsUrlLoading(false);
      setIsUploading(false);
    }
  };

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
  };

  const handleTextSelection = () => {
    if (isPanMode || isDragging) return; // Disable text selection popups when panning
    
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      if (!isLoading && !resultModal) {
        setPopup((prev) => ({ ...prev, show: false }));
      }
      return;
    }

    const text = selection.toString().trim();
    if (text.length > 0) {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      const containerRect = containerRef.current?.getBoundingClientRect();

      if (containerRect) {
        setPopup({
          show: true,
          x: rect.left - containerRect.left + rect.width / 2,
          y: rect.top - containerRect.top - 10,
          text,
        });
        
      }
    }
  };

  useEffect(() => {
    document.addEventListener("selectionchange", handleTextSelection);
    return () => document.removeEventListener("selectionchange", handleTextSelection);
  }, [isPanMode, isDragging]);

  const handleAction = async (action: "translate" | "simplify", overrideText?: string) => {
    setIsLoading(true);
    const targetText = overrideText || popup.text;
    
    // Asenkron işlemden önce seçimin koordinatlarını kaydet
    const selection = window.getSelection();
    const context = selection?.anchorNode?.textContent || undefined;
    let rects: HighlightRect[] = [];
    
    if (!overrideText && selection && !selection.isCollapsed && docRef.current) {
      const range = selection.getRangeAt(0);
      const clientRects = Array.from(range.getClientRects());
      const docRect = docRef.current.getBoundingClientRect();
      rects = clientRects.map(r => ({
        top: r.top - docRect.top,
        left: r.left - docRect.left,
        width: r.width,
        height: r.height,
      }));
    }
    
    try {
      let resText = "";
      if (action === "translate") {
        const wordCount = targetText.trim().split(/\s+/).filter(Boolean).length;
        if (wordCount <= 3) {
          const res = await translateWord(targetText, context);
          resText = res.meaning;
        } else {
          resText = await translateText(targetText);
        }
      } else {
        const res = await simplifyText(targetText);
        resText = res;
      }
      
      const title = action === "translate" ? "Çeviri Sonucu" : "Basitleştirilmiş Metin";
      setResultModal({ show: true, title, text: resText, originalText: targetText });
      setIsWidgetMinimized(false);

      if (rects.length > 0) {
        const newHighlight: Highlight = {
          id: Math.random().toString(36).substring(7),
          rects,
          scale: scale,
          color: action === "translate" ? "rgba(254, 240, 138, 0.4)" : "rgba(191, 219, 254, 0.4)", // Sarı ve Mavi
          apiResult: { type: action === "translate" ? "translation" : "simplification", text: resText, originalText: targetText }
        };
        setHighlights(prev => [...prev, newHighlight]);
        selection?.removeAllRanges();
      }

      setPopup(p => ({ ...p, show: false }));
      toast.success(action === "translate" ? "Çeviri tamamlandı." : "Metin basitleştirildi.");
    } catch (error: any) {
      toast.error(error.message || "İşlem başarısız.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleContainerClick = (e: React.MouseEvent | React.TouchEvent) => {
    if (isPanMode || isDragging || isCropMode) return;
    
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    let clientX, clientY;
    if ('touches' in e) {
       if (e.changedTouches.length > 1) return;
       clientX = e.changedTouches[0].clientX;
       clientY = e.changedTouches[0].clientY;
    } else {
       clientX = (e as React.MouseEvent).clientX;
       clientY = (e as React.MouseEvent).clientY;
    }

    if (docRef.current) {
       const docRect = docRef.current.getBoundingClientRect();
       const x = clientX - docRect.left;
       const y = clientY - docRect.top;

       // Find if x, y is inside any highlight rect
       for (const h of highlights) {
         if (!h.apiResult) continue;
         const ratio = scale / h.scale;
         for (const r of h.rects) {
           const rTop = r.top * ratio;
           const rLeft = r.left * ratio;
           const rBottom = rTop + r.height * ratio;
           const rRight = rLeft + r.width * ratio;
           // Add a small buffer for easier clicking
           if (x >= rLeft - 2 && x <= rRight + 2 && y >= rTop - 2 && y <= rBottom + 2) {
              setResultModal({ 
                show: true, 
                title: h.apiResult.type === 'translation' ? 'Çeviri Sonucu' : 'Basitleştirilmiş Metin', 
                text: h.apiResult.text, 
                originalText: h.apiResult.originalText 
              });
              setIsWidgetMinimized(false);
              return;
           }
         }
       }
    }

    let target: HTMLElement;
    if ('touches' in e) {
       target = document.elementFromPoint(clientX, clientY) as HTMLElement;
    } else {
       target = (e as React.MouseEvent).target as HTMLElement;
    }

    if (target && target.tagName === 'SPAN' && target.closest('.react-pdf__Page__textContent')) {
      const text = target.textContent?.trim();
      if (text && text.length > 2) {
        const rect = target.getBoundingClientRect();
        const containerRect = containerRef.current?.getBoundingClientRect();
        if (containerRect) {
          setPopup({
            show: true,
            x: rect.left - containerRect.left + rect.width / 2,
            y: rect.top - containerRect.top - 10,
            text,
          });
        }
      }
    }
  };

  const handleCropActionVision = async () => {
    if (!cropPopup) return;
    setIsLoading(true);
    try {
      const { analyzeImage } = await import('@/lib/api');
      const resText = await analyzeImage(cropPopup.base64);
      setResultModal({ show: true, title: "Görsel Analizi", text: resText, originalText: "Seçilen Görsel/Tablo Analizi" });
      setIsWidgetMinimized(false);
      setCropPopup(null);
      setCropStart(null);
      setCropCurrent(null);
    } catch (e: any) {
      toast.error(e.message || "Analiz başarısız oldu.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCropActionNote = async () => {
    if (!cropPopup) return;
    setIsLoading(true);
    try {
      const { uploadImageToGitHub } = await import('@/lib/github');
      const filename = `crop_${Date.now()}.png`;
      const url = await uploadImageToGitHub(cropPopup.base64, filename);
      
      const event = new CustomEvent('add-to-note', { detail: `\n![Görsel Analizi](${url})\n\n` });
      window.dispatchEvent(event);
      toast.success("Görsel nota eklendi!");
      setCropPopup(null);
      setCropStart(null);
      setCropCurrent(null);
    } catch (e: any) {
      toast.error(e.message || "Görsel yüklenemedi. GitHub ayarlarınızı kontrol edin.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePageRenderSuccess = () => {
    const renderId = ++highlightRenderRef.current;
    setTimeout(() => {
      if (renderId !== highlightRenderRef.current) return;
      const textLayer = docRef.current?.querySelector('.react-pdf__Page__textContent');
      if (!textLayer) return;

      // Always clear previous marks
      if (markInstanceRef.current) {
        markInstanceRef.current.unmark();
      }
      markInstanceRef.current = new Mark(textLayer as HTMLElement);

      const markExcerpt = (excerpt: string, className: string, shouldScroll = false) => {
        const exactText = excerpt.replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
        if (exactText.length < 20) return;
        const options = {
          accuracy: "exactly" as const,
          separateWordSearch: false,
          acrossElements: true,
          ignoreJoiners: true,
          ignorePunctuation: [":", ";", ",", ".", "-", "–", "—", "(", ")", "\"", "'", "[", "]"],
          className,
          done: (marks: number) => {
            if (marks > 0 && shouldScroll) {
              textLayer.querySelector(`mark.${className}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            // A PDF's visual text layer can contain a line-break hyphen that
            // makes full-paragraph matching impossible. In that case, preserve
            // meaning by highlighting complete sentences only—never a partial
            // word sequence from the middle of a sentence.
            if (marks === 0) {
              const sentences = exactText.match(/[^.!?]+[.!?]+/g) || [];
              sentences.filter((sentence) => sentence.trim().length >= 35).forEach((sentence) => {
                markInstanceRef.current.mark(sentence.trim(), { ...options, done: undefined });
              });
            }
          },
        };
        markInstanceRef.current.mark(exactText, options);
      };

      const activeXRayResult = xRayResults?.find((result) => result.text === activeRadarQuote);
      const buildXRayOverlays = () => {
        if (!xRayHighlightMode || !xRayResults || !docRef.current) {
          setXRayOverlays([]);
          return;
        }

        const docRect = docRef.current.getBoundingClientRect();
        const spans = Array.from(textLayer.querySelectorAll("span")).filter((span) => span.textContent?.trim() && !span.classList.contains("endOfContent"));
        const normalizeToken = (value: string) => value.toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}]/gu, "");
        const layerTokens = spans.flatMap((span, spanIndex) => (span.textContent || "").split(/\s+/).map(normalizeToken).filter(Boolean).map((token) => ({ token, spanIndex })));
        const palette = [
          { backgroundColor: "rgba(249, 115, 22, 0.48)", borderColor: "rgba(194, 65, 12, 0.95)" },
          { backgroundColor: "rgba(234, 179, 8, 0.48)", borderColor: "rgba(161, 98, 7, 0.95)" },
          { backgroundColor: "rgba(236, 72, 153, 0.42)", borderColor: "rgba(190, 24, 93, 0.95)" },
          { backgroundColor: "rgba(139, 92, 246, 0.42)", borderColor: "rgba(109, 40, 217, 0.95)" },
        ];

        const overlays = xRayResults.flatMap((result, resultIndex): XRayOverlay[] => {
          if (result.pageNumber !== pageNumber) return [];
          const excerptTokens = result.text.split(/\s+/).map(normalizeToken).filter(Boolean);
          if (!excerptTokens.length || !layerTokens.length) return [];

          // Prefer the start of the selected paragraph, but tolerate PDF.js
          // joining/hyphenating a few tokens differently. The best matching
          // sequence is then painted from the real on-screen text spans.
          let bestStart = -1;
          let bestScore = 0;
          let bestOffset = 0;
          const anchorLimit = Math.min(excerptTokens.length, 14);
          for (let offset = 0; offset < anchorLimit; offset++) {
            for (let start = 0; start < layerTokens.length; start++) {
              if (layerTokens[start].token !== excerptTokens[offset]) continue;
              let score = 0;
              const comparisonLength = Math.min(48, excerptTokens.length - offset, layerTokens.length - start);
              for (let step = 0; step < comparisonLength; step++) {
                if (layerTokens[start + step].token === excerptTokens[offset + step]) score++;
              }
              if (score > bestScore) {
                bestStart = start;
                bestScore = score;
                bestOffset = offset;
              }
            }
          }
          // At least three consecutive-ish terms are required, preventing a
          // generic word such as "the" from painting an unrelated passage.
          if (bestStart < 0 || bestScore < Math.min(3, excerptTokens.length)) return [];

          const visualStart = Math.max(0, bestStart - bestOffset);
          const endToken = Math.min(layerTokens.length - 1, visualStart + excerptTokens.length - 1);
          const spanIndexes = [...new Set(layerTokens.slice(visualStart, endToken + 1).map((item) => item.spanIndex))];
          const rects: HighlightRect[] = [];
          for (const spanIndex of spanIndexes) {
            const rect = spans[spanIndex].getBoundingClientRect();
            if (!rect.width || !rect.height) continue;
            const previous = rects[rects.length - 1];
            const top = rect.top - docRect.top;
            const left = rect.left - docRect.left;
            if (previous && Math.abs(previous.top - top) < 3 && left - (previous.left + previous.width) < 14) {
              previous.width = Math.max(previous.width, left + rect.width - previous.left);
              previous.height = Math.max(previous.height, rect.height);
            } else {
              rects.push({ top, left, width: rect.width, height: rect.height });
            }
          }
          if (!rects.length) return [];
          const color = palette[resultIndex % palette.length];
          return [{
            id: `${result.pageNumber}-${resultIndex}`,
            rects,
            ...color,
            active: result.text === activeRadarQuote,
          }];
        });
        setXRayOverlays(overlays);
      };

      buildXRayOverlays();
      // X-Ray always uses the source paragraph itself. `exactly` is crucial:
      // the prior partial matching could begin at an unrelated word and make a
      // recommendation look nonsensical.
      if (xRayHighlightMode && xRayResults) {
        xRayResults.filter((result) => result.pageNumber === pageNumber).forEach((result) => {
          const isActive = result.text === activeRadarQuote;
          markExcerpt(result.text, isActive ? "xray-active-highlight" : "xray-highlight", isActive);
        });
      }

      // Radar remains a separate, green targeted-search state. Do not let it
      // override the orange X-Ray paragraph that the user is currently reading.
      if (activeRadarQuote && !activeXRayResult) {
        markExcerpt(activeRadarQuote, "radar-active-highlight", true);
      }
    }, 350);
  };

  // Re-trigger highlights when activeRadarQuote changes on the SAME page
  useEffect(() => {
    if (docRef.current) {
      handlePageRenderSuccess();
    }
  }, [activeRadarQuote, xRayHighlightMode]);

  const handleRadarSearch = async (queryOverride?: string) => {
    const query = (queryOverride || radarQuery).trim();
    if (!query || !pdfFile) return;

    const run = ++radarRunRef.current;
    const session = analysisRunRef.current;
    const documentId = currentDoc?.id;
    setIsRadarScanning(true);
    setRadarResults(null);
    try {
      const textArray = await getDocumentText();
      const results = localRadarSearch(query, textArray).map(({ pageNumber, text }) => ({ pageNumber, quote: text }));
      // Ignore a late result when the user has changed documents or started a newer search.
      if (run !== radarRunRef.current || session !== analysisRunRef.current || activeDocIdRef.current !== documentId) return;
      setRadarResults(results);
      
      if (results.length > 0) {
        setPageNumber(results[0].pageNumber);
        setActiveRadarQuote(results[0].quote);
      } else {
        toast.info("Bu sorgu için makalede doğrulanabilir bir eşleşme bulunamadı.");
      }
    } catch (error: any) {
      toast.error(error.message || "Radar taraması başarısız oldu.");
    } finally {
      if (run === radarRunRef.current) setIsRadarScanning(false);
    }
  };

  const handleXRayScan = async () => {
    if (!pdfFile) return;
    const run = ++xRayRunRef.current;
    const session = analysisRunRef.current;
    const documentId = currentDoc?.id;
    setIsXRayScanning(true);
    setXRayResults(null);
    setXRayHighlightMode(false);
    try {
      const textArray = await getDocumentText();
      const results = localXRay(textArray);
      if (run !== xRayRunRef.current || session !== analysisRunRef.current || activeDocIdRef.current !== documentId) return;

      setXRayResults(results);
      setXRayHighlightMode(true); // Enable PDF highlighting
      
      if (results.length > 0) {
        setPageNumber(results[0].pageNumber);
        setActiveRadarQuote(results[0].text);
        toast.success(`${results.length} kritik bölge tespit edildi!`);
      } else {
        toast.info("X-Ray haritası çıkarılamadı.");
      }
    } catch (error: any) {
      toast.error(error.message || "X-Ray taraması başarısız oldu.");
    } finally {
      if (run === xRayRunRef.current) setIsXRayScanning(false);
    }
  };

  const handleAddToNote = (textToAdd: string) => {
    const event = new CustomEvent('add-to-note', { detail: `> ${textToAdd}\n\n` });
    window.dispatchEvent(event);
    toast.success("Nota eklendi!");
    setPopup((p) => ({ ...p, show: false }));
    
  };

  const handleHighlight = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !docRef.current) return;

    const range = selection.getRangeAt(0);
    const clientRects = Array.from(range.getClientRects());
    const docRect = docRef.current.getBoundingClientRect();

    const rects = clientRects.map(r => ({
      top: r.top - docRect.top,
      left: r.left - docRect.left,
      width: r.width,
      height: r.height,
    }));

    const newHighlight: Highlight = {
      id: Math.random().toString(36).substring(7),
      rects,
      scale: scale, // kaydedildiği andaki yakınlaştırma seviyesi
      color: "#fef08a", // fosforlu sarı
    };

    setHighlights(prev => [...prev, newHighlight]);
    setPopup(p => ({ ...p, show: false }));
    selection.removeAllRanges();
    toast.success("Metin işaretlendi!");
  };

  // --- Mouse Panning & Crop Handlers ---
  const handleMouseDown = (e: React.MouseEvent) => {
    if (isCropMode && e.button === 0 && docRef.current) {
      e.preventDefault();
      const docRect = docRef.current.getBoundingClientRect();
      const x = e.clientX - docRect.left;
      const y = e.clientY - docRect.top;
      setCropStart({ x, y });
      setCropCurrent({ x, y });
      setCropPopup(null);
      return;
    }

    // Pan Mode aktifken (veya orta tekerleğe basıldığında) sürükleme yapılsın
    if ((isPanMode && e.button === 0) || e.button === 1) {
      e.preventDefault();
      setIsDragging(true);
      if (scrollRef.current) {
        setStartX(e.pageX - scrollRef.current.offsetLeft);
        setStartY(e.pageY - scrollRef.current.offsetTop);
        setScrollLeft(scrollRef.current.scrollLeft);
        setScrollTop(scrollRef.current.scrollTop);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isCropMode && cropStart && docRef.current) {
      e.preventDefault();
      const docRect = docRef.current.getBoundingClientRect();
      const x = e.clientX - docRect.left;
      const y = e.clientY - docRect.top;
      setCropCurrent({ x, y });
      return;
    }

    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const y = e.pageY - scrollRef.current.offsetTop;
    const walkX = (x - startX) * 1.5; // Scroll speed multiplier
    const walkY = (y - startY) * 1.5;
    scrollRef.current.scrollLeft = scrollLeft - walkX;
    scrollRef.current.scrollTop = scrollTop - walkY;
  };

  const extractCropImage = (rect: HighlightRect) => {
    const canvas = document.querySelector('.react-pdf__Page__canvas') as HTMLCanvasElement;
    if (!canvas) return;
    
    const cssWidth = canvas.getBoundingClientRect().width;
    const nativeWidth = canvas.width;
    const pixelRatio = nativeWidth / cssWidth;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = rect.width * pixelRatio;
    cropCanvas.height = rect.height * pixelRatio;
    
    const ctx = cropCanvas.getContext('2d');
    if (!ctx) return;
    
    const sx = rect.left * pixelRatio;
    const sy = rect.top * pixelRatio;
    const sw = rect.width * pixelRatio;
    const sh = rect.height * pixelRatio;

    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);
    const base64 = cropCanvas.toDataURL('image/png');
    
    setCropPopup({
      show: true,
      x: rect.left + rect.width / 2,
      y: rect.top - 10,
      base64,
      rect
    });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (isCropMode && cropStart && cropCurrent) {
      const left = Math.min(cropStart.x, cropCurrent.x);
      const top = Math.min(cropStart.y, cropCurrent.y);
      const width = Math.abs(cropCurrent.x - cropStart.x);
      const height = Math.abs(cropCurrent.y - cropStart.y);
      
      if (width > 10 && height > 10) {
        extractCropImage({ left, top, width, height });
      } else {
        setCropStart(null);
        setCropCurrent(null);
      }
      return;
    }
    setIsDragging(false);
  };

  // --- Native Wheel Handler (Fixes preventDefault passive issue) ---
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        setScale(s => Math.min(Math.max(0.5, s + delta), 3));
      }
    };

    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
    }

    return () => {
      if (container) {
        container.removeEventListener('wheel', handleWheel);
      }
    };
  }, []);

  return (
    <div className="flex-1 flex flex-col h-full bg-background relative" ref={containerRef}>
      {isLoading && isUploading && (
         <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center">
            <div className="bg-card p-6 rounded-2xl shadow-2xl flex flex-col items-center gap-4 border border-border w-64 text-center">
               <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
               <div>
                  <h3 className="font-bold text-foreground">Yükleniyor...</h3>
                  <p className="text-xs text-muted-foreground mt-1">Lütfen bekleyin</p>
               </div>
            </div>
         </div>
      )}
      
      {!pdfFile ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-4 md:p-8 relative overflow-hidden bg-background">
          {/* Subtle Background Pattern */}
          <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)', backgroundSize: '24px 24px' }}></div>
          
          <div className="w-full max-w-2xl bg-card border border-border/50 rounded-[2rem] shadow-2xl p-6 md:p-12 flex flex-col items-center relative z-10 overflow-hidden backdrop-blur-xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary/50 via-primary to-primary/50"></div>
          
          <div className="w-20 h-20 md:w-24 md:h-24 bg-primary/10 text-primary rounded-3xl flex items-center justify-center mb-6 md:mb-8 shadow-inner shadow-primary/20 animate-pulse-slow">
            <FileText size={40} className="md:w-12 md:h-12" strokeWidth={1.5} />
          </div>
          
          <h2 className="text-2xl md:text-4xl font-black text-foreground mb-3 md:mb-4 text-center tracking-tight">Yeni Bir Makale Açın</h2>
          <p className="text-sm md:text-base text-muted-foreground mb-8 md:mb-10 text-center max-w-md font-medium leading-relaxed">
            PDF dosyanızı cihazınızdan yükleyin veya direkt bir URL yapıştırarak buluta aktarın.
          </p>
          
          <label className="bg-primary text-primary-foreground px-5 py-3 md:px-6 md:py-4 rounded-xl md:rounded-2xl font-bold text-sm md:text-lg cursor-pointer hover:opacity-90 transition-opacity shadow-lg shadow-primary/25 hover:shadow-primary/40 mb-4 md:mb-8 flex items-center gap-2 md:gap-3">
            <FileText size={20} className="md:w-6 md:h-6" /> 
            {isUploading && !isUrlLoading ? "Yükleniyor..." : "Cihazdan Yükle"}
            <input type="file" accept="application/pdf" className="hidden" onChange={onFileChange} disabled={isUploading || isUrlLoading} />
          </label>

          <div className="w-full max-w-md mb-6 md:mb-8 relative px-2 sm:px-0">
            <div className="flex items-center gap-4 mb-3 md:mb-4">
              <div className="h-px bg-border flex-1" />
              <span className="text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">veya</span>
              <div className="h-px bg-border flex-1" />
            </div>
            
            <form onSubmit={handleUrlLoad} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                  <Cloud size={16} className="text-muted-foreground" />
                </div>
                <input 
                  type="url" 
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Arxiv vb. PDF linki yapıştır..." 
                  className="w-full bg-background border border-border rounded-xl pl-9 pr-4 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all disabled:opacity-50 shadow-sm"
                  disabled={isUploading || isUrlLoading}
                />
              </div>
              <button 
                type="submit"
                disabled={!urlInput || isUploading || isUrlLoading}
                className="bg-foreground text-background px-6 py-3 rounded-xl text-sm font-bold hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:hover:scale-100 whitespace-nowrap shadow-sm"
              >
                {isUrlLoading ? "İniyor..." : "Çek"}
              </button>
            </form>
            <p className="text-[11px] text-muted-foreground mt-3 font-medium text-center">
              Makale cihazınıza inmeden direkt buluta (GitHub) aktarılır.
            </p>
          </div>

          </div>

          {githubPdfs.length > 0 ? (
            <div className="w-full max-w-2xl mx-auto mt-10">
              <h4 className="text-lg md:text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                <span className="text-primary">📚</span> Bunlarla Devam Edebilirsin
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {githubPdfs.map(pdf => (
                  <button
                    key={pdf.name}
                    onClick={() => {
                      if (onLoadNewDoc) {
                        const decodedName = decodeURIComponent(pdf.name);
                        const docId = decodedName.replace('.pdf', '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
                        onLoadNewDoc({
                          id: docId,
                          name: decodedName,
                          url: pdf.download_url
                        });
                      }
                      setPageNumber(1);
                    }}
                    className="text-left bg-card hover:bg-muted text-foreground p-4 rounded-2xl transition-all hover:scale-[1.02] active:scale-[0.98] border border-border/50 hover:border-primary/20 flex flex-col gap-2 shadow-sm"
                  >
                    <FileText size={24} className="text-primary/80" />
                    <span className="text-sm font-bold line-clamp-2 leading-tight">{decodeURIComponent(pdf.name)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-2xl mx-auto mt-10 text-center bg-card/30 p-6 rounded-2xl border border-border/50">
              <span className="text-3xl mb-2 block">🐙</span>
              <h4 className="text-md font-bold text-foreground mb-1">Eski Makaleleriniz Burada Görünür</h4>
              <p className="text-sm text-muted-foreground">GitHub bağlantınızı sol menüdeki <b>Bulut</b> (GitHub Senk.) sekmesinden yaparak eski makalelerinize kaldığınız yerden devam edebilirsiniz.</p>
            </div>
          )}

        </div>
      ) : (
        <div className="w-full h-full flex flex-col">
          {/* Mobile Tabs */}
          {activeDocs && activeDocs.length > 0 && (
            <div className="md:hidden flex items-center gap-2 px-2 py-2 overflow-x-auto custom-scrollbar border-b border-border bg-muted/30 shrink-0">
              {activeDocs.map(doc => (
                <button
                  key={doc.id}
                  onClick={() => onSelectDoc && onSelectDoc(doc.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-2 ${
                    currentDoc?.id === doc.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-border'
                  }`}
                >
                  <FileText size={12} />
                  <span className="max-w-[100px] truncate">{doc.name}</span>
                </button>
              ))}
              <button 
                onClick={() => onNewDoc && onNewDoc()}
                className="p-1.5 rounded-lg bg-muted text-foreground hover:bg-border transition-colors shrink-0 flex items-center gap-1 text-xs font-bold"
              >
                <Plus size={14} /> Yeni
              </button>
            </div>
          )}

          {/* PDF Controls */}
          <div className="h-14 md:h-12 bg-background border-b border-border flex items-center justify-between px-2 md:px-4 shrink-0 overflow-x-auto custom-scrollbar gap-2 md:gap-4">
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setPageNumber(p => Math.max(1, p - 1))}
                disabled={pageNumber <= 1}
                className="p-1.5 rounded hover:bg-muted disabled:opacity-50 text-foreground"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-medium text-foreground min-w-[3rem] text-center">
                {pageNumber} / {numPages}
              </span>
              <button 
                onClick={() => setPageNumber(p => Math.min(numPages, p + 1))}
                disabled={pageNumber >= numPages}
                className="p-1.5 rounded hover:bg-muted disabled:opacity-50 text-foreground"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="flex items-center gap-2 border border-border p-0.5 rounded-lg bg-muted/50">
              <button 
                onClick={() => { setIsPanMode(false); setIsCropMode(false); }}
                className={`p-1.5 rounded-md transition-colors ${!isPanMode && !isCropMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                title="İmleç Aracı (Metin Seçimi)"
              >
                <MousePointer2 size={14} />
              </button>
              <button 
                onClick={() => { setIsPanMode(true); setIsCropMode(false); }}
                className={`p-1.5 rounded-md transition-colors ${isPanMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                title="El Aracı (Sürükle) - Kısayol: Space"
              >
                <Hand size={14} />
              </button>
              <button 
                onClick={() => { setIsCropMode(true); setIsPanMode(false); setCropPopup(null); }}
                className={`p-1.5 rounded-md transition-colors ${isCropMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                title="Kırpma Aracı (Görsel/Tablo Seçimi)"
              >
                <Crop size={14} />
              </button>
              <div className="w-px h-4 bg-border mx-1"></div>
              <button 
                onClick={() => {
                  setIsRadarOpen(!isRadarOpen);
                  if (!isRadarOpen) setIsXRayOpen(false); // Close other
                }}
                className={`p-1.5 rounded-md transition-colors ${isRadarOpen ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-primary'}`}
                title="Makale Radarı (Hedefli Okuma)"
              >
                <Radar size={14} />
              </button>
              <button 
                onClick={() => {
                  setIsXRayOpen(!isXRayOpen);
                  if (!isXRayOpen) setIsRadarOpen(false); // Close other
                }}
                className={`p-1.5 rounded-md transition-colors ${isXRayOpen ? 'bg-orange-500 text-white shadow-sm' : 'text-muted-foreground hover:text-orange-500'}`}
                title="X-Ray (Hızlı Okuma Rehberi)"
              >
                <Zap size={14} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button onClick={() => setScale(s => Math.max(0.5, s - 0.2))} className="p-1.5 rounded hover:bg-muted text-foreground" title="Uzaklaştır (Ctrl+Scroll)"><ZoomOut size={16} /></button>
              <span className="text-xs text-muted-foreground w-10 text-center">{Math.round(scale * 100)}%</span>
              <button onClick={() => setScale(s => Math.min(3, s + 0.2))} className="p-1.5 rounded hover:bg-muted text-foreground" title="Yakınlaştır (Ctrl+Scroll)"><ZoomIn size={16} /></button>
              <div className="w-px h-4 bg-border mx-1"></div>
              <button onClick={() => onNewDoc && onNewDoc()} className="p-1.5 rounded hover:bg-primary/10 text-primary transition-colors flex items-center gap-1 shrink-0" title="Yeni Makale Ekle">
                <Plus size={16} />
              </button>
              <button onClick={() => onCloseDoc && onCloseDoc()} className="p-1.5 rounded hover:bg-red-500/10 text-red-500 transition-colors shrink-0" title="Makaleyi Kapat">
                <X size={16} />
              </button>
            </div>
          </div>
          
          {/* PDF Document Container & Radar Wrap */}
          <div className="flex-1 overflow-hidden relative flex">
            {/* PDF Viewport */}
            <div 
              ref={scrollRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onClick={handleContainerClick}
            onTouchEnd={handleContainerClick}
            className={`flex-1 overflow-auto bg-muted p-4 pdf-container custom-scrollbar relative ${isPanMode || isDragging ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-auto'}`}
          >
            <div className="flex justify-center min-w-max min-h-full items-center">
              <div className="relative" ref={docRef}>
                <Document
                  file={pdfFile}
                  onLoadSuccess={onDocumentLoadSuccess}
                  loading={<div className="animate-pulse text-muted-foreground mt-10">Makale Yükleniyor...</div>}
                  className={`drop-shadow-sm transition-transform duration-75 ${isDragging ? 'pointer-events-none' : ''}`}
                >
                  <Page 
                    pageNumber={pageNumber} 
                    scale={scale} 
                    renderTextLayer={true} 
                    renderAnnotationLayer={true}
                    onRenderSuccess={handlePageRenderSuccess}
                    className="rounded overflow-hidden bg-white"
                  />
                </Document>

                {/* HIGHLIGHT OVERLAY */}
                <div className="absolute top-0 left-0 w-full h-full pointer-events-none z-10" style={{ mixBlendMode: 'multiply' }}>
                  {highlights.map(h => {
                    const ratio = scale / h.scale;
                    const hasResult = !!h.apiResult;
                    return h.rects.map((r, i) => (
                      <div 
                        key={`${h.id}-${i}`}
                        className={`absolute rounded-sm opacity-60 pointer-events-none`}
                        style={{
                          top: r.top * ratio,
                          left: r.left * ratio,
                          width: r.width * ratio,
                          height: r.height * ratio,
                          backgroundColor: h.color,
                        }}
                      />
                    ));
                  })}
                  {xRayOverlays.map((overlay) => overlay.rects.map((rect, index) => (
                    <div
                      key={`${overlay.id}-${index}`}
                      className={`absolute pointer-events-none rounded-sm ${overlay.active ? "xray-overlay-active" : "xray-overlay"}`}
                      style={{
                        top: rect.top,
                        left: rect.left,
                        width: rect.width,
                        height: rect.height,
                        backgroundColor: overlay.backgroundColor,
                        borderBottom: `2px solid ${overlay.borderColor}`,
                      }}
                    />
                  ))) }
                </div>

                {/* CROP BOX PREVIEW */}
                {isCropMode && cropStart && cropCurrent && (
                  <div 
                    className="absolute border-2 border-primary bg-primary/20 pointer-events-none z-20"
                    style={{
                      left: Math.min(cropStart.x, cropCurrent.x),
                      top: Math.min(cropStart.y, cropCurrent.y),
                      width: Math.abs(cropCurrent.x - cropStart.x),
                      height: Math.abs(cropCurrent.y - cropStart.y),
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          
          {/* Radar UI Panel */}
          <AnimatePresence>
            {isRadarOpen && (
              <motion.div 
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 320, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                className="bg-card border-l border-border flex flex-col h-full overflow-hidden shrink-0 shadow-2xl z-20"
              >
                <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between shrink-0">
                  <h3 className="font-bold flex items-center gap-2"><Radar className="text-primary" size={18} /> Makale Radarı</h3>
                  <button onClick={() => setIsRadarOpen(false)} className="p-1 hover:bg-muted rounded-md"><X size={16} /></button>
                </div>
                <div className="p-4 flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground font-medium">Ne arıyorsunuz?</p>
                    <div className="relative">
                      <input
                        type="text"
                        value={radarQuery}
                        onChange={(e) => setRadarQuery(e.target.value)}
                        placeholder="Örn: Veri seti nedir?"
                        className="w-full bg-background border border-border rounded-lg pl-3 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                        onKeyDown={(e) => { if (e.key === 'Enter') handleRadarSearch(); }}
                      />
                      <button 
                        onClick={() => handleRadarSearch()}
                        disabled={!radarQuery || isRadarScanning}
                        className="absolute right-1.5 top-1.5 p-1 bg-primary text-primary-foreground rounded-md disabled:opacity-50"
                      >
                        {isRadarScanning ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : <Search size={14} />}
                      </button>
                    </div>
                    
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {["Ana Katkı", "Metodoloji", "Veri Seti"].map(preset => (
                        <button 
                          key={preset}
                          onClick={() => { setRadarQuery(preset); handleRadarSearch(preset); }}
                          className="text-[10px] bg-muted hover:bg-primary/10 hover:text-primary px-2 py-1 rounded-full border border-border transition-colors font-medium"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col">
                    {isRadarScanning ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center opacity-70 animate-pulse">
                        <Radar size={32} className="text-primary mb-3" />
                        <p className="text-sm font-medium">PDF hızla taranıyor...</p>
                        <p className="text-xs text-muted-foreground mt-1">Sayfa sayısına bağlı olarak kısa sürebilir.</p>
                      </div>
                    ) : radarResults ? (
                      <div className="flex flex-col gap-3 pb-8">
                        <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1"><Target size={12}/> {radarResults.length} Sonuç Bulundu</h4>
                        {radarResults.length === 0 && (
                          <p className="text-sm text-center text-muted-foreground py-4">Bu makalede eşleşme bulunamadı.</p>
                        )}
                        {radarResults.map((res, i) => (
                          <button
                            key={i}
                            onClick={() => {
                              setPageNumber(res.pageNumber);
                              setActiveRadarQuote(res.quote);
                            }}
                            className={`text-left p-3 rounded-xl border transition-all hover:scale-[1.02] flex flex-col gap-2 ${activeRadarQuote === res.quote ? 'border-primary bg-primary/5 shadow-sm' : 'bg-card hover:border-primary/50'}`}
                          >
                            <div className="flex justify-between items-center w-full">
                              <span className="text-[10px] font-bold bg-primary text-primary-foreground px-1.5 py-0.5 rounded">Sayfa {res.pageNumber}</span>
                            </div>
                            <p className="text-xs text-foreground/90 italic leading-relaxed line-clamp-5">"{res.quote}"</p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center opacity-50 p-4">
                        <Target size={32} className="mb-3" />
                        <p className="text-sm font-medium">Makale içinde kaybolmayın.</p>
                        <p className="text-xs mt-2">Yapay zeka bütün makaleyi tarasın ve tam olarak okumanız gereken orijinal İngilizce paragrafa sizi yönlendirsin.</p>
                      </div>
                    )}
                  </div>

                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* X-Ray UI Panel */}
          <AnimatePresence>
            {isXRayOpen && (
              <motion.div 
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 320, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                className="bg-card border-l border-border flex flex-col h-full overflow-hidden shrink-0 shadow-2xl z-20"
              >
                <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between shrink-0">
                  <h3 className="font-bold flex items-center gap-2"><Zap className="text-orange-500" size={18} /> Hızlı Okuma (X-Ray)</h3>
                  <button onClick={() => { setIsXRayOpen(false); setXRayHighlightMode(false); setActiveRadarQuote(null); }} className="p-1 hover:bg-muted rounded-md"><X size={16} /></button>
                </div>
                <div className="p-4 flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground font-medium">Makale yapısını, akademik kalıpları ve yazarın kendi katkısını analiz ederek en kritik bölgeleri tespit eder. Bulunan yerler PDF üzerinde <span className="text-orange-500 font-bold">turuncu</span> ile işaretlenir.</p>
                    <button 
                      onClick={handleXRayScan}
                      disabled={isXRayScanning}
                      className="w-full mt-2 bg-orange-500 hover:bg-orange-600 text-white font-bold py-2.5 rounded-lg flex items-center justify-center gap-2 disabled:opacity-50 transition-colors shadow-sm"
                    >
                      {isXRayScanning ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : <><Zap size={16} /> Röntgeni Çek</>}
                    </button>

                    {/* Highlight Toggle */}
                    {xRayResults && xRayResults.length > 0 && (
                      <button 
                        onClick={() => { setXRayHighlightMode(!xRayHighlightMode); setActiveRadarQuote(null); }}
                        className={`w-full mt-1 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold transition-all border ${xRayHighlightMode ? 'bg-orange-500/10 border-orange-500/50 text-orange-600' : 'bg-muted border-border text-muted-foreground hover:border-orange-500/30'}`}
                      >
                        <span className={`w-3 h-3 rounded-full border-2 ${xRayHighlightMode ? 'bg-orange-500 border-orange-500' : 'border-muted-foreground'}`} />
                        {xRayHighlightMode ? 'PDF İşaretleri Açık' : 'PDF İşaretlerini Aç'}
                      </button>
                    )}
                  </div>

                  <div className="flex-1 flex flex-col mt-2">
                    {isXRayScanning ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center opacity-70 animate-pulse">
                        <Zap size={32} className="text-orange-500 mb-3" />
                        <p className="text-sm font-medium">NLP Motoru Makaleyi Analiz Ediyor...</p>
                        <p className="text-xs text-muted-foreground mt-1">Bölüm tespiti, akademik kalıp analizi ve puanlama yapılıyor.</p>
                      </div>
                    ) : xRayResults ? (
                      <div className="flex flex-col gap-3 pb-8">
                        <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1">Okuma Çalma Listesi ({xRayResults.length} Bölge)</h4>
                        {xRayResults.length === 0 && (
                          <p className="text-sm text-center text-muted-foreground py-4">Bu makaleden anlamlı bir liste çıkarılamadı.</p>
                        )}
                        {xRayResults.map((res: any, i: number) => (
                          <button
                            key={i}
                            onClick={() => {
                              setPageNumber(res.pageNumber);
                              setActiveRadarQuote(res.text);
                            }}
                            className={`text-left p-3 rounded-xl border transition-all hover:scale-[1.02] flex flex-col gap-2 ${activeRadarQuote === res.text ? 'border-orange-500 bg-orange-500/10 shadow-md' : 'bg-card hover:border-orange-500/50'}`}
                          >
                            <div className="flex justify-between items-center w-full">
                              <span className="text-xs font-bold text-foreground">{i + 1}. {res.title}</span>
                              <span className="text-[10px] font-bold bg-orange-500 text-white px-1.5 py-0.5 rounded">Sayfa {res.pageNumber}</span>
                            </div>
                            <p className="text-xs text-foreground/90 italic leading-relaxed line-clamp-4">&quot;{res.text}&quot;</p>
                            {res.score && (
                              <div className="flex items-center gap-1 mt-1">
                                <div className="h-1.5 flex-1 bg-muted rounded-full overflow-hidden">
                                  <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${Math.min(res.score * 100, 100)}%` }} />
                                </div>
                                <span className="text-[9px] text-muted-foreground font-mono">{(res.score * 100).toFixed(0)}%</span>
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center opacity-50 p-4">
                        <Target size={32} className="mb-3" />
                        <p className="text-sm font-medium">Spotify çalma listesi gibi düşünün.</p>
                        <p className="text-xs mt-2">Yukarıdaki butona tıklayarak makalenin en can alıcı noktalarını sırasıyla okuyabilirsiniz.</p>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          </div>
        </div>
      )}

      {/* Smart Popup */}
      {popup.show && !isPanMode && !isDragging && !isCropMode && (
        <div
          className="fixed top-4 left-4 right-4 z-[9999] md:absolute md:z-50 md:top-auto md:left-auto md:right-auto md:transform md:-translate-x-1/2 md:-translate-y-full md:pb-2 shadow-2xl transition-all duration-200"
          style={{ 
            left: typeof window !== 'undefined' && window.innerWidth >= 768 ? popup.x : undefined, 
            top: typeof window !== 'undefined' && window.innerWidth >= 768 ? popup.y : undefined 
          }}
        >
          <div className="bg-background border border-border rounded-xl md:rounded-lg p-2 md:p-1.5 shadow-2xl flex flex-wrap md:flex-nowrap justify-center gap-1.5 md:gap-1 min-w-max mx-auto max-w-sm md:max-w-none">
            {isLoading ? (
              <div className="flex items-center justify-center px-4 py-2 w-full">
                <div className="w-4 h-4 border-2 border-foreground border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : (
              <>
                <button
                  onClick={handleHighlight}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-foreground hover:bg-muted rounded-lg md:rounded transition-colors font-medium flex items-center gap-1.5"
                >
                  <Highlighter size={16} className="text-yellow-500" /> <span className="hidden md:inline">İşaretle</span>
                </button>
                <div className="w-px bg-border my-2 md:my-1 mx-0.5 hidden md:block"></div>
                <button
                  onClick={() => handleAction("translate")}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-foreground hover:bg-muted rounded-lg md:rounded transition-colors font-medium flex items-center gap-1.5"
                >
                  <span className="text-base md:text-sm">🌐</span> Çevir
                </button>
                <button
                  onClick={() => handleAction("simplify")}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-foreground hover:bg-muted rounded-lg md:rounded transition-colors font-medium flex items-center gap-1.5"
                >
                  <span className="text-base md:text-sm">✨</span> Basit
                </button>
                <div className="w-px bg-border my-2 md:my-1 mx-0.5 hidden md:block"></div>
                <button
                  onClick={() => handleAddToNote(popup.text)}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-primary-foreground bg-primary hover:opacity-90 rounded-lg md:rounded transition-colors font-bold flex items-center gap-1.5"
                >
                  Nota Ekle
                </button>
              </>
            )}
            
            <div className="hidden md:block absolute -bottom-1.5 left-1/2 transform -translate-x-1/2 w-3 h-3 bg-background border-b border-r border-border rotate-45"></div>
          </div>
        </div>
      )}

      {/* Crop Popup */}
      {cropPopup?.show && !isDragging && (
        <div
          className="fixed top-4 left-4 right-4 z-[9999] md:absolute md:z-50 md:top-auto md:left-auto md:right-auto md:transform md:-translate-x-1/2 md:-translate-y-full md:pb-2 shadow-2xl transition-all duration-200"
          style={{ 
            left: typeof window !== 'undefined' && window.innerWidth >= 768 ? cropPopup.x : undefined, 
            top: typeof window !== 'undefined' && window.innerWidth >= 768 ? cropPopup.y : undefined 
          }}
        >
          <div className="bg-background border border-border rounded-xl md:rounded-lg p-2 md:p-1.5 shadow-2xl flex flex-wrap md:flex-nowrap justify-center gap-1.5 md:gap-1 min-w-max mx-auto max-w-sm md:max-w-none">
            {isLoading ? (
              <div className="flex items-center justify-center px-4 py-2 w-full">
                <div className="w-4 h-4 border-2 border-foreground border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : (
              <>
                <button
                  onClick={handleCropActionNote}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-primary-foreground bg-primary hover:opacity-90 rounded-lg md:rounded transition-colors font-bold flex items-center gap-1.5"
                >
                  Nota Ekle
                </button>
                <button
                  onClick={() => { setCropPopup(null); setCropStart(null); setCropCurrent(null); }}
                  className="flex-1 md:flex-none justify-center px-3 py-2.5 md:py-1.5 text-xs text-red-500 hover:bg-red-500/10 rounded-lg md:rounded transition-colors font-bold flex items-center gap-1.5"
                >
                  <X size={16} />
                </button>
              </>
            )}
            
            <div className="hidden md:block absolute -bottom-1.5 left-1/2 transform -translate-x-1/2 w-3 h-3 bg-background border-b border-r border-border rotate-45"></div>
          </div>
        </div>
      )}

      {/* Draggable Result Widget */}
      <AnimatePresence>
        {resultModal?.show && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            drag
            dragConstraints={containerRef}
            dragMomentum={false}
            className={`absolute z-[200] bg-background/95 backdrop-blur-xl border border-border rounded-2xl shadow-2xl flex flex-col ${
              isWidgetMinimized ? 'w-64 h-[52px] overflow-hidden' : 'w-[90vw] md:w-[400px] min-h-[200px] max-h-[80vh] resize-y overflow-hidden'
            }`}
            style={{ 
              top: typeof window !== 'undefined' && window.innerWidth >= 768 ? '20px' : 'auto',
              bottom: typeof window !== 'undefined' && window.innerWidth < 768 ? '20px' : 'auto',
              right: '20px',
            }}
          >
            {/* Header (Drag Handle) */}
            <div className="flex items-center justify-between p-3 border-b border-border/50 shrink-0 cursor-move bg-muted/30 group">
              <div className="flex items-center gap-2 overflow-hidden">
                <Move size={14} className="text-muted-foreground/50 group-hover:text-muted-foreground transition-colors shrink-0" />
                <h3 className="font-bold text-sm flex items-center gap-2 select-none truncate">
                  {resultModal.title === "Çeviri Sonucu" ? "🌐" : "✨"} {resultModal.title}
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0 ml-2" onPointerDown={(e) => e.stopPropagation()}>
                <button 
                  onClick={() => setIsWidgetMinimized(!isWidgetMinimized)}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors cursor-pointer"
                  title={isWidgetMinimized ? "Genişlet" : "Küçült"}
                >
                  {isWidgetMinimized ? <Maximize2 size={14} /> : <Minus size={14} />}
                </button>
                <button 
                  onClick={() => setResultModal(null)}
                  className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-500 transition-colors cursor-pointer"
                  title="Kapat"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            
            {/* Body */}
            {!isWidgetMinimized && (
              <div className="p-4 overflow-y-auto custom-scrollbar flex-1 flex flex-col gap-4 cursor-auto" onPointerDown={(e) => e.stopPropagation()}>
                <div className="bg-muted/30 p-3 rounded-lg border border-border/50 group/orig relative shrink-0">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Orijinal</p>
                    <div className="flex gap-1">
                      <button onClick={() => handleAction("translate", resultModal.originalText)} className="text-[10px] bg-background border border-border px-1.5 py-0.5 rounded hover:bg-muted transition-colors flex items-center gap-1">🌐 Çevir</button>
                      <button onClick={() => handleAction("simplify", resultModal.originalText)} className="text-[10px] bg-background border border-border px-1.5 py-0.5 rounded hover:bg-muted transition-colors flex items-center gap-1">✨ Basit</button>
                    </div>
                  </div>
                  <p className="text-xs text-foreground/70 italic line-clamp-3 hover:line-clamp-none transition-all">{resultModal.originalText}</p>
                </div>
                
                <div className="prose prose-sm dark:prose-invert shrink-0">
                  <p className="text-sm md:text-base leading-relaxed font-medium text-foreground">
                    {resultModal.text}
                  </p>
                </div>

                <div className="mt-auto pt-2">
                  <button
                    onClick={() => {
                      handleAddToNote(resultModal.text);
                      setResultModal(null);
                    }}
                    className="w-full bg-primary/10 hover:bg-primary/20 text-primary py-2.5 rounded-lg font-bold transition-colors flex items-center justify-center gap-2 text-sm"
                  >
                    <FileText size={16} /> Nota Ekle
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
