# Admin ve Super Admin Paneli Inceleme Raporu

Tarih: 2026-03-18

## Yonetici Ozeti

Admin ve super admin tarafinda en buyuk sorun, rol modelinin fiilen tek bir `SUPER_ADMIN` rolune dusurulmus olmasi. Kod tabani hala "admin paneli" varmis gibi konusuyor, fakat hem UI hem API hem de seed script'leri normal admin kavramini ortadan kaldirmis. Bu nedenle "admin paneli bozulmus" hissi teknik olarak dogru: normal admin hesabi acma, normal admine yetki verme ve admin/super-admin ayrimi su an tutarli degil.

Guvenlik tarafinda en ciddi bulgular, yuksek yetkili hesap olusturma script'lerinde tahmin edilebilir sifreler bulunmasi, super admin icin zorunlu 2FA'nin olmamasi ve admin API'lerinde CSRF korumasinin olmamasi. Ayrica impersonation akisi oturuma yeterince bagli degil ve webhook replay ozelligi gercek replay yapmiyor; yalnizca kaydi "islenmis" gibi isaretliyor.

Kod tabaninin tamami guvensiz degil. Inceledigim admin koruma zinciri, proxy ve server-side `requireAdmin()` kontrolleri sayesinde paneller herkese acilmiyor. Ayrica hizli smoke test script'i ve birim testler calisiyor. Ancak mevcut tasarim, kirilmaya ve operasyonel hataya acik.

## Inceleme Kapsami

- `src/app/admin/**`
- `src/app/api/admin/**`
- `src/lib/auth/**`
- `src/lib/admin/**`
- `scripts/create-no2fa-admin.ts`
- `scripts/create-admin-user.ts`
- `scripts/seed-team-accounts.ts`
- `prisma/schema.prisma`
- `prisma/migrations/20260303000000_add_admin_role_system/migration.sql`

## Calistirilan Dogrulamalar

- `npm exec jest -- --runInBand tests/unit/admin-user-management.test.ts` -> gecti
- `npm exec tsx scripts/test-admin.ts` -> gecti
- Veritabani enum kontrolu (`UserRole`) -> calisan DB'de yalnizca `USER`, `SUPER_ADMIN` goruldu

Not: Calisan veritabani ile migration dosyalari tam uyumlu degil. Bu nedenle "mevcut ortam calisiyor" sonucu, "yeni ortama temiz kurulum sorunsuz olur" anlami tasimiyor.

## Bulgular

### ADM-001 - Yuksek - Admin ve super admin ayrimi fiilen kaldirilmis

Etki: Normal admin hesabi mantigi kayboldugu icin admin paneline erisim, rol atama ve operasyon akislari yalnizca `SUPER_ADMIN` etrafinda calisiyor; bu da admin panelini islevsel olarak bozuyor.

Kanit:

- `prisma/schema.prisma:323-325` yalnizca `USER` ve `SUPER_ADMIN` rollerini tanimliyor.
- `src/lib/auth/admin-guard.ts:43` varsayilan minimum rolu `SUPER_ADMIN` yapmis.
- `src/app/admin/layout.tsx:31-32` `SUPER_ADMIN` olmayan herkesi `notFound()` ile disari atiyor.
- `src/lib/admin/constants.ts:19` panelde secilebilir rol listesini sadece `USER`, `SUPER_ADMIN` olarak sinirliyor.
- `scripts/seed-team-accounts.ts:15-24` eski admin hesaplarini bilerek `USER` olarak seed ediyor.
- `scripts/create-admin-user.ts:21` "admin user" isimli script kullaniciyi yine `USER` rolunde olusturuyor.
- `prisma/migrations/20260303000000_add_admin_role_system/migration.sql:2` ise hala `SUPPORT`, `ADMIN`, `SUPER_ADMIN` enum'unu olusturuyor.

Neden onemli:

