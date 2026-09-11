"use client";

import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { 
  PenSquare, Eye, Save, Bold, Italic, 
  Heading1, Heading2, List, ListOrdered, 
  Quote, Code, Link, History, RotateCcw
} from "lucide-react";
import { saveNoteToGitHub } from "@/lib/github";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";

type Commit = {
  id: string;
  timestamp: number;
  content: string;
};

export function MarkdownEditor({ docId = "general", docName, onToggleLayout }: { docId?: string, docName?: string, onToggleLayout?: () => void }) {
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");
  const [content, setContent] = useState<string>("");
  const [history, setHistory] = useState<Commit[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastSyncedContent = useRef<string>("");

  useEffect(() => {
    // Load note and history based on docId
    const saved = localStorage.getItem(`paperr_note_${docId}`);
    if (saved) {
      setContent(saved);
      lastSyncedContent.current = saved;
    } else {
      const title = docName ? docName.replace('.pdf', '') : "Makale Notları";
      const initialText = `# ${title}\n\nBu makaleden öğrendiklerimi buraya yazacağım...\n`;
      setContent(initialText);
      lastSyncedContent.current = initialText;
    }

    const savedHistory = localStorage.getItem(`paperr_note_history_${docId}`);
    if (savedHistory) setHistory(JSON.parse(savedHistory));
  }, [docId, docName]);

  useEffect(() => {

    const handleAddToNote = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      setContent(prev => prev + "\n" + customEvent.detail);
    };
    window.addEventListener('add-to-note', handleAddToNote);
    return () => window.removeEventListener('add-to-note', handleAddToNote);
  }, []);

  // Auto-save current draft (Local + Debounced GitHub)
  useEffect(() => {
    // 1. Hızlı Local Kayıt (500 ms)
    const localTimer = setTimeout(() => {
      localStorage.setItem(`paperr_note_${docId}`, content);
    }, 500);

    // 2. Debounced GitHub Senkronizasyonu (15 saniye klavye eylemsizliğinden sonra)
    const githubTimer = setTimeout(() => {
      const token = localStorage.getItem("paperr_gh_token");
      // Diff Check: Sadece metin gerçekten değiştiyse ve boş değilse kaydet
      if (token && content.trim() !== "" && content !== lastSyncedContent.current) {
        handleSave(true);
      }
    }, 15000);

    return () => {
      clearTimeout(localTimer);
      clearTimeout(githubTimer);
    };
  }, [content]);

  // Sayfa kapanırken veya yenilenirken son değişiklikleri kurtar
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const token = localStorage.getItem("paperr_gh_token");
      if (token && content.trim() !== "" && content !== lastSyncedContent.current) {
        // keepalive ile fetch atmak için senkron bir çağrı yapabiliriz, 
        // fakat tam güvenilirlik için asenkron handleSave'i tetikliyoruz.
        handleSave(true);
        // Kullanıcıya uyarı göstermek (bazı tarayıcılarda çalışır)
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [content]);

  const handleSave = async (isAutoSave = false) => {
    if (content === lastSyncedContent.current) {
      if (!isAutoSave) toast.info("Not zaten güncel.");
      return;
    }

    setIsSaving(true);
    try {
      const newCommit: Commit = {
        id: isAutoSave ? "AUTO-" + Math.random().toString(36).substring(7) : Math.random().toString(36).substring(7),
        timestamp: Date.now(),
        content: content,
      };
      const newHistory = [newCommit, ...history].slice(0, 50); // Keep last 50
      setHistory(newHistory);
      localStorage.setItem(`paperr_note_history_${docId}`, JSON.stringify(newHistory));

      // Try GitHub sync if setup
      let filename = 'isimsiz-not';
      if (docName) {
        filename = docName.replace('.pdf', '').trim().toLowerCase().replace(/\s+/g, '-');
      } else {
        const firstLine = content.split('\n')[0];
        filename = firstLine.startsWith('# ') 
          ? firstLine.replace('# ', '').trim().toLowerCase().replace(/\s+/g, '-') 
          : 'isimsiz-not';
      }
        
      await saveNoteToGitHub(filename, content);
      lastSyncedContent.current = content; // Diff check için referansı güncelle
      
      if (!isAutoSave) {
        toast.success("Not versiyonlandı ve GitHub'a kaydedildi!");
      }
    } catch (error: any) {
      if (!isAutoSave) {
        toast.error("Hata: " + error.message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const revertToCommit = (commit: Commit) => {
    setContent(commit.content);
    setShowHistory(false);
    toast.info("Eski versiyona geri dönüldü!");
  };

  const insertFormatting = (prefix: string, suffix: string = "") => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = content.substring(start, end);
    const beforeText = content.substring(0, start);
    const afterText = content.substring(end);

    setContent(beforeText + prefix + selectedText + suffix + afterText);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, end + prefix.length);
    }, 0);
  };

  const insertLineStart = (prefix: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const beforeCursor = content.substring(0, start);
    
    let actualPrefix = prefix;
    
    // Smart ordered list increment for button click
    if (prefix === "1. ") {
      const lines = beforeCursor.split('\n');
      const prevLine = lines[lines.length - 1].trim() === '' ? lines[lines.length - 2] : lines[lines.length - 1];
      if (prevLine) {
        const orderedMatch = prevLine.match(/^(\s*)(\d+)\.\s+(.*)$/);
        if (orderedMatch) {
          const nextNum = parseInt(orderedMatch[2], 10) + 1;
          actualPrefix = `${nextNum}. `;
        }
      }
    }

    const lastNewline = beforeCursor.lastIndexOf("\n");
    const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
    const beforeLine = content.substring(0, lineStart);
    const lineAndAfter = content.substring(lineStart);
    
    setContent(beforeLine + actualPrefix + lineAndAfter);
    
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + actualPrefix.length, start + actualPrefix.length);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const beforeCursor = content.substring(0, start);
      const lastNewline = beforeCursor.lastIndexOf("\n");
      const currentLine = beforeCursor.substring(lastNewline + 1);

      const unorderedMatch = currentLine.match(/^(\s*)-\s+(.*)$/);
      const orderedMatch = currentLine.match(/^(\s*)(\d+)\.\s+(.*)$/);

      if (unorderedMatch) {
        e.preventDefault();
        const isEmpty = unorderedMatch[2].trim() === '';
        if (isEmpty) {
          // Remove the empty bullet prefix
          setContent(content.substring(0, start - currentLine.length) + '\n' + content.substring(start));
          setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start - currentLine.length + 1, start - currentLine.length + 1);
          }, 0);
        } else {
          const prefix = `\n${unorderedMatch[1]}- `;
          setContent(content.substring(0, start) + prefix + content.substring(start));
          setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start + prefix.length, start + prefix.length);
          }, 0);
        }
      } else if (orderedMatch) {
        e.preventDefault();
        const isEmpty = orderedMatch[3].trim() === '';
        if (isEmpty) {
          // Remove the empty number prefix
          setContent(content.substring(0, start - currentLine.length) + '\n' + content.substring(start));
          setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start - currentLine.length + 1, start - currentLine.length + 1);
          }, 0);
        } else {
          const nextNum = parseInt(orderedMatch[2], 10) + 1;
          const prefix = `\n${orderedMatch[1]}${nextNum}. `;
          setContent(content.substring(0, start) + prefix + content.substring(start));
          setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start + prefix.length, start + prefix.length);
          }, 0);
        }
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-background">
      {/* Editor Header / Tabs */}
      <div className="h-14 md:h-12 border-b border-border flex items-center px-2 md:px-4 gap-2 md:gap-4 shrink-0 bg-background relative z-20 overflow-x-auto custom-scrollbar">
        <div className="flex bg-muted rounded-lg p-1 border border-border">
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => setActiveTab("edit")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              activeTab === "edit"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
            }`}
          >
            <PenSquare size={14} />
            Yaz
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => setActiveTab("preview")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              activeTab === "preview"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
            }`}
          >
            <Eye size={14} />
            Önizle
          </motion.button>
        </div>

        <div className="ml-auto flex gap-2">
          {onToggleLayout && (
            <button
              onClick={onToggleLayout}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Sağ/Sol Yer Değiştir"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 9V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M12 22h7a2 2 0 0 0 2-2v-3"/><path d="m15 9-3-3 3-3"/><path d="M12 6h9"/><path d="m15 21-3-3 3-3"/><path d="M12 18h9"/></svg>
            </button>
          )}
          <button
            onClick={() => setShowHistory(!showHistory)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              showHistory ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            <History size={14} />
            Geçmiş
          </button>
          
          {/* Smart Sync Indicator */}
          <div className="flex items-center justify-center px-2 mr-1">
            {isSaving ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-1.5 text-primary text-[10px] font-medium"
              >
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-primary"></span>
                </span>
                Senkronize ediliyor...
              </motion.div>
            ) : (
              <span className="text-[10px] text-muted-foreground opacity-50 flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
                Buluta Yedeklendi
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden flex flex-row">
        {/* History Panel */}
        <AnimatePresence>
          {showHistory && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 250, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              className="h-full border-r border-border bg-muted/50 overflow-y-auto shrink-0 flex flex-col"
            >
              <div className="p-3 border-b border-border">
                <h3 className="text-xs font-bold text-foreground uppercase tracking-widest">Git-Flow Geçmişi</h3>
              </div>
              <div className="p-2 flex flex-col gap-2">
                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-2 text-center">Henüz commit yok.</p>
                ) : (
                  history.map((commit, idx) => (
                    <div key={commit.id} className="bg-background border border-border rounded-lg p-3 group relative">
                      <div className="flex justify-between items-start mb-1">
                        <span className="text-xs font-mono text-primary">#{commit.id}</span>
                        {idx === 0 && <span className="text-[9px] bg-primary/20 text-primary px-1.5 rounded uppercase font-bold">HEAD</span>}
                      </div>
                      <div className="text-[10px] text-muted-foreground mb-2 flex items-center gap-1">
                        <ClockIcon />
                        {new Date(commit.timestamp).toLocaleString("tr-TR", { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                      </div>
                      <p className="text-xs text-foreground line-clamp-2 italic mb-3 opacity-80">"{commit.content.substring(0, 50)}..."</p>
                      <button 
                        onClick={() => revertToCommit(commit)}
                        className="w-full flex items-center justify-center gap-1.5 text-xs bg-muted hover:bg-border text-foreground py-1.5 rounded transition-colors"
                      >
                        <RotateCcw size={12} /> Geri Dön
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Editor Wrapper */}
        <div 
          className="flex-1 relative overflow-hidden flex flex-col"
          onMouseEnter={() => setIsFocused(true)}
          onMouseLeave={() => setIsFocused(document.activeElement === textareaRef.current)}
        >
          {/* Contextual Toolbar (Only visible in edit mode when hovered or focused) */}
          <AnimatePresence>
            {activeTab === "edit" && isFocused && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="absolute top-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 bg-background border border-border rounded-xl shadow-2xl shrink-0 overflow-x-auto"
              >
                <ToolbarButton icon={<Heading1 size={15} />} onClick={() => insertLineStart("# ")} title="Başlık 1" />
                <ToolbarButton icon={<Heading2 size={15} />} onClick={() => insertLineStart("## ")} title="Başlık 2" />
                <div className="w-px h-4 bg-border mx-1" />
                <ToolbarButton icon={<Bold size={15} />} onClick={() => insertFormatting("**", "**")} title="Kalın (Bold)" />
                <ToolbarButton icon={<Italic size={15} />} onClick={() => insertFormatting("*", "*")} title="İtalik (Italic)" />
                <div className="w-px h-4 bg-border mx-1" />
                <ToolbarButton icon={<List size={15} />} onClick={() => insertLineStart("- ")} title="Madde İşareti" />
                <ToolbarButton icon={<ListOrdered size={15} />} onClick={() => insertLineStart("1. ")} title="Numaralı Liste" />
                <div className="w-px h-4 bg-border mx-1" />
                <ToolbarButton icon={<Quote size={15} />} onClick={() => insertLineStart("> ")} title="Alıntı (Quote)" />
                <ToolbarButton icon={<Code size={15} />} onClick={() => insertFormatting("\n```\n", "\n```\n")} title="Kod Bloğu" />
                <ToolbarButton icon={<Link size={15} />} onClick={() => insertFormatting("[", "](url)")} title="Bağlantı Ekle" />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Editor Content Area */}
          <div className="flex-1 p-4 md:p-8 overflow-y-auto relative custom-scrollbar">
            {activeTab === "edit" ? (
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                onKeyDown={handleKeyDown}
                className="w-full h-full bg-transparent resize-none outline-none text-foreground font-mono text-[15px] leading-relaxed placeholder:text-muted-foreground"
                placeholder="# Makale Notları&#10;&#10;Bu makaleden öğrendiklerimi buraya yazacağım...&#10;&#10;[[Önemli Konseptler]]"
              />
            ) : (
              <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:font-sans prose-a:text-primary prose-pre:bg-muted prose-pre:border prose-pre:border-border h-full">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToolbarButton({ icon, onClick, title }: { icon: React.ReactNode, onClick: () => void, title: string }) {
  return (
    <motion.button
      whileHover={{ scale: 1.1, backgroundColor: "var(--muted)" }}
      whileTap={{ scale: 0.9 }}
      type="button"
      onClick={onClick}
      title={title}
      className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg transition-colors flex items-center justify-center shrink-0"
    >
      {icon}
    </motion.button>
  );
}

function ClockIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <polyline points="12 6 12 12 16 14"/>
    </svg>
  );
}
