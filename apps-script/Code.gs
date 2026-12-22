function doGet(e) {
  // CORS handled by GAS automatically for Web Apps if deployed correctly, 
  // but we return JSON for GET requests.
  return handleRequest(e, "GET");
}

function doPost(e) {
  return handleRequest(e, "POST");
}

function handleRequest(e, method) {
  try {
    let action = e.parameter.action;
    let data = e.postData ? JSON.parse(e.postData.contents) : {};

    // Verifikasi sesi (token) untuk semua action kecuali yang publik
    let token = e.parameter.token || (data && data.token);
    // Jangan teruskan token ke handler (mis. agar tidak ikut tersimpan sebagai kolom).
    if (data && typeof data === 'object' && data.token !== undefined) delete data.token;
    if (isPublicAction_(action)) {
      setCurrentAuth_(null);
    } else {
      setCurrentAuth_(requireAuth_(token));
    }

    // Pass to router
    let response = routeRequest(action, method, data, e.parameter);
    
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      data: response
    })).setMimeType(ContentService.MimeType.JSON);
    
  } catch (error) {
    // Catat detail lengkap di server, kirim pesan yang aman ke klien.
    // Error tak terduga disanitasi agar tidak membocorkan detail internal.
    var detail = (error && error.stack) ? String(error.stack) : String(error);
    var actionName = (e && e.parameter) ? e.parameter.action : '?';
    try { Logger.log('Request error (' + actionName + '): ' + detail); } catch (logErr) {}
    // Error di luar dugaan (bukan appError_) juga dicatat ke sheet 'error_logs'
    // agar bisa dipantau tanpa membuka panel Executions.
    if (!(error && error.isAppError)) {
      try { logServerError_(actionName, detail); } catch (logErr2) {}
    }
    var message = (error && error.isAppError) ? error.message : 'Terjadi kesalahan pada server. Silakan coba lagi.';
    // Mode diagnosa (opsional): set Script Property DEBUG_ERRORS = true untuk melihat
    // pesan error asli di klien. HANYA untuk pengembangan, jangan dinyalakan di produksi.
    if (!(error && error.isAppError)) {
      try {
        if (PropertiesService.getScriptProperties().getProperty('DEBUG_ERRORS') === 'true') {
          message = detail.replace(/\s+/g, ' ').substring(0, 400);
        }
      } catch (dbgErr) {}
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// Jalankan fungsi ini SEKALI di GAS Editor untuk mengotorisasi akses Google Drive
// Setelah berhasil diotorisasi, fungsi ini bisa dihapus
function testDriveAccess() {
  DriveApp.getRootFolder();
  Logger.log("✅ Drive access berhasil diotorisasi!");
}
