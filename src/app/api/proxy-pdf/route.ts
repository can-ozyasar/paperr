import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PDF_BYTES = 30 * 1024 * 1024;

const isPrivateAddress = (hostname: string) => {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host === "::1") return true;
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return false;
  return parts[0] === 10 || parts[0] === 127 || parts[0] === 0 || (parts[0] === 169 && parts[1] === 254) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
};

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const url = searchParams.get("url");

  if (!url) {
    return NextResponse.json({ error: "URL parametresi eksik" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return NextResponse.json({ error: "Geçerli bir PDF URL'si girin" }, { status: 400 });
  }

  if (!/^https?:$/.test(target.protocol) || target.username || target.password || isPrivateAddress(target.hostname)) {
    return NextResponse.json({ error: "Bu URL indirilemez" }, { status: 400 });
  }

  try {
    const response = await fetch(target, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/pdf,application/x-pdf,*/*"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    
    if (!response.ok) {
      return NextResponse.json(
        { error: `URL alınamadı, durum kodu: ${response.status}` },
        { status: response.status }
      );
    }

    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_PDF_BYTES) {
      return NextResponse.json({ error: "PDF 30 MB sınırını aşıyor" }, { status: 413 });
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_PDF_BYTES) {
      return NextResponse.json({ error: "PDF 30 MB sınırını aşıyor" }, { status: 413 });
    }
    const signature = new TextDecoder().decode(arrayBuffer.slice(0, 5));
    if (signature !== "%PDF-") {
      return NextResponse.json({ error: "URL geçerli bir PDF döndürmedi" }, { status: 415 });
    }

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="document.pdf"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error: unknown) {
    console.error("Proxy PDF Error:", error);
    return NextResponse.json(
      { error: "Dosya indirilirken bir hata oluştu: " + (error instanceof Error ? error.message : "Bilinmeyen hata") },
      { status: error instanceof DOMException && error.name === "TimeoutError" ? 504 : 502 }
    );
  }
}
