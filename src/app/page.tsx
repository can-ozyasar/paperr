"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { Sidebar, NavTab, WorkspaceDoc } from "@/components/Sidebar";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { GraphView } from "@/components/GraphView";
import { VocabularyView } from "@/components/VocabularyView";
import { CommandPalette } from "@/components/CommandPalette";
import dynamic from "next/dynamic";

const SmartReader = dynamic(() => import("@/components/SmartReader").then(mod => mod.SmartReader), { ssr: false });

export default function Home() {
  const [activeTab, setActiveTab] = useState<NavTab>("reader");
  const [readerWidth, setReaderWidth] = useState(40);
  const [hasPdf, setHasPdf] = useState(false);
  const [isEditorRight, setIsEditorRight] = useState(true);
  
  // Workspace State
  const [activeDocs, setActiveDocs] = useState<WorkspaceDoc[]>([]);
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);

  const currentDoc = activeDocs.find(d => d.id === currentDocId) || null;

  // Sync Input Prefill
  useEffect(() => {
    const ghToken = localStorage.getItem("paperr_gh_token");
    const ghRepo = localStorage.getItem("paperr_gh_repo");
    const aiToken = localStorage.getItem("paperr_ai_token");
    
    if (ghToken) {
      const el = document.getElementById("gh_token_input") as HTMLInputElement;
      if (el) el.value = ghToken;
    }
    if (ghRepo) {
      const el = document.getElementById("gh_repo_input") as HTMLInputElement;
      if (el) el.value = ghRepo;
    }
    if (aiToken) {
      const el = document.getElementById("ai_token_input") as HTMLInputElement;
      if (el) el.value = aiToken;
    }

    // Load session
    const savedDocs = localStorage.getItem("paperr_active_docs");
    const savedCurrent = localStorage.getItem("paperr_current_doc_id");
    if (savedDocs) {
      try {
        const parsed: unknown = JSON.parse(savedDocs);
        const restoredDocs: WorkspaceDoc[] = Array.isArray(parsed)
          ? parsed.filter((doc): doc is WorkspaceDoc => Boolean(doc) && typeof doc.id === "string" && typeof doc.name === "string" && typeof doc.url === "string")
          : [];
        if (restoredDocs.length > 0) {
          setActiveDocs(restoredDocs);
          if (savedCurrent && restoredDocs.some((doc) => doc.id === savedCurrent)) {
            setCurrentDocId(savedCurrent);
          } else {
            setCurrentDocId(restoredDocs[0].id);
          }
        }
      } catch (e) {}
    }
  }, []);

  // Save session state
  useEffect(() => {
    // File objects cannot survive JSON serialization. Persist remote/library PDFs
    // only; keeping a serialized `{}` for a local File caused a broken session on refresh.
    const restorableDocs = activeDocs.filter((doc): doc is WorkspaceDoc & { url: string } => typeof doc.url === "string");
    if (restorableDocs.length > 0) {
      localStorage.setItem("paperr_active_docs", JSON.stringify(restorableDocs));
    } else {
      localStorage.removeItem("paperr_active_docs");
    }
    if (currentDocId) {
      localStorage.setItem("paperr_current_doc_id", currentDocId);
    } else {
      localStorage.removeItem("paperr_current_doc_id");
    }
  }, [activeDocs, currentDocId]);

  const startResizing = (mouseDownEvent: React.MouseEvent) => {
    mouseDownEvent.preventDefault();
    const startX = mouseDownEvent.clientX;
    const startWidth = readerWidth;
    
    const doDrag = (mouseMoveEvent: MouseEvent) => {
      const deltaX = mouseMoveEvent.clientX - startX;
      // Calculate percentage width change based on window.innerWidth
      const deltaWidth = (deltaX / window.innerWidth) * 100;
      setReaderWidth(Math.min(Math.max(startWidth + deltaWidth, 20), 80)); // min 20%, max 80%
    };

    const stopDrag = () => {
      document.removeEventListener('mousemove', doDrag);
      document.removeEventListener('mouseup', stopDrag);
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', doDrag);
    document.addEventListener('mouseup', stopDrag);
  };

  const handleSaveSettings = () => {
    const token = (document.getElementById('gh_token_input') as HTMLInputElement).value;
    const repo = (document.getElementById('gh_repo_input') as HTMLInputElement).value;
    const aiToken = (document.getElementById('ai_token_input') as HTMLInputElement).value;
    
    if (token && repo) {
      localStorage.setItem("paperr_gh_token", token);
      localStorage.setItem("paperr_gh_repo", repo);
    }
    
    if (aiToken) {
      localStorage.setItem("paperr_ai_token", aiToken);
    }

    if ((token && repo) || aiToken) {
      toast.success("Ayarlar başarıyla kaydedildi!");
    } else {
      toast.error("Lütfen en az bir ayarı doldurun.");
    }
  };

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden relative text-foreground">
      <CommandPalette onTabChange={setActiveTab} />
      <Sidebar 
        activeTab={activeTab} 
        onTabChange={setActiveTab} 
        activeDocs={activeDocs}
        currentDocId={currentDocId}
        onSelectDoc={setCurrentDocId}
      />

      <main className="flex-1 flex flex-col md:flex-row h-full overflow-hidden relative z-10 p-2 pb-20 md:p-4 md:pb-4">
        
        {/* READER TAB */}
        <div style={{ display: activeTab === "reader" ? "flex" : "none" }} className={`flex-1 flex-col h-full w-full animate-in fade-in zoom-in-95 duration-300 ${isEditorRight ? 'md:flex-row' : 'md:flex-row-reverse'}`}>
          
          <section style={{ width: typeof window !== 'undefined' && window.innerWidth >= 768 ? (hasPdf ? `calc(${readerWidth}% - 12px)` : '100%') : '100%' }} className="h-[50vh] md:h-full glass-panel rounded-2xl flex flex-col overflow-hidden shadow-2xl border border-border relative shrink-0 transition-all duration-300">
            <div className="h-12 border-b border-border flex items-center px-4 bg-muted shrink-0">
              <h2 className="text-sm font-medium text-muted-foreground">Akıllı Makale Okuyucu</h2>
              <div className="ml-auto flex gap-2">
                <button className="px-3 py-1 rounded bg-foreground/5 hover:bg-foreground/10 text-xs text-muted-foreground transition-colors" onClick={() => toast.info("Sol menüden veya ortadaki alandan PDF yükleyebilirsiniz.")}>
                  Yardım
                </button>
              </div>
            </div>
            <div className="flex-1 relative overflow-hidden">
              <SmartReader 
                currentDoc={currentDoc}
                onLoadNewDoc={(doc) => {
                  if (!doc) return;
                  setActiveDocs(prev => {
                    const exists = prev.find(d => d.id === doc.id || d.url === doc.url);
                    if (exists) {
                      setCurrentDocId(exists.id);
                      return prev;
                    }
                    setCurrentDocId(doc.id);
                    return [...prev, doc];
                  });
                }}
                onCloseDoc={() => {
                  if (!currentDocId) return;
                  setActiveDocs(prev => {
                    const filtered = prev.filter(d => d.id !== currentDocId);
                    if (filtered.length > 0) {
                      setCurrentDocId(filtered[filtered.length - 1].id);
                    } else {
                      setCurrentDocId(null);
                      setHasPdf(false);
                    }
                    return filtered;
                  });
                }}
                onNewDoc={() => {
                  setCurrentDocId(null);
                  setHasPdf(false);
                }}
                onPdfStateChange={(loaded) => {
                  setHasPdf(loaded);
                  if (loaded && readerWidth === 100) setReaderWidth(50);
                }} 
                activeDocs={activeDocs}
                onSelectDoc={(id) => setCurrentDocId(id)}
              />
            </div>
          </section>

          {/* Divider (Only visible on desktop when PDF is loaded) */}
          {hasPdf && (
            <div 
              className="hidden md:flex w-6 cursor-col-resize items-center justify-center relative shrink-0 group animate-in fade-in zoom-in"
              onMouseDown={startResizing}
            >
              <div className="w-1 h-12 rounded-full bg-border group-hover:bg-primary group-hover:h-24 group-hover:w-1.5 transition-all duration-300" />
            </div>
          )}

          {/* Mobile Gap */}
          {hasPdf && <div className="h-4 md:hidden shrink-0" />}

          {/* Markdown Editor (Visible only when PDF is loaded) */}
          {hasPdf && (
            <section style={{ width: typeof window !== 'undefined' && window.innerWidth >= 768 ? `calc(${100 - readerWidth}% - 12px)` : '100%' }} className="h-[50vh] md:h-full glass-panel rounded-2xl flex flex-col overflow-hidden shadow-2xl border border-border relative shrink-0 animate-in fade-in slide-in-from-right-4 duration-300">
              <MarkdownEditor docId={currentDocId || undefined} docName={currentDoc?.name} onToggleLayout={() => setIsEditorRight(!isEditorRight)} />
            </section>
          )}
        </div>

        {/* VOCAB TAB */}
        <div style={{ display: activeTab === "vocab" ? "block" : "none" }} className="flex-1 h-full w-full relative animate-in fade-in zoom-in-95 duration-300">
          <div className="glass-panel w-full h-full rounded-2xl overflow-hidden shadow-2xl border border-border">
            <VocabularyView />
          </div>
        </div>

        {/* GRAPH TAB */}
        <div style={{ display: activeTab === "graph" ? "block" : "none" }} className="flex-1 h-full w-full relative animate-in fade-in zoom-in-95 duration-300">
          <GraphView onNodeClick={(nodeId) => {
            toast.success(`${nodeId} notu açılıyor...`);
            setActiveTab("reader");
          }} />
        </div>

        {/* SYNC TAB */}
        <div style={{ display: activeTab === "sync" ? "flex" : "none" }} className="flex-1 h-full w-full items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-300 overflow-y-auto">
          <div className="glass-panel p-8 rounded-2xl max-w-md w-full border border-border shadow-2xl relative overflow-hidden bg-background my-auto">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-purple-500" />
            
            <h2 className="text-2xl font-bold mb-2 text-foreground flex items-center gap-2">
              <span className="text-primary">💡</span> Yapay Zeka (Gemini)
            </h2>
            <p className="text-muted-foreground mb-6 text-sm">
              Makaleleri çevirmek ve basitleştirmek için ücretsiz bir Gemini API anahtarı girin.
            </p>
            <div className="space-y-4 mb-8">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Gemini API Key</label>
                <input 
                  type="password" 
                  id="ai_token_input"
                  className="w-full bg-muted border border-border rounded-lg px-4 py-2 text-foreground text-sm focus:outline-none focus:border-primary transition-colors"
                  placeholder="AIzaSy..."
                />
                <p className="text-[10px] text-muted-foreground mt-1">aistudio.google.com adresinden ücretsiz alabilirsiniz.</p>
              </div>
            </div>

            <div className="w-full h-px bg-border mb-8" />

            <h2 className="text-2xl font-bold mb-2 text-foreground flex items-center gap-2">
              <span className="text-primary">🐙</span> GitHub Bağlantısı
            </h2>
            <p className="text-muted-foreground mb-6 text-sm">
              Notlarınızı kendi GitHub reponuzda güvenle saklamak için yetkilendirme bilgilerinizi girin.
            </p>
            
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">GitHub Personal Access Token (PAT)</label>
                <input 
                  type="password" 
                  id="gh_token_input"
                  className="w-full bg-muted border border-border rounded-lg px-4 py-2 text-foreground text-sm focus:outline-none focus:border-primary transition-colors"
                  placeholder="ghp_xxxxxxxxxxxxxxx"
                />
                <p className="text-[10px] text-muted-foreground mt-1">Repo yetkisi olan bir token kullanın.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Depo Adı (Repository)</label>
                <input 
                  type="text" 
                  id="gh_repo_input"
                  className="w-full bg-muted border border-border rounded-lg px-4 py-2 text-foreground text-sm focus:outline-none focus:border-primary transition-colors"
                  placeholder="kullaniciadi/ikinci-beyin"
                />
              </div>
              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleSaveSettings}
                className="w-full bg-primary text-primary-foreground rounded-lg px-4 py-2.5 text-sm font-medium hover:opacity-90 transition-colors shadow-lg mt-4"
              >
                Ayarları Kaydet
              </motion.button>
            </div>
          </div>
        </div>

      </main>
    </div>
  );
}
