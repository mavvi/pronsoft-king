package league

import (
	"os"
	"path/filepath"
	"testing"
)

func TestComputeLeaguePoints(t *testing.T) {
	cases := []struct {
		name   string
		scores [4]int
		want   [4]int
	}{
		{"one positive", [4]int{400, -100, -150, -150}, [4]int{6, 0, 0, 0}},
		{"two positives", [4]int{250, 150, -200, -200}, [4]int{3, 3, 0, 0}},
		{"three positives", [4]int{100, 80, 20, -200}, [4]int{2, 2, 2, 0}},
		{"four positives", [4]int{10, 20, 30, 40}, [4]int{1, 1, 1, 1}},
		{"zero positives", [4]int{0, 0, 0, 0}, [4]int{0, 0, 0, 0}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := ComputeLeaguePoints(tc.scores)
			if got != tc.want {
				t.Fatalf("ComputeLeaguePoints(%v) = %v, want %v", tc.scores, got, tc.want)
			}
		})
	}
}

func TestLegacyImportAndRecordPersistence(t *testing.T) {
	dir := t.TempDir()
	legacy := []byte(`{"Ali": 9, "Veli": 3}`)
	if err := os.WriteFile(filepath.Join(dir, "league.json"), legacy, 0o644); err != nil {
		t.Fatalf("write legacy: %v", err)
	}

	m := NewManager(dir)
	lb := m.GetLeaderboard()
	if len(lb) != 2 || lb[0].Name != "Ali" || lb[0].Points != 9 || lb[0].Rank != 1 {
		t.Fatalf("unexpected legacy leaderboard: %+v", lb)
	}

	m.RecordGame("Ayşe", 6, 500, true)
	m.RecordGame("Veli", 3, 250, true)

	m2 := NewManager(dir)
	lb2 := m2.GetLeaderboard()
	if len(lb2) != 3 {
		t.Fatalf("expected 3 entries, got %d", len(lb2))
	}
	if lb2[0].Name != "Ali" || lb2[0].Points != 9 {
		t.Fatalf("expected Ali first with 9 league pts, got %+v", lb2[0])
	}
	if lb2[1].Name != "Ayşe" || lb2[1].Points != 6 || lb2[1].BestScore != 500 || lb2[1].Wins != 1 {
		t.Fatalf("expected Ayşe second with 6 league pts and best 500, got %+v", lb2[1])
	}
	if lb2[2].Name != "Veli" || lb2[2].Points != 6 || lb2[2].BestScore != 250 || lb2[2].Wins != 1 {
		t.Fatalf("expected Veli third with 6 league pts and best 250, got %+v", lb2[2])
	}

	if err := m2.UpdatePlayer("Ali", 18, 3, 3, 600); err != nil {
		t.Fatalf("UpdatePlayer failed: %v", err)
	}
	if lb3 := m2.GetLeaderboard(); lb3[0].Name != "Ali" || lb3[0].Points != 18 {
		t.Fatalf("expected Ali updated to 18 pts, got %+v", lb3)
	}

	if !m2.DeletePlayer("Veli") {
		t.Fatalf("expected DeletePlayer(Veli) true")
	}
	if len(m2.GetLeaderboard()) != 2 {
		t.Fatalf("expected 2 entries after delete")
	}

	backup := m2.Reset()
	if backup == "" || len(m2.GetLeaderboard()) != 0 {
		t.Fatalf("expected empty leaderboard after reset, backup=%q", backup)
	}
}
