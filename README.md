
## Faz 12 — Modern Giriş/Lobi Akışı, Google OAuth Hazırlığı & Mobil Responsive Tasarım — tamamlandı

- **Modern Kimlik Doğrulama Ekranı (`#auth-screen`):** Oyuncu adı girişi, Google ile Giriş Yap (OAuth hazırlık simülasyonu) ve Misafir Olarak Oyna ("Tekli Oyna" / "Online") butonları.
- **Şık Lobi Arayüzü (`#lobby-screen`):** Oyuncu profili, seviye göstergesi, Çıkış Yap butonu, "🤖 Tekli Oyna (Tam Oyun / Hızlı Oyun)" ve "🌐 Online Çok Oyunculu (Oda Kur / Katıl)" mod kartları.
- **Mobil Responsive Uyum:** Akıllı telefon, tablet ve masaüstü ekranlarında `#king-table`, `#auth-screen`, `#lobby-screen` ve tüm modal pencerelerin taşmadan esnek grid/flex yerleşimi.
- **Kesintisiz Oyun Geçişi:** Lobi ekranından doğrudan tekli oyun moduna veya online odaya geçiş, akıcı ekran yönetim fonksiyonları (`showScreen`).
- **Dokümantasyon:** README.md, CHANGELOG.md ve ROADMAP.md dosyaları Faz 12 ile güncellendi.
- **Test Doğrulaması:** `node --test tests/king-engine.test.mjs` komutu ile tüm çekirdek kural motoru testleri %100 başarıyla doğrulandı.
