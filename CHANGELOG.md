# CHANGELOG

## [0.1.0] - 2024-05-22
- Proje başlatıldı.
- Çekirdek King kuralları ve motoru (`king-engine.js`) oluşturuldu.
- Temel arayüz (`index.html`, `styles.css`) tasarlandı.
- Unit test altyapısı (`tests/king-engine.test.mjs`) kuruldu.

## Faz 1: Çekirdek King Kuralları, Deste & Bot Motoru (2026-12-20)
- 52 kartlık deste, 4 oyuncuya 13 kart dağıtımı, 6 Ceza + Koz kontrat kural motoru, getLegalMoves zorunlu renk/üste çıkma/Rıfkı kuralları, akıllı bot hamle/kontrat seçimi, Node birim testleri ve temel #king-table HTML/CSS kabuğu.
- Faz tamamlandı.

## Faz 2: Lüks Masa Tasarımı, İskambil Kartları & Kontrat Seçim Ekranı (2026-12-21)
- Lüks zümrüt çuha masa (`#king-table`) tasarımı tamamlandı.
- Kontrat seçim modalı ve tüm kontrat butonları (El Almaz, Kupa Almaz, Erkek Almaz, Kız Almaz, Rıfkı, Son İki, Koz) entegre edildi.
- UI kontrolcüsü (`app.js`) ve kart render mekanizması güncellendi.
- Faz tamamlandı.

## Faz 3: Canlı Oyun Döngüsü, Bot Hamleleri, Puan Tablosu & Kurallar Rehberi (2026-12-22)
- Canlı löve döngüsü ve bot hamleleri (450ms gecikmeli) entegre edildi.
- Puan Tablosu Modalı, Nasıl Oynanır rehberi ve Yeni Oyun döngüsü eklendi.
- Web Audio API ile kart ses efektleri eklendi.
- Faz tamamlandı.
