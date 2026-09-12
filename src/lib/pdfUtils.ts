import { pdfjs } from 'react-pdf';

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
}

export async function extractPdfText(urlOrData: string | ArrayBuffer): Promise<{ pageNumber: number, text: string }[]> {
  try {
    const loadingTask = pdfjs.getDocument(urlOrData);
    const pdfDocument = await loadingTask.promise;
    const numPages = pdfDocument.numPages;
    const extractedText: { pageNumber: number, text: string }[] = [];

    for (let i = 1; i <= numPages; i++) {
      const page = await pdfDocument.getPage(i);
      const textContent = await page.getTextContent();
      const items = textContent.items.filter((item: any) => typeof item.str === "string" && item.str.trim());

      // Keep line breaks when pdf.js exposes coordinates. Besides making section
      // headings detectable, this prevents words from separate columns merging
      // into a single misleading sentence. The visible text remains unchanged.
      const lines: { y: number; x: number; parts: { x: number; text: string }[] }[] = [];
      for (const item of items as any[]) {
        const x = Number(item.transform?.[4]) || 0;
        const y = Number(item.transform?.[5]) || 0;
        const existing = lines.find((line) => Math.abs(line.y - y) < 2.5);
        if (existing) {
          existing.parts.push({ x, text: item.str });
        } else {
          lines.push({ y, x, parts: [{ x, text: item.str }] });
        }
      }
      const cleanText = lines
        .sort((a, b) => b.y - a.y || a.x - b.x)
        .map((line) => line.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(" ").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n");
      if (!cleanText) throw new Error("PDF'de seçilebilir metin bulunamadı.");
      extractedText.push({ pageNumber: i, text: cleanText });
    }

    return extractedText;
  } catch (error) {
    console.error("Error extracting PDF text:", error);
    throw new Error("PDF metni çıkarılamadı.");
  }
}
