package room

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"sync"
	"time"

	"pronsoft-king/backend-go/engine"
)

type Player struct {
	ClientID        string      `json:"-"`
	Name            string      `json:"name"`
	SeatIndex       int         `json:"seatIndex"`
	Connected       bool        `json:"connected"`
	IsBot           bool        `json:"isBot"`
	disconnectTimer *time.Timer `json:"-"`
}

type ChatMessage struct {
	Sender string `json:"sender"`
	Text   string `json:"text"`
	Time   string `json:"time"`
	System bool   `json:"system,omitempty"`
}

type Room struct {
	Mu             sync.Mutex
	RoomID         string            `json:"roomId"`
	HostClientID   string            `json:"-"`
	Visibility     string            `json:"visibility"` // public | private
	TotalDeals     int               `json:"totalDeals"`
	Status         string            `json:"status"` // WAITING, PLAYING, FINISHED
	Players        []*Player         `json:"players"`
	ChatHistory    []ChatMessage     `json:"chatHistory"`
	GameState      *engine.GameState `json:"gameState"`
	leagueRecorded bool
	botTimer       *time.Timer
}

type PublicRoomInfo struct {
	RoomID      string `json:"roomId"`
	PlayerCount int    `json:"playerCount"`
	MaxPlayers  int    `json:"maxPlayers"`
	TotalDeals  int    `json:"totalDeals"`
	HostName    string `json:"hostName"`
	Visibility  string `json:"visibility"`
}

type Manager struct {
	mu        sync.RWMutex
	rooms     map[string]*Room
	onGameEnd func(*Room)
}

func NewManager() *Manager {
	return &Manager{
		rooms: make(map[string]*Room),
	}
}

func (m *Manager) SetOnGameEnd(fn func(*Room)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onGameEnd = fn
}

func (m *Manager) notifyIfGameEnded(r *Room) {
	r.Mu.Lock()
	shouldNotify := r.GameState != nil && r.GameState.Phase == "GAME_END" && !r.leagueRecorded
	if shouldNotify {
		r.leagueRecorded = true
	}
	r.Mu.Unlock()

	if shouldNotify {
		m.mu.RLock()
		cb := m.onGameEnd
		m.mu.RUnlock()
		if cb != nil {
			cb(r)
		}
	}
}

func (m *Manager) generateRoomCodeLocked() string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	for {
		b := make([]byte, 6)
		for i := range b {
			n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
			b[i] = chars[n.Int64()]
		}
		code := string(b)
		if _, exists := m.rooms[code]; !exists {
			return code
		}
	}
}

func (m *Manager) GetRoom(roomID string) *Room {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.rooms[roomID]
}

func (m *Manager) GetPublicRooms() []PublicRoomInfo {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]PublicRoomInfo, 0)
	for _, r := range m.rooms {
		r.Mu.Lock()
		if r.Status == "WAITING" && r.Visibility != "private" {
			hostName := "Oyuncu 1"
			if len(r.Players) > 0 && r.Players[0].Name != "" {
				hostName = r.Players[0].Name
			}
			out = append(out, PublicRoomInfo{
				RoomID:      r.RoomID,
				PlayerCount: len(r.Players),
				MaxPlayers:  4,
				TotalDeals:  r.TotalDeals,
				HostName:    hostName,
				Visibility:  r.Visibility,
			})
		}
		r.Mu.Unlock()
	}
	return out
}

func (m *Manager) CreateRoom(hostClientID, playerName string, totalDeals int, visibility string) *Room {
	if playerName == "" {
		playerName = "Oyuncu 1"
	}
	if totalDeals != 8 {
		totalDeals = 20
	}
	if visibility != "private" {
		visibility = "public"
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	code := m.generateRoomCodeLocked()
	room := &Room{
		RoomID:       code,
		HostClientID: hostClientID,
		Visibility:   visibility,
		TotalDeals:   totalDeals,
		Status:       "WAITING",
		Players: []*Player{
			{ClientID: hostClientID, Name: playerName, SeatIndex: 0, Connected: true, IsBot: false},
		},
		ChatHistory: []ChatMessage{},
	}
	m.rooms[code] = room
	return room
}

func (m *Manager) AddChatMessage(roomID, sender, text string, system bool) *ChatMessage {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil
	}
	msg := ChatMessage{
		Sender: sender,
		Text:   text,
		Time:   time.Now().Format("15:04"),
		System: system,
	}
	r.Mu.Lock()
	r.ChatHistory = append(r.ChatHistory, msg)
	if len(r.ChatHistory) > 100 {
		r.ChatHistory = r.ChatHistory[len(r.ChatHistory)-100:]
	}
	r.Mu.Unlock()
	return &msg
}

