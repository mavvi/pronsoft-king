package main

import (
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"backend-go/engine"
)

type Client struct {
	conn   net.Conn
	roomID string
	send   chan []byte
}

type Room struct {
	ID      string
	Clients map[*Client]bool
	State   engine.GameState
	Mutex   sync.Mutex
}

var (
	rooms     = make(map[string]*Room)
	roomsMu   sync.Mutex
	upgraderMu sync.Mutex
)

func main() {
	mux := http.NewServeMux()

	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status":"ok","engine":"go-authoritative","timestamp":` + string(time.Now().Unix()) + `}`))
	})

	mux.HandleFunc("/ws", handleWebSocket)

	log.Println("Pronsoft King Go Authoritative WebSocket Server running on :8080...")
	if err := http.ListenAndServe(":8080", mux); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	upgraderMu.Lock()
	conn, bufrw, err := w.(http.Hijacker).Hijack()
	upgraderMu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	secKey := r.Header.Get("Sec-WebSocket-Key")
	h := sha1.New()
	h.Write([]byte(secKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	acceptKey := base64.StdEncoding.EncodeToString(h.Sum(nil))

	response := "HTTP/1.1 101 Switching Protocols\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n"
	bufrw.WriteString(response)
	bufrw.Flush()

	client := &Client{conn: conn, send: make(chan []byte, 256)}

	go writePump(client)
	readPump(client)
}

func writePump(client *Client) {
	for message := range client.send {
		frameBytes := encodeWebSocketFrame(message)
		client.conn.Write(frameBytes)
	}
}

func readPump(client *Client) {
	defer func() {
		client.conn.Close()
		leaveRoom(client)
	}()

	buf := make([]byte, 1024)
	for {
		n, err := client.conn.Read(buf)
		if err != nil {
			break
		}
		messages := parseWebSocketFrames(buf[:n])
		for _, msg := range messages {
			handleClientMessage(client, msg)
		}
	}
}

func encodeWebSocketFrame(payload []byte) []byte {
	length := len(payload)
	var frame []byte
	frame = append(frame, 0x81) // Text frame opcode
	if length <= 125 {
		frame = append(frame, byte(length))
	} else if length <= 65535 {
		frame = append(frame, 126)
		frame = append(frame, byte(length>>8), byte(length&0xFF))
	} else {
		frame = append(frame, 127)
		// 64-bit length omitted for simplicity of game frames
	}
	frame = append(frame, payload...)
	return frame
}

func parseWebSocketFrames(data []byte) []string {
	var results []string
	if len(data) < 2 {
		return results
	}
	// Simplified RFC 6455 frame parser for client-to-server masked frames
	lengthCode := data[1] & 0x7F
	payloadStartIndex := 2
	var payloadLen int
	if lengthCode == 126 {
		payloadLen = int(data[2])<<8 | int(data[3])
		payloadStartIndex = 4
	} else if lengthCode == 127 {
		payloadLen = int(data[2])<<24 | int(data[3])<<16 | int(data[4])<<8 | int(data[5])
		payloadStartIndex = 10
	} else {
		payloadLen = int(lengthCode)
	}

	if len(data) < payloadStartIndex+4+payloadLen {
		return results
	}

	masks := data[payloadStartIndex : payloadStartIndex+4]
	payload := data[payloadStartIndex+4 : payloadStartIndex+4+payloadLen]

	unmasked := make([]byte, payloadLen)
	for i := 0; i < payloadLen; i++ {
		unmasked[i] = payload[i] ^ masks[i%4]
	}

	results = append(results, string(unmasked))
	return results
}

type IncomingMessage struct {
	Type   string          `json:"type"`
	RoomID string          `json:"roomId"`
	Data   json.RawMessage `json:"data"`
}

func handleClientMessage(client *Client, rawMsg string) {
	var msg IncomingMessage
	if err := json.Unmarshal([]byte(rawMsg), &msg); err != nil {
		return
	}

	switch msg.Type {
	case "CREATE_ROOM":
		roomID := generateRoomID()
		room := &Room{
			ID:      roomID,
			Clients: map[*Client]bool{client: true},
			State:   engine.NewGame(20),
		}
		roomsMu.Lock()
		rooms[roomID] = room
		roomsMu.Unlock()
		client.roomID = roomID
		sendRoomState(room)

	case "JOIN_ROOM":
		var data struct {
			RoomID string `json:"roomId"`
		}
		json.Unmarshal(msg.Data, &data)
		roomsMu.Lock()
		room, exists := rooms[data.RoomID]
		if exists {
			room.Clients[client] = true
			client.roomID = data.RoomID
		}
		roomsMu.Unlock()
		if exists {
			sendRoomState(room)
		}

	case "START_GAME":
		roomsMu.Lock()
		room := rooms[client.roomID]
		roomsMu.Unlock()
		if room != nil {
			room.Mutex.Lock()
			room.State = engine.NewGame(20)
			room.Mutex.Unlock()
			sendRoomState(room)
		}

	case "SELECT_CONTRACT":
		var data struct {
			Contract string `json:"contract"`
		}
		json.Unmarshal(msg.Data, &data)
		roomsMu.Lock()
		room := rooms[client.roomID]
		roomsMu.Unlock()
		if room != nil {
			room.Mutex.Lock()
			room.State.ActiveContract = data.Contract
			if strings.HasPrefix(data.Contract, "KOZ_") {
				room.State.TrumpSuit = strings.TrimPrefix(data.Contract, "KOZ_")
			}
			room.State.Phase = "playing"
			room.State.Message = "Oyun başladı! İlk löve oynanıyor."
			room.Mutex.Unlock()
			sendRoomState(room)
		}

	case "PLAY_CARD":
		var data struct {
			Card engine.Card `json:"card"`
		}
		json.Unmarshal(msg.Data, &data)
		roomsMu.Lock()
		room := rooms[client.roomID]
		roomsMu.Unlock()
		if room != nil {
			room.Mutex.Lock()
			engine.PlayCard(&room.State, data.Card)
			room.Mutex.Unlock()
			sendRoomState(room)
		}
	}
}

func leaveRoom(client *Client) {
	if client.roomID == "" {
		return
	}
	roomsMu.Lock()
	room := rooms[client.roomID]
	if room != nil {
		delete(room.Clients, client)
		if len(room.Clients) == 0 {
			delete(rooms, client.roomID)
		}
	}
	roomsMu.Unlock()
}

func sendRoomState(room *Room) {
	room.Mutex.Lock()
	stateJSON, _ := json.Marshal(map[string]interface{}{
		"type":  "ROOM_STATE",
		"state": room.State,
	})
	room.Mutex.Unlock()

	for client := range room.Clients {
		select {
		case client.send <- stateJSON:
		default:
		}
	}
}

func generateRoomID() string {
	return "ROOM" + string(rune('A'+time.Now().UnixNano()%26)) + "123"
}
