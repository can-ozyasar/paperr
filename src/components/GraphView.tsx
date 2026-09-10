"use client";

import React, { useMemo, useState, useEffect } from "react";
import dynamic from "next/dynamic";

// Force graph must be loaded dynamically with SSR disabled
const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), { ssr: false });

export function GraphView({ onNodeClick }: { onNodeClick?: (id: string) => void }) {
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [graphData, setGraphData] = useState<{ nodes: any[], links: any[] }>({ nodes: [], links: [] });
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Generate real graph from localStorage
    const generateData = () => {
      const note = localStorage.getItem("paperr_current_note") || "";
      const vocabStr = localStorage.getItem("paperr_vocabulary");
      const vocab = vocabStr ? JSON.parse(vocabStr) : [];

      const nodes: any[] = [];
      const links: any[] = [];

      nodes.push({ id: "Ana Makale", group: 1, val: 25 });

      // Extract [[wikilinks]]
      const regex = /\[\[(.*?)\]\]/g;
      let match;
      const addedTopics = new Set<string>();

      while ((match = regex.exec(note)) !== null) {
        const topic = match[1].trim();
        if (!addedTopics.has(topic)) {
          addedTopics.add(topic);
          nodes.push({ id: topic, group: 2, val: 15 });
          links.push({ source: "Ana Makale", target: topic });
        }
      }

      // Add Vocabulary
      if (vocab.length > 0) {
        nodes.push({ id: "Sözlük Dağarcığı", group: 3, val: 20 });
        links.push({ source: "Ana Makale", target: "Sözlük Dağarcığı" });

        vocab.forEach((v: any) => {
          nodes.push({ id: v.word, group: 4, val: 8 });
          links.push({ source: "Sözlük Dağarcığı", target: v.word });
        });
      }
      
      // Fallback if completely empty
      if (nodes.length === 1) {
         nodes.push({ id: "Henüz bağlantı yok...", group: 2, val: 10 });
         links.push({ source: "Ana Makale", target: "Henüz bağlantı yok..." });
      }

      setGraphData({ nodes, links });
    };

    generateData();
    window.addEventListener("storage", generateData);
    
    // Also set up a custom interval just in case they navigate without storage event
    const interval = setInterval(generateData, 5000);
    return () => {
      window.removeEventListener("storage", generateData);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      setDimensions({
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    }

    const handleResize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <div className="w-full h-full flex flex-col bg-background rounded-2xl overflow-hidden relative shadow-2xl border border-border">
      <div className="h-12 border-b border-border flex items-center px-4 bg-muted z-10 absolute top-0 w-full">
        <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
          <span className="text-primary">🕸</span> Zihin Ağı (Zettelkasten)
        </h2>
        <div className="ml-auto text-xs text-muted-foreground hidden md:block">
          Büyütmek için farenin tekerleğini, sürüklemek için sol tıkı kullanın.
        </div>
      </div>
      
      <div ref={containerRef} className="flex-1 w-full h-full bg-[#0a0a0a] pt-12">
        <ForceGraph2D
          width={dimensions.width}
          height={dimensions.height}
          graphData={graphData}
          nodeLabel="id"
          nodeColor={(node: any) => {
            if (node.group === 1) return "#3b82f6"; // Primary
            if (node.group === 2) return "#8b5cf6"; // Purple
            return "#ec4899"; // Pink
          }}
          nodeRelSize={6}
          linkColor={() => "rgba(255,255,255,0.15)"}
          linkWidth={2}
          backgroundColor="transparent"
          onNodeClick={(node: any) => {
            console.log("Clicked node:", node);
            if (onNodeClick) onNodeClick(node.id);
          }}
        />
      </div>
    </div>
  );
}