func (m *Manager) GetChatHistory(roomID string) []ChatMessage {
	r := m.GetRoom(roomID)
	if r == nil {
		return []ChatMessage{}
	}
	r.Mu.Lock()
	defer r.Mu.Unlock()
	out := make([]ChatMessage, len(r.ChatHistory))
	copy(out, r.ChatHistory)
	return out
}

func (m *Manager) JoinRoom(roomID, clientID, playerName string) (*Room, int, error) {
	m.mu.RLock()
	r := m.rooms[roomID]
	m.mu.RUnlock()
	if r == nil {
		return nil, -1, errors.New("Oda bulunamadı.")
	}

	r.Mu.Lock()
	defer r.Mu.Unlock()
	if r.Status != "WAITING" {
		return nil, -1, errors.New("Oyun zaten başladı.")
	}
	for _, p := range r.Players {
		if p.ClientID == clientID {
			p.Connected = true
			return r, p.SeatIndex, nil
		}
	}
	if len(r.Players) >= 4 {
		return nil, -1, errors.New("Oda dolu (Maksimum 4 oyuncu).")
	}
	seat := len(r.Players)
	if playerName == "" {
		playerName = fmt.Sprintf("Oyuncu %d", seat+1)
	}
	r.Players = append(r.Players, &Player{
		ClientID:  clientID,
		Name:      playerName,
		SeatIndex: seat,
		Connected: true,
		IsBot:     false,
	})
	return r, seat, nil
}

func (m *Manager) RejoinRoom(roomID, clientID string, seatIndex int, playerName string, broadcastFn func(*Room)) (*Room, error) {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil, errors.New("Oda bulunamadı.")
	}

	r.Mu.Lock()
	var target *Player
	for _, p := range r.Players {
		if p.SeatIndex == seatIndex {
			target = p
			break
		}
	}
	if target == nil {
		r.Mu.Unlock()
		return nil, errors.New("Oyuncu koltuğu bulunamadı.")
	}

	target.ClientID = clientID
	target.Connected = true
	target.IsBot = false
	if playerName != "" {
		target.Name = playerName
		if r.GameState != nil && seatIndex >= 0 && seatIndex < 4 {
			r.GameState.Players[seatIndex] = playerName
		}
	}
	if target.disconnectTimer != nil {
		target.disconnectTimer.Stop()
		target.disconnectTimer = nil
	}
	if seatIndex == 0 {
		r.HostClientID = clientID
	}
	r.Mu.Unlock()

	if broadcastFn != nil {
		broadcastFn(r)
		m.ProcessBotTurnsIfNeeded(r, broadcastFn)
	}
	return r, nil
}

func (m *Manager) LeaveRoom(clientID string, broadcastFn func(*Room)) string {
	m.mu.RLock()
	var found *Room
	for _, r := range m.rooms {
		r.Mu.Lock()
		for _, p := range r.Players {
			if p.ClientID == clientID {
				found = r
				break
			}
		}
		r.Mu.Unlock()
		if found != nil {
			break
		}
	}
	m.mu.RUnlock()

	if found == nil {
		return ""
	}

	found.Mu.Lock()
	var leaving *Player
	for _, p := range found.Players {
		if p.ClientID == clientID {
			leaving = p
			break
		}
	}
	if leaving == nil {
		found.Mu.Unlock()
		return ""
	}
	leaving.Connected = false

	if found.Status == "PLAYING" && !leaving.IsBot {
		if leaving.disconnectTimer != nil {
			leaving.disconnectTimer.Stop()
		}
		roomRef := found
		playerRef := leaving
		leaving.disconnectTimer = time.AfterFunc(60*time.Second, func() {
			roomRef.Mu.Lock()
			takeOver := !playerRef.Connected && roomRef.Status == "PLAYING"
			if takeOver {
				playerRef.IsBot = true
			}
			roomRef.Mu.Unlock()
			if takeOver && broadcastFn != nil {
				broadcastFn(roomRef)
				m.ProcessBotTurnsIfNeeded(roomRef, broadcastFn)
			}
		})
	}

	if leaving.ClientID == found.HostClientID {
		for _, p := range found.Players {
			if p.Connected {
				found.HostClientID = p.ClientID
				break
			}
		}
	}

	anyConnected := false
	for _, p := range found.Players {
		if p.Connected {
			anyConnected = true
			break
		}
	}
	roomID := found.RoomID
	status := found.Status
	if !anyConnected && status == "WAITING" {
		if found.botTimer != nil {
			found.botTimer.Stop()
		}
		found.Mu.Unlock()
		m.mu.Lock()
		delete(m.rooms, roomID)
		m.mu.Unlock()
		return roomID
	}
	found.Mu.Unlock()
	return roomID
}

