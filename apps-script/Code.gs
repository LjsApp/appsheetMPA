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
    try { Logger.log('Request error: ' + (error && error.stack ? error.stack : error)); } catch (logErr) {}
    var message = (error && error.isAppError) ? error.message : 'Terjadi kesalahan pada server. Silakan coba lagi.';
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
