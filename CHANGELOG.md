# CHANGELOG

## [Faz 15] - 2026-12-30
- **Tam Go Authoritative Backend + Vue 3 Production Göçü:**
  - `backend-go/`: `go.mod`, sıfır harici bağımlılıklı RFC 6455 WebSocket sunucusu (`main.go`), thread-safe oda yöneticisi (`room/manager.go`), `REJOIN_ROOM`, `LEAVE_ROOM`, `CHAT_MESSAGE`, 60sn bot devralma, statik SPA servisi, `/api/health` ve `/api/logs` uçları oluşturuldu.
  - `backend-go/engine/`: Tüm Türk King kuralları (Rıfkı tek ♥A/♥K yeniden dağıtım, Koz çakma sonrası yükseltmeme, koz kırdıktan sonra koz çıkma, elde renk yoksa altına bile koz atma zorunluluğu, Kupa/Rıfkı `heartsBroken`, canlı alınan kart takibi ve usta bot AI) birebir aktarıldı ve kapsamlı Go testleri yazıldı.
  - `frontend-vue/`: `package.json`, `tsconfig.json`, `vite.config.ts`, tip güvenli `kingEngine.ts` ve tam özellikli `App.vue` (Google/Misafir giriş, Lobi, Online oda & sohbet, `REJOIN_ROOM`, Son Löve, Haklar, Rıfkı uyarı modalı, canlı ceza kartı rozetleri, 4-Renk deste) production build hazır hâle getirildi.
  - Canlı sunucu (`LXC 111 / 192.168.0.66`) Go binary + Vue 3 `dist/` yapısına geçirildi.

## [Faz 14] - 2024-06-15
- **Vue 3 + TypeScript + Vite Modern Mobil & PWA Arayüzü**: `frontend-vue/` klasörü altında harici npm paketi eklemeden Vue 3 + TypeScript giriş, lobi ve responsive King masası arayüzü kuruldu.
- **Zümrüt Çuha Masa ve 4-Renk Deste**: `frontend-vue/src/style.css` ile lüks zümrüt çuha masa tasarımı, 4-renk iskambil renk kodlaması ve mobil responsive `@media (max-width: 768px)` uyumu sağlandı.
- **Akıcı Ekran Geçişleri**: `frontend-vue/src/App.vue` ile Google OAuth / Misafir girişi, Tekli AI / Online lobi modları, 13 kartlık el gösterimi ve kontrat seçim modalı tam işlevsel hale getirildi.
- **Test Doğrulaması**: `node --test tests/king-engine.test.mjs` ile tüm çekirdek kural motoru testleri %100 başarıyla doğrulandı.

## [Faz 12] - 2024-06-10
- **Modern Giriş/Lobi Akışı & Google OAuth Hazırlığı**: `public/index.html` ve `public/styles.css` güncellenerek ekran tabanlı modern kimlik doğrulama (`#auth-screen`) ve lobi (`#lobby-screen`) mimarisi kuruldu. Google ile Giriş yap (OAuth simülasyonu) ve Misafir Olarak Oyna ("Tekli Oyna" / "Online") butonları eklendi.
- **Mobil Responsive Zümrüt Çuha Masa Tasarımı**: Mobil cihazlar, tabletler ve masaüstü ekranlar için `#king-table` grid ve flex yerleşimleri optimize edildi; kartlar ve butonlar taşmadan esnek biçimde konumlandırıldı.
- **Dokümantasyon Güncellemeleri**: `README.md`, `CHANGELOG.md` ve `ROADMAP.md` dosyaları güncellendi.
- **Test Doğrulaması**: `node --test tests/king-engine.test.mjs` testleri başarıyla doğrulandı.

