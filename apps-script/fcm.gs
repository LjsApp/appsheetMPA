/**
 * Firebase Cloud Messaging (FCM HTTP v1) helper for Google Apps Script.
 *
 * Setup di Google Apps Script:
 * 1. Buka Firebase Console -> Project Settings -> Service accounts -> Generate new private key (JSON).
 * 2. Di Apps Script Editor: Project Settings -> Script Properties -> Add script property:
 *    - Property: FIREBASE_SERVICE_ACCOUNT
 *    - Value: (paste seluruh isi file JSON service account tersebut)
 */

function base64UrlEncodeBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function base64UrlEncodeString_(str) {
  return base64UrlEncodeBytes_(Utilities.newBlob(str).getBytes());
}

function getFcmAccessToken_() {
  var raw = PropertiesService.getScriptProperties().getProperty('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) return null;

  var sa;
  try {
    sa = JSON.parse(raw);
  } catch (e) {
    Logger.log('Invalid FIREBASE_SERVICE_ACCOUNT JSON: ' + e);
    return null;
  }

  if (!sa.project_id || !sa.client_email || !sa.private_key) {
    Logger.log('FIREBASE_SERVICE_ACCOUNT missing project_id/client_email/private_key');
    return null;
  }

  var cache = CacheService.getScriptCache();
  var cachedToken = cache.get('fcm_oauth_token');
  if (cachedToken) {
    return { projectId: sa.project_id, accessToken: cachedToken };
  }

  var now = Math.floor(Date.now() / 1000);
  var header = base64UrlEncodeString_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  var claim = base64UrlEncodeString_(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  }));

  var signingInput = header + '.' + claim;
  var privateKey = String(sa.private_key).replace(/\\n/g, '\n');
  var signatureBytes = Utilities.computeRsaSha256Signature(signingInput, privateKey);
  var jwt = signingInput + '.' + base64UrlEncodeBytes_(signatureBytes);

  var resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    },
    muteHttpExceptions: true,
  });

  var respCode = resp.getResponseCode();
  var respJson = JSON.parse(resp.getContentText() || '{}');
  if (respCode < 200 || respCode >= 300 || !respJson.access_token) {
    Logger.log('Failed to get FCM OAuth token: ' + resp.getContentText());
    return null;
  }

  cache.put('fcm_oauth_token', respJson.access_token, 3000);
  return { projectId: sa.project_id, accessToken: respJson.access_token };
}

function sendPushNotificationForRecord_(notif) {
  if (!notif) return;
  if (notif.is_read === true || notif.is_read === 'TRUE' || notif.is_read === 'true') return;

  var auth = getFcmAccessToken_();
  if (!auth) return;

  var allTokens = getRecords('push_tokens') || [];
  if (allTokens.length === 0) return;

  var targetUserIds = [];
  if (notif.to_user_id && notif.to_user_id !== 'pimpinan') {
    var rawTo = String(notif.to_user_id);
    if (rawTo.indexOf('[') === 0) {
      try {
        var parsedIds = JSON.parse(rawTo);
        if (Array.isArray(parsedIds)) targetUserIds = parsedIds.map(String);
      } catch (e) {
        targetUserIds = [rawTo];
      }
    } else if (rawTo.indexOf(',') !== -1) {
      targetUserIds = rawTo.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    } else {
      targetUserIds = [rawTo];
    }
  }

  var targetTokens = [];
  var seen = {};
  allTokens.forEach(function(row) {
    if (!row.token) return;
    var matches = false;
    if (notif.to_user_id === 'pimpinan') {
      var roleLower = String(row.role_name || '').toLowerCase();
      var isSuper = row.is_super_admin === true || row.is_super_admin === 'TRUE' || row.is_super_admin === 'true';
      matches = roleLower === 'pimpinan' || isSuper;
    } else {
      matches = targetUserIds.indexOf(String(row.user_id)) !== -1;
    }
    if (matches && !seen[row.token]) {
      seen[row.token] = true;
      targetTokens.push(String(row.token));
    }
  });

  if (targetTokens.length === 0) return;

  var title = notif.type === 'verification_request'
    ? 'Permintaan Verifikasi Baru'
    : 'Update Status Verifikasi';
  var bodyText = String(notif.message || 'Ada pembaruan dokumen di SAPP.');
  var endpoint = 'https://fcm.googleapis.com/v1/projects/' + auth.projectId + '/messages:send';

  targetTokens.forEach(function(deviceToken) {
    var payload = {
      message: {
        token: deviceToken,
        notification: {
          title: title,
          body: bodyText,
        },
        data: {
          type: String(notif.type || ''),
          ref_type: String(notif.ref_type || ''),
          ref_id: String(notif.ref_id || ''),
          ref_number: String(notif.ref_number || ''),
        },
        android: {
          priority: 'high',
          notification: {
            channel_id: 'sapp_verifikasi',
            sound: 'default',
          },
        },
      },
    };

    try {
      var res = UrlFetchApp.fetch(endpoint, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + auth.accessToken,
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });

      var code = res.getResponseCode();
      if (code === 404 || (code === 400 && res.getContentText().indexOf('UNREGISTERED') !== -1)) {
        try { deleteRecord('push_tokens', 'token', deviceToken); } catch (delErr) {}
      }
    } catch (sendErr) {
      Logger.log('FCM send error for token: ' + sendErr);
    }
  });
}
