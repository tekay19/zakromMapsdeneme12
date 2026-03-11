export function resolveFailureLabel(code: string | undefined): string {
  switch ((code || "").toUpperCase()) {
    case "DNS_ERROR":
      return "Alan adı erişilemedi, e-posta çıkarılamadı";
    case "NETWORK_TIMEOUT":
      return "Zaman Aşımı";
    case "ROBOTS_DENIED":
      return "Robots.txt Engeli";
    case "HTTP_4XX":
      return "Sayfa Bulunamadı (4xx)";
    case "HTTP_5XX":
      return "Sunucu Hatası (5xx)";
    case "SERVICE_UNAVAILABLE":
      return "Servis Kullanılamıyor";
    case "INVALID_URL":
      return "Geçersiz URL";
    case "NO_WEBSITE":
      return "Web Sitesi Yok";
    case "NO_VALID_EMAIL":
      return "Geçerli E-posta Bulunamadı";
    case "SSRF_BLOCKED":
      return "Güvenlik Engeli (SSRF)";
    default:
      return "Kazıma Başarısız";
  }
}
