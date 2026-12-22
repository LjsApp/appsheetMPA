// ==================== Autentikasi (Token bertanda tangan) ====================
// Action yang boleh dipanggil tanpa login
var PUBLIC_ACTIONS_ = ['checkSetup', 'setupSystem', 'login'];
var AUTH_TOKEN_TTL_SECONDS_ = 60 * 60 * 24 * 7; // berlaku 7 hari

// Konteks user untuk request yang sedang berjalan (di-set oleh handleRequest)
var CURRENT_AUTH_ = null;

function setCurrentAuth_(auth) { CURRENT_AUTH_ = auth; }
function getCurrentAuth_() { return CURRENT_AUTH_; }

// Error yang aman ditampilkan ke klien (pesan terkontrol, bukan detail internal).
// Detail error tak terduga disanitasi di handleRequest.
function appError_(message) {
  var err = new Error(message);
  err.isAppError = true;
  return err;
}

function isPublicAction_(action) {
  return PUBLIC_ACTIONS_.indexOf(action) !== -1;
}

function getAuthSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('AUTH_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('AUTH_SECRET', secret);
  }
  return secret;
}

function authB64UrlBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function authB64UrlString_(str) {
  return authB64UrlBytes_(Utilities.newBlob(str).getBytes());
}

// Penanda password: hash pendek dari hash password tersimpan.
// Bila password berubah, token lama otomatis tidak valid (revokasi).
function getPasswordMarker_(user) {
  if (!user || !user.password) return '';
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(user.password),
    Utilities.Charset.UTF_8
  );
  return authB64UrlBytes_(bytes).substring(0, 22);
}

// Versi sesi user: dinaikkan (increment) untuk memaksa logout semua perangkat.
function getSessionVersion_(user) {
  var v = user ? Number(user.session_version) : 0;
  return isNaN(v) ? 0 : v;
}

// Token format: base64url(payload).base64url(HMAC-SHA256(payload))
// payload: { uid, exp, pwd, sv }  (pwd = penanda password, sv = versi sesi)
function createAuthToken_(userId, pwdMarker, sessionVersion) {
  var secret = getAuthSecret_();
  var payload = authB64UrlString_(JSON.stringify({
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + AUTH_TOKEN_TTL_SECONDS_,
    pwd: pwdMarker || '',
    sv: Number(sessionVersion) || 0
  }));
  var sig = authB64UrlBytes_(Utilities.computeHmacSha256Signature(payload, secret));
  return payload + '.' + sig;
}

function verifyAuthToken_(token) {
  if (!token || typeof token !== 'string') return null;
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  var payload = parts[0];
  var sig = parts[1];
  var expectedSig = authB64UrlBytes_(Utilities.computeHmacSha256Signature(payload, getAuthSecret_()));
  if (expectedSig !== sig) return null;

  var data;
  try {
    data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(payload)).getDataAsString());
  } catch (e) {
    return null;
  }
  if (!data || !data.uid || !data.exp) return null;
  if (data.exp < Math.floor(Date.now() / 1000)) return null;
  return data;
}

// Resolusi user dari token; lempar error bila sesi tidak valid
function requireAuth_(token) {
  var payload = verifyAuthToken_(token);
  if (!payload) throw appError_('Sesi tidak valid atau sudah berakhir. Silakan login kembali.');

  var users = getRecords('users');
  var user = users.find(function(u) { return u.id === payload.uid; });
  if (!user) throw appError_('Sesi tidak valid. Akun tidak ditemukan.');
  if (String(user.status || 'Active').toLowerCase() === 'inactive') throw appError_('Akun tidak aktif.');
  // Revokasi: token tidak berlaku bila password user sudah berubah
  if ((payload.pwd || '') !== getPasswordMarker_(user)) {
    throw appError_('Sesi tidak valid atau sudah berakhir. Silakan login kembali.');
  }
  // Revokasi: token tidak berlaku bila versi sesi dinaikkan (logout paksa semua perangkat)
  if ((Number(payload.sv) || 0) !== getSessionVersion_(user)) {
    throw appError_('Sesi Anda telah diakhiri di perangkat lain. Silakan login kembali.');
  }

  var roles = getRecords('roles');
  var role = roles.find(function(r) { return r.id === user.role_id; });
  var isSuper = user.id === 'USR-SUPERADMIN' || (role && (
    role.id === 'ROLE-SUPERADMIN' ||
    role.is_super_admin === true ||
    role.is_super_admin === 'TRUE' ||
    role.is_super_admin === 'true'
  ));
  if (!isSuper && role && String(role.status || 'Active').toLowerCase() === 'inactive') {
    throw appError_('Role akun sedang tidak aktif.');
  }

  return { user: user, role: role, is_super_admin: isSuper };
}

function requirePermission_(permission) {
  var auth = getCurrentAuth_();
  if (!auth) throw appError_('Sesi tidak valid. Silakan login kembali.');
  if (auth.is_super_admin) return;
  var perms = [];
  try { perms = JSON.parse(auth.role && auth.role.permissions ? auth.role.permissions : '[]'); } catch (e) {}
  if (!Array.isArray(perms) || perms.indexOf(permission) === -1) {
    throw appError_('Anda tidak memiliki izin untuk tindakan ini.');
  }
}

// Izin untuk aksi TULIS (save/delete) sebuah modul.
// Aksi diizinkan bila user memiliki SALAH SATU izin pada `permissions` — daftar
// ini mencerminkan alur lintas-modul yang sah (mis. update status Inquiry dari
// halaman PO In, atau simpan customer dari Detail Neraca). Bila `verifierDocType`
// diisi, user yang terdaftar sebagai verifier dokumen tsb (mis. dari halaman
// Verifikasi) juga diizinkan meski tidak punya izin halaman modul.
function requireWriteAccess_(permissions, verifierDocType) {
  var auth = getCurrentAuth_();
  if (!auth) throw appError_('Sesi tidak valid. Silakan login kembali.');
  if (auth.is_super_admin) return;
  if (verifierDocType && isCurrentUserVerifier_(verifierDocType)) return;
  var perms = [];
  try { perms = JSON.parse(auth.role && auth.role.permissions ? auth.role.permissions : '[]'); } catch (e) {}
  if (!Array.isArray(perms)) perms = [];
  for (var i = 0; i < permissions.length; i++) {
    if (perms.indexOf(permissions[i]) !== -1) return;
  }
  throw appError_('Anda tidak memiliki izin untuk tindakan ini.');
}

function requireSuperAdmin_() {
  var auth = getCurrentAuth_();
  if (!auth) throw appError_('Sesi tidak valid. Silakan login kembali.');
  if (!auth.is_super_admin) throw appError_('Hanya Super Admin yang dapat melakukan tindakan ini.');
}

// ==================== Otorisasi tingkat baris (row-level) ====================
// Mengambil daftar verifier per tipe dokumen dari document_settings
function getVerificationSettings_() {
  var result = { po_out: [], internal_letter: [], invoice: [] };
  try {
    var rows = getRecords('document_settings');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].setting_key === 'verifikasi_surat' && rows[i].setting_value) {
        try {
          var parsed = JSON.parse(rows[i].setting_value);
          if (parsed && typeof parsed === 'object') {
            if (Array.isArray(parsed.po_out)) result.po_out = parsed.po_out.map(String);
            if (Array.isArray(parsed.internal_letter)) result.internal_letter = parsed.internal_letter.map(String);
            if (Array.isArray(parsed.invoice)) result.invoice = parsed.invoice.map(String);
          }
        } catch (e) {}
      }
    }
  } catch (e) {}
  return result;
}

// Apakah user yang sedang login termasuk verifier (dokumen tertentu atau 'any')
function isCurrentUserVerifier_(docType) {
  var auth = getCurrentAuth_();
  if (!auth || !auth.user) return false;
  var uid = auth.user.id;
  var settings = getVerificationSettings_();
  if (docType === 'any') {
    return settings.po_out.indexOf(uid) !== -1 ||
      settings.internal_letter.indexOf(uid) !== -1 ||
      settings.invoice.indexOf(uid) !== -1;
  }
  var ids = settings[docType] || [];
  return ids.indexOf(uid) !== -1;
}

// Meniru useOwnerSelector di klien: super-admin & verifier melihat semua baris,
// selain itu hanya baris miliknya (created_by kosong, atau sama dengan nama/id user).
function filterRowsByOwner_(rows, verifierDocType) {
  var auth = getCurrentAuth_();
  if (!auth || !auth.user) return [];
  if (!Array.isArray(rows)) return [];
  if (auth.is_super_admin) return rows;
  if (verifierDocType && isCurrentUserVerifier_(verifierDocType)) return rows;
  var uid = auth.user.id;
  var uname = auth.user.name;
  return rows.filter(function(row) {
    var cb = row && row.created_by;
    if (!cb) return true;
    return cb === uname || cb === uid;
  });
}

// ==================== Rate limit / lockout login ====================
var LOGIN_MAX_ATTEMPTS_ = 5;
var LOGIN_LOCKOUT_SECONDS_ = 15 * 60; // 15 menit

function getLoginFailKey_(email) {
  return 'login_fail_' + String(email || '').toLowerCase();
}

function getLoginFailCount_(email) {
  try {
    return Number(CacheService.getScriptCache().get(getLoginFailKey_(email)) || 0);
  } catch (e) {
    return 0;
  }
}

function registerLoginFailure_(email) {
  try {
    var cache = CacheService.getScriptCache();
    var key = getLoginFailKey_(email);
    var count = Number(cache.get(key) || 0) + 1;
    cache.put(key, String(count), LOGIN_LOCKOUT_SECONDS_);
  } catch (e) {}
}

function resetLoginFailures_(email) {
  try {
    CacheService.getScriptCache().remove(getLoginFailKey_(email));
  } catch (e) {}
}

// ==================== Paginasi opsional (backward compatible) ====================
// Tanpa param `limit` -> kembalikan array seperti biasa.
// Dengan param `limit` -> kembalikan { items, total, limit, offset, has_more }.
var MAX_PAGE_LIMIT_ = 500;

function paginate_(items, params, body) {
  var list = Array.isArray(items) ? items : [];
  var src = params || {};
  var b = body || {};
  var rawLimit = src.limit !== undefined ? src.limit : b.limit;
  var rawOffset = src.offset !== undefined ? src.offset : b.offset;
  var limit = parseInt(rawLimit, 10);
  if (isNaN(limit) || limit <= 0) return list; // tanpa paginasi
  if (limit > MAX_PAGE_LIMIT_) limit = MAX_PAGE_LIMIT_;
  var offset = parseInt(rawOffset, 10);
  if (isNaN(offset) || offset < 0) offset = 0;
  var slice = list.slice(offset, offset + limit);
  return {
    items: slice,
    total: list.length,
    limit: limit,
    offset: offset,
    has_more: offset + slice.length < list.length
  };
}

