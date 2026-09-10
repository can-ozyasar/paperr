import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const url = searchParams.get("url");

  if (!url) {
    return NextResponse.json({ error: "URL parametresi eksik" }, { status: 400 });
  }

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/pdf,application/x-pdf,*/*"
      }
    });
    
    if (!response.ok) {
      return NextResponse.json(
        { error: `URL alınamadı, durum kodu: ${response.status}` },
        { status: response.status }
      );
    }

    // PDF verisini array buffer olarak al
    const arrayBuffer = await response.arrayBuffer();

    // Browser'a direkt PDF olarak stream edelim
    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="document.pdf"`,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error: any) {
    console.error("Proxy PDF Error:", error);
    return NextResponse.json(
      { error: "Dosya indirilirken bir hata oluştu: " + error.message },
      { status: 500 }
    );
  }
}
