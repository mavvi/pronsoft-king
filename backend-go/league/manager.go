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

func (m *Manager) RecordGame(playerName string, score int, won bool) {
	name := strings.TrimSpace(playerName)
	if name == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	s, exists := m.stats[name]
	if !exists {
		s = &PlayerStats{
			BestScore: score,
		}
		m.stats[name] = s
	} else if s.GamesPlayed == 0 && score > s.BestScore {
		s.BestScore = score
	} else if score > s.BestScore {
		s.BestScore = score
	}
	s.Points += score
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
