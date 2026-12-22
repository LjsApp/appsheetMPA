/**
 * Helper functions to interact with Google Sheets
 */

const getSheet = (sheetName) => {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  return sheet;
}

// ─── Cache berchunk ──────────────────────────────────────────────────────────
// CacheService membatasi ~100KB per key. Data besar dipecah ke beberapa key
// dan disatukan kembali melalui key meta ("#<jumlah_chunk>").
const CACHE_MAX_CHUNK_ = 90000;
const CACHE_TTL_SECONDS_ = 300; // 5 menit
const CACHE_MAX_CHUNKS_ = 200;  // batas aman jumlah key per sheet

const cacheGetAllBatched_ = (cache, keys) => {
  const out = {};
  for (let i = 0; i < keys.length; i += 100) {
    const res = cache.getAll(keys.slice(i, i + 100));
    for (const k in res) {
      if (Object.prototype.hasOwnProperty.call(res, k)) out[k] = res[k];
    }
  }
  return out;
};

const readCachedRecords_ = (cacheKey) => {
  try {
    const cache = CacheService.getScriptCache();
    const meta = cache.get(cacheKey);
    if (!meta) return null;
    // Data kecil tersimpan langsung sebagai JSON array (diawali '[')
    if (meta.charAt(0) !== '#') {
      try { return JSON.parse(meta); } catch (e) { return null; }
    }
    // Data besar: meta "#<jumlah>" lalu digabung kembali
    const count = parseInt(meta.substring(1), 10);
    if (!count || isNaN(count) || count > CACHE_MAX_CHUNKS_) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(cacheKey + '__' + i);
    const parts = cacheGetAllBatched_(cache, keys);
    let joined = '';
    for (let i = 0; i < count; i++) {
      const part = parts[cacheKey + '__' + i];
      if (part === undefined || part === null) return null; // chunk hilang/kedaluwarsa
      joined += part;
    }
    try { return JSON.parse(joined); } catch (e) { return null; }
  } catch (e) {
    return null;
  }
};

const writeCachedRecords_ = (cacheKey, jsonString) => {
  try {
    const cache = CacheService.getScriptCache();
    const oldMeta = cache.get(cacheKey);
    // Bersihkan chunk lama bila jumlah berubah
    if (oldMeta && oldMeta.charAt(0) === '#') {
      const oldCount = parseInt(oldMeta.substring(1), 10);
      if (oldCount && !isNaN(oldCount)) {
        const oldKeys = [];
        for (let i = 0; i < oldCount; i++) oldKeys.push(cacheKey + '__' + i);
        cache.removeAll(oldKeys);
      }
    }
    if (jsonString.length < CACHE_MAX_CHUNK_) {
      cache.put(cacheKey, jsonString, CACHE_TTL_SECONDS_);
      return;
    }
    const count = Math.ceil(jsonString.length / CACHE_MAX_CHUNK_);
    if (count > CACHE_MAX_CHUNKS_) return; // terlalu besar, lewati cache
    const map = {};
    for (let i = 0; i < count; i++) {
      map[cacheKey + '__' + i] = jsonString.substring(i * CACHE_MAX_CHUNK_, (i + 1) * CACHE_MAX_CHUNK_);
    }
    cache.putAll(map, CACHE_TTL_SECONDS_);
    cache.put(cacheKey, '#' + count, CACHE_TTL_SECONDS_); // meta ditulis terakhir
  } catch (e) {}
};

const clearCache = (sheetName) => {
  try {
    const cache = CacheService.getScriptCache();
    const cacheKey = 'sheet_data_' + sheetName;
    const meta = cache.get(cacheKey);
    if (meta && meta.charAt(0) === '#') {
      const count = parseInt(meta.substring(1), 10);
      if (count && !isNaN(count)) {
        const keys = [];
        for (let i = 0; i < count; i++) keys.push(cacheKey + '__' + i);
        cache.removeAll(keys);
      }
    }
    cache.remove(cacheKey);
  } catch (e) {}
}

