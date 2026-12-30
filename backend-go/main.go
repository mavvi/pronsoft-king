package main

import (
	"bufio"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"pronsoft-king/backend-go/auth"
	"pronsoft-king/backend-go/engine"
	"pronsoft-king/backend-go/league"
	"pronsoft-king/backend-go/room"
)

type logEntry struct {
	Time    string `json:"time"`
	Level   string `json:"level"`
	Event   string `json:"event"`
	Details any    `json:"details"`
}

type wsClient struct {
	id        string
	conn      net.Conn
	br        *bufio.Reader
	writeMu   sync.Mutex
	roomID    string
	seatIndex int
}

var (
	roomMgr         = room.NewManager()
	leagueMgr       *league.Manager
	authMgr         *auth.Manager
	googleClientID  string
	serverStartedAt = time.Now().UTC()

	clientsMu sync.RWMutex
	clients   = make(map[string]*wsClient)

	lobbyChatMu      sync.Mutex
	lobbyChatHistory = make([]room.ChatMessage, 0, 50)

	logMu     sync.Mutex
	logBuffer = make([]logEntry, 0, 200)
	logsDir   = "logs"
)

func init() {
	_ = os.MkdirAll(logsDir, 0o755)
	_ = mime.AddExtensionType(".js", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".css", "text/css; charset=utf-8")
	_ = mime.AddExtensionType(".svg", "image/svg+xml")
}

func recordLog(level, event string, details any) {
	entry := logEntry{
		Time:    time.Now().UTC().Format(time.RFC3339),
		Level:   level,
		Event:   event,
		Details: details,
	}
	logMu.Lock()
	logBuffer = append(logBuffer, entry)
	if len(logBuffer) > 200 {
		logBuffer = logBuffer[len(logBuffer)-200:]
	}
	line, _ := json.Marshal(entry)
	if f, err := os.OpenFile(filepath.Join(logsDir, "king.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644); err == nil {
		_, _ = f.Write(append(line, '\n'))
		_ = f.Close()
	}
	logMu.Unlock()
	if level == "error" {
		log.Printf("[ERROR] [%s] %v", event, details)
	} else {
		log.Printf("[INFO] [%s] %v", event, details)
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func extractUser(r *http.Request) *auth.UserRecord {
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(strings.ToLower(hdr), "bearer ") {
		return nil
	}
	token := strings.TrimSpace(hdr[7:])
	u, err := authMgr.VerifyToken(token)
	if err != nil {
		return nil
	}
	return u
}

func requireAdmin(handler func(http.ResponseWriter, *http.Request, *auth.UserRecord)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := extractUser(r)
		if u == nil {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "message": "Yetkilendirme gerekli (Google ile giriş yapın)."})
			return
		}
		if !auth.IsAdminRole(u.Role) {
			writeJSON(w, http.StatusForbidden, map[string]any{"success": false, "message": "Bu alana erişim yetkiniz yok."})
			return
		}
		handler(w, r, u)
	}
}

func requireSuperAdmin(handler func(http.ResponseWriter, *http.Request, *auth.UserRecord)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := extractUser(r)
		if u == nil {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "message": "Yetkilendirme gerekli."})
			return
		}
		if u.Role != auth.RoleSuperAdmin {
			writeJSON(w, http.StatusForbidden, map[string]any{"success": false, "message": "Rol yönetimi sadece Süper Admin tarafından yapılabilir."})
			return
		}
		handler(w, r, u)
	}
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (c *wsClient) sendJSON(obj any) error {
	payload, err := json.Marshal(obj)
	if err != nil {
		return err
	}
	return c.writeFrame(0x1, payload)
}

func (c *wsClient) writeFrame(opcode byte, payload []byte) error {
	length := len(payload)
	var header []byte
	if length <= 125 {
		header = []byte{0x80 | opcode, byte(length)}
	} else if length <= 65535 {
		header = make([]byte, 4)
		header[0] = 0x80 | opcode
		header[1] = 126
		binary.BigEndian.PutUint16(header[2:4], uint16(length))
	} else {
		header = make([]byte, 10)
		header[0] = 0x80 | opcode
		header[1] = 127
		binary.BigEndian.PutUint64(header[2:10], uint64(length))
	}

	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	if _, err := c.conn.Write(header); err != nil {
		return err
	}
	if length > 0 {
		if _, err := c.conn.Write(payload); err != nil {
			return err
		}
	}
	return nil
}

