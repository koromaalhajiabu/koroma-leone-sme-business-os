/* Koroma Leone Tech — local browser video editor.
 * Video files remain on this device. Export uses Canvas captureStream + MediaRecorder.
 */
(function () {
  'use strict';
  if (window.KoromaVideoEditor) return;

  var state = {
    clips: [],
    selectedId: '',
    musicFile: null,
    musicUrl: '',
    boundPanel: null,
    exporting: false,
    recorder: null,
    rafId: 0,
    previewObject: null,
    projectId: '',
    projectName: '',
    projectCreatedAt: '',
    workspaceId: '',
    workspaceName: '',
    loadedWorkspaceId: '',
    dbPromise: null,
    saveTimer: 0,
    saving: false,
    saveAgain: false,
    savePromise: null,
    loadingProject: false,
    musicAssetId: '',
    editingStarted: false,
    brandFile: null,
    brandUrl: '',
    brandImage: null,
    brandAssetId: '',
    coverUrl: '',
    captions: []
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function makeId() {
    return 'kve-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function selectedClip() {
    return state.clips.find(function (clip) { return clip.id === state.selectedId; }) || null;
  }
  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) seconds = 0;
    var mins = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    var tenths = Math.floor((seconds % 1) * 10);
    return mins + ':' + String(secs).padStart(2, '0') + '.' + tenths;
  }
  function status(message, bad) {
    var panel = document.getElementById('kveVideoEditor');
    var el = panel && panel.querySelector('#kveStatus');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', !!bad);
  }
  function setExporting(active) {
    state.exporting = !!active;
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return;
    panel.querySelectorAll('button,input,select').forEach(function (el) {
      if (active) {
        el.dataset.kvePreviousDisabled = el.disabled ? 'yes' : 'no';
        el.disabled = true;
      } else if (el.dataset.kvePreviousDisabled) {
        el.disabled = el.dataset.kvePreviousDisabled === 'yes';
        delete el.dataset.kvePreviousDisabled;
      }
    });
    var progress = panel.querySelector('#kveProgressWrap');
    if (progress) progress.hidden = !active;
    if (!active) updateControls();
  }
  function storageKey() {
    return 'klt-video-project:' + state.workspaceId;
  }
  function setSaveState(message, bad) {
    var panel = document.getElementById('kveVideoEditor');
    var label = panel && panel.querySelector('#kveSaveState');
    if (!label) return;
    label.textContent = message;
    label.classList.toggle('is-error', !!bad);
  }
  function openProjectDb() {
    if (state.dbPromise) return state.dbPromise;
    if (!window.indexedDB) return Promise.reject(new Error('This browser does not support local project storage.'));
    state.dbPromise = new Promise(function (resolve, reject) {
      var request;
      try { request = window.indexedDB.open('koroma-leone-video-projects', 2); }
      catch (error) { state.dbPromise = null; reject(error); return; }
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('versions')) db.createObjectStore('versions', { keyPath: 'id' });
      };
      request.onsuccess = function () {
        var db = request.result;
        db.onversionchange = function () { db.close(); state.dbPromise = null; };
        resolve(db);
      };
      request.onerror = function () { state.dbPromise = null; reject(request.error || new Error('Could not open local video storage.')); };
      request.onblocked = function () { state.dbPromise = null; reject(new Error('Local video storage is busy in another tab. Close duplicate SME Business OS tabs and try again.')); };
    });
    return state.dbPromise;
  }
  function dbRequest(storeName, mode, method, value) {
    return openProjectDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try {
          tx = db.transaction([storeName], mode);
          var store = tx.objectStore(storeName);
          var request = method === 'getAll' ? store.getAll() : method === 'get' ? store.get(value) : method === 'delete' ? store.delete(value) : store.put(value);
          request.onsuccess = function () { resolve(request.result); };
          request.onerror = function () { reject(request.error || new Error('Local project storage request failed.')); };
          tx.onerror = function () { reject(tx.error || new Error('Local project storage transaction failed.')); };
          tx.onabort = function () { reject(tx.error || new Error('Local project storage transaction was cancelled.')); };
        } catch (error) { reject(error); }
      });
    });
  }
  function allProjects() {
    return dbRequest('projects', 'readonly', 'getAll').then(function (rows) {
      return (rows || []).filter(function (row) { return row.workspaceId === state.workspaceId; })
        .sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    });
  }
  function defaultProjectName() {
    return 'Video project ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function ensureProject() {
    if (state.projectId) return;
    state.projectId = makeId();
    state.projectCreatedAt = new Date().toISOString();
    state.projectName = state.projectName || defaultProjectName();
    try { window.localStorage.setItem(storageKey(), state.projectId); } catch (ignore) {}
  }
  function projectSettings() {
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return {};
    function val(id, fallback) { var el = panel.querySelector('#' + id); return el ? el.value : fallback; }
    function checked(id) { var el = panel.querySelector('#' + id); return !!(el && el.checked); }
    return {
      title: val('kveTitle', ''),
      titlePosition: val('kveTitlePosition', 'bottom'),
      titleColor: val('kveTitleColor', '#ffffff'),
      titleSize: Number(val('kveTitleSize', 44)),
      muteOriginal: checked('kveMuteOriginal'),
      originalVolume: Number(val('kveOriginalVolume', 100)),
      musicVolume: Number(val('kveMusicVolume', 25)),
      resolution: val('kveResolution', '720'),
      transition: val('kveTransition', 'none'),
      platformPreset: val('kvePlatformPreset', 'tiktok'),
      aspectRatio: val('kveAspectRatio', '9:16'),
      fitMode: val('kveFitMode', 'blur'),
      watermarkText: val('kveWatermarkText', ''),
      watermarkPosition: val('kveWatermarkPosition', 'bottom-right'),
      watermarkColor: val('kveWatermarkColor', '#ffffff'),
      watermarkOpacity: Number(val('kveWatermarkOpacity', 80)),
      fps: val('kveFps', '30'),
      quality: val('kveQuality', 'standard'), speed: val('kveSpeed', '1'), rotation: val('kveRotation', '0'), mirror: checked('kveMirror'), brightness: val('kveBrightness', '100'), contrast: val('kveContrast', '100'), saturation: val('kveSaturation', '100'), effect: val('kveEffect', 'none'), fadeIn: checked('kveFadeIn'), fadeOut: checked('kveFadeOut'), chromaEnabled: checked('kveChromaEnabled'), chromaTolerance: Number(val('kveChromaTolerance',55)), chromaColor: val('kveChromaColor','#183b68'), chromaKeyColor: val('kveChromaKeyColor','#00ff00')
    };
  }
  function applyProjectSettings(settings) {
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return;
    settings = settings || {};
    var fields = {
      kveTitle: settings.title || '',
      kveTitlePosition: settings.titlePosition || 'bottom',
      kveTitleColor: settings.titleColor || '#ffffff',
      kveTitleSize: settings.titleSize || 44,
      kveOriginalVolume: settings.originalVolume == null ? 100 : settings.originalVolume,
      kveMusicVolume: settings.musicVolume == null ? 25 : settings.musicVolume,
      kveResolution: settings.resolution || '720',
      kveTransition: settings.transition || 'none',
      kvePlatformPreset: settings.platformPreset || 'tiktok',
      kveAspectRatio: settings.aspectRatio || '9:16',
      kveFitMode: settings.fitMode || 'blur',
      kveWatermarkText: settings.watermarkText || '',
      kveWatermarkPosition: settings.watermarkPosition || 'bottom-right',
      kveWatermarkColor: settings.watermarkColor || '#ffffff',
      kveWatermarkOpacity: settings.watermarkOpacity == null ? 80 : settings.watermarkOpacity,
      kveFps: settings.fps || '30',
      kveQuality: settings.quality || 'standard', kveSpeed: settings.speed || '1', kveRotation: settings.rotation || '0', kveBrightness: settings.brightness == null ? 100 : settings.brightness, kveContrast: settings.contrast == null ? 100 : settings.contrast, kveSaturation: settings.saturation == null ? 100 : settings.saturation, kveEffect: settings.effect || 'none', kveChromaTolerance: settings.chromaTolerance == null ? 55 : settings.chromaTolerance, kveChromaColor: settings.chromaColor || '#183b68', kveChromaKeyColor: settings.chromaKeyColor || '#00ff00'
    };
    Object.keys(fields).forEach(function (id) {
      var el = panel.querySelector('#' + id);
      if (el) el.value = fields[id];
    });
    var mute = panel.querySelector('#kveMuteOriginal');
    if (mute) mute.checked = !!settings.muteOriginal; ['kveMirror','kveFadeIn','kveFadeOut','kveChromaEnabled'].forEach(function(id){var el=panel.querySelector('#'+id);if(el)el.checked=!!settings[{kveMirror:'mirror',kveFadeIn:'fadeIn',kveFadeOut:'fadeOut',kveChromaEnabled:'chromaEnabled'}[id]];});
    ['kveTitleSize', 'kveOriginalVolume', 'kveMusicVolume', 'kveWatermarkOpacity', 'kveBrightness', 'kveContrast', 'kveSaturation'].forEach(function (id) {
      var el = panel.querySelector('#' + id);
      var label = panel.querySelector('#' + id + 'Value');
      if (el && label) label.textContent = el.value + (id === 'kveTitleSize' ? ' px' : '%');
    });
  }
  async function saveAssetBlob(file, displayName) {
    try {
      var id = makeId();
      await dbRequest('assets', 'readwrite', 'put', {
        id: id,
        workspaceId: state.workspaceId,
        name: displayName || file.name || 'video asset',
        type: file.type || 'application/octet-stream',
        size: file.size || 0,
        blob: file,
        createdAt: new Date().toISOString()
      });
      return id;
    } catch (error) {
      setSaveState('Could not save source media to this device: ' + (error.message || 'Storage unavailable.'), true);
      return '';
    }
  }
  function scheduleAutosave(delay) {
    if (state.loadingProject || state.exporting || !state.workspaceId) return;
    state.editingStarted = true;
    if (!state.projectId && !state.clips.length) return;
    if (state.saveTimer) window.clearTimeout(state.saveTimer);
    setSaveState('Unsaved changes · saving automatically…');
    state.saveTimer = window.setTimeout(function () {
      state.saveTimer = 0;
      saveProjectNow().catch(function (error) {
        setSaveState('Autosave failed: ' + (error.message || 'Unknown storage error.'), true);
      });
    }, delay == null ? 800 : delay);
  }
  async function saveProjectNow() {
    if (state.saveTimer) { window.clearTimeout(state.saveTimer); state.saveTimer = 0; }
    if (state.savePromise) {
      state.saveAgain = true;
      await state.savePromise;
      if (state.saveAgain) {
        state.saveAgain = false;
        await saveProjectNow();
      }
      return;
    }
    if (!state.workspaceId || (!state.projectId && !state.clips.length)) return;
    ensureProject();
    state.saving = true;
    var now = new Date().toISOString();
    var record = {
      id: state.projectId,
      workspaceId: state.workspaceId,
      workspaceName: state.workspaceName,
      name: String(state.projectName || '').trim().slice(0, 90) || defaultProjectName(),
      createdAt: state.projectCreatedAt || now,
      updatedAt: now,
      selectedId: state.selectedId,
      clips: state.clips.map(function (clip) {
        return { id: clip.id, assetId: clip.assetId || '', name: clip.name, duration: clip.duration, start: clip.start, end: clip.end };
      }),
      musicAssetId: state.musicAssetId || '',
      musicName: state.musicFile ? state.musicFile.name : '',
      brandAssetId: state.brandAssetId || '',
      brandName: state.brandFile ? state.brandFile.name : '',
      captions: state.captions || [],
      settings: projectSettings()
    };
    var operation = (async function () {
      try {
        setSaveState('Saving project on this device…');
        var versionSignature = projectVersionSignature(record);
        await saveProjectVersion(record, versionSignature);
        record.lastVersionSignature = versionSignature;
        await dbRequest('projects', 'readwrite', 'put', record);
        state.projectName = record.name;
        state.projectCreatedAt = record.createdAt;
        try { window.localStorage.setItem('klt-video-project:' + record.workspaceId, record.id); } catch (ignore) {}
        var missingMedia = record.clips.some(function (clip) { return !clip.assetId; }) ||
          (!!state.musicFile && !record.musicAssetId) || (!!state.brandFile && !record.brandAssetId);
        if (missingMedia) setSaveState('Project settings saved, but one or more media files could not be stored on this device. Keep the originals available to re-add them.', true);
        else setSaveState('Saved on this device · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        updateProjectButtons();
        await renderProjectLibrary();
        await cleanupOrphanAssets(record.workspaceId);
      } catch (error) {
        setSaveState('Autosave failed: ' + (error.message || 'Local storage is unavailable.'), true);
        throw error;
      }
    })();
    state.savePromise = operation;
    try {
      await operation;
    } finally {
      state.saving = false;
      state.savePromise = null;
    }
    if (state.saveAgain) {
      state.saveAgain = false;
      await saveProjectNow();
    }
  }
  async function cleanupOrphanAssets(workspaceId) {
    workspaceId = workspaceId || state.workspaceId;
    var projects = (await dbRequest('projects', 'readonly', 'getAll')).filter(function (project) { return project.workspaceId === workspaceId; });
    var referenced = {};
    projects.forEach(function (project) {
      (project.clips || []).forEach(function (clip) { if (clip.assetId) referenced[clip.assetId] = true; });
      if (project.musicAssetId) referenced[project.musicAssetId] = true;
      if (project.brandAssetId) referenced[project.brandAssetId] = true;
    });
    var versions = (await dbRequest('versions', 'readonly', 'getAll')).filter(function (version) { return version.workspaceId === workspaceId; });
    versions.forEach(function (version) {
      var snapshot = version.snapshot || {};
      (snapshot.clips || []).forEach(function (clip) { if (clip.assetId) referenced[clip.assetId] = true; });
      if (snapshot.musicAssetId) referenced[snapshot.musicAssetId] = true;
      if (snapshot.brandAssetId) referenced[snapshot.brandAssetId] = true;
    });
    var assets = await dbRequest('assets', 'readonly', 'getAll');
    for (var i = 0; i < assets.length; i++) {
      var asset = assets[i];
      if (asset.workspaceId === workspaceId && !referenced[asset.id]) {
        await dbRequest('assets', 'readwrite', 'delete', asset.id);
      }
    }
  }
  function projectVersionSignature(record) {
    return JSON.stringify({
      name: record.name,
      clips: record.clips || [],
      musicAssetId: record.musicAssetId || '',
      brandAssetId: record.brandAssetId || '',
      settings: record.settings || {}
    });
  }
  async function saveProjectVersion(record, signature) {
    var existing = await dbRequest('projects', 'readonly', 'get', record.id);
    if (existing && existing.lastVersionSignature === signature) return;
    var version = {
      id: makeId(),
      workspaceId: record.workspaceId,
      projectId: record.id,
      projectName: record.name,
      createdAt: new Date().toISOString(),
      signature: signature,
      snapshot: record
    };
    await dbRequest('versions', 'readwrite', 'put', version);
    var versions = (await dbRequest('versions', 'readonly', 'getAll')).filter(function (item) {
      return item.workspaceId === record.workspaceId && item.projectId === record.id;
    }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    for (var i = 12; i < versions.length; i++) {
      await dbRequest('versions', 'readwrite', 'delete', versions[i].id);
    }
  }
  async function renderProjectVersions() {
    var panel = document.getElementById('kveVideoEditor');
    var list = panel && panel.querySelector('#kveVersionsList');
    if (!list) return;
    if (!state.projectId) {
      list.innerHTML = '<div class="kve-empty-list">Open a saved project to view its version history.</div>';
      return;
    }
    try {
      var versions = (await dbRequest('versions', 'readonly', 'getAll')).filter(function (item) {
        return item.workspaceId === state.workspaceId && item.projectId === state.projectId;
      }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
      if (!panel.isConnected) return;
      if (!versions.length) {
        list.innerHTML = '<div class="kve-empty-list">No earlier versions yet. The first saved project state will appear here.</div>';
        return;
      }
      list.innerHTML = versions.map(function (version, index) {
        var count = version.snapshot && version.snapshot.clips ? version.snapshot.clips.length : 0;
        return '<div class="kve-version-row"><div><b>' + (index === 0 ? 'Latest saved version' : 'Saved version ' + (versions.length - index)) + '</b><small>' + esc(new Date(version.createdAt).toLocaleString()) + ' · ' + count + ' timeline clip(s)</small></div><button type="button" class="kve-mini" data-kve-version-restore="' + esc(version.id) + '">Restore</button></div>';
      }).join('');
    } catch (error) {
      list.innerHTML = '<div class="kve-empty-list">Version history unavailable: ' + esc(error.message || 'Could not read local history.') + '</div>';
    }
  }
  async function restoreProjectVersion(versionId) {
    if (state.projectId && (state.saveTimer || state.savePromise)) await saveProjectNow();
    var version = await dbRequest('versions', 'readonly', 'get', versionId);
    if (!version || version.workspaceId !== state.workspaceId || version.projectId !== state.projectId) {
      throw new Error('That saved version is not available in the current business workspace.');
    }
    if (!window.confirm('Restore this earlier version? The current project will first be saved, and the restored state will become a new version.')) return;
    var project = await dbRequest('projects', 'readonly', 'get', state.projectId);
    var snapshot = Object.assign({}, version.snapshot, {
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      createdAt: project.createdAt,
      updatedAt: new Date().toISOString()
    });
    await restoreProject(snapshot, true);
    await saveProjectNow();
    status('Earlier version restored. The restored state is also saved as a new recovery point.');
  }
  function updateProjectButtons() {
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return;
    var name = panel.querySelector('#kveProjectName');
    if (name && document.activeElement !== name) name.value = state.projectName || '';
    var duplicate = panel.querySelector('[data-kve-library-action="duplicate"]');
    var remove = panel.querySelector('[data-kve-library-action="delete"]');
    var save = panel.querySelector('[data-kve-library-action="save"]');
    if (duplicate) duplicate.disabled = !state.projectId;
    if (remove) remove.disabled = !state.projectId;
    if (save) save.disabled = !state.projectId && !state.clips.length;
  }
  async function renderProjectLibrary() {
    var panel = document.getElementById('kveVideoEditor');
    var list = panel && panel.querySelector('#kveProjectsList');
    if (!list) return;
    try {
      var projects = await allProjects();
      if (!panel.isConnected) return;
      if (!projects.length) {
        list.innerHTML = '<div class="kve-empty-list">No saved projects yet. Add a video clip and your project will be saved automatically.</div>';
      } else {
        list.innerHTML = projects.slice(0, 30).map(function (project) {
          var count = (project.clips || []).length;
          var when = project.updatedAt ? new Date(project.updatedAt).toLocaleString() : 'Saved project';
          return '<article class="kve-project-card ' + (project.id === state.projectId ? 'active' : '') + '">' +
            '<div class="kve-project-info"><b>' + esc(project.name) + '</b><small>' + count + ' timeline clip(s) · ' + esc(when) + '</small></div>' +
            '<button type="button" class="kve-mini kve-project-open" data-kve-project-open="' + esc(project.id) + '">Open</button>' +
            '<button type="button" class="kve-mini" data-kve-project-duplicate="' + esc(project.id) + '" aria-label="Duplicate project">Copy</button>' +
            '<button type="button" class="kve-mini" data-kve-project-delete="' + esc(project.id) + '" aria-label="Delete project">×</button>' +
          '</article>';
        }).join('');
      }
      updateProjectButtons();
      await renderProjectVersions();
    } catch (error) {
      list.innerHTML = '<div class="kve-empty-list">Project library unavailable: ' + esc(error.message || 'Local storage could not be opened.') + '</div>';
      setSaveState('Local project storage is unavailable in this browser.', true);
    }
  }
  function blobAsFile(blob, name, type) {
    var file;
    try {
      file = new File([blob], name || 'video-asset', { type: type || blob.type || 'application/octet-stream' });
    } catch (ignore) {
      file = blob;
      try { Object.defineProperty(file, 'name', { value: name || 'video-asset' }); } catch (ignored) {}
    }
    return file;
  }
  function loadBrandImage(url) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { reject(new Error('The selected logo image could not be opened.')); };
      image.src = url;
    });
  }

  function releaseCurrentMedia() {
    state.clips.forEach(function (clip) { try { URL.revokeObjectURL(clip.url); } catch (ignore) {} });
    state.clips = [];
    state.captions = [];
    if (state.musicUrl) { try { URL.revokeObjectURL(state.musicUrl); } catch (ignore) {} }
    state.musicUrl = '';
    state.musicFile = null;
    state.musicAssetId = '';
    if (state.brandUrl) { try { URL.revokeObjectURL(state.brandUrl); } catch (ignore) {} }
    state.brandUrl = '';
    state.brandFile = null;
    state.brandImage = null;
    state.brandAssetId = '';
    if (state.coverUrl) { try { URL.revokeObjectURL(state.coverUrl); } catch (ignore) {} }
    state.coverUrl = '';
    var panel = document.getElementById('kveVideoEditor');
    var preview = panel && panel.querySelector('#kvePreview');
    if (preview) {
      try { preview.pause(); preview.removeAttribute('src'); preview.load(); } catch (ignore) {}
    }
  }
  async function restoreProject(project, announce) {
    if (!project || project.workspaceId !== state.workspaceId) throw new Error('This project belongs to a different business workspace.');
    state.loadingProject = true;
    try {
      var assets = {};
      var required = (project.clips || []).map(function (clip) { return clip.assetId; }).filter(Boolean);
      if (project.musicAssetId) required.push(project.musicAssetId);
      if (project.brandAssetId) required.push(project.brandAssetId);
      for (var i = 0; i < required.length; i++) {
        if (assets[required[i]]) continue;
        var asset = await dbRequest('assets', 'readonly', 'get', required[i]);
        if (asset && asset.workspaceId === state.workspaceId && asset.blob) assets[required[i]] = asset;
      }
      var restored = [];
      (project.clips || []).forEach(function (clip) {
        var asset = clip.assetId && assets[clip.assetId];
        if (!asset || !asset.blob) return;
        var file = blobAsFile(asset.blob, clip.name || asset.name, asset.type);
        restored.push({
          id: clip.id || makeId(),
          assetId: clip.assetId,
          file: file,
          url: URL.createObjectURL(file),
          name: clip.name || asset.name,
          duration: Number(clip.duration || 0),
          start: Number(clip.start || 0),
          end: Number(clip.end || clip.duration || 0)
        });
      });
      releaseCurrentMedia();
      state.clips = restored;
      state.captions = Array.isArray(project.captions) ? project.captions : [];
      state.selectedId = restored.some(function (clip) { return clip.id === project.selectedId; }) ? project.selectedId : (restored[0] && restored[0].id || '');
      state.projectId = project.id;
      state.projectName = project.name || 'Untitled video project';
      state.projectCreatedAt = project.createdAt || new Date().toISOString();
      state.musicAssetId = project.musicAssetId || '';
      if (project.musicAssetId && assets[project.musicAssetId]) {
        var musicAsset = assets[project.musicAssetId];
        state.musicFile = blobAsFile(musicAsset.blob, project.musicName || musicAsset.name, musicAsset.type);
        state.musicUrl = URL.createObjectURL(state.musicFile);
      }
      if (project.brandAssetId && assets[project.brandAssetId]) {
        var brandAsset = assets[project.brandAssetId];
        state.brandFile = blobAsFile(brandAsset.blob, project.brandName || brandAsset.name, brandAsset.type);
        state.brandAssetId = project.brandAssetId;
        state.brandUrl = URL.createObjectURL(state.brandFile);
        try { state.brandImage = await loadBrandImage(state.brandUrl); } catch (brandLoadError) { state.brandImage = null; }
      }
      applyProjectSettings(project.settings);
      var brandName = document.getElementById('kveBrandLogoName');
      if (brandName) brandName.textContent = state.brandFile ? state.brandFile.name : 'No logo selected';
      if (state.selectedId) setPreviewClip(selectedClip());
      var musicName = document.getElementById('kveMusicName');
      if (musicName) musicName.textContent = state.musicFile ? state.musicFile.name : 'No background music selected';
      updateControls();
      updateProjectButtons();
      try { window.localStorage.setItem(storageKey(), state.projectId); } catch (ignore) {}
      if (project.clips && project.clips.length && restored.length !== project.clips.length) {
        setSaveState('Project opened, but one or more source files are missing from this device.', true);
      } else {
        setSaveState('Project restored from this device.');
      }
      if (announce !== false) status('Project "' + state.projectName + '" reopened. Your timeline and settings have been restored.');
      await renderProjectLibrary();
    } finally {
      state.loadingProject = false;
    }
  }
  async function loadProjectById(id) {
    if (state.projectId && (state.projectId !== id || state.saveTimer || state.savePromise)) await saveProjectNow();
    var project = await dbRequest('projects', 'readonly', 'get', id);
    if (!project) throw new Error('That saved project could not be found on this device.');
    await restoreProject(project, true);
  }
  async function newProject() {
    if (state.clips.length || state.projectId) await saveProjectNow();
    releaseCurrentMedia();
    state.projectId = '';
    state.projectName = '';
    state.projectCreatedAt = '';
    state.selectedId = '';
    var panel = document.getElementById('kveVideoEditor');
    if (panel) {
      applyProjectSettings({});
      var name = panel.querySelector('#kveProjectName');
      if (name) name.value = '';
      var musicName = panel.querySelector('#kveMusicName');
      if (musicName) musicName.textContent = 'No background music selected';
    }
    updateControls();
    updateProjectButtons();
    setSaveState('New project · changes will save automatically when you add clips.');
    await renderProjectLibrary();
  }
  async function duplicateProjectById(id) {
    if (state.projectId && (state.projectId !== id || state.saveTimer || state.savePromise)) await saveProjectNow();
    var source = await dbRequest('projects', 'readonly', 'get', id);
    if (!source || source.workspaceId !== state.workspaceId) throw new Error('The selected project is unavailable in this workspace.');
    var copy = Object.assign({}, source, {
      id: makeId(),
      name: (source.name || 'Video project') + ' copy',
      lastVersionSignature: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    await dbRequest('projects', 'readwrite', 'put', copy);
    await restoreProject(copy, true);
    status('A duplicate project was created. It has its own timeline and shares the saved source files on this device.');
  }
  async function deleteProjectById(id) {
    if (state.projectId && (state.projectId !== id || state.saveTimer || state.savePromise)) await saveProjectNow();
    var project = await dbRequest('projects', 'readonly', 'get', id);
    if (!project || project.workspaceId !== state.workspaceId) return;
    if (!window.confirm('Delete "' + project.name + '" from this device? Original files in your Downloads folder will not be deleted.')) return;
    await dbRequest('projects', 'readwrite', 'delete', id);
    var allVersions = await dbRequest('versions', 'readonly', 'getAll');
    for (var vi = 0; vi < allVersions.length; vi++) {
      if (allVersions[vi].workspaceId === state.workspaceId && allVersions[vi].projectId === id) await dbRequest('versions', 'readwrite', 'delete', allVersions[vi].id);
    }
    if (state.projectId === id) {
      releaseCurrentMedia();
      state.projectId = '';
      state.projectName = '';
      state.projectCreatedAt = '';
      state.selectedId = '';
      try { window.localStorage.removeItem(storageKey()); } catch (ignore) {}
      updateControls();
      updateProjectButtons();
      setSaveState('Project deleted from this device.');
    }
    await cleanupOrphanAssets(state.workspaceId);
    await renderProjectLibrary();
  }
  async function initializeWorkspace() {
    try {
      await openProjectDb();
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (ignore) {}
      }
      await renderProjectLibrary();
      var savedId = '';
      try { savedId = window.localStorage.getItem(storageKey()) || ''; } catch (ignore) {}
      if (savedId) {
        var last = await dbRequest('projects', 'readonly', 'get', savedId);
        if (last && last.workspaceId === state.workspaceId && !state.editingStarted) await restoreProject(last, false);
        else if (!last || last.workspaceId !== state.workspaceId) {
          try { window.localStorage.removeItem(storageKey()); } catch (ignore) {}
        }
      }
      if (!savedId || state.editingStarted) setSaveState('Ready · projects save automatically on this device.');
    } catch (error) {
      setSaveState('Local project storage unavailable: ' + (error.message || 'Your browser may block local storage.'), true);
    }
  }
  function panelMarkup() {
    return '<section class="kps-panel kve-shell" id="kveVideoEditor">' +
      '<div class="kps-panel-head kve-heading"><div><h2>Video Editor</h2><p class="kps-sub">A local, multi-clip editor for short videos, social posts, studio reels and client previews.</p></div><span class="kps-pill">On-device editing</span></div>' +
      '<div class="kve-local-note"><b>Private local processing.</b> Video and music files are not uploaded to Koroma Leone Tech or Supabase. Keep this page open and in the foreground while exporting. Available export formats depend on the browser.</div>' +
      '<section class="kve-project-library"><div class="kve-library-head"><div><b>Video Project Library</b><small id="kveSaveState">Projects save privately on this device.</small></div><div class="kve-library-actions"><button type="button" class="kps-btn soft" data-kve-library-action="new">＋ New project</button><button type="button" class="kps-btn soft" data-kve-library-action="save">Save now</button></div></div>' +
      '<label class="kps-field kve-project-name"><span>Current project name</span><input id="kveProjectName" maxlength="90" placeholder="Untitled video project"></label>' +
      '<div class="kve-project-actions"><button type="button" class="kps-btn soft" data-kve-library-action="duplicate" disabled>Duplicate project</button><button type="button" class="kps-btn soft" data-kve-library-action="delete" disabled>Delete current project</button></div>' +
      '<div class="kve-project-list" id="kveProjectsList"><div class="kve-empty-list">Loading saved projects…</div></div>' +
      '<details class="kve-version-history"><summary>Version history · recover a previous save</summary><div class="kve-version-list" id="kveVersionsList"><div class="kve-empty-list">Open a project to view its saved versions.</div></div></details>' +
    '</section>' +
      '<div class="kve-workspace">' +
        '<div class="kve-preview-column">' +
          '<div class="kve-preview-frame"><video id="kvePreview" controls playsinline preload="metadata"></video><div class="kve-empty-preview" id="kveEmptyPreview"><span>▶</span><b>Your video preview appears here</b><small>Add one or more video clips to begin.</small></div></div>' +
          '<div class="kve-transport"><button type="button" class="kps-btn soft" data-kve-action="play" data-kve-export-control>▶ Play</button><button type="button" class="kps-btn soft" data-kve-action="pause" data-kve-export-control>Ⅱ Pause</button><span id="kveCurrentTime">0:00.0</span><input id="kveSeek" type="range" min="0" max="1" step="0.1" value="0" aria-label="Preview position" disabled><span id="kveClipEnd">0:00.0</span></div>' +
          '<div class="kve-clip-toolbar"><label class="kps-btn primary kve-file-button">＋ Add video clips<input id="kveFiles" type="file" accept="video/*,application/mp4,.mp4,.m4v,.webm,.mov,.ogg,.ogv,.3gp,.3g2" multiple></label><button type="button" class="kps-btn soft" data-kve-action="clear" data-kve-export-control>Clear timeline</button><span class="kve-hint">MP4 · WebM · MOV* · OGG · up to 150 MB per file</span></div>' +
          '<div class="kve-clip-list" id="kveClipList"><div class="kve-empty-list">No clips added. Select Add video clips to start a project.</div></div>' +
          '<section class="kve-timeline"><div class="kve-timeline-head"><b>Multi-track timeline</b><small>Video · Music · Subtitles</small></div><div class="kve-timeline-ruler" id="kveTimelineRuler">00:00</div><div class="kve-timeline-row"><b>VIDEO 1</b><div class="kve-timeline-lane" id="kveVideoLane"></div></div><div class="kve-timeline-row"><b>AUDIO 1</b><div class="kve-timeline-lane" id="kveAudioLane"></div></div><div class="kve-timeline-row"><b>SUBTITLES</b><div class="kve-timeline-lane" id="kveCaptionLane"></div></div></section>' +
        '</div>' +
        '<aside class="kve-controls-column">' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Selected clip</b><span id="kveSelectedName">No clip selected</span></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Trim start (seconds)</span><input id="kveStart" type="number" min="0" step="0.1" value="0" disabled></label><label class="kps-field"><span>Trim end (seconds)</span><input id="kveEnd" type="number" min="0" step="0.1" value="0" disabled></label></div>' +
            '<div class="kve-actions"><button type="button" class="kps-btn soft" data-kve-action="apply-trim" data-kve-export-control disabled>Apply trim</button><button type="button" class="kps-btn soft" data-kve-action="reset-trim" data-kve-export-control disabled>Reset trim</button><button type="button" class="kps-btn soft" data-kve-action="split" data-kve-export-control disabled>Split at playhead</button></div>' +
            '<p class="kve-help">Trim and split affect the timeline only. The original video file is not changed.</p>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Titles and captions</b><small>Applied to the exported video</small></div>' +
            '<label class="kps-field"><span>Overlay text</span><input id="kveTitle" type="text" maxlength="90" placeholder="Add a title or caption"></label>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Position</span><select id="kveTitlePosition"><option value="bottom">Bottom</option><option value="center">Centre</option><option value="top">Top</option></select></label><label class="kps-field"><span>Text colour</span><input id="kveTitleColor" type="color" value="#ffffff"></label></div>' +
            '<label class="kps-field"><span>Text size</span><input id="kveTitleSize" type="range" min="24" max="72" value="44"><small id="kveTitleSizeValue">44 px</small></label>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Subtitle track</b><small>Timed captions · SRT import/export</small></div>' +
            '<label class="kps-field"><span>Caption text</span><textarea id="kveCaptionText" rows="2" maxlength="180"></textarea></label>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Start seconds</span><input id="kveCaptionStart" type="number" min="0" step="0.1" value="0"></label><label class="kps-field"><span>End seconds</span><input id="kveCaptionEnd" type="number" min="0.1" step="0.1" value="3"></label></div>' +
            '<label class="kps-field"><span>Caption colour</span><input id="kveCaptionColor" type="color" value="#ffffff"></label>' +
            '<button type="button" class="kps-btn soft" data-kve-action="add-caption">Add caption</button>' +
            '<div id="kveCaptionList" class="kve-caption-list"></div>' +
            '<div class="kve-actions"><button type="button" class="kps-btn soft" data-kve-action="export-srt">Export SRT</button><label class="kps-btn soft kve-file-button">Import SRT<input id="kveSrtFile" type="file" accept=".srt,text/plain"></label></div>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Professional clip tools</b><small>Speed, orientation, colour correction and effects.</small></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Playback speed</span><select id="kveSpeed"><option value="0.25">0.25× slow motion</option><option value="0.5">0.5× slow</option><option value="0.75">0.75×</option><option value="1" selected>1× normal</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2× fast</option><option value="4">4× time lapse</option></select></label><label class="kps-field"><span>Rotate</span><select id="kveRotation"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label></div>' +
            '<label class="kve-check"><input id="kveMirror" type="checkbox"> Mirror horizontally</label>' +
            '<label class="kps-field"><span>Brightness</span><input id="kveBrightness" type="range" min="50" max="150" value="100"><small id="kveBrightnessValue">100%</small></label>' +
            '<label class="kps-field"><span>Contrast</span><input id="kveContrast" type="range" min="50" max="150" value="100"><small id="kveContrastValue">100%</small></label>' +
            '<label class="kps-field"><span>Saturation</span><input id="kveSaturation" type="range" min="0" max="200" value="100"><small id="kveSaturationValue">100%</small></label>' +
            '<label class="kps-field"><span>Colour effect</span><select id="kveEffect"><option value="none">Original</option><option value="grayscale">Black and white</option><option value="sepia">Sepia</option><option value="vintage">Vintage</option><option value="cool">Cool tone</option><option value="warm">Warm tone</option></select></label>' +
            '<div class="kve-chroma-box"><b>Green-screen / chroma key</b><label class="kve-check"><input id="kveChromaEnabled" type="checkbox"> Replace keyed pixels with a solid colour</label><div class="kve-two-inputs"><label class="kps-field"><span>Key colour</span><input id="kveChromaKeyColor" type="color" value="#00ff00"></label><label class="kps-field"><span>Replacement colour</span><input id="kveChromaColor" type="color" value="#183b68"></label></div><label class="kps-field"><span>Key sensitivity</span><input id="kveChromaTolerance" type="range" min="15" max="130" value="55"><small id="kveChromaToleranceValue">55</small></label><small>Works best with evenly lit green backgrounds. Replaces the selected colour with a solid colour, not another video or image.</small></div>' +
            '<div class="kve-two-inputs"><label class="kve-check"><input id="kveFadeIn" type="checkbox"> Fade in</label><label class="kve-check"><input id="kveFadeOut" type="checkbox"> Fade out</label></div>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Audio mix</b><small>Control source audio and optional music</small></div>' +
            '<label class="kve-check"><input id="kveMuteOriginal" type="checkbox"> Mute original clip audio</label>' +
            '<label class="kps-field"><span>Original audio volume</span><input id="kveOriginalVolume" type="range" min="0" max="100" value="100"><small id="kveOriginalVolumeValue">100%</small></label>' +
            '<label class="kps-field"><span>Background music file</span><input id="kveMusic" type="file" accept="audio/*,video/mp4,application/mp4,.mp3,.m4a,.wav,.ogg,.aac,.mp4"></label>' +
            '<div class="kve-music-name" id="kveMusicName">No background music selected</div>' +
            '<label class="kps-field"><span>Music volume</span><input id="kveMusicVolume" type="range" min="0" max="100" value="25"><small id="kveMusicVolumeValue">25%</small></label>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Social platform and framing</b><small>Choose a destination, then adjust the crop and fit.</small></div>' +
            '<label class="kps-field"><span>Platform preset</span><select id="kvePlatformPreset"><option value="tiktok">TikTok · Reels · Shorts (9:16)</option><option value="youtube">YouTube landscape (16:9)</option><option value="instagram-square">Instagram square (1:1)</option><option value="instagram-portrait">Instagram portrait (4:5)</option><option value="facebook">Facebook landscape (16:9)</option><option value="whatsapp">WhatsApp Status (9:16)</option><option value="custom">Custom framing</option></select></label>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Aspect ratio</span><select id="kveAspectRatio"><option value="9:16">9:16 · Vertical</option><option value="16:9">16:9 · Landscape</option><option value="1:1">1:1 · Square</option><option value="4:5">4:5 · Portrait feed</option><option value="source">Original source ratio</option></select></label><label class="kps-field"><span>Fit video into frame</span><select id="kveFitMode"><option value="blur">Blurred side / background</option><option value="cover">Fill frame · crop edges</option><option value="contain">Fit entire video · bars</option></select></label></div>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Branding and watermark</b><small>Overlay a client logo and brand name on the exported video.</small></div>' +
            '<label class="kps-field"><span>Brand name / watermark text</span><input id="kveWatermarkText" type="text" maxlength="48" placeholder="Business or client name"></label>' +
            '<label class="kps-field"><span>Transparent logo image (PNG, JPG or WebP)</span><input id="kveBrandLogo" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
            '<div class="kve-music-name" id="kveBrandLogoName">No logo selected</div>' +
            '<div class="kve-actions"><button type="button" class="kps-btn soft" data-kve-action="clear-brand" data-kve-export-control>Remove logo</button></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Watermark position</span><select id="kveWatermarkPosition"><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option><option value="top-right">Top right</option><option value="top-left">Top left</option></select></label><label class="kps-field"><span>Watermark colour</span><input id="kveWatermarkColor" type="color" value="#ffffff"></label></div>' +
            '<label class="kps-field"><span>Watermark opacity</span><input id="kveWatermarkOpacity" type="range" min="10" max="100" value="80"><small id="kveWatermarkOpacityValue">80%</small></label>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Video cover thumbnail</b><small>Pause and seek the preview to the frame you want on the cover.</small></div>' +
            '<button type="button" class="kps-btn soft" data-kve-action="thumbnail" data-kve-export-control>Generate and download cover image</button>' +
            '<img id="kveCoverPreview" class="kve-cover-preview" alt="Generated video cover thumbnail" hidden>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Export settings</b><small>Choose output size, frame rate and encoding quality.</small></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Resolution</span><select id="kveResolution"><option value="720">720 · Standard</option><option value="1080">1080 · High resolution</option><option value="480">480 · Smaller file</option></select></label><label class="kps-field"><span>Frame rate</span><select id="kveFps"><option value="24">24 fps · Cinematic</option><option value="30" selected>30 fps · Standard</option><option value="60">60 fps · Smooth motion</option></select></label></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Encoding quality</span><select id="kveQuality"><option value="draft">Smaller file</option><option value="standard" selected>Balanced</option><option value="high">Higher quality · Larger file</option></select></label><label class="kps-field"><span>Clip transition</span><select id="kveTransition"><option value="none">None</option><option value="fade">Fade through black</option></select></label></div>' +
            '<button type="button" class="kps-btn primary kve-export-button" id="kveExport" data-kve-action="export" data-kve-export-control disabled>Render and export video</button>' +
            '<div class="kve-progress-wrap" id="kveProgressWrap" hidden><div class="kve-progress-meta"><span id="kveProgressLabel">Preparing export…</span><span id="kveProgressPercent">0%</span></div><progress id="kveProgress" max="100" value="0"></progress></div>' +
            '<div class="kve-status" id="kveStatus" role="status" aria-live="polite">Add at least one video clip to enable editing and export.</div>' +
          '</section>' +
        '</aside>' +
      '</div>' +
      '<div class="kve-disclaimer">*MOV playback depends on the phone/browser codec support. Most Android browsers export WebM; MP4 export appears only when the browser supports it. Long or high-resolution exports can use substantial memory and battery.</div>' +
    '</section>';
  }

  function addStyles() {
    if (document.getElementById('kve-video-css')) return;
    var style = document.createElement('style');
    style.id = 'kve-video-css';
    style.textContent =
      '.kve-shell{margin-top:16px}.kve-heading{align-items:center}.kve-local-note{border:1px solid #cfe8df;background:#effaf5;color:#185c47;border-radius:12px;padding:11px 13px;font-size:11px;line-height:1.6;margin:0 0 15px}.kve-workspace{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(290px,.85fr);gap:15px;align-items:start}.kve-preview-column,.kve-controls-column{min-width:0}.kve-preview-frame{position:relative;min-height:220px;aspect-ratio:16/9;background:#0b1220;border:1px solid #26364b;border-radius:14px;overflow:hidden;display:grid;place-items:center}.kve-preview-frame video{display:block;width:100%;height:100%;max-height:520px;object-fit:contain;background:#080e19}.kve-empty-preview{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;color:#d5deeb;text-align:center;padding:16px}.kve-empty-preview[hidden]{display:none}.kve-empty-preview span{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:#0e8667;font-size:19px}.kve-empty-preview small{color:#a8b4c5}.kve-transport{display:grid;grid-template-columns:auto auto auto minmax(65px,1fr) auto;align-items:center;gap:8px;margin:10px 0;font-size:10px;color:var(--muted,#728094)}.kve-transport input{width:100%;accent-color:#0b9c72}.kve-clip-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}.kve-file-button{position:relative;overflow:hidden}.kve-file-button input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.kve-hint,.kve-help,.kve-disclaimer{font-size:10px;color:var(--muted,#7b8798);line-height:1.55}.kve-clip-list{display:grid;gap:8px}.kve-empty-list{padding:22px 14px;border:1px dashed var(--line,#d9e1e8);border-radius:12px;text-align:center;color:var(--muted,#78869a);font-size:11px}.kve-clip{display:grid;grid-template-columns:40px minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px;border:1px solid var(--line,#dce4e9);border-radius:12px;background:var(--surface,#fff)}.kve-clip.active{border-color:#0b9a70;box-shadow:0 0 0 2px #0b9a7012}.kve-clip-number{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--surface-2,#eef3f5);font-weight:800;font-size:12px;color:var(--ink,#25354a)}.kve-clip-name{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:800;color:var(--ink,#1e2c40)}.kve-clip-meta{display:block;margin-top:4px;font-size:9px;color:var(--muted,#7b8798)}.kve-clip-actions{display:flex;gap:4px}.kve-mini{border:1px solid var(--line,#dce4e9);background:var(--surface-2,#f5f7f8);color:var(--ink,#25354a);border-radius:7px;padding:6px 8px;font-size:10px;cursor:pointer}.kve-mini:disabled{opacity:.35;cursor:not-allowed}.kve-control-card{border:1px solid var(--line,#e0e6eb);border-radius:13px;padding:12px;margin-bottom:10px;background:var(--surface,#fff)}.kve-card-title{display:flex;flex-direction:column;gap:4px;margin-bottom:11px}.kve-card-title b{font-size:12px;color:var(--ink,#1e2c40)}.kve-card-title span,.kve-card-title small{font-size:10px;color:var(--muted,#7b8798);overflow-wrap:anywhere}.kve-two-inputs{display:grid;grid-template-columns:1fr 1fr;gap:9px}.kve-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}.kve-actions .kps-btn{padding:8px 9px;font-size:10px}.kve-control-card .kps-field{margin-top:9px}.kve-control-card .kps-field input[type=range]{accent-color:#0b9c72;padding:0}.kve-control-card .kps-field input[type=color]{height:38px;padding:4px}.kve-control-card .kps-field small{font-size:9px;color:var(--muted,#7b8798)}.kve-control-card .kps-field input[type=file]{font-size:10px}.kve-check{display:flex;gap:8px;align-items:center;font-size:10px;color:var(--ink,#26364b)}.kve-check input{accent-color:#0b9c72}.kve-music-name{font-size:9px;color:var(--muted,#7b8798);overflow-wrap:anywhere;margin:5px 0}.kve-export-button{width:100%;margin-top:12px;min-height:43px}.kve-progress-wrap{margin-top:12px}.kve-progress-wrap[hidden]{display:none}.kve-progress-meta{display:flex;justify-content:space-between;gap:8px;font-size:10px;color:var(--muted,#728094);margin-bottom:5px}.kve-progress-wrap progress{width:100%;height:9px;accent-color:#0b9c72}.kve-status{margin-top:10px;border-radius:9px;background:var(--surface-2,#f2f5f7);padding:9px 10px;font-size:10px;line-height:1.5;color:var(--muted,#69788d)}.kve-status.is-error{background:#fff0ee;color:#9a3028}.kve-disclaimer{margin-top:12px}.kve-shell [disabled]{opacity:.5}@media(max-width:900px){.kve-workspace{grid-template-columns:1fr}.kve-controls-column{display:grid;grid-template-columns:1fr 1fr;gap:9px}.kve-control-card{margin:0}.kve-control-card:last-child{grid-column:1/-1}}@media(max-width:600px){.kve-controls-column{grid-template-columns:1fr}.kve-control-card:last-child{grid-column:auto}.kve-transport{grid-template-columns:auto auto auto minmax(45px,1fr) auto;gap:5px}.kve-transport .kps-btn{padding:8px;font-size:9px}.kve-clip{grid-template-columns:32px minmax(0,1fr) auto;gap:7px;padding:8px}.kve-clip-number{width:30px;height:30px}.kve-mini{padding:6px}.kve-two-inputs{gap:7px}.kve-heading{align-items:flex-start;flex-direction:column}}';
    style.textContent +=
      '.kve-project-library{border:1px solid var(--line,#dce4e9);border-radius:14px;padding:13px;margin:0 0 15px;background:var(--surface,#fff)}.kve-library-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.kve-library-head>div:first-child{display:flex;flex-direction:column;gap:4px;min-width:0}.kve-library-head b{font-size:12px;color:var(--ink,#1e2c40)}.kve-library-head small{font-size:10px;color:var(--muted,#78869a);line-height:1.4}.kve-library-actions,.kve-project-actions{display:flex;gap:6px;flex-wrap:wrap}.kve-library-actions .kps-btn,.kve-project-actions .kps-btn{font-size:10px;padding:8px 10px}.kve-project-name{margin-top:11px;max-width:480px}.kve-project-name input{font-size:12px}.kve-project-actions{margin-top:8px}.kve-project-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px;max-height:230px;overflow:auto}.kve-project-card{display:flex;justify-content:space-between;align-items:center;gap:9px;min-width:0;border:1px solid var(--line,#dce4e9);border-radius:10px;padding:9px;background:var(--surface-2,#f7f9fa)}.kve-project-card.active{border-color:#0b9a70;background:#edf8f3}.kve-project-info{min-width:0}.kve-project-info b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:var(--ink,#213047)}.kve-project-info small{display:block;margin-top:4px;font-size:9px;line-height:1.35;color:var(--muted,#7b8798)}.kve-project-card .kve-mini{flex-shrink:0}.kve-project-card .kve-project-open{border-color:#0b9a70;background:#e9f7f1;color:#0b7052}.kve-project-actions [disabled],.kve-library-actions [disabled]{opacity:.4}@media(max-width:600px){.kve-library-head{align-items:flex-start;flex-direction:column}.kve-library-actions{width:100%}.kve-library-actions .kps-btn{flex:1}.kve-project-list{grid-template-columns:1fr}.kve-project-card{padding:10px}.kve-project-name{max-width:none}}';
    style.textContent +=
      '.kve-version-history{margin-top:12px;border-top:1px solid var(--line,#dce4e9);padding-top:10px}.kve-version-history summary{cursor:pointer;font-size:10px;font-weight:800;color:var(--muted,#718095)}.kve-version-list{display:grid;gap:7px;margin-top:9px;max-height:190px;overflow:auto}.kve-version-row{display:flex;align-items:center;justify-content:space-between;gap:9px;border:1px solid var(--line,#dce4e9);border-radius:9px;padding:8px 10px;background:var(--surface-2,#f7f9fa)}.kve-version-row b{display:block;font-size:10px;color:var(--ink,#213047)}.kve-version-row small{display:block;margin-top:4px;font-size:9px;color:var(--muted,#7b8798)}.kve-version-row .kve-mini{flex-shrink:0}';
    style.textContent +=
      '.kve-cover-preview{display:block;width:100%;max-height:300px;object-fit:contain;margin-top:10px;border:1px solid var(--line,#dce4e9);border-radius:10px;background:#0b1220}.kve-cover-preview[hidden]{display:none}.kve-control-card .kps-field input[type=file]{max-width:100%}.kve-control-card .kps-field select{max-width:100%}.kve-shell .kve-control-card .kps-field input[type=color]{width:100%}.kve-control-card [data-kve-action="clear-brand"]{font-size:10px;padding:7px 9px}';
    style.textContent += '.kve-timeline{margin-top:14px;padding:12px;border:1px solid var(--line,#dce4e9);border-radius:12px;background:var(--surface,#fff);overflow:hidden}.kve-timeline-head{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;font-size:11px}.kve-timeline-head small{color:var(--muted,#78869a)}.kve-timeline-ruler{font-size:9px;color:var(--muted,#78869a);padding:4px 0 8px;border-bottom:1px dashed var(--line,#dce4e9)}.kve-timeline-row{display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px;align-items:center;margin-top:9px}.kve-timeline-row>b{font-size:9px;color:var(--muted,#78869a)}.kve-timeline-lane{position:relative;display:flex;gap:3px;align-items:center;min-height:30px;overflow:hidden;border-radius:6px;background:var(--surface-2,#f1f4f6);padding:3px}.kve-timeline-block{display:block;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border:0;border-radius:5px;padding:7px 5px;font-size:9px;text-align:left}.kve-timeline-block.video{background:#d8e8ff;color:#153b70}.kve-timeline-block.video.active{outline:2px solid #168a69}.kve-timeline-block.audio{background:#e6dcff;color:#51328a}.kve-timeline-block.caption{position:absolute;background:#d8f2e4;color:#155c3e;min-width:1px}.kve-timeline-empty{font-size:9px;color:var(--muted,#78869a);padding:5px}.kve-chroma-box{padding:10px;border:1px solid var(--line,#dce4e9);border-radius:10px;margin-top:10px}.kve-chroma-box>b{display:block;font-size:11px;margin-bottom:8px}.kve-chroma-box>small{font-size:9px;color:var(--muted,#78869a);line-height:1.5}.kve-chroma-box input[type=color]{width:100%;min-height:34px}.kve-chroma-box input[type=range]{width:100%}';
    /* KVE-MOBILE-LAYOUT-FIX: force a usable single-column editor on phone-sized screens,
       including browsers that report a desktop-width layout viewport. */
    style.textContent += '/* KVE-MOBILE-LAYOUT-FIX */@media(max-width:1100px){.kve-workspace{grid-template-columns:minmax(0,1fr)!important}.kve-preview-column,.kve-controls-column{width:100%;min-width:0}.kve-preview-frame{width:100%;min-height:0;aspect-ratio:16/9;max-height:230px}.kve-preview-frame video{max-height:230px}.kve-controls-column{display:grid;grid-template-columns:minmax(0,1fr)!important;gap:10px;margin-top:12px}.kve-control-card,.kve-control-card:last-child{grid-column:1!important;width:100%;min-width:0}.kve-project-library{width:100%;min-width:0}.kve-clip-toolbar{align-items:stretch}.kve-timeline{max-width:100%;overflow-x:auto}}@media(max-width:600px){.kve-preview-frame{max-height:200px}.kve-preview-frame video{max-height:200px}.kve-transport{grid-template-columns:auto auto minmax(0,1fr);row-gap:8px}.kve-transport #kveCurrentTime{grid-column:1}.kve-transport #kveSeek{grid-column:2/4;grid-row:2}.kve-transport #kveClipEnd{grid-column:3;grid-row:1}.kve-clip-toolbar .kve-hint{flex-basis:100%}.kve-control-card{padding:11px}}';
    document.head.appendChild(style);
  }

  function renderClipList() {
    var panel = document.getElementById('kveVideoEditor');
    var list = panel && panel.querySelector('#kveClipList');
    if (!list) return;
    var timelineMax=state.clips.reduce(function(sum,c){return sum+Math.max(0,c.end-c.start);},0);
    var videoLane=panel.querySelector('#kveVideoLane'),audioLane=panel.querySelector('#kveAudioLane'),captionLane=panel.querySelector('#kveCaptionLane'),ruler=panel.querySelector('#kveTimelineRuler');
    if(ruler)ruler.textContent='00:00 — '+formatTime(timelineMax);
    if(videoLane)videoLane.innerHTML=state.clips.map(function(c,i){var d=Math.max(.1,c.end-c.start),w=timelineMax?Math.max(2,d/timelineMax*100):100;return '<button type="button" class="kve-timeline-block video '+(c.id===state.selectedId?'active':'')+'" style="width:'+w+'%" data-kve-select="'+esc(c.id)+'" title="'+esc(c.name)+'">'+(i+1)+'. '+esc(c.name.slice(0,18))+'</button>';}).join('')||'<span class="kve-timeline-empty">No video clips</span>';
    if(audioLane)audioLane.innerHTML=state.musicFile?'<span class="kve-timeline-block audio" style="width:100%">♫ '+esc(state.musicFile.name)+'</span>':'<span class="kve-timeline-empty">No background music loaded</span>';
    if(captionLane)captionLane.innerHTML=(state.captions||[]).map(function(c){var left=timelineMax?Math.max(0,Math.min(100,c.start/timelineMax*100)):0,w=timelineMax?Math.max(1,Math.min(100-left,(c.end-c.start)/timelineMax*100)):5;return '<span class="kve-timeline-block caption" style="left:'+left+'%;width:'+w+'%" title="'+esc(c.text)+'">'+esc(c.text.slice(0,14))+'</span>';}).join('')||'<span class="kve-timeline-empty">No subtitle cues</span>';
    if (!state.clips.length) list.innerHTML = '<div class="kve-empty-list">No clips added. Select Add video clips to start a project.</div>';
    var cueList=panel.querySelector('#kveCaptionList');
    if(cueList)cueList.innerHTML=(state.captions||[]).length?state.captions.map(function(c){return '<div class="kve-caption-row"><span>'+esc(c.text)+' <small>'+formatTime(c.start)+'–'+formatTime(c.end)+'</small></span><button type="button" class="kve-mini" data-kve-caption-delete="'+esc(c.id)+'">×</button></div>';}).join(''):'<div class="kve-empty-list">No subtitle cues yet.</div>';
    if (!state.clips.length) return;
    list.innerHTML = state.clips.map(function (clip, index) {
      var duration = Math.max(0, clip.end - clip.start);
      return '<article class="kve-clip ' + (clip.id === state.selectedId ? 'active' : '') + '">' +
        '<div class="kve-clip-number">' + (index + 1) + '</div>' +
        '<div><button type="button" class="kve-clip-name" data-kve-select="' + esc(clip.id) + '">' + esc(clip.name) + '</button><small class="kve-clip-meta">' + formatTime(clip.start) + ' – ' + formatTime(clip.end) + ' · ' + formatTime(duration) + '</small></div>' +
        '<div class="kve-clip-actions"><button type="button" class="kve-mini" data-kve-move="-1" data-kve-id="' + esc(clip.id) + '" aria-label="Move clip up" ' + (index === 0 ? 'disabled' : '') + '>↑</button><button type="button" class="kve-mini" data-kve-move="1" data-kve-id="' + esc(clip.id) + '" aria-label="Move clip down" ' + (index === state.clips.length - 1 ? 'disabled' : '') + '>↓</button><button type="button" class="kve-mini" data-kve-remove="' + esc(clip.id) + '" aria-label="Remove clip">×</button></div>' +
        '</article>';
    }).join('');
  }

  function updateControls() {
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return;
    var clip = selectedClip();
    var has = !!clip;
    var name = panel.querySelector('#kveSelectedName');
    if (name) name.textContent = clip ? clip.name : 'No clip selected';
    ['#kveStart', '#kveEnd'].forEach(function (selector) {
      var input = panel.querySelector(selector);
      if (input) {
        input.disabled = !has || state.exporting;
        if (clip) input.value = selector === '#kveStart' ? clip.start.toFixed(1) : clip.end.toFixed(1);
      }
    });
    panel.querySelectorAll('[data-kve-action="apply-trim"],[data-kve-action="reset-trim"],[data-kve-action="split"]').forEach(function (button) {
      button.disabled = !has || state.exporting;
    });
    var exportButton = panel.querySelector('#kveExport');
    if (exportButton) exportButton.disabled = !state.clips.length || state.exporting;
    var end = panel.querySelector('#kveClipEnd');
    var seek = panel.querySelector('#kveSeek');
    if (end) end.textContent = clip ? formatTime(clip.end) : '0:00.0';
    if (seek) {
      seek.disabled = !clip || state.exporting;
      seek.min = clip ? clip.start : 0;
      seek.max = clip ? Math.max(clip.start + 0.1, clip.end) : 1;
      seek.value = clip ? clip.start : 0;
    }
    var empty = panel.querySelector('#kveEmptyPreview');
    if (empty) empty.hidden = has;
    renderClipList();
  }

  function setPreviewClip(clip) {
    var panel = document.getElementById('kveVideoEditor');
    var preview = panel && panel.querySelector('#kvePreview');
    if (!preview) return;
    preview.pause();
    if (!clip) {
      preview.removeAttribute('src');
      preview.load();
      updateControls();
      return;
    }
    preview.src = clip.url;
    preview.load();
    preview.onloadedmetadata = function () {
      try { preview.currentTime = clip.start; } catch (ignore) {}
      var seek = panel.querySelector('#kveSeek');
      if (seek) seek.value = clip.start;
      updateControls();
    };
    preview.onerror = function () {
      var selectedName = String(clip.name || '').toLowerCase();
      status(/\.(mp4|m4v)$/i.test(selectedName) ? 'This MP4 could not be decoded by this browser. Use an MP4 encoded with H.264/AVC video and AAC audio, or choose another supported video.' : 'This video format or codec is not supported by the current browser. Try an H.264 MP4 or WebM file.', true);
    };
    updateControls();
  }

  function selectClip(id) {
    var clip = state.clips.find(function (item) { return item.id === id; });
    if (!clip) return;
    state.selectedId = clip.id;
    setPreviewClip(clip);
    updateControls();
    scheduleAutosave();
  }

  function revokeUnusedUrl(url) {
    if (url && !state.clips.some(function (clip) { return clip.url === url; })) {
      try { URL.revokeObjectURL(url); } catch (ignore) {}
    }
  }

  function isSupportedVideoFile(file) {
    var mime = String(file && file.type || '').toLowerCase().split(';')[0].trim();
    var name = String(file && file.name || '').toLowerCase();
    var knownExtension = /\.(mp4|m4v|webm|mov|ogg|ogv|3gp|3g2)$/i.test(name);
    // Android file providers can return application/mp4 or an empty/octet-stream MIME type.
    return /^video\//.test(mime) || mime === 'application/mp4' ||
      (knownExtension && (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream'));
  }

  function isSupportedAudioFile(file) {
    var mime = String(file && file.type || '').toLowerCase().split(';')[0].trim();
    var name = String(file && file.name || '').toLowerCase();
    var extension = /\.(mp3|m4a|wav|wave|ogg|oga|opus|aac|mp4)$/i.test(name);
    // Android may label audio-only MP4/M4A files as video/mp4, application/mp4 or octet-stream.
    return /^audio\//.test(mime) || mime === 'application/mp4' ||
      (mime === 'video/mp4' && /\.(mp4|m4a)$/i.test(name)) ||
      (extension && (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream'));
  }

  async function addFiles(files) {
    if (state.exporting) return;
    var inputFiles = Array.from(files || []);
    if (!inputFiles.length) return;
    state.editingStarted = true;
    if (state.clips.length + inputFiles.length > 12) throw new Error('A project can contain up to 12 clips. Add the remaining videos after removing a clip.');
    var total = 0;
    var seen = {};
    state.clips.forEach(function (clip) { seen[clip.url] = true; });
    Object.keys(seen).forEach(function (url) {
      var existing = state.clips.find(function (clip) { return clip.url === url; });
      if (existing && existing.file) total += existing.file.size;
    });
    var added = 0;
    for (var i = 0; i < inputFiles.length; i++) {
      var file = inputFiles[i];
      if (file.size > 150 * 1024 * 1024) {
        status(file.name + ' exceeds the 150 MB per-file limit. Choose a smaller file.', true);
        continue;
      }
      if (total + file.size > 400 * 1024 * 1024) {
        status('This project is limited to 400 MB of source video to protect phone memory. Remove a clip or use smaller files.', true);
        break;
      }
      if (!isSupportedVideoFile(file)) {
        status(file.name + ' is not a recognised video file.', true);
        continue;
      }
      var url = URL.createObjectURL(file);
      try {
        var duration = await readDuration(url);
        if (!isFinite(duration) || duration <= 0) throw new Error('The video has no readable duration.');
        var assetId = await saveAssetBlob(file, file.name);
        state.clips.push({ id: makeId(), assetId: assetId, file: file, url: url, name: file.name, duration: duration, start: 0, end: duration });
        total += file.size;
        added++;
      } catch (error) {
        URL.revokeObjectURL(url);
        status('Could not read ' + file.name + ': ' + (error.message || 'unsupported video.'), true);
      }
    }
    if (!state.selectedId && state.clips.length) state.selectedId = state.clips[0].id;
    if (state.selectedId) {
      var selected = selectedClip();
      setPreviewClip(selected);
    }
    updateControls();
    if (added) status(added + ' video clip(s) added. Trim, reorder or split them, then export the sequence.');
    if (added) scheduleAutosave();
  }

  function readDuration(url) {
    return new Promise(function (resolve, reject) {
      var video = document.createElement('video');
      var timeout = window.setTimeout(function () {
        video.removeAttribute('src');
        video.load();
        reject(new Error('Timed out reading video metadata.'));
      }, 20000);
      video.preload = 'metadata';
      video.muted = true;
      video.onloadedmetadata = function () {
        window.clearTimeout(timeout);
        var duration = video.duration;
        video.removeAttribute('src');
        video.load();
        resolve(duration);
      };
      video.onerror = function () {
        window.clearTimeout(timeout);
        reject(new Error('The browser could not decode this video.'));
      };
      video.src = url;
    });
  }

  function applyTrim() {
    var panel = document.getElementById('kveVideoEditor');
    var clip = selectedClip();
    if (!panel || !clip) return;
    var start = Number(panel.querySelector('#kveStart').value);
    var end = Number(panel.querySelector('#kveEnd').value);
    if (!isFinite(start) || !isFinite(end) || start < 0 || end > clip.duration || end <= start + 0.1) {
      throw new Error('Enter a valid trim range. The end must be after the start and within the source video.');
    }
    clip.start = start;
    clip.end = end;
    setPreviewClip(clip);
    updateControls();
    status('Trim applied to the selected timeline clip. The source file remains unchanged.');
    scheduleAutosave();
  }

  function resetTrim() {
    var clip = selectedClip();
    if (!clip) return;
    clip.start = 0;
    clip.end = clip.duration;
    setPreviewClip(clip);
    updateControls();
    status('The selected clip was reset to its full source duration.');
    scheduleAutosave();
  }

  function splitClip() {
    var panel = document.getElementById('kveVideoEditor');
    var clip = selectedClip();
    var preview = panel && panel.querySelector('#kvePreview');
    if (!clip || !preview) return;
    var point = Number(preview.currentTime);
    if (point <= clip.start + 0.1 || point >= clip.end - 0.1) {
      throw new Error('Move the preview playhead inside the selected clip before splitting it.');
    }
    var left = Object.assign({}, clip, { id: makeId(), end: point, name: clip.name + ' · Part 1' });
    var right = Object.assign({}, clip, { id: makeId(), start: point, name: clip.name + ' · Part 2' });
    var index = state.clips.findIndex(function (item) { return item.id === clip.id; });
    state.clips.splice(index, 1, left, right);
    state.selectedId = right.id;
    setPreviewClip(right);
    updateControls();
    status('Clip split at ' + formatTime(point) + '. Both segments remain editable on the timeline.');
    scheduleAutosave();
  }

  function moveClip(id, direction) {
    var index = state.clips.findIndex(function (clip) { return clip.id === id; });
    var next = index + direction;
    if (index < 0 || next < 0 || next >= state.clips.length) return;
    var item = state.clips.splice(index, 1)[0];
    state.clips.splice(next, 0, item);
    renderClipList();
    scheduleAutosave();
  }

  function removeClip(id) {
    var index = state.clips.findIndex(function (clip) { return clip.id === id; });
    if (index < 0) return;
    var removed = state.clips.splice(index, 1)[0];
    revokeUnusedUrl(removed.url);
    if (state.selectedId === id) {
      state.selectedId = state.clips[Math.min(index, state.clips.length - 1)] ? state.clips[Math.min(index, state.clips.length - 1)].id : '';
      setPreviewClip(selectedClip());
    }
    updateControls();
    status('Clip removed from the timeline. Your source file on the device was not deleted.');
    scheduleAutosave();
  }

  function clearTimeline() {
    if (!state.clips.length) return;
    if (!window.confirm('Remove all clips from this video project? Source files on your device will not be deleted.')) return;
    var urls = {};
    state.clips.forEach(function (clip) { urls[clip.url] = true; });
    Object.keys(urls).forEach(function (url) { try { URL.revokeObjectURL(url); } catch (ignore) {} });
    state.clips = [];
    state.selectedId = '';
    var panel = document.getElementById('kveVideoEditor');
    var preview = panel && panel.querySelector('#kvePreview');
    if (preview) {
      preview.pause();
      preview.removeAttribute('src');
      preview.load();
    }
    updateControls();
    status('Timeline cleared. Source files remain on your device.');
    scheduleAutosave();
  }

  function setProgress(percent, label) {
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) return;
    var progress = panel.querySelector('#kveProgress');
    var value = panel.querySelector('#kveProgressPercent');
    var text = panel.querySelector('#kveProgressLabel');
    if (progress) progress.value = percent;
    if (value) value.textContent = Math.round(percent) + '%';
    if (text) text.textContent = label;
  }

  function waitForEvent(target, eventName, errorName) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timeout = window.setTimeout(function () {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('Timed out while preparing the video export.'));
      }, 25000);
      function cleanup() {
        window.clearTimeout(timeout);
        target.removeEventListener(eventName, success);
        target.removeEventListener(errorName || 'error', failure);
      }
      function success() {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      }
      function failure() {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('The browser could not decode one of the selected video or audio files.'));
      }
      target.addEventListener(eventName, success, { once: true });
      target.addEventListener(errorName || 'error', failure, { once: true });
    });
  }

  function outputDimensions(panel, sourceWidth, sourceHeight) {
    var resolution = Number(panel.querySelector('#kveResolution').value || 720);
    var ratioValue = panel.querySelector('#kveAspectRatio').value || '9:16';
    var ratio = sourceWidth / Math.max(1, sourceHeight);
    if (ratioValue !== 'source') {
      var parts = ratioValue.split(':').map(Number);
      if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) ratio = parts[0] / parts[1];
    }
    var width;
    var height;
    if (ratio >= 1) {
      height = resolution;
      width = resolution * ratio;
    } else {
      width = resolution;
      height = resolution / ratio;
    }
    return {
      width: Math.max(2, Math.floor(width / 2) * 2),
      height: Math.max(2, Math.floor(height / 2) * 2)
    };
  }

  function brandingSettings(panel) {
    return {
      fitMode: panel.querySelector('#kveFitMode').value || 'blur',
      image: state.brandImage,
      text: panel.querySelector('#kveWatermarkText').value || '',
      position: panel.querySelector('#kveWatermarkPosition').value || 'bottom-right',
      colour: panel.querySelector('#kveWatermarkColor').value || '#ffffff',
      opacity: Number(panel.querySelector('#kveWatermarkOpacity').value || 80) / 100, brightness: Number(panel.querySelector('#kveBrightness').value || 100), contrast: Number(panel.querySelector('#kveContrast').value || 100), saturation: Number(panel.querySelector('#kveSaturation').value || 100), effect: panel.querySelector('#kveEffect').value || 'none', rotation: Number(panel.querySelector('#kveRotation').value || 0), mirror: panel.querySelector('#kveMirror').checked, fadeIn: panel.querySelector('#kveFadeIn').checked, fadeOut: panel.querySelector('#kveFadeOut').checked, chromaEnabled: panel.querySelector('#kveChromaEnabled').checked, chromaTolerance: Number(panel.querySelector('#kveChromaTolerance').value||55), chromaColor: panel.querySelector('#kveChromaColor').value||'#183b68', chromaKeyColor: panel.querySelector('#kveChromaKeyColor').value||'#00ff00'
    };
  }

  function drawVideoFrame(ctx, canvas, video, title, position, colour, fontSize, fadeAlpha, branding, elapsedGlobal, captionCues) {
    ctx.fillStyle = '#080e19';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    var width = video.videoWidth || canvas.width;
    var height = video.videoHeight || canvas.height;
    var coverScale = Math.max(canvas.width / width, canvas.height / height);
    var coverWidth = width * coverScale;
    var coverHeight = height * coverScale;
    var coverX = (canvas.width - coverWidth) / 2;
    var coverY = (canvas.height - coverHeight) / 2;
    var fitMode = branding && branding.fitMode || 'blur';
    ctx.save();
    var effect=branding&&branding.effect||'none';
    var extra=effect==='grayscale'?' grayscale(1)':effect==='sepia'?' sepia(.85)':effect==='vintage'?' sepia(.35) contrast(1.12) saturate(.8)':effect==='cool'?' hue-rotate(12deg) saturate(1.08)':effect==='warm'?' sepia(.18) saturate(1.18)':'';
    if('filter' in ctx)ctx.filter='brightness('+(branding.brightness||100)+'%) contrast('+(branding.contrast||100)+'%) saturate('+(branding.saturation==null?100:branding.saturation)+'%)'+extra;
    ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate((Number(branding.rotation||0)*Math.PI)/180);if(branding.mirror)ctx.scale(-1,1);ctx.translate(-canvas.width/2,-canvas.height/2);
    if (fitMode === 'cover') {
      ctx.drawImage(video, coverX, coverY, coverWidth, coverHeight);
    } else if (fitMode === 'blur') {
      ctx.save();
      if ('filter' in ctx) ctx.filter = 'blur(' + Math.max(12, Math.round(canvas.width * 0.025)) + 'px)';
      ctx.drawImage(video, coverX - 28, coverY - 28, coverWidth + 56, coverHeight + 56);
      ctx.restore();
      var containScale = Math.min(canvas.width / width, canvas.height / height);
      var containWidth = width * containScale;
      var containHeight = height * containScale;
      ctx.drawImage(video, (canvas.width - containWidth) / 2, (canvas.height - containHeight) / 2, containWidth, containHeight);
    } else {
      var scale = Math.min(canvas.width / width, canvas.height / height);
      var drawWidth = width * scale;
      var drawHeight = height * scale;
      ctx.drawImage(video, (canvas.width - drawWidth) / 2, (canvas.height - drawHeight) / 2, drawWidth, drawHeight);
    }

    ctx.restore();
    if (branding && branding.chromaEnabled) {
      try {
        var frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data;
        var key=branding.chromaKeyColor||'#00ff00',target=branding.chromaColor||'#183b68';
        var kr=parseInt(key.slice(1,3),16),kg=parseInt(key.slice(3,5),16),kb=parseInt(key.slice(5,7),16);
        var tr=parseInt(target.slice(1,3),16),tg=parseInt(target.slice(3,5),16),tb=parseInt(target.slice(5,7),16);
        var tolerance=Number(branding.chromaTolerance||55)*2.2;
        for(var px=0;px<pixels.length;px+=4){var dr=pixels[px]-kr,dg=pixels[px+1]-kg,db=pixels[px+2]-kb;var distance=Math.sqrt(dr*dr+dg*dg+db*db);if(distance<tolerance){var mix=distance/tolerance;pixels[px]=Math.round(tr*(1-mix)+pixels[px]*mix);pixels[px+1]=Math.round(tg*(1-mix)+pixels[px+1]*mix);pixels[px+2]=Math.round(tb*(1-mix)+pixels[px+2]*mix);}}
        ctx.putImageData(frame,0,0);
      } catch(chromaError) {}
    }
    var caption = String(title || '').trim();
    (captionCues || []).forEach(function(cue){
      if ((elapsedGlobal || 0) < Number(cue.start) || (elapsedGlobal || 0) >= Number(cue.end)) return;
      var cueSize=Math.max(22,Math.round(Math.min(canvas.width,canvas.height)*0.045));
      ctx.save();ctx.font='700 '+cueSize+'px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle='rgba(0,0,0,.72)';ctx.fillRect(canvas.width*.05,canvas.height*.72,canvas.width*.9,cueSize*2.2);
      ctx.fillStyle=cue.color||'#ffffff';ctx.fillText(String(cue.text||'').slice(0,90),canvas.width/2,canvas.height*.77,canvas.width*.86);ctx.restore();
    });
    if (caption) {
      var size = Math.max(24, Math.round(fontSize * Math.min(canvas.width, canvas.height) / 720));
      ctx.save();
      ctx.font = '700 ' + size + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.85)';
      ctx.shadowBlur = Math.max(4, size * 0.16);
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = colour || '#ffffff';
      var lines = caption.split(/\r?\n/).slice(0, 3);
      var lineHeight = size * 1.25;
      var y = position === 'top' ? lineHeight : position === 'center' ? canvas.height / 2 : canvas.height - lineHeight * lines.length;
      lines.forEach(function (line, index) {
        var text = line;
        while (ctx.measureText(text).width > canvas.width * 0.88 && text.length > 3) text = text.slice(0, -1);
        ctx.fillText(text, canvas.width / 2, y + index * lineHeight);
      });
      ctx.restore();
    }

    var brandText = String(branding && branding.text || '').trim();
    var logo = branding && branding.image;
    if ((brandText || (logo && logo.complete && logo.naturalWidth)) && branding) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.1, Math.min(1, Number(branding.opacity || 0.8)));
      var pad = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) * 0.035));
      var logoHeight = Math.max(24, Math.round(Math.min(canvas.width, canvas.height) * 0.09));
      var logoWidth = 0;
      var logoDrawHeight = 0;
      if (logo && logo.complete && logo.naturalWidth) {
        var logoScale = Math.min(logoHeight / logo.naturalHeight, (canvas.width * 0.2) / logo.naturalWidth);
        logoWidth = logo.naturalWidth * logoScale;
        logoDrawHeight = logo.naturalHeight * logoScale;
      }
      var brandFont = Math.max(18, Math.round(Math.min(canvas.width, canvas.height) * 0.035));
      ctx.font = '700 ' + brandFont + 'px system-ui, sans-serif';
      var textWidth = brandText ? ctx.measureText(brandText).width : 0;
      var gap = logoWidth && textWidth ? Math.round(pad * 0.45) : 0;
      var totalWidth = logoWidth + gap + textWidth;
      var totalHeight = Math.max(logoDrawHeight, brandText ? brandFont * 1.25 : 0);
      var left = branding.position.indexOf('left') >= 0;
      var top = branding.position.indexOf('top') === 0;
      var x = left ? pad : canvas.width - pad - totalWidth;
      var yBase = top ? pad : canvas.height - pad - totalHeight;
      ctx.shadowColor = 'rgba(0,0,0,.85)';
      ctx.shadowBlur = Math.max(4, brandFont * 0.2);
      ctx.shadowOffsetY = 2;
      if (logoWidth) ctx.drawImage(logo, x, yBase + (totalHeight - logoDrawHeight) / 2, logoWidth, logoDrawHeight);
      if (brandText) {
        ctx.fillStyle = branding.colour || '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(brandText, x + logoWidth + gap, yBase + totalHeight / 2, Math.max(40, canvas.width - x - pad));
      }
      ctx.restore();
    }

    if (fadeAlpha > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0, Math.min(1, fadeAlpha)) + ')';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }

  async function createCoverThumbnail() {
    var panel = document.getElementById('kveVideoEditor');
    var preview = panel && panel.querySelector('#kvePreview');
    if (!preview || !preview.videoWidth || preview.readyState < 2) {
      throw new Error('Load a clip and pause the preview on the frame you want to use as the cover.');
    }
    var dimensions = outputDimensions(panel, preview.videoWidth, preview.videoHeight);
    var canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The browser could not create a cover image.');
    var branding = brandingSettings(panel);
    drawVideoFrame(ctx, canvas, preview,
      panel.querySelector('#kveTitle').value || '',
      panel.querySelector('#kveTitlePosition').value,
      panel.querySelector('#kveTitleColor').value,
      Number(panel.querySelector('#kveTitleSize').value || 44), 0, branding);
    var blob = await new Promise(function (resolve) {
      canvas.toBlob(resolve, 'image/jpeg', 0.92);
    });
    if (!blob) throw new Error('The browser could not generate the cover image.');
    if (state.coverUrl) { try { URL.revokeObjectURL(state.coverUrl); } catch (ignore) {} }
    state.coverUrl = URL.createObjectURL(blob);
    var image = panel.querySelector('#kveCoverPreview');
    if (image) { image.src = state.coverUrl; image.hidden = false; }
    var link = document.createElement('a');
    link.href = state.coverUrl;
    link.download = 'koroma-leone-video-cover-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg';
    document.body.appendChild(link);
    link.click();
    link.remove();
    status('Cover image generated at ' + canvas.width + ' × ' + canvas.height + ' and downloaded as JPG.');
  }

  async function exportVideo() {
    if (state.exporting) return;
    if (!state.clips.length) throw new Error('Add at least one video clip before exporting.');
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      throw new Error('Video export is not supported by this browser. Use the latest Chrome or Edge browser, or try a shorter 720p project.');
    }
    var panel = document.getElementById('kveVideoEditor');
    if (!panel) throw new Error('The Video Editor is not currently open.');
    var candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/webm',
      'video/mp4'
    ];
    var mime = candidates.find(function (type) { return MediaRecorder.isTypeSupported(type); });
    if (!mime) throw new Error('This browser cannot record an editable video format. Preview and clip editing are available, but export is not supported here.');
    var resolution = Number(panel.querySelector('#kveResolution').value || 720);
    var longest = state.clips.reduce(function (value, clip) { return Math.max(value, clip.end - clip.start); }, 0);
    var firstClip = state.clips[0];
    var metaVideo = document.createElement('video');
    metaVideo.preload = 'metadata';
    metaVideo.src = firstClip.url;
    if (metaVideo.readyState < 1) await waitForEvent(metaVideo, 'loadedmetadata');
    var sourceWidth = metaVideo.videoWidth || 1280;
    var sourceHeight = metaVideo.videoHeight || 720;
    var dimensions = outputDimensions(panel, sourceWidth, sourceHeight);
    var fps = Number(panel.querySelector('#kveFps').value || 30);
    var playbackSpeed=Number(panel.querySelector('#kveSpeed').value||1);
    var quality = panel.querySelector('#kveQuality').value || 'standard';
    var canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('The browser could not create a video-rendering canvas.');
    var stream = canvas.captureStream(fps);
    var recorder = null;
    var audioContext = null;
    var audioDestination = null;
    var renderVideo = document.createElement('video');
    var musicElement = null;
    var objectUrls = [];
    var recordedChunks = [];
    var stoppedPromise = null;
    var success = false;
    var fade = panel.querySelector('#kveTransition').value === 'fade' ? 0.45 : 0;
    var title = panel.querySelector('#kveTitle').value || '';
    var titlePosition = panel.querySelector('#kveTitlePosition').value;
    var titleColor = panel.querySelector('#kveTitleColor').value;
    var titleSize = Number(panel.querySelector('#kveTitleSize').value || 44);
    var branding = brandingSettings(panel);
    var muted = panel.querySelector('#kveMuteOriginal').checked;
    var originalVolume = Number(panel.querySelector('#kveOriginalVolume').value || 100) / 100;
    var musicVolume = Number(panel.querySelector('#kveMusicVolume').value || 25) / 100;
    var musicFile = state.musicFile;
    var musicUrl = state.musicUrl;
    setExporting(true);
    setProgress(0, 'Preparing video and audio…');
    status('Rendering locally on this device. Keep this browser tab open and in the foreground.');
    try {
      renderVideo.playsInline = true;
      renderVideo.preload = 'auto';
      renderVideo.muted = false;
      renderVideo.volume = 1;
      var AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        try {
          audioContext = new AudioCtor();
          audioDestination = audioContext.createMediaStreamDestination();
          var sourceNode = audioContext.createMediaElementSource(renderVideo);
          var sourceGain = audioContext.createGain();
          sourceGain.gain.value = muted ? 0 : originalVolume;
          sourceNode.connect(sourceGain);
          sourceGain.connect(audioDestination);
          stream.addTrack(audioDestination.stream.getAudioTracks()[0]);
          if (musicFile && musicUrl) {
            musicElement = document.createElement('audio');
            musicElement.src = musicUrl;
            musicElement.loop = true;
            var musicNode = audioContext.createMediaElementSource(musicElement);
            var musicGain = audioContext.createGain();
            musicGain.gain.value = musicVolume;
            musicNode.connect(musicGain);
            musicGain.connect(audioDestination);
          }
          await audioContext.resume();
        } catch (audioError) {
          if (audioContext) {
            try { await audioContext.close(); } catch (ignore) {}
          }
          audioContext = null;
          audioDestination = null;
          status('Audio mixing is unavailable in this browser. The video will export without audio.', true);
        }
      }
      var baseBitrate = resolution >= 1080 ? 6500000 : resolution >= 720 ? 3500000 : 1800000;
      var qualityFactor = quality === 'high' ? 1.35 : quality === 'draft' ? 0.65 : 1;
      var bitrate = Math.min(10000000, Math.round(baseBitrate * qualityFactor * (fps / 30)));
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
      state.recorder = recorder;
      recorder.ondataavailable = function (event) {
        if (event.data && event.data.size) recordedChunks.push(event.data);
      };
      stoppedPromise = new Promise(function (resolve, reject) {
        recorder.onstop = resolve;
        recorder.onerror = function () { reject(new Error('The browser stopped the video recording unexpectedly.')) };
      });
      recorder.start(1000);
      if (musicElement) {
        try { await musicElement.play(); } catch (ignore) {}
      }
      var totalSeconds = state.clips.reduce(function (sum, clip) { return sum + Math.max(0.1, clip.end - clip.start)/playbackSpeed; }, 0);
      var elapsedBefore = 0;
      for (var clipIndex = 0; clipIndex < state.clips.length; clipIndex++) {
        var clip = state.clips[clipIndex];
        renderVideo.pause();renderVideo.playbackRate=playbackSpeed;
        renderVideo.src = clip.url;
        renderVideo.load();
        if (renderVideo.readyState < 1) await waitForEvent(renderVideo, 'loadedmetadata');
        if (!renderVideo.videoWidth || !renderVideo.videoHeight) throw new Error(/\.(mp4|m4v)$/i.test(clip.name) ? 'The selected MP4 uses a codec this browser cannot decode. Re-export it as H.264/AVC MP4, then add it again.' : 'One of the selected clips has an unsupported video codec.');
        if (Math.abs(renderVideo.currentTime - clip.start) > 0.05) {
          var seekPromise = waitForEvent(renderVideo, 'seeked');
          renderVideo.currentTime = clip.start;
          await seekPromise;
        }
        try { await renderVideo.play(); } catch (playError) {
          throw new Error('The browser could not start playback for ' + clip.name + '. Check that this video is supported.');
        }
        var duration = (clip.end - clip.start)/playbackSpeed;
        await new Promise(function (resolve, reject) {
          var localFrameError = null;
          function frame() {
            try {
              if (renderVideo.error) throw new Error('The browser could not decode ' + clip.name + '.');
              var now = renderVideo.currentTime;
              var elapsed = Math.max(0, now - clip.start)/playbackSpeed;
              var remaining = Math.max(0, clip.end - now)/playbackSpeed;
              var fadeAlpha = 0;
              if (fade && clipIndex > 0 && elapsed < fade) fadeAlpha = Math.max(fadeAlpha, 1 - elapsed / fade);
              if (fade && clipIndex < state.clips.length - 1 && remaining < fade) fadeAlpha = Math.max(fadeAlpha, 1 - remaining / fade);
              if(branding.fadeIn&&elapsed<.6)fadeAlpha=Math.max(fadeAlpha,1-elapsed/.6);
              if(branding.fadeOut&&remaining<.6)fadeAlpha=Math.max(fadeAlpha,1-remaining/.6);
              drawVideoFrame(ctx, canvas, renderVideo, title, titlePosition, titleColor, titleSize, fadeAlpha, branding, elapsedBefore+elapsed, state.captions);
              var percent = Math.min(99, ((elapsedBefore + Math.min(duration, elapsed)) / totalSeconds) * 100);
              setProgress(percent, 'Rendering clip ' + (clipIndex + 1) + ' of ' + state.clips.length + '…');
              if (now >= clip.end - 0.035 || renderVideo.ended) {
                renderVideo.pause();
                drawVideoFrame(ctx, canvas, renderVideo, title, titlePosition, titleColor, titleSize, clipIndex < state.clips.length - 1 && fade ? 1 : 0, branding, elapsedBefore+duration, state.captions);
                resolve();
                return;
              }
              state.rafId = window.requestAnimationFrame(frame);
            } catch (error) {
              localFrameError = error;
              reject(localFrameError);
            }
          }
          state.rafId = window.requestAnimationFrame(frame);
        });
        elapsedBefore += duration;
      }
      renderVideo.pause();
      if (musicElement) musicElement.pause();
      await new Promise(function (resolve) {
        window.setTimeout(function () {
          if (recorder && recorder.state !== 'inactive') recorder.stop();
          resolve();
        }, 300);
      });
      if (stoppedPromise) await stoppedPromise;
      if (!recordedChunks.length) throw new Error('The browser returned an empty video export. Try a shorter clip or lower resolution.');
      var blob = new Blob(recordedChunks, { type: mime });
      if (!blob.size) throw new Error('The exported video file is empty.');
      var ext = mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      var downloadUrl = URL.createObjectURL(blob);
      objectUrls.push(downloadUrl);
      var link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'koroma-leone-video-' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + ext;
      document.body.appendChild(link);
      link.click();
      link.remove();
      success = true;
      setProgress(100, 'Export complete');
      status('Video export completed (' + ext.toUpperCase() + ', ' + Math.round(blob.size / 1024 / 1024 * 10) / 10 + ' MB). Check your Downloads folder.');
      window.setTimeout(function () { objectUrls.forEach(function (url) { try { URL.revokeObjectURL(url); } catch (ignore) {} }); }, 120000);
    } catch (error) {
      status(error.message || 'Video export failed. Try a shorter clip or lower resolution.', true);
      throw error;
    } finally {
      if (state.rafId) window.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
      try { renderVideo.pause(); } catch (ignore) {}
      if (musicElement) {
        try { musicElement.pause(); } catch (ignore) {}
      }
      if (recorder && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch (ignore) {}
      }
      stream.getTracks().forEach(function (track) { try { track.stop(); } catch (ignore) {} });
      if (audioContext) {
        try { await audioContext.close(); } catch (ignore) {}
      }
      state.recorder = null;
      setExporting(false);
      if (!success) setProgress(0, 'Export not completed');
    }
  }

  function parseSrt(raw){
    var blocks=String(raw||'').replace(/\r/g,'').trim().split(/\n\s*\n/),out=[];
    blocks.forEach(function(block){
      var lines=block.split('\n'),idx=lines.findIndex(function(line){return line.indexOf('-->')>=0;});if(idx<0)return;
      function seconds(v){var m=v.trim().replace(',','.').match(/(\d+):(\d+):(\d+(?:\.\d+)?)/);return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3]):NaN;}
      var parts=lines[idx].split('-->'),start=seconds(parts[0]),end=seconds(parts[1]),text=lines.slice(idx+1).join(' ').trim();
      if(text&&isFinite(start)&&isFinite(end)&&end>start)out.push({id:makeId(),text:text,start:start,end:end,color:'#ffffff'});
    });
    if(!out.length)throw new Error('No valid subtitle cues found in this SRT file.');return out;
  }
  function downloadSrt(cues){
    if(!cues||!cues.length){status('There are no subtitle cues to export.',true);return;}
    function stamp(t){var ms=Math.round(t*1000),h=Math.floor(ms/3600000);ms%=3600000;var m=Math.floor(ms/60000);ms%=60000;var sec=Math.floor(ms/1000);ms%=1000;return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')+','+String(ms).padStart(3,'0');}
    var body=cues.map(function(c,i){return (i+1)+'\n'+stamp(c.start)+' --> '+stamp(c.end)+'\n'+c.text;}).join('\n\n');
    var url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='koroma-leone-subtitles.srt';a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);
  }
  function bind(panel) {
    if (panel.dataset.kveBound === 'yes') return;
    panel.dataset.kveBound = 'yes';
    var preview = panel.querySelector('#kvePreview');
    if (preview) {
      preview.addEventListener('timeupdate', function () {
        var clip = selectedClip();
        if (!clip || state.exporting) return;
        var seek = panel.querySelector('#kveSeek');
        var current = panel.querySelector('#kveCurrentTime');
        if (seek) seek.value = preview.currentTime;
        if (current) current.textContent = formatTime(preview.currentTime);
        if (preview.currentTime >= clip.end && !preview.paused) {
          preview.pause();
          try { preview.currentTime = clip.end; } catch (ignore) {}
        }
      });
    }
    panel.addEventListener('change', async function (event) {
      var el = event.target;
      if (!el) return;
      if(el.id==='kveSrtFile'){
        var srtFile=el.files&&el.files[0];
        if(srtFile){try{var imported=parseSrt(await srtFile.text());state.captions=state.captions.concat(imported).sort(function(a,b){return a.start-b.start;});renderClipList();scheduleAutosave();status(imported.length+' subtitle cue(s) imported.');}catch(err){status(err.message||'SRT import failed.',true);}}
        el.value='';return;
      }
      if (el.id === 'kveFiles') {
        try { await addFiles(el.files); } catch (error) { status(error.message, true); }
        el.value = '';
        return;
      }
      if (el.id === 'kveBrandLogo') {
        var logoFile = el.files && el.files[0];
        if (!logoFile) return;
        try {
          if (logoFile.size > 8 * 1024 * 1024) throw new Error('Choose a logo image smaller than 8 MB.');
          if (['image/png','image/jpeg','image/webp'].indexOf(logoFile.type) < 0) throw new Error('Use a PNG, JPG or WebP logo image.');
          var newLogoUrl = URL.createObjectURL(logoFile);
          var decodedLogo;
          try { decodedLogo = await loadBrandImage(newLogoUrl); }
          catch (logoError) { URL.revokeObjectURL(newLogoUrl); throw logoError; }
          if (state.brandUrl) URL.revokeObjectURL(state.brandUrl);
          state.brandFile = logoFile;
          state.brandUrl = newLogoUrl;
          state.brandImage = decodedLogo;
          state.brandAssetId = await saveAssetBlob(logoFile, logoFile.name);
          panel.querySelector('#kveBrandLogoName').textContent = logoFile.name;
          scheduleAutosave(300);
          status('Logo loaded. It will be included in the export and saved with this local project.');
        } catch (logoError) { status(logoError.message || 'The logo could not be loaded.', true); }
        return;
      }
      if (el.id === 'kveMusic') {
        var file = el.files && el.files[0];
        if (!file) return;
        if (!isSupportedAudioFile(file)) {
          status('Choose an MP3, M4A, WAV, OGG, AAC or audio-only MP4 file.', true);
          return;
        }
        if (state.musicUrl) URL.revokeObjectURL(state.musicUrl);
        state.musicFile = file;
        state.musicUrl = URL.createObjectURL(file);
        state.musicAssetId = await saveAssetBlob(file, file.name);
        panel.querySelector('#kveMusicName').textContent = file.name;
        scheduleAutosave();
        status(/\.mp4$/i.test(file.name) ? 'MP4 audio selected. The file must contain a supported audio track (such as AAC) for the browser to mix it during export.' : 'Background music selected. Its mix level can be changed before export.');
        return;
      }
      if (el.id === 'kveOriginalVolume') panel.querySelector('#kveOriginalVolumeValue').textContent = el.value + '%';
      if (el.id === 'kveMusicVolume') panel.querySelector('#kveMusicVolumeValue').textContent = el.value + '%';
      if (el.id === 'kveTitleSize') panel.querySelector('#kveTitleSizeValue').textContent = el.value + ' px';
      if (el.id === 'kveWatermarkOpacity') panel.querySelector('#kveWatermarkOpacityValue').textContent = el.value + '%';
      if (el.id === 'kvePlatformPreset') {
        var presetRatios = { tiktok:'9:16', youtube:'16:9', 'instagram-square':'1:1', 'instagram-portrait':'4:5', facebook:'16:9', whatsapp:'9:16' };
        var presetRatio = panel.querySelector('#kveAspectRatio');
        if (presetRatio && presetRatios[el.value]) presetRatio.value = presetRatios[el.value];
      }
      if (el.id === 'kveAspectRatio') {
        var ratioPreset = panel.querySelector('#kvePlatformPreset');
        if (ratioPreset) ratioPreset.value = 'custom';
      }
      if (el.id === 'kveProjectName') { state.projectName = el.value.trim(); scheduleAutosave(500); }
      if (['kveTitle','kveTitlePosition','kveTitleColor','kveTitleSize','kveMuteOriginal','kveOriginalVolume','kveMusicVolume','kveResolution','kveTransition','kvePlatformPreset','kveAspectRatio','kveFitMode','kveWatermarkText','kveWatermarkPosition','kveWatermarkColor','kveWatermarkOpacity','kveFps','kveQuality','kveSpeed','kveRotation','kveMirror','kveBrightness','kveContrast','kveSaturation','kveEffect','kveFadeIn','kveFadeOut','kveChromaEnabled','kveChromaKeyColor','kveChromaColor','kveChromaTolerance'].indexOf(el.id) >= 0) scheduleAutosave();
    });
    panel.addEventListener('input', function (event) {
      var el = event.target;
      if (el && el.id === 'kveSeek') {
        var previewElement = panel.querySelector('#kvePreview');
        if (previewElement && isFinite(Number(el.value))) {
          try { previewElement.currentTime = Number(el.value); } catch (ignore) {}
        }
        var current = panel.querySelector('#kveCurrentTime');
        if (current) current.textContent = formatTime(Number(el.value));
      }
      if (el && el.id === 'kveOriginalVolume') panel.querySelector('#kveOriginalVolumeValue').textContent = el.value + '%';
      if (el && el.id === 'kveMusicVolume') panel.querySelector('#kveMusicVolumeValue').textContent = el.value + '%';
      if (el && el.id === 'kveTitleSize') panel.querySelector('#kveTitleSizeValue').textContent = el.value + ' px';
      if (el && el.id === 'kveWatermarkOpacity') panel.querySelector('#kveWatermarkOpacityValue').textContent = el.value + '%';
      if (el && el.id === 'kveChromaTolerance') panel.querySelector('#kveChromaToleranceValue').textContent = el.value;
      if (el && ['kveTitle','kveTitlePosition','kveTitleColor','kveTitleSize','kveOriginalVolume','kveMusicVolume','kveWatermarkText','kveWatermarkOpacity','kveBrightness','kveContrast','kveSaturation','kveChromaTolerance','kveChromaColor','kveChromaKeyColor'].indexOf(el.id) >= 0) scheduleAutosave();
    });
    panel.addEventListener('click', async function (event) {
      var addCaption=event.target.closest('[data-kve-action="add-caption"]');
      if(addCaption){
        var captionText=panel.querySelector('#kveCaptionText').value.trim();
        var capStart=Number(panel.querySelector('#kveCaptionStart').value),capEnd=Number(panel.querySelector('#kveCaptionEnd').value);
        if(!captionText||!isFinite(capStart)||!isFinite(capEnd)||capStart<0||capEnd<=capStart){status('Enter caption text and a valid start/end time.',true);return;}
        state.captions.push({id:makeId(),text:captionText,start:capStart,end:capEnd,color:panel.querySelector('#kveCaptionColor').value||'#ffffff'});
        state.captions.sort(function(a,b){return a.start-b.start;});panel.querySelector('#kveCaptionText').value='';renderClipList();scheduleAutosave();status('Caption added to the subtitle track.');return;
      }
      var removeCaption=event.target.closest('[data-kve-caption-delete]');
      if(removeCaption){state.captions=state.captions.filter(function(c){return c.id!==removeCaption.getAttribute('data-kve-caption-delete');});renderClipList();scheduleAutosave();return;}
      var exportSrt=event.target.closest('[data-kve-action="export-srt"]');
      if(exportSrt){downloadSrt(state.captions);return;}
      var libraryAction = event.target.closest('[data-kve-library-action]');
      if (libraryAction) {
        var libraryType = libraryAction.getAttribute('data-kve-library-action');
        try {
          if (libraryType === 'new') await newProject();
          else if (libraryType === 'save') {
            await saveProjectNow();
            status('Video project saved on this device.');
          } else if (libraryType === 'duplicate' && state.projectId) await duplicateProjectById(state.projectId);
          else if (libraryType === 'delete' && state.projectId) await deleteProjectById(state.projectId);
        } catch (error) {
          setSaveState(error.message || 'The project action failed.', true);
        }
        return;
      }
      var openProjectButton = event.target.closest('[data-kve-project-open]');
      if (openProjectButton) {
        try { await loadProjectById(openProjectButton.getAttribute('data-kve-project-open')); }
        catch (error) { setSaveState(error.message || 'Could not open this project.', true); }
        return;
      }
      var duplicateProjectButton = event.target.closest('[data-kve-project-duplicate]');
      if (duplicateProjectButton) {
        try { await duplicateProjectById(duplicateProjectButton.getAttribute('data-kve-project-duplicate')); }
        catch (error) { setSaveState(error.message || 'Could not duplicate this project.', true); }
        return;
      }
      var restoreVersionButton = event.target.closest('[data-kve-version-restore]');
      if (restoreVersionButton) {
        try { await restoreProjectVersion(restoreVersionButton.getAttribute('data-kve-version-restore')); }
        catch (error) { setSaveState(error.message || 'Could not restore this saved version.', true); }
        return;
      }
            var deleteProjectButton = event.target.closest('[data-kve-project-delete]');
      if (deleteProjectButton) {
        try { await deleteProjectById(deleteProjectButton.getAttribute('data-kve-project-delete')); }
        catch (error) { setSaveState(error.message || 'Could not delete this project.', true); }
        return;
      }
      var select = event.target.closest('[data-kve-select]');
      if (select) {
        selectClip(select.getAttribute('data-kve-select'));
        return;
      }
      var move = event.target.closest('[data-kve-move]');
      if (move) {
        moveClip(move.dataset.kveId, Number(move.dataset.kveMove));
        return;
      }
      var remove = event.target.closest('[data-kve-remove]');
      if (remove) {
        removeClip(remove.getAttribute('data-kve-remove'));
        return;
      }
      var action = event.target.closest('[data-kve-action]');
      if (!action) return;
      var type = action.getAttribute('data-kve-action');
      try {
        if (type === 'play') {
          var v = panel.querySelector('#kvePreview');
          if (v && selectedClip()) await v.play();
        } else if (type === 'pause') {
          var p = panel.querySelector('#kvePreview');
          if (p) p.pause();
        } else if (type === 'apply-trim') applyTrim();
        else if (type === 'reset-trim') resetTrim();
        else if (type === 'split') splitClip();
        else if (type === 'clear') clearTimeline();
        else if (type === 'thumbnail') await createCoverThumbnail();
        else if (type === 'clear-brand') {
          if (state.brandUrl) URL.revokeObjectURL(state.brandUrl);
          state.brandUrl = '';
          state.brandFile = null;
          state.brandImage = null;
          state.brandAssetId = '';
          var logoInput = panel.querySelector('#kveBrandLogo');
          var logoName = panel.querySelector('#kveBrandLogoName');
          if (logoInput) logoInput.value = '';
          if (logoName) logoName.textContent = 'No logo selected';
          scheduleAutosave(300);
          status('Logo removed from this project. The watermark text setting is unchanged.');
        } else if (type === 'export') {
          action.disabled = true;
          try { await exportVideo(); } finally { action.disabled = false; }
        }
      } catch (error) {
        status(error.message || 'The requested video edit could not be completed.', true);
      }
    });
    updateControls();
  }

  function render() {
    addStyles();
    return panelMarkup();
  }

  function mount(target, workspace) {
    addStyles();
    var panel = target && target.querySelector('#kveVideoEditor');
    if (!panel) return;
    workspace = workspace || {};
    var nextWorkspaceId = String(workspace.id || '');
    if (nextWorkspaceId && state.workspaceId && nextWorkspaceId !== state.workspaceId) {
      releaseCurrentMedia();
      state.projectId = '';
      state.projectName = '';
      state.projectCreatedAt = '';
      state.selectedId = '';
      state.musicAssetId = '';
      state.loadedWorkspaceId = '';
      state.editingStarted = false;
    }
    state.workspaceId = nextWorkspaceId;
    state.workspaceName = String(workspace.name || '');
    if (state.boundPanel !== panel) {
      state.boundPanel = panel;
      bind(panel);
      if (state.selectedId) setPreviewClip(selectedClip());
      updateControls();
    }
    if (state.workspaceId && state.loadedWorkspaceId !== state.workspaceId) {
      state.loadedWorkspaceId = state.workspaceId;
      initializeWorkspace();
    } else {
      renderProjectLibrary().catch(function (error) { setSaveState(error.message || 'Could not load projects.', true); });
    }
  }

  function unmount() {
    if (!state.boundPanel) return;
    if (state.clips.length || state.projectId) {
      saveProjectNow().catch(function (error) {
        setSaveState(error.message || 'The latest changes could not be saved.', true);
      });
    }
    var preview = state.boundPanel.querySelector('#kvePreview');
    if (preview) {
      try { preview.pause(); preview.removeAttribute('src'); preview.load(); } catch (ignore) {}
    }
    state.boundPanel = null;
  }

  window.KoromaVideoEditor = { render: render, mount: mount, unmount: unmount };
})();
