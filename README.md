# Pronsoft King

Klasik Türk King iskambil kağıdı oyunu. 4 oyuncu (1 İnsan + 3 Bot) ile oynanan, 20 el (Tam Oyun) veya 8 el (Hızlı Oyun) seçenekli, lüks zümrüt çuha masa tasarımlı web uygulaması.

## Özellikler
- 52 kartlık deste.
- 6 farklı ceza kontratı: El Almaz, Kupa Almaz, Erkek Almaz, Kız Almaz, Rıfkı, Son İki.
- 4 farklı koz kontratı: Maça, Kupa, Karo, Sinek.
- Katı kural motoru: Üste çıkma, koz çakma, renk takibi.
- Akıllı botlar (Batı, Kuzey, Doğu).
- %100 Türkçe arayüz.
- Lüks zümrüt çuha masa tasarımı.
- İnteraktif Kontrat Seçim Modalı, Puan Tablosu, Nasıl Oynanır rehberi ve Yeni Oyun döngüsü.
- Web Audio API ile kart ses efektleri.

## Kurulum
Bu proje saf HTML5, CSS3 ve Vanilla ES6 JavaScript kullanır. Harici bağımlılık gerektirmez.
`public/` klasörünü bir web sunucusu ile servis etmeniz yeterlidir.

## Test
`node --test tests/king-engine.test.mjs` komutu ile çekirdek motor testlerini çalıştırabilirsiniz.

## Fazlar
- **Faz 1**: Çekirdek King Kuralları, Deste & Bot Motoru (Tamamlandı)
- **Faz 2**: Lüks Masa Tasarımı, İskambil Kartları & Kontrat Seçim Ekranı (Tamamlandı)
- **Faz 3**: Canlı Oyun Döngüsü, Bot Hamleleri, Puan Tablosu & Kurallar Rehberi (Tamamlandı)
