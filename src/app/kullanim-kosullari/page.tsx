import type { Metadata } from "next";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Kullanım Koşulları";
const description =
  "Zakrom kullanım koşulları; hizmet kapsamı, üyelik, ücretlendirme, sorumluluk sınırı ve uygulanacak hukuk hükümlerini açıklar.";
const canonicalUrl = toAbsoluteUrl("/kullanim-kosullari");
const lastUpdated = "23 Şubat 2026";

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: canonicalUrl,
  },
  openGraph: {
    title: `${title} | Zakrom`,
    description,
    url: canonicalUrl,
    type: "article",
    siteName: "Zakrom",
    locale: "tr_TR",
  },
  twitter: {
    card: "summary",
    title: `${title} | Zakrom`,
    description,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function TermsPage() {
  return (
    <LegalPageLayout title="Kullanım Koşulları">
      <section>
        <h2 className="type-h2">1. Taraflar ve Kapsam</h2>
        <p className="type-body text-foreground/75 mt-2">
          Bu koşullar, Zakrom platformuna erişen tüm kullanıcılar için geçerlidir. Platforma kayıt olarak veya
          hizmeti kullanarak bu metni kabul etmiş sayılırsınız.
        </p>
        <p className="type-body text-foreground/65 mt-2">
          Son güncelleme: <strong>{lastUpdated}</strong>
        </p>
      </section>

      <section>
        <h2 className="type-h2">2. Hizmet Tanımı</h2>
        <p className="type-body text-foreground/75 mt-2">
          Zakrom; pazar keşfi, işletme arama, lead yönetimi, zenginleştirme, analitik ve veri dışa aktarma
          fonksiyonlarını sunan bir yazılım hizmetidir. Özellikler, plan ve teknik kapasiteye göre değişebilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">3. Üyelik ve Hesap Güvenliği</h2>
        <p className="type-body text-foreground/75 mt-2">
          Kullanıcı, hesap bilgilerinin doğruluğundan ve hesap güvenliğinden sorumludur. Şifre, OTP ve API anahtarı
          gibi erişim bilgileri üçüncü kişilerle paylaşılmamalıdır. Şüpheli erişim tespitinde kullanıcı derhal
          platformla iletişime geçmelidir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">4. Kabul Edilebilir Kullanım Kuralları</h2>
        <p className="type-body text-foreground/75 mt-2">
          Platformun; hukuka aykırı faaliyet, spam, toplu istenmeyen ileti, üçüncü taraf hak ihlali, güvenlik
          zafiyeti oluşturma, tersine mühendislik veya hizmeti engelleyecek yoğun otomasyon amacıyla kullanılması
          yasaktır. Gerektiğinde erişim kısıtlanabilir veya hesap askıya alınabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">5. Ücretlendirme, Faturalandırma ve Krediler</h2>
        <p className="type-body text-foreground/75 mt-2">
          Ücretli planlar ve kredi tüketimi, panelde ilan edilen koşullara göre uygulanır. Abonelik ödemeleri üçüncü
          taraf ödeme altyapısı üzerinden tahsil edilir. Vergiler ve yasal kesintiler ilgili mevzuata göre
          yansıtılabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">6. Mesafeli Sözleşme ve Tüketici Mevzuatı Notu</h2>
        <p className="type-body text-foreground/75 mt-2">
          Hizmetin niteliğine ve kullanıcı statüsüne göre 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve
          Mesafeli Sözleşmeler Yönetmeliği hükümleri uygulanabilir. Ticari/mesleki amaçla hizmet alan kullanıcılar
          için tüketiciye özgü bazı haklar kapsam dışında kalabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">7. Fikri Mülkiyet</h2>
        <p className="type-body text-foreground/75 mt-2">
          Platform yazılımı, tasarım, marka, metin ve diğer içerik unsurları üzerindeki tüm fikri mülkiyet hakları
          saklıdır. Kullanıcıya yalnızca sözleşme süresince, sınırlı ve geri alınabilir kullanım hakkı tanınır.
        </p>
      </section>

      <section>
        <h2 className="type-h2">8. Sorumluluk Sınırı</h2>
        <p className="type-body text-foreground/75 mt-2">
          Platform çıktıları karar destek amaçlıdır; nihai ticari karar sorumluluğu kullanıcıya aittir. Hukuken
          emredici hükümler saklı kalmak kaydıyla, dolaylı zararlar, kar kaybı ve veri kaybı gibi sonuçlardan
          sorumluluk sınırlandırılabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">9. Askıya Alma ve Fesih</h2>
        <p className="type-body text-foreground/75 mt-2">
          Kullanım kurallarına aykırılık, güvenlik riski veya mevzuata aykırı kullanım halinde hesap geçici ya da
          kalıcı olarak askıya alınabilir. Abonelik iptali, ilgili dönem sonuna kadar erişim hakkını etkileyen plan
          koşullarına tabidir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">10. Uygulanacak Hukuk ve Yetki</h2>
        <p className="type-body text-foreground/75 mt-2">
          Bu koşullarda Türkiye Cumhuriyeti hukuku uygulanır. Uyuşmazlıklarda, tüketici mevzuatından doğan zorunlu
          yetkiler saklı kalmak üzere İstanbul (Çağlayan) Mahkemeleri ve İcra Daireleri yetkilidir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">11. İletişim</h2>
        <p className="type-body text-foreground/75 mt-2">
          Kullanım koşullarıyla ilgili sorular için{" "}
          <a className="text-primary hover:underline" href="mailto:sales@zakrom.io">
            sales@zakrom.io
          </a>{" "}
          adresinden bize ulaşabilirsiniz.
        </p>
      </section>
    </LegalPageLayout>
  );
}