// Menerapkan search/filter/sort/proyeksi field (tanpa paginasi).
// Param: search, filter_<field>, sort, dir, fields.
// opts: { searchFields: [...], filters: [...] }.
function applyQuery_(items, params, body, opts) {
  var list = Array.isArray(items) ? items : [];
  var src = params || {};
  var b = body || {};
  var cfg = opts || {};
  function pick(k) { return src[k] !== undefined ? src[k] : b[k]; }

  // Pencarian teks pada beberapa field (case-insensitive, substring).
  var search = String(pick('search') || '').trim().toLowerCase();
  var searchFields = cfg.searchFields || [];
  if (search && searchFields.length) {
    list = list.filter(function(row) {
      for (var i = 0; i < searchFields.length; i++) {
        var val = row[searchFields[i]];
        if (val !== undefined && val !== null && String(val).toLowerCase().indexOf(search) !== -1) return true;
      }
      return false;
    });
  }

  // Filter exact-match per field: parameter `filter_<field>`.
  // Mendukung beberapa nilai dipisah koma (match salah satu), mis. `filter_status=A,B,C`.
  var filterFields = cfg.filters || [];
  filterFields.forEach(function(f) {
    var v = pick('filter_' + f);
    if (v === undefined || v === null || v === '') return;
    var targets = String(v).split(',').map(function(s) { return s.trim(); }).filter(function(s) { return s !== ''; });
    if (!targets.length) return;
    list = list.filter(function(row) {
      var rv = row[f];
      var rvStr = String(rv === undefined || rv === null ? '' : rv);
      return targets.indexOf(rvStr) !== -1;
    });
  });

  // Pengurutan: `sort` (nama field) + `dir` (asc/desc).
  var sortField = pick('sort');
  if (sortField) {
    var dir = String(pick('dir') || 'asc').toLowerCase() === 'desc' ? -1 : 1;
    list = list.slice().sort(function(a, c) {
      var av = a[sortField], cv = c[sortField];
      if (av === undefined || av === null) av = '';
      if (cv === undefined || cv === null) cv = '';
      if (av < cv) return -dir;
      if (av > cv) return dir;
      return 0;
    });
  }

  // Proyeksi field ringan: `fields=a,b,c`.
  var fieldsParam = pick('fields');
  if (fieldsParam) {
    var keep = String(fieldsParam).split(',').map(function(s) { return s.trim(); }).filter(function(s) { return !!s; });
    if (keep.length) {
      list = list.map(function(row) {
        var projected = {};
        keep.forEach(function(k) { projected[k] = row[k]; });
        return projected;
      });
    }
  }

  return list;
}

// Query server-side opsional (backward compatible) + paginasi baris biasa.
// Tanpa `limit` -> kembalikan array; dengan `limit` -> objek hasil paginasi.
function queryList_(items, params, body, opts) {
  return paginate_(applyQuery_(items, params, body, opts), params, body);
}

// Paginasi pada level GRUP: seluruh baris dalam satu grup selalu berada pada
// halaman yang sama (agar grouping/rowSpan di klien tetap utuh).
// `total` = jumlah grup (untuk navigasi halaman), `total_items` = jumlah baris.
function groupPaginate_(items, params, body, opts) {
  var list = applyQuery_(items, params, body, opts);
  var groupKey = opts && opts.groupKey;
  if (typeof groupKey !== 'function') return paginate_(list, params, body);
  var src = params || {};
  var b = body || {};
  var rawLimit = src.limit !== undefined ? src.limit : b.limit;
  var limit = parseInt(rawLimit, 10);
  if (isNaN(limit) || limit <= 0) return list; // tanpa paginasi
  if (limit > MAX_PAGE_LIMIT_) limit = MAX_PAGE_LIMIT_;
  var rawOffset = src.offset !== undefined ? src.offset : b.offset;
  var offset = parseInt(rawOffset, 10);
  if (isNaN(offset) || offset < 0) offset = 0;

  var order = [];
  var map = {};
  list.forEach(function(row) {
    var k = String(groupKey(row));
    if (!map[k]) { map[k] = []; order.push(k); }
    map[k].push(row);
  });

  var keys = order.slice(offset, offset + limit);
  var flat = [];
  keys.forEach(function(k) { flat = flat.concat(map[k]); });
  return {
    items: flat,
    total: order.length,
    total_items: list.length,
    limit: limit,
    offset: offset,
    has_more: offset + keys.length < order.length
  };
}

// ==================== Audit log ====================
// Batas jumlah baris log; dipangkas otomatis agar sheet tidak tumbuh tanpa henti.
var AUDIT_LOG_MAX_ROWS_ = 5000;
var AUDIT_LOG_TRIM_BATCH_ = 500;

function trimAuditLog_() {
  try {
    var sheet = getSheet('audit_logs');
    var lastRow = sheet.getLastRow();
    if (lastRow > AUDIT_LOG_MAX_ROWS_ + AUDIT_LOG_TRIM_BATCH_) {
      sheet.deleteRows(2, lastRow - AUDIT_LOG_MAX_ROWS_); // buang baris paling lama
      clearCache('audit_logs');
    }
  } catch (e) {}
}

