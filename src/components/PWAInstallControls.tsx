import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="h-9 px-3 border border-[#D6AD55] bg-[#F7F4ED] text-[#101010] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#D6AD55] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#9E7823]" />
        <span className="hidden xl:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="h-9 px-3 border border-[#D6AD55] bg-[#F7F4ED] text-[#101010] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#D6AD55] transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#9E7823]" />
          <span className="hidden xl:inline">Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm bg-white border border-black/15 p-6 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-black/10 pb-2.5">
                <h3 className="font-display text-lg font-semibold text-[#101010]">Install AVENZO LUXE on iOS</h3>
                <button onClick={() => setShowIOSGuide(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[#242424] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong>.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 bg-[#101010] text-white font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-5 left-5 z-50 bg-[#101010] text-[#D6AD55] border border-[#D6AD55] px-4 py-2 text-xs font-medium flex items-center gap-2 shadow-xl">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached storefront assets active.</span>
    </div>
  );
}

interface BrandKitModalProps {
  open: boolean;
  onClose: () => void;
}

function downloadSvg(svgMarkup: string, filename: string) {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const HEADER_WORDMARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96" fill="none">
  <rect width="420" height="96" fill="#101010"/>
  <rect x="16" y="16" width="64" height="64" fill="#101010" stroke="#D6AD55" stroke-width="2"/>
  <path d="M48 28L65 66H58.2L53.8 55.8H42.2L37.8 66H31L48 28ZM44.6 49.8H51.4L48 41.4L44.6 49.8Z" fill="#D6AD55"/>
  <text x="102" y="56" fill="#FFFFFF" font-family="Georgia, serif" font-size="30" font-weight="600" letter-spacing="6">AVENZO LUXE</text>
  <text x="102" y="74" fill="#D6AD55" font-family="Arial, sans-serif" font-size="10" letter-spacing="3">BEYOND LUXURY. BEYOND STYLE.</text>
</svg>`;

const PACKAGING_SEAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" fill="none">
  <rect width="320" height="320" fill="#101010"/>
  <circle cx="160" cy="160" r="136" stroke="#D6AD55" stroke-width="3"/>
  <circle cx="160" cy="160" r="124" stroke="#D6AD55" stroke-width="1" stroke-dasharray="4 4"/>
  <path d="M160 66L210 176H190L177 146H143L130 176H110L160 66ZM150 128H170L160 104L150 128Z" fill="#D6AD55"/>
  <text x="160" y="218" text-anchor="middle" fill="#FFFFFF" font-family="Georgia, serif" font-size="20" letter-spacing="4">AVENZO LUXE</text>
  <text x="160" y="242" text-anchor="middle" fill="#D6AD55" font-family="Arial, sans-serif" font-size="9" letter-spacing="2.5">AUTHENTIC ATELIER SEAL</text>
</svg>`;

export function BrandKitModal({ open, onClose }: BrandKitModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-2xl bg-white border border-black/10 shadow-2xl p-8 my-auto space-y-6">
        <button onClick={onClose} aria-label="Close brand kit" className="absolute right-4 top-4 w-9 h-9 flex items-center justify-center border border-black/10 hover:bg-[#101010] hover:text-white">
          <X className="w-4 h-4" />
        </button>

        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#9E7823]">Identity Assets</p>
          <h2 className="font-display text-2xl font-semibold text-[#101010] mt-1">AVENZO LUXE Brand & Packaging Kit</h2>
          <p className="text-xs text-[#242424]/75 mt-1">Download original monogram vector files and app icons for packaging coffrets, social channels, and mobile builds.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="border border-black/10 p-4 space-y-3 bg-[#F7F4ED]">
            <div className="bg-[#101010] p-4 flex items-center justify-center h-28">
              <img src="/icon.svg" alt="Monogram" className="w-16 h-16" />
            </div>
            <div>
              <p className="font-semibold text-[#101010]">Wordmark & Monogram Banner</p>
              <p className="text-[#242424]/70">Website header & social cover SVG</p>
            </div>
            <button onClick={() => downloadSvg(HEADER_WORDMARK_SVG, 'avenzo-luxe-wordmark.svg')} className="w-full py-2 bg-[#101010] text-white font-medium inline-flex items-center justify-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-[#D6AD55]" /> Download Wordmark SVG
            </button>
          </div>

          <div className="border border-black/10 p-4 space-y-3 bg-[#F7F4ED]">
            <div className="bg-[#101010] p-4 flex items-center justify-center h-28">
              <img src="/pwa-192x192.png" alt="App Icon" className="w-16 h-16 border border-[#D6AD55]" />
            </div>
            <div>
              <p className="font-semibold text-[#101010]">Lacquer Box Packaging Seal</p>
              <p className="text-[#242424]/70">Print-ready foil & social square emblem</p>
            </div>
            <button onClick={() => downloadSvg(PACKAGING_SEAL_SVG, 'avenzo-luxe-packaging-seal.svg')} className="w-full py-2 bg-[#D6AD55] text-[#101010] font-semibold inline-flex items-center justify-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Download Packaging Seal SVG
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-xs border-t border-black/10 pt-4">
          <a href="/pwa-512x512.png" download="avenzo-luxe-app-512.png" className="px-4 py-2 border border-black/15 hover:border-[#101010] inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> App Icon (512px PNG)
          </a>
          <a href="/apple-touch-icon.png" download="avenzo-luxe-ios-180.png" className="px-4 py-2 border border-black/15 hover:border-[#101010] inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> iOS Touch Icon (180px PNG)
          </a>
        </div>
      </div>
    </div>
  );
}
