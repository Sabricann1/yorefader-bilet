# Yörefader Bilet Rezervasyon Sistemi

`bilet.yorefader.com` için hazırlanmış bilet satış/rezervasyon sistemi.
Netlify Functions + Netlify Blobs kullanır, ek veritabanı gerekmez.

## Netlify Ortam Değişkenleri (Site settings → Environment variables)

| Değişken | Açıklama | Örnek |
|---|---|---|
| `ADMIN_USERNAME` | Tek yönetici kullanıyorsanız kullanıcı adı | `yorefader` |
| `ADMIN_PASSWORD` | Tek yönetici kullanıyorsanız şifresi | *(kendi belirleyeceğiniz güçlü bir şifre)* |
| `ADMIN_ACCOUNTS` | Birden fazla yönetici için JSON liste (ayarlanırsa `ADMIN_USERNAME`/`ADMIN_PASSWORD`'ün yerine geçer; her işlem hangi yöneticinin yaptığıyla birlikte "Kayıtlar" sekmesinde loglanır) | `[{"username":"yorefader","password":"..."},{"username":"sena","password":"..."}]` |
| `ADMIN_SESSION_SECRET` | Oturum imzalama anahtarı (opsiyonel ama önerilir, rastgele uzun bir metin) | `rastgele-uzun-bir-anahtar` |
| `ALT_KAT_PRICE` | Alt kat bilet fiyatı (TL) | `500` |
| `BALKON_PRICE` | Üst kat / balkon bilet fiyatı (TL) | `400` |
| `IBAN_ACCOUNT_NAME` | Havale için alıcı adı | `Yörefader Kültür Sanat Derneği` |
| `IBAN_BANK_NAME` | Banka adı | `Ziraat Bankası` |
| `IBAN_NUMBER` | IBAN numarası | `TR00 0000 0000 0000 0000 0000 00` |

Bu değişkenler girilmeden önce sistem "GÜNCELLENECEK" placeholder değerlerini gösterir.

## Sayfalar

- `/` → Müşteri bilet alma akışı
- `/admin.html` veya `/yonetim` → Yönetim paneli (kullanıcı adı + şifre ile giriş)

## Koltuk Planı

`shared/seats-config.json` dosyası Hezar Dinari Salonu (Kütahya Belediyesi) için
gerçek koltuk düzenini içerir: Alt Kat A-O (390 koltuk) + Üst Kat/Balkon P,R,S,T,U,V,Y
(176 koltuk) = **566 satılabilir koltuk**. Protokol sırası (PRO, 27 koltuk) satışa
dahil edilmemiştir. Planı değiştirmek gerekirse `scripts/generate-seats.js` dosyasını
düzenleyip `node scripts/generate-seats.js` ile yeniden üretin.

## Yerel Test

Backend mantığını (rezervasyon, onay/red, koltuk kilitleme) sahte bir Blobs deposu ile
test etmek için:

```
npm install
node scripts/local-test.js
```

## Mimari Notlar

- Tüm koltuk/talep verisi tek bir Netlify Blobs anahtarında (`state`) tutulur ve
  `onlyIfMatch`/`onlyIfNew` ile iyimser eşzamanlılık kontrolü (optimistic concurrency)
  kullanılarak atomik şekilde güncellenir — iki müşteri aynı anda aynı koltuğu seçerse
  biri kesin reddedilir.
- Fonksiyonlar Netlify Functions **v2** (ESM, `export default async (req) => ...`,
  Web standardı `Request`/`Response`) formatındadır. v1 (`exports.handler`, CommonJS)
  formatında Netlify Blobs'un ortam bilgisi (`siteID`/`token`) bazen otomatik
  enjekte edilmiyor ve `MissingBlobsEnvironmentError` hatası veriyor; v2 formatı bunu
  güvenilir şekilde çözüyor.
- Admin oturumu HMAC ile imzalanmış, 12 saat geçerli bir token ile çalışır (tarayıcıda
  localStorage'da tutulur).
- WhatsApp gönderimi manueldir: admin panelindeki 💬 ikonu `wa.me` linkiyle doğrudan
  sohbet açar, mesaj/bilet gönderimi elle yapılır.