func (m *Manager) StartRoomWithBots(roomID, hostClientID string, hostSeat int, totalDeals int) (*Room, error) {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil, errors.New("Oda bulunamadı.")
	}
	r.Mu.Lock()
	defer r.Mu.Unlock()
	if r.HostClientID != hostClientID && hostSeat != 0 {
		return nil, errors.New("Sadece oda kurucusu oyunu başlatabilir.")
	}

	botNames := []string{"Bot Batı", "Bot Kuzey", "Bot Doğu"}
	botIdx := 0
	for len(r.Players) < 4 {
		seat := len(r.Players)
		name := "Bot"
		if botIdx < len(botNames) {
			name = botNames[botIdx]
		}
		botIdx++
		r.Players = append(r.Players, &Player{
			ClientID:  fmt.Sprintf("bot_%s_%d", r.RoomID, seat),
			Name:      name,
			SeatIndex: seat,
			Connected: true,
			IsBot:     true,
		})
	}

	if totalDeals != 8 && totalDeals != 20 {
		totalDeals = r.TotalDeals
	}
	if totalDeals != 8 {
		totalDeals = 20
	}
	r.TotalDeals = totalDeals
	r.Status = "PLAYING"
	r.leagueRecorded = false
	gs := engine.NewGame(totalDeals)
	engine.StartNewDeal(gs)
	for _, p := range r.Players {
		if p.SeatIndex >= 0 && p.SeatIndex < 4 {
			gs.Players[p.SeatIndex] = p.Name
		}
	}
	r.GameState = gs
	return r, nil
}

func (m *Manager) HandleSelectContract(roomID string, seatIndex int, contract string) (*Room, error) {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil, errors.New("Oda bulunamadı.")
	}
	r.Mu.Lock()
	defer r.Mu.Unlock()
	if r.GameState == nil {
		return nil, errors.New("Oyun durumu bulunamadı.")
	}
	if r.GameState.Phase != "CONTRACT_SELECTION" {
		return nil, errors.New("Şu an kontrat seçimi aşamasında değil.")
	}
	if r.GameState.SelectorIndex != seatIndex {
		return nil, errors.New("Sıra sizde değil.")
	}
	engine.ApplyContract(r.GameState, contract)
	return r, nil
}

func (m *Manager) HandlePlayCard(roomID string, seatIndex int, card engine.Card) (*Room, error) {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil, errors.New("Oda bulunamadı.")
	}
	r.Mu.Lock()
	if r.GameState == nil {
		r.Mu.Unlock()
		return nil, errors.New("Oyun durumu bulunamadı.")
	}
	if r.GameState.Phase != "PLAYING" {
		r.Mu.Unlock()
		return nil, errors.New("Şu an oyun oynama aşamasında değil.")
	}
	if r.GameState.CurrentPlayer != seatIndex {
		r.Mu.Unlock()
		return nil, errors.New("Sıra sizde değil.")
	}
	ok, msg := engine.PlayCard(r.GameState, seatIndex, card)
	r.Mu.Unlock()
	if !ok {
		return nil, errors.New(msg)
	}
	m.notifyIfGameEnded(r)
	return r, nil
}

func (m *Manager) NextDeal(roomID string) (*Room, error) {
	r := m.GetRoom(roomID)
	if r == nil {
		return nil, errors.New("Oda bulunamadı.")
	}
	r.Mu.Lock()
	defer r.Mu.Unlock()
	if r.GameState == nil {
		return nil, errors.New("Oyun durumu bulunamadı.")
	}
	if r.GameState.Phase == "CONTRACT_SELECTION" {
		// Already advanced by another player (idempotent).
		return r, nil
	}
	if r.GameState.Phase != "DEAL_END" {
		return nil, errors.New("Yeni ele geçmek için mevcut elin bitmesi gerekiyor.")
	}
	engine.StartNewDeal(r.GameState)
	return r, nil
}

