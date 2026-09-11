"use client";

import React, { useState, useEffect, useRef } from "react";
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { translateWord, simplifyText } from "@/lib/api";
import { uploadPdfToGitHub, fetchPdfsFromGitHub } from "@/lib/github";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, FileText, X, Hand, MousePointer2, Cloud, Highlighter, Plus, Minus, Maximize2, Move } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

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
    apiResult?: { type: "translation" | "simplification", text: string, originalText: string };
  };
  const [highlights, setHighlights] = useState<Highlight[]>([]);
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

  // GitHub State
  const [githubPdfs, setGithubPdfs] = useState<{name: string, download_url: string}[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [isUrlLoading, setIsUrlLoading] = useState(false);

  // Pan Mode State
  const [isPanMode, setIsPanMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [startY, setStartY] = useState(0);
  
  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    fetchPdfsFromGitHub().then(setGithubPdfs).catch(() => {});
  }, []);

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
        onLoadNewDoc({
          id: Math.random().toString(36).substring(7),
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
        onLoadNewDoc({
          id: Math.random().toString(36).substring(7),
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
        const res = await translateWord(targetText, context);
        resText = res.meaning;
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
    if (isPanMode || isDragging) return;
    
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

  // --- Mouse Panning Handlers ---
  const handleMouseDown = (e: React.MouseEvent) => {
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
    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const y = e.pageY - scrollRef.current.offsetTop;
    const walkX = (x - startX) * 1.5; // Scroll speed multiplier
    const walkY = (y - startY) * 1.5;
    scrollRef.current.scrollLeft = scrollLeft - walkX;
    scrollRef.current.scrollTop = scrollTop - walkY;
  };

  const handleMouseUp = () => setIsDragging(false);

  // --- Native Wheel Handler (Fixes preventDefault passive issue) ---
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      // El modunda (Pan Mode) iken tekerlek yakınlaştırma yapar ve aşağı kaydırmayı engeller.
      if (isPanMode) {
        e.preventDefault();
        if (e.deltaY < 0) {
          setScale(s => Math.min(3, s + 0.1));
        } else {
          setScale(s => Math.max(0.5, s - 0.1));
        }
      }
      // El modunda değilse varsayılan sayfayı kaydırma (scroll) çalışır.
    };

    let initialDist = 0;
    let initialScale = 1;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        initialDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        initialScale = scaleRef.current;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault(); // Pinch sırasında sayfanın kaymasını engelle
        const currentDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        const newScale = Math.min(3, Math.max(0.5, initialScale * (currentDist / initialDist)));
        setScale(newScale);
      }
    };

    el.addEventListener("wheel", handleNativeWheel, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: false });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    
    return () => {
      el.removeEventListener("wheel", handleNativeWheel);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
    };
  }, [isPanMode]);

  return (
    <div className="w-full h-full relative" ref={containerRef}>
      
      {!pdfFile ? (
        <div className="w-full h-full flex flex-col p-4 md:p-8 bg-background overflow-y-auto custom-scrollbar">
          
          {githubPdfs.length > 0 ? (
            <div className="w-full max-w-2xl mx-auto mb-10">
              <h4 className="text-lg md:text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                <span className="text-primary">📚</span> Bunlarla Devam Edebilirsin
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {githubPdfs.map(pdf => (
                  <button
                    key={pdf.name}
                    onClick={() => {
                      if (onLoadNewDoc) {
                        onLoadNewDoc({
                          id: Math.random().toString(36).substring(7),
                          name: decodeURIComponent(pdf.name),
                          url: pdf.download_url
                        });
                      }
                      setPageNumber(1);
                    }}
                    className="text-left bg-muted hover:bg-border text-foreground p-4 rounded-2xl transition-all hover:scale-[1.02] active:scale-[0.98] border border-transparent hover:border-primary/20 flex flex-col gap-2 shadow-sm"
                  >
                    <FileText size={24} className="text-primary/80" />
                    <span className="text-sm font-bold line-clamp-2 leading-tight">{decodeURIComponent(pdf.name)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-2xl mx-auto mb-10 text-center bg-muted/30 p-6 rounded-2xl border border-border/50">
              <span className="text-3xl mb-2 block">🐙</span>
              <h4 className="text-md font-bold text-foreground mb-1">Eski Makaleleriniz Burada Görünür</h4>
              <p className="text-sm text-muted-foreground">GitHub bağlantınızı sol menüdeki <b>Bulut</b> (GitHub Senk.) sekmesinden yaparak eski makalelerinize kaldığınız yerden devam edebilirsiniz.</p>
            </div>
          )}

          <div className="w-full max-w-md mx-auto flex flex-col items-center justify-center bg-muted/30 p-6 md:p-8 rounded-3xl border border-border/50">
            <div className="w-12 h-12 md:w-16 md:h-16 bg-background shadow-sm rounded-xl md:rounded-2xl flex items-center justify-center text-foreground mb-3 shrink-0">
            <FileText className="w-6 h-6 md:w-8 md:h-8" />
          </div>
          <h3 className="text-lg md:text-xl font-bold text-foreground mb-4">Yeni Makale Oku</h3>
          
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
                onClick={() => setIsPanMode(false)}
                className={`p-1.5 rounded-md transition-colors ${!isPanMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                title="İmleç Aracı (Metin Seçimi)"
              >
                <MousePointer2 size={14} />
              </button>
              <button 
                onClick={() => setIsPanMode(true)}
                className={`p-1.5 rounded-md transition-colors ${isPanMode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                title="El Aracı (Sürükle) - Kısayol: Space"
              >
                <Hand size={14} />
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
          
          {/* PDF Document Container */}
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
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Smart Popup */}
      {popup.show && !isPanMode && !isDragging && (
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
