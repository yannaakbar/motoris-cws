// =============================================
// AUTH.GS — Token-Based Session (v2)
// =============================================

function generateToken_() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let t = '';
  for (let i = 0; i < 64; i++) {
    t += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return t + '_' + new Date().getTime();
}

function login(email, password) {
  try {
    // ========== 🔧 PERBAIKAN: Validasi input ==========
    if (!email || !password) {
      return { success: false, message: 'Email dan password tidak boleh kosong' };
    }
    
    // Pastikan email adalah string
    const emailStr = String(email).trim();
    const passwordStr = String(password).trim();
    
    if (emailStr === "" || passwordStr === "") {
      return { success: false, message: 'Email dan password tidak boleh kosong' };
    }
    
    // Server-side rate limiting
    const attemptKey = 'login_attempts_' + emailStr.toLowerCase();
    const lockoutKey = 'login_lockout_' + emailStr.toLowerCase();
    const props = PropertiesService.getScriptProperties();
    const lockUntil = props.getProperty(lockoutKey);
    
    // Cek apakah akun sedang dikunci
    if (lockUntil && Date.now() < parseInt(lockUntil)) {
      const remainingMinutes = Math.ceil((parseInt(lockUntil) - Date.now()) / 60000);
      return { 
        success: false, 
        message: 'Terlalu banyak percobaan. Coba lagi dalam ' + remainingMinutes + ' menit.' 
      };
    }
    
    const sheet = getSheet(SHEET_CONFIG.USERS);
    if (!sheet) {
      Logger.log("Sheet USERS tidak ditemukan!");
      return { success: false, message: 'Konfigurasi sistem error. Hubungi admin.' };
    }
    
    const data = sheet.getDataRange().getValues();
    
    // ========== 🔧 PERBAIKAN: Loop dengan pengecekan aman ==========
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      
      // 🔧 Skip jika row tidak ada atau tidak cukup kolom
      if (!row || row.length < 6) {
        Logger.log("Baris " + i + " tidak valid (row length: " + (row ? row.length : 0) + ")");
        continue;
      }
      
      // 🔧 Ambil nilai dengan penanganan null/undefined
      const rawEmail    = row[3];
      const rawPassword = row[4];
      const rawRole     = row[5];
      const rawIDKary   = row[1];
      const rawNama     = row[2];
      
      // 🔧 Skip jika email atau password kosong
      if (!rawEmail || !rawPassword) {
        Logger.log("Baris " + (i+1) + " memiliki email atau password kosong, dilewati");
        continue;
      }
      
      // 🔧 Konversi ke string dengan aman
      const dbEmail    = String(rawEmail).trim().toLowerCase();
      const dbPassword = String(rawPassword).trim();
      const dbRole     = rawRole ? String(rawRole).trim().toLowerCase() : 'user';
      const dbIDKary   = rawIDKary ? String(rawIDKary).trim() : '';
      const dbNama     = rawNama ? String(rawNama).trim() : '';
      
      // 🔧 Log untuk debugging (hapus setelah testing)
      Logger.log("Mencoba login dengan email: " + dbEmail);
      
      // Bandingkan email dan password
      if (dbEmail === emailStr.toLowerCase() && dbPassword === passwordStr) {
        Logger.log("Login berhasil untuk: " + dbEmail);
        
        // Login berhasil — reset attempt counter
        props.deleteProperty(attemptKey);
        props.deleteProperty(lockoutKey);
        
        // HAPUS SESSION LAMA USER INI
        deleteUserOldSessions_(dbEmail);
        
        // Generate token baru
        const token = generateToken_();
        
        const userSession = {
          id_karyawan : dbIDKary,
          nama        : dbNama,
          email       : dbEmail,
          role        : dbRole,
          token       : token,
          loginTime   : new Date().getTime()
        };
        
        // Simpan di ScriptProperties
        PropertiesService.getScriptProperties()
          .setProperty('token_' + token, JSON.stringify(userSession));
        
        // Update last login
        try {
          sheet.getRange(i + 1, 7).setValue(new Date());
        } catch(e) {
          Logger.log("Gagal update last login: " + e.message);
        }
        
        return {
          success : true,
          role    : dbRole,
          nama    : dbNama,
          email   : dbEmail,
          token   : token,
          message : 'Login berhasil'
        };
      }
    }
    
    // Login gagal — catat percobaan
    let attempts = parseInt(props.getProperty(attemptKey) || '0') + 1;
    props.setProperty(attemptKey, attempts);
    
    const MAX_ATTEMPTS = 5;
    if (attempts >= MAX_ATTEMPTS) {
      const lockoutTime = Date.now() + (5 * 60 * 1000);
      props.setProperty(lockoutKey, lockoutTime);
      props.deleteProperty(attemptKey);
      return { 
        success: false, 
        message: 'Terlalu banyak percobaan. Akun dikunci 5 menit.' 
      };
    }
    
    return { 
      success: false, 
      message: 'Email atau password salah. Sisa percobaan: ' + (MAX_ATTEMPTS - attempts) 
    };
    
  } catch (error) {
    Logger.log('Login error: ' + error.message);
    Logger.log('Stack: ' + error.stack);
    return { success: false, message: 'Terjadi kesalahan sistem. Silakan coba lagi.' };
  }
}

