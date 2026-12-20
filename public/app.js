document.addEventListener('DOMContentLoaded', () => {
    console.log("Pronsoft King Başlatılıyor...");
    
    // Basit bir modal açma testi
    const modal = document.getElementById('contract-modal');
    // modal.style.display = 'block'; // Başlangıçta göstermek için açılabilir
});

function selectContract(type) {
    console.log("Seçilen Kontrat:", type);
    document.getElementById('contract-modal').style.display = 'none';
}
