/* User-approved service-worker updates for Koroma Leone Tech apps. */
(() => {
  "use strict";
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

  let registration = null;
  let registrationWatcherBound = false;
  let updatePrompt = null;
  let updateRequested = false;
  let dismissed = false;
  let banner = null;
  let message = null;
  let actionButton = null;
  let laterButton = null;

  function ensureBanner() {
    if (banner) return;
    const style = document.createElement("style");
    style.textContent = `
      #klt-update-banner {
        position:fixed; z-index:10050; left:14px; right:14px;
        bottom:calc(14px + env(safe-area-inset-bottom,0px));
        width:min(620px,calc(100% - 28px)); margin:0 auto;
        display:flex; align-items:center; justify-content:space-between; gap:14px;
        padding:14px 15px; border:1px solid rgba(49,197,139,.34); border-radius:15px;
        background:#0c2534; color:#f2f7f8; box-shadow:0 18px 48px rgba(0,0,0,.34);
        font:12px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;
      }
      #klt-update-banner[hidden]{display:none}
      #klt-update-banner p{margin:0;color:#c8d7de;max-width:360px}
      #klt-update-banner strong{display:block;color:#fff;font-size:13px;margin-bottom:2px}
      #klt-update-actions{display:flex;gap:7px;flex:0 0 auto;flex-wrap:wrap}
      #klt-update-actions button{min-height:38px;padding:8px 11px;border-radius:9px;font:800 11px system-ui;cursor:pointer}
      #klt-update-now{border:0;background:#39c58f;color:#062719}
      #klt-update-later{border:1px solid rgba(255,255,255,.2);background:transparent;color:#edf4f6}
      @media(max-width:560px){
        #klt-update-banner{align-items:flex-start;flex-direction:column}
        #klt-update-actions{width:100%}
        #klt-update-actions button{flex:1}
      }
    `;
    document.head.appendChild(style);

    banner = document.createElement("section");
    banner.id = "klt-update-banner";
    banner.hidden = true;
    banner.setAttribute("role","status");
    banner.setAttribute("aria-live","polite");

    const copy = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "An app update is ready";
    message = document.createElement("p");
    message.textContent = "Save your current work, then apply the update when convenient.";

    const actions = document.createElement("div");
    actions.id = "klt-update-actions";
    actionButton = document.createElement("button");
    actionButton.id = "klt-update-now";
    actionButton.type = "button";
    actionButton.textContent = "Update now";
    laterButton = document.createElement("button");
    laterButton.id = "klt-update-later";
    laterButton.type = "button";
    laterButton.textContent = "Later";

    copy.append(title,message);
    actions.append(actionButton,laterButton);
    banner.append(copy,actions);
    document.body.appendChild(banner);

    actionButton.addEventListener("click", applyUpdate);
    laterButton.addEventListener("click", () => {
      dismissed = true;
      banner.hidden = true;
    });
  }

  function showUpdate(worker) {
    if (dismissed || updateRequested) return;
    ensureBanner();
    updatePrompt = worker || registration?.waiting || null;
    if (!updatePrompt) return;
    banner.hidden = false;
  }

  function skipFirstInstall(worker) {
    if (worker && !navigator.serviceWorker.controller) {
      worker.postMessage({type:"KLT_SKIP_WAITING"});
    }
  }

  async function applyUpdate() {
    if (!updatePrompt) return;
    const confirmed = window.confirm(
      "Apply this update and reload the app now? Save any unfinished work first."
    );
    if (!confirmed) return;
    updateRequested = true;
    actionButton.disabled = true;
    actionButton.textContent = "Updating…";
    updatePrompt.postMessage({type:"KLT_SKIP_WAITING"});
  }

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (updateRequested) window.location.reload();
  });

  async function inspectRegistration() {
    try {
      registration = await navigator.serviceWorker.getRegistration(window.location.href);
      if (!registration) return;
      if (!registrationWatcherBound) {
        registrationWatcherBound = true;
        registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state !== "installed") return;
          if (navigator.serviceWorker.controller) showUpdate(registration.waiting || installing);
          else skipFirstInstall(registration.waiting || installing);
        });
        });
      }
      if (registration.waiting) {
        if (navigator.serviceWorker.controller) showUpdate(registration.waiting);
        else skipFirstInstall(registration.waiting);
      }
      await registration.update().catch(() => {});
      if (registration.waiting) {
        if (navigator.serviceWorker.controller) showUpdate(registration.waiting);
        else skipFirstInstall(registration.waiting);
      }
    } catch (error) {
      console.warn("KLT update check could not complete:",error);
    }
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=570", {
      scope: "./",
      updateViaCache: "none"
    }).then(activeRegistration => {
      registration = activeRegistration;
      inspectRegistration();
    }).catch(error => {
      console.warn("KLT update registration failed:", error);
    });
  }, {once:true});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") inspectRegistration();
  });
  window.setInterval(() => {
    if (document.visibilityState === "visible") inspectRegistration();
  }, 5 * 60 * 1000);
})();