func readFrame(br *bufio.Reader) (byte, []byte, error) {
	hdr := make([]byte, 2)
	if _, err := io.ReadFull(br, hdr); err != nil {
		return 0, nil, err
	}
	opcode := hdr[0] & 0x0f
	masked := (hdr[1] & 0x80) != 0
	length := uint64(hdr[1] & 0x7f)

	switch length {
	case 126:
		ext := make([]byte, 2)
		if _, err := io.ReadFull(br, ext); err != nil {
			return 0, nil, err
		}
		length = uint64(binary.BigEndian.Uint16(ext))
	case 127:
		ext := make([]byte, 8)
		if _, err := io.ReadFull(br, ext); err != nil {
			return 0, nil, err
		}
		length = binary.BigEndian.Uint64(ext)
	}

	if length > 1024*1024 {
		return 0, nil, io.ErrShortBuffer
	}

	var maskKey [4]byte
	if masked {
		if _, err := io.ReadFull(br, maskKey[:]); err != nil {
			return 0, nil, err
		}
	}

	payload := make([]byte, length)
	if length > 0 {
		if _, err := io.ReadFull(br, payload); err != nil {
			return 0, nil, err
		}
		if masked {
			for i := range payload {
				payload[i] ^= maskKey[i%4]
			}
		}
	}
	return opcode, payload, nil
}

func broadcastRoomState(r *room.Room) {
	if r == nil {
		return
	}
	summary := roomMgr.RoomSummary(r)

	clientsMu.RLock()
	targets := make([]*wsClient, 0)
	for _, c := range clients {
		if c.roomID == r.RoomID {
			targets = append(targets, c)
		}
	}
	clientsMu.RUnlock()

	for _, c := range targets {
		masked := roomMgr.GetMaskedState(r, c.seatIndex)
		_ = c.sendJSON(map[string]any{
			"type":      "STATE_UPDATE",
			"seatIndex": c.seatIndex,
			"room":      summary,
			"gameState": masked,
		})
	}
}

func broadcastRoomList() {
	list := roomMgr.GetPublicRooms()
	msg := map[string]any{"type": "ROOM_LIST", "rooms": list}
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	for _, c := range clients {
		_ = c.sendJSON(msg)
	}
}

func broadcastLeagueUpdate() {
	if leagueMgr == nil {
		return
	}
	msg := map[string]any{
		"type":        "LEAGUE_UPDATE",
		"leaderboard": leagueMgr.GetLeaderboard(),
	}
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	for _, c := range clients {
		_ = c.sendJSON(msg)
	}
}

func broadcastLobbyChat(sender, text string) {
	entry := room.ChatMessage{
		Sender: sender,
		Text:   text,
		Time:   time.Now().Format("15:04"),
	}
	lobbyChatMu.Lock()
	lobbyChatHistory = append(lobbyChatHistory, entry)
	if len(lobbyChatHistory) > 50 {
		lobbyChatHistory = lobbyChatHistory[len(lobbyChatHistory)-50:]
	}
	lobbyChatMu.Unlock()

	msg := map[string]any{
		"type":   "LOBBY_CHAT",
		"sender": entry.Sender,
		"text":   entry.Text,
		"time":   entry.Time,
	}
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	for _, c := range clients {
		_ = c.sendJSON(msg)
	}
}

func broadcastAnnouncement(sender, message string) {
	t := time.Now().Format("15:04")
	entry := room.ChatMessage{
		Sender: "📢 Duyuru",
		Text:   message,
		Time:   t,
		System: true,
	}
	lobbyChatMu.Lock()
	lobbyChatHistory = append(lobbyChatHistory, entry)
	if len(lobbyChatHistory) > 50 {
		lobbyChatHistory = lobbyChatHistory[len(lobbyChatHistory)-50:]
	}
	lobbyChatMu.Unlock()

	msg := map[string]any{
		"type":    "ANNOUNCEMENT",
		"sender":  sender,
		"message": message,
		"time":    t,
	}
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	for _, c := range clients {
		_ = c.sendJSON(msg)
	}
}

