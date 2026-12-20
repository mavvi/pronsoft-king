document.addEventListener('DOMContentLoaded', () => {
    console.log("Pronsoft King Başlatılıyor...");
    startNewGame();
});

function startNewGame() {
    console.log("Yeni oyun başlatılıyor...");
    const modals = document.querySelectorAll('.modal');
    modals.forEach(m => m.style.display = 'none');
    document.getElementById('contract-modal').style.display = 'flex';
}

function selectContract(type) {
    console.log("Seçilen Kontrat:", type);
    document.getElementById('contract-modal').style.display = 'none';
    // Oyun döngüsünü başlat
    playRound();
}

function playRound() {
    console.log("El başlıyor...");
    // Bot hamlelerini simüle et
    setTimeout(() => botMove('Batı'), 450);
    setTimeout(() => botMove('Kuzey'), 900);
    setTimeout(() => botMove('Doğu'), 1350);
}

function botMove(botName) {
    console.log(`Bot ${botName} hamle yapıyor...`);
}

function openModal(id) { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
