// Izin akses yang dibutuhkan
/**
 * @OnlyCurrentDoc
 */
// =============================================
// CODE.GS — Router Utama & Konfigurasi
// =============================================

function revokeToken() {
  var token = ScriptApp.getOAuthToken();
  var url = "https://oauth2.googleapis.com/revoke?token=" + token;
  UrlFetchApp.fetch(url, { method: "post" });
  Logger.log("Token revoked");
}

// Konfigurasi nama sheet
const SHEET_CONFIG = {
  KARYAWAN     : "Karyawan",
  TARGET_KPI   : "Target_KPI",
  REALISASI_KPI: "Realisasi_KPI",
  INSENTIF     : "Insentif",
  SLIP_GAJI    : "Slip_Gaji",
  USERS        : "Users"
};

// ========== PERBAIKAN #1: Gunakan PropertiesService untuk Spreadsheet ID ==========
// Agar lebih fleksibel dan tidak hardcoded
function getSpreadsheet() {
  const scriptProperties = PropertiesService.getScriptProperties();
  let sheetId = scriptProperties.getProperty('SPREADSHEET_ID');
  
  // Jika belum diset, gunakan ID default (untuk first time setup)
  if (!sheetId) {
    sheetId = "1pRjjt5AqzHQ_athpExqlPM2VCS6TAdHULbQbwQyEeTM";
    scriptProperties.setProperty('SPREADSHEET_ID', sheetId);
  }
  
  return SpreadsheetApp.openById(sheetId);
}

// Ambil sheet berdasarkan nama
function getSheet(sheetName) {
  return getSpreadsheet().getSheetByName(sheetName);
}