func broadcastRoomChat(roomID, sender, text string, system bool) {
	saved := roomMgr.AddChatMessage(roomID, sender, text, system)
	if saved == nil {
		return
	}
	msg := map[string]any{
		"type":   "CHAT_MESSAGE",
		"sender": saved.Sender,
		"text":   saved.Text,
		"time":   saved.Time,
		"system": saved.System,
	}
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	for _, c := range clients {
		if c.roomID == roomID {
			_ = c.sendJSON(msg)
		}
	}
}

type incomingMessage struct {
	Type       string       `json:"type"`
	RoomID     string       `json:"roomId"`
	PlayerName string       `json:"playerName"`
	Nickname   string       `json:"nickname"`
	Visibility string       `json:"visibility"`
	TotalDeals int          `json:"totalDeals"`
	SeatIndex  int          `json:"seatIndex"`
	Contract   string       `json:"contract"`
	Card       *engine.Card `json:"card"`
	Text       string       `json:"text"`
	Sender     string       `json:"sender"`
	Limit      int          `json:"limit"`
	Message    string       `json:"message"`
	Stack      string       `json:"stack"`
	Context    any          `json:"context"`
}

func handleWSMessage(c *wsClient, raw []byte) {
	var msg incomingMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		_ = c.sendJSON(map[string]any{"type": "ERROR", "message": "Geçersiz mesaj biçimi."})
		return
	}

	name := strings.TrimSpace(msg.PlayerName)
	if name == "" {
		name = strings.TrimSpace(msg.Nickname)
	}

	switch msg.Type {
	case "GET_ROOM_LIST":
		_ = c.sendJSON(map[string]any{"type": "ROOM_LIST", "rooms": roomMgr.GetPublicRooms()})

	case "GET_LEAGUE":
		if leagueMgr != nil {
			_ = c.sendJSON(map[string]any{"type": "LEAGUE_UPDATE", "leaderboard": leagueMgr.GetLeaderboard()})
		}

	case "LOBBY_CHAT":
		text := strings.TrimSpace(msg.Text)
		if text == "" {
			return
		}
		sender := name
		if sender == "" {
			sender = strings.TrimSpace(msg.Sender)
		}
		if sender == "" {
			sender = "Oyuncu"
		}
		broadcastLobbyChat(sender, text)

	case "CREATE_ROOM":
		if name == "" {
			name = "Oyuncu 1"
		}
		r := roomMgr.CreateRoom(c.id, name, msg.TotalDeals, msg.Visibility)
		c.roomID = r.RoomID
		c.seatIndex = 0
		roomMgr.AddChatMessage(r.RoomID, "Sistem", name+" odayı kurdu.", true)
		_ = c.sendJSON(map[string]any{"type": "CHAT_HISTORY", "messages": roomMgr.GetChatHistory(r.RoomID)})
		broadcastRoomState(r)
		broadcastRoomList()
		recordLog("info", "CREATE_ROOM", map[string]any{"roomId": r.RoomID, "host": name, "visibility": r.Visibility, "totalDeals": r.TotalDeals})

	case "JOIN_ROOM":
		r, seat, err := roomMgr.JoinRoom(strings.ToUpper(strings.TrimSpace(msg.RoomID)), c.id, name)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		c.roomID = r.RoomID
		c.seatIndex = seat
		joinName := name
		if joinName == "" {
			joinName = "Oyuncu"
		}
		roomMgr.AddChatMessage(r.RoomID, "Sistem", joinName+" odaya katıldı.", true)
		_ = c.sendJSON(map[string]any{"type": "CHAT_HISTORY", "messages": roomMgr.GetChatHistory(r.RoomID)})
		broadcastRoomState(r)
		broadcastRoomList()
		recordLog("info", "JOIN_ROOM", map[string]any{"roomId": r.RoomID, "player": joinName, "seatIndex": seat})

	case "REJOIN_ROOM":
		roomID := strings.ToUpper(strings.TrimSpace(msg.RoomID))
		r, err := roomMgr.RejoinRoom(roomID, c.id, msg.SeatIndex, name, broadcastRoomState)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		c.roomID = r.RoomID
		c.seatIndex = msg.SeatIndex
		_ = c.sendJSON(map[string]any{"type": "CHAT_HISTORY", "messages": roomMgr.GetChatHistory(r.RoomID)})
		rejoinName := name
		if rejoinName == "" {
			rejoinName = "Oyuncu"
		}
		broadcastRoomChat(r.RoomID, "Sistem", rejoinName+" yeniden bağlandı.", true)
		broadcastRoomState(r)
		roomMgr.ProcessBotTurnsIfNeeded(r, broadcastRoomState)
		recordLog("info", "REJOIN_ROOM", map[string]any{"roomId": r.RoomID, "seatIndex": msg.SeatIndex, "player": rejoinName})

	case "LEAVE_ROOM":
		if c.roomID != "" {
			leftID := c.roomID
			roomMgr.LeaveRoom(c.id, broadcastRoomState)
			if lr := roomMgr.GetRoom(leftID); lr != nil {
				broadcastRoomState(lr)
			}
			c.roomID = ""
			c.seatIndex = -1
			broadcastRoomList()
			recordLog("info", "LEAVE_ROOM", map[string]any{"roomId": leftID})
		}

	case "START_GAME":
		targetID := c.roomID
		if targetID == "" {
			targetID = strings.ToUpper(strings.TrimSpace(msg.RoomID))
		}
		r, err := roomMgr.StartRoomWithBots(targetID, c.id, c.seatIndex, msg.TotalDeals)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		broadcastRoomChat(r.RoomID, "Sistem", "Oyun başladı! İyi şanslar.", true)
		broadcastRoomState(r)
		broadcastRoomList()
		roomMgr.ProcessBotTurnsIfNeeded(r, broadcastRoomState)
		recordLog("info", "START_GAME", map[string]any{"roomId": r.RoomID, "totalDeals": r.TotalDeals})

	case "SELECT_CONTRACT":
		r, err := roomMgr.HandleSelectContract(c.roomID, c.seatIndex, msg.Contract)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		broadcastRoomState(r)
		roomMgr.ProcessBotTurnsIfNeeded(r, broadcastRoomState)
		recordLog("info", "SELECT_CONTRACT", map[string]any{"roomId": r.RoomID, "seatIndex": c.seatIndex, "contract": msg.Contract})

	case "PLAY_CARD":
		if msg.Card == nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": "Geçersiz kart verisi."})
			return
		}
		r, err := roomMgr.HandlePlayCard(c.roomID, c.seatIndex, *msg.Card)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		broadcastRoomState(r)
		roomMgr.ProcessBotTurnsIfNeeded(r, broadcastRoomState)
		recordLog("info", "PLAY_CARD", map[string]any{"roomId": r.RoomID, "seatIndex": c.seatIndex, "card": msg.Card})

	case "NEXT_DEAL":
		r, err := roomMgr.NextDeal(c.roomID)
		if err != nil {
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": err.Error()})
			return
		}
		broadcastRoomState(r)
		roomMgr.ProcessBotTurnsIfNeeded(r, broadcastRoomState)
		recordLog("info", "NEXT_DEAL", map[string]any{"roomId": r.RoomID})

	case "CHAT_MESSAGE":
		if c.roomID == "" || strings.TrimSpace(msg.Text) == "" {
			return
		}
		sender := msg.Sender
		if r := roomMgr.GetRoom(c.roomID); r != nil {
			r.Mu.Lock()
			for _, p := range r.Players {
				if p.SeatIndex == c.seatIndex {
					sender = p.Name
					break
				}
			}
			r.Mu.Unlock()
		}
		if sender == "" {
			sender = "Oyuncu"
		}
		broadcastRoomChat(c.roomID, sender, strings.TrimSpace(msg.Text), false)

	case "CLIENT_ERROR":
		recordLog("error", "CLIENT_ERROR", map[string]any{"message": msg.Message, "stack": msg.Stack, "context": msg.Context})

	case "GET_ERROR_LOG":
		limit := msg.Limit
		if limit <= 0 {
			limit = 50
		}
		logMu.Lock()
		start := len(logBuffer) - limit
		if start < 0 {
			start = 0
		}
		entries := make([]logEntry, len(logBuffer[start:]))
		copy(entries, logBuffer[start:])
		logMu.Unlock()
		_ = c.sendJSON(map[string]any{"type": "ERROR_LOG", "entries": entries})
	}
}

