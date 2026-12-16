import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isStandalone = false;
let isIOS = false;

function detectEnvironment() {
  if (typeof window === 'undefined') return;
  isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const ua = window.navigator.userAgent.toLowerCase();
  isIOS = /iphone|ipad|ipod/.test(ua);
}

function updateInstallUI() {
  const headerBtn = document.getElementById('pwaInstallBtn');
  const settingsBtn = document.getElementById('pwaSettingsInstallBtn');
  const statusBadge = document.getElementById('pwaInstallStatus');

  const canShowPrompt = !isStandalone && (Boolean(deferredPrompt) || isIOS);

  if (headerBtn) {
    headerBtn.style.display = canShowPrompt ? 'inline-flex' : 'none';
  }
  if (settingsBtn) {
    settingsBtn.style.display = canShowPrompt ? 'inline-flex' : 'none';
    settingsBtn.textContent = isIOS && !deferredPrompt ? '📲 Hướng dẫn cài (iOS)' : '📲 Cài đặt ứng dụng';
  }
  if (statusBadge) {
    if (isStandalone) {
      statusBadge.textContent = 'Đã cài đặt (Ứng dụng)';
      statusBadge.className = 'auth-status-pill is-online';
    } else if (deferredPrompt) {
      statusBadge.textContent = 'Sẵn sàng cài đặt';
      statusBadge.className = 'auth-status-pill';
    } else if (isIOS) {
      statusBadge.textContent = 'Hỗ trợ Safari iOS';
      statusBadge.className = 'auth-status-pill';
    } else {
      statusBadge.textContent = 'Đang chạy trên trình duyệt';
      statusBadge.className = 'auth-status-pill';
    }
  }
}

function updateOnlineIndicator() {
  const banner = document.getElementById('pwaOfflineBanner');
  if (!banner) return;
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  banner.style.display = online ? 'none' : 'inline-flex';
}

function openIOSInstallModal() {
  const modal = document.getElementById('pwaIosGuideModal');
  if (modal) modal.classList.add('visible');
}

function closeIOSInstallModal() {
  const modal = document.getElementById('pwaIosGuideModal');
  if (modal) modal.classList.remove('visible');
}

async function triggerPWAInstall() {
  if (isStandalone) return false;
  if (deferredPrompt) {
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      isStandalone = true;
      deferredPrompt = null;
      updateInstallUI();
      return true;
    }
    return false;
  }
  if (isIOS) {
    openIOSInstallModal();
    return true;
  }
  return false;
}

export function initPWAClient() {
  if (typeof window === 'undefined') return;
  detectEnvironment();

  try {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        updateInstallUI();
      },
      onOfflineReady() {
        updateInstallUI();
      },
    });
  } catch {
    // Service worker registration skipped if unsupported
  }

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    updateInstallUI();
  });

  window.addEventListener('appinstalled', () => {
    isStandalone = true;
    deferredPrompt = null;
    updateInstallUI();
  });

  window.addEventListener('online', updateOnlineIndicator);
  window.addEventListener('offline', updateOnlineIndicator);

  const wireButtons = () => {
    const headerBtn = document.getElementById('pwaInstallBtn');
    const settingsBtn = document.getElementById('pwaSettingsInstallBtn');
    const closeIosBtn = document.getElementById('btnClosePwaIosModal');
    const iosOverlay = document.getElementById('pwaIosGuideModal');

    headerBtn?.addEventListener('click', () => void triggerPWAInstall());
    settingsBtn?.addEventListener('click', () => void triggerPWAInstall());
    closeIosBtn?.addEventListener('click', closeIOSInstallModal);
    iosOverlay?.addEventListener('click', (e) => {
      if (e.target === iosOverlay) closeIOSInstallModal();
    });

    updateInstallUI();
    updateOnlineIndicator();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireButtons, { once: true });
  } else {
    wireButtons();
  }
}

initPWAClient();
