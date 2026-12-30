# PROJECT_RULES.md
- Tüm kullanıcı arayüzü metinleri, butonlar, kontrat isimleri, bildirimler ve kural açıklamaları %100 Türkçe olmalı.
- Production mimarisi: Authoritative Go backend (`backend-go/`, sıfır harici Go bağımlılığı) + Vue 3/TypeScript/Vite frontend (`frontend-vue/`).
- Legacy statik yapı (`public/`, `server/`, `tests/king-engine.test.mjs`) kök dizinde `package.json` olmadan korunur ve kural değişiklikleri her iki motorla senkronize tutulur.
- `public/index.html` içinde `king-engine.js` her zaman `app.js` dosyasından önce yüklenmeli.
- Tarayıcı konsolunda sıfır hata (0 console/runtime error) olmalı.
- `main` dalına doğrudan yazma veya push yasaktır; tüm geliştirme `agent/*` dallarında yapılır ve `main` değişiklikleri Yönetici/İnsan Onayına (HITL) tabidir.
