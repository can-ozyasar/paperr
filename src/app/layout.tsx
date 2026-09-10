import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Paperr | AI-Powered Smart Academic Reader & Second Brain",
  description: "Transform your reading with AI. Paperr is a smart PDF reader, academic translator, and Zettelkasten second brain. / Yapay zeka destekli akıllı makale okuyucu ve ikinci beyin.",
  keywords: [
    // English
    "AI PDF reader", "second brain", "Zettelkasten", "academic paper translator", 
    "smart reader", "AI study tool", "Gemini AI reader", "PDF highlighter",
    // Turkish
    "yapay zeka pdf okuyucu", "akıllı makale okuma", "ikinci beyin", 
    "makale çeviri", "akademik çeviri", "zihin haritası not alma",
    // Spanish
    "lector de PDF con IA", "traductor de artículos académicos", "segundo cerebro",
    // German
    "KI PDF-Leser", "zweites Gehirn", "Zettelkasten-Methode",
    // French
    "lecteur PDF IA", "traducteur académique", "deuxième cerveau"
  ],
  authors: [{ name: "Can Özyasar" }],
  creator: "Can Özyasar",
  publisher: "Paperr",
  applicationName: "Paperr",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: '/icon.png?v=2',
    apple: '/icon.png?v=2',
  },
  openGraph: {
    title: "Paperr - Your AI Second Brain for Research",
    description: "Read, translate, simplify, and connect your academic notes with AI. The ultimate smart reader.",
    url: "https://paperr.vercel.app",
    siteName: "Paperr",
    images: [
      {
        url: "/icon.png",
        width: 1024,
        height: 1024,
        alt: "Paperr AI App Logo",
      }
    ],
    locale: "en_US",
    alternateLocale: ["tr_TR", "es_ES"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Paperr | AI-Powered Smart Academic Reader",
    description: "Transform your reading with AI. Translate and simplify academic papers instantly.",
    images: ["/icon.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          themes={['light', 'dark', 'tokyo', 'nord', 'sepia']}
          disableTransitionOnChange
        >
          {children}
          <Toaster position="bottom-right" theme="system" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
