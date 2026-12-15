// Installing as an app: service worker, a per-platform install banner,
// photos shared into the app (Android/Windows share sheet) or opened
// with it (desktop "Open with"), and an offline notice.

const $ = (sel) => document.querySelector(sel);
const DISMISS_KEY = "minifig.installDismissed";

const embedded = window.self !== window.top;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /android/i.test(ua);
const isMacSafari = !isIOS && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\/|Firefox/.test(ua);
const isFirefoxDesktop = /Firefox\//.test(ua) && !isAndroid;

if ("serviceWorker" in navigator && !embedded && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
if (standalone) navigator.storage?.persist?.().catch(() => {});

// ---------- install banner ----------
let deferred = null;
const banner = $("#install");
const show = (title, text, withButton) => {
  $("#installTitle").textContent = title;
  $("#installText").textContent = text;
  $("#installGo").hidden = !withButton;
  banner.hidden = false;
};
const dismissed = () => localStorage.getItem(DISMISS_KEY) === "1";

if (!standalone && !embedded && !dismissed()) {
  if (isIOS) {
    show("Add Minifig ID to your Home Screen",
      "In Safari tap Share (the square with an arrow; on newer iOS it's under the ⋯ button), then “Add to Home Screen”. It opens full-screen with the camera ready.", false);
  } else if (isMacSafari) {
    show("Add Minifig ID to your Dock", "In Safari's menu bar choose File › Add to Dock. It opens in its own window like any Mac app.", false);
  } else if (isFirefoxDesktop) {
    show("Install Minifig ID", "Firefox can't install web apps. Open this page in Chrome or Edge (Windows, Mac) or Safari (Mac) to install it.", false);
  } else if (isAndroid) {
    // Chrome will usually fire beforeinstallprompt below; this covers browsers that don't.
    show("Install Minifig ID", "Open your browser menu (⋮) and choose “Install app” or “Add to Home screen”.", false);
  }
}

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e;
  if (!dismissed()) {
    show("Install Minifig ID",
      isAndroid
        ? "Put it on your home screen. You can then share photos straight to it from your gallery or camera."
        : "Install it as an app on this computer. It opens in its own window, and you can open photos with it.",
      true);
  }
  for (const btn of document.querySelectorAll("[data-install]")) btn.hidden = false;
});

async function promptInstall() {
  if (!deferred) return;
  deferred.prompt();
  await deferred.userChoice.catch(() => {});
  deferred = null;
  banner.hidden = true;
  for (const btn of document.querySelectorAll("[data-install]")) btn.hidden = true;
}
$("#installGo").addEventListener("click", promptInstall);
for (const btn of document.querySelectorAll("[data-install]")) btn.addEventListener("click", promptInstall);
$("#installX").addEventListener("click", () => {
  banner.hidden = true;
  localStorage.setItem(DISMISS_KEY, "1");
});
addEventListener("appinstalled", () => {
  banner.hidden = true;
  for (const btn of document.querySelectorAll("[data-install]")) btn.hidden = true;
});

// Highlight the instructions for this device in the "Install the app" help.
const platform = isIOS ? (/iphone/i.test(ua) ? "iphone" : "ipad") : isAndroid ? "android" : /Windows/.test(ua) ? "windows" : /Macintosh/.test(ua) ? "mac" : null;
if (platform) document.querySelector(`[data-platform="${platform}"]`)?.classList.add("this-device");
if (standalone) $("#installedNote").hidden = false;

// ---------- photos coming in from outside ----------
const sendPhoto = (file) => window.dispatchEvent(new CustomEvent("minifig:photo", { detail: file }));

// Shared from another app: the service worker parked it in the cache.
if (new URLSearchParams(location.search).has("shared")) {
  (async () => {
    try {
      const cache = await caches.open("minifig-shared");
      const res = await cache.match("./shared-photo");
      if (res) {
        const blob = await res.blob();
        await cache.delete("./shared-photo");
        sendPhoto(new File([blob], "shared.jpg", { type: blob.type || "image/jpeg" }));
      }
    } catch {
      /* nothing to load */
    }
    history.replaceState(null, "", location.pathname);
  })();
}

// Opened with the app from the desktop (file_handlers).
if ("launchQueue" in window) {
  window.launchQueue.setConsumer(async (params) => {
    const handle = params.files?.[0];
    if (handle) sendPhoto(await handle.getFile());
  });
}

// ---------- offline notice ----------
const offline = $("#offline");
const updateOnline = () => (offline.hidden = navigator.onLine);
addEventListener("online", updateOnline);
addEventListener("offline", updateOnline);
updateOnline();
