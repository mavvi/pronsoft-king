# Pronsoft King — Klasik Türk King Kağıt Oyunu — ROADMAP

## Faz 1 — Çekirdek King Kuralları, Deste & Bot Motoru — tamamlandı

52 kartlık deste, 4 oyuncuya 13 kart dağıtımı, 6 Ceza + Koz kontrat kural motoru, getLegalMoves zorunlu renk/üste çıkma/Rıfkı kuralları, akıllı bot hamle/kontrat seçimi, Node birim testleri ve temel #king-table HTML/CSS kabuğu.

## Faz 2 — Lüks Masa Tasarımı, İskambil Kartları & Kontrat Seçim Ekranı — tamamlandı

Zümrüt çuha masa, 4 oyuncu koltuğu (Siz, Bot Batı, Bot Kuzey, Bot Doğu), ortada 4 yönlü löve alanı, gerçekçi ♠♥♦♣ iskambil kartları ve 6 Ceza + 4 Koz kontrat seçim modalı.

## Faz 3 — Canlı Oyun Döngüsü, Bot Hamleleri, Puan Tablosu & Kurallar Rehberi — tamamlandı

Tam oynanabilir el döngüsü, botların sırayla kart atması, löve toplama, el sonu özeti, 20 el Puan Tablosu modalı, Nasıl Oynanır rehberi, Yeni Oyun ve Web Audio ses efektleri.

## Faz 4 — Akıllı Hamle İpucu Sistemi, Uçtan Uca Doğrulama & Dokümantasyon — tamamlandı

İpucu butonu (en iyi hamleyi vurgulama ve kısa Türkçe gerekçe), kapsamlı birim testleri ve README/CHANGELOG/ROADMAP dokümantasyonu.

## Faz 5 — Tam King Oyun Motoru, 52 Kart Dağıtımı, Kota ve Kural Doğrulaması — tamamlandı

Sıfır stub ile tam çalışan KingEngine (createInitialGameState, startNewDeal, getAvailableContracts, recommendContract, chooseBotContract, applyContract, getLegalMoves, explainIllegalMove, playCard, chooseBotCard, getSmartHint) ve Node birim testleri.

## Faz 9 — Masa Düzeni, Bot Koltukları & 4 Yönlü Löve Kart Konumlandırması — tamamlandı

Bot Kuzey üst ortada, Bot Batı sol ortada, Bot Doğu sağ ortada; masaya atılan 4 kartın (north/west/east/south) çakışmadan ve taşmadan kendi yönlerinde görünmesi.

## Faz 11 — Online Lobi Arayüzü, Canlı Oda Bağlantısı & Çok Oyunculu Senkronizasyon — tamamlandı

Üst menüde Online Oyna butonu, Oda Kur / Oda Kodu ile Katıl modalı, koltuk ve hazır durumu, WebSocket istemci senkronizasyonu.

## Faz 12 — Modern Giriş/Lobi Akışı, Google OAuth Hazırlığı & Mobil Responsive Tasarım — tamamlandı

Doğrudan masa yerine Google ile Giriş / Misafir Girişi ekranı, Tekli (AI) veya Online Çok Oyunculu mod seçimi, Oda/Masa Lobisi ve cep telefonu uyumlu responsive tasarım.

## Faz 15 — Go Authoritative Backend + Vue 3 Production Göçü — tamamlandı

Sıfır harici bağımlılıklı Go WebSocket sunucusu (`backend-go/`), thread-safe oda yönetimi (`REJOIN_ROOM`, sohbet, 60sn bot devralma), tam Türk King kural motoru (Rıfkı yeniden dağıtım, Koz çakma/yükseltme kuralları, Kupa kırılma, canlı kart takibi), Vue 3 + TypeScript + Vite arayüzü (`frontend-vue/`) ve canlı sunucu geçişi.