- "Admin paneli" ile "super admin paneli" ayni yere yigilmis.
- Normal admin hesabinin erisim modeli kalmamis.
- Kod, dokuman ve migration birbirini farkli seyler soyluyor.
- Temiz deploy edilen yeni bir ortam migration gecmisine gore farkli rol enum'u ile acilabilir.

Onerilen duzeltme:

- Acik bir rol/capability modeli tasarlayin: `SUPPORT`, `ADMIN`, `SUPER_ADMIN`.
- `requireAdmin()` varsayilanini capability tabanli hale getirin; rol isimlerine sert baglamayin.
- UI'da "admin" ve "super admin" ekranlarini ya gercekten ayirin ya da urun dilini "Super Admin Paneli" olarak netlestirin.
- Prisma schema, migration ve dokumani ayni gercege hizalayin.

### ADM-002 - Yuksek - Yetkili hesap bootstrap script'lerinde tahmin edilebilir sifre ve 2FA kapatma var

Etki: Bu script'lerden biri yanlislikla staging/production DB'sinde calistirilirsa bilinen sifreli, 2FA'siz yuksek yetkili hesaplar uretilir.

Kanit:

- `scripts/create-no2fa-admin.ts:7-18` sabit e-posta ve sabit sifre ile `SUPER_ADMIN` hesap olusturuyor; tum 2FA bayraklari kapali.
- `scripts/create-no2fa-admin.ts:32-36` sifreyi konsola yaziyor.
- `scripts/seed-team-accounts.ts:13` varsayilan sifre fallback'i `ChangeMe123!`.
- `scripts/seed-team-accounts.ts:37-39` ve `54-56` ekip hesaplari icin 2FA'yi kapatiyor.
- `scripts/seed-team-accounts.ts:73-75` tum hesaplarin sifresini konsola basiyor.
- `scripts/create-admin-user.ts:8` sabit sifre `Admin123!` kullaniyor.

Neden onemli:

- Ayricalikli hesap yaratimi operasyon script'ine baglanmis.
- Guvenlik, deploy disiplini bozuldugunda cok hizli dusuyor.
- Console/log ciktisi CI veya sunucu loglarinda kalabilir.

Onerilen duzeltme:

- Bu script'leri silin veya en azindan production'da calismayi reddeden koruma ekleyin.
- Sabit sifre yerine tek seferlik random davet/token akisi kullanin.
- Super admin ve ekip hesaplarinda zorunlu TOTP zorlayin.
- Bu script'lerde sifre basmayin; bir kerelik secret store veya out-of-band teslimat kullanin.

### ADM-003 - Yuksek - Admin API'lerinde CSRF / Origin korumasi yok

Etki: Yuksek yetkili, cookie tabanli mutasyon endpoint'leri Origin/Referer veya CSRF token kontrolu yapmadigi icin tarayici davranisina bagli olarak CSRF'ye acik kalabilir.

Temsilci kanit:

- `src/app/api/admin/users/[id]/credits/route.ts:11-16` yetkili kullanicidan gelen body'yi okuyup dogrudan kredi degistiriyor.
- `src/app/api/admin/users/[id]/ban/route.ts:11-18` body alip kullanici yasaklama yapiyor.
- `src/app/api/admin/users/[id]/impersonate/route.ts:11-40` POST ile impersonation cookie'si set ediyor.
- `src/app/api/admin/impersonate/stop/route.ts:6-42` POST ile cookie temizleyip redirect ediyor.
- Bu endpoint'lerin hicbirinde `Origin`, `Referer`, CSRF token veya custom anti-CSRF header kontrolu yok.

Not:

- Auth.js cookie varsayilanlari bazi tarayicilarda kismi koruma saglayabilir.
- Bu yine de yeterli degil; ozellikle ayricalikli admin mutasyonlari icin explicit koruma gerekir.

Onerilen duzeltme:

- Tum `/api/admin/**` mutasyonlarina merkezi CSRF middleware'i ekleyin.
- En azindan strict same-origin `Origin` kontrolu uygulayin.
- Kritik aksiyonlar icin tekrar sifre/TOTP dogrulamasi ekleyin.

### ADM-004 - Orta - Impersonation oturumu mevcut admin session'ina bagli degil

Etki: Stale impersonation cookie'si ayni tarayicida daha sonra acilan farkli oturumlari etkileyebilir; bu durum session confusion ve veri sizintisi riskidir.

Kanit:

- `src/auth.ts:184-209` impersonation cookie'si varsa, `impersonatedBy` ile mevcut session kullanicisi arasinda eslesme kurmadan `session.user` hedef kullanici ile degistiriliyor.
- `src/app/api/admin/users/[id]/impersonate/route.ts:27-40` cookie set ederken token'i mevcut auth session fingerprint'i ile baglamiyor.
- `src/app/api/admin/impersonate/stop/route.ts:6-42` stop endpoint'i icin ek auth kontrolu yok; sadece cookie okunup temizleniyor.

Pratik risk:

- Super admin logout olsa bile cookie suresi dolana kadar ayni browser context'te bekleyebilir.
- Daha sonra ayni browser'da acilan farkli session beklenmedik sekilde impersonation etkisine girebilir.

Onerilen duzeltme:

- Impersonation token'ina mevcut admin `token.id`, `token.role`, `jwtValidFrom` ve tercihen session nonce baglayin.
- Session callback'te `token.id === impPayload.impersonatedBy` ve `token.role === "SUPER_ADMIN"` dogrulayin.
- Logout ve rol degisimlerinde impersonation cookie'sini zorla temizleyin.

### ADM-005 - Orta - Webhook replay ozelligi gercek replay degil

Etki: Operasyon ekibi "Stripe webhook replay" yaptigini zannediyor, fakat gercekte olay tekrar islenmiyor; yalnizca kayit `processedAt` set edilip `lastError` temizleniyor. Bu, sessiz veri tutarsizligina yol acabilir.

Kanit:

- `src/app/api/admin/webhooks/[id]/replay/route.ts:20-23` yorum satiri gercek replay yerine simulasyon yapildigini acikca soyluyor.
- `src/app/api/admin/webhooks/[id]/replay/route.ts:24-44` sadece DB kaydini guncelliyor ve audit log yaziyor.

Onerilen duzeltme:

- Replay, gercek webhook isleme fonksiyonunu tekrar cagirmali.
- Replay sonucu ayri bir "replayAttempts" kaydinda tutulmali.
- Islem basarili olmadan `processedAt`/`lastError` temizlenmemeli.

### ADM-006 - Orta - Cache paneli prod ortaminda kendini yavaslatabilir veya yanlis cache silebilir

Etki: Buyuk Redis keyspace'lerinde admin paneli bloklanabilir; evict akisi substring ile ilgisiz key'leri de silebilir.

Kanit:

- `src/app/api/admin/cache/route.ts:14-18` `redis.keys(pattern)` kullaniyor; yorum satiri bunun bloklayici oldugunu kabul ediyor.
- `src/app/api/admin/cache/evict/route.ts:29-33` `queryKey.substring(0, 20)` ile wildcard arama yapip toplu silme deniyor.

Onerilen duzeltme:

- `KEYS` yerine `SCAN` + cursor tabanli sayfalama kullanin.
- Cache anahtarlarini namespace edin.
- Eviction'i exact key veya server-side map ile yapin; substring wildcard ile degil.

### ADM-007 - Dusuk - Kullanici detay ekraninda UI yetkisi server rolune bagli degil

Etki: Role tabanli UI davranisi ile backend yetkisi ayrisiyor; ileride `ADMIN` rolunu geri getirirseniz kullanici detay sayfasi yine herkese yazma aksiyonu gosterecek.

Kanit:

- `src/app/admin/users/[id]/UserDetailClient.tsx:47` `const isWriteAllowed = true;`
- Ayni komponent, ban, kredi, tier ve API key iptali butonlarini bu degere gore gosteriyor.

