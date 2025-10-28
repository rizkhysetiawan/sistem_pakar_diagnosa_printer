// Variabel global untuk menyimpan knowledge base
let knowledgeBase = null;

// Fungsi untuk menampilkan modal hasil
function tampilkanModal(judul, isi) {
    // Mengakses elemen Modal menggunakan ID
    const modal = document.getElementById("myModal");
    const resultText = document.getElementById("diagnosis-result-text");
    const modalTitle = document.getElementById("modal-title"); // Menggunakan ID yang diperbaiki
    
    if (!modal || !resultText || !modalTitle) {
        // Fallback jika elemen tidak ditemukan
        console.error("Kesalahan: Elemen Modal (ID) tidak ditemukan. Menampilkan alert sebagai fallback.");
        alert(`Diagnosis Selesai!\n${judul}\n\n${isi}`);
        return;
    }

    // Mengisi konten modal
    modalTitle.innerHTML = judul;
    resultText.textContent = isi; 
    
    // Tampilkan modal
    modal.style.display = "block";
}

// Fungsi untuk menyembunyikan modal
function sembunyikanModal() {
    const modal = document.getElementById("myModal");
    if (modal) {
        modal.style.display = "none";
    }
}

// Event listener untuk tombol close (x) dan area luar modal
document.addEventListener('DOMContentLoaded', () => {
    // Menutup modal ketika tombol (x) di-klik menggunakan ID yang diperbaiki
    const closeButton = document.getElementById("close-modal");
    if (closeButton) {
        closeButton.onclick = sembunyikanModal;
    }

    // Menutup modal ketika pengguna mengklik di luar modal
    window.onclick = function(event) {
        const modal = document.getElementById("myModal");
        if (event.target == modal) {
            sembunyikanModal();
        }
    }
});

// Fungsi asinkron untuk memuat data dari file JSON
async function muatDaftarGejala() {
    try {
        const response = await fetch('knowladge_base.json');
        
        if (!response.ok) {
            throw new Error(`Gagal memuat data: ${response.status}`);
        }
        
        knowledgeBase = await response.json();
        const kategoriTarget = knowledgeBase.data_diagnosa_printer.gejala;
        
        tampilkanGejala(kategoriTarget);

        // Tambahkan event listener untuk form setelah data dimuat
        document.getElementById('form-diagnosa').addEventListener('submit', engine);
        
    } catch (error) {
        console.error("Terjadi kesalahan saat memuat atau menampilkan gejala:", error);
        // Jika gagal, tampilkan pesan error di modal atau langsung di HTML
        document.getElementById('daftar-gejala').innerHTML = `<p style="color: red;">Gagal memuat data gejala: ${error.message}</p>`;
    }
}

// FUNGSI INI YANG DIPERBAIKI: HILANGKAN TAMPILAN KODE GEJALA
function tampilkanGejala(gejala) {
    const daftarGejalaContainer = document.getElementById('daftar-gejala');
    
    // Header List
    let htmlContent = '<div class="gejala-item" style="font-weight: bold; border-bottom: 2px solid #ccc;"><span>Pilih Gejala</span><span>CF User (0-1)</span></div>';

    // Item Gejala
    const listGejala = gejala.map(item => {
        return `
            <div class="gejala-item">
                <label>
                    <input type="checkbox" name="gejala" value="${item.kode}">
                    ${item.nama}
                </label>
                <input type="number" class="cf-user-input" id="cf_user_${item.kode}" min="0" max="1" step="0.1" value="0.0" disabled>
            </div>
        `;
    }).join("");

    daftarGejalaContainer.innerHTML = htmlContent + listGejala;

    // Tambahkan event listener untuk mengaktifkan/menonaktifkan input CF User
    document.querySelectorAll('input[name="gejala"]').forEach(checkbox => {
        checkbox.addEventListener('change', function() {
            const cfUserInput = document.getElementById(`cf_user_${this.value}`);
            cfUserInput.disabled = !this.checked;
            // Set default CF User ke 0.8 jika dicentang, 0.0 jika tidak
            cfUserInput.value = this.checked ? '0.8' : '0.0'; 
        });
    });
}
// AKHIR PERBAIKAN FUNGSI