// ========== PERBAIKAN #2: doGet() - Hapus validasi session di server-side ==========
// Karena token tidak dikirim via URL, validasi session dilakukan di client-side
// Biarkan semua halaman dirender, validasi dilakukan oleh JavaScript client
function doGet(e) {
  const page = e.parameter.page || "login";

  // Halaman login selalu bisa diakses
  if (page === "login") {
    return HtmlService.createHtmlOutputFromFile("PageLogin")
      .setTitle("HR System - Login")
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  // Halaman admin — render tanpa validasi (validasi dilakukan client-side)
  if (page === "admin") {
    return HtmlService.createHtmlOutputFromFile("PageAdmin")
      .setTitle("HR System - Admin")
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  // Halaman user — render tanpa validasi (validasi dilakukan client-side)
  if (page === "user") {
    return HtmlService.createHtmlOutputFromFile("PageUser")
      .setTitle("HR System - Karyawan")
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  // Default ke login jika page tidak dikenal
  return HtmlService.createHtmlOutputFromFile("PageLogin")
    .setTitle("HR System - Login")
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Generate ID otomatis
function generateID(prefix, sheet, colIndex) {
  const data = sheet.getDataRange().getValues();
  const lastRow = data.length;
  
  if (lastRow <= 1) {
    return prefix + "001";
  }
  
  const lastID = data[lastRow - 1][colIndex];
  
  if (!lastID || lastID === "") {
    return prefix + "001";
  }
  
  const num = parseInt(lastID.toString().replace(prefix, "")) + 1;
  return prefix + num.toString().padStart(3, "0");
}

// Format angka ke Rupiah
function formatRupiah(angka) {
  return "Rp " + angka.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

// ========== PERBAIKAN #3: Perbaiki formatTanggal menggunakan timezone yang benar ==========
// Ganti Session.getScriptTimeZone() dengan Session.getTimeZone() (tersedia di server-side)
function formatTanggal(date) {
  if (!date) return "";
  const d = new Date(date);
  const timeZone = Session.getTimeZone(); // ✅ perbaikan: gunakan getTimeZone()
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return day + "/" + month + "/" + year;
}

// Ambil URL script untuk redirect
// ========== PERBAIKAN #4: getScriptUrl() tetap tanpa parameter ==========
// Fungsi ini tidak menerima parameter, client tidak boleh mengirim parameter
function getScriptUrl() {
  return ScriptApp.getService().getUrl();
}

// TAMBAHKAN FUNGSI INI SEMENTARA (hanya untuk setup)
function setSpreadsheetId() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const sheetId = "1pRjjt5AqzHQ_athpExqlPM2VCS6TAdHULbQbwQyEeTM"; // ID spreadsheet Anda
  scriptProperties.setProperty('SPREADSHEET_ID', sheetId);
  Logger.log("Spreadsheet ID telah disimpan: " + sheetId);
}

function debugUsersSheet() {
  const sheet = getSheet(SHEET_CONFIG.USERS);
  if (!sheet) {
    Logger.log("Sheet USERS tidak ditemukan!");
    return;
  }
  
  const data = sheet.getDataRange().getValues();
  Logger.log("Total baris: " + data.length);
  
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    Logger.log("Baris " + i + ": " + JSON.stringify({
      id_user: row[0],
      id_karyawan: row[1],
      nama: row[2],
      email: row[3],
      password: row[4] ? "ada" : "KOSONG",
      role: row[5],
      last_login: row[6]
    }));
    
    // Jika ada email kosong tapi bukan header
    if (i > 0 && (!row[3] || !row[4])) {
      Logger.log("⚠️ PERINGATAN: Baris " + (i+1) + " memiliki email atau password kosong!");
    }
  }
}
// =============================================
// MASTER PRODUK - FUNGSI DINAMIS
// =============================================

function getMasterProduk() {
  try {
    const sheet = getSpreadsheet().getSheetByName("Master_Produk");
    if (!sheet) return [];
    
    const data = sheet.getDataRange().getValues();
    const produk = [];
    
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (data[i][4] === "Tidak" || data[i][4] === "TIDAK") continue;
      produk.push({
        kode: data[i][0].toString().trim(),
        nama: data[i][1].toString().trim(),
        harga: Number(data[i][2]) || 0,
        kategori: data[i][3] ? data[i][3].toString().trim() : "Rokok"
      });
    }
    return produk;
  } catch(e) {
    Logger.log("getMasterProduk error: " + e.message);
    return [];
  }
}

function getProdukByKategori(kategori) {
  const all = getMasterProduk();
  const hasil = [];
  for (let i = 0; i < all.length; i++) {
    if (all[i].kategori === kategori) hasil.push(all[i]);
  }
  return hasil;
}

function getHargaProdukDinamis() {
  const produk = getMasterProduk();
  const hargaMap = {};
  for (let i = 0; i < produk.length; i++) {
    hargaMap[produk[i].nama.toUpperCase()] = produk[i].harga;
  }
  return hargaMap;
}

function getPenjualanColumns() {
  const produkRokok = getProdukByKategori("Rokok");
  const columns = ["Tanggal", "Nama_Karyawan", "Call", "EC_P1", "EC_P2"];
  
  for (let i = 0; i < produkRokok.length; i++) {
    columns.push("EC_" + produkRokok[i].kode);
    columns.push("QTY_" + produkRokok[i].kode);
  }
  
  columns.push(
    "Total_Nominal_Rokok",
    "EC_KOPI", "QTY_KOPI",
    "EC_FOX", "QTY_FOX",
    "Tunai_Gonusa",
    "NPlus"
  );
  
  return columns;
}

function ensurePenjualanStructure() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName("PENJUALAN");
  
  const requiredColumns = getPenjualanColumns();
  
  if (!sheet) {
    sheet = ss.insertSheet("PENJUALAN");
  }
  
  const currentCols = sheet.getRange(1, 1, 1, sheet.getLastColumn() || 1).getValues()[0];
  
  for (let i = 0; i < requiredColumns.length; i++) {
    if (i >= currentCols.length || currentCols[i] !== requiredColumns[i]) {
      sheet.getRange(1, i + 1).setValue(requiredColumns[i]);
    }
  }
  
  Logger.log("Struktur PENJUALAN dipastikan: " + requiredColumns.length + " kolom");
  return sheet;
}

function setupMasterProduk() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("Master_Produk");
    
    if (!sheet) {
      sheet = ss.insertSheet("Master_Produk");
      sheet.getRange(1, 1, 1, 5).setValues([["Kode", "Nama_Produk", "Harga", "Kategori", "IsActive"]]);
      
      const dataAwal = [
        ["APL", "APEL", 14500, "Rokok", "Aktif"],
        ["LPB", "LA PB", 33800, "Rokok", "Aktif"],
        ["DCK", "D COKLAT", 16400, "Rokok", "Aktif"],
        ["DSP", "D SUPER", 22900, "Rokok", "Aktif"],
        ["SC", "SCORPION", 28000, "Rokok", "Aktif"],
        ["LBD", "LA BOLD", 37400, "Rokok", "Aktif"],
        ["BC", "BROWN COFFEE", 15600, "Rokok", "Aktif"],
        ["76M", "76 MANGGA", 14600, "Rokok", "Aktif"],
        ["KT", "TEBU", 11000, "Rokok", "Aktif"],
        ["ESP", "ESPRESSO", 16300, "Rokok", "Aktif"],
        ["ESG", "ESPRESSO GOLD", 17700, "Rokok", "Aktif"],
        ["76N", "76 NANAS", 13700, "Rokok", "Aktif"],
        ["AR", "ARMOR", 9000, "Rokok", "Aktif"],
        ["LMB", "LA MANGGO BOOST", 33800, "Rokok", "Aktif"],
        ["DCM", "DC MOCCA", 16300, "Rokok", "Aktif"],
        ["DCE", "DC EXTRA", 15500, "Rokok", "Aktif"],
        ["ELT", "DC ELITE", 16400, "Rokok", "Aktif"],
        ["MK", "MUSTANG", 11000, "Rokok", "Aktif"],
        ["SNR", "SENIOR", 11700, "Rokok", "Aktif"],
        ["76R", "76 APEL ROYAL", 15300, "Rokok", "Aktif"],
        ["MLB", "MLD BS", 21900, "Rokok", "Aktif"],
        ["DSK", "DS KRETEK", 16000, "Rokok", "Aktif"],
        ["RSC", "RED SCORPION", 8000, "Rokok", "Aktif"],
        ["D_D", "DJARUM D", 13500, "Rokok", "Aktif"],
        ["TENMILD", "TEN MILD BERRY", 22000, "Rokok", "Aktif"],                
        ["KOP", "KOPI GSM", 14200, "Gonusa", "Aktif"],
        ["FOX", "FOX", 74000, "Gonusa", "Aktif"]
      ];
      
      for (let i = 0; i < dataAwal.length; i++) {
        sheet.getRange(i + 2, 1, 1, 5).setValues([dataAwal[i]]);
      }
      
      Logger.log("Sheet Master_Produk berhasil dibuat dengan " + dataAwal.length + " produk");
    } else {
      Logger.log("Sheet Master_Produk sudah ada, skip pembuatan");
    }
    
    ensurePenjualanStructure();
    Logger.log("Setup Master_Produk selesai");
    return "Sukses: Master_Produk dan PENJUALAN sudah siap";
    
  } catch(e) {
    Logger.log("setupMasterProduk error: " + e.message);
    return "Error: " + e.message;
  }
}