// ─── Password hashing (SHA-256 + salt) ───────────────────────────────────────
// Format baru : "sha256$<salt>$<iterations>$<hash>" (rantai iterasi SHA-256)
// Format lama : "sha256$<salt>$<hash>" (single-pass, tetap didukung untuk verifikasi)
const PASSWORD_HASH_PREFIX = 'sha256';
// Jumlah iterasi key-stretching. Dijaga moderat agar tetap cepat & aman dari
// pembatasan pemanggilan layanan Utilities saat loop berjalan (10.000 iterasi
// memakan waktu lama per login/simpan). Keamanan diperkuat salt acak per-user
// dan rate limit login (LOGIN_MAX_ATTEMPTS_).
const PASSWORD_HASH_ITERATIONS = 1000;

const toHex_ = (bytes) => bytes.map(function (b) {
  return ('0' + ((b + 256) % 256).toString(16)).slice(-2);
}).join('');

// Hash lama (single-pass) - dipertahankan hanya untuk verifikasi hash yang sudah tersimpan
const hashPassword_ = (password, salt) => {
  return toHex_(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + '::' + password,
    Utilities.Charset.UTF_8
  ));
};

// Hash kuat: rantai SHA-256 berulang (key stretching) untuk memperlambat brute force.
// Penting: Utilities.computeDigest() mengembalikan number[] dan itu TIDAK valid
// sebagai argumen computeHmacSha256Signature() (butuh String/byte[]). Karena itu
// rantai dibangun dengan computeDigest pada nilai hex (string) agar tanda tangannya valid.
const hashPasswordStrong_ = (password, salt, iterations) => {
  var rounds = iterations > 0 ? iterations : PASSWORD_HASH_ITERATIONS;
  var value = salt + '::' + password;
  for (var i = 0; i < rounds; i++) {
    value = toHex_(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      value,
      Utilities.Charset.UTF_8
    ));
  }
  return value;
};

// Format baru: sha256$salt$iterations$hash  (format lama: sha256$salt$hash)
const createPasswordHash_ = (password) => {
  const salt = Utilities.getUuid();
  return PASSWORD_HASH_PREFIX + '$' + salt + '$' + PASSWORD_HASH_ITERATIONS + '$' +
    hashPasswordStrong_(password, salt, PASSWORD_HASH_ITERATIONS);
};

const isPasswordHashed_ = (stored) => {
  return typeof stored === 'string' && stored.indexOf(PASSWORD_HASH_PREFIX + '$') === 0;
};

const isPasswordHashStrong_ = (stored) => {
  return isPasswordHashed_(stored) && String(stored).split('$').length >= 4;
};

// Verifikasi password; mendukung plaintext lama & hash format lama
const verifyPassword_ = (password, stored) => {
  if (isPasswordHashed_(stored)) {
    const parts = String(stored).split('$');
    if (parts.length >= 4) {
      const salt = parts[1];
      const iterations = Number(parts[2]) || PASSWORD_HASH_ITERATIONS;
      const expected = parts[3];
      return hashPasswordStrong_(password, salt, iterations) === expected;
    }
    const salt = parts[1];
    const expected = parts[2];
    return hashPassword_(password, salt) === expected;
  }
  // Legacy: password masih plaintext
  return String(stored) === String(password);
};

const getRecords = (sheetName) => {
  const cacheKey = 'sheet_data_' + sheetName;
  const cached = readCachedRecords_(cacheKey);
  if (cached) return cached;

  const sheet = getSheet(sheetName);
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];
  
  const headers = data[0];
  const rows = data.slice(1);
  
  const result = rows.map((row, index) => {
    let obj = {};
    headers.forEach((header, i) => {
      let val = row[i];
      if ((header === 'dt_kc' || header === 'dt_vk' || header === 'phone') && typeof val === 'string' && val.indexOf("'") === 0) {
        val = val.substring(1);
      }
      obj[header] = val;
    });
    if (!obj.id) {
      obj.id = "AUTO-ROW-" + (index + 2);
    }
    return obj;
  });
  
  try {
    writeCachedRecords_(cacheKey, JSON.stringify(result));
  } catch (e) {}
  
  return result;
}

