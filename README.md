# Paperr 📚

*A Smart Academic Reader & "Second Brain" Assistant*  
*[Türkçe açıklama aşağıdadır 🇹🇷](#türkçe-paperr)*

Paperr is a Next.js-based web application designed for students, researchers, and lifelong learners. It transforms the traditional PDF reading experience into an interactive "second brain" environment. 

You can read academic papers, instantly translate or simplify complex jargon, highlight important sections (which scale perfectly with zoom), and automatically sync your notes and vocabulary to GitHub.

## Key Features
- **Smart PDF Reader**: Built-in PDF viewer with panning, zooming, and a completely mobile-friendly responsive layout.
- **Interactive Highlighting**: Select text and highlight it directly on the PDF. Your highlights scale accurately when zooming.
- **Dictionary & Simplification**: Highlight a word or paragraph to instantly translate it or simplify academic jargon via AI integration.
- **Zettelkasten (Mind Graph)**: A visual graph network that connects your notes using `[[wikilinks]]`. 
- **Cloud Sync**: Automatically push your notes and saved vocabulary directly to your own GitHub repository for safe-keeping.
- **Premium Themes**: Includes beautiful themes like Dark, Nord, Tokyo, and a high-contrast Sepia (Old Book) mode.

## Tech Stack
- Next.js 14 (App Router)
- React PDF
- Tailwind CSS
- Framer Motion
- Lucide Icons

## Quick Start (Local Development)

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/paperr.git
   cd paperr
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) with your browser.

## Deployment

The easiest way to deploy Paperr is to use the [Vercel Platform](https://vercel.com/new). Since it's built with Next.js, Vercel provides zero-config deployment.
1. Push this repository to your GitHub account.
2. Go to Vercel, click "Add New Project", and import your `paperr` repository.
3. Click "Deploy".

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

# Türkçe: Paperr 🇹🇷

Paperr, araştırmacılar, öğrenciler ve hayat boyu öğrenenler için tasarlanmış Next.js tabanlı, yeni nesil bir akademik okuma ve "ikinci beyin" asistanıdır. 

Klasik PDF okuma deneyimini interaktif bir ortama dönüştürür. Makaleleri okurken karmaşık terimleri anında çevirebilir, fosforlu kalemle işaretleme yapabilir ve aldığınız notları doğrudan kendi GitHub deponuza senkronize edebilirsiniz.

## Temel Özellikler
- **Akıllı Okuyucu**: Özel yakınlaştırma, kaydırma (pan) ve tamamen mobil uyumlu yapıya sahip entegre PDF okuyucu.
- **Fosforlu İşaretleme (Highlight)**: Tıpkı gerçek bir kitap gibi metinlerin üzerini çizebilirsiniz. İşaretlemeleriniz sayfa yakınlaştırıldığında (zoom) bile metinle kusursuz orantıda kalır.
- **Sözlük ve Basitleştirme**: Anlamadığınız bir akademik cümleyi seçip tek tıkla basitleştirebilir veya çevirisini görebilirsiniz.
- **Zihin Ağı (Zettelkasten)**: Notlarınızın içine eklediğiniz `[[çift köşeli parantez]]` etiketleri sayesinde otomatik oluşan görsel bilgi ağı.
- **Bulut Senkronizasyonu**: Kaydettiğiniz kelimeler ve makale notları tek tuşla kendi GitHub hesabınıza yedeklenir.
- **Özel Temalar**: Göz yormayan Dark, Nord, Tokyo ve okunaklılığı maksimize eden Sepia (Eski Kitap) temaları.

## Kurulum ve Kullanım (Geliştirici Ortamı)

1. Projeyi bilgisayarınıza indirin:
   ```bash
   git clone https://github.com/kullaniciadiniz/paperr.git
   cd paperr
   ```
2. Gerekli paketleri kurun:
   ```bash
   npm install
   ```
3. Geliştirme sunucusunu başlatın:
   ```bash
   npm run dev
   ```
4. Tarayıcınızda [http://localhost:3000](http://localhost:3000) adresine gidin.

## Yayına Alma (Deployment)

Uygulamayı internete açmanın ve canlı olarak kullanmanın en kolay yolu [Vercel](https://vercel.com/new) altyapısını kullanmaktır:
1. Bu projeyi kendi GitHub hesabınıza yükleyin (push).
2. Vercel'e girip "Add New Project" deyin ve `paperr` reponuzu seçin.
3. "Deploy" butonuna basın. Birkaç saniye içinde siteniz tüm dünyaya açık hale gelecektir.

## Lisans

Bu proje MIT Lisansı ile lisanslanmıştır. Daha fazla bilgi için [LICENSE](LICENSE) dosyasına göz atabilirsiniz.
