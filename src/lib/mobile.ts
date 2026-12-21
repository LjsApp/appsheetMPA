import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Camera, CameraErrorCode, EncodingType } from '@capacitor/camera';
import { PushNotifications, type ActionPerformed, type PushNotificationSchema, type Token } from '@capacitor/push-notifications';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { fetchApi } from '@/services/api';
import type { User } from '@/store/authStore';

const FCM_TOKEN_STORAGE_KEY = 'sapp_fcm_token';

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform();
}

export function getMobilePlatform(): 'android' | 'ios' | 'web' {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

/**
 * Configure native StatusBar and dismiss SplashScreen on Capacitor Android/iOS.
 */
export async function initMobileShell(): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    await StatusBar.setStyle({ style: Style.Light });
    if (getMobilePlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#ffffff' });
    }
  } catch {
    // Ignore on platforms/devices that disallow status bar customization
  }
  try {
    await SplashScreen.hide();
  } catch {
    // Ignore if already hidden
  }
}

/**
 * Compress raster images (JPEG/PNG/WEBP) client-side so camera uploads stay fast on mobile & GAS.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      if (width <= maxDimension && height <= maxDimension && file.size <= 350 * 1024) {
        resolve(file);
        return;
      }

      if (width > maxDimension || height > maxDimension) {
        const scale = maxDimension / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }));
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

/**
 * Read a file as pure base64 (without data URI prefix), compressing images automatically.
 */
export async function prepareUploadPayload(
  file: File,
  compressImages = true
): Promise<{ base64: string; mimeType: string; filename: string }> {
  const processed = compressImages ? await compressImageFile(file) : file;
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(processed);
  });

  return {
    base64,
    mimeType: processed.type || 'application/octet-stream',
    filename: processed.name,
  };
}

/**
 * Capture a photo using Capacitor Camera on native Android/iOS and return a compressed File.
 * Returns null if cancelled.
 */
export async function capturePhotoFromCamera(): Promise<File | null> {
  try {
    const result = await Camera.takePhoto({
      quality: 85,
      targetWidth: 1280,
      targetHeight: 1280,
      correctOrientation: true,
      encodingType: EncodingType.JPEG,
    });

    let blob: Blob | null = null;
    if (result.webPath) {
      const res = await fetch(result.webPath);
      blob = await res.blob();
    } else if (result.thumbnail) {
      const res = await fetch(`data:image/jpeg;base64,${result.thumbnail}`);
      blob = await res.blob();
    }

    if (!blob) return null;
    const rawFile = new File([blob], `foto_${Date.now()}.jpg`, {
      type: blob.type || 'image/jpeg',
      lastModified: Date.now(),
    });
    return await compressImageFile(rawFile);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    const msg = String((err as { message?: string })?.message || '').toLowerCase();
    if (code === CameraErrorCode.TakePhotoCancelled || msg.includes('cancel')) {
      return null;
    }
    throw err;
  }
}

/**
 * Share a document URL/summary via native Share Sheet (Android/iOS) or Web Share API fallback.
 */
export async function shareDocument(options: {
  title: string;
  text?: string;
  url?: string;
}): Promise<boolean> {
  if (isNativeMobile()) {
    try {
      await Share.share({
        title: options.title,
        text: options.text,
        url: options.url,
        dialogTitle: options.title,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share(options);
      return true;
    } catch {
      return false;
    }
  }

  if (options.url && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(options.url);
    return true;
  }

  return false;
}

function getPushRoute(data: Record<string, unknown> | undefined): string {
  const type = String(data?.type || '');
  const refType = String(data?.ref_type || '');
  if (type === 'verification_request') return '/verifikasi';
  if (type === 'verification_result') {
    if (refType === 'po') return '/po';
    if (refType === 'invoice') return '/invoices';
    if (refType === 'internal_letter') return '/internal-letters';
  }
  return '/';
}

async function syncPushTokenWithBackend(token: string, user: User): Promise<void> {
  try {
    localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
    await fetchApi('registerPushToken', 'POST', {
      token,
      user_id: user.id,
      role_name: user.role_name || '',
      is_super_admin: Boolean(user.is_super_admin),
      platform: 'android',
    });
  } catch (err) {
    console.warn('[FCM] Failed to sync push token:', err);
  }
}

export async function unregisterAndroidPushToken(): Promise<void> {
  if (!isNativeMobile() || getMobilePlatform() !== 'android') return;
  const token = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (!token) return;
  try {
    await fetchApi('unregisterPushToken', 'POST', { token });
  } catch {
    // Ignore network failures during logout
  }
}

/**
 * Initialize Firebase Cloud Messaging (FCM) push notifications on native Android.
 * Safe no-op if google-services.json is not yet configured in android/app.
 */
export async function initAndroidPushNotifications(options: {
  user: User;
  onNavigate: (path: string) => void;
  onNotificationReceived?: (title: string, body: string) => void;
}): Promise<() => void> {
  if (!isNativeMobile() || getMobilePlatform() !== 'android') {
    return () => {};
  }

  const handles: PluginListenerHandle[] = [];

  try {
    await PushNotifications.createChannel({
      id: 'sapp_verifikasi',
      name: 'Notifikasi SAPP',
      description: 'Notifikasi verifikasi dan status dokumen SAPP',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
      lights: true,
    });
  } catch {
    // Channel may already exist or not be supported on older Android
  }

  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      options.onNotificationReceived?.(
        'Izin Notifikasi Nonaktif',
        'Aktifkan izin notifikasi di Pengaturan Aplikasi Android agar notifikasi SAPP dapat muncul.'
      );
      return () => {};
    }

    handles.push(
      await PushNotifications.addListener('registration', (tokenData: Token) => {
        if (tokenData?.value) {
          void syncPushTokenWithBackend(tokenData.value, options.user);
        }
      })
    );

    handles.push(
      await PushNotifications.addListener('registrationError', (err) => {
        console.warn('[FCM] Registration skipped/failed:', err?.error || err);
      })
    );

    handles.push(
      await PushNotifications.addListener('pushNotificationReceived', (notification: PushNotificationSchema) => {
        const title = notification.title || 'Notifikasi SAPP';
        const body = notification.body || '';
        options.onNotificationReceived?.(title, body);
      })
    );

    handles.push(
      await PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
        const route = getPushRoute(action.notification?.data as Record<string, unknown> | undefined);
        options.onNavigate(route);
      })
    );

    await PushNotifications.register();

    // If token was already cached from an earlier registration, re-bind to current user
    const cachedToken = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
    if (cachedToken) {
      void syncPushTokenWithBackend(cachedToken, options.user);
    }
  } catch (err) {
    console.warn('[FCM] Push initialization skipped:', err);
  }

  return () => {
    handles.forEach((h) => {
      void h.remove();
    });
  };
}