func (m *Manager) ProcessBotTurnsIfNeeded(r *Room, broadcastFn func(*Room)) {
	if r == nil || broadcastFn == nil {
		return
	}
	m.notifyIfGameEnded(r)

	r.Mu.Lock()
	if r.Status != "PLAYING" || r.GameState == nil {
		r.Mu.Unlock()
		return
	}
	gs := r.GameState
	if gs.Phase == "GAME_END" || gs.Phase == "DEAL_END" {
		r.Mu.Unlock()
		return
	}
	activeSeat := -1
	if gs.Phase == "CONTRACT_SELECTION" {
		activeSeat = gs.SelectorIndex
	} else if gs.Phase == "PLAYING" {
		activeSeat = gs.CurrentPlayer
	}
	var activePlayer *Player
	for _, p := range r.Players {
		if p.SeatIndex == activeSeat {
			activePlayer = p
			break
		}
	}
	if activePlayer == nil || !activePlayer.IsBot {
		r.Mu.Unlock()
		return
	}

	delay := 450 * time.Millisecond
	if gs.LastAlert != nil && gs.LastAlert.Type == "RIFKI_REDEAL" {
		delay = 1800 * time.Millisecond
	}
	if gs.Phase == "PLAYING" && len(gs.Table) == 0 && gs.LastCompletedTrick != nil {
		delay = 1200 * time.Millisecond
	}
	if r.botTimer != nil {
		r.botTimer.Stop()
	}
	r.botTimer = time.AfterFunc(delay, func() {
		r.Mu.Lock()
		if r.Status != "PLAYING" || r.GameState == nil {
			r.Mu.Unlock()
			return
		}
		g := r.GameState
		if g.Phase == "CONTRACT_SELECTION" && g.SelectorIndex == activeSeat {
			c := engine.ChooseBotContract(g, activeSeat)
			engine.ApplyContract(g, c)
		} else if g.Phase == "PLAYING" && g.CurrentPlayer == activeSeat {
			card := engine.ChooseBotCard(g, activeSeat)
			if card != nil {
				engine.PlayCard(g, activeSeat, *card)
			}
		} else {
			r.Mu.Unlock()
			return
		}
		r.Mu.Unlock()
		m.notifyIfGameEnded(r)
		broadcastFn(r)
		m.ProcessBotTurnsIfNeeded(r, broadcastFn)
	})
	r.Mu.Unlock()
}

type maskedCard map[string]any

func (m *Manager) GetMaskedState(r *Room, viewerSeat int) map[string]any {
	r.Mu.Lock()
	defer r.Mu.Unlock()
	if r.GameState == nil {
		return nil
	}
	raw, err := json.Marshal(r.GameState)
	if err != nil {
		return nil
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil
	}

	maskedHands := make([]any, 4)
	for i := 0; i < 4; i++ {
		if i == viewerSeat {
			cards := r.GameState.Hands[i]
			if cards == nil {
				cards = []engine.Card{}
			}
			maskedHands[i] = cards
		} else {
			hidden := make([]maskedCard, len(r.GameState.Hands[i]))
			for j := range hidden {
				hidden[j] = maskedCard{"hidden": true}
			}
			maskedHands[i] = hidden
		}
	}
	out["hands"] = maskedHands
	out["seatIndex"] = viewerSeat
	out["roomPlayers"] = r.Players
	return out
}

func (m *Manager) RoomSummary(r *Room) map[string]any {
	r.Mu.Lock()
	defer r.Mu.Unlock()
	players := make([]map[string]any, 0, len(r.Players))
	hostSeat := 0
	for _, p := range r.Players {
		if p.ClientID == r.HostClientID {
			hostSeat = p.SeatIndex
		}
		players = append(players, map[string]any{
			"seatIndex": p.SeatIndex,
			"name":      p.Name,
			"isBot":     p.IsBot,
			"connected": p.Connected,
		})
	}
	return map[string]any{
		"roomId":     r.RoomID,
		"status":     r.Status,
		"visibility": r.Visibility,
		"totalDeals": r.TotalDeals,
		"hostSeat":   hostSeat,
		"players":    players,
	}
}

func (m *Manager) ListAllRoomsDetailed() []map[string]any {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]map[string]any, 0, len(m.rooms))
	for _, r := range m.rooms {
		r.Mu.Lock()
		players := make([]map[string]any, 0, len(r.Players))
		for _, p := range r.Players {
			players = append(players, map[string]any{
				"seatIndex": p.SeatIndex,
				"name":      p.Name,
				"isBot":     p.IsBot,
				"connected": p.Connected,
			})
		}
		dealNum := 0
		contract := ""
		phase := r.Status
		if r.GameState != nil {
			dealNum = r.GameState.DealNumber
			phase = r.GameState.Phase
			if r.GameState.CurrentContract != nil {
				contract = *r.GameState.CurrentContract
			}
		}
		out = append(out, map[string]any{
			"roomId":          r.RoomID,
			"status":          r.Status,
			"visibility":      r.Visibility,
			"totalDeals":      r.TotalDeals,
			"dealNumber":      dealNum,
			"phase":           phase,
			"currentContract": contract,
			"players":         players,
			"chatCount":       len(r.ChatHistory),
		})
		r.Mu.Unlock()
	}
	return out
}

func (m *Manager) ForceCloseRoom(roomID string) bool {
	m.mu.Lock()
	r, exists := m.rooms[roomID]
	if !exists {
		m.mu.Unlock()
		return false
	}
	delete(m.rooms, roomID)
	m.mu.Unlock()

	r.Mu.Lock()
	if r.botTimer != nil {
		r.botTimer.Stop()
		r.botTimer = nil
	}
	for _, p := range r.Players {
		if p.disconnectTimer != nil {
			p.disconnectTimer.Stop()
			p.disconnectTimer = nil
		}
	}
	r.Mu.Unlock()
	return true
}