function debugSheetUsers() {
  try {
    const sheet = getSheet(SHEET_CONFIG.USERS);
    if (!sheet) {
      Logger.log("❌ Sheet USERS tidak ditemukan!");
      return;
    }
    
    const data = sheet.getDataRange().getValues();
    Logger.log("📊 Total baris di sheet USERS: " + data.length);
    Logger.log("📊 Header baris 0: " + JSON.stringify(data[0]));
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row) {
        Logger.log("⚠️ Baris " + i + " adalah null/undefined");
        continue;
      }
      
      const email = row[3];
      const password = row[4];
      const role = row[5];
      
      Logger.log("Baris " + (i+1) + ": email=" + (email || "[KOSONG]") + 
                 ", password=" + (password ? "[ADA]" : "[KOSONG]") + 
                 ", role=" + (role || "[KOSONG]"));
      
      if (i > 0 && (!email || !password)) {
        Logger.log("   ⚠️ PERINGATAN: Baris ini memiliki email atau password kosong!");
      }
    }
    
    Logger.log("✅ Debug selesai");
    
  } catch(e) {
    Logger.log("Error debug: " + e.message);
  }
}
// Validasi token — dipanggil setiap request dari client
// ========== PERBAIKAN #2: Export fungsi getSession agar bisa dipanggil dari client ==========
function getSession(token) {
  try {
    if (!token) return null;

    const sessionStr = PropertiesService.getScriptProperties()
                       .getProperty('token_' + token);
    if (!sessionStr) return null;

    const session = JSON.parse(sessionStr);

    // Cek expiry 8 jam
    const MAX_AGE = 8 * 60 * 60 * 1000;
    if (new Date().getTime() - session.loginTime > MAX_AGE) {
      PropertiesService.getScriptProperties().deleteProperty('token_' + token);
      return null;
    }

    return session;

  } catch (error) {
    Logger.log('getSession error: ' + error.message);
    return null;
  }
}

// =============================================
// AUTH.GS — Fungsi Logout Final (Tanpa Revoke Token)
// =============================================

/**
 * Logout user — hapus session aplikasi tanpa mencabut OAuth token
 * @param {string} token - Token session user
 * @returns {object} { success: boolean }
 */
  function logout(token) {
  try {
    if (token) {
      // 🔧 PERBAIKAN: Hapus session dari PropertiesService
      // OAuth token TIDAK dicabut agar user tidak perlu memberikan izin ulang saat login kembali
      PropertiesService.getScriptProperties()
        .deleteProperty('token_' + token);
      
      // Optional: Log aktivitas logout (untuk monitoring)
      Logger.log('User logout - Token: ' + token.substring(0, 20) + '...');
    }
    return { success: true };
  } catch(e) {
    Logger.log('Logout error: ' + e.message);
    return { success: false };
  }
  }

// ========== PERBAIKAN #4: Perbaiki gantiPassword — gunakan token, bukan email ==========
function gantiPassword(token, passwordLama, passwordBaru) {
  try {
    if (!token || !passwordLama || !passwordBaru) {
      return { success: false, message: 'Data tidak lengkap' };
    }

    // Validasi session melalui token
    const session = getSession(token);
    if (!session) {
      return { success: false, message: 'Session tidak valid, silakan login ulang' };
    }

    const sheet = getSheet(SHEET_CONFIG.USERS);
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (!data[i][3]) continue;
      const dbEmail    = data[i][3].toString().trim().toLowerCase();
      const dbPassword = data[i][4] ? data[i][4].toString().trim() : '';

      // Gunakan email dari session untuk mencari user yang login
      if (dbEmail === session.email && dbPassword === passwordLama.trim()) {
        sheet.getRange(i + 1, 5).setValue(passwordBaru.trim());
        return { success: true, message: 'Password berhasil diubah' };
      }
    }

    return { success: false, message: 'Password lama tidak sesuai' };

  } catch (error) {
    return { success: false, message: 'Error: ' + error.message };
  }
}

function resetPassword(token, idKaryawan, passwordBaru) {
  const session = getSession(token);
  if (!session || session.role !== 'admin') {
    return { success: false, message: 'Unauthorized' };
  }
  try {
    const sheet = getSheet(SHEET_CONFIG.USERS);
    const data  = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][1].toString().trim() === idKaryawan.trim()) {
        sheet.getRange(i + 1, 5).setValue(passwordBaru.trim());
        return { success: true, message: 'Password berhasil direset' };
      }
    }

    return { success: false, message: 'Karyawan tidak ditemukan' };

  } catch (error) {
    return { success: false, message: 'Error: ' + error.message };
  }
}