function testSimple() {
  var ss = getSpreadsheet();
  var sheet = ss.insertSheet("TestSheet");
  sheet.getRange("A1").setValue("Test");
  Logger.log("Sheet test berhasil dibuat: " + sheet.getName());
  ss.deleteSheet(sheet);
  Logger.log("Test selesai");
}

function debugPenjualanColumns() {
  var produk = getMasterProduk();
  Logger.log("Jumlah produk: " + produk.length);
  
  for (var i = 0; i < produk.length; i++) {
    Logger.log("Produk " + i + ": " + produk[i].kode + " - " + produk[i].nama + " - " + produk[i].kategori);
  }
  
  var columns = getPenjualanColumns();
  Logger.log("Jumlah kolom yang dibutuhkan: " + columns.length);
  Logger.log("Kolom: " + columns.join(", "));
  
  return columns;
}

function forceUpdatePenjualan() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("PENJUALAN");
    
    if (!sheet) {
      sheet = ss.insertSheet("PENJUALAN");
    }
    
    const produkRokok = getProdukByKategori("Rokok");
    Logger.log("Produk Rokok aktif: " + produkRokok.length);
    
    // Bangun header row
    const headerRow = ["Tanggal", "Nama_Karyawan", "Call", "EC_P1", "EC_P2"];
    
    for (let i = 0; i < produkRokok.length; i++) {
      headerRow.push("EC_" + produkRokok[i].kode);
      headerRow.push("QTY_" + produkRokok[i].kode);
    }
    
    headerRow.push(
      "Total_Nominal_Rokok",
      "EC_KOPI", "QTY_KOPI",
      "EC_FOX", "QTY_FOX",
      "Tunai_Gonusa",
      "NPlus"
    );
    
    // Tulis header ke baris 1
    const range = sheet.getRange(1, 1, 1, headerRow.length);
    range.setValues([headerRow]);
    
    // Set background header
    range.setBackground("#2d3748");
    range.setFontColor("#ffffff");
    range.setFontWeight("bold");
    
    Logger.log("✅ Header PENJUALAN diperbarui dengan " + headerRow.length + " kolom");
    return "Sukses: " + headerRow.length + " kolom berhasil diupdate";
    
  } catch(e) {
    Logger.log("Error: " + e.message);
    return "Error: " + e.message;
  }
}

