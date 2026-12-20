# PROJECT_RULES.md
- Tüm kullanıcı arayüzü metinleri, butonlar, kontrat isimleri, bildirimler ve kural açıklamaları %100 Türkçe olmalı.
- Harici npm paketi veya `package.json` oluşturma; saf statik HTML5 + CSS3 + Vanilla ES6 JS kullan.
- Kodları modüler tut: `public/index.html`, `public/styles.css`, `public/king-engine.js`, `public/app.js`, `tests/king-engine.test.mjs`.
- `public/index.html` içinde `king-engine.js` her zaman `app.js` dosyasından önce yüklenmeli.
- Tarayıcı konsolunda sıfır hata (0 console/runtime error) olmalı.
- `main` dalına doğrudan yazma veya push yasaktır; tüm geliştirme `agent/*` dallarında yapılır ve `main` değişiklikleri Yönetici/İnsan Onayına (HITL) tabidir.