function deleteUserOldSessions_(email) {
  const props = PropertiesService.getScriptProperties().getProperties();

  for (let key in props) {
    if (!key.startsWith('token_')) continue;

    try {
      const session = JSON.parse(props[key]);

      // jika email sama → hapus token lama
      if (session.email === email) {
        PropertiesService.getScriptProperties().deleteProperty(key);
      }

    } catch (e) {
      // jika error parsing → hapus saja (data kotor)
      PropertiesService.getScriptProperties().deleteProperty(key);
    }
  }
}

function cleanupExpiredSessions() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const now = new Date().getTime();
  const MAX_AGE = 8 * 60 * 60 * 1000;

  for (let key in props) {
    if (!key.startsWith('token_')) continue;

    try {
      const session = JSON.parse(props[key]);
      if (now - session.loginTime > MAX_AGE) {
        PropertiesService.getScriptProperties().deleteProperty(key);
      }
    } catch(e) {
      PropertiesService.getScriptProperties().deleteProperty(key);
    }
  }
}

// =============================================
// FUNGSI DEBUG: Melihat Semua Session Aktif
// =============================================

function getAllActiveSessions() {
  try {
    const props = PropertiesService.getScriptProperties().getProperties();
    const sessions = [];
    const now = new Date().getTime();
    const MAX_AGE = 8 * 60 * 60 * 1000; // 8 jam
    
    for (let key in props) {
      if (!key.startsWith('token_')) continue;
      
      try {
        const session = JSON.parse(props[key]);
        const isExpired = (now - session.loginTime) > MAX_AGE;
        
        sessions.push({
          token_key: key,
          id_karyawan: session.id_karyawan,
          nama: session.nama,
          email: session.email,
          role: session.role,
          login_time: new Date(session.loginTime).toLocaleString('id-ID'),
          is_expired: isExpired,
          age_minutes: Math.floor((now - session.loginTime) / 60000),
          token_preview: key.substring(0, 20) + '...'
        });
      } catch(e) {
        // Skip session yang corrupt
        continue;
      }
    }
    
    // Urutkan berdasarkan login time (terbaru di atas)
    sessions.sort(function(a, b) {
      return (b.login_time || 0) - (a.login_time || 0);
    });
    
    return {
      success: true,
      total: sessions.length,
      sessions: sessions,
      timestamp: new Date().toLocaleString('id-ID')
    };
    
  } catch (error) {
    Logger.log('getAllActiveSessions error: ' + error.message);
    return {
      success: false,
      message: 'Error: ' + error.message
    };
  }
}

// =============================================
// FUNGSI DEBUG: Hapus Session Spesifik Berdasarkan Email
// =============================================

function clearSessionByEmail(email) {
  try {
    if (!email) {
      return { success: false, message: 'Email tidak boleh kosong' };
    }
    
    const props = PropertiesService.getScriptProperties().getProperties();
    let deleted = 0;
    const targetEmail = email.trim().toLowerCase();
    
    for (let key in props) {
      if (!key.startsWith('token_')) continue;
      
      try {
        const session = JSON.parse(props[key]);
        if (session.email === targetEmail) {
          PropertiesService.getScriptProperties().deleteProperty(key);
          deleted++;
        }
      } catch(e) {}
    }
    
    return {
      success: true,
      message: deleted + ' session untuk ' + email + ' berhasil dihapus'
    };
    
  } catch (error) {
    return {
      success: false,
      message: 'Error: ' + error.message
    };
  }
}

// =============================================
// FUNGSI DEBUG: Hapus Semua Session
// =============================================

function clearAllSessions() {
  try {
    const props = PropertiesService.getScriptProperties().getProperties();
    let deleted = 0;
    
    for (let key in props) {
      if (key.startsWith('token_')) {
        PropertiesService.getScriptProperties().deleteProperty(key);
        deleted++;
      }
    }
    
    return {
      success: true,
      message: deleted + ' session berhasil dihapus'
    };
    
  } catch (error) {
    return {
      success: false,
      message: 'Error: ' + error.message
    };
  }
}

/**
 * FUNGSI KHUSUS ADMIN/DEBUG: Mencabut OAuth Token
 * Hanya dipanggil dari Apps Script Editor, BUKAN dari aplikasi
 * Gunakan dengan hati-hati!
 */
function revokeOAuthTokenManually() {
  try {
    var token = ScriptApp.getOAuthToken();
    var url = "https://oauth2.googleapis.com/revoke?token=" + token;
    var response = UrlFetchApp.fetch(url, { method: "post" });
    Logger.log("OAuth Token manually revoked - Response: " + response.getResponseCode());
    return { success: true, message: "OAuth token berhasil dicabut" };
  } catch(e) {
    Logger.log("Manual revoke error: " + e.message);
    return { success: false, message: e.message };
  }
}