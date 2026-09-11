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
      const textItems = textContent.items.map((item: any) => item.str).join(' ');
      
      // Clean up multiple spaces and weird formatting
      const cleanText = textItems.replace(/\s+/g, ' ').trim();
      extractedText.push({ pageNumber: i, text: cleanText });
    }

    return extractedText;
  } catch (error) {
    console.error("Error extracting PDF text:", error);
    throw new Error("PDF metni çıkarılamadı.");
  }
}
