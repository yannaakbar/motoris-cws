// =============================================
// ADMIN.GS — Semua Fungsi Admin
// =============================================

// -----------------------------------------------
// SECTION 1: MANAJEMEN KARYAWAN
// -----------------------------------------------

// Ambil semua data karyawan
function getAllKaryawan(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
    const data = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_karyawan   : data[i][0],
        nama          : data[i][1],
        dso           : data[i][2],
        jabatan       : data[i][3],
        email         : data[i][4],
        no_hp         : data[i][5],
        tanggal_masuk : formatTanggal(data[i][6]),
        status        : data[i][7],
        no_rek        : data[i][8],
        bank          : data[i][9]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Generate akun Users untuk semua karyawan yang belum punya akun
function generateAkunSemuaKaryawan(token) {
  const session = getSession(token);
  if (!session || session.role !== "admin") {
  return { success: false, message: "Akses ditolak" };
  }

  try {
    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const sheetUsers    = getSheet(SHEET_CONFIG.USERS);

    const dataKaryawan  = sheetKaryawan.getDataRange().getValues();
    const dataUsers     = sheetUsers.getDataRange().getValues();

    // Kumpulkan ID karyawan yang sudah punya akun
    const sudahAdaAkun = [];
    for (let i = 1; i < dataUsers.length; i++) {
      if (dataUsers[i][1] !== "") {
        sudahAdaAkun.push(dataUsers[i][1].toString().trim());
      }
    }

    let jumlahDibuat = 0;

    for (let i = 1; i < dataKaryawan.length; i++) {
      if (dataKaryawan[i][0] === "") continue;

      const idKaryawan = dataKaryawan[i][0].toString().trim();
      const nama       = dataKaryawan[i][1].toString().trim();
      const email      = dataKaryawan[i][4].toString().trim();

      // Skip jika sudah punya akun
      if (sudahAdaAkun.includes(idKaryawan)) continue;

      // Skip jika tidak ada email
      if (email === "") continue;

      // Buat akun baru
      const totalUsers = sheetUsers.getLastRow();
      const newIDUser  = "USR" + totalUsers.toString().padStart(3, "0");

      sheetUsers.appendRow([
        newIDUser,
        idKaryawan,
        nama,
        email,
        "password123",
        "user",
        ""
      ]);

      jumlahDibuat++;
    }

    return {
      success : true,
      message : jumlahDibuat + " akun berhasil dibuat. Password default: password123"
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Tambah karyawan baru
function tambahKaryawan(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const sheetUsers    = getSheet(SHEET_CONFIG.USERS);

    // Cek apakah ID sudah ada
    const dataExist = sheetKaryawan.getDataRange().getValues();
    for (let i = 1; i < dataExist.length; i++) {
      if (dataExist[i][0].toString().trim() === formData.id_karyawan.trim()) {
        return { success: false, message: "ID Karyawan sudah ada" };
      }
    }

    // Tambah ke sheet Karyawan
    sheetKaryawan.appendRow([
      formData.id_karyawan,
      formData.nama,
      formData.dso,
      formData.jabatan,
      formData.email,
      formData.no_hp,
      formData.tanggal_masuk,
      formData.status,
      formData.no_rek,
      formData.bank
    ]);

    // Otomatis buat akun di sheet Users
    const totalUsers = sheetUsers.getLastRow();
    const newIDUser  = "USR" + totalUsers.toString().padStart(3, "0");

    sheetUsers.appendRow([
      newIDUser,
      formData.id_karyawan,
      formData.nama,
      formData.email,
      "password123",  // password default
      "user"
    ]);

    return {
      success : true,
      message : "Karyawan berhasil ditambahkan. Password default: password123"
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Edit data karyawan
function editKaryawan(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim() === formData.id_karyawan.trim()) {
        sheet.getRange(i + 1, 1, 1, 10).setValues([[
          formData.id_karyawan,
          formData.nama,
          formData.dso,
          formData.jabatan,
          formData.email,
          formData.no_hp,
          formData.tanggal_masuk,
          formData.status,
          formData.no_rek,
          formData.bank
        ]]);

        return { success: true, message: "Data karyawan berhasil diupdate" };
      }
    }

    return { success: false, message: "Karyawan tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Hapus karyawan
function hapusKaryawan(token, idKaryawan) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim() === idKaryawan.trim()) {
        sheet.deleteRow(i + 1);
        return { success: true, message: "Karyawan berhasil dihapus" };
      }
    }

    return { success: false, message: "Karyawan tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}


// -----------------------------------------------
// SECTION 2: MANAJEMEN TARGET & REALISASI KPI
// -----------------------------------------------

// Ambil semua target KPI
function getAllTargetKPI(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.TARGET_KPI);
    const data  = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_target    : data[i][0],
        id_karyawan  : data[i][1],
        nama_karyawan: data[i][2],
        bulan        : data[i][3],
        tahun        : data[i][4],
        ec_p1        : data[i][5],
        ec_p2        : data[i][6],
        ec_gdp       : data[i][7],
        omset        : data[i][8],
        call         : data[i][9],
        kopi         : data[i][10],
        hk           : data[i][11]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Tambah target KPI
function tambahTargetKPI(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet        = getSheet(SHEET_CONFIG.TARGET_KPI);
    const idTarget     = generateID("TGT", sheet, 0);
    const namaKaryawan = getNamaKaryawan(formData.id_karyawan);

    // Tulis data dulu
    sheet.appendRow([
      idTarget,
      formData.id_karyawan,
      namaKaryawan,
      formData.bulan,
      formData.tahun,
      Number(formData.ec_p1),
      Number(formData.ec_p2),
      Number(formData.ec_gdp),
      Number(formData.omset),
      Number(formData.call),
      Number(formData.kopi),
      Number(formData.hk)
    ]);

    // Tulis formula Key_Unik di kolom M baris baru
    const newRow = sheet.getLastRow();
    sheet.getRange(newRow, 13).setFormula(
      '=IF(B' + newRow + '="";"";B' + newRow + '&"|"&D' + newRow + '&"|"&E' + newRow + ')'
    );

    return { success: true, message: "Target KPI berhasil ditambahkan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Ambil semua realisasi KPI
function getAllRealisasiKPI(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const data  = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_realisasi  : data[i][0],
        id_karyawan   : data[i][1],
        nama_karyawan : data[i][2],
        bulan         : data[i][3],
        tahun         : data[i][4],
        ec_p1         : data[i][5],
        ec_p2         : data[i][6],
        ec_gdp        : data[i][7],
        omset         : data[i][8],
        call          : data[i][9],
        kopi          : data[i][10],
        hk            : data[i][11],
        status_kpi    : data[i][12]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Tambah realisasi KPI
function tambahRealisasiKPI(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet        = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const idReal       = generateID("REA", sheet, 0);
    const namaKaryawan = getNamaKaryawan(formData.id_karyawan);

    sheet.appendRow([
      idReal,
      formData.id_karyawan,
      namaKaryawan,
      formData.bulan,
      formData.tahun,
      Number(formData.ec_p1),
      Number(formData.ec_p2),
      Number(formData.ec_gdp),
      Number(formData.omset),
      Number(formData.call),
      Number(formData.kopi),
      Number(formData.hk)
    ]);

    const r = sheet.getLastRow();

    // Key_Unik kolom N
    sheet.getRange(r, 14).setFormula(
      '=IF(B' + r + '="";"";B' + r + '&"|"&D' + r + '&"|"&E' + r + ')'
    );
    // Target_Call kolom O
    sheet.getRange(r, 15).setFormula(
      '=IFERROR(INDEX(Target_KPI!$J:$J;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)'
    );
    // Target_Kopi kolom P
    sheet.getRange(r, 16).setFormula(
      '=IFERROR(INDEX(Target_KPI!$K:$K;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)'
    );
    // Target_HK kolom Q
    sheet.getRange(r, 17).setFormula(
      '=IFERROR(INDEX(Target_KPI!$L:$L;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)'
    );
    // Status_KPI kolom M
    sheet.getRange(r, 13).setFormula(
      '=IF(OR(O' + r + '=0;P' + r + '=0;Q' + r + '=0);"DATA TARGET TIDAK DITEMUKAN";IF(OR(J' + r + '/O' + r + '<1;K' + r + '/P' + r + '<1;L' + r + '/Q' + r + '<1);"GUGUR";"LOLOS"))'
    );

    return { success: true, message: "Realisasi KPI berhasil ditambahkan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 3: MANAJEMEN INSENTIF
// -----------------------------------------------

// Ambil semua insentif
function getAllInsentif(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.INSENTIF);
    const data  = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_insentif   : data[i][0],
        id_karyawan   : data[i][1],
        nama_karyawan : data[i][2],
        bulan         : data[i][3],
        tahun         : data[i][4],
        status_kpi    : data[i][5],
        insentif_p1   : data[i][6],
        insentif_p2   : data[i][7],
        insentif_gdp  : data[i][8],
        insentif_omset: data[i][9],
        total_insentif: data[i][10],
        status_bayar  : data[i][11]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Tambah insentif
function tambahInsentif(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet        = getSheet(SHEET_CONFIG.INSENTIF);
    const idInsentif   = generateID("INS", sheet, 0);
    const namaKaryawan = getNamaKaryawan(formData.id_karyawan);

    sheet.appendRow([
      idInsentif,
      formData.id_karyawan,
      namaKaryawan,
      formData.bulan,
      formData.tahun,
      "", // F = Status_KPI (formula)
      "", // G = Insentif_EC_P1 (formula)
      "", // H = Insentif_EC_P2 (formula)
      "", // I = Insentif_EC_GDP (formula)
      "", // J = Insentif_Omset (formula)
      "", // K = Total_Insentif (formula)
      formData.status_bayar || "Belum"
    ]);

    const r = sheet.getLastRow();

    // Key_Unik kolom N
    sheet.getRange(r, 14).setFormula(
      '=IF(B' + r + '="";"";B' + r + '&"|"&D' + r + '&"|"&E' + r + ')'
    );
    // Kolom bantu Realisasi & Target O-V
    sheet.getRange(r, 15).setFormula('=IFERROR(INDEX(Realisasi_KPI!$F:$F;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)'); // O Real_ECP1
    sheet.getRange(r, 16).setFormula('=IFERROR(INDEX(Target_KPI!$F:$F;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');      // P Tgt_ECP1
    sheet.getRange(r, 17).setFormula('=IFERROR(INDEX(Realisasi_KPI!$G:$G;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)'); // Q Real_ECP2
    sheet.getRange(r, 18).setFormula('=IFERROR(INDEX(Target_KPI!$G:$G;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');       // R Tgt_ECP2
    sheet.getRange(r, 19).setFormula('=IFERROR(INDEX(Realisasi_KPI!$H:$H;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)'); // S Real_ECGDP
    sheet.getRange(r, 20).setFormula('=IFERROR(INDEX(Target_KPI!$H:$H;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');       // T Tgt_ECGDP
    sheet.getRange(r, 21).setFormula('=IFERROR(INDEX(Realisasi_KPI!$I:$I;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)'); // U Real_Omset
    sheet.getRange(r, 22).setFormula('=IFERROR(INDEX(Target_KPI!$I:$I;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');       // V Tgt_Omset

    // Status_KPI kolom F
    sheet.getRange(r, 6).setFormula(
      '=IFERROR(INDEX(Realisasi_KPI!$M:$M;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));"DATA TIDAK DITEMUKAN")'
    );
    // Insentif kolom G, H, I, J
    sheet.getRange(r, 7).setFormula('=IF(F' + r + '="GUGUR";0;IF(P' + r + '=0;0;IF(O' + r + '/P' + r + '>=1;150000;0)))');
    sheet.getRange(r, 8).setFormula('=IF(F' + r + '="GUGUR";0;IF(R' + r + '=0;0;IF(Q' + r + '/R' + r + '>=1;100000;0)))');
    sheet.getRange(r, 9).setFormula('=IF(F' + r + '="GUGUR";0;IF(T' + r + '=0;0;IF(S' + r + '/T' + r + '>=1;100000;0)))');
    sheet.getRange(r, 10).setFormula('=IF(F' + r + '="GUGUR";0;IF(V' + r + '=0;0;IF(U' + r + '/V' + r + '>=1;150000;0)))');
    // Total kolom K
    sheet.getRange(r, 11).setFormula('=SUM(G' + r + ':J' + r + ')');

    return { success: true, message: "Insentif berhasil ditambahkan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

function generateInsentifSemuaKaryawan(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const sheetInsentif = getSheet(SHEET_CONFIG.INSENTIF);
    const dataKaryawan  = sheetKaryawan.getDataRange().getValues();
    const dataInsentif  = sheetInsentif.getDataRange().getValues();

    // Kumpulkan Key_Unik insentif yang sudah ada
    const sudahAda = [];
    for (let i = 1; i < dataInsentif.length; i++) {
      if (dataInsentif[i][0] === "") continue;
      const key = dataInsentif[i][1] + "|" + dataInsentif[i][3] + "|" + dataInsentif[i][4];
      sudahAda.push(key);
    }

    let jumlahDibuat  = 0;
    let jumlahSkip    = 0;
    const gagal       = [];

    // Jika pilih semua karyawan
    const pilihanKaryawan = formData.id_karyawan === "SEMUA" 
      ? dataKaryawan.slice(1).filter(r => r[0] !== "").map(r => ({
          id  : r[0].toString().trim(),
          nama: r[1].toString().trim()
        }))
      : [{ id: formData.id_karyawan, nama: getNamaKaryawan(formData.id_karyawan) }];

    for (const karyawan of pilihanKaryawan) {
      const key = karyawan.id + "|" + formData.bulan + "|" + formData.tahun;

      // Skip jika sudah ada
      if (sudahAda.includes(key)) {
        jumlahSkip++;
        continue;
      }

      try {
        const idInsentif = generateID("INS", sheetInsentif, 0);

        sheetInsentif.appendRow([
          idInsentif,
          karyawan.id,
          karyawan.nama,
          formData.bulan,
          formData.tahun,
          "", // F = Status_KPI (formula)
          "", // G = Insentif_EC_P1 (formula)
          "", // H = Insentif_EC_P2 (formula)
          "", // I = Insentif_EC_GDP (formula)
          "", // J = Insentif_Omset (formula)
          "", // K = Total_Insentif (formula)
          formData.status_bayar || "Belum"
        ]);

        const r = sheetInsentif.getLastRow();

        // Key_Unik kolom N
        sheetInsentif.getRange(r, 14).setFormula(
          '=IF(B' + r + '="";"";B' + r + '&"|"&D' + r + '&"|"&E' + r + ')'
        );
        // Kolom bantu O-V
        sheetInsentif.getRange(r, 15).setFormula('=IFERROR(INDEX(Realisasi_KPI!$F:$F;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)');
        sheetInsentif.getRange(r, 16).setFormula('=IFERROR(INDEX(Target_KPI!$F:$F;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');
        sheetInsentif.getRange(r, 17).setFormula('=IFERROR(INDEX(Realisasi_KPI!$G:$G;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)');
        sheetInsentif.getRange(r, 18).setFormula('=IFERROR(INDEX(Target_KPI!$G:$G;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');
        sheetInsentif.getRange(r, 19).setFormula('=IFERROR(INDEX(Realisasi_KPI!$H:$H;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)');
        sheetInsentif.getRange(r, 20).setFormula('=IFERROR(INDEX(Target_KPI!$H:$H;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');
        sheetInsentif.getRange(r, 21).setFormula('=IFERROR(INDEX(Realisasi_KPI!$I:$I;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));0)');
        sheetInsentif.getRange(r, 22).setFormula('=IFERROR(INDEX(Target_KPI!$I:$I;MATCH(N' + r + ';Target_KPI!$M:$M;0));0)');
        // Status_KPI kolom F
        sheetInsentif.getRange(r, 6).setFormula(
          '=IFERROR(INDEX(Realisasi_KPI!$M:$M;MATCH(N' + r + ';Realisasi_KPI!$N:$N;0));"DATA TIDAK DITEMUKAN")'
        );
        // Insentif G, H, I, J
        sheetInsentif.getRange(r, 7).setFormula('=IF(F' + r + '="GUGUR";0;IF(P' + r + '=0;0;IF(O' + r + '/P' + r + '>=1;150000;0)))');
        sheetInsentif.getRange(r, 8).setFormula('=IF(F' + r + '="GUGUR";0;IF(R' + r + '=0;0;IF(Q' + r + '/R' + r + '>=1;100000;0)))');
        sheetInsentif.getRange(r, 9).setFormula('=IF(F' + r + '="GUGUR";0;IF(T' + r + '=0;0;IF(S' + r + '/T' + r + '>=1;100000;0)))');
        sheetInsentif.getRange(r, 10).setFormula('=IF(F' + r + '="GUGUR";0;IF(V' + r + '=0;0;IF(U' + r + '/V' + r + '>=1;150000;0)))');
        // Total kolom K
        sheetInsentif.getRange(r, 11).setFormula('=SUM(G' + r + ':J' + r + ')');

        jumlahDibuat++;

      } catch(e) {
        gagal.push(karyawan.nama);
      }
    }

    // Buat pesan hasil
    let pesan = jumlahDibuat + " data insentif berhasil digenerate";
    if (jumlahSkip > 0)  pesan += ", " + jumlahSkip + " karyawan sudah ada datanya (dilewati)";
    if (gagal.length > 0) pesan += ", gagal: " + gagal.join(", ");

    return { success: true, message: pesan, dibuat: jumlahDibuat, skip: jumlahSkip };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Update status bayar insentif
function updateStatusBayar(token, idInsentif, statusBayar) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.INSENTIF);
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim() === idInsentif.trim()) {
        sheet.getRange(i + 1, 12).setValue(statusBayar);
        return { success: true, message: "Status bayar berhasil diupdate" };
      }
    }

    return { success: false, message: "Data insentif tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 4: MANAJEMEN SLIP GAJI
// -----------------------------------------------

// Ambil semua slip gaji
function getAllSlipGaji(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet = getSheet(SHEET_CONFIG.SLIP_GAJI);
    const data  = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_slip       : data[i][0],
        id_karyawan   : data[i][1],
        id_insentif   : data[i][2],
        nama_karyawan : data[i][3],
        bulan         : data[i][4],
        tahun         : data[i][5],
        hk_target     : data[i][6],
        hk_aktual     : data[i][7],
        gaji          : data[i][8],
        uang_bensin   : data[i][9],
        uang_makan    : data[i][10],
        tunj_tetap    : data[i][11],
        insentif      : data[i][12],
        sub_total     : data[i][13],
        pph_21        : data[i][14],
        bpjs_tk       : data[i][15],
        bpjs_kes      : data[i][16],
        jaminan       : data[i][17],
        biaya_tf      : data[i][18],
        total_potongan: data[i][19],
        diterima      : data[i][20]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Tambah slip gaji
function tambahSlipGaji(token, formData) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheet        = getSheet(SHEET_CONFIG.SLIP_GAJI);
    const idSlip       = generateID("SLP", sheet, 0);
    const namaKaryawan = getNamaKaryawan(formData.id_karyawan);

    // HK Target dan HK Aktual diambil dari input manual
    const hkTarget     = Number(formData.hk_target) || 0;
    const hkAktual     = Number(formData.hk_aktual) || 0;

    sheet.appendRow([
      idSlip,                           // A: id_slip
      formData.id_karyawan,             // B: id_karyawan
      formData.id_insentif,             // C: id_insentif
      namaKaryawan,                     // D: nama_karyawan
      formData.bulan,                   // E: bulan
      formData.tahun,                   // F: tahun
      hkTarget,                         // G: HK_Target (manual)
      hkAktual,                         // H: HK_Aktual (manual)
      "",                               // I: Gaji (formula)
      "",                               // J: Uang_Bensin (formula)
      "",                               // K: Uang_Makan (formula)
      "",                               // L: Tunj_Tetap (formula)
      "",                               // M: Insentif (formula)
      "",                               // N: Sub_Total (formula)
      Number(formData.pph_21) || 0,     // O: PPH_21
      "",                               // P: BPJS_TK (formula)
      "",                               // Q: BPJS_Kes (formula)
      "",                               // R: Jaminan (formula)
      "",                               // S: Biaya_TF (formula)
      "",                               // T: Total_Potongan (formula)
      "",                               // U: Diterima (formula)
      ""                                // V: Key_Unik (formula)
    ]);

    const r = sheet.getLastRow();

    // ========== FORMULA UNTUK KOMPONEN LAINNYA ==========
    
    // 1. Key_Unik kolom V (22)
    sheet.getRange(r, 22).setFormula(
      '=IF(B' + r + '="";"";B' + r + '&"|"&E' + r + '&"|"&F' + r + ')'
    );
    
    // 2. Gaji Pokok kolom I (9) - nilai tetap 1650000
    sheet.getRange(r, 9).setValue(1650000);
    
    // 3. Uang Bensin kolom J (10) = 25000 * HK_Target (manual)
    sheet.getRange(r, 10).setFormula('=25000*G' + r);
    
    // 4. Uang Makan kolom K (11) = 22500 * HK_Target (manual)
    sheet.getRange(r, 11).setFormula('=22500*G' + r);
    
    // 5. Tunjangan Tetap kolom L (12) - nilai tetap 350000
    sheet.getRange(r, 12).setValue(350000);
    
    // 6. Insentif kolom M (13) = ambil dari sheet Insentif berdasarkan id_insentif di kolom C
    sheet.getRange(r, 13).setFormula(
      '=IFERROR(INDEX(Insentif!$K:$K;MATCH(C' + r + ';Insentif!$A:$A;0));0)'
    );
    
    // 7. Sub Total kolom N (14) = SUM(I,J,K,L,M)
    sheet.getRange(r, 14).setFormula('=SUM(I' + r + ':M' + r + ')');
    
    // 8. BPJS_TK kolom P (16) = 2369380 * 3%
    sheet.getRange(r, 16).setFormula('=2369380*3%');
    
    // 9. BPJS_Kes kolom Q (17) = 2369380 * 1%
    sheet.getRange(r, 17).setFormula('=2369380*1%');
    
    // 10. Jaminan kolom R (18) - nilai tetap 100000
    sheet.getRange(r, 18).setValue(100000);
    
    // 11. Biaya Transfer kolom S (19) = 6500 jika bank bukan BCA
    sheet.getRange(r, 19).setFormula(
      '=IF(IFERROR(INDEX(Karyawan!$J:$J;MATCH(B' + r + ';Karyawan!$A:$A;0));"")<>"BCA";6500;0)'
    );
    
    // 12. Total Potongan kolom T (20) = SUM(O,P,Q,R,S)
    sheet.getRange(r, 20).setFormula('=SUM(O' + r + ':S' + r + ')');
    
    // 13. Diterima kolom U (21) = N - T
    sheet.getRange(r, 21).setFormula('=N' + r + '-T' + r);

    return { success: true, message: "Slip gaji berhasil ditambahkan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 5: HELPER FUNCTIONS
// -----------------------------------------------

// Ambil nama karyawan berdasarkan ID
function getNamaKaryawan(idKaryawan) {
  const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
  const data  = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (data[i][0].toString().trim() === idKaryawan.trim()) {
      return data[i][1].toString();
    }
  }
  return "";
}

/**
 * Hitung jumlah hari kerja (Senin-Jumat) antara dua tanggal
 * @param {Date} startDate - Tanggal mulai
 * @param {Date} endDate - Tanggal selesai (inklusif)
 * @returns {number} Jumlah hari kerja
 */
function hitungHariKerja(startDate, endDate) {
  if (!startDate || !endDate) return 0;
  
  let start = new Date(startDate);
  let end = new Date(endDate);
  
  // Set waktu ke awal hari untuk perbandingan yang akurat
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  
  let hariKerja = 0;
  let current = new Date(start);
  
  while (current <= end) {
    const dayOfWeek = current.getDay(); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
    // Hitung jika bukan Sabtu (6) dan bukan Minggu (0)
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      hariKerja++;
    }
    current.setDate(current.getDate() + 1);
  }
  
  return hariKerja;
}
// Ambil ID Insentif berdasarkan karyawan, bulan, tahun
function getDataSlipOtomatis(token, idKaryawan, bulan, tahun) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const bulanArr = ["Januari","Februari","Maret","April","Mei","Juni",
                      "Juli","Agustus","September","Oktober","November","Desember"];

    // Hitung bulan & tahun SEBELUMNYA (insentif dibayar bulan berikutnya)
    const idxBulanIni   = bulanArr.indexOf(bulan.trim());
    const idxBulanLalu  = idxBulanIni === 0 ? 11 : idxBulanIni - 1;
    const tahunInsentif = idxBulanIni === 0
      ? (Number(tahun) - 1).toString()
      : tahun.toString();
    const bulanInsentif = bulanArr[idxBulanLalu];

    // Ambil ID Insentif dari bulan SEBELUMNYA
    const sheetIns = getSheet(SHEET_CONFIG.INSENTIF);
    const dataIns  = sheetIns.getDataRange().getValues();
    let idInsentif = "";

    for (let i = 1; i < dataIns.length; i++) {
      if (dataIns[i][0] === "") continue;
      if (
        dataIns[i][1].toString().trim() === idKaryawan.trim() &&
        dataIns[i][3].toString().trim() === bulanInsentif &&
        dataIns[i][4].toString().trim() === tahunInsentif
      ) {
        idInsentif = dataIns[i][0].toString().trim();
        break;
      }
    }

    // HK Target dan HK Aktual sekarang diinput manual
    // Tidak diambil dari sheet manapun
    return {
      success        : true,
      id_insentif    : idInsentif,
      bulan_insentif : bulanInsentif + " " + tahunInsentif
      // hk_target dan hk_aktual dihapus, karena manual
    };

  } catch(e) {
    return { success: false, message: e.message };
  }
}

// Ambil daftar ID & Nama karyawan untuk dropdown
function getListKaryawan(token) {
  
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }
    const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
    const data  = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;
      result.push({
        id_karyawan: data[i][0],
        nama       : data[i][1]
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Ambil ringkasan dashboard admin
function getDashboardSummary(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const sheetInsentif = getSheet(SHEET_CONFIG.INSENTIF);
    const sheetSlip     = getSheet(SHEET_CONFIG.SLIP_GAJI);

    const totalKaryawan = sheetKaryawan.getLastRow() - 1;

    const bulanArr = ["Januari","Februari","Maret","April","Mei","Juni",
                      "Juli","Agustus","September","Oktober","November","Desember"];
    const now      = new Date();
    const timeZone = Session.getTimeZone();
    const bulanIni = bulanArr[now.getMonth()];
    const tahunIni = now.getFullYear().toString();

    // Bulan lalu untuk insentif (insentif bulan lalu dibayar bulan ini)
    const idxBulanLalu  = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
    const bulanLalu     = bulanArr[idxBulanLalu];
    const tahunBulanLalu = now.getMonth() === 0
      ? (now.getFullYear() - 1).toString()
      : tahunIni;

    // Hitung insentif bulan LALU
    const dataInsentif        = sheetInsentif.getDataRange().getValues();
    let totalInsentifBulanIni = 0;
    let insentifBelumBayar    = 0;

    for (let i = 1; i < dataInsentif.length; i++) {
      if (dataInsentif[i][0] === "") continue;
      if (
        dataInsentif[i][3].toString().trim() === bulanLalu &&
        dataInsentif[i][4].toString().trim() === tahunBulanLalu
      ) {
        totalInsentifBulanIni += Number(dataInsentif[i][10]) || 0;
        if (dataInsentif[i][11].toString().trim() === "Belum") insentifBelumBayar++;
      }
    }

    // Hitung total gaji bulan INI
    const dataSlip        = sheetSlip.getDataRange().getValues();
    let totalGajiBulanIni = 0;

    for (let i = 1; i < dataSlip.length; i++) {
      if (dataSlip[i][0] === "") continue;
      if (
        dataSlip[i][4].toString().trim() === bulanIni &&
        dataSlip[i][5].toString().trim() === tahunIni
      ) {
        totalGajiBulanIni += Number(dataSlip[i][20]) || 0;
      }
    }

    return {
      success: true,
      data: {
        total_karyawan        : totalKaryawan,
        total_insentif_bulan  : totalInsentifBulanIni,
        insentif_belum_bayar  : insentifBelumBayar,
        total_gaji_bulan      : totalGajiBulanIni,
        periode_insentif      : bulanLalu + " " + tahunBulanLalu,
        periode_gaji          : bulanIni + " " + tahunIni
      }
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}


// Generate PDF Slip Gaji — Layout 2 Kolom v2
// =============================================
// GANTI FUNGSI generateSlipPDF DI Admin.gs
// dengan kode di bawah ini
// =============================================

// Generate PDF Slip Gaji — Layout 2 Kolom v2
function generateSlipPDF(token, idSlip) {
  try {
    const result = getSlipGajiDetail(token, idSlip);
    const session = getSession(token);
    if (!session) {
      Logger.log("generateSlipPDF: Session tidak valid");
      return null;
    }

    if (!result.success) return null;

    const s  = result.data;
    const ss = getSpreadsheet();

    // ── Tanggal Cetak = saat file didownload ──
    const now      = new Date();
    const tglCetak = Utilities.formatDate(now, "Asia/Jakarta", "dd MMMM yyyy");

    // ── Tanggal Gajian = hari terakhir bulan periode slip ──
    const bulanArr = ["Januari","Februari","Maret","April","Mei","Juni",
                      "Juli","Agustus","September","Oktober","November","Desember"];
    const idxBulan    = bulanArr.indexOf(s.bulan.trim());
    const tahunNum    = Number(s.tahun);
    // Hari terakhir: masuk ke bulan berikutnya hari ke-0 = hari terakhir bulan ini
    const hariTerakhir = new Date(tahunNum, idxBulan + 1, 0).getDate();
    const tglGajian    = hariTerakhir + " " + s.bulan + " " + s.tahun;

    // ── Nomor Slip ──
    const nomorSlip = "SLIP/" + s.tahun + "/" + s.bulan.substring(0,3).toUpperCase() + "/" + s.id_slip;

    const existingTemp = ss.getSheetByName("TempSlip");
    if (existingTemp) ss.deleteSheet(existingTemp);

    const sheetTemp = ss.insertSheet("TempSlip");
    SpreadsheetApp.flush();

    // ── Lebar Kolom (total ~559px untuk A5 margin 0.3in) ──
    // Kolom: A=Label Penerimaan | B=Nilai Penerimaan | C=Gap | D=Label Potongan | E=Nilai Potongan
    sheetTemp.setColumnWidth(1, 183); // Label penerimaan
    sheetTemp.setColumnWidth(2, 107); // Nilai penerimaan
    sheetTemp.setColumnWidth(3, 14);  // Gap tengah
    sheetTemp.setColumnWidth(4, 120); // Label potongan — diperkecil
    sheetTemp.setColumnWidth(5, 135); // Nilai potongan — diperbesar agar No. Slip muat
    sheetTemp.setHiddenGridlines(true);

    // ── Palet Warna ──
    const BLUE   = "#52EBFF";
    const BLACK  = "#1a1a1a";
    const DGRAY  = "#444444";
    const MGRAY  = "#777777";
    const LGRAY  = "#aaaaaa";
    const XLGRAY = "#f2f2f2";
    const WHITE  = "#ffffff";

    let row = 1;

    function fmtRp(val) {
      return Math.round(Number(val) || 0).toLocaleString("id-ID");
    }

    function spacer(r, h) {
      sheetTemp.getRange(r, 1, 1, 5).merge()
        .setValue("").setBackground(WHITE);
      sheetTemp.setRowHeight(r, h || 6);
    }

    // ══════════════════════════════════════
    // HEADER IMAGE — full width, tanpa teks fallback
    // ══════════════════════════════════════
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("").setBackground(BLUE);
    sheetTemp.setRowHeight(row, 75);

    try {
      const headerFile  = DriveApp.getFileById("1TB7RIfBfFpn7lE4ILkhEYG3ecyeW3IHA");
      const headerBlob  = headerFile.getBlob();
      const headerImage = sheetTemp.insertImage(headerBlob, 1, row);
      headerImage.setWidth(500).setHeight(65);
      // Center: total width 559, image 500 → offset = (559-500)/2 = 29
      headerImage.setAnchorCellXOffset(29);
      headerImage.setAnchorCellYOffset(5);
    } catch(e) {
      Logger.log("Header image error: " + e.message);
    }
    row++;

    spacer(row, 8); row++;

    // ══════════════════════════════════════
    // JUDUL SLIP
    // ══════════════════════════════════════
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("SLIP GAJI KARYAWAN")
      .setFontFamily("Arial").setFontSize(12).setFontWeight("bold")
      .setHorizontalAlignment("center").setVerticalAlignment("middle")
      .setFontColor(BLACK).setBackground(WHITE);
    sheetTemp.setRowHeight(row, 20); row++;

    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue(s.bulan + " " + s.tahun)
      .setFontFamily("Arial").setFontSize(9)
      .setHorizontalAlignment("center").setVerticalAlignment("middle")
      .setFontColor(MGRAY).setBackground(WHITE);
    sheetTemp.setRowHeight(row, 15); row++;

    // Garis bawah judul
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("").setBackground(WHITE)
      .setBorder(false, false, true, false, false, false,
        BLACK, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sheetTemp.setRowHeight(row, 3); row++;

    spacer(row, 7); row++;

    // ══════════════════════════════════════
    // INFO KARYAWAN — 2 kolom (kiri & kanan)
    // ══════════════════════════════════════
    const infoRows = [
      ["Nama Karyawan", s.nama_karyawan,        "No. Slip",     nomorSlip],
      ["Jabatan",       s.jabatan || "Motorist Office", "Tgl Cetak",    tglCetak],
      ["DSO",           s.dso || "Kuningan",    "Hari Kerja",   s.hk_aktual + " / " + s.hk_target + " Hari"]
    ];

    infoRows.forEach(function(info) {
      // Kiri: Label
      sheetTemp.getRange(row, 1)
        .setValue(info[0])
        .setFontFamily("Arial").setFontSize(8.5)
        .setFontColor(MGRAY).setBackground(WHITE);
      // Kiri: Nilai (span 2 kolom agar cukup)
      sheetTemp.getRange(row, 2, 1, 2).merge()
        .setValue(info[1])
        .setFontFamily("Arial").setFontSize(8.5).setFontWeight("bold")
        .setFontColor(BLACK).setBackground(WHITE);
      // Kanan: Label
      sheetTemp.getRange(row, 4)
        .setValue(info[2])
        .setFontFamily("Arial").setFontSize(8.5)
        .setFontColor(MGRAY).setBackground(WHITE);
      // Kanan: Nilai — font 7.5 & wrap agar No. Slip yang panjang tidak terpotong
      sheetTemp.getRange(row, 5)
        .setValue(info[3])
        .setFontFamily("Arial").setFontSize(7.5).setFontWeight("bold")
        .setFontColor(BLACK).setHorizontalAlignment("right")
        .setBackground(WHITE).setWrap(true).setVerticalAlignment("middle");
      sheetTemp.setRowHeight(row, 17); row++;
    });

    spacer(row, 6); row++;

    // Garis pemisah
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("").setBackground(WHITE)
      .setBorder(false, false, true, false, false, false,
        "#dddddd", SpreadsheetApp.BorderStyle.SOLID);
    sheetTemp.setRowHeight(row, 2); row++;

    spacer(row, 6); row++;

    // ══════════════════════════════════════
    // HEADER SECTION — PENERIMAAN & POTONGAN
    // ══════════════════════════════════════
    sheetTemp.getRange(row, 1, 1, 2).merge()
      .setValue("  Penerimaan")
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(WHITE).setBackground("#00D0FF")
      .setVerticalAlignment("middle");
    sheetTemp.getRange(row, 3)
      .setValue("").setBackground(WHITE);
    sheetTemp.getRange(row, 4, 1, 2).merge()
      .setValue("  Potongan")
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(WHITE).setBackground("#00D0FF")
      .setVerticalAlignment("middle");
    sheetTemp.setRowHeight(row, 22); row++;

    // ── Item Penerimaan & Potongan ──
    const itemsPenerimaan = [
      ["Gaji Pokok",      s.gaji],
      ["Uang Bensin",     s.uang_bensin],
      ["Uang Makan",      s.uang_makan],
      ["Tunjangan Tetap", s.tunj_tetap],
      ["Insentif KPI",    s.insentif]
    ];

    const itemsPotongan = [
      ["PPh 21",                     s.pph_21],
      ["BPJS Ketenagakerjaan (3%)",  s.bpjs_tk],
      ["BPJS Kesehatan (1%)",        s.bpjs_kes],
      ["Jaminan",                    s.jaminan],
      ["Biaya Transfer",             s.biaya_tf]
    ];

    const maxRows = Math.max(itemsPenerimaan.length, itemsPotongan.length);

    for (let i = 0; i < maxRows; i++) {
      const pen = itemsPenerimaan[i] || ["", ""];
      const pot = itemsPotongan[i]   || ["", ""];

      sheetTemp.getRange(row, 1)
        .setValue(pen[0])
        .setFontFamily("Arial").setFontSize(8.5).setFontColor(DGRAY).setBackground(WHITE);
      sheetTemp.getRange(row, 2)
        .setValue(pen[0] !== "" ? fmtRp(pen[1]) : "")
        .setFontFamily("Arial").setFontSize(8.5).setFontColor(DGRAY)
        .setHorizontalAlignment("right").setBackground(WHITE);

      sheetTemp.getRange(row, 3).setValue("").setBackground(WHITE);

      sheetTemp.getRange(row, 4)
        .setValue(pot[0])
        .setFontFamily("Arial").setFontSize(8.5).setFontColor(DGRAY).setBackground(WHITE);
      sheetTemp.getRange(row, 5)
        .setValue(pot[0] !== "" ? fmtRp(pot[1]) : "")
        .setFontFamily("Arial").setFontSize(8.5).setFontColor(DGRAY)
        .setHorizontalAlignment("right").setBackground(WHITE);

      // Garis bawah tipis tiap baris
      sheetTemp.getRange(row, 1, 1, 2)
        .setBorder(false, false, true, false, false, false,
          "#eeeeee", SpreadsheetApp.BorderStyle.SOLID);
      sheetTemp.getRange(row, 4, 1, 2)
        .setBorder(false, false, true, false, false, false,
          "#eeeeee", SpreadsheetApp.BorderStyle.SOLID);

      sheetTemp.setRowHeight(row, 17); row++;
    }

    spacer(row, 4); row++;

    // ── Total Pendapatan & Total Potongan ──
    sheetTemp.getRange(row, 1)
      .setValue("Total Pendapatan")
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(BLACK).setBackground(XLGRAY);
    sheetTemp.getRange(row, 2)
      .setValue(fmtRp(s.sub_total))
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(BLACK).setHorizontalAlignment("right").setBackground(XLGRAY);
    sheetTemp.getRange(row, 3).setValue("").setBackground(WHITE);
    sheetTemp.getRange(row, 4)
      .setValue("Total Potongan")
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(BLACK).setBackground(XLGRAY);
    sheetTemp.getRange(row, 5)
      .setValue(fmtRp(s.total_potongan))
      .setFontFamily("Arial").setFontSize(9).setFontWeight("bold")
      .setFontColor(BLACK).setHorizontalAlignment("right").setBackground(XLGRAY);
    sheetTemp.setRowHeight(row, 20); row++;

    spacer(row, 8); row++;

    // ══════════════════════════════════════
    // TOTAL DITERIMA
    // ══════════════════════════════════════
    sheetTemp.getRange(row, 1, 1, 5).merge().setValue("").setBackground(WHITE)
      .setBorder(false, false, true, false, false, false,
        BLACK, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sheetTemp.setRowHeight(row, 2); row++;

    sheetTemp.getRange(row, 1, 1, 3).merge()
      .setValue("Total Diterima")
      .setFontFamily("Arial").setFontSize(13).setFontWeight("bold")
      .setFontColor(BLACK).setBackground(WHITE)
      .setHorizontalAlignment("center").setVerticalAlignment("middle");
    sheetTemp.getRange(row, 4, 1, 2).merge()
      .setValue(fmtRp(s.diterima))
      .setFontFamily("Arial").setFontSize(13).setFontWeight("bold")
      .setFontColor(BLACK).setHorizontalAlignment("center")
      .setBackground(WHITE).setVerticalAlignment("middle");
    sheetTemp.setRowHeight(row, 26); row++;

    sheetTemp.getRange(row, 1, 1, 5).merge().setValue("").setBackground(WHITE)
      .setBorder(false, false, true, false, false, false,
        BLACK, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sheetTemp.setRowHeight(row, 2); row++;

    spacer(row, 8); row++;

    // ══════════════════════════════════════
    // TANDA TANGAN
    // ══════════════════════════════════════

    // Tanggal Gajian (hari terakhir bulan slip) — di kanan
    sheetTemp.getRange(row, 3, 1, 3).merge()
      .setValue("Kuningan, " + tglGajian)
      .setFontFamily("Arial").setFontSize(8).setFontColor(MGRAY)
      .setHorizontalAlignment("right").setBackground(WHITE);
    sheetTemp.setRowHeight(row, 14); row++;

    spacer(row, 4); row++;

    // Label TTD
    sheetTemp.getRange(row, 1, 1, 2).merge()
      .setValue("Disetujui oleh,")
      .setFontFamily("Arial").setFontSize(8).setFontColor(MGRAY).setBackground(WHITE);
    sheetTemp.getRange(row, 4, 1, 2).merge()
      .setValue("Diterima oleh,")
      .setFontFamily("Arial").setFontSize(8).setFontColor(MGRAY)
      .setHorizontalAlignment("right").setBackground(WHITE);
    sheetTemp.setRowHeight(row, 14); row++;

    // Ruang TTD
    const rowTTD = row;
    sheetTemp.getRange(row, 1, 1, 5).merge().setValue("").setBackground(WHITE);
    sheetTemp.setRowHeight(row, 48); row++;

    // TTD Pimpinan — tetap dari kode lama
    try {
      const ttdFile  = DriveApp.getFileById("1UV-waSoc4IZARbr1Rcr6-Fjmd8ywWFzL");
      const ttdBlob  = ttdFile.getBlob();
      const ttdImage = sheetTemp.insertImage(ttdBlob, 1, rowTTD);
      ttdImage.setWidth(80).setHeight(38);
      ttdImage.setAnchorCellXOffset(10);
      ttdImage.setAnchorCellYOffset(5);
    } catch(e) {
      Logger.log("TTD error: " + e.message);
    }

    // Garis TTD kiri & kanan
    sheetTemp.getRange(row, 1, 1, 2)
      .setBorder(false, false, true, false, false, false,
        BLACK, SpreadsheetApp.BorderStyle.SOLID);
    sheetTemp.getRange(row, 4, 1, 2)
      .setBorder(false, false, true, false, false, false,
        BLACK, SpreadsheetApp.BorderStyle.SOLID);
    sheetTemp.setRowHeight(row, 3); row++;

    // Nama TTD
    sheetTemp.getRange(row, 1, 1, 2).merge()
      .setValue("Rosmelia")
      .setFontFamily("Arial").setFontSize(8.5).setFontWeight("bold")
      .setFontColor(BLACK).setBackground(WHITE);
    sheetTemp.getRange(row, 4, 1, 2).merge()
      .setValue(s.nama_karyawan)
      .setFontFamily("Arial").setFontSize(8.5).setFontWeight("bold")
      .setFontColor(BLACK).setHorizontalAlignment("right").setBackground(WHITE);
    sheetTemp.setRowHeight(row, 15); row++;

    // Jabatan TTD
    sheetTemp.getRange(row, 1, 1, 2).merge()
      .setValue("Pimpinan")
      .setFontFamily("Arial").setFontSize(8).setFontColor(MGRAY).setBackground(WHITE);
    sheetTemp.getRange(row, 4, 1, 2).merge()
      .setValue(s.jabatan || "Motorist Office")
      .setFontFamily("Arial").setFontSize(8).setFontColor(MGRAY)
      .setHorizontalAlignment("right").setBackground(WHITE);
    sheetTemp.setRowHeight(row, 14); row++;

    spacer(row, 10); row++;

    // ══════════════════════════════════════
    // FOOTER IMAGE — center
    // ══════════════════════════════════════
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("").setBackground(BLUE);
    sheetTemp.setRowHeight(row, 42);

    try {
      const footerFile  = DriveApp.getFileById("1yeMFGG8FOEfZsouqGZGK-yJCkMvmXFox");
      const footerBlob  = footerFile.getBlob();
      const footerImage = sheetTemp.insertImage(footerBlob, 1, row);
      footerImage.setWidth(120).setHeight(36);
      // Center: total width 559, image 120 → offset = (559-120)/2 = 219
      footerImage.setAnchorCellXOffset(219);
      footerImage.setAnchorCellYOffset(3);
    } catch(e) {
      Logger.log("Footer image error: " + e.message);
    }
    row++;

    // Teks footer di bawah image
    sheetTemp.getRange(row, 1, 1, 5).merge()
      .setValue("Dokumen ini diterbitkan otomatis oleh sistem Admin CWS Kuningan")
      .setFontFamily("Arial").setFontSize(7).setFontColor(LGRAY)
      .setHorizontalAlignment("center").setVerticalAlignment("middle")
      .setBackground(BLUE);
    sheetTemp.setRowHeight(row, 14); row++;

    // ══════════════════════════════════════
    // BORDER LUAR
    // ══════════════════════════════════════
    const totalRows = row - 1;
    sheetTemp.getRange(1, 1, totalRows, 5)
      .setBorder(true, true, true, true, false, false,
        "#cccccc", SpreadsheetApp.BorderStyle.SOLID);

    SpreadsheetApp.flush();
    Utilities.sleep(2000);

    // ══════════════════════════════════════
    // EXPORT PDF — A5 Portrait
    // ══════════════════════════════════════
    const ssId  = ss.getId();
    const shId  = sheetTemp.getSheetId();
    const oauthToken = ScriptApp.getOAuthToken();

    const exportUrl = "https://docs.google.com/spreadsheets/d/" + ssId +
      "/export?" + [
        "format=pdf", "gid=" + shId,
        "size=A5", "portrait=true", "fitw=true",
        "gridlines=false", "printtitle=false",
        "sheetnames=false", "pagenumbers=false",
        "top_margin=0.3", "bottom_margin=0.3",
        "left_margin=0.3", "right_margin=0.3"
      ].join("&");

    const response = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + oauthToken },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      ss.deleteSheet(sheetTemp);
      return null;
    }

    const blob = response.getBlob()
      .setName("SlipGaji_" + s.nama_karyawan + "_" + s.bulan + s.tahun + ".pdf");

    const folder = DriveApp.getRootFolder();
    const file   = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    SpreadsheetApp.flush();
    ss.deleteSheet(sheetTemp);

    return file.getDownloadUrl();

  } catch (error) {
    console.error("generateSlipPDF error:", error.toString());
    try {
      const cleanSheet = getSpreadsheet().getSheetByName("TempSlip");
      if (cleanSheet) getSpreadsheet().deleteSheet(cleanSheet);
    } catch(e) {}
    return null;
  }
}

// 🔧 PERBAIKAN: Fungsi test untuk debugging — gunakan token dummy atau ambil dari session
function testGeneratePDF() {
  // Untuk testing, kita perlu token yang valid
  // Cara alternatif: ambil session dari user yang sedang login
  const props = PropertiesService.getScriptProperties().getProperties();
  let validToken = null;
  
  // Cari token yang masih aktif
  for (let key in props) {
    if (key.startsWith('token_')) {
      try {
        const session = JSON.parse(props[key]);
        if (session && session.role === 'admin') {
          validToken = session.token;
          break;
        }
      } catch(e) {}
    }
  }
  
  if (!validToken) {
    Logger.log("❌ GAGAL: Tidak ada session admin aktif");
    return;
  }
  
  const idSlip = "SLP001";
  const url = generateSlipPDF(validToken, idSlip);  // ✅ 2 parameter
  if (url) {
    Logger.log("✅ BERHASIL! URL: " + url);
  } else {
    Logger.log("❌ GAGAL");
  }
}

// -----------------------------------------------
// SECTION 6: ACHIEVEMENT REALTIME SEMUA KARYAWAN
// -----------------------------------------------
 
function getAchievementRealtimeAdmin(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    // Cari periode KPI yang aktif (status = "Aktif")
    const sheetPeriode = getSheet('Periode_KPI');
    if (!sheetPeriode) {
      return { success: false, message: "Sheet Periode_KPI tidak ditemukan" };
    }
    
    const dataPeriode = sheetPeriode.getDataRange().getValues();
    let periodeAktif = null;
    
    // Cari periode dengan status "Aktif"
    for (let i = 1; i < dataPeriode.length; i++) {
      if (dataPeriode[i][5] === "Aktif") {
        periodeAktif = {
          id: dataPeriode[i][0],
          bulan: dataPeriode[i][1],
          tahun: dataPeriode[i][2].toString(),
          tgl_mulai: new Date(dataPeriode[i][3]),
          tgl_selesai: new Date(dataPeriode[i][4]),
          hk_target: dataPeriode[i][6] || 0
        };
        break; // Ambil periode aktif pertama
      }
    }
    
    if (!periodeAktif) {
      return { success: false, message: "Belum ada periode KPI aktif" };
    }

    const bulanIni = periodeAktif.bulan;
    const tahunIni = periodeAktif.tahun;

    // Ambil semua karyawan aktif
    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const dataKaryawan  = sheetKaryawan.getDataRange().getValues();

    // Ambil semua target periode aktif
    const sheetTarget = getSheet(SHEET_CONFIG.TARGET_KPI);
    const dataTarget  = sheetTarget.getDataRange().getValues();

    // Ambil semua realisasi periode aktif
    const sheetReal = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const dataReal  = sheetReal.getDataRange().getValues();

    // Build map target: idKaryawan → data
    const targetMap = {};
    for (let i = 1; i < dataTarget.length; i++) {
      if (
        dataTarget[i][3].toString().trim() === bulanIni &&
        dataTarget[i][4].toString().trim() === tahunIni
      ) {
        const id = dataTarget[i][1].toString().trim();
        targetMap[id] = {
          ec_p1 : Number(dataTarget[i][5])  || 0,
          ec_p2 : Number(dataTarget[i][6])  || 0,
          ec_gdp: Number(dataTarget[i][7])  || 0,
          omset : Number(dataTarget[i][8])  || 0,
          call  : Number(dataTarget[i][9])  || 0,
          kopi  : Number(dataTarget[i][10]) || 0,
          hk    : Number(dataTarget[i][11]) || 0
        };
      }
    }

    // Build map realisasi: idKaryawan → data
    const realisasiMap = {};
    for (let i = 1; i < dataReal.length; i++) {
      if (
        dataReal[i][3].toString().trim() === bulanIni &&
        dataReal[i][4].toString().trim() === tahunIni
      ) {
        const id = dataReal[i][1].toString().trim();
        realisasiMap[id] = {
          ec_p1 : Number(dataReal[i][5])  || 0,
          ec_p2 : Number(dataReal[i][6])  || 0,
          ec_gdp: Number(dataReal[i][7])  || 0,
          omset : Number(dataReal[i][8])  || 0,
          call  : Number(dataReal[i][9])  || 0,
          kopi  : Number(dataReal[i][10]) || 0,
          hk    : Number(dataReal[i][11]) || 0
        };
      }
    }

    const kpiList = [
      { key: "ec_p1",  label: "EC P1",  is_qty: false },
      { key: "ec_p2",  label: "EC P2",  is_qty: false },
      { key: "ec_gdp", label: "EC GDP", is_qty: false },
      { key: "omset",  label: "Omset",  is_qty: false },
      { key: "call",   label: "Call",   is_qty: false },
      { key: "kopi",   label: "Kopi",   is_qty: true  },
      { key: "hk",     label: "HK",     is_qty: true  }
    ];

    function hitungBadge(real, tgt, sisaHK) {
      if (tgt === 0) return "no_target";
      const persen = Math.round((real / tgt) * 100);
      if (real > tgt)      return "over";
      if (persen >= 100)   return "tercapai";
      if (sisaHK === 0)    return "waktu_habis";
      if (persen >= 80)    return "hampir";
      return "jauh";
    }

    const result = [];

    for (let i = 1; i < dataKaryawan.length; i++) {
      if (dataKaryawan[i][0] === "") continue;
      if (dataKaryawan[i][7].toString().trim() !== "Aktif") continue;

      const idK  = dataKaryawan[i][0].toString().trim();
      const nama = dataKaryawan[i][1].toString().trim();
      const tgt  = targetMap[idK];
      const real = realisasiMap[idK];

      if (!tgt || !real) {
        result.push({
          id_karyawan : idK,
          nama        : nama,
          status      : "no_data",
          items       : []
        });
        continue;
      }

      const sisaHK = Math.max(0, tgt.hk - real.hk);

      const hkAktual = real.hk;

      const items = kpiList.map(function(kpi) {
        const t    = tgt[kpi.key];
        const r    = real[kpi.key];
        const persen  = t > 0 ? Math.round((r / t) * 100) : 0;
        const selisih = Math.max(0, t - r);

        let perHari = 0;
        let onTrack = false;
        let sisaQty = 0;

        if (kpi.is_qty) {
          sisaQty = Math.max(0, t - r);
          onTrack = (r === t);
        } else {
          const totalTarget    = t * tgt.hk;
          const totalAktual    = r * hkAktual;
          const sisaTotalHarus = totalTarget - totalAktual;
          perHari  = (sisaHK > 0 && t > 0) ? Math.ceil(sisaTotalHarus / sisaHK) : 0;
          perHari  = Math.max(0, perHari);
          onTrack  = (r === t);
        }

        const badge = hitungBadge(r, t, sisaHK);

        return {
          label    : kpi.label,
          target   : t,
          realisasi: r,
          persen   : persen,
          selisih  : selisih,
          per_hari : perHari,
          sisa_qty : sisaQty,
          on_track : onTrack,
          is_qty   : kpi.is_qty,
          badge    : badge
        };
      });

      // Hitung overall status (worst badge wins)
      const badgePriority = ["jauh","waktu_habis","hampir","over","tercapai","no_target"];
      let overallBadge = "tercapai";
      items.forEach(function(item) {
        if (badgePriority.indexOf(item.badge) < badgePriority.indexOf(overallBadge)) {
          overallBadge = item.badge;
        }
      });

      result.push({
        id_karyawan   : idK,
        nama          : nama,
        status        : "ok",
        sisa_hk       : sisaHK,
        hk_target     : tgt.hk,
        hk_aktual     : real.hk,
        overall_badge : overallBadge,
        items         : items
      });
    }

    return {
      success : true,
      data: {
        bulan  : bulanIni,
        tahun  : tahunIni,
        karyawan: result
      }
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// =============================================
// SECTION: MANAJEMEN PERIODE KPI
// =============================================

// Ambil semua periode KPI
// Ambil semua periode KPI
function getAllPeriodeKPI(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== 'admin') return { success: false, message: 'Akses ditolak' };

    const sheet = getSheet('Periode_KPI');
    if (!sheet) return { success: false, data: [] };

    const data = sheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      result.push({
        id          : data[i][0],
        bulan       : data[i][1],
        tahun       : data[i][2],
        tgl_mulai   : data[i][3] ? Utilities.formatDate(new Date(data[i][3]), Session.getTimeZone(), 'dd/MM/yyyy') : '',
        tgl_selesai : data[i][4] ? Utilities.formatDate(new Date(data[i][4]), Session.getTimeZone(), 'dd/MM/yyyy') : '',
        status      : data[i][5] || '',
        hk_target   : data[i][6] || 0  // Tambahkan HK_Target_KPI
      });
    }

    return { success: true, data: result.reverse() };
  } catch(e) {
    return { success: false, message: e.message };
  }
}

// Simpan periode KPI baru
function simpanPeriodeKPI(token, form) {
  try {
    const session = getSession(token);
    if (!session || session.role !== 'admin') return { success: false, message: 'Akses ditolak' };

    const sheet = getSheet('Periode_KPI');
    if (!sheet) return { success: false, message: 'Sheet Periode_KPI tidak ditemukan' };

    // Generate ID
    const id = generateID('PRD', sheet, 0);

    const tglMulai   = new Date(form.tgl_mulai);
    const tglSelesai = new Date(form.tgl_selesai);

    if (isNaN(tglMulai) || isNaN(tglSelesai)) return { success: false, message: 'Format tanggal tidak valid' };
    if (tglSelesai < tglMulai) return { success: false, message: 'Tanggal selesai harus setelah tanggal mulai' };

    // Hitung HK_Target_KPI (Senin-Jumat, 5 hari kerja per minggu)
    const hkTarget = hitungHariKerja(tglMulai, tglSelesai);

    // Tambah baris baru
    sheet.appendRow([id, form.bulan, parseInt(form.tahun), tglMulai, tglSelesai, 'Aktif', hkTarget]);

    // Tambah formula Key_Unik di kolom V (22) untuk matching dengan slip gaji
    const newRow = sheet.getLastRow();
    sheet.getRange(newRow, 22).setFormula(
      '=IF(B' + newRow + '="";"";B' + newRow + '&"|"&D' + newRow + '&"|"&E' + newRow + ')'
    );

    // Otomatis hitung realisasi setelah periode disimpan
    const hitungResult = hitungRealisasiKPI(token, id); // ✅ Kirim token

    return { 
      success: true, 
      message: 'Periode berhasil disimpan. ' + (hitungResult.success ? hitungResult.message : 'Gagal menghitung realisasi: ' + hitungResult.message) 
    };
  } catch(e) {
    return { success: false, message: e.message };
  }
}
// Hapus periode KPI
function hapusPeriodeKPI(token, idPeriode) {
  try {
    const session = getSession(token);
    if (!session || session.role !== 'admin') return { success: false, message: 'Akses ditolak' };

    const sheet = getSheet('Periode_KPI');
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === idPeriode) {
        sheet.deleteRow(i + 1);
        return { success: true, message: 'Periode berhasil dihapus' };
      }
    }
    return { success: false, message: 'Periode tidak ditemukan' };
  } catch(e) {
    return { success: false, message: e.message };
  }
}

// =============================================
// CORE: Hitung & Upsert Realisasi KPI
// =============================================
function hitungRealisasiKPI(token, idPeriode) {
  try {
    // 🔧 PERBAIKAN: Validasi token
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }

    const ss            = getSpreadsheet();
    const sheetPeriode  = ss.getSheetByName('Periode_KPI');
    const sheetPenjualan= ss.getSheetByName('PENJUALAN');
    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const sheetRealisasi= getSheet(SHEET_CONFIG.REALISASI_KPI);

    if (!sheetPeriode || !sheetPenjualan || !sheetKaryawan || !sheetRealisasi) {
      return { success: false, message: 'Salah satu sheet tidak ditemukan' };
    }

    // Ambil data periode
    const periodeData = sheetPeriode.getDataRange().getValues();
    let periode = null;
    for (let i = 1; i < periodeData.length; i++) {
      if (periodeData[i][0] === idPeriode) {
        periode = {
          id         : periodeData[i][0],
          bulan      : periodeData[i][1],
          tahun      : periodeData[i][2],
          tgl_mulai  : new Date(periodeData[i][3]),
          tgl_selesai: new Date(periodeData[i][4])
        };
        break;
      }
    }
    
    if (!periode) {
      return { success: false, message: 'Periode tidak ditemukan' };
    }
    
    // Gunakan timezone yang konsisten
    const timeZone = Session.getTimeZone();
    // Set waktu ke awal & akhir hari
    periode.tgl_mulai.setHours(0, 0, 0, 0);
    periode.tgl_selesai.setHours(23, 59, 59, 999);

    // Ambil semua karyawan aktif
    const karyawanData = sheetKaryawan.getDataRange().getValues();
    const karyawanList = [];
    for (let i = 1; i < karyawanData.length; i++) {
      // Cek kolom status (kolom 8 = H, index 7)
      const status = karyawanData[i][7] ? karyawanData[i][7].toString().trim() : '';
      if (status === 'Aktif') {
        karyawanList.push({
          id  : karyawanData[i][0],
          nama: karyawanData[i][1]
        });
      }
    }

    // Ambil semua data penjualan dalam periode
    const penjualanData = sheetPenjualan.getDataRange().getValues();

    // Hitung per karyawan
    karyawanList.forEach(function(kar) {
      const namaUpper = kar.nama.toString().trim().toUpperCase();

      let totalP1   = 0, totalP2  = 0, totalGDP = 0;
      let totalOmset= 0, totalCall= 0, totalKopi= 0;
      let hkAktual  = 0;

      for (let i = 1; i < penjualanData.length; i++) {
        const tglRow  = new Date(penjualanData[i][0]);
        const namaRow = penjualanData[i][1] ? penjualanData[i][1].toString().trim().toUpperCase() : '';

        if (namaRow !== namaUpper) continue;
        if (tglRow < periode.tgl_mulai || tglRow > periode.tgl_selesai) continue;

        hkAktual++;

        // Kolom sesuai struktur PENJUALAN:
        // C(2)=Call, D(3)=EC P1, E(4)=EC P2
        // F(5)=EC DSUPER (GDP), 
        // BH(60)=QTY rokok: G,I,K,M,O,Q,S,U,W,Y,AA,AC,AE,AG,AI,AK,AM,AO,AQ,AS,AU,AW
        // = index 6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48
        // AZ(51)=QTY KOPI

        totalCall += parseFloat(penjualanData[i][2])  || 0;
        totalP1   += parseFloat(penjualanData[i][3])  || 0;
        totalP2   += parseFloat(penjualanData[i][4])  || 0;
        totalGDP  += parseFloat(penjualanData[i][5]) || 0; // EC D SUPER = GDP

        // Total QTY rokok (omset) - ambil dari kolom Total_QTY_Rokok (BH = index 59)
        totalOmset += parseFloat(penjualanData[i][61]) || 0;

        // Total KOPI - ambil dari kolom QTY_KOPI (BK = index 62)
        totalKopi += parseFloat(penjualanData[i][64]) || 0;
      }

      // Hitung rata-rata (kecuali Kopi = total langsung)
      const rataP1    = hkAktual > 0 ? totalP1    / hkAktual : 0;
      const rataP2    = hkAktual > 0 ? totalP2    / hkAktual : 0;
      const rataGDP   = hkAktual > 0 ? totalGDP   / hkAktual : 0;
      const rataOmset = hkAktual > 0 ? totalOmset / hkAktual : 0;
      const rataCall  = hkAktual > 0 ? totalCall  / hkAktual : 0;

      // Upsert ke Realisasi_KPI
      upsertRealisasiKPI(sheetRealisasi, {
        id_karyawan   : kar.id,
        nama          : kar.nama,
        bulan         : periode.bulan,
        tahun         : periode.tahun,
        ec_p1         : Math.round(rataP1 * 100) / 100,
        ec_p2         : Math.round(rataP2 * 100) / 100,
        ec_gdp        : Math.round(rataGDP * 100) / 100,
        omset         : Math.round(rataOmset * 100) / 100,
        kopi          : totalKopi,
        hk_aktual     : hkAktual,
        call          : Math.round(rataCall * 100) / 100
      });
    });

    return { success: true, message: 'Realisasi KPI berhasil dihitung' };
  } catch(e) {
    return { success: false, message: 'Error: ' + e.message };
  }
}

// Upsert: update jika nama+bulan+tahun ada, insert jika belum
function upsertRealisasiKPI(sheet, d) {
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const namaRow  = data[i][2] ? data[i][2].toString().trim().toUpperCase() : '';
    const bulanRow = data[i][3] ? data[i][3].toString().trim() : '';
    const tahunRow = data[i][4] ? data[i][4].toString().trim() : '';

    if (
      namaRow  === d.nama.toString().trim().toUpperCase() &&
      bulanRow === d.bulan.toString().trim() &&
      tahunRow === d.tahun.toString()
    ) {
      // Update kolom F-L (index 5-11)
      // Struktur: A=ID, B=ID_Karyawan, C=Nama, D=Bulan, E=Tahun,
      //           F=EC_P1, G=EC_P2, H=EC_GDP, I=Omset, J=Kopi, K=Call, L=HK_Aktual
      sheet.getRange(i + 1, 6, 1, 7).setValues([[
        d.ec_p1, d.ec_p2, d.ec_gdp, d.omset, d.call, d.kopi, d.hk_aktual
      ]]);
      return;
    }
  }

  // Insert baru
  const id = generateID('REL', sheet, 0);
  sheet.appendRow([
    id, d.id_karyawan, d.nama, d.bulan, d.tahun,
    d.ec_p1, d.ec_p2, d.ec_gdp, d.omset, d.call, d.kopi, d.hk_aktual
  ]);
}

// Refresh manual oleh admin — hitung ulang semua periode aktif
function refreshSemuaRealisasiKPI(token) {
  try {
    const session = getSession(token);
    if (!session || session.role !== 'admin') return { success: false, message: 'Akses ditolak' };

    const sheet = getSheet('Periode_KPI');
    if (!sheet) return { success: false, message: 'Sheet Periode_KPI tidak ditemukan' };

    const data = sheet.getDataRange().getValues();
    let count  = 0;

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][5] === 'Aktif') {
        const result = hitungRealisasiKPI(token, data[i][0]); // ✅ Kirim token
        if (result.success) count++;
      }
    }

    return { success: true, message: count + ' periode berhasil di-refresh' };
  } catch(e) {
    return { success: false, message: e.message };
  }
}

// Dipanggil otomatis dari User.gs setiap ada input rekap baru
function triggerHitungRealisasi(namaKaryawan) {
  try {
    const sheet = getSheet('Periode_KPI');
    if (!sheet) return;

    const now  = new Date();
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (!data[i][0] || data[i][5] !== 'Aktif') continue;
      const tglMulai   = new Date(data[i][3]); tglMulai.setHours(0,0,0,0);
      const tglSelesai = new Date(data[i][4]); tglSelesai.setHours(23,59,59,999);

      // Hanya hitung periode yang mencakup tanggal hari ini
      if (now >= tglMulai && now <= tglSelesai) {
        hitungRealisasiKPI(data[i][0]);
      }
    }
  } catch(e) {
    Logger.log('triggerHitungRealisasi error: ' + e.message);
  }
}

// =============================================
// EXPORT PDF REALISASI KPI
// =============================================

function getExportRealisasiData(token, bulan, tahun) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return { success: false, message: "Akses ditolak" };
    }
    
    // Cari periode KPI yang aktif atau sesuai pilihan
    const sheetPeriode = getSheet('Periode_KPI');
    let periode = null;
    
    if (sheetPeriode) {
      const dataPeriode = sheetPeriode.getDataRange().getValues();
      for (let i = 1; i < dataPeriode.length; i++) {
        if (dataPeriode[i][1] === bulan && dataPeriode[i][2].toString() === tahun) {
          periode = {
            bulan: dataPeriode[i][1],
            tahun: dataPeriode[i][2].toString(),
            hk_target: dataPeriode[i][6] || 0
          };
          break;
        }
      }
    }
    
    if (!periode) {
      periode = { bulan: bulan, tahun: tahun, hk_target: 0 };
    }
    
    // Ambil semua karyawan aktif
    const sheetKaryawan = getSheet(SHEET_CONFIG.KARYAWAN);
    const dataKaryawan = sheetKaryawan.getDataRange().getValues();
    const karyawanList = [];
    
    for (let i = 1; i < dataKaryawan.length; i++) {
      if (dataKaryawan[i][0] === "") continue;
      if (dataKaryawan[i][7] === "Aktif") {
        karyawanList.push({
          id: dataKaryawan[i][0].toString().trim(),
          nama: dataKaryawan[i][1].toString().trim()
        });
      }
    }
    
    // Ambil target KPI periode
    const sheetTarget = getSheet(SHEET_CONFIG.TARGET_KPI);
    const dataTarget = sheetTarget.getDataRange().getValues();
    const targetMap = {};
    
    for (let i = 1; i < dataTarget.length; i++) {
      if (dataTarget[i][3] === periode.bulan && dataTarget[i][4].toString() === periode.tahun) {
        const id = dataTarget[i][1].toString().trim();
        targetMap[id] = {
          ec_p1: Number(dataTarget[i][5]) || 0,
          ec_p2: Number(dataTarget[i][6]) || 0,
          ec_gdp: Number(dataTarget[i][7]) || 0,
          omset: Number(dataTarget[i][8]) || 0,
          call: Number(dataTarget[i][9]) || 0,
          kopi: Number(dataTarget[i][10]) || 0,
          hk: Number(dataTarget[i][11]) || 0
        };
      }
    }
    
    // Ambil realisasi KPI periode
    const sheetReal = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const dataReal = sheetReal.getDataRange().getValues();
    const realisasiMap = {};
    
    for (let i = 1; i < dataReal.length; i++) {
      if (dataReal[i][3] === periode.bulan && dataReal[i][4].toString() === periode.tahun) {
        const id = dataReal[i][1].toString().trim();
        realisasiMap[id] = {
          ec_p1: Number(dataReal[i][5]) || 0,
          ec_p2: Number(dataReal[i][6]) || 0,
          ec_gdp: Number(dataReal[i][7]) || 0,
          omset: Number(dataReal[i][8]) || 0,
          call: Number(dataReal[i][9]) || 0,
          kopi: Number(dataReal[i][10]) || 0,
          hk: Number(dataReal[i][11]) || 0
        };
      }
    }
    
    // Kumpulkan data per karyawan
    const result = [];
    for (let i = 0; i < karyawanList.length; i++) {
      const kar = karyawanList[i];
      const target = targetMap[kar.id];
      const realisasi = realisasiMap[kar.id];
      
      if (!target || !realisasi) {
        result.push({
          nama: kar.nama,
          hasData: false
        });
        continue;
      }
      
      const sisaHK = Math.max(0, target.hk - realisasi.hk);
      
      const kpiItems = [
        { label: "EC P1", target: target.ec_p1, realisasi: realisasi.ec_p1 },
        { label: "EC P2", target: target.ec_p2, realisasi: realisasi.ec_p2 },
        { label: "EC GDP", target: target.ec_gdp, realisasi: realisasi.ec_gdp },
        { label: "Omset", target: target.omset, realisasi: realisasi.omset },
        { label: "Call", target: target.call, realisasi: realisasi.call },
        { label: "Kopi", target: target.kopi, realisasi: realisasi.kopi },
        { label: "HK", target: target.hk, realisasi: realisasi.hk }
      ];
      
      result.push({
        nama: kar.nama,
        hasData: true,
        sisa_hk: sisaHK,
        hk_target: target.hk,
        hk_aktual: realisasi.hk,
        items: kpiItems
      });
    }
    
    return {
      success: true,
      data: {
        bulan: periode.bulan,
        tahun: periode.tahun,
        export_date: Utilities.formatDate(new Date(), Session.getTimeZone(), "dd MMMM yyyy"),
        karyawan: result
      }
    };
    
  } catch(e) {
    Logger.log("getExportRealisasiData error: " + e.message);
    return { success: false, message: e.message };
  }
}

function generateRealisasiPDF(token, bulan, tahun) {
  try {
    const session = getSession(token);
    if (!session || session.role !== "admin") {
      return null;
    }
    
    // Ambil data
    const dataResult = getExportRealisasiData(token, bulan, tahun);
    if (!dataResult.success) return null;
    
    const exportData = dataResult.data;
    const ss = getSpreadsheet();
    
    // Buat sheet temporary
    let tempSheet = ss.getSheetByName("TempExportRealisasi");
    if (tempSheet) ss.deleteSheet(tempSheet);
    tempSheet = ss.insertSheet("TempExportRealisasi");
    tempSheet.setHiddenGridlines(true);
    
    let row = 1;
    
    // ========== HEADER ==========
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("CWS KUNINGAN")
      .setFontSize(16).setFontWeight("bold")
      .setHorizontalAlignment("center");
    row++;
    
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("LAPORAN REALISASI KPI")
      .setFontSize(14).setFontWeight("bold")
      .setHorizontalAlignment("center");
    row++;
    
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("Periode: " + exportData.bulan + " " + exportData.tahun)
      .setFontSize(11)
      .setHorizontalAlignment("center");
    row++;
    
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("Tanggal Export: " + exportData.export_date)
      .setFontSize(10)
      .setFontColor("#666666")
      .setHorizontalAlignment("center");
    row++;
    row++;
    
    // ========== TABEL RINGKASAN ==========
    // Header tabel: No, Karyawan, EC P1, EC P2, EC GDP, Omset, Call, Kopi, HK
    const headers = ["No", "Karyawan", "EC P1", "EC P2", "EC GDP", "Omset", "Call", "Kopi", "HK"];
    for (let i = 0; i < headers.length; i++) {
      tempSheet.getRange(row, i + 1)
        .setValue(headers[i])
        .setFontWeight("bold")
        .setBackground("#2d3748")
        .setFontColor("#ffffff")
        .setHorizontalAlignment("center");
    }
    row++;
    
    let no = 1;
    for (let i = 0; i < exportData.karyawan.length; i++) {
      const kar = exportData.karyawan[i];
      
      tempSheet.getRange(row, 1).setValue(no).setHorizontalAlignment("center");
      tempSheet.getRange(row, 2).setValue(kar.nama).setFontWeight("bold");
      
      if (kar.hasData) {
        // Format: Realisasi/Target lalu di sebelahnya selisih (hanya jika negatif)
        for (let j = 0; j < kar.items.length; j++) {
          const item = kar.items[j];
          const real = item.realisasi;
          const tgt = item.target;
          const selisih = real - tgt;
          
          // Tampilkan realisasi/target
          const displayValue = real + "/" + tgt;
          const cell = tempSheet.getRange(row, 3 + j);
          cell.setValue(displayValue);
          cell.setHorizontalAlignment("center");
          
          // Jika selisih negatif, tambahkan selisih di kolom sebelah kanan
          // Karena kita ingin selisih di samping nilai, perlu geser kolom
          // Tapi karena format tabel fixed, kita masukkan selisih di cell yang sama atau terpisah?
          // Sesuai contoh: "85/100 -15" artinya satu kolom berisi "85/100" dan kolom berikutnya "-15"
          // Tapi contoh menunjukkan setiap KPI punya 1 kolom, selisih di dalamnya.
          // Saya akan format sebagai: "85/100 (-15)" jika negatif, atau "165/150" jika positif
          
          let finalValue = displayValue;
          if (selisih < 0) {
            finalValue = displayValue + " (-" + Math.abs(selisih) + ")";
            cell.setFontColor("#e53e3e");
          } else {
            cell.setFontColor("#38a169");
          }
          cell.setValue(finalValue);
        }
      } else {
        tempSheet.getRange(row, 3, 1, 7).merge()
          .setValue("Belum ada data")
          .setHorizontalAlignment("center")
          .setFontColor("#a0aec0");
      }
      
      row++;
      no++;
    }
    
    row++;
    row++;
    
    // ========== DETAIL PER KARYAWAN ==========
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("DETAIL PER KARYAWAN")
      .setFontSize(12).setFontWeight("bold")
      .setBackground("#edf2f7")
      .setHorizontalAlignment("center");
    row++;
    row++;
    
    for (let i = 0; i < exportData.karyawan.length; i++) {
      const kar = exportData.karyawan[i];
      if (!kar.hasData) continue;
      
      // Nama karyawan
      tempSheet.getRange(row, 1, 1, 9).merge()
        .setValue(kar.nama)
        .setFontSize(11).setFontWeight("bold")
        .setBackground("#e2e8f0");
      row++;
      
      // Sisa HK
      tempSheet.getRange(row, 1, 1, 9).merge()
        .setValue("Sisa Hari Kerja: " + kar.sisa_hk + " hari")
        .setFontSize(10)
        .setFontColor("#718096");
      row++;
      
      // Header detail: KPI, Target, Realisasi, Kekurangan, Progress
      const detailHeaders = ["KPI", "Target", "Realisasi", "Kekurangan", "Progress"];
      for (let j = 0; j < detailHeaders.length; j++) {
        tempSheet.getRange(row, j + 1)
          .setValue(detailHeaders[j])
          .setFontWeight("bold")
          .setBackground("#cbd5e0")
          .setHorizontalAlignment("center");
      }
      row++;
      
      for (let j = 0; j < kar.items.length; j++) {
        const item = kar.items[j];
        const real = item.realisasi;
        const tgt = item.target;
        const selisih = real - tgt;
        const kekurangan = selisih < 0 ? Math.abs(selisih) : "-";
        const persen = tgt > 0 ? Math.round((real / tgt) * 100) : 0;
        
        tempSheet.getRange(row, 1).setValue(item.label);
        tempSheet.getRange(row, 2).setValue(tgt).setHorizontalAlignment("center");
        tempSheet.getRange(row, 3).setValue(real).setHorizontalAlignment("center");
        
        const kekuranganCell = tempSheet.getRange(row, 4);
        kekuranganCell.setValue(kekurangan).setHorizontalAlignment("center");
        if (selisih < 0) {
          kekuranganCell.setFontColor("#e53e3e").setFontWeight("bold");
        }
        
        // Progress hanya persentase (tanpa progress bar karakter)
        tempSheet.getRange(row, 5).setValue(persen + "%").setHorizontalAlignment("center");
        
        row++;
      }
      
      row++;
      row++;
    }
    
    // ========== FOOTER ==========
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("Dokumen ini diterbitkan otomatis oleh sistem Admin CWS Kuningan")
      .setFontSize(9)
      .setFontColor("#a0aec0")
      .setHorizontalAlignment("center");
    row++;
    
    tempSheet.getRange(row, 1, 1, 9).merge()
      .setValue("© 2026 CWS Kuningan - All rights reserved")
      .setFontSize(9)
      .setFontColor("#a0aec0")
      .setHorizontalAlignment("center");
    
    // Set lebar kolom agar rapi
    tempSheet.setColumnWidth(1, 40);   // No
    tempSheet.setColumnWidth(2, 160);  // Karyawan
    tempSheet.setColumnWidth(3, 90);   // EC P1
    tempSheet.setColumnWidth(4, 90);   // EC P2
    tempSheet.setColumnWidth(5, 90);   // EC GDP
    tempSheet.setColumnWidth(6, 100);  // Omset
    tempSheet.setColumnWidth(7, 70);   // Call
    tempSheet.setColumnWidth(8, 70);   // Kopi
    tempSheet.setColumnWidth(9, 70);   // HK
    
    SpreadsheetApp.flush();
    Utilities.sleep(3000);
    
    // Export ke PDF
    const ssId = ss.getId();
    const shId = tempSheet.getSheetId();
    const oauthToken = ScriptApp.getOAuthToken();
    
    const exportUrl = "https://docs.google.com/spreadsheets/d/" + ssId +
      "/export?format=pdf&gid=" + shId +
      "&size=A4&portrait=true&fitw=true&gridlines=false" +
      "&printtitle=false&sheetnames=false&pagenumbers=true" +
      "&top_margin=0.5&bottom_margin=0.5&left_margin=0.5&right_margin=0.5";
    
    const response = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + oauthToken },
      muteHttpExceptions: true
    });
    
    const responseCode = response.getResponseCode();
    Logger.log("Response code: " + responseCode);
    
    if (responseCode !== 200) {
      ss.deleteSheet(tempSheet);
      Logger.log("Export failed with code: " + responseCode);
      return null;
    }
    
    const blob = response.getBlob()
      .setName("Realisasi_KPI_" + exportData.bulan + "_" + exportData.tahun + ".pdf");
    
    const folder = DriveApp.getRootFolder();
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    
    ss.deleteSheet(tempSheet);
    
    return file.getDownloadUrl();
    
  } catch(e) {
    Logger.log("generateRealisasiPDF error: " + e.message);
    try {
      const ss = getSpreadsheet();
      const cleanSheet = ss.getSheetByName("TempExportRealisasi");
      if (cleanSheet) ss.deleteSheet(cleanSheet);
    } catch(e2) {}
    return null;
  }
}