// Mencatat aksi penting ke sheet 'audit_logs'. Tidak boleh menggagalkan aksi utama.
// `userOverride` dipakai untuk kasus login (belum ada konteks auth).
function logAudit_(action, target, detail, userOverride) {
  try {
    var auth = getCurrentAuth_();
    var u = userOverride || (auth && auth.user ? auth.user : null);
    addRecord('audit_logs', {
      id: 'LOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      timestamp: new Date().toISOString(),
      user_id: u ? u.id : '',
      user_name: u ? (u.name || '') : '',
      action: action || '',
      target: target || '',
      detail: detail ? (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''
    });
    trimAuditLog_();
  } catch (e) {
    try { Logger.log('logAudit_ error: ' + e); } catch (e2) {}
  }
}

// ==================== Error log ====================
// Error tak terduga dicatat ke sheet 'error_logs' agar dapat dipantau tanpa
// membuka panel Executions GAS. Tidak boleh menggagalkan respons ke klien.
var ERROR_LOG_MAX_ROWS_ = 2000;
var ERROR_LOG_TRIM_BATCH_ = 200;

function trimErrorLog_() {
  try {
    var sheet = getSheet('error_logs');
    var lastRow = sheet.getLastRow();
    if (lastRow > ERROR_LOG_MAX_ROWS_ + ERROR_LOG_TRIM_BATCH_) {
      sheet.deleteRows(2, lastRow - ERROR_LOG_MAX_ROWS_); // buang baris paling lama
      clearCache('error_logs');
    }
  } catch (e) {}
}

function logServerError_(action, detail) {
  try {
    var auth = getCurrentAuth_();
    var u = auth && auth.user ? auth.user : null;
    addRecord('error_logs', {
      id: 'ERR-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      timestamp: new Date().toISOString(),
      action: action || '',
      user_id: u ? u.id : '',
      user_email: u ? (u.email || '') : '',
      message: detail ? String(detail).replace(/\s+/g, ' ').substring(0, 900) : ''
    });
    trimErrorLog_();
  } catch (e) {
    try { Logger.log('logServerError_ error: ' + e); } catch (e2) {}
  }
}

// Migrasi proaktif: password yang masih tersimpan sebagai plaintext (data lama)
// diubah ke hash begitu daftar pegawai dibuka — tanpa menunggu login pengguna.
function migrateLegacyPasswords_(users) {
  users.forEach(function (u) {
    if (!u || !u.password || isPasswordHashed_(u.password)) return;
    try {
      var newHash = createPasswordHash_(u.password);
      updateRecord('users', 'id', Object.assign({}, u, { password: newHash }));
      u.password = newHash;
    } catch (e) {
      try { Logger.log('Migrasi plaintext password gagal (' + (u.email || u.id) + '): ' + e); } catch (e2) {}
    }
  });
}

function routeRequest(action, method, body, params) {
  switch (action) {
    // Setup & Init
    case 'checkSetup': {
      var users = getRecords('users').filter(function(u) {
        return u && (u.email || u.name);
      });
      // Anggap sistem sudah di-setup jika ada minimal 1 user valid
      var isSetupComplete = users.length > 0;
      // Penanda versi backend (publik) untuk memverifikasi bahwa deployment
      // yang dipakai aplikasi sudah berisi kode terbaru.
      return { isSetupComplete: isSetupComplete, backendVersion: '2026-12-23-rbac1' };
    }
    case 'setupSystem': {
      var users = getRecords('users').filter(function(u) {
        return u && (u.email || u.name);
      });
      if (users.length > 0) throw appError_('Sistem sudah di-setup. Tidak bisa setup ulang.');
      
      // 1. Buat Role Super Admin
      var superAdminRole = {
        id: 'ROLE-SUPERADMIN',
        role_name: 'Super Admin',
        permissions: '[]',
        is_super_admin: true,
        status: 'Active',
        created_date: new Date().toISOString()
      };
      addRecord('roles', superAdminRole);
      
      // 2. Buat User Super Admin
      var superAdminUser = {
        id: 'USR-SUPERADMIN',
        name: body.name || 'Administrator',
        email: body.email,
        password: createPasswordHash_(body.password),
        role_id: superAdminRole.id,
        role_name: superAdminRole.role_name,
        status: 'Active',
        created_date: new Date().toISOString()
      };
      addRecord('users', superAdminUser);
      
      var safeUser = {
        id: superAdminUser.id,
        name: superAdminUser.name,
        email: superAdminUser.email,
        role_id: superAdminUser.role_id,
        role_name: superAdminRole.role_name,
        status: superAdminUser.status,
        is_super_admin: true
      };
      return { user: safeUser, token: createAuthToken_(superAdminUser.id, getPasswordMarker_(superAdminUser), 0) };
    }

    case 'initDatabaseAndDrive': {
      requireSuperAdmin_();
      // 1. Initialize Sheets
      var sheetsToCreate = [
        'users', 'roles', 'customers', 'pics', 'vendors', 'pic_vendors', 'products', 
        'inquiries', 'sourcing_requests', 'vendor_quotations', 'neracas', 'quotations', 
        'po_in', 'po_out', 'surat_jalan', 'invoices', 'internal_letters', 'notifications', 
        'push_tokens', 'document_settings',
        'belanja_dapur_in', 'belanja_dapur_out', 'belanja_proyek_in', 'belanja_proyek_out', 
        'company', 'vendor_discounts', 'audit_logs'
      ];
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var createdSheets = [];
      sheetsToCreate.forEach(function(sheetName) {
        if (!ss.getSheetByName(sheetName)) {
          ss.insertSheet(sheetName);
          createdSheets.push(sheetName);
        }
      });
      
      // Ensure roles sheet has status column and users has position & phone columns
      ensureSheetColumn_('roles', 'status', 'Active');
      ensureSheetColumn_('users', 'position', '');
      ensureSheetColumn_('users', 'phone', '');
      ensureSheetColumn_('users', 'session_version', 0);
      ['po_out', 'internal_letters', 'invoices'].forEach(function(sName) {
        ensureSheetColumn_(sName, 'verifications', '[]');
      });
      
      // Migrate PIC sheets to remove email column
      ['pics', 'pic_vendors'].forEach(function(sheetName) {
        var sheet = ss.getSheetByName(sheetName);
        if (sheet && sheet.getLastColumn() > 0) {
          var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
          var emailIdx = headers.indexOf('email');
          if (emailIdx !== -1) {
            sheet.deleteColumn(emailIdx + 1);
          }
        }
      });

      // Migrate company sheet to remove deprecated leader_name, admin_position & phone columns
      var compSheetInit = ss.getSheetByName('company');
      if (compSheetInit && compSheetInit.getLastColumn() > 0) {
        ['leader_name', 'admin_position', 'phone'].forEach(function(col) {
          var compHeadersInit = compSheetInit.getRange(1, 1, 1, compSheetInit.getLastColumn()).getValues()[0];
          var colIdx = compHeadersInit.indexOf(col);
          if (colIdx !== -1) {
            compSheetInit.deleteColumn(colIdx + 1);
          }
        });
      }

      // 2. Initialize Drive Folders
      var root = DriveApp.getRootFolder();
      var masterFolderName = 'AppscriptMPA_Storage';
      var masterFolder;
      var masterFolders = root.getFoldersByName(masterFolderName);
      if (masterFolders.hasNext()) {
        masterFolder = masterFolders.next();
      } else {
        masterFolder = root.createFolder(masterFolderName);
      }
      
      var moduleFolders = ['Permintaan', 'Quotation', 'PO In', 'PO Out', 'Surat Jalan', 'Invoice', 'Internal Letter'];
      var createdFolders = [];
      moduleFolders.forEach(function(folderName) {
        var subFolders = masterFolder.getFoldersByName(folderName);
        if (!subFolders.hasNext()) {
          masterFolder.createFolder(folderName);
          createdFolders.push(folderName);
        }
      });

      // Auto-organize PO In files from root to PO In folder if any exist
      try {
        var poInFolders = masterFolder.getFoldersByName('PO In');
        var poInFolder = poInFolders.hasNext() ? poInFolders.next() : masterFolder.createFolder('PO In');
        var poIns = getRecords('po_in');
        poIns.forEach(function(po) {
          if (!po.dokumen) return;
          try {
            var docs = JSON.parse(po.dokumen);
            if (Array.isArray(docs)) {
              var targetCustFolder = poInFolder;
              if (po.customer_name && String(po.customer_name).trim()) {
                var cFolders = poInFolder.getFoldersByName(String(po.customer_name).trim());
                targetCustFolder = cFolders.hasNext() ? cFolders.next() : poInFolder.createFolder(String(po.customer_name).trim());
              }
              docs.forEach(function(d) {
                if (!d.url) return;
                var match = String(d.url).match(/\/d\/([a-zA-Z0-9_-]+)/);
                if (match && match[1]) {
                  try {
                    var file = DriveApp.getFileById(match[1]);
                    if (file) {
                      targetCustFolder.addFile(file);
                      try { root.removeFile(file); } catch(err) {}
                    }
                  } catch(e) {}
                }
              });
            }
          } catch(e) {}
        });
      } catch(e) {}
      
      return { 
        success: true, 
        message: 'Berhasil inisialisasi Database dan Drive.', 
        createdSheets: createdSheets,
        createdFolders: createdFolders
      };
    }

    case 'syncPoInDriveFiles': {
      var root = DriveApp.getRootFolder();
      var masterFolders = root.getFoldersByName('AppscriptMPA_Storage');
      var masterFolder = masterFolders.hasNext() ? masterFolders.next() : root.createFolder('AppscriptMPA_Storage');
      
      var poInFolders = masterFolder.getFoldersByName('PO In');
      var poInFolder = poInFolders.hasNext() ? poInFolders.next() : masterFolder.createFolder('PO In');

      var poIns = getRecords('po_in');
      var movedCount = 0;
      poIns.forEach(function(po) {
        if (!po.dokumen) return;
        try {
          var docs = JSON.parse(po.dokumen);
          if (Array.isArray(docs)) {
            var targetCustomerFolder = poInFolder;
            if (po.customer_name && String(po.customer_name).trim()) {
              var cFolders = poInFolder.getFoldersByName(String(po.customer_name).trim());
              targetCustomerFolder = cFolders.hasNext() ? cFolders.next() : poInFolder.createFolder(String(po.customer_name).trim());
            }
            docs.forEach(function(d) {
              if (!d.url) return;
              var match = String(d.url).match(/\/d\/([a-zA-Z0-9_-]+)/);
              if (match && match[1]) {
                try {
                  var file = DriveApp.getFileById(match[1]);
                  if (file) {
                    targetCustomerFolder.addFile(file);
                    try { root.removeFile(file); } catch(err) {}
                    movedCount++;
                  }
                } catch(e) {}
              }
            });
          }
        } catch(e) {}
      });
      return { success: true, message: 'Berhasil merapikan ' + movedCount + ' file PO In ke folder Google Drive.' };
    }

    // Auth & Users
    case 'login': {
      var email = body.email;
      var password = body.password;
      // Rate limit: tolak bila sudah terlalu banyak percobaan gagal (per email)
      if (getLoginFailCount_(email) >= LOGIN_MAX_ATTEMPTS_) {
        logAudit_('login_locked', email, {});
        throw appError_('Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.');
      }
      var users = getRecords('users');
      var user = users.find(function(u) { return u.email === email && verifyPassword_(password, u.password); });
      if (!user) {
        registerLoginFailure_(email);
        logAudit_('login_failed', email, {});
        throw appError_('Email atau password salah');
      }
      if (String(user.status || 'Active').toLowerCase() === 'inactive') throw appError_('Akun tidak aktif');
      // Login berhasil: reset penghitung percobaan gagal
      resetLoginFailures_(email);
      // Migrasi otomatis: plaintext -> hash, atau hash lama (lemah) -> hash kuat
      if (!isPasswordHashStrong_(user.password)) {
        try {
          var newHash = createPasswordHash_(password);
          updateRecord('users', 'id', Object.assign({}, user, { password: newHash }));
          user.password = newHash; // supaya penanda token memakai hash terbaru
        } catch (migErr) {
          // Jangan telan diam-diam: kegagalan migrasi hash harus terlihat di log
          // (inilah yang sebelumnya menyembunyikan bug hashing berhari-hari).
          try { Logger.log('Migrasi hash password gagal (' + user.email + '): ' + migErr); } catch (e2) {}
        }
      }
      // Get role to determine is_super_admin & role status
      var roles = getRecords('roles');
      var userRole = roles.find(function(r) { return r.id === user.role_id; });
      var isSuperAdmin = userRole
        ? (userRole.id === 'ROLE-SUPERADMIN' || userRole.is_super_admin === true || userRole.is_super_admin === 'TRUE' || userRole.is_super_admin === 'true')
        : (user.id === 'USR-SUPERADMIN');
      if (!isSuperAdmin && userRole && String(userRole.status || 'Active').toLowerCase() === 'inactive') {
        throw appError_('Role akun sedang tidak aktif');
      }
      // Return user without password
      var safeUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role_id: user.role_id,
        role_name: userRole ? (userRole.role_name || userRole.name || '') : '',
        position: user.position || '',
        phone: user.phone ? String(user.phone) : '',
        status: isSuperAdmin ? 'Active' : (user.status || 'Active'),
        is_super_admin: isSuperAdmin
      };
      logAudit_('login_success', user.email, {}, user);
      return { user: safeUser, token: createAuthToken_(user.id, getPasswordMarker_(user), getSessionVersion_(user)) };
    }
    case 'getAuditLogs':
      requireSuperAdmin_();
      return paginate_(getRecords('audit_logs'), params, body);
    case 'getUsers':
      ensureSheetColumn_('users', 'position', '');
      ensureSheetColumn_('users', 'phone', '');
      ensureSheetColumn_('users', 'session_version', 0);
      var allUsers = getRecords('users');
      // Ubah password lama yang masih plaintext menjadi hash (sekali saja per user).
      migrateLegacyPasswords_(allUsers);
      return allUsers.map(function(u) {
        // Jangan kirim password ke klien
        var safe = Object.assign({}, u);
        delete safe.password;
        if (!safe.status) safe.status = 'Active';
        if (safe.position === undefined) safe.position = '';
        safe.phone = safe.phone !== undefined && safe.phone !== null && safe.phone !== '' ? String(safe.phone) : '';
        return safe;
      });
    case 'saveUser': {
      requirePermission_('/settings/users');
      var allRoles = getRecords('roles');
      var allUsers = getRecords('users');
      var existingUser = body.id ? allUsers.find(function(u) { return u.id === body.id; }) : null;
      var existingRole = existingUser ? allRoles.find(function(r) { return r.id === existingUser.role_id; }) : null;
      var isExistingSuperAdmin = existingUser && (
        existingUser.id === 'USR-SUPERADMIN' ||
        (existingRole && (existingRole.id === 'ROLE-SUPERADMIN' || existingRole.is_super_admin === true || existingRole.is_super_admin === 'TRUE' || existingRole.is_super_admin === 'true'))
      );

      var userToSave = Object.assign({}, body);
      // Hash password bila diisi (kosong = tidak mengubah password lama)
      if (userToSave.password) userToSave.password = createPasswordHash_(userToSave.password);
      if (isExistingSuperAdmin) {
        userToSave.role_id = existingUser.role_id;
        userToSave.role_name = existingRole ? (existingRole.role_name || existingUser.role_name || 'Super Admin') : 'Super Admin';
        userToSave.status = 'Active';
      } else {
        var targetRole = allRoles.find(function(r) { return r.id === userToSave.role_id; });
        var targetIsSuper = targetRole && (targetRole.id === 'ROLE-SUPERADMIN' || targetRole.is_super_admin === true || targetRole.is_super_admin === 'TRUE' || targetRole.is_super_admin === 'true');
        if (targetIsSuper) {
          throw appError_('Role Super Admin tidak dapat dipilih untuk pegawai lain.');
        }
        if (targetRole && String(targetRole.status || 'Active').toLowerCase() === 'inactive') {
          throw appError_('Role yang dipilih sedang Inactive dan tidak dapat digunakan.');
        }
        if (!userToSave.status) userToSave.status = 'Active';
      }

      if (userToSave.id) {
        logAudit_('save_user', userToSave.email || userToSave.id, { role_id: userToSave.role_id, status: userToSave.status, password_changed: !!body.password });
        try { return updateRecord('users', 'id', userToSave); }
        catch (e) { return addRecord('users', userToSave); }
      }
      logAudit_('create_user', userToSave.email || userToSave.id, { role_id: userToSave.role_id, status: userToSave.status });
      return addRecord('users', userToSave);
    }
    case 'deleteUser': {
      requirePermission_('/settings/users');
      var delUser = getRecords('users').find(function(u) { return u.id === body.id; });
      logAudit_('delete_user', delUser ? (delUser.email || delUser.id) : body.id, {});
      return deleteRecord('users', 'id', body.id);
    }

    // Revokasi sesi: keluarkan user ini dari SEMUA perangkat lain,
    // lalu terbitkan token baru agar perangkat ini tetap login.
    case 'logoutAllDevices': {
      var curAuth = getCurrentAuth_();
      var curUser = curAuth && curAuth.user;
      if (!curUser) throw appError_('Sesi tidak valid. Silakan login kembali.');
      var newVersion = getSessionVersion_(curUser) + 1;
      var bumpedUser = Object.assign({}, curUser, { session_version: newVersion });
      updateRecord('users', 'id', bumpedUser);
      logAudit_('logout_all_devices', curUser.email || curUser.id, {}, curUser);
      return { success: true, token: createAuthToken_(curUser.id, getPasswordMarker_(bumpedUser), newVersion) };
    }

    // Revokasi sesi user lain (oleh admin): token user tsb tidak berlaku di semua perangkat.
    case 'revokeUserSessions': {
      requirePermission_('/settings/users');
      var targetUserId = body.user_id || body.id;
      if (!targetUserId) throw appError_('user_id wajib diisi');
      var targetUser = getRecords('users').find(function(u) { return u.id === targetUserId; });
      if (!targetUser) throw appError_('User tidak ditemukan');
      var targetVersion = getSessionVersion_(targetUser) + 1;
      updateRecord('users', 'id', Object.assign({}, targetUser, { session_version: targetVersion }));
      logAudit_('revoke_user_sessions', targetUser.email || targetUser.id, {}, targetUser);
      return { success: true, session_version: targetVersion };
    }

    // Roles
    case 'getRoles': {
      ensureSheetColumn_('roles', 'status', 'Active');
      return getRecords('roles').map(function(r) {
        var isSuper = r.id === 'ROLE-SUPERADMIN' || r.is_super_admin === true || r.is_super_admin === 'TRUE' || r.is_super_admin === 'true';
        r.is_super_admin = isSuper;
        r.status = isSuper ? 'Active' : (r.status || 'Active');
        return r;
      });
    }
    case 'saveRole': {
      requirePermission_('/settings/roles');
      ensureSheetColumn_('roles', 'status', 'Active');
      var existingRoles = getRecords('roles');
      var existingRoleRow = body.id ? existingRoles.find(function(r) { return r.id === body.id; }) : null;
      var isSuperRole = Boolean(existingRoleRow && (
        existingRoleRow.id === 'ROLE-SUPERADMIN' ||
        existingRoleRow.is_super_admin === true ||
        existingRoleRow.is_super_admin === 'TRUE' ||
        existingRoleRow.is_super_admin === 'true'
      ));

      var roleToSave = Object.assign({}, body);
      if (isSuperRole) {
        roleToSave.is_super_admin = true;
        roleToSave.status = 'Active';
      } else {
        roleToSave.is_super_admin = false;
        roleToSave.status = roleToSave.status === 'Inactive' ? 'Inactive' : 'Active';
        try {
          var parsedPerms = JSON.parse(roleToSave.permissions || '[]');
          if (Array.isArray(parsedPerms)) {
            parsedPerms = parsedPerms.filter(function(p) {
              return p !== '/settings/users' && p !== '/settings/roles' && p !== '/settings/documents';
            });
            roleToSave.permissions = JSON.stringify(parsedPerms);
          }
        } catch (err) {}
      }

      if (roleToSave.id) {
        logAudit_('save_role', roleToSave.role_name || roleToSave.id, { status: roleToSave.status });
        try { return updateRecord('roles', 'id', roleToSave); }
        catch (e) { return addRecord('roles', roleToSave); }
      }
      logAudit_('create_role', roleToSave.role_name || roleToSave.id, { status: roleToSave.status });
      return addRecord('roles', roleToSave);
    }
    case 'deleteRole': {
      requirePermission_('/settings/roles');
      logAudit_('delete_role', body.id, {});
      return deleteRecord('roles', 'id', body.id);
    }

    // Customers
    case 'getCustomers':
      return getRecords('customers').map(function(r) { if (!r.status) r.status = 'Active'; return r; });
    case 'saveCustomer':
      requireWriteAccess_(['/customers', '/neraca']);
      if (body.id) {
        try { return updateRecord('customers', 'id', body); }
        catch (e) { return addRecord('customers', body); }
      }
      return addRecord('customers', body);
    case 'deleteCustomer':
      requireWriteAccess_(['/customers']);
      return deleteRecord('customers', 'id', body.id);

    // PICs
    case 'getPics':
      return getRecords('pics').map(function(r) { if (!r.status) r.status = 'Active'; return r; });
    case 'savePic':
      requireWriteAccess_(['/customers']);
      if (body.id) {
        try { return updateRecord('pics', 'id', body); }
        catch (e) { return addRecord('pics', body); }
      }
      return addRecord('pics', body);
    case 'deletePic':
      requireWriteAccess_(['/customers']);
      return deleteRecord('pics', 'id', body.id);

    // Vendors
    case 'getVendors':
      return getRecords('vendors').map(function(r) { if (!r.status) r.status = 'Active'; return r; });
    case 'saveVendor':
      requireWriteAccess_(['/vendors']);
      if (body.id) {
        try { return updateRecord('vendors', 'id', body); }
        catch (e) { return addRecord('vendors', body); }
      }
      return addRecord('vendors', body);
    case 'deleteVendor':
      requireWriteAccess_(['/vendors']);
      return deleteRecord('vendors', 'id', body.id);

    // PIC Vendors
    case 'getPicVendors':
      return getRecords('pic_vendors').map(function(r) { if (!r.status) r.status = 'Active'; return r; });
    case 'savePicVendor':
      requireWriteAccess_(['/vendors']);
      if (body.id) {
        try { return updateRecord('pic_vendors', 'id', body); }
        catch (e) { return addRecord('pic_vendors', body); }
      }
      return addRecord('pic_vendors', body);
    case 'deletePicVendor':
      requireWriteAccess_(['/vendors']);
      return deleteRecord('pic_vendors', 'id', body.id);

    // Products
    case 'getProducts':
      return getRecords('products');
    case 'saveProduct':
      requireWriteAccess_(['/products']);
      if (body.id) {
        try { return updateRecord('products', 'id', body); }
        catch (e) { return addRecord('products', body); }
      }
      return addRecord('products', body);
    case 'deleteProduct':
      requireWriteAccess_(['/products']);
      return deleteRecord('products', 'id', body.id);

    // Inquiries
    case 'getInquiries':
      return queryList_(filterRowsByOwner_(getRecords('inquiries')), params, body, {
        searchFields: ['request_number', 'request_title', 'customer_name'],
        filters: ['status']
      });
    case 'saveInquiry':
      // Alur lintas-modul: status Inquiry diperbarui dari PO In, Quotation, & Invoice.
      requireWriteAccess_(['/inquiries', '/po-in', '/quotations', '/invoices']);
      if (body.id) {
        try { return updateRecord('inquiries', 'id', body); }
        catch (e) { return addRecord('inquiries', body); }
      }
      return addRecord('inquiries', body);
    case 'deleteInquiry': {
      // Inquiry juga dapat dihapus dari halaman Neraca.
      requireWriteAccess_(['/inquiries', '/neraca']);
      // Trash linked Drive files before deleting the record
      try {
        var inquiryRecords = getRecords('inquiries');
        var inqToDelete = inquiryRecords.find(function(r) { return r.id === body.id; });
        if (inqToDelete && inqToDelete.documents) {
          var docs;
          try { docs = JSON.parse(inqToDelete.documents); } catch(e) { docs = []; }
          if (Array.isArray(docs)) {
            docs.forEach(function(doc) {
              var url = doc.url || doc;
              if (url) {
                var match = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/);
                if (match && match[1]) {
                  try { DriveApp.getFileById(match[1]).setTrashed(true); } catch(e) {}
                }
              }
            });
          }
        }
      } catch(e) {}
      return deleteRecord('inquiries', 'id', body.id);
    }

    // Invoices
    case 'getInvoices': {
      var invAll = filterRowsByOwner_(getRecords('invoices'), 'invoice');
      // Filter status bayar (nilai: 'Lunas' | 'Belum Dibayar' | 'Semua'/kosong).
      var payFilter = params.filter_payment_status !== undefined ? params.filter_payment_status : (body && body.filter_payment_status);
      if (payFilter === 'Lunas') invAll = invAll.filter(function(r) { return r.payment_status === 'Lunas'; });
      else if (payFilter === 'Belum Dibayar') invAll = invAll.filter(function(r) { return r.payment_status !== 'Lunas'; });
      // Denormalisasi data PO In untuk pencarian (customer/no PO/judul).
      var poInById = {};
      getRecords('po_in').forEach(function(p) { poInById[p.id] = p; });
      var invEnriched = invAll.map(function(inv) {
        var p = poInById[inv.po_in_id] || {};
        return Object.assign({}, inv, {
          _customer_name: p.customer_name || '',
          _no_po: p.po_in_number || '',
          _judul_po: p.judul || ''
        });
      });
      return queryList_(invEnriched, params, body, {
        searchFields: ['invoice_number', '_customer_name', '_no_po'],
        filters: []
      });
    }
    case 'saveInvoice':
      // Verifier invoice boleh menyimpan dari halaman Verifikasi.
      requireWriteAccess_(['/invoices'], 'invoice');
      if (body.id) {
        try { return updateRecord('invoices', 'id', body); }
        catch (e) { return addRecord('invoices', body); }
      }
      return addRecord('invoices', body);
    case 'deleteInvoice':
      requireWriteAccess_(['/invoices']);
      return deleteRecord('invoices', 'id', body.id);

    // Neracas
    case 'getNeracas':
      return paginate_(filterRowsByOwner_(getRecords('neracas')), params, body);
    case 'saveNeraca':
      requireWriteAccess_(['/neraca']);
      if (body.id) {
        try { return updateRecord('neracas', 'id', body); }
        catch (e) { return addRecord('neracas', body); }
      }
      return addRecord('neracas', body);
    case 'duplicateNeraca': {
      requireWriteAccess_(['/neraca']);
      var sourceId = body.source_neraca_id;
      if (!sourceId) throw appError_('Missing source_neraca_id');
      
      var neracas = getRecords('neracas');
      var sourceNeraca = null;
      for (var i = 0; i < neracas.length; i++) {
        if (neracas[i].id === sourceId) { sourceNeraca = neracas[i]; break; }
      }
      if (!sourceNeraca) throw appError_('Source neraca not found');

      var newNeracaId = 'NER-' + Date.now() + Math.floor(Math.random()*1000);
      var newDate = new Date().toISOString().split('T')[0];
      
      var newNeraca = {
        id: newNeracaId,
        inquiry_id: sourceNeraca.inquiry_id,
        name: 'Duplikat ' + (sourceNeraca.name || 'Neraca'),
        created_date: newDate,
        updated_date: newDate
      };
      addRecord('neracas', newNeraca);

      // Copy Details
      var details = getRecords('neraca_details');
      for (var i = 0; i < details.length; i++) {
        if (details[i].neraca_id === sourceId) {
          var newDetail = JSON.parse(JSON.stringify(details[i]));
          newDetail.id = 'DET-' + Date.now() + Math.floor(Math.random()*1000);
          newDetail.neraca_id = newNeracaId;
          addRecord('neraca_details', newDetail);
          break; // only 1 detail per neraca
        }
      }

      // Copy Items
      var items = getRecords('neraca_items');
      for (var i = 0; i < items.length; i++) {
        if (items[i].neraca_id === sourceId) {
          var newItem = JSON.parse(JSON.stringify(items[i]));
          newItem.id = 'ITM-' + Date.now() + Math.floor(Math.random()*10000);
          newItem.neraca_id = newNeracaId;
          newItem.created_date = newDate;
          newItem.updated_date = newDate;
          addRecord('neraca_items', newItem);
        }
      }

      // Copy Vendor Discounts
      try {
        var vds = getRecords('neraca_vendor_discounts');
        for (var i = 0; i < vds.length; i++) {
          if (vds[i].neraca_id === sourceId) {
            var newVd = JSON.parse(JSON.stringify(vds[i]));
            newVd.id = 'VD-' + Date.now() + Math.floor(Math.random()*10000);
            newVd.neraca_id = newNeracaId;
            newVd.updated_date = newDate;
            addRecord('neraca_vendor_discounts', newVd);
          }
        }
      } catch(e) {}

      return newNeraca;
    }
    case 'deleteNeraca': {
      requireWriteAccess_(['/neraca']);
      var neracaId = body.id;
      // Cascading delete — remove all related records first
      try {
        // 1. Delete neraca_items
        var items = getRecords('neraca_items').filter(function(r){ return r.neraca_id === neracaId; });
        items.forEach(function(r){ try { deleteRecord('neraca_items', 'id', r.id); } catch(e){} });
        // 2. Delete neraca_details
        var details = getRecords('neraca_details').filter(function(r){ return r.neraca_id === neracaId; });
        details.forEach(function(r){ try { deleteRecord('neraca_details', 'id', r.id); } catch(e){} });
        // 3. Delete neraca_vendor_discounts
        try {
          var vds = getRecords('neraca_vendor_discounts').filter(function(r){ return r.neraca_id === neracaId; });
          vds.forEach(function(r){ try { deleteRecord('neraca_vendor_discounts', 'id', r.id); } catch(e){} });
        } catch(e){}
        // 4. Delete po_out
        try {
          var pos = getRecords('po_out').filter(function(r){ return r.neraca_id === neracaId; });
          pos.forEach(function(r){ try { deleteRecord('po_out', 'id', r.id); } catch(e){} });
        } catch(e){}
        // 4b. Delete po_in
        try {
          var poins = getRecords('po_in').filter(function(r){ return r.neraca_id === neracaId; });
          poins.forEach(function(r){ try { deleteRecord('po_in', 'id', r.id); } catch(e){} });
        } catch(e){}
        // 5. Delete neraca_quotations
        try {
          var quotes = getRecords('neraca_quotations').filter(function(r){ return r.neraca_id === neracaId; });
          quotes.forEach(function(r){ try { deleteRecord('neraca_quotations', 'id', r.id); } catch(e){} });
        } catch(e){}
      } catch(e){ Logger.log('Cascade delete neraca error: ' + e); }
      // Finally delete neraca itself
      return deleteRecord('neracas', 'id', neracaId);
    }

    // Neraca Details (ongkir settings per neraca)
    case 'getNeracaDetail': {
      const all = getRecords('neraca_details');
      const nid = params.neraca_id || (body && body.neraca_id);
      if (!nid) return all;
      const found = all.find(r => r.neraca_id === nid);
      return found || null;
    }
    case 'saveNeracaDetail':
      requireWriteAccess_(['/neraca']);
      if (body.id) {
        try { return updateRecord('neraca_details', 'id', body); }
        catch (e) { return addRecord('neraca_details', body); }
      }
      return addRecord('neraca_details', body);

    // Neraca Items
    case 'getNeracaItems': {
      const all = getRecords('neraca_items');
      const nid = params.neraca_id || (body && body.neraca_id);
      return nid ? all.filter(r => r.neraca_id === nid) : all;
    }
    case 'saveNeracaItem':
      requireWriteAccess_(['/neraca']);
      if (body.id) {
        try { return updateRecord('neraca_items', 'id', body); }
        catch (e) { return addRecord('neraca_items', body); }
      }
      return addRecord('neraca_items', body);
    case 'deleteNeracaItem':
      requireWriteAccess_(['/neraca']);
      return deleteRecord('neraca_items', 'id', body.id);

    // Neraca Vendor Discounts
    case 'getVendorDiscounts': {
      try {
        const all = getRecords('neraca_vendor_discounts');
        const nid = params.neraca_id || (body && body.neraca_id);
        return nid ? all.filter(r => r.neraca_id === nid) : all;
      } catch(e) { return []; }
    }
    case 'saveVendorDiscount':
      requireWriteAccess_(['/neraca']);
      if (body.id) {
        try { return updateRecord('neraca_vendor_discounts', 'id', body); }
        catch (e) { return addRecord('neraca_vendor_discounts', body); }
      }
      return addRecord('neraca_vendor_discounts', body);
    case 'deleteVendorDiscount':
      requireWriteAccess_(['/neraca']);
      return deleteRecord('neraca_vendor_discounts', 'id', body.id);

    // Neraca Quotations
    case 'getNeracaQuotations': {
      try {
        const all = filterRowsByOwner_(getRecords('neraca_quotations'), 'any');
        const nid = params.neraca_id || (body && body.neraca_id);
        if (nid) return paginate_(all.filter(r => r.neraca_id === nid), params, body);
        // Tanpa paginasi: kembalikan list mentah (kompatibel dengan pemakaian lama).
        var rawLimit = params.limit !== undefined ? params.limit : (body && body.limit);
        if (rawLimit === undefined) return all;
        // Mode daftar terpaginasi: dedup per neraca_id (ambil terbaru) + enrich inquiry
        // + paginasi per GRUP (inquiry) agar rowSpan di klien tetap utuh.
        var latestByNeraca = {};
        all.forEach(function(q) {
          var key = q.neraca_id || q.id;
          var cur = latestByNeraca[key];
          if (!cur || String(q.created_date || '') > String(cur.created_date || '')) latestByNeraca[key] = q;
        });
        var deduped = Object.keys(latestByNeraca).map(function(k) { return latestByNeraca[k]; });
        var inqById = {};
        getRecords('inquiries').forEach(function(i) { inqById[i.id] = i; });
        var enriched = deduped.map(function(q) {
          var iq = inqById[q.inquiry_id] || {};
          return Object.assign({}, q, {
            _request_title: iq.request_title || '',
            _request_number: iq.request_number || ''
          });
        });
        return groupPaginate_(enriched, params, body, {
          searchFields: ['quotation_number', 'customer_name', '_request_title', '_request_number'],
          filters: [],
          groupKey: function(q) { return q.inquiry_id || q.neraca_id || q.id; }
        });
      } catch(e) { return []; }
    }
    case 'saveNeracaQuotation':
      requireWriteAccess_(['/quotations']);
      if (body.id) {
        try { return updateRecord('neraca_quotations', 'id', body); }
        catch (e) { return addRecord('neraca_quotations', body); }
      }
      return addRecord('neraca_quotations', body);
    case 'deleteNeracaQuotation': {
      requireWriteAccess_(['/quotations']);
      var qtId = body.id;
      // Cascading delete - remove all POs linked to this quotation
      try {
        var pos = getRecords('po_out').filter(function(r){ return r.quotation_id === qtId; });
        pos.forEach(function(r){ try { deleteRecord('po_out', 'id', r.id); } catch(e){} });
      } catch(e){ Logger.log('Cascade delete quotation POs error: ' + e); }
      try {
        var poins = getRecords('po_in').filter(function(r){ return r.quotation_id === qtId; });
        poins.forEach(function(r){ 
          try { 
            // Cascade delete Surat Jalan connected to this PO In
            var sjs = getRecords('surat_jalan').filter(function(sj){ return sj.po_in_id === r.id; });
            sjs.forEach(function(sj){ try { deleteRecord('surat_jalan', 'id', sj.id); } catch(e){} });
            
            deleteRecord('po_in', 'id', r.id); 
          } catch(e){} 
        });
      } catch(e){ Logger.log('Cascade delete quotation PO In error: ' + e); }
      return deleteRecord('neraca_quotations', 'id', qtId);
    }

    // Get latest quotation number for auto-increment
    case 'getNextQuotationNumber': {
      try {
        const all = getRecords('neraca_quotations');
        const date = new Date();
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        
        // Count quotations for the current year to get the sequence number
        const yearQuots = all.filter(r => {
          if (!r.created_date) return false;
          return new Date(r.created_date).getFullYear() === year;
        });
        const nextNum = yearQuots.length + 1;

        let shortName = 'MPA';
        try {
          const comp = getRecords('company');
          if (comp && comp.length > 0 && comp[0].short_name) {
            shortName = comp[0].short_name;
          }
        } catch(e){}

        return nextNum + '/Q/' + shortName + '/' + month + '.' + year;
      } catch(e) { 
        const d = new Date();
        return '1/Q/MPA/' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); 
      }
    }

    // Purchase Orders
    case 'getPurchaseOrders': {
      var posRaw = filterRowsByOwner_(getRecords('po_out'), 'po_out').filter(function(po) {
        return po.status !== 'Deleted';
      });
      posRaw = posRaw.map(function(po, idx) {
        return Object.assign({}, po, {
          id: po.id || ('fallback-po-' + String(po.po_number || '').replace(/\//g, '-') + '-' + idx)
        });
      });
      // Denormalisasi data PO In (customer/judul/no PO In) untuk kebutuhan pencarian.
      var poInByQt = {};
      getRecords('po_in').forEach(function(pi) {
        if (pi.quotation_id) poInByQt[pi.quotation_id] = pi;
      });
      var posEnriched = posRaw.map(function(po) {
        var pi = poInByQt[po.quotation_id] || {};
        return Object.assign({}, po, {
          _customer_name: pi.customer_name || '',
          _judul_po: pi.judul || '',
          _po_in_number: pi.po_in_number || ''
        });
      });
      return groupPaginate_(posEnriched, params, body, {
        searchFields: ['po_number', 'vendor_name', '_customer_name'],
        filters: [],
        groupKey: function(po) { return po.quotation_id || po.id; }
      });
    }
    case 'savePurchaseOrder':
      // Verifier PO boleh menyimpan dari halaman Verifikasi.
      requireWriteAccess_(['/po'], 'po_out');
      if (body.id) {
        try { return updateRecord('po_out', 'id', body); }
        catch (e) { return addRecord('po_out', body); }
      }
      return addRecord('po_out', body);
    case 'deletePurchaseOrder':
      requireWriteAccess_(['/po']);
      return deleteRecord('po_out', 'id', body.id);

    case 'getNextPoNumber': {
      try {
        const all = getRecords('po_out');
        const nextNum = all.length + 1; // "berdasarkan semua po yang perna ada"
        const date = new Date();
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        
        let shortName = 'MPA';
        try {
          const comp = getRecords('company');
          if (comp && comp.length > 0 && comp[0].short_name) {
            shortName = comp[0].short_name;
          }
        } catch(e){}

        return nextNum + '/PO/' + shortName + '/' + month + '.' + year;
      } catch(e) { 
        const d = new Date();
        return '1/PO/MPA/' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); 
      }
    }

    // PO In
    case 'getPoIns':
      return queryList_(filterRowsByOwner_(getRecords('po_in'), 'any'), params, body, {
        searchFields: ['po_in_number', 'judul', 'customer_name'],
        filters: []
      });
    case 'savePoIn':
      // PO In juga dibuat dari halaman PO Out (GeneratePoModal).
      requireWriteAccess_(['/po-in', '/po']);
      if (body.id) {
        try { return updateRecord('po_in', 'id', body); }
        catch (e) { return addRecord('po_in', body); }
      }
      return addRecord('po_in', body);
    case 'deletePoIn': {
      requireWriteAccess_(['/po-in']);
      var poInId = body.id;
      try {
        var poIns = getRecords('po_in');
        var poIn = null;
        for (var i = 0; i < poIns.length; i++) {
          if (poIns[i].id === poInId) { poIn = poIns[i]; break; }
        }
        if (poIn && poIn.quotation_id) {
          var poOuts = getRecords('po_out').filter(function(r){ return r.quotation_id === poIn.quotation_id; });
          poOuts.forEach(function(r){ try { deleteRecord('po_out', 'id', r.id); } catch(e){} });
        }
        // Cascade delete Surat Jalan
        var sjs = getRecords('surat_jalan').filter(function(sj){ return sj.po_in_id === poInId; });
        sjs.forEach(function(sj){ try { deleteRecord('surat_jalan', 'id', sj.id); } catch(e){} });
      } catch(e) { Logger.log('Cascade delete PO In error: ' + e); }
      return deleteRecord('po_in', 'id', poInId);
    }
    case 'getSuratJalan': {
      var sjAll = filterRowsByOwner_(getRecords('surat_jalan'));
      var sjPoInById = {};
      getRecords('po_in').forEach(function(p) { sjPoInById[p.id] = p; });
      var sjEnriched = sjAll.map(function(sj) {
        var p = sjPoInById[sj.po_in_id] || {};
        return Object.assign({}, sj, {
          _customer_name: p.customer_name || '',
          _judul_po: p.judul || '',
          _no_po: p.po_in_number || ''
        });
      });
      return queryList_(sjEnriched, params, body, {
        searchFields: ['sj_number', '_customer_name', '_judul_po', '_no_po'],
        filters: []
      });
    }
    case 'saveSuratJalan':
      requireWriteAccess_(['/surat-jalan']);
      if (body.id) {
        try { return updateRecord('surat_jalan', 'id', body); }
        catch (e) { return addRecord('surat_jalan', body); }
      }
      return addRecord('surat_jalan', body);
    case 'deleteSuratJalan':
      requireWriteAccess_(['/surat-jalan']);
      return deleteRecord('surat_jalan', 'id', body.id);
    
    case 'getNextSuratJalanNumber': {
      try {
        const all = getRecords('surat_jalan');
        const nextNum = all.length + 1;
        const date = new Date();
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        
        let shortName = 'MPA';
        try {
          const comp = getRecords('company');
          if (comp && comp.length > 0 && comp[0].short_name) {
            shortName = comp[0].short_name;
          }
        } catch(e){}

        return nextNum + '/SJ/' + shortName + '/' + month + '.' + year;
      } catch(e) { 
        const d = new Date();
        return '1/SJ/MPA/' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); 
      }
    }

    case 'getNextInvoiceNumber': {
      try {
        const allInv = getRecords('invoices');
        const nextInvNum = allInv.length + 1;
        const dInv = new Date();
        const monthInv = String(dInv.getMonth() + 1).padStart(2, '0');
        const yearInv = dInv.getFullYear();
        let shortNameInv = 'MPA';
        try {
          const compInv = getRecords('company');
          if (compInv && compInv.length > 0 && compInv[0].short_name) {
            shortNameInv = compInv[0].short_name;
          }
        } catch(e){}
        return nextInvNum + '/INV/' + shortNameInv + '/' + monthInv + '.' + yearInv;
      } catch(e) {
        const d = new Date();
        return '1/INV/MPA/' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
      }
    }

    // Initialize Neraca Sheets (add missing columns / create new sheets)
    case 'initNeracaSheets': {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var results = [];

      // 1. Create neraca_vendor_discounts sheet if not exists
      var vdSheet = ss.getSheetByName('neraca_vendor_discounts');
      if (!vdSheet) {
        vdSheet = ss.insertSheet('neraca_vendor_discounts');
        vdSheet.appendRow(['id','neraca_id','vendor_id','vendor_name','discount_pct','discount_cash','dp_pct','dp_nominal','ppn_pct','updated_date']);
        results.push('Created sheet: neraca_vendor_discounts');
      } else {
        var vdHeaders = vdSheet.getRange(1, 1, 1, vdSheet.getLastColumn()).getValues()[0];
        var newCols = ['dp_pct', 'dp_nominal', 'ppn_pct'];
        newCols.forEach(function(col) {
          if (vdHeaders.indexOf(col) === -1) {
            var lastCol = vdSheet.getLastColumn();
            vdSheet.getRange(1, lastCol + 1).setValue(col);
            vdHeaders.push(col);
            results.push('Added column ' + col + ' to neraca_vendor_discounts');
          }
        });
      }

      // 1b. Create surat_jalan sheet if not exists
      var sjSheet = ss.getSheetByName('surat_jalan');
      if (!sjSheet) {
        sjSheet = ss.insertSheet('surat_jalan');
        sjSheet.appendRow(['id','po_in_id','sj_number','ekspedisi','created_date','updated_date']);
        results.push('Created sheet: surat_jalan');
      }

      // 1c. Add bank columns to vendors sheet if missing
      var vendSheet = ss.getSheetByName('vendors');
      if (vendSheet) {
        var vendHeaders = vendSheet.getRange(1, 1, 1, vendSheet.getLastColumn()).getValues()[0];
        var bankCols = ['bank_name', 'bank_account_name', 'bank_account_number'];
        bankCols.forEach(function(col) {
          if (vendHeaders.indexOf(col) === -1) {
            var lastCol = vendSheet.getLastColumn();
            vendSheet.getRange(1, lastCol + 1).setValue(col);
            vendHeaders.push(col);
            results.push('Added column ' + col + ' to vendors');
          }
        });
      }

      // 2. Rename delivery_time to dt_kc, delivery_time_vk to dt_vk, delete documents, and ensure new cols exist
      var niSheet = ss.getSheetByName('neraca_items');
      if (niSheet) {
        var niHeaders = niSheet.getRange(1, 1, 1, niSheet.getLastColumn()).getValues()[0];
        var dtIndex = niHeaders.indexOf('delivery_time');
        if (dtIndex !== -1) {
          niSheet.getRange(1, dtIndex + 1).setValue('dt_kc');
          niHeaders[dtIndex] = 'dt_kc';
          results.push('Renamed delivery_time to dt_kc in neraca_items');
        }
        var dtVkIndex = niHeaders.indexOf('delivery_time_vk');
        if (dtVkIndex !== -1) {
          niSheet.getRange(1, dtVkIndex + 1).setValue('dt_vk');
          niHeaders[dtVkIndex] = 'dt_vk';
          results.push('Renamed delivery_time_vk to dt_vk in neraca_items');
        }
        var docIndex = niHeaders.indexOf('documents');
        if (docIndex !== -1) {
          niSheet.deleteColumn(docIndex + 1);
          niHeaders.splice(docIndex, 1);
          results.push('Deleted documents column from neraca_items');
        }

        ['dt_kc', 'dt_vk'].forEach(function(col) {
          if (niHeaders.indexOf(col) === -1) {
            var niLastCol = niSheet.getLastColumn();
            niSheet.getRange(1, niLastCol + 1).setValue(col);
            results.push('Added column ' + col + ' to neraca_items');
          }
        });
      }

      // 3. Add un_cost column to neraca_details if missing
      var ndSheet = ss.getSheetByName('neraca_details');
      if (ndSheet) {
        var ndHeaders = ndSheet.getRange(1, 1, 1, ndSheet.getLastColumn()).getValues()[0];
        if (ndHeaders.indexOf('un_cost') === -1) {
          var ndLastCol = ndSheet.getLastColumn();
          ndSheet.getRange(1, ndLastCol + 1).setValue('un_cost');
          results.push('Added column un_cost to neraca_details');
        }
      }

      // 4. Create neraca_quotations sheet if not exists
      var nqSheet = ss.getSheetByName('neraca_quotations');
      if (!nqSheet) {
        nqSheet = ss.insertSheet('neraca_quotations');
        nqSheet.appendRow(['id','quotation_number','neraca_id','inquiry_id','customer_id','customer_name','nilai','dokumen','created_by','follow_up_count','last_follow_up_date','created_date','updated_date']);
        results.push('Created sheet: neraca_quotations');
      }


      // 5. Create company sheet if not exists
      var compSheet = ss.getSheetByName('company');
      if (!compSheet) {
        compSheet = ss.insertSheet('company');
        compSheet.appendRow(['id','name','short_name','logo_url','address','email','bank_name','bank_account_name','bank_account_number','updated_date']);
        results.push('Created sheet: company');
      } else {
        var compHeaders = compSheet.getRange(1, 1, 1, compSheet.getLastColumn()).getValues()[0];
        ['leader_name', 'admin_position', 'phone'].forEach(function(col) {
          var colIdx = compHeaders.indexOf(col);
          if (colIdx !== -1) {
            compSheet.deleteColumn(colIdx + 1);
            compHeaders = compSheet.getRange(1, 1, 1, compSheet.getLastColumn()).getValues()[0];
            results.push('Removed column ' + col + ' from company');
          }
        });
        ['bank_name', 'bank_account_name', 'bank_account_number'].forEach(function(col) {
          if (compHeaders.indexOf(col) === -1) {
            var compLastCol = compSheet.getLastColumn();
            compSheet.getRange(1, compLastCol + 1).setValue(col);
            compHeaders.push(col);
            results.push('Added column ' + col + ' to company');
          }
        });
      }

      // 6. Create po_out sheet if not exists (or rename from purchase_orders)
      var poSheet = ss.getSheetByName('po_out');
      var oldPoSheet = ss.getSheetByName('purchase_orders');
      
      if (!poSheet && oldPoSheet) {
        oldPoSheet.setName('po_out');
        poSheet = oldPoSheet;
        results.push('Renamed sheet: purchase_orders to po_out');
      } else if (!poSheet) {
        poSheet = ss.insertSheet('po_out');
        poSheet.appendRow(['id','po_number','neraca_id','quotation_id','vendor_id','vendor_name','jumlah_item','total_nilai','dokumen','status','due_date','subject','ref_date','created_date','updated_date']);
        results.push('Created sheet: po_out');
      } else {
        // Migrate: add new columns if missing
        var poHeaders = poSheet.getRange(1, 1, 1, poSheet.getLastColumn()).getValues()[0];
        ['due_date', 'subject', 'ref_date', 'ref', 'type', 'dp_reference_id', 'franco', 'created_by', 'verification_status', 'verification_note', 'verified_by', 'verified_date'].forEach(function(col) {
          if (poHeaders.indexOf(col) === -1) {
            var lastCol = poSheet.getLastColumn();
            poSheet.getRange(1, lastCol + 1).setValue(col);
            poHeaders.push(col);
            results.push('Added column ' + col + ' to po_out');
          }
        });
      }

      // 7. Create po_in sheet if not exists, or migrate (remove old columns)
      var poinSheet = ss.getSheetByName('po_in');
      if (!poinSheet) {
        poinSheet = ss.insertSheet('po_in');
        poinSheet.appendRow(['id','quotation_id','neraca_id','customer_id','customer_name','po_in_number','judul','tanggal','tanggal_batas','dokumen','created_date','updated_date']);
        results.push('Created sheet: po_in');
      } else {
        // Migration: remove deprecated columns
        var poinHeaders = poinSheet.getRange(1, 1, 1, poinSheet.getLastColumn()).getValues()[0];
        ['alamat_pengiriman','pic_id','pic_name'].forEach(function(col) {
          var colIdx = poinHeaders.indexOf(col);
          if (colIdx !== -1) {
            poinSheet.deleteColumn(colIdx + 1);
            poinHeaders = poinSheet.getRange(1, 1, 1, poinSheet.getLastColumn()).getValues()[0];
            results.push('Removed column ' + col + ' from po_in');
          }
        });
      }

      // 8. Create invoices sheet if not exists, or migrate columns
      var invSheet = ss.getSheetByName('invoices');
      if (!invSheet) {
        invSheet = ss.insertSheet('invoices');
        invSheet.appendRow(['id','po_in_id','invoice_number','invoice_date','customer_id','delivery_address','created_by','verification_status','verification_note','verified_by','verified_date','payment_status','payment_date','payment_proof_url','payment_note','created_date','updated_date']);
        results.push('Created sheet: invoices');
      } else {
        var invHeaders = invSheet.getRange(1, 1, 1, invSheet.getLastColumn()).getValues()[0];
        ['created_by', 'verification_status', 'verification_note', 'verified_by', 'verified_date', 'payment_status', 'payment_date', 'payment_proof_url', 'payment_note'].forEach(function(col) {
          if (invHeaders.indexOf(col) === -1) {
            var lastCol = invSheet.getLastColumn();
            invSheet.getRange(1, lastCol + 1).setValue(col);
            invHeaders.push(col);
            results.push('Added column ' + col + ' to invoices');
          }
        });
      }

      // 9. Create notifications sheet if not exists
      var notifSheet = ss.getSheetByName('notifications');
      if (!notifSheet) {
        notifSheet = ss.insertSheet('notifications');
        notifSheet.appendRow(['id','from_user_id','from_user_name','to_user_id','type','ref_type','ref_id','ref_number','message','is_read','created_date']);
        results.push('Created sheet: notifications');
      }

      // 10. Create Belanja sheets
      var bdInSheet = ss.getSheetByName('belanja_dapur_in');
      if (!bdInSheet) {
        bdInSheet = ss.insertSheet('belanja_dapur_in');
        bdInSheet.appendRow(['id', 'tanggal', 'nominal', 'keterangan', 'bukti_tf', 'created_date', 'updated_date']);
        results.push('Created sheet: belanja_dapur_in');
      }

      var bdOutSheet = ss.getSheetByName('belanja_dapur_out');
      if (!bdOutSheet) {
        bdOutSheet = ss.insertSheet('belanja_dapur_out');
        bdOutSheet.appendRow(['id', 'tanggal', 'nominal', 'keterangan', 'bukti_foto', 'created_date', 'updated_date']);
        results.push('Created sheet: belanja_dapur_out');
      }

      var bpInSheet = ss.getSheetByName('belanja_proyek_in');
      if (!bpInSheet) {
        bpInSheet = ss.insertSheet('belanja_proyek_in');
        bpInSheet.appendRow(['id', 'tanggal', 'nominal', 'keterangan', 'bukti_tf', 'created_date', 'updated_date']);
        results.push('Created sheet: belanja_proyek_in');
      }

      var bpOutSheet = ss.getSheetByName('belanja_proyek_out');
      if (!bpOutSheet) {
        bpOutSheet = ss.insertSheet('belanja_proyek_out');
        bpOutSheet.appendRow(['id', 'po_out_id', 'tanggal', 'nominal', 'keterangan', 'bukti_foto', 'created_date', 'updated_date']);
        results.push('Created sheet: belanja_proyek_out');
      }

      // 11. Create internal_letters sheet if not exists, or migrate new verification columns
      var ilSheet = ss.getSheetByName('internal_letters');
      if (!ilSheet) {
        ilSheet = ss.insertSheet('internal_letters');
        ilSheet.appendRow(['id','po_in_id','po_out_id','quotation_id','neraca_id','vendor_id','vendor_name','customer_id','customer_name','internal_letter_number','tanggal','perihal','franco','jumlah_item','total_nilai','type','dp_reference_id','dokumen','created_by','verification_status','verification_note','verified_by','verified_date','bukti_tf_url','created_date','updated_date']);
        results.push('Created sheet: internal_letters');
      } else {
        var ilHeaders = ilSheet.getRange(1, 1, 1, ilSheet.getLastColumn()).getValues()[0];
        ['verification_status', 'verification_note', 'verified_by', 'verified_date', 'bukti_tf_url'].forEach(function(col) {
          if (ilHeaders.indexOf(col) === -1) {
            var lastCol = ilSheet.getLastColumn();
            ilSheet.getRange(1, lastCol + 1).setValue(col);
            ilHeaders.push(col);
            results.push('Added column ' + col + ' to internal_letters');
          }
        });
      }

      return results.length > 0 ? results.join('; ') : 'All sheets already up to date';
    }

    // Sourcing Requests
    case 'getSourcingRequests':
      return getRecords('sourcing_requests');
    case 'saveSourcingRequest':
      if (body.id) {
        try { return updateRecord('sourcing_requests', 'id', body); }
        catch (e) { return addRecord('sourcing_requests', body); }
      }
      return addRecord('sourcing_requests', body);
    case 'deleteSourcingRequest':
      return deleteRecord('sourcing_requests', 'id', body.id);

    // Vendor Quotations (responses from vendors)
    case 'getVendorQuotations':
      return getRecords('vendor_quotations');
    case 'saveVendorQuotation':
      if (body.id) {
        try { return updateRecord('vendor_quotations', 'id', body); }
        catch (e) { return addRecord('vendor_quotations', body); }
      }
      return addRecord('vendor_quotations', body);
    case 'deleteVendorQuotation':
      return deleteRecord('vendor_quotations', 'id', body.id);

    // Customer Quotations
    case 'getQuotations':
      return getRecords('quotations');
    case 'saveQuotation':
      if (body.id) {
        try { return updateRecord('quotations', 'id', body); }
        catch (e) { return addRecord('quotations', body); }
      }
      return addRecord('quotations', body);
    case 'deleteQuotation':
      return deleteRecord('quotations', 'id', body.id);

    // Dashboard Data — safely handle sheets that may not exist yet
    case 'getDashboardData': {
      var result = {};
      ['inquiries', 'quotations'].forEach(function(sheetName) {
        try {
          result[sheetName] = getRecords(sheetName);
        } catch (e) {
          result[sheetName] = [];
        }
      });
      return result;
    }

    // Company Settings
    case 'getCompany': {
      try {
        var comp = getRecords('company');
        return comp.length > 0 ? comp[0] : null;
      } catch (e) {
        return null;
      }
    }
    case 'saveCompany': {
      requireWriteAccess_(['/settings/company']);
      var companyPayload = Object.assign({}, body);
      delete companyPayload.leader_name;
      delete companyPayload.admin_position;
      delete companyPayload.phone;
      if (companyPayload.id) {
        try { return updateRecord('company', 'id', companyPayload); }
        catch (e) { return addRecord('company', companyPayload); }
      }
      return addRecord('company', companyPayload);
    }

    // Document Settings (Verifikasi, Tanda Tangan, Header & Footer)
    case 'getDocumentSettings': {
      try {
        return getRecords('document_settings');
      } catch (e) {
        return [];
      }
    }
    case 'saveDocumentSettings': {
      requirePermission_('/settings/documents');
      var settingPayload = Object.assign({}, body);
      if (!settingPayload.setting_key) throw appError_('setting_key wajib diisi');
      if (!settingPayload.id) settingPayload.id = 'SET-' + settingPayload.setting_key;
      settingPayload.updated_date = new Date().toISOString();
      logAudit_('save_document_settings', settingPayload.setting_key, {});
      try { return updateRecord('document_settings', 'setting_key', settingPayload); }
      catch (e) { return addRecord('document_settings', settingPayload); }
    }

    // Upload File
    case 'uploadFile': {
      var dataBytes = Utilities.base64Decode(body.base64);
      
      var targetFolder = DriveApp.getRootFolder();
      var finalFilename = body.filename;

      if (body.module) {
        var masterFolder;
        var masterFolders = DriveApp.getRootFolder().getFoldersByName('AppscriptMPA_Storage');
        if (masterFolders.hasNext()) {
          masterFolder = masterFolders.next();
        } else {
          masterFolder = DriveApp.getRootFolder().createFolder('AppscriptMPA_Storage');
        }

        var moduleFolder;
        var moduleFolders = masterFolder.getFoldersByName(body.module);
        if (moduleFolders.hasNext()) {
          moduleFolder = moduleFolders.next();
        } else {
          moduleFolder = masterFolder.createFolder(body.module);
        }

        if (body.entityName && String(body.entityName).trim()) {
          var entityName = String(body.entityName).trim();
          var entityFolders = moduleFolder.getFoldersByName(entityName);
          if (entityFolders.hasNext()) {
            targetFolder = entityFolders.next();
          } else {
            targetFolder = moduleFolder.createFolder(entityName);
          }
        } else {
          targetFolder = moduleFolder;
        }
      }

      // If replaceUrl or oldUrl is provided, trash the old file first
      var oldUrl = body.replaceUrl || body.oldUrl;
      if (oldUrl) {
        var match = String(oldUrl).match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match && match[1]) {
          try { DriveApp.getFileById(match[1]).setTrashed(true); } catch(e) {}
        }
      }
      // If replaceFileId is provided, trash the old file first
      if (body.replaceFileId) {
        try { DriveApp.getFileById(body.replaceFileId).setTrashed(true); } catch(e) {}
      }
      // If replaceByName is true, find and trash any file with same name in target folder
      if (body.replaceByName) {
        var existingFiles = targetFolder.getFilesByName(body.filename);
        while (existingFiles.hasNext()) {
          try { existingFiles.next().setTrashed(true); } catch(e) {}
        }
      }

      var blob = Utilities.newBlob(dataBytes, body.mimeType, finalFilename);
      var file = targetFolder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var fileId = file.getId();
      // Return direct preview URL (works without login)
      return 'https://drive.google.com/file/d/' + fileId + '/preview';
    }

    // Delete files from Drive by URLs
    case 'deleteFilesFromDrive': {
      var urls = body.urls || [];
      var deleted = 0;
      urls.forEach(function(url) {
        var match = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match && match[1]) {
          try { DriveApp.getFileById(match[1]).setTrashed(true); deleted++; } catch(e) {}
        }
      });
      return { deleted: deleted };
    }

    // Internal Letters
    case 'getInternalLetters':
      try {
        return groupPaginate_(filterRowsByOwner_(getRecords('internal_letters'), 'internal_letter'), params, body, {
          searchFields: ['customer_name', 'internal_letter_number', 'vendor_name'],
          filters: [],
          groupKey: function(l) { return l.po_in_id || l.id; }
        });
      } catch(e) { return []; }
    case 'saveInternalLetter':
      // Verifier Internal Letter boleh menyimpan dari halaman Verifikasi.
      requireWriteAccess_(['/internal-letters'], 'internal_letter');
      if (body.id) {
        try { return updateRecord('internal_letters', 'id', body); }
        catch (e) { return addRecord('internal_letters', body); }
      }
      return addRecord('internal_letters', body);
    case 'deleteInternalLetter':
      requireWriteAccess_(['/internal-letters']);
      return deleteRecord('internal_letters', 'id', body.id);

    case 'getNextInternalLetterNumber': {
      try {
        var allIL = getRecords('internal_letters');
        var nextILNum = allIL.length + 1;
        var ilDate = new Date();
        var ilYear = ilDate.getFullYear();
        var ilMonth = String(ilDate.getMonth() + 1).padStart(2, '0');
        var ilShort = 'MPA';
        try {
          var compRec = getRecords('company');
          if (compRec && compRec.length > 0 && compRec[0].short_name) {
            ilShort = compRec[0].short_name;
          }
        } catch(e) {}
        return nextILNum + '/In/' + ilShort + '/' + ilMonth + '.' + ilYear;
      } catch(e) {
        var d2 = new Date();
        return '1/In/MPA/' + String(d2.getMonth() + 1).padStart(2, '0') + '.' + d2.getFullYear();
      }
    }

    // Notifications & Push Tokens (FCM)
    case 'registerPushToken': {
      if (!body.token) throw appError_('Token FCM wajib diisi');
      var tokenRecord = {
        id: body.id || ('PTK-' + Date.now()),
        token: String(body.token),
        user_id: String(body.user_id || ''),
        role_name: String(body.role_name || ''),
        is_super_admin: body.is_super_admin === true,
        platform: String(body.platform || 'android'),
        updated_date: new Date().toISOString()
      };
      try { return updateRecord('push_tokens', 'token', tokenRecord); }
      catch (e) { return addRecord('push_tokens', tokenRecord); }
    }
    case 'unregisterPushToken': {
      if (!body.token) return false;
      return deleteRecord('push_tokens', 'token', String(body.token));
    }
    case 'getNotifications':
      return getRecords('notifications');
    case 'saveNotification': {
      var savedNotif;
      var isNewNotif = false;
      if (body.id) {
        try {
          savedNotif = updateRecord('notifications', 'id', body);
        } catch (e) {
          savedNotif = addRecord('notifications', body);
          isNewNotif = true;
        }
      } else {
        savedNotif = addRecord('notifications', body);
        isNewNotif = true;
      }
      if (isNewNotif) {
        try { sendPushNotificationForRecord_(savedNotif); } catch (fcmErr) { Logger.log('FCM error: ' + fcmErr); }
      }
      return savedNotif;
    }
    case 'deleteNotification':
      return deleteRecord('notifications', 'id', body.id);

    // Belanja Dapur In (Pemasukan)
    case 'getBelanjaDapurIn':
      return getRecords('belanja_dapur_in');
    case 'saveBelanjaDapurIn':
      requireWriteAccess_(['/belanja-dapur']);
      if (body.id) {
        try { return updateRecord('belanja_dapur_in', 'id', body); }
        catch (e) { return addRecord('belanja_dapur_in', body); }
      }
      return addRecord('belanja_dapur_in', body);
    case 'deleteBelanjaDapurIn':
      requireWriteAccess_(['/belanja-dapur']);
      return deleteRecord('belanja_dapur_in', 'id', body.id);

    // Belanja Dapur Out (Pengeluaran)
    case 'getBelanjaDapurOut':
      return getRecords('belanja_dapur_out');
    case 'saveBelanjaDapurOut':
      requireWriteAccess_(['/belanja-dapur']);
      if (body.id) {
        try { return updateRecord('belanja_dapur_out', 'id', body); }
        catch (e) { return addRecord('belanja_dapur_out', body); }
      }
      return addRecord('belanja_dapur_out', body);
    case 'deleteBelanjaDapurOut':
      requireWriteAccess_(['/belanja-dapur']);
      return deleteRecord('belanja_dapur_out', 'id', body.id);

    // Belanja Proyek In (Pemasukan)
    case 'getBelanjaProyekIn':
      return getRecords('belanja_proyek_in');
    case 'saveBelanjaProyekIn':
      requireWriteAccess_(['/belanja-proyek']);
      if (body.id) {
        try { return updateRecord('belanja_proyek_in', 'id', body); }
        catch (e) { return addRecord('belanja_proyek_in', body); }
      }
      return addRecord('belanja_proyek_in', body);
    case 'deleteBelanjaProyekIn':
      requireWriteAccess_(['/belanja-proyek']);
      return deleteRecord('belanja_proyek_in', 'id', body.id);

    // Belanja Proyek Out (Pengeluaran)
    case 'getBelanjaProyekOut':
      return getRecords('belanja_proyek_out');
    case 'saveBelanjaProyekOut':
      requireWriteAccess_(['/belanja-proyek']);
      if (body.id) {
        try { return updateRecord('belanja_proyek_out', 'id', body); }
        catch (e) { return addRecord('belanja_proyek_out', body); }
      }
      return addRecord('belanja_proyek_out', body);
    case 'deleteBelanjaProyekOut':
      requireWriteAccess_(['/belanja-proyek']);
      return deleteRecord('belanja_proyek_out', 'id', body.id);

    // Lapor error sisi klien (dari React ErrorBoundary) ke sheet 'error_logs'.
    // Tidak memerlukan izin khusus — semua user yang login boleh melapor.
    case 'logClientError': {
      try {
        var clientDetail = String(body.message || '') +
          (body.url ? (' @ ' + String(body.url)) : '') +
          (body.stack ? ('\n' + String(body.stack)) : '');
        logServerError_('client', clientDetail);
      } catch (e) {}
      return { success: true };
    }

    default:
      throw appError_("Action not found: " + action);
  }
}

function ensureSheetColumn_(sheetName, columnName, defaultValue) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return;

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  if (headers.indexOf(columnName) !== -1) return;

  var targetCol = lastCol + 1;
  sheet.getRange(1, targetCol).setValue(columnName);
  var lastRow = sheet.getLastRow();
  if (lastRow > 1 && defaultValue !== undefined) {
    var fillValues = [];
    for (var i = 2; i <= lastRow; i++) {
      fillValues.push([defaultValue]);
    }
    sheet.getRange(2, targetCol, fillValues.length, 1).setValues(fillValues);
  }
  try {
    if (typeof clearCache === 'function') clearCache(sheetName);
    else CacheService.getScriptCache().remove('sheet_data_' + sheetName);
  } catch (e) {}
}