// =============================================
// TRIGGER OTOMATIS UNTUK UPDATE STRUKTUR PENJUALAN
// =============================================

function onEdit(e) {
  // Hanya proses jika edit terjadi di sheet Master_Produk
  if (!e) return;
  
  const range = e.range;
  const sheet = range.getSheet();
  const sheetName = sheet.getName();
  
  if (sheetName === "Master_Produk") {
    // Tunggu sebentar lalu update struktur PENJUALAN
    Utilities.sleep(1000);
    ensurePenjualanStructure();
    Logger.log("✅ Struktur PENJUALAN otomatis diperbarui karena ada perubahan di Master_Produk");
  }
}

// Fungsi untuk setup trigger (jalankan SEKALI saja)
function setupAutoUpdateTrigger() {
  // Hapus trigger lama jika ada
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "onEdit") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  
  // Buat trigger baru untuk onEdit (Simple trigger sudah cukup, tidak perlu install)
  Logger.log("✅ Trigger onEdit sudah siap. Setiap edit di Master_Produk akan otomatis update PENJUALAN.");
  return "Trigger siap. Fungsi onEdit akan berjalan otomatis.";
}

function manualUpdate() {
  ensurePenjualanStructure();
  Logger.log("Manual update selesai");
}

// =============================================
// RESET DAN MUAT ULANG MASTER PRODUK
// =============================================

function resetAndReloadMasterProduk() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("Master_Produk");
    
    // Hapus sheet lama jika ada
    if (sheet) {
      ss.deleteSheet(sheet);
      Logger.log("Sheet Master_Produk lama dihapus");
    }
    
    // Buat sheet baru
    sheet = ss.insertSheet("Master_Produk");
    
    // Header
    sheet.getRange(1, 1, 1, 5).setValues([["Kode", "Nama_Produk", "Harga", "Kategori", "IsActive"]]);
    
    // Data produk baru (22 produk Rokok)
    const dataProduk = [
     ["DSP", "D SUPER", 22900, "Rokok", "Aktif"],
        ["LBD", "LA BOLD", 37400, "Rokok", "Aktif"],
        ["LPB", "LA PURPLE B", 33800, "Rokok", "Aktif"],
        ["LMB", "LA MANGGO B", 33800, "Rokok", "Aktif"],
        ["DCK", "D COKLAT", 16400, "Rokok", "Aktif"],
        ["DCE", "DC EXTRA", 15500, "Rokok", "Aktif"],
        ["DCM", "DC MOCCA", 16300, "Rokok", "Aktif"],
        ["ESP", "ESPRESSO", 16300, "Rokok", "Aktif"],
        ["ESG", "ESPRESSO GOLD", 17700, "Rokok", "Aktif"],
        ["76M", "76 MANGGA", 14600, "Rokok", "Aktif"],
        ["76N", "76 NANAS", 13700, "Rokok", "Aktif"],
        ["BC", "BROWN COFFEE", 15600, "Rokok", "Aktif"],
        ["KT", "KEMBANG TEBU", 11000, "Rokok", "Aktif"],
        ["SC", "SCORPION", 28000, "Rokok", "Aktif"],
        ["AR", "ARMOR", 9000, "Rokok", "Aktif"],
        ["APL", "76 APEL", 14500, "Rokok", "Aktif"],
        ["ELT", "DC ELITE", 16400, "Rokok", "Aktif"],
        ["MK", "MUSTANG", 11000, "Rokok", "Aktif"],
        ["SNR", "SENIOR", 11700, "Rokok", "Aktif"],
        ["76R", "76 APEL ROYAL", 15300, "Rokok", "Aktif"],
        ["MLB", "MLD BS", 21900, "Rokok", "Aktif"],
        ["DSK", "DS KRETEK", 16000, "Rokok", "Aktif"],
        ["76MR", "76 MANGGA ROYAL", 14600, "Rokok", "Aktif"],
        ["ULTIMO", "ULTIMO FILTER", 14600, "Rokok", "Aktif"],
        ["RSC", "RED SCORPION", 8000, "Rokok", "Aktif"],
        ["D_D", "DJARUM D", 13500, "Rokok", "Aktif"],
        ["BLACKM", "BLACK MATCHA 12", 15300, "Rokok", "Aktif"],        
        ["TENMILD", "TEN MILD BERRY", 22000, "Rokok", "Aktif"],                
        ["KOP", "KOPI GSM", 14200, "Gonusa", "Aktif"],
        ["RTD", "RTD", 3000, "Gonusa", "Aktif"]
      ];
    
    // Tulis data ke sheet
    for (let i = 0; i < dataProduk.length; i++) {
      sheet.getRange(i + 2, 1, 1, 5).setValues([dataProduk[i]]);
    }
    
    Logger.log("✅ " + dataProduk.length + " produk rokok berhasil dimuat ke Master_Produk");
    
    // Update struktur PENJUALAN
    ensurePenjualanStructure();
    
    // Format kolom agar rapi
    sheet.autoResizeColumns(1, 5);
    
    return "Sukses: " + dataProduk.length + " produk rokok telah dimuat. Sheet PENJUALAN sudah diperbarui.";
    
  } catch(e) {
    Logger.log("Error: " + e.message);
    return "Error: " + e.message;
  }
}

