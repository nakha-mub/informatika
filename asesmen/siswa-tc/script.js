// TEMPEL URL WEB APP APPS SCRIPT ANDA DI BAWAH INI:
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyLSPNp_XJygOC0aqaPkIJg5-tf6cxqpj2y_bt_lRyGINVtRiJUTuKcxt5yEorp3kX52Q/exec";

let availableSheets = [];
let pendingExamSheet = "";
let currentExamSheet = "";
let currentQuestions = [];
let isAdminLoggedIn = sessionStorage.getItem("isAdmin") === "true";
let currentAdminSheet = "";

// Variabel Pengawasan Anti-Curang & Audio Alarm
let isExamActive = false;
let violationCount = 0;
let audioCtx = null;
let alarmInterval = null;

document.addEventListener("DOMContentLoaded", () => {
  updateAdminNavState();
  loadSheetList();
  setupAntiCheatListeners();
});

function showLoader(show, text = "Memuat data...") {
  const loader = document.getElementById("loader");
  document.getElementById("loaderText").textContent = text;
  loader.classList.toggle("hidden", !show);
}

function switchView(viewId) {
  ["viewHome", "viewExam", "viewSubmitted", "viewAdmin"].forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });
  document.getElementById(viewId).classList.remove("hidden");
}

function handleBrandClick() {
  if (isExamActive) {
    confirmLeaveExam();
  } else {
    goHome();
  }
}

function confirmLeaveExam() {
  if (confirm("Anda sedang mengerjakan ujian. Yakin ingin keluar dan membatalkan ujian?")) {
    stopExamSecurity();
    goHome();
  }
}

function goHome() {
  stopExamSecurity();
  switchView("viewHome");
  if (availableSheets.length === 0) {
    loadSheetList();
  }
}

// =========================================================================
// 1. AMBIL DAFTAR SHEET KELAS DARI SPREADSHEET
// =========================================================================
async function loadSheetList() {
  showLoader(true, "Mengambil daftar ujian kelas...");
  try {
    const res = await fetch(`${SCRIPT_URL}?action=getSheets`);
    const data = await res.json();
    if (data.status === "success") {
      availableSheets = data.sheets;
      renderHomeClasses();
      renderAdminClasses();
    } else {
      alert("Gagal memuat daftar kelas: " + data.message);
    }
  } catch (err) {
    alert("Koneksi ke Apps Script gagal. Pastikan SCRIPT_URL sudah benar dan di-deploy untuk 'Anyone'.");
  } finally {
    showLoader(false);
  }
}

function renderHomeClasses() {
  const grid = document.getElementById("classGrid");
  grid.innerHTML = "";
  availableSheets.forEach(sheetName => {
    const card = document.createElement("div");
    card.className = "class-card";
    card.innerHTML = `
      <div class="class-icon"><code>INF</code></div>
      <h3>Kelas ${escapeHtml(sheetName)}</h3>
      <span>Klik untuk memasukkan token ujian</span>
    `;
    card.onclick = () => promptExamToken(sheetName);
    grid.appendChild(card);
  });
}

// =========================================================================
// 2. MODAL TOKEN & MEMBUKA HALAMAN UJIAN PESERTA DIDIK
// =========================================================================
function promptExamToken(sheetName) {
  pendingExamSheet = sheetName;
  document.getElementById("tokenTargetClass").textContent = sheetName;
  document.getElementById("studentTokenInput").value = "";
  document.getElementById("tokenErrorMsg").classList.add("hidden");
  document.getElementById("tokenModal").classList.remove("hidden");
  setTimeout(() => document.getElementById("studentTokenInput").focus(), 100);
}

function closeTokenModal() {
  document.getElementById("tokenModal").classList.add("hidden");
  pendingExamSheet = "";
}

