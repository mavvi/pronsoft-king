package league

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLegacyImportAndRecordPersistence(t *testing.T) {
	dir := t.TempDir()
	legacy := []byte(`{"Ali": 350, "Veli": -100}`)
	if err := os.WriteFile(filepath.Join(dir, "league.json"), legacy, 0o644); err != nil {
		t.Fatalf("write legacy: %v", err)
	}

	m := NewManager(dir)
	lb := m.GetLeaderboard()
	if len(lb) != 2 || lb[0].Name != "Ali" || lb[0].Points != 350 || lb[0].Rank != 1 {
		t.Fatalf("unexpected legacy leaderboard: %+v", lb)
	}

	m.RecordGame("Ayşe", 500, true)
	m.RecordGame("Veli", 250, true)

	// Reload from disk to verify persistence
	m2 := NewManager(dir)
	lb2 := m2.GetLeaderboard()
	if len(lb2) != 3 {
		t.Fatalf("expected 3 entries, got %d", len(lb2))
	}
	if lb2[0].Name != "Ayşe" || lb2[0].Points != 500 || lb2[0].Wins != 1 || lb2[0].GamesPlayed != 1 {
		t.Fatalf("expected Ayşe first, got %+v", lb2[0])
	}
	if lb2[1].Name != "Ali" || lb2[1].Points != 350 {
		t.Fatalf("expected Ali second, got %+v", lb2[1])
	}
	if lb2[2].Name != "Veli" || lb2[2].Points != 150 || lb2[2].Wins != 1 || lb2[2].GamesPlayed != 1 {
		t.Fatalf("expected Veli third with 150 pts, got %+v", lb2[2])
	}
}