// =============================================
// SINKRONISASI NAMA PRODUK DI BON_STOK
// =============================================

function syncBonStokWithMasterProduk() {
  try {
    const ss = getSpreadsheet();
    const masterSheet = ss.getSheetByName("Master_Produk");
    const bonStokSheet = ss.getSheetByName("BON_STOK");
    
    if (!masterSheet) {
      return "Error: Sheet Master_Produk tidak ditemukan!";
    }
    if (!bonStokSheet) {
      return "Error: Sheet BON_STOK tidak ditemukan!";
    }
    
    // Ambil semua nama produk dari Master_Produk
    const masterData = masterSheet.getDataRange().getValues();
    const produkMap = {}; // mapping nama_lama -> nama_baru (jika perlu)
    const validNames = [];
    
    for (let i = 1; i < masterData.length; i++) {
      if (!masterData[i][0]) continue;
      const kode = masterData[i][0].toString().trim();
      const nama = masterData[i][1].toString().trim();
      validNames.push(nama.toUpperCase());
      produkMap[kode.toUpperCase()] = nama;
      produkMap[nama.toUpperCase()] = nama;
    }
    
    Logger.log("Valid produk dari Master_Produk: " + validNames.join(", "));
    
    // Ambil semua data BON_STOK
    const bonData = bonStokSheet.getDataRange().getValues();
    let updateCount = 0;
    let notFoundList = [];
    
    for (let i = 1; i < bonData.length; i++) {
      if (!bonData[i][0]) continue; // skip jika nama karyawan kosong
      
      let produkLama = bonData[i][1] ? bonData[i][1].toString().trim() : "";
      if (produkLama === "") continue;
      
      const produkLamaUpper = produkLama.toUpperCase();
      
      // Cek apakah produk ada di Master_Produk
      if (validNames.includes(produkLamaUpper)) {
        // Sudah cocok, tidak perlu update
        continue;
      }
      
      // Coba cari berdasarkan kode (jika yang di BON_STOK adalah kode, bukan nama)
      let produkBaru = null;
      
      // Cek apakah produkLama adalah kode yang cocok dengan salah satu produk
      for (let j = 0; j < masterData.length; j++) {
        if (!masterData[j][0]) continue;
        const kode = masterData[j][0].toString().trim();
        if (kode.toUpperCase() === produkLamaUpper) {
          produkBaru = masterData[j][1].toString().trim();
          break;
        }
      }
      
      // Jika tidak ditemukan berdasarkan kode, coba fuzzy match sederhana
      if (!produkBaru) {
        for (let j = 0; j < masterData.length; j++) {
          if (!masterData[j][1]) continue;
          const namaMaster = masterData[j][1].toString().trim();
          if (namaMaster.toUpperCase() === produkLamaUpper || 
              namaMaster.toUpperCase().includes(produkLamaUpper) ||
              produkLamaUpper.includes(namaMaster.toUpperCase())) {
            produkBaru = namaMaster;
            break;
          }
        }
      }
      
      if (produkBaru) {
        // Update nama produk di BON_STOK
        bonStokSheet.getRange(i + 1, 2).setValue(produkBaru);
        updateCount++;
        Logger.log("Baris " + (i+1) + ": '" + produkLama + "' → '" + produkBaru + "'");
      } else {
        notFoundList.push(produkLama);
        Logger.log("⚠️ Baris " + (i+1) + ": Produk '" + produkLama + "' tidak ditemukan di Master_Produk");
      }
    }
    
    // Hasil
    let message = "✅ Sinkronisasi selesai!\n";
    message += "📝 " + updateCount + " nama produk diperbarui.\n";
    if (notFoundList.length > 0) {
      message += "⚠️ " + notFoundList.length + " produk tidak dikenal: " + notFoundList.join(", ");
    }
    
    Logger.log(message);
    return message;
    
  } catch(e) {
    Logger.log("Error: " + e.message);
    return "Error: " + e.message;
  }
}

