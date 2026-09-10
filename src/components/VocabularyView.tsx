"use client";

import React, { useEffect, useState } from "react";
import { getVocabulary, VocabItem } from "@/lib/api";
import { BookOpen, Search, Clock, Trash2, BrainCircuit, Quote } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export function VocabularyView() {
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [search, setSearch] = useState("");
  const [flashcardMode, setFlashcardMode] = useState(false);
  const [currentCard, setCurrentCard] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => {
    setVocab(getVocabulary().sort((a, b) => b.timestamp - a.timestamp));
  }, []);

  const handleDelete = (word: string) => {
    const newVocab = vocab.filter((v) => v.word !== word);
    setVocab(newVocab);
    localStorage.setItem("paperr_vocabulary", JSON.stringify(newVocab));
  };

  const filtered = vocab.filter(
    (v) =>
      v.word.toLowerCase().includes(search.toLowerCase()) ||
      v.meaning.toLowerCase().includes(search.toLowerCase())
  );

  const nextCard = () => {
    setShowAnswer(false);
    setCurrentCard((prev) => (prev + 1) % vocab.length);
  };

  if (flashcardMode && vocab.length > 0) {
    const card = vocab[currentCard];
    return (
      <div className="w-full h-full bg-background flex flex-col items-center justify-center p-6">
        <div className="max-w-lg w-full flex flex-col items-center">
          <div className="w-full flex justify-between items-center mb-8">
            <span className="text-sm font-medium text-muted-foreground">
              Kart {currentCard + 1} / {vocab.length}
            </span>
            <button 
              onClick={() => setFlashcardMode(false)}
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Testten Çık
            </button>
          </div>

          <motion.div 
            className="w-full aspect-[4/3] relative cursor-pointer group"
            onClick={() => setShowAnswer(!showAnswer)}
          >
            <motion.div
              animate={{ rotateY: showAnswer ? 180 : 0 }}
              transition={{ duration: 0.6, type: "spring", stiffness: 260, damping: 20 }}
              className="w-full h-full absolute [transform-style:preserve-3d]"
            >
              {/* Front */}
              <div className="absolute inset-0 bg-muted border border-border rounded-2xl flex flex-col items-center justify-center p-8 text-center [backface-visibility:hidden] shadow-xl">
                <BrainCircuit size={32} className="text-primary mb-6 opacity-50" />
                <h2 className="text-4xl font-bold text-foreground mb-4 tracking-tight">{card.word}</h2>
                {card.context && (
                  <p className="text-sm text-muted-foreground mt-4 italic line-clamp-3">"{card.context}"</p>
                )}
                <div className="absolute bottom-6 text-xs text-muted-foreground uppercase tracking-widest font-semibold opacity-50">
                  Çevirmek İçin Tıkla
                </div>
              </div>

              {/* Back */}
              <div 
                className="absolute inset-0 bg-primary border border-primary-foreground/10 rounded-2xl flex flex-col items-center justify-center p-8 text-center [backface-visibility:hidden] shadow-xl text-primary-foreground"
                style={{ transform: "rotateY(180deg)" }}
              >
                <h2 className="text-3xl font-bold mb-4">{card.meaning}</h2>
                {card.etymology && (
                  <div className="bg-primary-foreground/10 p-4 rounded-xl mt-4 max-w-sm">
                    <p className="text-sm font-medium opacity-90">{card.etymology}</p>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>

          <AnimatePresence>
            {showAnswer && (
              <motion.button
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                onClick={(e) => { e.stopPropagation(); nextCard(); }}
                className="mt-8 bg-foreground text-background px-8 py-3 rounded-full font-bold shadow-lg hover:scale-105 transition-transform"
              >
                Sonraki Kelime
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-background flex flex-col">
      <div className="h-12 border-b border-border flex items-center px-6 justify-between shrink-0 bg-background z-10">
        <h2 className="text-sm font-bold flex items-center gap-2 text-foreground">
          <BookOpen size={16} /> Kelime Kasası
        </h2>
        {vocab.length > 0 && (
          <button 
            onClick={() => { setShowAnswer(false); setCurrentCard(0); setFlashcardMode(true); }}
            className="flex items-center gap-2 px-3 py-1.5 bg-primary text-primary-foreground rounded-md text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <BrainCircuit size={14} /> Kendimi Test Et
          </button>
        )}
      </div>

      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-6xl mx-auto">
          <div className="mb-6 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Kelime veya anlam ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-muted border border-border rounded-lg pl-10 pr-4 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground/50 transition-colors"
            />
          </div>

          {vocab.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4 text-muted-foreground">
                <BookOpen size={24} />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-2">Sözlüğünüz Boş</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Okuyucu üzerinden bilmediğiniz kelimeleri çevirdiğinizde otomatik olarak buraya eklenecektir.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((item) => (
                <div
                  key={item.word}
                  className="bg-muted border border-border rounded-xl p-5 group hover:border-foreground/30 transition-colors flex flex-col"
                >
                  <div className="flex justify-between items-start mb-3">
                    <h4 className="font-bold text-foreground text-xl tracking-tight">{item.word}</h4>
                    <button
                      onClick={() => handleDelete(item.word)}
                      className="text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <p className="text-base text-foreground font-medium mb-3">{item.meaning}</p>
                  
                  {item.etymology && (
                    <div className="mb-4 bg-background/50 rounded-lg p-3 border border-border/50">
                      <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                        <span className="text-foreground font-semibold mr-1">Köken:</span>
                        {item.etymology}
                      </p>
                    </div>
                  )}

                  {item.context && (
                    <div className="mb-4 text-xs text-muted-foreground/80 italic flex gap-2 relative">
                      <Quote size={12} className="shrink-0 mt-0.5 opacity-50" />
                      <span className="line-clamp-2">"{item.context}"</span>
                    </div>
                  )}

                  <div className="mt-auto flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-bold tracking-wider pt-4 border-t border-border/50">
                    <Clock size={12} />
                    {new Date(item.timestamp).toLocaleDateString("tr-TR", {
                      day: "numeric",
                      month: "short",
                    })}
                  </div>
                </div>
              ))}
              {filtered.length === 0 && (
                <div className="col-span-full text-center py-10 text-muted-foreground text-sm">
                  Aramanızla eşleşen kelime bulunamadı.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
