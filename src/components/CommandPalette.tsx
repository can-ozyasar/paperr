"use client";

import React, { useEffect, useState } from "react";
import { Command } from "cmdk";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun, Palette, PenSquare, FileText, Library, Network } from "lucide-react";
import { toast } from "sonner";

export function CommandPalette({ onTabChange }: { onTabChange: (tab: any) => void }) {
  const [open, setOpen] = useState(false);
  const { setTheme } = useTheme();

  // Toggle the menu when ⌘K is pressed
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };

    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  if (!open) return null;

  return (
    <div cmdk-overlay="" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <Command
        cmdk-dialog=""
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <Command.Input cmdk-input="" autoFocus placeholder="Ne yapmak istiyorsunuz?" />
        <Command.List cmdk-list="">
          <Command.Empty cmdk-empty="">Sonuç bulunamadı.</Command.Empty>

          <Command.Group cmdk-group-heading="" heading="SAYFALAR">
            <Command.Item cmdk-item="" onSelect={() => { onTabChange("reader"); setOpen(false); }}>
              <FileText size={16} /> Okuyucuya Git
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { onTabChange("vocab"); setOpen(false); }}>
              <Library size={16} /> Sözlüğüme Git
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { onTabChange("graph"); setOpen(false); }}>
              <Network size={16} /> Zihin Ağını Aç
            </Command.Item>
          </Command.Group>

          <Command.Group cmdk-group-heading="" heading="TEMALAR (MÜHENDİS)">
            <Command.Item cmdk-item="" onSelect={() => { setTheme("tokyo"); setOpen(false); toast.success("Tokyo Night teması aktif!"); }}>
              <Palette size={16} /> Tokyo Night (Karanlık)
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { setTheme("nord"); setOpen(false); toast.success("Nord teması aktif!"); }}>
              <Palette size={16} /> Nord (Açık/Buz)
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { setTheme("sepia"); setOpen(false); toast.success("Sepia teması aktif!"); }}>
              <Palette size={16} /> Sepia (Kağıt)
            </Command.Item>
          </Command.Group>

          <Command.Group cmdk-group-heading="" heading="TEMALAR (KLASİK)">
            <Command.Item cmdk-item="" onSelect={() => { setTheme("light"); setOpen(false); }}>
              <Sun size={16} /> Açık Tema
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { setTheme("dark"); setOpen(false); }}>
              <Moon size={16} /> Karanlık Tema
            </Command.Item>
            <Command.Item cmdk-item="" onSelect={() => { setTheme("system"); setOpen(false); }}>
              <Monitor size={16} /> Sistem Teması
            </Command.Item>
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}
