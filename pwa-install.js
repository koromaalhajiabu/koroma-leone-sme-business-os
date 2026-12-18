/* Shared install affordance for standalone Koroma Leone Tech learning and parent portals. */
(() => {
  "use strict";
  const standalone = window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js?v=571", {
        scope: "./",
        updateViaCache: "none"
      }).then(registration => registration.update().catch(() => {}))
        .catch(error => console.warn("KLT app service worker registration failed:", error));
    });
  }

  if (standalone || document.getElementById("klt-pwa-install-button")) return;

  const style = document.createElement("style");
  style.textContent = `
    #klt-pwa-install-button {
      position: fixed; z-index: 9999; right: 16px;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      min-height: 46px; padding: 0 18px; border: 1px solid rgba(255,255,255,.2);
      border-radius: 999px; background: #075b35; color: #fff;
      box-shadow: 0 8px 24px rgba(0,0,0,.22);
      font: 700 13px/1 system-ui, sans-serif; cursor: pointer;
    }
    #klt-pwa-install-status {
      position: fixed; z-index: 10000; right: 16px;
      bottom: calc(70px + env(safe-area-inset-bottom, 0px));
      width: min(340px, calc(100vw - 32px)); padding: 12px 14px;
      border: 1px solid #cbded0; border-radius: 12px;
      background: #fff; color: #173b29; box-shadow: 0 8px 24px rgba(0,0,0,.16);
      font: 12px/1.55 system-ui, sans-serif;
    }
    #klt-pwa-install-status[hidden] { display: none; }
    @media (max-width: 480px) {
      #klt-pwa-install-button { right: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); }
      #klt-pwa-install-status { right: 12px; bottom: calc(66px + env(safe-area-inset-bottom, 0px)); }
    }
  `;
  document.head.appendChild(style);

  const button = document.createElement("button");
  button.id = "klt-pwa-install-button";
  button.type = "button";
  button.textContent = isIOS ? "How to install" : "Install app";

  const status = document.createElement("div");
  status.id = "klt-pwa-install-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.hidden = true;

  document.body.append(button, status);
  let deferredPrompt = null;

  const showHelp = () => {
    status.hidden = false;
    status.textContent = isIOS
      ? "To install on iPhone or iPad: open this page in Safari, tap Share, choose Add to Home Screen, then confirm Add."
      : "To install, open this page in your browser's menu and choose Install app. On Chrome for Android, confirm the installation prompt. If only a shortcut option appears, the browser has not offered app installation for this visit.";
  };

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredPrompt = event;
    button.textContent = "Install app";
  });

  button.addEventListener("click", async () => {
    if (!deferredPrompt) {
      showHelp();
      return;
    }
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    button.disabled = true;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === "accepted") {
        status.hidden = false;
        status.textContent = "Installation accepted. Find the app in your app list or on your home screen.";
      } else {
        showHelp();
      }
    } catch (error) {
      console.warn("KLT app installation prompt failed:", error);
      showHelp();
    } finally {
      button.disabled = false;
    }
  });

  window.addEventListener("appinstalled", () => {
    button.textContent = "Installed";
    button.disabled = true;
    status.hidden = false;
    status.textContent = "This app is installed on this device.";
  });
})();
