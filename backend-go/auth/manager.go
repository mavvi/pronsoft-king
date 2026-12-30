package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	RoleSuperAdmin = "super_admin"
	RoleAdmin      = "admin"
	RoleUser       = "user"
)

type UserRecord struct {
	Email      string `json:"email"`
	Name       string `json:"name"`
	Picture    string `json:"picture,omitempty"`
	Role       string `json:"role"`
	LoginCount int    `json:"loginCount"`
	FirstLogin string `json:"firstLogin,omitempty"`
	LastLogin  string `json:"lastLogin,omitempty"`
}

type tokenPayload struct {
	Email string `json:"email"`
	Exp   int64  `json:"exp"`
}

type Manager struct {
	mu              sync.RWMutex
	dataDir         string
	usersFile       string
	secretFile      string
	superAdminEmail string
	signingKey      []byte
	users           map[string]*UserRecord
}

func NewManager(dataDir, superAdminEmail string) *Manager {
	if dataDir == "" {
		dataDir = "data"
	}
	_ = os.MkdirAll(dataDir, 0o755)
	saEmail := strings.ToLower(strings.TrimSpace(superAdminEmail))
	if saEmail == "" {
		saEmail = "erkanakgun@gmail.com"
	}

	m := &Manager{
		dataDir:         dataDir,
		usersFile:       filepath.Join(dataDir, "users.json"),
		secretFile:      filepath.Join(dataDir, ".session-secret"),
		superAdminEmail: saEmail,
		users:           make(map[string]*UserRecord),
	}
	m.signingKey = m.loadOrCreateSecret()
	m.loadUsers()
	return m
}

func (m *Manager) loadOrCreateSecret() []byte {
	if envSecret := strings.TrimSpace(os.Getenv("SESSION_SECRET")); envSecret != "" {
		return []byte(envSecret)
	}
	if raw, err := os.ReadFile(m.secretFile); err == nil {
		s := strings.TrimSpace(string(raw))
		if len(s) >= 32 {
			return []byte(s)
		}
	}
	buf := make([]byte, 32)
	_, _ = rand.Read(buf)
	hexSecret := hex.EncodeToString(buf)
	_ = os.WriteFile(m.secretFile, []byte(hexSecret), 0o600)
	return []byte(hexSecret)
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (m *Manager) loadUsers() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if raw, err := os.ReadFile(m.usersFile); err == nil {
		var loaded map[string]*UserRecord
		if err := json.Unmarshal(raw, &loaded); err == nil && loaded != nil {
			for k, v := range loaded {
				if v != nil {
					em := strings.ToLower(strings.TrimSpace(k))
					v.Email = em
					m.users[em] = v
				}
			}
		}
	}
	// Always ensure permanent super admin exists with RoleSuperAdmin.
	if sa, ok := m.users[m.superAdminEmail]; ok {
		sa.Role = RoleSuperAdmin
	} else {
		m.users[m.superAdminEmail] = &UserRecord{
			Email:      m.superAdminEmail,
			Name:       "Süper Admin",
			Role:       RoleSuperAdmin,
			LoginCount: 0,
		}
	}
	m.persistLocked()
}

func (m *Manager) persistLocked() {
	_ = os.MkdirAll(m.dataDir, 0o755)
	if raw, err := json.MarshalIndent(m.users, "", "  "); err == nil {
		_ = writeAtomic(m.usersFile, raw)
	}
}

func (m *Manager) SuperAdminEmail() string {
	return m.superAdminEmail
}

func (m *Manager) RecordGoogleLogin(email, name, picture string) *UserRecord {
	em := strings.ToLower(strings.TrimSpace(email))
	if em == "" {
		return nil
	}
	now := time.Now().UTC().Format(time.RFC3339)

	m.mu.Lock()
	defer m.mu.Unlock()
	u, exists := m.users[em]
	if !exists {
		role := RoleUser
		if em == m.superAdminEmail {
			role = RoleSuperAdmin
		}
		u = &UserRecord{
			Email:      em,
			Name:       strings.TrimSpace(name),
			Picture:    strings.TrimSpace(picture),
			Role:       role,
			LoginCount: 1,
			FirstLogin: now,
			LastLogin:  now,
		}
		m.users[em] = u
	} else {
		if strings.TrimSpace(name) != "" {
			u.Name = strings.TrimSpace(name)
		}
		if strings.TrimSpace(picture) != "" {
			u.Picture = strings.TrimSpace(picture)
		}
		if em == m.superAdminEmail {
			u.Role = RoleSuperAdmin
		} else if u.Role == "" {
			u.Role = RoleUser
		}
		if u.FirstLogin == "" {
			u.FirstLogin = now
		}
		u.LoginCount++
		u.LastLogin = now
	}
	m.persistLocked()
	cp := *u
	return &cp
}

func (m *Manager) GetUser(email string) *UserRecord {
	em := strings.ToLower(strings.TrimSpace(email))
	m.mu.RLock()
	defer m.mu.RUnlock()
	u, ok := m.users[em]
	if !ok || u == nil {
		return nil
	}
	cp := *u
	if cp.Email == m.superAdminEmail {
		cp.Role = RoleSuperAdmin
	}
	return &cp
}