## [Faz 11] - 2024-06-07
- **Online Lobi Arayüzü & Çok Oyunculu Senkronizasyon**: `public/index.html` içinde `Online Oyna` butonu ve `#online-modal` ile canlı oda oluşturma, katılma ve oyun başlatma UI eklendi. WebSocket üzerinden gerçek zamanlı oyun durumu senkronizasyonu (`server/` dizinindeki sıfır bağımlılık WebSocket sunucusu) sağlandı. Oda bekleme ekranı, otomatik bot doldurma, odadan ayrılma ve host kontrol butonları (`startOnlineGameAsHost`) entegre edildi.
- **Durum Güncellemeleri**: `STATE_UPDATE` mesajları ile eller, kontratlar ve löve bilgileri tüm katılımcılara anlık iletiliyor.
- **Kullanıcı Deneyimi**: Oda kodu, katılımcı listesi ve host kontrol butonlarıyla tam çevrim içi oyun deneyimi sunuldu.

## [Faz 10] - 2024-06-05
- **Sıfır Bağımlılıklı Node.js WebSocket Sunucusu ve Oda Yöneticisi**: `server/room-manager.mjs` ve `server/index.mjs` sıfırdan (`package.json` değiştirilmeden, `npm install` çalıştırılmadan) saf Node.js yerleşik modülleri (`node:http`, `node:fs`, `node:path`, `node:crypto`) ve RFC 6455 WebSocket protokolü ile implemente edildi.
- `KingEngine` entegrasyonu ile 4 kişilik oda yönetimi (`createRoom`, `joinRoom`, `leaveRoom`, `startRoomWithBots`, `handlePlayCard`, `handleSelectContract`), otomatik bot hamle zamanlayıcıları ve diğer oyuncuların ellerini gizleyen (`cardCount` gönderen) `getMaskedState` güvenlik mekanizması kuruldu.
- Statik dosya sunucusu ile public/ dosyaları kusursuz servis edilirken /ws upgrade isteği ile `STATE_UPDATE` mesaj yayını sağlandı.
- Tüm birim testleri başarıyla geçti.

## [Faz 9] - 2024-06-03
- **Masa Düzeni & 4 Yönlü Löve Konumlandırma**: `#king-table` üzerinde CSS Grid tabanlı bot koltukları (`Bot Kuzey`, `Bot Batı`, `Bot Doğu`) ve güneyde kullanıcı (`Siz`) yerleşimi kesinleştirildi.
- `#trick-area` üzerinde oynanan kartların 4 ayrı yöne (`north`, `south`, `west`, `east`) tam hizalı ve animasyonlu transformasyonlarla konumlandırılması geliştirildi.
- Dokümantasyon (`README.md`, `CHANGELOG.md`, `ROADMAP.md`) güncellendi.
- Tüm birim testleri başarıyla geçti.

## [Faz 6] - 2024-05-28
- Oynanabilir Kart Dağıtımı, El Görünürlüklü Kontrat Seçimi ve Canlı Löve Döngüsü tamamlandı.
- `public/index.html`, `public/styles.css` ve `public/app.js` dosyaları sıfır stub kuralına uygun olarak eksiksiz şekilde güncellendi.
- Otomatik oyun başlatma (`startNewGame(20)`), kontrat seçimi (`selectContract`), insan ve bot hamleleri, legal/illegal kart stilleri, ipucu sistemi ve ses efektleri tam entegre çalışır hale getirildi.
- Tüm Node birim testleri başarıyla geçti.

## [Faz 5] - 2024-05-25
- Tam King Oyun Motoru, 52 kart dağıtımı, kota ve kural doğrulaması tamamlandı.
- `tests/king-engine.test.mjs` testleri genişletilerek tüm birim testleri başarıyla çalıştırıldı.
- README.md, CHANGELOG.md ve ROADMAP.md dokümantasyonları güncellendi.

## [Faz 4] - 2024-05-22
- Akıllı Hamle İpucu Sistemi (`getSmartHint`) implemente edildi.
- Rıfkı ve Son İki kontratları için kural motoru güncellendi.
- Uçtan uca testler `tests/king-engine.test.mjs` dosyasına eklendi.
- Modallar (Puan Tablosu, Nasıl Oynanır, Yeni Oyun) UI entegrasyonu tamamlandı.

## [Faz 3] - 2024-05-20
- Canlı oyun döngüsü ve bot hamleleri eklendi.
- Web Audio API ile kart sesleri entegre edildi.

## [Faz 2] - 2024-05-18
- Lüks zümrüt çuha masa tasarımı.
- Kontrat seçim modalı.