// Fungsi utama mesin inferensi (Certainty Factor)
function engine(event) {
    event.preventDefault(); // Mencegah submit form bawaan

    if (!knowledgeBase) {
        tampilkanModal("Gagal Diagnosa", "Knowledge Base belum dimuat.");
        return;
    }

    const form = event.target;
    const selectedGejalaElements = form.querySelectorAll('input[name="gejala"]:checked');
    
    if (selectedGejalaElements.length === 0) {
        tampilkanModal("Perhatian", "Pilih setidaknya satu gejala untuk diagnosa.");
        return;
    }

    // 1. Kumpulkan Gejala yang dipilih dan CF User-nya
    const selectedGejalaCF = {};
    selectedGejalaElements.forEach(checkbox => {
        const kodeGejala = checkbox.value;
        const cfUserValue = parseFloat(document.getElementById(`cf_user_${kodeGejala}`).value);
        // Hanya masukkan gejala yang CF User-nya > 0
        if (cfUserValue > 0) {
            selectedGejalaCF[kodeGejala] = cfUserValue;
        }
    });

    if (Object.keys(selectedGejalaCF).length === 0) {
        tampilkanModal("Perhatian", "Semua gejala yang dicentang memiliki CF User 0. Diagnosa dibatalkan.");
        return;
    }


    const rules = knowledgeBase.data_diagnosa_printer.aturan;
    const kerusakanList = knowledgeBase.data_diagnosa_printer.kerusakan;
    const finalCFResults = {}; // { K01: 0.x, K02: 0.y, ... }

    // 2. Iterasi setiap Rule untuk mendapatkan CF Awal
    rules.forEach(rule => {
        // Cek apakah SEMUA gejala dalam rule ada dalam selectedGejalaCF
        const isRuleApplicable = rule.gejala.every(kodeG => selectedGejalaCF.hasOwnProperty(kodeG));
        
        if (isRuleApplicable) {
            
            // Logika AND/Min untuk CF Gejala pada Antecedent Rule (CF[E] = min(CF[E1], CF[E2], ...))
            const minCFUser = rule.gejala.reduce((min, kode) => Math.min(min, selectedGejalaCF[kode]), 1.0); 
            
            // Hitung CF Rule Tunggal (CF[H,E] = CF[E] * CF[Rule])
            const cfRule = minCFUser * rule.cf_pakar;

            const kodeKerusakan = rule.kode_kerusakan;

            // 3. Kombinasikan CF untuk Kerusakan yang Sama
            if (!finalCFResults[kodeKerusakan]) {
                // CF Pertama untuk kerusakan ini
                finalCFResults[kodeKerusakan] = cfRule;
            } else {
                // Kombinasi CF (CF_Combine = CF_Lama + CF_Baru * (1 - CF_Lama))
                let cfLama = finalCFResults[kodeKerusakan];
                let cfBaru = cfRule;
                // Rumus kombinasi hanya berlaku jika CF1 dan CF2 >= 0
                let cfCombine = cfLama + (cfBaru * (1 - cfLama));
                finalCFResults[kodeKerusakan] = cfCombine;
            }
        }
    });

    // 4. Proses Hasil Akhir
    let resultMessage = "Daftar Hasil (Terurut):\n";
    let finalDiagnosis = "Tidak ditemukan kerusakan yang relevan (CF < 5%).";
    let highestCF = 0;
    
    // Sortir hasil berdasarkan nilai CF tertinggi
    const sortedResults = Object.entries(finalCFResults)
        .filter(([, cf]) => cf > 0.05) // Filter: hanya tampilkan yang keyakinannya di atas 5%
        .sort(([, cfA], [, cfB]) => cfB - cfA); // Urutkan menurun

    if (sortedResults.length > 0) {
        const [kodeKerusakanTeratas, cfTeratas] = sortedResults[0];

        // Konversi kode kerusakan ke nama kerusakan
        const kerusakanTeratas = kerusakanList.find(k => k.kode === kodeKerusakanTeratas);
        const namaKerusakanTeratas = kerusakanTeratas ? kerusakanTeratas.nama : kodeKerusakanTeratas;
        const solusiKerusakanTeratas = kerusakanTeratas ? kerusakanTeratas.solusi : "Solusi tidak tersedia.";
        
        highestCF = cfTeratas;
        const persentaseKeyakinan = (cfTeratas * 100).toFixed(2);

        finalDiagnosis = `Kerusakan Teratas: ${namaKerusakanTeratas}\nPersentase Keyakinan: ${persentaseKeyakinan}%\n\nSolusi:\n${solusiKerusakanTeratas}`;

        // Tampilkan semua hasil terurut (Opsional)
        sortedResults.forEach(([kode, cf]) => {
            const nama = kerusakanList.find(k => k.kode === kode).nama;
            const persentase = (cf * 100).toFixed(2);
            resultMessage += `- ${nama} (${kode}): ${persentase}%\n`;
        });
    }

    // Tampilkan hasil di modal
    tampilkanModal("Diagnosis Selesai!", `${finalDiagnosis}\n\n---\n${resultMessage}`);
}

// Memastikan fungsi muatDaftarGejala dipanggil setelah semua elemen HTML dimuat
document.addEventListener('DOMContentLoaded', muatDaftarGejala);