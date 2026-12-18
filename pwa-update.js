/* Automatic update coordinator for Koroma Leone Tech SME apps.
   Releases activate after the new app shell is installed and cached. */
(() => {
  "use strict";
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

  let registration = null;
  let watcherBound = false;
  let reloadStarted = false;
  let controlledAtStartup = !!navigator.serviceWorker.controller;
  let checking = false;

  function activateWaitingWorker() {
    const worker = registration && registration.waiting;
    if (worker) worker.postMessage({ type: "KLT_SKIP_WAITING" });
  }

  function watchRegistration(reg) {
    if (!reg || watcherBound) return;
    registration = reg;
    watcherBound = true;
    registration.addEventListener("updatefound", () => {
      const installing = registration && registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed") activateWaitingWorker();
      });
    });
    activateWaitingWorker();
  }

  async function checkForRelease() {
    if (checking || document.visibilityState === "hidden" || !navigator.onLine) return;
    checking = true;
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.getRegistration(window.location.href);
        if (!registration) return;
        watcherBound = false;
        watchRegistration(registration);
      }
      await registration.update().catch(() => {});
      activateWaitingWorker();
    } catch (error) {
      console.warn("KLT automatic update check could not complete:", error);
    } finally {
      checking = false;
    }
  }

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (controlledAtStartup && !reloadStarted) {
      reloadStarted = true;
      window.location.reload();
      return;
    }
    controlledAtStartup = true;
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=571", {
      scope: "./",
      updateViaCache: "none"
    }).then(reg => {
      registration = reg;
      watchRegistration(reg);
      checkForRelease();
    }).catch(error => {
      console.warn("KLT update registration failed:", error);
    });
  }, { once: true });

  window.addEventListener("pageshow", checkForRelease);
  window.addEventListener("online", checkForRelease);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForRelease();
  });
  window.setInterval(checkForRelease, 5 * 60 * 1000);

  // The previous "Update now" / "Later" approval banner is intentionally retired.
})();