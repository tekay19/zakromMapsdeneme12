import type { Metadata } from "next";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Çerez Politikası";
const description =
  "Zakrom çerez politikası; çerez türleri, kullanım amaçları, hukuki sebepler ve tercih yönetimi süreçlerini açıklar.";
const canonicalUrl = toAbsoluteUrl("/cerez-politikasi");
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

export default function CookiePolicyPage() {
  return (
    <LegalPageLayout title="Çerez Politikası">
      <section>
        <h2 className="type-h2">1. Çerezler Hakkında</h2>
        <p className="type-body text-foreground/75 mt-2">
          Çerezler, ziyaret ettiğiniz internet sitesi tarafından tarayıcınızda depolanan küçük metin dosyalarıdır.
          Platformun çalışması, güvenliğin sağlanması, performansın ölçülmesi ve tercihlerin korunması için
          kullanılabilir.
        </p>
        <p className="type-body text-foreground/65 mt-2">
          Son güncelleme: <strong>{lastUpdated}</strong>
        </p>
      </section>

      <section>
        <h2 className="type-h2">2. Kullanılan Çerez Türleri</h2>
        <p className="type-body text-foreground/75 mt-2">
          <strong>Zorunlu çerezler:</strong> Oturum açma, güvenlik doğrulama ve temel işlevlerin çalışması için
          gereklidir.
        </p>
        <p className="type-body text-foreground/75 mt-2">
          <strong>İşlevsel çerezler:</strong> Dil, arayüz ve tercih ayarlarını hatırlamak için kullanılır.
        </p>
        <p className="type-body text-foreground/75 mt-2">
          <strong>Performans/analitik çerezleri:</strong> Sayfa performansı, hata takibi ve ürün iyileştirme
          metriklerini toplamak için kullanılabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">3. Hukuki Sebep ve Açık Rıza</h2>
        <p className="type-body text-foreground/75 mt-2">
          Zorunlu çerezler, hizmetin çalışması için gerekli olduğundan meşru menfaat ve sözleşmenin ifası kapsamında
          kullanılabilir. Zorunlu olmayan çerezler ise ilgili mevzuat kapsamında açık rıza alınarak devreye alınır.
        </p>
      </section>

      <section>
        <h2 className="type-h2">4. Çerezlerin Saklama Süresi</h2>
        <p className="type-body text-foreground/75 mt-2">
          Çerezler; oturum süresince geçerli "oturum çerezleri" veya belirli bir süre saklanan "kalıcı çerezler"
          şeklinde kullanılabilir. Saklama süreleri çerez türüne göre değişir ve gerekli süre sonunda otomatik silinir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">5. Üçüncü Taraf Çerezler</h2>
        <p className="type-body text-foreground/75 mt-2">
          Ödeme, güvenlik, harita veya altyapı servisleri gibi üçüncü taraf bileşenler kendi çerezlerini
          kullanabilir. Bu tarafların veri işleme süreçleri ilgili sağlayıcıların kendi politikalarına tabidir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">6. Çerez Tercihlerini Yönetme</h2>
        <p className="type-body text-foreground/75 mt-2">
          Tarayıcı ayarlarınızdan çerezleri silebilir, engelleyebilir veya bildirim tercihleri tanımlayabilirsiniz.
          Zorunlu çerezlerin devre dışı bırakılması durumunda platformun bazı bölümleri düzgün çalışmayabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">7. İlgili Mevzuat</h2>
        <p className="type-body text-foreground/75 mt-2">
          Çerez süreçleri, başta 6698 sayılı KVKK olmak üzere ilgili Kurul kararları ve elektronik iletişim alanındaki
          yürürlükteki düzenlemeler dikkate alınarak yönetilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">8. İletişim</h2>
        <p className="type-body text-foreground/75 mt-2">
          Çerez tercihleri ve talepleriniz için{" "}
          <a className="text-primary hover:underline" href="mailto:sales@zakrom.io">
            sales@zakrom.io
          </a>{" "}
          üzerinden bize ulaşabilirsiniz.
        </p>
      </section>
    </LegalPageLayout>
  );
}
