package league

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

type PlayerStats struct {
	Points      int    `json:"points"`
	GamesPlayed int    `json:"gamesPlayed"`
	Wins        int    `json:"wins"`
	BestScore   int    `json:"bestScore"`
	LastPlayed  string `json:"lastPlayed"`
}

type LeaderboardEntry struct {
	Rank        int    `json:"rank"`
	Name        string `json:"name"`
	Points      int    `json:"points"`
	GamesPlayed int    `json:"gamesPlayed"`
	Wins        int    `json:"wins"`
	BestScore   int    `json:"bestScore"`
	LastPlayed  string `json:"lastPlayed"`
}

type Manager struct {
	mu          sync.RWMutex
	dataDir     string
	legacyFile  string
	statsFile   string
	stats       map[string]*PlayerStats
}

func NewManager(dataDir string) *Manager {
	if dataDir == "" {
		dataDir = "data"
	}
	_ = os.MkdirAll(dataDir, 0o755)
	m := &Manager{
		dataDir:    dataDir,
		legacyFile: filepath.Join(dataDir, "league.json"),
		statsFile:  filepath.Join(dataDir, "league-stats.json"),
		stats:      make(map[string]*PlayerStats),
	}
	m.load()
	return m
}

func (m *Manager) load() {
	m.mu.Lock()
	defer m.mu.Unlock()

	if raw, err := os.ReadFile(m.statsFile); err == nil {
		var loaded map[string]*PlayerStats
		if err := json.Unmarshal(raw, &loaded); err == nil && loaded != nil {
			m.stats = loaded
		}
	}

	// Merge any players from legacy league.json (map[name]points) without losing history.
	if raw, err := os.ReadFile(m.legacyFile); err == nil {
		var legacy map[string]int
		if err := json.Unmarshal(raw, &legacy); err == nil {
			for name, pts := range legacy {
				name = strings.TrimSpace(name)
				if name == "" {
					continue
				}
				if _, exists := m.stats[name]; !exists {
					m.stats[name] = &PlayerStats{
						Points:      pts,
						GamesPlayed: 0,
						Wins:        0,
						BestScore:   pts,
						LastPlayed:  "",
					}
				}
			}
		}
	}
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (m *Manager) persistLocked() {
	_ = os.MkdirAll(m.dataDir, 0o755)
	if raw, err := json.MarshalIndent(m.stats, "", "  "); err == nil {
		_ = writeAtomic(m.statsFile, raw)
	}
	legacy := make(map[string]int, len(m.stats))
	for name, s := range m.stats {
		legacy[name] = s.Points
	}
	if raw, err := json.MarshalIndent(legacy, "", "  "); err == nil {
		_ = writeAtomic(m.legacyFile, raw)
	}
}

// ComputeLeaguePoints distributes 6 league points among players finishing strictly positive (> 0).
// 1 positive -> +6 | 2 positives -> +3 each | 3 positives -> +2 each | 4 positives -> +1 each | 0 -> 0.
func ComputeLeaguePoints(scores [4]int) [4]int {
	var awarded [4]int
	posIdx := make([]int, 0, 4)
	for i := 0; i < 4; i++ {
		if scores[i] > 0 {
			posIdx = append(posIdx, i)
		}
	}
	perPlayer := 0
	switch len(posIdx) {
	case 1:
		perPlayer = 6
	case 2:
		perPlayer = 3
	case 3:
		perPlayer = 2
	case 4:
		perPlayer = 1
	}
	for _, idx := range posIdx {
		awarded[idx] = perPlayer
	}
	return awarded
}

func (m *Manager) RecordGame(playerName string, leaguePoints int, gameScore int, won bool) {
	name := strings.TrimSpace(playerName)
	if name == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	s, exists := m.stats[name]
	if !exists {
		s = &PlayerStats{
			BestScore: gameScore,
		}
		m.stats[name] = s
	} else if s.GamesPlayed == 0 || gameScore > s.BestScore {
		s.BestScore = gameScore
	}
	s.Points += leaguePoints
	s.GamesPlayed++
	if won {
		s.Wins++
	}
	s.LastPlayed = time.Now().UTC().Format(time.RFC3339)
	m.persistLocked()
}

func (m *Manager) GetLeaderboard() []LeaderboardEntry {
	m.mu.RLock()
	defer m.mu.RUnlock()
	entries := make([]LeaderboardEntry, 0, len(m.stats))
	for name, s := range m.stats {
		entries = append(entries, LeaderboardEntry{
			Name:        name,
			Points:      s.Points,
			GamesPlayed: s.GamesPlayed,
			Wins:        s.Wins,
			BestScore:   s.BestScore,
			LastPlayed:  s.LastPlayed,
		})
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Points != entries[j].Points {
			return entries[i].Points > entries[j].Points
		}
		if entries[i].Wins != entries[j].Wins {
			return entries[i].Wins > entries[j].Wins
		}
		if entries[i].BestScore != entries[j].BestScore {
			return entries[i].BestScore > entries[j].BestScore
		}
		return entries[i].Name < entries[j].Name
	})
	for i := range entries {
		entries[i].Rank = i + 1
	}
	return entries
}

func (m *Manager) UpdatePlayer(name string, points, gamesPlayed, wins, bestScore int) error {
	clean := strings.TrimSpace(name)
	if clean == "" {
		return os.ErrInvalid
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	s, exists := m.stats[clean]
	if !exists {
		s = &PlayerStats{}
		m.stats[clean] = s
	}
	s.Points = points
	s.GamesPlayed = gamesPlayed
	s.Wins = wins
	s.BestScore = bestScore
	s.LastPlayed = time.Now().UTC().Format(time.RFC3339)
	m.persistLocked()
	return nil
}

func (m *Manager) DeletePlayer(name string) bool {
	clean := strings.TrimSpace(name)
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, exists := m.stats[clean]; !exists {
		return false
	}
	delete(m.stats, clean)
	m.persistLocked()
	return true
}

func (m *Manager) Reset() string {
	m.mu.Lock()
	defer m.mu.Unlock()
	backupName := "league-backup-" + time.Now().UTC().Format("20060102-150405") + ".json"
	if raw, err := json.MarshalIndent(m.stats, "", "  "); err == nil {
		_ = writeAtomic(filepath.Join(m.dataDir, backupName), raw)
	}
	m.stats = make(map[string]*PlayerStats)
	m.persistLocked()
	return backupName
}