// Fungsi untuk melihat daftar produk yang ada di BON_STOK saat ini
function showBonStokProducts() {
  try {
    const ss = getSpreadsheet();
    const bonStokSheet = ss.getSheetByName("BON_STOK");
    
    if (!bonStokSheet) {
      return "Error: Sheet BON_STOK tidak ditemukan!";
    }
    
    const data = bonStokSheet.getDataRange().getValues();
    const produkList = [];
    
    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      const produk = data[i][1] ? data[i][1].toString().trim() : "";
      if (produk && !produkList.includes(produk)) {
        produkList.push(produk);
      }
    }
    
    Logger.log("Produk yang ada di BON_STOK: " + produkList.join(", "));
    return produkList;
    
  } catch(e) {
    Logger.log("Error: " + e.message);
    return [];
  }
}

// Fungsi untuk menambah stok awal karyawan (template)
function addStokKaryawan(namaKaryawan, produkList) {
  try {
    const ss = getSpreadsheet();
    const bonStokSheet = ss.getSheetByName("BON_STOK");
    const masterSheet = ss.getSheetByName("Master_Produk");
    
    if (!bonStokSheet) return "Error: Sheet BON_STOK tidak ditemukan!";
    if (!masterSheet) return "Error: Sheet Master_Produk tidak ditemukan!";
    
    // Ambil semua produk aktif dari Master_Produk
    const masterData = masterSheet.getDataRange().getValues();
    const semuaProduk = [];
    
    for (let i = 1; i < masterData.length; i++) {
      if (!masterData[i][0]) continue;
      if (masterData[i][4] === "Tidak" || masterData[i][4] === "TIDAK") continue;
      semuaProduk.push(masterData[i][1].toString().trim());
    }
    
    let addedCount = 0;
    let skipCount = 0;
    
    for (let i = 0; i < semuaProduk.length; i++) {
      const produk = semuaProduk[i];
      
      // Cek apakah sudah ada data untuk karyawan dan produk ini
      let existing = false;
      const existingData = bonStokSheet.getDataRange().getValues();
      for (let j = 1; j < existingData.length; j++) {
        if (existingData[j][0] && existingData[j][0].toString().trim() === namaKaryawan &&
            existingData[j][1] && existingData[j][1].toString().trim() === produk) {
          existing = true;
          break;
        }
      }
      
      if (!existing) {
        bonStokSheet.appendRow([namaKaryawan, produk, 0, 0]);
        addedCount++;
      } else {
        skipCount++;
      }
    }
    
    return "✅ " + addedCount + " produk ditambahkan untuk " + namaKaryawan + ". " + skipCount + " produk sudah ada.";
    
  } catch(e) {
    return "Error: " + e.message;
  }
}