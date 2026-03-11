import type { Metadata } from "next";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Gizlilik Politikası";
const description =
  "Zakrom gizlilik politikası; KVKK kapsamındaki veri işleme süreçleri, kullanıcı hakları, saklama ve aktarım esaslarını açıklar.";
const canonicalUrl = toAbsoluteUrl("/gizlilik-politikasi");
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

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout title="Gizlilik Politikası">
      <section>
        <h2 className="type-h2">1. Veri Sorumlusu ve Kapsam</h2>
        <p className="type-body text-foreground/75 mt-2">
          Bu politika, Zakrom platformu kapsamında işlenen kişisel verilere ilişkindir. Politika; 6698 sayılı
          Kişisel Verilerin Korunması Kanunu (KVKK), ikincil düzenlemeler ve ilgili Kurul kararları dikkate alınarak
          hazırlanmıştır.
        </p>
        <p className="type-body text-foreground/65 mt-2">
          Son güncelleme: <strong>{lastUpdated}</strong>
        </p>
      </section>

      <section>
        <h2 className="type-h2">2. İşlenen Veri Kategorileri</h2>
        <p className="type-body text-foreground/75 mt-2">
          Hizmetin sunulması için şu veri kategorileri işlenebilir: kimlik ve hesap verileri (ad, e-posta), güvenlik
          ve işlem kayıtları (IP, oturum, cihaz bilgisi), ödeme ve abonelik verileri (fatura ve işlem referansları),
          kullanım verileri (arama, filtre, export, rapor ve kuyruk işlemleri), iletişim verileri (destek talepleri).
        </p>
      </section>

      <section>
        <h2 className="type-h2">3. Kişisel Verileri Toplama Yöntemi ve Hukuki Sebepler</h2>
        <p className="type-body text-foreground/75 mt-2">
          Veriler; web arayüzü, API çağrıları, log sistemleri, ödeme altyapısı ve destek kanalları üzerinden
          otomatik ya da kısmen otomatik yollarla toplanır.
        </p>
        <p className="type-body text-foreground/75 mt-2">
          KVKK m.5 ve m.6 kapsamındaki hukuki sebepler doğrultusunda veri işlenir: sözleşmenin kurulması/ifası,
          hukuki yükümlülüklerin yerine getirilmesi, bir hakkın tesisi-kullanılması-korunması, meşru menfaat ve
          gerekli hallerde açık rıza.
        </p>
      </section>

      <section>
        <h2 className="type-h2">4. Veri İşleme Amaçları</h2>
        <p className="type-body text-foreground/75 mt-2">
          Veriler; üyelik ve kimlik doğrulama süreçlerini yürütmek, arama/analiz/export hizmetlerini sunmak,
          kuyruk-işleyici süreçlerini işletmek, dolandırıcılık ve kötüye kullanım tespiti yapmak, faturalama ve ödeme
          işlemlerini yürütmek, mevzuattan doğan yükümlülükleri yerine getirmek ve kullanıcı desteği sağlamak
          amaçlarıyla işlenir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">5. Kişisel Verilerin Aktarımı</h2>
        <p className="type-body text-foreground/75 mt-2">
          Kişisel veriler, hizmetin teknik olarak yürütülmesi için sınırlı ölçüde iş ortakları ve tedarikçilere
          aktarılabilir (ör. ödeme altyapısı, barındırma, e-posta altyapısı, güvenlik/log servisleri). Aktarımlar,
          veri minimizasyonu ve amaçla sınırlılık ilkeleriyle gerçekleştirilir.
        </p>
        <p className="type-body text-foreground/75 mt-2">
          Yurt dışı aktarım gereken durumlarda KVKK m.9 kapsamındaki güncel aktarım mekanizmaları esas alınır ve
          uygun teknik-idari tedbirler uygulanır.
        </p>
      </section>

      <section>
        <h2 className="type-h2">6. Saklama Süreleri ve İmha</h2>
        <p className="type-body text-foreground/75 mt-2">
          Veriler, ilgili işleme amacının gerektirdiği süre kadar ve mevzuattaki zorunlu saklama süreleri boyunca
          tutulur. Süre sonunda veriler silinir, yok edilir veya anonim hale getirilir. Log, güvenlik ve muhasebe
          kayıtları için farklı saklama süreleri uygulanabilir.
        </p>
      </section>

      <section>
        <h2 className="type-h2">7. KVKK Kapsamındaki Haklarınız</h2>
        <p className="type-body text-foreground/75 mt-2">
          KVKK m.11 uyarınca; kişisel verinizin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep etme,
          amaca uygun kullanılıp kullanılmadığını öğrenme, düzeltilmesini veya silinmesini isteme, aktarıldığı
          üçüncü kişileri öğrenme, otomatik sistem analizlerine itiraz etme ve zararın giderilmesini talep etme
          haklarına sahipsiniz.
        </p>
      </section>

      <section>
        <h2 className="type-h2">8. Başvuru ve İletişim</h2>
        <p className="type-body text-foreground/75 mt-2">
          KVKK kapsamındaki taleplerinizi kimliğinizi doğrulanabilir şekilde ileterek{" "}
          <a className="text-primary hover:underline" href="mailto:sales@zakrom.io">
            sales@zakrom.io
          </a>{" "}
          adresine gönderebilirsiniz. Başvurular, mevzuatta öngörülen sürelerde sonuçlandırılır.
        </p>
      </section>

      <section>
        <h2 className="type-h2">9. Değişiklikler</h2>
        <p className="type-body text-foreground/75 mt-2">
          Mevzuat, ürün veya iş süreçlerindeki değişikliklere göre bu politika güncellenebilir. Güncel versiyon
          bu sayfada yayımlanır ve yayım tarihi esas alınır.
        </p>
      </section>
    </LegalPageLayout>
  );
}