function getRealisasiHTML(token, bulan, tahun) {
      try {
        const session = getSession(token);
        if (!session || session.role !== "admin") {
          return { success: false, message: "Akses ditolak" };
        }
        
        // Ambil data
        const dataResult = getExportRealisasiData(token, bulan, tahun);
        if (!dataResult.success) {
          return { success: false, message: dataResult.message };
        }
        
        const exportData = dataResult.data;
        
        // Bangun HTML
        let html = `<!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Laporan Realisasi KPI - ${exportData.bulan} ${exportData.tahun}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: 'Segoe UI', 'Arial', sans-serif;
          background: #e2e8f0;
          padding: 40px 20px;
          display: flex;
          justify-content: center;
        }
        .report-container {
          max-width: 1280px;
          width: 100%;
          background: white;
          box-shadow: 0 10px 40px rgba(0,0,0,0.1);
          border-radius: 8px;
          overflow: hidden;
        }
        .report {
          padding: 30px;
        }
        .header {
          text-align: center;
          border-bottom: 2px solid #1a365d;
          padding-bottom: 20px;
          margin-bottom: 24px;
        }
        .header h1 {
          font-size: 24px;
          color: #1a365d;
          margin-bottom: 4px;
        }
        .header h2 {
          font-size: 18px;
          color: #2d3748;
          font-weight: normal;
          margin-bottom: 4px;
        }
        .header .periode {
          font-size: 14px;
          color: #718096;
        }
        .header .export-date {
          font-size: 12px;
          color: #a0aec0;
          margin-top: 8px;
        }
        .summary-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 30px;
          font-size: 12px;
        }
        .summary-table th {
          background: #2d3748;
          color: white;
          padding: 10px 8px;
          text-align: center;
          font-weight: 600;
          border: 1px solid #4a5568;
        }
        .summary-table td {
          padding: 8px 6px;
          text-align: center;
          border: 1px solid #e2e8f0;
          color: #2d3748;
        }
        .summary-table td:first-child {
          text-align: center;
          font-weight: 600;
          background: #f7fafc;
        }
        .summary-table td:nth-child(2) {
          text-align: left;
          font-weight: 600;
        }
        .detail-section {
          margin-top: 30px;
        }
        .detail-card {
          background: #f7fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          margin-bottom: 20px;
          overflow: hidden;
          page-break-inside: avoid;
        }
        .detail-header {
          background: #edf2f7;
          padding: 12px 16px;
          border-bottom: 1px solid #e2e8f0;
        }
        .detail-header h3 {
          font-size: 14px;
          font-weight: 700;
          color: #1a365d;
        }
        .detail-header .sisa-hk {
          font-size: 11px;
          color: #718096;
          margin-top: 4px;
        }
        .detail-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 11px;
        }
        .detail-table th {
          background: #e2e8f0;
          padding: 8px 10px;
          text-align: center;
          font-weight: 600;
          color: #2d3748;
          border-bottom: 1px solid #cbd5e0;
        }
        .detail-table td {
          padding: 8px 10px;
          text-align: center;
          border-bottom: 1px solid #e2e8f0;
          color: #2d3748;
        }
        .detail-table td:first-child {
          text-align: left;
          font-weight: 600;
        }
        .footer {
          text-align: center;
          font-size: 10px;
          color: #a0aec0;
          border-top: 1px solid #e2e8f0;
          padding-top: 16px;
          margin-top: 24px;
        }
        .no-print {
          text-align: center;
          margin-top: 20px;
          padding: 16px;
          background: #edf2f7;
          border-top: 1px solid #cbd5e0;
        }
        .no-print button {
          background: #2b6cb0;
          color: white;
          border: none;
          padding: 10px 24px;
          border-radius: 6px;
          font-size: 14px;
          cursor: pointer;
          margin: 0 8px;
        }
        .no-print button:hover {
          background: #2c5282;
        }
        @media print {
          body { background: white; padding: 0; }
          .report-container { box-shadow: none; }
          .no-print { display: none; }
          .detail-card { page-break-inside: avoid; }
        }
      </style>
    </head>
    <body>
    <div class="report-container">
      <div class="report">
        <div class="header">
          <h1>CWS KUNINGAN</h1>
          <h2>LAPORAN REALISASI KPI</h2>
          <div class="periode">Periode: ${exportData.bulan} ${exportData.tahun}</div>
          <div class="export-date">Tanggal Cetak: ${exportData.export_date}</div>
        </div>
        
        <table class="summary-table">
          <thead>
            <tr><th>No</th><th>Karyawan</th><th>EC P1</th><th>EC P2</th><th>EC GDP</th><th>Omset</th><th>Call</th><th>Kopi</th><th>HK</th></tr>
          </thead>
          <tbody>`;
        
        let no = 1;
        for (let i = 0; i < exportData.karyawan.length; i++) {
          const kar = exportData.karyawan[i];
          html += `<tr>`;
          html += `<td>${no}</td>`;
          html += `<td>${kar.nama}</td>`;
          
          if (kar.hasData) {
            for (let j = 0; j < kar.items.length; j++) {
              const item = kar.items[j];
              const real = item.realisasi;
              const tgt = item.target;
              const selisih = real - tgt;
              
              let displayValue = real + "/" + tgt;
              let style = "";
              
              if (selisih < 0) {
                displayValue += " (-" + Math.abs(selisih) + ")";
                style = 'style="color: #e53e3e; font-weight: bold;"';
              } else if (selisih > 0) {
                style = 'style="color: #38a169;"';
              }
              
              html += `<td ${style}>${displayValue}</td>`;
            }
          } else {
            html += `<td colspan="7">Belum ada data</td>`;
          }
          
          html += `</tr>`;
          no++;
        }
        
        html += `
          </tbody>
        </table>
        <div class="footer">
          Dokumen ini diterbitkan otomatis oleh sistem Admin CWS Kuningan<br>
          © 2026 CWS Kuningan - All rights reserved
        </div>
      </div>
      
      <div class="no-print">
        <button onclick="window.print()">🖨️ Print / Save as PDF</button>
        <button onclick="window.close()">Tutup</button>
        <p style="margin-top: 8px; font-size: 12px; color: #718096;">Gunakan tombol Print, lalu pilih "Save as PDF"</p>
      </div>
    </div>
    <script>
      console.log('Laporan siap - gunakan Print untuk save sebagai PDF');
    </script>
    </body>
    </html>`;
        
        return { success: true, html: html };
        
      } catch(e) {
        Logger.log("getRealisasiHTML error: " + e.message);
        return { success: false, message: e.message };
      }
}