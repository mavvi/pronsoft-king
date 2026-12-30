package auth

import (
	"testing"
)

func TestSuperAdminSeedAndImmutability(t *testing.T) {
	dir := t.TempDir()
	m := NewManager(dir, "erkanakgun@gmail.com")

	sa := m.GetUser("erkanakgun@gmail.com")
	if sa == nil || sa.Role != RoleSuperAdmin {
		t.Fatalf("expected seeded super admin, got %+v", sa)
	}

	if _, err := m.SetUserRole("ERKANAKGUN@GMAIL.COM", RoleUser); err == nil {
		t.Fatalf("expected error when attempting to demote super admin")
	}
}

func TestUserRolesPreAuthAndPersistence(t *testing.T) {
	dir := t.TempDir()
	m := NewManager(dir, "erkanakgun@gmail.com")

	// Pre-authorize a Google email before first login
	pre, err := m.SetUserRole("Arkadas@Gmail.com", RoleAdmin)
	if err != nil || pre.Role != RoleAdmin || pre.LoginCount != 0 {
		t.Fatalf("unexpected pre-authorized user: %+v err=%v", pre, err)
	}

	// First login preserves admin role and increments login count
	u := m.RecordGoogleLogin("arkadas@gmail.com", "Arkadaş", "https://example.com/p.png")
	if u.Role != RoleAdmin || u.LoginCount != 1 {
		t.Fatalf("expected admin role preserved after login, got %+v", u)
	}

	// Normal user login
	u2 := m.RecordGoogleLogin("oyuncu@gmail.com", "Oyuncu", "")
	if u2.Role != RoleUser {
		t.Fatalf("expected RoleUser, got %+v", u2)
	}

	// Reload from disk
	m2 := NewManager(dir, "erkanakgun@gmail.com")
	if got := m2.GetUser("arkadas@gmail.com"); got == nil || got.Role != RoleAdmin {
		t.Fatalf("expected persisted admin role, got %+v", got)
	}

	// Demote admin back to user
	if demoted, err := m2.SetUserRole("arkadas@gmail.com", RoleUser); err != nil || demoted.Role != RoleUser {
		t.Fatalf("expected demoted user, got %+v err=%v", demoted, err)
	}
}

func TestTokenIssueVerifyAndTamper(t *testing.T) {
	dir := t.TempDir()
	m := NewManager(dir, "erkanakgun@gmail.com")
	m.RecordGoogleLogin("erkanakgun@gmail.com", "Erkan", "")

	tok := m.IssueToken("erkanakgun@gmail.com")
	u, err := m.VerifyToken(tok)
	if err != nil || u.Email != "erkanakgun@gmail.com" || u.Role != RoleSuperAdmin {
		t.Fatalf("expected valid super_admin token, got %+v err=%v", u, err)
	}

	if _, err := m.VerifyToken(tok + "tampered"); err == nil {
		t.Fatalf("expected tampered token rejected")
	}
}