async function verifyTokenAndStartExam(e) {
  e.preventDefault();
  const tokenVal = document.getElementById("studentTokenInput").value.trim();
  const errBox = document.getElementById("tokenErrorMsg");

  if (!tokenVal) return;

  // Inisialisasi izin AudioContext saat user menekan tombol (syarat browser modern)
  initAudioContext();

  showLoader(true, `Memverifikasi token & memuat soal kelas ${pendingExamSheet}...`);
  try {
    const url = `${SCRIPT_URL}?action=getExam&sheet=${encodeURIComponent(pendingExamSheet)}&token=${encodeURIComponent(tokenVal)}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.status === "success") {
      currentExamSheet = pendingExamSheet;
      closeTokenModal();

      document.getElementById("examTitle").textContent = data.title || `Ujian Kelas ${currentExamSheet}`;
      document.getElementById("examSheetLabel").textContent = currentExamSheet;
      document.getElementById("inputNama").value = "";
      document.getElementById("inputKelas").value = "";

      currentQuestions = data.questions;
      renderQuestions(currentQuestions);

      // Aktifkan mode pengawasan anti-pindah tab/window
      startExamSecurity();

      switchView("viewExam");
      window.scrollTo(0, 0);
    } else {
      errBox.textContent = data.message || "Token ujian salah!";
      errBox.classList.remove("hidden");
    }
  } catch (err) {
    errBox.textContent = "Terjadi kesalahan koneksi saat memverifikasi token.";
    errBox.classList.remove("hidden");
  } finally {
    showLoader(false);
  }
}

function renderQuestions(questions) {
  const container = document.getElementById("questionsContainer");
  container.innerHTML = "";

  questions.forEach((q, index) => {
    const card = document.createElement("div");
    card.className = "gform-card";

    let optionsHtml = "";
    ["a", "b", "c", "d", "e"].forEach(optKey => {
      const optVal = q.opsi[optKey];
      if (optVal !== undefined && optVal !== "") {
        optionsHtml += `
          <label class="option-item">
            <input type="radio" name="q_${index}" value="${optKey}" required />
            <span><strong>${optKey}.</strong> ${escapeHtml(optVal)}</span>
          </label>
        `;
      }
    });

    card.innerHTML = `
      <div class="question-text">${escapeHtml(q.no)}. ${escapeHtml(q.soal)}</div>
      <div class="option-list">${optionsHtml}</div>
    `;
    container.appendChild(card);
  });
}

// =========================================================================
// 3. SISTEM PENGAWASAN PINDAH TAB/WINDOW & SUARA ALARM (WEB AUDIO API)
// =========================================================================
function initAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function startExamSecurity() {
  isExamActive = true;
  violationCount = 0;
  document.getElementById("violationCount").textContent = "0";
}

function stopExamSecurity() {
  isExamActive = false;
  stopAlarmSound();
  document.getElementById("cheatAlertModal").classList.add("hidden");
}

function setupAntiCheatListeners() {
  // Deteksi saat siswa berpindah tab atau minimize browser
  document.addEventListener("visibilitychange", () => {
    if (isExamActive && document.hidden) {
      triggerAntiCheatAlarm();
    }
  });

  // Deteksi saat siswa berpindah ke window/aplikasi lain (Alt+Tab / klik luar browser)
  window.addEventListener("blur", () => {
    if (isExamActive) {
      triggerAntiCheatAlarm();
    }
  });
}

function triggerAntiCheatAlarm() {
  violationCount++;
  document.getElementById("violationCount").textContent = violationCount;
  document.getElementById("cheatAlertModal").classList.remove("hidden");
  playAlarmSound();
}

function playAlarmSound() {
  initAudioContext();
  if (!audioCtx) return;

  // Cegah interval ganda jika alarm sudah berbunyi
  if (alarmInterval) return;

  const beepSirine = () => {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "sawtooth";
    const now = audioCtx.currentTime;
    // Efek sirine naik-turun frekuensi (880Hz ke 1320Hz)
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.linearRampToValueAtTime(1320, now + 0.25);
    osc.frequency.linearRampToValueAtTime(880, now + 0.5);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.55);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.55);
  };

  beepSirine();
  alarmInterval = setInterval(beepSirine, 650);
}

function stopAlarmSound() {
  if (alarmInterval) {
    clearInterval(alarmInterval);
    alarmInterval = null;
  }
}

function acknowledgeAlarm() {
  stopAlarmSound();
  document.getElementById("cheatAlertModal").classList.add("hidden");
}

// =========================================================================
// 4. KIRIM JAWABAN PESERTA DIDIK KE KOLOM K - X
// =========================================================================
async function submitExamAnswers(e) {
  e.preventDefault();
  const nama = document.getElementById("inputNama").value.trim();
  const kelas = document.getElementById("inputKelas").value.trim();

  if (!nama || !kelas) {
    alert("Harap isi Nama Peserta Didik dan Kelas terlebih dahulu.");
    return;
  }

  const answers = [];
  for (let i = 0; i < currentQuestions.length; i++) {
    const selected = document.querySelector(`input[name="q_${i}"]:checked`);
    answers.push(selected ? selected.value : "");
  }

  showLoader(true, "Mengirim jawaban Anda ke server...");
  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "submitExam",
        sheet: currentExamSheet,
        nama: nama,
        kelas: kelas,
        answers: answers
      })
    });
    const result = await res.json();
    if (result.status === "success") {
      // Matikan pengawasan & alarm karena ujian sudah selesai dikirim
      stopExamSecurity();

      document.getElementById("submitSummary").textContent =
        `Terima kasih, ${nama} (${kelas}). Jawaban Anda untuk tingkat kelas ${currentExamSheet} telah tersimpan.`;
      switchView("viewSubmitted");
    } else {
      alert("Gagal menyimpan jawaban: " + result.message);
    }
  } catch (err) {
    alert("Gagal terhubung ke server saat mengirim jawaban.");
  } finally {
    showLoader(false);
  }
}

// =========================================================================
// 5. LOGIN, KELOLA TOKEN, & MENU ADMIN
// =========================================================================
function updateAdminNavState() {
  document.getElementById("btnLogoutAdmin").classList.toggle("hidden", !isAdminLoggedIn);
}

function openAdminAccess() {
  if (isExamActive) {
    alert("Selesaikan atau keluar dari ujian terlebih dahulu sebelum membuka Menu Admin.");
    return;
  }

  if (isAdminLoggedIn) {
    switchView("viewAdmin");
    renderAdminClasses();
    fetchCurrentTokenForAdmin();
  } else {
    document.getElementById("loginErrorMsg").classList.add("hidden");
    document.getElementById("adminUser").value = "";
    document.getElementById("adminPass").value = "";
    document.getElementById("loginModal").classList.remove("hidden");
  }
}

function closeLoginModal() {
  document.getElementById("loginModal").classList.add("hidden");
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const username = document.getElementById("adminUser").value.trim();
  const password = document.getElementById("adminPass").value.trim();
  const errBox = document.getElementById("loginErrorMsg");

  showLoader(true, "Memverifikasi akun admin...");
  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "loginAdmin",
        username: username,
        password: password
      })
    });
    const data = await res.json();
    if (data.status === "success") {
      isAdminLoggedIn = true;
      sessionStorage.setItem("isAdmin", "true");
      updateAdminNavState();
      closeLoginModal();
      switchView("viewAdmin");
      renderAdminClasses();
      document.getElementById("adminTokenInput").value = data.token || "";
    } else {
      errBox.textContent = data.message;
      errBox.classList.remove("hidden");
    }
  } catch (err) {
    errBox.textContent = "Gagal menghubungi server autentikasi.";
    errBox.classList.remove("hidden");
  } finally {
    showLoader(false);
  }
}

async function fetchCurrentTokenForAdmin() {
  try {
    const res = await fetch(`${SCRIPT_URL}?action=getToken`);
    const data = await res.json();
    if (data.status === "success") {
      document.getElementById("adminTokenInput").value = data.token || "";
    }
  } catch (err) {
    console.error("Gagal mengambil token saat ini", err);
  }
}

async function saveNewToken() {
  const newToken = document.getElementById("adminTokenInput").value.trim();
  const hintEl = document.getElementById("tokenStatusMsg");

  if (!newToken) {
    alert("Token tidak boleh kosong!");
    return;
  }

  showLoader(true, "Menyimpan token ujian baru...");
  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "updateToken",
        newToken: newToken
      })
    });
    const data = await res.json();
    if (data.status === "success") {
      hintEl.textContent = `✔ Token aktif diperbarui menjadi: ${data.token}`;
      hintEl.style.color = "#16a34a";
      alert("Token ujian berhasil diperbarui di Spreadsheet!");
    } else {
      alert("Gagal mengganti token: " + data.message);
    }
  } catch (err) {
    alert("Terjadi kesalahan koneksi saat menyimpan token.");
  } finally {
    showLoader(false);
  }
}

function logoutAdmin() {
  isAdminLoggedIn = false;
  sessionStorage.removeItem("isAdmin");
  updateAdminNavState();
  document.getElementById("adminResultPanel").classList.add("hidden");
  goHome();
}

function renderAdminClasses() {
  const grid = document.getElementById("adminClassGrid");
  grid.innerHTML = "";
  availableSheets.forEach(sheetName => {
    const card = document.createElement("div");
    card.className = `class-card ${currentAdminSheet === sheetName ? "active-sheet" : ""}`;
    card.innerHTML = `
      <div class="class-icon"><code>INF</code></div>
      <h3>Hasil Kelas ${escapeHtml(sheetName)}</h3>
      <span>Klik untuk lihat & koreksi nilai</span>
    `;
    card.onclick = () => loadAdminResults(sheetName);
    grid.appendChild(card);
  });
}

// =========================================================================
// 6. TAMPILKAN HASIL CROSSCHECK & UBAH SKOR MANUAL DI ADMIN
// =========================================================================
async function loadAdminResults(sheetName) {
  currentAdminSheet = sheetName;
  renderAdminClasses();
  showLoader(true, `Memuat hasil peserta didik kelas ${sheetName}...`);

  try {
    const res = await fetch(`${SCRIPT_URL}?action=getAdminResults&sheet=${encodeURIComponent(sheetName)}`);
    const data = await res.json();
    if (data.status === "success") {
      document.getElementById("adminExamTitle").textContent = data.title || `Hasil Ujian ${sheetName}`;
      document.getElementById("adminSheetBadge").textContent = `Sheet: ${sheetName}`;
      renderAdminTable(data.results);
      document.getElementById("adminResultPanel").classList.remove("hidden");
    } else {
      alert(data.message);
    }
  } catch (err) {
    alert("Gagal memuat data hasil ujian.");
  } finally {
    showLoader(false);
  }
}

function reloadCurrentAdminSheet() {
  if (currentAdminSheet) loadAdminResults(currentAdminSheet);
}

function renderAdminTable(results) {
  const tbody = document.getElementById("adminTableBody");
  tbody.innerHTML = "";

  if (results.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px;">Belum ada peserta didik yang mengirimkan jawaban pada sheet ini.</td></tr>`;
    return;
  }

  results.forEach(item => {
    const pillsHtml = item.details.map((d, idx) => {
      const cls = d.benar ? "ans-correct" : "ans-wrong";
      const jwbDisplay = d.jawaban ? d.jawaban.toUpperCase() : "-";
      const kncDisplay = d.kunci ? d.kunci.toUpperCase() : "?";
      return `<span class="ans-pill ${cls}" title="No.${idx+1} | Poin: ${d.poin}">
        ${idx + 1}:${jwbDisplay}(${kncDisplay})
      </span>`;
    }).join("");

    const activeScore = item.skorTersimpan !== "" ? item.skorTersimpan : item.skorOtomatis;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(item.no)}</td>
      <td><strong>${escapeHtml(item.nama)}</strong></td>
      <td>${escapeHtml(item.kelas)}</td>
      <td><div class="ans-badges">${pillsHtml}</div></td>
      <td><strong>${item.skorOtomatis}</strong></td>
      <td>
        <div class="score-edit-box">
          <input type="number" class="score-input" id="score_row_${item.rowNumber}" value="${activeScore}" />
          <button class="btn-save-score" onclick="saveManualScore(${item.rowNumber})">Simpan</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function saveManualScore(rowNumber) {
  const inputEl = document.getElementById(`score_row_${rowNumber}`);
  const newScore = inputEl.value;

  if (newScore === "") {
    alert("Nilai tidak boleh kosong.");
    return;
  }

  showLoader(true, "Menyimpan perubahan nilai ke Spreadsheet...");
  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "updateScore",
        sheet: currentAdminSheet,
        rowNumber: rowNumber,
        newScore: Number(newScore)
      })
    });
    const data = await res.json();
    if (data.status === "success") {
      alert("Nilai berhasil diperbarui di Spreadsheet!");
    } else {
      alert("Gagal memperbarui nilai: " + data.message);
    }
  } catch (err) {
    alert("Terjadi kesalahan koneksi saat menyimpan nilai.");
  } finally {
    showLoader(false);
  }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
