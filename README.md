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
- **Masa Düzeni & 4 Yönlü Löve Konumlandırma (Faz 9):** CSS Grid tabanlı Kuzey, Batı, Doğu bot koltukları ve `#trick-area` üzerinde oynanan kartların 4 ayrı yöne (`north`, `south`, `west`, `east`) tam hizalı ve animasyonlu transformasyonlarla yerleşimi.

## Faz 9 Tamamlama & Doğrulama
- Masa düzeni, bot koltukları (`Bot Kuzey`, `Bot Batı`, `Bot Doğu`) ve 4 yönlü löve kart konumlandırması `#king-table` içinde kusursuzlaştırıldı.
- `README.md`, `CHANGELOG.md` ve `ROADMAP.md` güncellendi.
- Tüm birim testleri başarıyla geçmektedir.

## Kurulum & Çalıştırma
Harici bağımlılık veya `package.json` gerektirmez. `public/index.html` dosyasını herhangi bir modern web tarayıcısında açmanız yeterlidir.

### Testleri Çalıştırma
```bash
node --test tests/king-engine.test.mjs
```

## Faz 9: Masa Düzeni, Bot Koltukları & 4 Yönlü Löve Kart Konumlandırması

Bot Kuzey üst ortada, Bot Batı sol ortada, Bot Doğu sağ ortada; masaya atılan 4 kartın (north/west/east/south) çakışmadan ve taşmadan kendi yönlerinde görünmesi.
- Durum: tamamlandı