func handleWebSocketUpgrade(w http.ResponseWriter, r *http.Request) {
	secKey := r.Header.Get("Sec-WebSocket-Key")
	if secKey == "" {
		http.Error(w, "Missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}
	hijacker, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "Hijacking not supported", http.StatusInternalServerError)
		return
	}
	conn, bufrw, err := hijacker.Hijack()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	h := sha1.New()
	_, _ = h.Write([]byte(secKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	acceptKey := base64.StdEncoding.EncodeToString(h.Sum(nil))

	resp := "HTTP/1.1 101 Switching Protocols\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n"
	_, _ = bufrw.WriteString(resp)
	_ = bufrw.Flush()

	client := &wsClient{
		id:        "client_" + randomHex(6),
		conn:      conn,
		br:        bufrw.Reader,
		seatIndex: -1,
	}

	clientsMu.Lock()
	clients[client.id] = client
	clientsMu.Unlock()

	_ = client.sendJSON(map[string]any{"type": "ROOM_LIST", "rooms": roomMgr.GetPublicRooms()})
	if leagueMgr != nil {
		_ = client.sendJSON(map[string]any{"type": "LEAGUE_UPDATE", "leaderboard": leagueMgr.GetLeaderboard()})
	}
	lobbyChatMu.Lock()
	chatCopy := make([]room.ChatMessage, len(lobbyChatHistory))
	copy(chatCopy, lobbyChatHistory)
	lobbyChatMu.Unlock()
	_ = client.sendJSON(map[string]any{"type": "LOBBY_CHAT_HISTORY", "messages": chatCopy})

	defer func() {
		clientsMu.Lock()
		delete(clients, client.id)
		clientsMu.Unlock()
		_ = conn.Close()
		if client.roomID != "" {
			roomMgr.LeaveRoom(client.id, broadcastRoomState)
			broadcastRoomList()
		}
	}()

	for {
		opcode, payload, err := readFrame(client.br)
		if err != nil {
			break
		}
		switch opcode {
		case 0x8:
			return
		case 0x9:
			_ = client.writeFrame(0xA, payload)
		case 0x1:
			handleWSMessage(client, payload)
		}
	}
}

func isWebSocketRequest(r *http.Request) bool {
	return strings.EqualFold(r.Header.Get("Upgrade"), "websocket")
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "4000"
	}
	staticDir := os.Getenv("STATIC_DIR")
	if staticDir == "" {
		staticDir = "../frontend-vue/dist"
	}
	dataDir := os.Getenv("DATA_DIR")
	if dataDir == "" {
		dataDir = "data"
	}
	googleClientID = strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID"))
	if googleClientID == "" {
		googleClientID = "638671520740-3osgbhbengj1g7a2v0tf435ear72j0m2.apps.googleusercontent.com"
	}
	absStatic, err := filepath.Abs(staticDir)
	if err != nil {
		log.Fatalf("Invalid STATIC_DIR: %v", err)
	}

	authMgr = auth.NewManager(dataDir, os.Getenv("SUPER_ADMIN_EMAIL"))
	leagueMgr = league.NewManager(dataDir)
	roomMgr.SetOnGameEnd(func(r *room.Room) {
		r.Mu.Lock()
		if r.GameState == nil {
			r.Mu.Unlock()
			return
		}
		scores := r.GameState.Scores
		awarded := league.ComputeLeaguePoints(scores)
		maxScore := scores[0]
		for i := 1; i < 4; i++ {
			if scores[i] > maxScore {
				maxScore = scores[i]
			}
		}
		type result struct {
			name         string
			leaguePoints int
			gameScore    int
			won          bool
		}
		results := make([]result, 0, len(r.Players))
		for _, p := range r.Players {
			if p.IsBot || p.SeatIndex < 0 || p.SeatIndex >= 4 {
				continue
			}
			sc := scores[p.SeatIndex]
			results = append(results, result{
				name:         p.Name,
				leaguePoints: awarded[p.SeatIndex],
				gameScore:    sc,
				won:          sc == maxScore && sc > 0,
			})
		}
		r.Mu.Unlock()
		for _, res := range results {
			leagueMgr.RecordGame(res.name, res.leaguePoints, res.gameScore, res.won)
		}
		broadcastLeagueUpdate()
	})

	mux := http.NewServeMux()

	// ---- Public APIs ----
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"status":    "ok",
			"engine":    "go-authoritative",
			"frontend":  "vue3",
			"timestamp": time.Now().Unix(),
		})
	})

	mux.HandleFunc("/api/auth/google", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			Credential string `json:"credential"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Geçersiz istek."})
			return
		}
		email, name, picture, err := auth.VerifyGoogleIDToken(req.Credential, googleClientID)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "message": err.Error()})
			return
		}
		user := authMgr.RecordGoogleLogin(email, name, picture)
		token := authMgr.IssueToken(email)
		recordLog("info", "GOOGLE_LOGIN", map[string]any{"email": email, "role": user.Role})
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "token": token, "user": user})
	})

	mux.HandleFunc("/api/auth/me", func(w http.ResponseWriter, r *http.Request) {
		u := extractUser(r)
		if u == nil {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "message": "Oturum geçersiz."})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "user": u})
	})

	mux.HandleFunc("/api/league", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "leaderboard": leagueMgr.GetLeaderboard()})
	})

	mux.HandleFunc("/api/league/record", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			PlayerName string `json:"playerName"`
			Scores     [4]int `json:"scores"`
			PlayerSeat int    `json:"playerSeat"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		if strings.TrimSpace(req.PlayerName) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "playerName required"})
			return
		}
		seat := req.PlayerSeat
		if seat < 0 || seat >= 4 {
			seat = 0
		}
		awarded := league.ComputeLeaguePoints(req.Scores)
		maxScore := req.Scores[0]
		for i := 1; i < 4; i++ {
			if req.Scores[i] > maxScore {
				maxScore = req.Scores[i]
			}
		}
		gameScore := req.Scores[seat]
		won := gameScore == maxScore && gameScore > 0
		leagueMgr.RecordGame(req.PlayerName, awarded[seat], gameScore, won)
		broadcastLeagueUpdate()
		writeJSON(w, http.StatusOK, map[string]any{
			"success":             true,
			"awardedLeaguePoints": awarded[seat],
			"leaderboard":         leagueMgr.GetLeaderboard(),
		})
	})

	mux.HandleFunc("/api/logs", func(w http.ResponseWriter, r *http.Request) {
		logMu.Lock()
		start := len(logBuffer) - 100
		if start < 0 {
			start = 0
		}
		entries := make([]logEntry, len(logBuffer[start:]))
		copy(entries, logBuffer[start:])
		logMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "count": len(entries), "logs": entries})
	})

	// ---- Protected Admin APIs ----
	mux.HandleFunc("/api/admin/overview", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		var mem runtime.MemStats
		runtime.ReadMemStats(&mem)
		clientsMu.RLock()
		connCount := len(clients)
		clientsMu.RUnlock()
		allRooms := roomMgr.ListAllRoomsDetailed()
		waitingCount, playingCount := 0, 0
		for _, rm := range allRooms {
			if rm["status"] == "WAITING" {
				waitingCount++
			} else if rm["status"] == "PLAYING" {
				playingCount++
			}
		}
		allUsers := authMgr.ListUsers()
		adminCount := 0
		for _, usr := range allUsers {
			if auth.IsAdminRole(usr.Role) {
				adminCount++
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"success":          true,
			"uptimeSeconds":    int64(time.Since(serverStartedAt).Seconds()),
			"startedAt":        serverStartedAt.Format(time.RFC3339),
			"memoryAllocMB":    float64(mem.Alloc) / (1024 * 1024),
			"goroutines":       runtime.NumGoroutine(),
			"connectedClients": connCount,
			"totalRooms":       len(allRooms),
			"waitingRooms":     waitingCount,
			"playingRooms":     playingCount,
			"registeredUsers":  len(allUsers),
			"adminCount":       adminCount,
			"leaguePlayers":    len(leagueMgr.GetLeaderboard()),
			"superAdminEmail":  authMgr.SuperAdminEmail(),
		})
	}))

	mux.HandleFunc("/api/admin/rooms", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "rooms": roomMgr.ListAllRoomsDetailed()})
	}))

	mux.HandleFunc("/api/admin/rooms/close", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			RoomID string `json:"roomId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		rid := strings.ToUpper(strings.TrimSpace(req.RoomID))
		clientsMu.RLock()
		var kicked []*wsClient
		for _, c := range clients {
			if c.roomID == rid {
				kicked = append(kicked, c)
			}
		}
		clientsMu.RUnlock()
		for _, c := range kicked {
			c.roomID = ""
			c.seatIndex = -1
			_ = c.sendJSON(map[string]any{"type": "ERROR", "message": "Oda yönetici tarafından kapatıldı."})
		}
		closed := roomMgr.ForceCloseRoom(rid)
		broadcastRoomList()
		recordLog("info", "ADMIN_CLOSE_ROOM", map[string]any{"admin": u.Email, "roomId": rid, "closed": closed})
		writeJSON(w, http.StatusOK, map[string]any{"success": closed, "rooms": roomMgr.ListAllRoomsDetailed()})
	}))

	mux.HandleFunc("/api/admin/users", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "users": authMgr.ListUsers()})
	}))

	mux.HandleFunc("/api/admin/users/role", requireSuperAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			Email string `json:"email"`
			Role  string `json:"role"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		updated, err := authMgr.SetUserRole(req.Email, req.Role)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": err.Error()})
			return
		}
		recordLog("info", "ADMIN_SET_ROLE", map[string]any{"by": u.Email, "target": updated.Email, "role": updated.Role})
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "user": updated, "users": authMgr.ListUsers()})
	}))

	mux.HandleFunc("/api/admin/league", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "leaderboard": leagueMgr.GetLeaderboard()})
	}))

	mux.HandleFunc("/api/admin/league/update", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			Name        string `json:"name"`
			Points      int    `json:"points"`
			GamesPlayed int    `json:"gamesPlayed"`
			Wins        int    `json:"wins"`
			BestScore   int    `json:"bestScore"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		if err := leagueMgr.UpdatePlayer(req.Name, req.Points, req.GamesPlayed, req.Wins, req.BestScore); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Geçersiz oyuncu adı."})
			return
		}
		broadcastLeagueUpdate()
		recordLog("info", "ADMIN_LEAGUE_UPDATE", map[string]any{"admin": u.Email, "player": req.Name, "points": req.Points})
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "leaderboard": leagueMgr.GetLeaderboard()})
	}))

	mux.HandleFunc("/api/admin/league/delete", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		deleted := leagueMgr.DeletePlayer(req.Name)
		broadcastLeagueUpdate()
		recordLog("info", "ADMIN_LEAGUE_DELETE", map[string]any{"admin": u.Email, "player": req.Name, "deleted": deleted})
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "deleted": deleted, "leaderboard": leagueMgr.GetLeaderboard()})
	}))

	mux.HandleFunc("/api/admin/league/reset", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		backup := leagueMgr.Reset()
		broadcastLeagueUpdate()
		recordLog("info", "ADMIN_LEAGUE_RESET", map[string]any{"admin": u.Email, "backup": backup})
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "backupFile": backup, "leaderboard": leagueMgr.GetLeaderboard()})
	}))

	mux.HandleFunc("/api/admin/logs", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		logMu.Lock()
		entries := make([]logEntry, len(logBuffer))
		copy(entries, logBuffer)
		logMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{"success": true, "logs": entries})
	}))

	mux.HandleFunc("/api/admin/announce", requireAdmin(func(w http.ResponseWriter, r *http.Request, u *auth.UserRecord) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"success": false, "message": "Method not allowed"})
			return
		}
		var req struct {
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Invalid JSON"})
			return
		}
		msg := strings.TrimSpace(req.Message)
		if msg == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"success": false, "message": "Duyuru metni boş olamaz."})
			return
		}
		broadcastAnnouncement(u.Name, msg)
		recordLog("info", "ADMIN_ANNOUNCE", map[string]any{"admin": u.Email, "message": msg})
		writeJSON(w, http.StatusOK, map[string]any{"success": true})
	}))

	mux.HandleFunc("/ws", handleWebSocketUpgrade)

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if isWebSocketRequest(r) {
			handleWebSocketUpgrade(w, r)
			return
		}
		cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		if cleanPath == "." {
			cleanPath = "index.html"
		}
		fullPath := filepath.Join(absStatic, cleanPath)
		if !strings.HasPrefix(fullPath, absStatic) {
			http.Error(w, "Erişim reddedildi.", http.StatusForbidden)
			return
		}

		info, statErr := os.Stat(fullPath)
		if statErr != nil || info.IsDir() {
			fullPath = filepath.Join(absStatic, "index.html")
		}

		if strings.HasPrefix(cleanPath, "assets"+string(filepath.Separator)) || strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
		}
		http.ServeFile(w, r, fullPath)
	})

	log.Printf("Pronsoft King Go Authoritative Server running on :%s (static=%s, data=%s, superAdmin=%s)", port, absStatic, dataDir, authMgr.SuperAdminEmail())
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}
