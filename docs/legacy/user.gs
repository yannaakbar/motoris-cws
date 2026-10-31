// =============================================
// USER.GS — Semua Fungsi Karyawan/User
// =============================================

// -----------------------------------------------
// SECTION 1: DATA PROFIL KARYAWAN
// -----------------------------------------------
function getCachedData(sheetName, userId) {
  const cache = CacheService.getScriptCache();
  const cacheKey = sheetName + '_' + (userId || 'public');
  const cached = cache.get(cacheKey);

  if (cached) {
    return JSON.parse(cached);
  }

  const sheet = getSheet(sheetName);
  const data  = sheet.getDataRange().getValues();

  cache.put(cacheKey, JSON.stringify(data), 60); // cache 60 detik
  return data;
}

// Ambil profil karyawan yang sedang login
function getProfilSaya(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.KARYAWAN);
    const data = getCachedData(SHEET_CONFIG.KARYAWAN, session.id_karyawan);

    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim() === session.id_karyawan.trim()) {
        return {
          success: true,
          data: {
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
          }
        };
      }
    }

    return { success: false, message: "Data karyawan tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 2: DATA TARGET KPI SAYA
// -----------------------------------------------

// Ambil semua target KPI milik karyawan yang login
function getTargetKPISaya(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.TARGET_KPI);
    const data = getCachedData(SHEET_CONFIG.TARGET_KPI, session.id_karyawan);
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;

      // Hanya tampilkan data milik karyawan yang login
      if (data[i][1].toString().trim() === session.id_karyawan.trim()) {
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
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// Ambil target KPI bulan & tahun tertentu
function getTargetKPIBulanIni(token, bulan, tahun) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.TARGET_KPI);
    const data = getCachedData(SHEET_CONFIG.TARGET_KPI, session.id_karyawan);;

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;

      const matchID    = data[i][1].toString().trim() === session.id_karyawan.trim();
      const matchBulan = data[i][3].toString().trim() === bulan.trim();
      const matchTahun = data[i][4].toString().trim() === tahun.trim();

      if (matchID && matchBulan && matchTahun) {
        return {
          success: true,
          data: {
            id_target : data[i][0],
            bulan     : data[i][3],
            tahun     : data[i][4],
            ec_p1     : data[i][5],
            ec_p2     : data[i][6],
            ec_gdp    : data[i][7],
            omset     : data[i][8],
            call      : data[i][9],
            kopi      : data[i][10],
            hk        : data[i][11]
          }
        };
      }
    }

    return { success: false, message: "Data target tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 3: DATA REALISASI KPI SAYA
// -----------------------------------------------

// Ambil semua realisasi KPI milik karyawan yang login
function getRealisasiKPISaya(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const data = getCachedData(SHEET_CONFIG.REALISASI_KPI, session.id_karyawan);
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;

      if (data[i][1].toString().trim() === session.id_karyawan.trim()) {
        result.push({
          id_realisasi  : data[i][0],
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
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 4: DATA PERBANDINGAN TARGET VS REALISASI
// -----------------------------------------------

// Ambil perbandingan target vs realisasi bulan tertentu
function getPerbandinganKPI(token, bulan, tahun) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const key = session.id_karyawan + "|" + bulan + "|" + tahun;

    // Ambil target
    const sheetTarget = getSheet(SHEET_CONFIG.TARGET_KPI);
    const dataTarget  = sheetTarget.getDataRange().getValues();
    let target = null;

    for (let i = 1; i < dataTarget.length; i++) {
      const keyTarget = dataTarget[i][1] + "|" + dataTarget[i][3] + "|" + dataTarget[i][4];
      if (keyTarget === key) {
        target = {
          ec_p1 : dataTarget[i][5],
          ec_p2 : dataTarget[i][6],
          ec_gdp: dataTarget[i][7],
          omset : dataTarget[i][8],
          call  : dataTarget[i][9],
          kopi  : dataTarget[i][10],
          hk    : dataTarget[i][11]
        };
        break;
      }
    }

    // Ambil realisasi
    const sheetReal = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const dataReal  = sheetReal.getDataRange().getValues();
    let realisasi = null;

    for (let i = 1; i < dataReal.length; i++) {
      const keyReal = dataReal[i][1] + "|" + dataReal[i][3] + "|" + dataReal[i][4];
      if (keyReal === key) {
        realisasi = {
          ec_p1     : dataReal[i][5],
          ec_p2     : dataReal[i][6],
          ec_gdp    : dataReal[i][7],
          omset     : dataReal[i][8],
          call      : dataReal[i][9],
          kopi      : dataReal[i][10],
          hk        : dataReal[i][11],
          status_kpi: dataReal[i][12]
        };
        break;
      }
    }

    if (!target) {
      return { success: false, message: "Data target tidak ditemukan" };
    }

    if (!realisasi) {
      return { success: false, message: "Data realisasi tidak ditemukan" };
    }

    // Hitung persentase pencapaian
    const perbandingan = {
      bulan     : bulan,
      tahun     : tahun,
      status_kpi: realisasi.status_kpi,
      items: [
        {
          label     : "EC P1",
          target    : target.ec_p1,
          realisasi : realisasi.ec_p1,
          persen    : target.ec_p1 > 0
                      ? Math.round((realisasi.ec_p1 / target.ec_p1) * 100)
                      : 0
        },
        {
          label     : "EC P2",
          target    : target.ec_p2,
          realisasi : realisasi.ec_p2,
          persen    : target.ec_p2 > 0
                      ? Math.round((realisasi.ec_p2 / target.ec_p2) * 100)
                      : 0
        },
        {
          label     : "EC GDP",
          target    : target.ec_gdp,
          realisasi : realisasi.ec_gdp,
          persen    : target.ec_gdp > 0
                      ? Math.round((realisasi.ec_gdp / target.ec_gdp) * 100)
                      : 0
        },
        {
          label     : "Omset",
          target    : target.omset,
          realisasi : realisasi.omset,
          persen    : target.omset > 0
                      ? Math.round((realisasi.omset / target.omset) * 100)
                      : 0
        },
        {
          label     : "Call",
          target    : target.call,
          realisasi : realisasi.call,
          persen    : target.call > 0
                      ? Math.round((realisasi.call / target.call) * 100)
                      : 0
        },
        {
          label     : "Kopi",
          target    : target.kopi,
          realisasi : realisasi.kopi,
          persen    : target.kopi > 0
                      ? Math.round((realisasi.kopi / target.kopi) * 100)
                      : 0
        },
        {
          label     : "HK",
          target    : target.hk,
          realisasi : realisasi.hk,
          persen    : target.hk > 0
                      ? Math.round((realisasi.hk / target.hk) * 100)
                      : 0
        }
      ]
    };

    return { success: true, data: perbandingan };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 5: DATA INSENTIF SAYA
// -----------------------------------------------

// Ambil semua insentif milik karyawan yang login
function getInsentifSaya(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.INSENTIF);
    const data = getCachedData(SHEET_CONFIG.INSENTIF, session.id_karyawan);
    const result = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === "") continue;

      if (data[i][1].toString().trim() === session.id_karyawan.trim()) {
        result.push({
          id_insentif   : data[i][0],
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
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 6: DATA SLIP GAJI SAYA
// -----------------------------------------------

// Ambil semua slip gaji milik karyawan yang login
function getSlipGajiSaya(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    // Ambil bulan & tahun sekarang
    const now      = new Date();
    const bulanArr = ["Januari","Februari","Maret","April","Mei","Juni",
                      "Juli","Agustus","September","Oktober","November","Desember"];
    const bulanIni  = bulanArr[now.getMonth()];
    const tahunIni  = now.getFullYear().toString();

    // Ambil data Insentif untuk cek status bayar
    const sheetIns  = getSheet(SHEET_CONFIG.INSENTIF);
    const dataIns   = getCachedData(SHEET_CONFIG.INSENTIF, session.id_karyawan);

    // Buat map: "ID_Karyawan|Bulan|Tahun" -> status_bayar
    const statusMap = {};
    for (let i = 1; i < dataIns.length; i++) {
      if (dataIns[i][0] === "") continue;
      const key = dataIns[i][1] + "|" + dataIns[i][3] + "|" + dataIns[i][4];
      statusMap[key] = dataIns[i][11].toString().trim(); // Kolom L = Status_Bayar
    }

    // Ambil data Slip Gaji
    const sheetSlip = getSheet(SHEET_CONFIG.SLIP_GAJI);
    const dataSlip  = getCachedData(SHEET_CONFIG.SLIP_GAJI, session.id_karyawan);
    const result    = [];

    for (let i = 1; i < dataSlip.length; i++) {
      if (dataSlip[i][0] === "") continue;

      // Hanya data milik karyawan yang login
      if (dataSlip[i][1].toString().trim() !== session.id_karyawan.trim()) continue;

      const bulanSlip = dataSlip[i][4].toString().trim();
      const tahunSlip = dataSlip[i][5].toString().trim();

      // Cek status bayar dari sheet Insentif
      const keyIns     = session.id_karyawan + "|" + bulanSlip + "|" + tahunSlip;
      const statusBayar = statusMap[keyIns] || "Belum";

      // Jika bulan ini & belum dibayar → tidak ditampilkan
      const isBulanIni = (bulanSlip === bulanIni && tahunSlip === tahunIni);
      if (isBulanIni && statusBayar !== "Sudah") continue;

      result.push({
        id_slip        : dataSlip[i][0],
        bulan          : dataSlip[i][4],
        tahun          : dataSlip[i][5],
        hk_target      : dataSlip[i][6],
        hk_aktual      : dataSlip[i][7],
        gaji           : dataSlip[i][8],
        uang_bensin    : dataSlip[i][9],
        uang_makan     : dataSlip[i][10],
        tunj_tetap     : dataSlip[i][11],
        insentif       : dataSlip[i][12],
        sub_total      : dataSlip[i][13],
        pph_21         : dataSlip[i][14],
        bpjs_tk        : dataSlip[i][15],
        bpjs_kes       : dataSlip[i][16],
        jaminan        : dataSlip[i][17],
        biaya_tf       : dataSlip[i][18],
        total_potongan : dataSlip[i][19],
        diterima       : dataSlip[i][20],
        status_bayar   : statusBayar
      });
    }

    return { success: true, data: result };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}
// Ambil slip gaji detail berdasarkan ID
function getSlipGajiDetail(token, idSlip) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const sheet = getSheet(SHEET_CONFIG.SLIP_GAJI);
    const data = getCachedData(SHEET_CONFIG.SLIP_GAJI, session.id_karyawan);

    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim() !== idSlip.trim()) continue;

      // Keamanan: pastikan slip milik karyawan yang login
      if (data[i][1].toString().trim() !== session.id_karyawan.trim() &&
          session.role !== "admin") {
        return { success: false, message: "Akses ditolak" };
      }

      return {
        success: true,
        data: {
          id_slip       : data[i][0],
          id_karyawan   : data[i][1],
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
        }
      };
    }

    return { success: false, message: "Slip gaji tidak ditemukan" };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 7: DASHBOARD SUMMARY USER
// -----------------------------------------------

// Ambil ringkasan dashboard untuk user yang login
function getDashboardUser(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    const now      = new Date();
    const bulanArr = ["Januari","Februari","Maret","April","Mei","Juni",
                      "Juli","Agustus","September","Oktober","November","Desember"];
    const bulanIni  = bulanArr[now.getMonth()];
    const tahunIni  = now.getFullYear().toString();

    // Hitung bulan sebelumnya
    const bulanSebelumnyaIndex = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
    const tahunSebelumnya = now.getMonth() === 0
                            ? (now.getFullYear() - 1).toString()
                            : tahunIni;
    const bulanSebelumnya = bulanArr[bulanSebelumnyaIndex];

    // Ambil data target bulan ini
    const targetBulanIni = getTargetKPIBulanIni(token, bulanIni, tahunIni);

    // Ambil perbandingan bulan sebelumnya
    const perbandinganBulanLalu = getPerbandinganKPI(token, bulanSebelumnya, tahunSebelumnya);

    // Ambil insentif terakhir
    const allInsentif = getInsentifSaya(token);
    let insentifTerakhir = null;
    if (allInsentif.success && allInsentif.data.length > 0) {
      insentifTerakhir = allInsentif.data[allInsentif.data.length - 1];
    }

    // Ambil slip gaji terakhir
    const allSlip = getSlipGajiSaya(token);
    let slipTerakhir = null;
    if (allSlip.success && allSlip.data.length > 0) {
      slipTerakhir = allSlip.data[allSlip.data.length - 1];
    }

    return {
      success: true,
      data: {
        nama              : session.nama,
        bulan_ini         : bulanIni,
        tahun_ini         : tahunIni,
        bulan_sebelumnya  : bulanSebelumnya,
        target_bulan_ini  : targetBulanIni.success ? targetBulanIni.data : null,
        realisasi_bulan_lalu: perbandinganBulanLalu.success
                              ? perbandinganBulanLalu.data
                              : null,
        insentif_terakhir : insentifTerakhir,
        slip_terakhir     : slipTerakhir
      }
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}

// -----------------------------------------------
// SECTION 8: ACHIEVEMENT REALTIME USER
// -----------------------------------------------
 
function getAchievementRealtime(token) {
  try {
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }

    // Cari periode KPI yang aktif (status = "Aktif")
    const sheetPeriode = getSheet('Periode_KPI');
    if (!sheetPeriode) {
      return { success: false, message: "Sheet Periode_KPI tidak ditemukan" };
    }
    
    const dataPeriode = sheetPeriode.getDataRange().getValues();
    let periodeAktif = null;
    
    for (let i = 1; i < dataPeriode.length; i++) {
      if (dataPeriode[i][5] === "Aktif") {
        periodeAktif = {
          id: dataPeriode[i][0],
          bulan: dataPeriode[i][1],
          tahun: dataPeriode[i][2].toString()
        };
        break;
      }
    }
    
    if (!periodeAktif) {
      return { success: false, message: "Belum ada periode KPI aktif" };
    }

    const bulanIni = periodeAktif.bulan;
    const tahunIni = periodeAktif.tahun;

    // Ambil Target periode aktif
    const sheetTarget = getSheet(SHEET_CONFIG.TARGET_KPI);
    const dataTarget  = sheetTarget.getDataRange().getValues();
    let target = null;

    for (let i = 1; i < dataTarget.length; i++) {
      if (
        dataTarget[i][1].toString().trim() === session.id_karyawan.trim() &&
        dataTarget[i][3].toString().trim() === bulanIni &&
        dataTarget[i][4].toString().trim() === tahunIni
      ) {
        target = {
          ec_p1 : Number(dataTarget[i][5])  || 0,
          ec_p2 : Number(dataTarget[i][6])  || 0,
          ec_gdp: Number(dataTarget[i][7])  || 0,
          omset : Number(dataTarget[i][8])  || 0,
          call  : Number(dataTarget[i][9])  || 0,
          kopi  : Number(dataTarget[i][10]) || 0,
          hk    : Number(dataTarget[i][11]) || 0
        };
        break;
      }
    }

    if (!target) {
      return { success: false, message: "Belum ada target KPI untuk periode ini" };
    }

    // Ambil Realisasi periode aktif
    const sheetReal = getSheet(SHEET_CONFIG.REALISASI_KPI);
    const dataReal  = sheetReal.getDataRange().getValues();
    let realisasi = null;

    for (let i = 1; i < dataReal.length; i++) {
      if (
        dataReal[i][1].toString().trim() === session.id_karyawan.trim() &&
        dataReal[i][3].toString().trim() === bulanIni &&
        dataReal[i][4].toString().trim() === tahunIni
      ) {
        realisasi = {
          ec_p1 : Number(dataReal[i][5])  || 0,
          ec_p2 : Number(dataReal[i][6])  || 0,
          ec_gdp: Number(dataReal[i][7])  || 0,
          omset : Number(dataReal[i][8])  || 0,
          call  : Number(dataReal[i][9])  || 0,
          kopi  : Number(dataReal[i][10]) || 0,
          hk    : Number(dataReal[i][11]) || 0
        };
        break;
      }
    }

    if (!realisasi) {
      return { success: false, message: "Belum ada realisasi KPI untuk periode ini" };
    }

    // Sisa hari kerja
    const sisaHK = Math.max(0, target.hk - realisasi.hk);

    // Hitung achievement per KPI
    const kpiList = [
      { key: "ec_p1",  label: "EC P1",  is_qty: false },
      { key: "ec_p2",  label: "EC P2",  is_qty: false },
      { key: "ec_gdp", label: "EC GDP", is_qty: false },
      { key: "omset",  label: "Omset",  is_qty: false },
      { key: "call",   label: "Call",   is_qty: false },
      { key: "kopi",   label: "Kopi",   is_qty: true  },
      { key: "hk",     label: "HK",     is_qty: true  }
    ];

    const hkAktual = realisasi.hk;

    const items = kpiList.map(function(kpi) {
      const tgt  = target[kpi.key];
      const real = realisasi[kpi.key];
      const persen  = tgt > 0 ? Math.round((real / tgt) * 100) : 0;
      const selisih = Math.max(0, tgt - real);

      let perHari  = 0;
      let onTrack  = false;
      let sisaQty  = 0;

      if (kpi.is_qty) {
        sisaQty = Math.max(0, tgt - real);
        onTrack = (real === tgt);
      } else {
        const totalTarget    = tgt * target.hk;
        const totalAktual    = real * hkAktual;
        const sisaTotalHarus = totalTarget - totalAktual;
        perHari  = (sisaHK > 0 && tgt > 0) ? Math.ceil(sisaTotalHarus / sisaHK) : 0;
        perHari  = Math.max(0, perHari);
        onTrack  = (real === tgt);
      }

      let badge;
      if (tgt === 0)          badge = "no_target";
      else if (real > tgt)    badge = "over";
      else if (persen >= 100) badge = "tercapai";
      else if (persen >= 80)  badge = "hampir";
      else                    badge = "jauh";

      if (sisaHK === 0 && badge !== "tercapai" && badge !== "over") {
        badge = "waktu_habis";
      }

      return {
        label    : kpi.label,
        target   : tgt,
        realisasi: real,
        persen   : persen,
        selisih  : selisih,
        per_hari : perHari,
        sisa_qty : sisaQty,
        on_track : onTrack,
        is_qty   : kpi.is_qty,
        badge    : badge
      };
    });

    return {
      success  : true,
      data: {
        bulan   : bulanIni,
        tahun   : tahunIni,
        sisa_hk : sisaHK,
        hk_target : target.hk,
        hk_aktual : realisasi.hk,
        items   : items
      }
    };

  } catch (error) {
    return { success: false, message: "Error: " + error.message };
  }
}
// =============================================
// SECTION REKAP HARIAN PENJUALAN
// =============================================



// Ambil harga produk dari sheet DATA_PRODUK
function getHargaProdukRekap() {
  try {
    const sheet = getSheet("DATA_PRODUK");
    if (!sheet) return {};
    const data = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 2).getValues();
    const hasil = {};
    data.forEach(function(row) {
      if (row[0]) hasil[row[0]] = row[1];
    });
    return hasil;
  } catch(e) {
    return {};
  }
}

function simpanRekapPenjualan(token, payload) {
  try {
    // Parse payload jika string
    let data = payload;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch(e) {
        return { success: false, message: "Format data tidak valid" };
      }
    }
    
    const session = getSession(token);
    if (!session) {
      return { success: false, message: "Sesi habis, silakan login ulang" };
    }
    
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("PENJUALAN");
    if (!sheet) {
      sheet = ensurePenjualanStructure();
    }
    
    const now = new Date();
    const namaKaryawan = session.nama;
    const nPlus = parseInt(data.nplus) || 0;
    
    // Ambil daftar produk rokok
    const produkRokok = getProdukByKategori("Rokok");
    const produkGonusa = getProdukByKategori("Gonusa");
    const hargaMap = getHargaProdukDinamis();
    
    // Bangun row data sesuai urutan kolom
    const row = [];
    
    // Fixed columns
    row.push(Utilities.formatDate(now, Session.getTimeZone(), "yyyy-MM-dd")); // Tanggal
    row.push(namaKaryawan); // Nama_Karyawan
    row.push(parseInt(data.call) || 0); // Call
    row.push(parseInt(data.p1) || 0); // EC_P1
    row.push(parseInt(data.p2) || 0); // EC_P2
    
    // Dinamis: untuk setiap produk rokok
    let totalNominalRokok = 0;
    let totalQtyRokok = 0;
    
    for (let i = 0; i < produkRokok.length; i++) {
      const produk = produkRokok[i];
      const ecKey = "ec_" + produk.kode.toLowerCase();
      const qtyKey = "qty_" + produk.kode.toLowerCase();
      
      const ec = parseInt(data[ecKey]) || 0;
      const qty = parseInt(data[qtyKey]) || 0;
      
      row.push(ec);  // EC_Produk
      row.push(qty); // QTY_Produk
      
      // Hitung total nominal dan total qty untuk rokok
      totalNominalRokok += qty * (hargaMap[produk.nama.toUpperCase()] || 0);
      totalQtyRokok += qty;
    }
    
    // Tambahan untuk N+ (khusus APEL)
    //const produkApel = produkRokok.find(function(p) { 
    //  return p.nama.toUpperCase() === "APEL"; 
    //});
    //if (produkApel && nPlus > 0) {
    //  totalNominalRokok += nPlus * (hargaMap["APEL"] || 0);
    //  totalQtyRokok += nPlus;
    //}
    
    row.push(totalQtyRokok);      // Total_QTY_Rokok
    row.push(totalNominalRokok); // Total_Nominal_Rokok
    
    // Produk Gonusa
    for (let i = 0; i < produkGonusa.length; i++) {
      const produk = produkGonusa[i];
      const ecKey = "ec_" + produk.kode.toLowerCase();
      const qtyKey = "qty_" + produk.kode.toLowerCase();
      
      row.push(parseInt(data[ecKey]) || 0);
      row.push(parseInt(data[qtyKey]) || 0);
    }
    
    row.push(parseInt(data.tunai_gonusa) || 0); // Tunai_Gonusa
    row.push(nPlus); // NPlus
    
    // Cek apakah sudah ada data hari ini
    const tanggalHariIni = Utilities.formatDate(now, Session.getTimeZone(), "yyyy-MM-dd");
    const allData = sheet.getDataRange().getValues();
    let existingRowIndex = -1;
    
    for (let i = 1; i < allData.length; i++) {
      const tglRow = allData[i][0] ? Utilities.formatDate(new Date(allData[i][0]), Session.getTimeZone(), "yyyy-MM-dd") : "";
      const namaRow = allData[i][1] ? allData[i][1].toString().trim().toUpperCase() : "";
      if (tglRow === tanggalHariIni && namaRow === namaKaryawan.toString().trim().toUpperCase()) {
        existingRowIndex = i + 1;
        break;
      }
    }
    
    if (existingRowIndex > 0) {
      sheet.getRange(existingRowIndex, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }
    
    // ========== PERBAIKAN: Potong stok BON_STOK dengan logika benar ==========
    const stokSheet = ss.getSheetByName("BON_STOK");
    if (stokSheet) {
      const stokData = stokSheet.getDataRange().getValues();
      
      for (let i = 0; i < produkRokok.length; i++) {
        const produk = produkRokok[i];
        const qtyKey = "qty_" + produk.kode.toLowerCase();
        let qty = parseInt(data[qtyKey]) || 0;
        
        // Khusus APEL tambah N+
        if (produk.nama.toUpperCase() === "APEL") {
          qty += nPlus;
        }
        
        // Cari baris produk ini untuk karyawan yang login
        for (let j = 1; j < stokData.length; j++) {
          if (stokData[j][0] && stokData[j][0].toString().trim().toUpperCase() === namaKaryawan.toString().trim().toUpperCase() &&
              stokData[j][1] && stokData[j][1].toString().trim().toUpperCase() === produk.nama.toUpperCase()) {
            
            const stokAwal = parseInt(stokData[j][2]) || 0;
            
            // PERBAIKAN: Hitung sisa stok dengan benar
            let sisaStok;
            if (qty === 0) {
              // Jika tidak ada penjualan, sisa stok = stok awal (TIDAK BERUBAH)
              sisaStok = stokAwal;
              Logger.log("Stok unchanged for " + produk.nama + ": " + stokAwal + " -> " + sisaStok + " (no sales)");
            } else {
              // Jika ada penjualan, sisa stok = stok awal - qty
              sisaStok = Math.max(stokAwal - qty, 0);
              Logger.log("Stock reduced for " + produk.nama + ": " + stokAwal + " -> " + sisaStok + " (keluar: " + qty + ")");
            }
            
            // Update kolom D (index 4) dengan sisa stok
            stokSheet.getRange(j + 1, 4).setValue(sisaStok);
            break;
          }
        }
      }
    }
    
    // Trigger realisasi KPI
    triggerHitungRealisasi(namaKaryawan);
    
    return { success: true, message: "Data rekap berhasil disimpan!" };
    
  } catch(e) {
    Logger.log("simpanRekapPenjualan error: " + e.message);
    Logger.log("Stack: " + e.stack);
    return { success: false, message: "Error: " + e.message };
  }
}

function getSemuaStokKaryawanDinamis(token) {
  try {
    const session = getSession(token);
    if (!session) return {};
    
    const sheet = getSheet("BON_STOK");
    if (!sheet) return {};
    
    const data = sheet.getDataRange().getValues();
    const hasil = {};
    const namaFix = session.nama.toString().trim().toUpperCase();
    
    // Ambil semua produk dari Master_Produk
    const semuaProduk = getMasterProduk();
    
    // Inisialisasi semua produk dengan 0
    semuaProduk.forEach(function(p) {
      hasil[p.nama.toUpperCase()] = 0;
    });
    
    // Isi dari BON_STOK
    for (let i = 1; i < data.length; i++) {
      if (data[i][0].toString().trim().toUpperCase() === namaFix) {
        const produk = data[i][1].toString().trim().toUpperCase();
        hasil[produk] = parseInt(data[i][2]) || 0;
      }
    }
    
    return hasil;
  } catch(e) {
    Logger.log("getSemuaStokKaryawanDinamis error: " + e.message);
    return {};
  }
}