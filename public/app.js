let soundEnabled = true;
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
    if (!soundEnabled) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(type === 'card' ? 440 : 880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById('sound-toggle');
    if (btn) btn.innerText = `Ses: ${soundEnabled ? 'Açık' : 'Kapalı'}`;
}

function startNewGame(totalHands = 20) {
    console.log(`${totalHands} el oyun başlatılıyor...`);
    closeModal('new-game-modal');
    // Oyun motoru başlatma mantığı buraya gelecek
}

function selectContract(type) {
    console.log("Seçilen Kontrat:", type);
    document.getElementById('contract-modal').style.display = 'none';
    // Oyun döngüsünü başlat
    playRound();
}

function getHint() {
    // gameState'in global veya erişilebilir olduğunu varsayıyoruz
    const hint = KingEngine.getSmartHint(window.gameState, 0);
    if (hint.card) {
        alert(`İpucu: ${hint.message}`);
        // Burada kartı vurgulama mantığı eklenebilir
    }
}


function botMove(botName) {
    playSound('card');
    console.log(`Bot ${botName} hamle yapıyor...`);
}

function openModal(id) { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

document.addEventListener('DOMContentLoaded', () => {
    console.log("Pronsoft King Başlatılıyor...");
});
