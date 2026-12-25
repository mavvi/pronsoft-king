# Pronsoft King — Klasik Türk King Kağıt Oyunu

## Hakkında
Pronsoft King, 4 oyunculu (1 İnsan + 3 Bot) klasik Türk King oyununun modern, lüks zümrüt çuha masalı, saf Vanilla ES6 JavaScript ve harici bağımlılıksız web uygulamasıdır.

## Mimari & Teknolojiler
- **Modüler Statik Yapı:** `public/index.html`, `public/styles.css`, `public/king-engine.js`, `public/app.js`
- **Kural Motoru:** `window.KingEngine` / `globalThis.KingEngine` global modül mimarisiyle %100 Türkçe 20 el (Tam Oyun) ve 8 el (Hızlı Oyun) King kuralları, kota takibi, renk takibi, koz ve Rıfkı kuralları.
- **Test Altyapısı:** Node.js yerleşik test runner (`node --test tests/king-engine.test.mjs`).

## Özellikler
- **Tam Kurallar:** 20 el (12 Ceza + 8 Koz) veya 8 el (4 Ceza + 4 Koz) hızlı oyun modu.
- **Zengin Kontratlar:** El Almaz, Kupa Almaz, Erkek Almaz, Kız Almaz, Rıfkı, Son İki, Koz (♠, ♥, ♦, ♣).
- **Akıllı Botlar:** Zorlu ve kurallara tam uyumlu bot hamleleri (~450ms zamanlama).
- **İpucu Sistemi:** Stratejik hamle önerileri ve kural ihlali uyarıları.
- **Lüks Zümrüt Çuha Masa:** Altın vurgular, gerçekçi ♠♥♦♣ iskambil kartları, modallar (Puan Tablosu, Nasıl Oynanır, Yeni Oyun) ve Web Audio API ses efektleri.

## Faz 6 Tamamlama & Doğrulama
- Oynanabilir Kart Dağıtımı, El Görünürlüklü Kontrat Seçimi ve Canlı Löve Döngüsü eksiksiz olarak kuruldu.
- `public/index.html`, `public/styles.css` ve `public/app.js` dosyalarında sıfır stub kuralına uyularak tüm kullanıcı etkileşimleri, animasyonlar, sesler ve kural doğrulamaları bağlandı.
- Tüm birim testleri başarıyla geçmektedir.

## Kurulum & Çalıştırma
Harici bağımlılık veya `package.json` gerektirmez. `public/index.html` dosyasını herhangi bir modern web tarayıcısında açmanız yeterlidir.

### Testleri Çalıştırma
```bash
node --test tests/king-engine.test.mjs
```

## Faz 5: Tam King Oyun Motoru, 52 Kart Dağıtımı, Kota ve Kural Doğrulaması

Sıfır stub ile tam çalışan KingEngine (createInitialGameState, startNewDeal, getAvailableContracts, recommendContract, chooseBotContract, applyContract, getLegalMoves, explainIllegalMove, playCard, chooseBotCard, getSmartHint) ve Node birim testleri.
- Durum: tamamlandı
