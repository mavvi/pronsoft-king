
## Faz 11 — Online Lobi Arayüzü, Canlı Oda Bağlantısı & Çok Oyunculu Senkronizasyon — tamamlandı

- **Online Oyna** butonu `#online-play-btn` ile oyunculara canlı çoklu oyuncu odaları oluşturma ve katılma imkanı sağlandı.
- **Oda Oluşturma & Katılma:** Kullanıcı adı girerek yeni oda kurabilir, ya da mevcut oda kodu ile odaya katılabilir.
- **Canlı Oda Arayüzü:** Oda kodu, katılımcı listesi, host kontrol butonları ve oyun başlatma mantığı (`startOnlineGameAsHost`) içeren modal.
- **WebSocket Entegrasyonu:** Sunucu tarafı `server/` dizinindeki sıfır bağımlılık WebSocket altyapısı ile gerçek zamanlı oyun durumu senkronizasyonu sağlanıyor.
- **Durum Güncellemeleri:** Bağlantı kurulduğunda `STATE_UPDATE` mesajları ile eller, kontratlar ve löve bilgileri tüm katılımcılara anlık iletiliyor.
- **Kullanıcı Deneyimi:** Oda bekleme ekranı, otomatik bot doldurma, odadan ayrılma ve kapatma kontrolleri.

Bu faz, çok oyunculu deneyimi tam anlamıyla hayata geçirerek `#king-table` içinde aynı oyun mantığını çevrim içi olarak sunar.
