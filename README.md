# Pronsoft King — Klasik Türk King Oyunu (Go + Vue 3)

## Mimari
- **Authoritative Backend (`backend-go/`):** Sıfır harici bağımlılıklı saf Go standart kütüphanesi ile geliştirilmiş gerçek zamanlı RFC 6455 WebSocket sunucusu, oda yöneticisi (`room/manager.go`), `REJOIN_ROOM` / 60s bot devralma, usta seviye bot yapay zekası ve kural motoru (`engine/king.go`).
- **Modern Frontend (`frontend-vue/`):** Vue 3 + TypeScript + Vite responsive web arayüzü (Giriş / Lobi / Online Oda & Canlı Sohbet / 4 yönlü King masası / Son Löve / Haklar / Canlı ceza kartı takibi / 4-Renk deste / Rıfkı yeniden dağıtım uyarısı).
- **Legacy Statik Motor (`public/`, `server/`):** Geriye dönük uyumluluk ve mevcut Node.js testleri (`tests/king-engine.test.mjs`) için korunmaktadır.

## Geliştirme & Test
```bash
# Go motor testleri ve derleme
cd backend-go
go test -v ./...
go build -o bin/pronsoft-king-server .

# Vue 3 tip kontrolü ve production build
cd ../frontend-vue
npm install
npm run typecheck
npm run build

# Legacy Node motor testleri
node tests/king-engine.test.mjs
```

## Çalıştırma (Production)
```bash
PORT=4000 STATIC_DIR=/opt/pronsoft-king/frontend-vue/dist /opt/pronsoft-king/bin/pronsoft-king-server
```
- Sağlık kontrolü: `GET /api/health`
- Loglar: `GET /api/logs`
- WebSocket: `ws://<host>/ws`