func roleOrder(role string) int {
	switch role {
	case RoleSuperAdmin:
		return 0
	case RoleAdmin:
		return 1
	default:
		return 2
	}
}

func (m *Manager) ListUsers() []UserRecord {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]UserRecord, 0, len(m.users))
	for _, u := range m.users {
		cp := *u
		if cp.Email == m.superAdminEmail {
			cp.Role = RoleSuperAdmin
		}
		out = append(out, cp)
	}
	sort.Slice(out, func(i, j int) bool {
		if roleOrder(out[i].Role) != roleOrder(out[j].Role) {
			return roleOrder(out[i].Role) < roleOrder(out[j].Role)
		}
		if out[i].LastLogin != out[j].LastLogin {
			return out[i].LastLogin > out[j].LastLogin
		}
		return out[i].Email < out[j].Email
	})
	return out
}

func (m *Manager) SetUserRole(targetEmail, role string) (*UserRecord, error) {
	em := strings.ToLower(strings.TrimSpace(targetEmail))
	if em == "" || !strings.Contains(em, "@") {
		return nil, errors.New("Geçerli bir Google e-posta adresi girin.")
	}
	if em == m.superAdminEmail {
		return nil, errors.New("Süper Admin rolü değiştirilemez.")
	}
	if role != RoleAdmin && role != RoleUser {
		return nil, errors.New("Geçersiz rol. Sadece 'admin' veya 'user' atanabilir.")
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	u, exists := m.users[em]
	if !exists {
		u = &UserRecord{
			Email:      em,
			Name:       em,
			Role:       role,
			LoginCount: 0,
		}
		m.users[em] = u
	} else {
		u.Role = role
	}
	m.persistLocked()
	cp := *u
	return &cp, nil
}

func (m *Manager) sign(data string) string {
	mac := hmac.New(sha256.New, m.signingKey)
	_, _ = mac.Write([]byte(data))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (m *Manager) IssueToken(email string) string {
	payload := tokenPayload{
		Email: strings.ToLower(strings.TrimSpace(email)),
		Exp:   time.Now().Add(7 * 24 * time.Hour).Unix(),
	}
	raw, _ := json.Marshal(payload)
	b64 := base64.RawURLEncoding.EncodeToString(raw)
	sig := m.sign(b64)
	return b64 + "." + sig
}

func (m *Manager) VerifyToken(token string) (*UserRecord, error) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 2 {
		return nil, errors.New("Geçersiz oturum anahtarı.")
	}
	expectedSig := m.sign(parts[0])
	if !hmac.Equal([]byte(parts[1]), []byte(expectedSig)) {
		return nil, errors.New("Oturum imzası doğrulanamadı.")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, errors.New("Oturum verisi çözümlenemedi.")
	}
	var payload tokenPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, errors.New("Oturum verisi geçersiz.")
	}
	if time.Now().Unix() > payload.Exp {
		return nil, errors.New("Oturum süresi doldu.")
	}
	u := m.GetUser(payload.Email)
	if u == nil {
		return nil, errors.New("Kullanıcı bulunamadı.")
	}
	return u, nil
}

func IsAdminRole(role string) bool {
	return role == RoleSuperAdmin || role == RoleAdmin
}

// VerifyGoogleIDToken validates a Google Identity Services ID token via Google's tokeninfo endpoint.
func VerifyGoogleIDToken(idToken, expectedClientID string) (email, name, picture string, err error) {
	tok := strings.TrimSpace(idToken)
	if tok == "" {
		return "", "", "", errors.New("Google token boş.")
	}
	client := &http.Client{Timeout: 10 * time.Second}
	endpoint := "https://oauth2.googleapis.com/tokeninfo?id_token=" + url.QueryEscape(tok)
	resp, err := client.Get(endpoint)
	if err != nil {
		return "", "", "", fmt.Errorf("Google doğrulama servisine ulaşılamadı: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", "", errors.New("Google kimlik doğrulama başarısız (geçersiz token).")
	}

	var info struct {
		Aud           string `json:"aud"`
		Email         string `json:"email"`
		EmailVerified any    `json:"email_verified"`
		Name          string `json:"name"`
		Picture       string `json:"picture"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return "", "", "", errors.New("Google yanıtı çözümlenemedi.")
	}
	if expectedClientID != "" && info.Aud != expectedClientID {
		return "", "", "", errors.New("Google token hedef uygulama (aud) uyuşmuyor.")
	}
	verified := false
	switch v := info.EmailVerified.(type) {
	case bool:
		verified = v
	case string:
		verified = strings.EqualFold(v, "true")
	}
	if !verified {
		return "", "", "", errors.New("Google e-posta adresi doğrulanmamış.")
	}
	if strings.TrimSpace(info.Email) == "" {
		return "", "", "", errors.New("Google e-posta bilgisi alınamadı.")
	}
	return strings.ToLower(strings.TrimSpace(info.Email)), strings.TrimSpace(info.Name), strings.TrimSpace(info.Picture), nil
}