Onerilen duzeltme:

- `adminRole` prop'unu gercek capability matrix ile kullanin.
- Frontend gating'i UX amacli koruyun ama backend ile ayni policy'yi izletin.

### ADM-008 - Dusuk - Kritik admin akislari icin otomatik test kapsamı zayif

Etki: Impersonation, webhook replay, role ayrimi ve admin mutasyonlari tekrar kolayca bozulabilir.

Kanit:

- `tests/unit/admin-user-management.test.ts` yalnizca `parseAdminCreateUserInput()` fonksiyonunu test ediyor.
- `git grep` sonucunda `ADMIN_WEBHOOK_REPLAY` icin test bulunmadi.
- Impersonation ile ilgili route-level veya integration test bulunmadi.
- `scripts/test-admin.ts` daha cok smoke test; davranissal/guvenlik regression testi degil.

Onerilen duzeltme:

- `/api/admin/users/*`, impersonation ve webhook replay icin integration test ekleyin.
- CSRF/Origin dogrulamasi geldikten sonra negatif testler yazin.
- Rol matrisini tablolu unit test ile sabitleyin.

## Admin Paneli Nasil Gelistirilebilir?

1. Rol yerine capability modeli kullanin.
Yetkiyi `canViewUsers`, `canBanUsers`, `canReplayWebhooks`, `canImpersonate`, `canManageInfra` gibi parcalara ayirin.

2. Yikici aksiyonlarda step-up auth ekleyin.
Ban, kredi degisimi, webhook replay, impersonation ve rol degisiminde yeniden sifre veya TOTP isteyin.

3. Audit log'u gercek operasyon araci haline getirin.
Filtre, diff, actor-target iliskisi, request id, export ve immutable retention ekleyin.

4. Admin UI ve API'yi ayni policy kaynagindan beslendirin.
Frontend `adminRole`/capability map kullanmali; backend de ayni map ile dogrulamali.

5. Webhook, queue ve cache ekranlarini "gozlemleme" ve "mutasyon" olarak ayirin.
Salt okunur operator rolu ile destructive super admin aksiyonlarini ayni ekranda karistirmayin.

6. Bootstrap script'lerini urunden cikarin.
Yerine davet, ilk giriste sifre kurma ve zorunlu TOTP onboarding akisi koyun.

7. Admin tarafina guvenlik gorunurlugu ekleyin.
Aktif session listesi, zorla logout, son yetki degisiklikleri, riskli login alarmlari ve impersonation gecmisi gosterin.

8. Rate limit ve anti-automation metriklerini panelde gosterein.
Ozellikle login, 2FA, admin mutasyonlari ve webhook replay denemeleri icin.

## Eksik Yonler

- Gercek bir `ADMIN` ile `SUPER_ADMIN` ayrimi yok.
- Super admin'e zorunlu 2FA yok.
- Kritik admin aksiyonlarinda step-up auth yok.
- CSRF/origin savunmasi yok.
- Webhook replay gercek degil.
- Cache paneli buyuk ortamlara uygun degil.
- Kullanici detay ekraninda capability temelli UI yok.
- Admin akislari icin otomatik test kapsami yetersiz.
- Seed/bootstrap stratejisi guvenli degil.
- Dokuman, migration ve runtime modeli tamamen hizali degil.

## Oncelikli Aksiyon Plani

1. Privileged bootstrap script'lerini kaldirin veya kilitleyin.
2. Admin mutasyonlarina CSRF + strict Origin korumasi ekleyin.
3. Super admin icin zorunlu TOTP uygulayin.
4. Rol/capability modelini tekrar tasarlayip admin/super-admin ayrimini netlestirin.
5. Impersonation token'ini mevcut auth session'ina baglayin.
6. Webhook replay'i gercek isleme hattina baglayin.
7. Admin route'lari icin integration test paketi yazin.