const addRecord = (sheetName, record) => {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { throw appError_('Sistem sedang sibuk. Silakan coba lagi.'); }
  
  try {
    const sheet = getSheet(sheetName);
    let lastCol = sheet.getLastColumn();
    
    // Auto-generate headers if sheet is completely empty
    if (lastCol === 0) {
      const newHeaders = Object.keys(record);
      if (newHeaders.length === 0) return record;
      sheet.appendRow(newHeaders);
      lastCol = newHeaders.length;
    }
    
    let headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    
    // Check for new columns
    const recordKeys = Object.keys(record);
    const newCols = recordKeys.filter(k => headers.indexOf(k) === -1);
    if (newCols.length > 0) {
      sheet.getRange(1, lastCol + 1, 1, newCols.length).setValues([newCols]);
      headers = headers.concat(newCols);
      lastCol = headers.length;
    }

    // Idempotency: bila id sudah ada, jangan tambahkan baris baru.
    // Mencegah dokumen ganda saat klien mengirim ulang karena respons hilang
    // (mis. koneksi putus setelah server menyimpan, sebelum balasan diterima).
    const idColIndex = headers.indexOf('id');
    if (idColIndex !== -1 && record.id !== undefined && record.id !== null && record.id !== '') {
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const idValues = sheet.getRange(2, idColIndex + 1, lastRow - 1, 1).getValues();
        for (let r = 0; r < idValues.length; r++) {
          if (String(idValues[r][0]) === String(record.id)) {
            return record;
          }
        }
      }
    }

    const newRow = headers.map(header => {
      let val = record[header] !== undefined ? record[header] : "";
      if ((header === 'dt_kc' || header === 'dt_vk' || header === 'phone') && val) val = "'" + val;
      return val;
    });
    sheet.appendRow(newRow);
    clearCache(sheetName);
    return record;
  } finally {
    lock.releaseLock();
  }
}

const updateRecord = (sheetName, idField, record) => {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { throw appError_('Sistem sedang sibuk. Silakan coba lagi.'); }

  try {
    const sheet = getSheet(sheetName);
    let lastCol = sheet.getLastColumn();
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) throw appError_("No data found to update");
    
    let headers = data[0];
    const idIndex = headers.indexOf(idField);
    // idIndex might be -1 if the sheet has no headers or is missing the id column, but we might still have a synthetic AUTO-ROW ID.
    // We'll let it pass for now.
    
    const recordId = record[idField];
    let rowIndex = -1;
    
    if (idField === 'id' && typeof recordId === 'string' && recordId.indexOf('AUTO-ROW-') === 0) {
      rowIndex = parseInt(recordId.replace('AUTO-ROW-', ''), 10);
    } else {
      if (idIndex !== -1) {
        for (let i = 1; i < data.length; i++) {
          if (data[i][idIndex] === recordId) {
            rowIndex = i + 1; // 1-based index for Google Sheets API
            break;
          }
        }
      }
    }
    
    if (rowIndex === -1 || isNaN(rowIndex)) throw appError_(`Record with ${idField}=${recordId} not found`);
    
    // Check for new columns
    const recordKeys = Object.keys(record);
    const newCols = recordKeys.filter(k => headers.indexOf(k) === -1);
    if (newCols.length > 0) {
      sheet.getRange(1, lastCol + 1, 1, newCols.length).setValues([newCols]);
      headers = headers.concat(newCols);
      lastCol = headers.length;
    }
    
    // Refresh existing row in case new columns were added (though it will just be undefined/empty)
    // We need to fetch the row again from the sheet because data array doesn't have the new cols
    const existingRow = sheet.getRange(rowIndex, 1, 1, lastCol).getValues()[0];
    
    const updatedRow = headers.map((header, i) => {
      let val = record.hasOwnProperty(header) ? record[header] : existingRow[i];
      if ((header === 'dt_kc' || header === 'dt_vk' || header === 'phone') && val && String(val).indexOf("'") !== 0) val = "'" + val;
      return val;
    });
    
    sheet.getRange(rowIndex, 1, 1, headers.length).setValues([updatedRow]);
    clearCache(sheetName);
    return record;
  } finally {
    lock.releaseLock();
  }
}

const deleteRecord = (sheetName, idField, idValue) => {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { throw appError_('Sistem sedang sibuk. Silakan coba lagi.'); }

  try {
    const sheet = getSheet(sheetName);
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return false;
    
    const headers = data[0];
    const idIndex = headers.indexOf(idField);
    if (idIndex === -1) throw appError_(`ID field ${idField} not found in headers`);
    
    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][idIndex] === idValue) {
        rowIndex = i + 1;
        break;
      }
    }
    
    if (rowIndex !== -1) {
      sheet.deleteRow(rowIndex);
      clearCache(sheetName);
      return true;
    }
    
    return false;
  } finally {
    lock.releaseLock();
  }
}
