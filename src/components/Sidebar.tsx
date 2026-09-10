"use client";

import React, { useState, useEffect } from "react";
import { BookOpen, FileText, Settings, Share2, Network, Plus, FileEdit, Moon, Sun, Monitor, Library } from "lucide-react";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";

export type NavTab = "reader" | "vocab" | "graph" | "sync";

export type WorkspaceDoc = { id: string; name: string; url?: any };

export function Sidebar({
  activeTab,
  onTabChange,
  activeDocs = [],
  currentDocId = null,
  onSelectDoc,
}: {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  activeDocs?: WorkspaceDoc[];
  currentDocId?: string | null;
  onSelectDoc?: (id: string | null) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <>
      {/* DESKTOP SIDEBAR */}
      <div 
        className={`hidden md:flex h-full bg-background border-r border-border transition-all duration-300 ease-in-out z-50 flex-col relative ${isHovered ? 'w-64 shadow-2xl' : 'w-16'}`}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div className="h-16 flex items-center px-4 border-b border-border shrink-0">
          <div className="w-8 h-8 rounded-lg bg-foreground flex items-center justify-center shrink-0">
            <BookOpen className="text-background" size={18} />
          </div>
          <span className={`ml-3 font-bold text-foreground text-lg transition-opacity duration-300 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
            Paperr
          </span>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar overflow-x-hidden">
          <nav className="px-2 py-4 space-y-1">
            <NavItem
              icon={<FileText />}
              label="Okuyucu"
              active={activeTab === "reader"}
              onClick={() => onTabChange("reader")}
              isHovered={isHovered}
            />
            <NavItem
              icon={<Library />}
              label="Sözlüğüm"
              active={activeTab === "vocab"}
              onClick={() => onTabChange("vocab")}
              isHovered={isHovered}
            />
            <NavItem
              icon={<Network />}
              label="Zihin Ağı"
              active={activeTab === "graph"}
              onClick={() => onTabChange("graph")}
              isHovered={isHovered}
            />
            <NavItem
              icon={<Share2 />}
              label="GitHub Senk."
              active={activeTab === "sync"}
              onClick={() => onTabChange("sync")}
              isHovered={isHovered}
            />
          </nav>

          {activeDocs.length > 0 && (
            <div className={`px-4 py-2 mt-4 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Aktif Makaleler</span>
                <button 
                  onClick={() => {
                    if (onSelectDoc) onSelectDoc(null);
                    onTabChange("reader");
                  }} 
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  title="Yeni Makale Aç"
                >
                  <Plus size={14} />
                </button>
              </div>
              <div className="space-y-1">
                {activeDocs.map(doc => (
                  <NoteItem 
                    key={doc.id} 
                    title={doc.name} 
                    active={currentDocId === doc.id} 
                    onClick={() => {
                      if (onSelectDoc) onSelectDoc(doc.id);
                      onTabChange("reader");
                    }} 
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-2 border-t border-border/10 shrink-0 flex flex-col gap-1">
          {mounted && (
            <button
              onClick={() => {
                const themeList = ['light', 'dark', 'tokyo', 'nord', 'sepia'];
                const nextTheme = themeList[(themeList.indexOf(theme || 'light') + 1) % themeList.length];
                setTheme(nextTheme);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors overflow-hidden text-muted-foreground hover:bg-foreground/5 hover:text-foreground`}
              title="Temayı Değiştir (Daha fazlası için Cmd+K)"
            >
              <div className="shrink-0 flex items-center justify-center w-6">
                {theme === 'light' || theme === 'nord' ? <Sun size={18} /> : <Moon size={18} />}
              </div>
              <span className={`font-medium text-sm whitespace-nowrap transition-opacity duration-200 capitalize ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
                Tema: {theme}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
      <div className="md:hidden fixed bottom-0 left-0 w-full h-16 bg-background/90 backdrop-blur-xl border-t border-border z-50 flex items-center justify-around px-2 pb-safe shadow-[0_-10px_40px_rgba(0,0,0,0.1)] dark:shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
        <MobileNavItem icon={<FileText />} label="Okuyucu" active={activeTab === "reader"} onClick={() => onTabChange("reader")} />
        <MobileNavItem icon={<Library />} label="Sözlük" active={activeTab === "vocab"} onClick={() => onTabChange("vocab")} />
        <MobileNavItem icon={<Network />} label="Zihin Ağı" active={activeTab === "graph"} onClick={() => onTabChange("graph")} />
        <MobileNavItem icon={<Share2 />} label="Bulut" active={activeTab === "sync"} onClick={() => onTabChange("sync")} />
        
        {mounted && (
          <button
            onClick={() => {
              const themeList = ['light', 'dark', 'tokyo', 'nord', 'sepia'];
              const nextTheme = themeList[(themeList.indexOf(theme || 'light') + 1) % themeList.length];
              setTheme(nextTheme);
            }}
            className="flex flex-col items-center justify-center w-14 h-full text-muted-foreground hover:text-foreground transition-colors relative"
          >
            <div className="relative mb-1">
              {theme === 'light' || theme === 'nord' ? <Sun size={20} /> : <Moon size={20} />}
            </div>
            <span className="text-[9px] font-medium">Tema</span>
          </button>
        )}
      </div>
    </>
  );
}

function MobileNavItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center w-14 h-full transition-colors relative ${
        active ? "text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <div className="relative mb-1">
        {React.cloneElement(icon as React.ReactElement<any>, { size: 20 })}
        {active && (
          <motion.div layoutId="mobile-active-indicator" className="absolute -inset-2 bg-primary/10 rounded-full -z-10" />
        )}
      </div>
      <span className="text-[9px] font-medium">{label}</span>
    </button>
  );
}

function NoteItem({ title, active = false, onClick }: { title: string, active?: boolean, onClick?: () => void }) {
  return (
    <motion.button 
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${active ? "bg-muted text-foreground shadow-sm" : "text-muted-foreground hover:bg-border/50 hover:text-foreground"}`}
    >
      <FileEdit size={14} className="shrink-0 opacity-50" />
      <span className="truncate whitespace-nowrap">{title}</span>
    </motion.button>
  );
}

function NavItem({
  icon,
  label,
  active = false,
  onClick,
  isHovered,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  isHovered: boolean;
}) {
  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors overflow-hidden ${
        active
          ? "bg-muted text-foreground"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      }`}
    >
      <div className="shrink-0 flex items-center justify-center w-6">
        {React.cloneElement(icon as React.ReactElement<any>, { size: 18 })}
      </div>
      <span className={`font-medium text-sm whitespace-nowrap transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
        {label}
      </span>
    </motion.button>
  );
}
