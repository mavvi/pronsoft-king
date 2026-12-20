# Pronsoft King

Klasik Türk King iskambil kağıdı oyunu. 4 oyuncu (1 İnsan + 3 Bot) ile oynanan, 20 el (Tam Oyun) veya 8 el (Hızlı Oyun) seçenekli, zümrüt çuha masa tasarımlı web uygulaması.

## Özellikler
- 52 kartlık deste.
- 6 farklı ceza kontratı: El Almaz, Kupa Almaz, Erkek Almaz, Kız Almaz, Rıfkı, Son İki.
- 4 farklı koz kontratı: Maça, Kupa, Karo, Sinek.
- Katı kural motoru: Üste çıkma, koz çakma, renk takibi.
- Akıllı botlar.
- %100 Türkçe arayüz.

## Kurulum
Bu proje saf HTML5, CSS3 ve Vanilla ES6 JavaScript kullanır. Harici bağımlılık gerektirmez.
`public/` klasörünü bir web sunucusu ile servis etmeniz yeterlidir.

## Test
`node --test tests/king-engine.test.mjs` komutu ile çekirdek motor testlerini çalıştırabilirsiniz.

## Faz 1: Çekirdek King Kuralları, Deste & Bot Motoru

52 kartlık deste, 4 oyuncuya 13 kart dağıtımı, 6 Ceza + Koz kontrat kural motoru, getLegalMoves zorunlu renk/üste çıkma/Rıfkı kuralları, akıllı bot hamle/kontrat seçimi, Node birim testleri ve temel #king-table HTML/CSS kabuğu.
- Durum: tamamlandı
