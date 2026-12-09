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
    previewObject: null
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
  function panelMarkup() {
    return '<section class="kps-panel kve-shell" id="kveVideoEditor">' +
      '<div class="kps-panel-head kve-heading"><div><h2>Video Editor</h2><p class="kps-sub">A local, multi-clip editor for short videos, social posts, studio reels and client previews.</p></div><span class="kps-pill">On-device editing</span></div>' +
      '<div class="kve-local-note"><b>Private local processing.</b> Video and music files are not uploaded to Koroma Leone Tech or Supabase. Keep this page open and in the foreground while exporting. Available export formats depend on the browser.</div>' +
      '<div class="kve-workspace">' +
        '<div class="kve-preview-column">' +
          '<div class="kve-preview-frame"><video id="kvePreview" controls playsinline preload="metadata"></video><div class="kve-empty-preview" id="kveEmptyPreview"><span>▶</span><b>Your video preview appears here</b><small>Add one or more video clips to begin.</small></div></div>' +
          '<div class="kve-transport"><button type="button" class="kps-btn soft" data-kve-action="play" data-kve-export-control>▶ Play</button><button type="button" class="kps-btn soft" data-kve-action="pause" data-kve-export-control>Ⅱ Pause</button><span id="kveCurrentTime">0:00.0</span><input id="kveSeek" type="range" min="0" max="1" step="0.1" value="0" aria-label="Preview position" disabled><span id="kveClipEnd">0:00.0</span></div>' +
          '<div class="kve-clip-toolbar"><label class="kps-btn primary kve-file-button">＋ Add video clips<input id="kveFiles" type="file" accept="video/*,application/mp4,.mp4,.m4v,.webm,.mov,.ogg,.ogv,.3gp,.3g2" multiple></label><button type="button" class="kps-btn soft" data-kve-action="clear" data-kve-export-control>Clear timeline</button><span class="kve-hint">MP4 · WebM · MOV* · OGG · up to 150 MB per file</span></div>' +
          '<div class="kve-clip-list" id="kveClipList"><div class="kve-empty-list">No clips added. Select Add video clips to start a project.</div></div>' +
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
          '<section class="kve-control-card"><div class="kve-card-title"><b>Audio mix</b><small>Control source audio and optional music</small></div>' +
            '<label class="kve-check"><input id="kveMuteOriginal" type="checkbox"> Mute original clip audio</label>' +
            '<label class="kps-field"><span>Original audio volume</span><input id="kveOriginalVolume" type="range" min="0" max="100" value="100"><small id="kveOriginalVolumeValue">100%</small></label>' +
            '<label class="kps-field"><span>Background music file</span><input id="kveMusic" type="file" accept="audio/*,video/mp4,application/mp4,.mp3,.m4a,.wav,.ogg,.aac,.mp4"></label>' +
            '<div class="kve-music-name" id="kveMusicName">No background music selected</div>' +
            '<label class="kps-field"><span>Music volume</span><input id="kveMusicVolume" type="range" min="0" max="100" value="25"><small id="kveMusicVolumeValue">25%</small></label>' +
          '</section>' +
          '<section class="kve-control-card"><div class="kve-card-title"><b>Export settings</b><small>Balanced settings are recommended for phones</small></div>' +
            '<div class="kve-two-inputs"><label class="kps-field"><span>Resolution</span><select id="kveResolution"><option value="720">720p · Recommended</option><option value="1080">1080p · High quality</option><option value="480">480p · Smaller file</option></select></label><label class="kps-field"><span>Clip transition</span><select id="kveTransition"><option value="none">None</option><option value="fade">Fade through black</option></select></label></div>' +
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
    document.head.appendChild(style);
  }

  function renderClipList() {
    var panel = document.getElementById('kveVideoEditor');
    var list = panel && panel.querySelector('#kveClipList');
    if (!list) return;
    if (!state.clips.length) {
      list.innerHTML = '<div class="kve-empty-list">No clips added. Select Add video clips to start a project.</div>';
      return;
    }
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
        state.clips.push({ id: makeId(), file: file, url: url, name: file.name, duration: duration, start: 0, end: duration });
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
  }

  function resetTrim() {
    var clip = selectedClip();
    if (!clip) return;
    clip.start = 0;
    clip.end = clip.duration;
    setPreviewClip(clip);
    updateControls();
    status('The selected clip was reset to its full source duration.');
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
  }

  function moveClip(id, direction) {
    var index = state.clips.findIndex(function (clip) { return clip.id === id; });
    var next = index + direction;
    if (index < 0 || next < 0 || next >= state.clips.length) return;
    var item = state.clips.splice(index, 1)[0];
    state.clips.splice(next, 0, item);
    renderClipList();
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

  function drawVideoFrame(ctx, canvas, video, title, position, colour, fontSize, fadeAlpha) {
    ctx.fillStyle = '#080e19';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    var width = video.videoWidth || canvas.width;
    var height = video.videoHeight || canvas.height;
    var scale = Math.min(canvas.width / width, canvas.height / height);
    var drawWidth = width * scale;
    var drawHeight = height * scale;
    ctx.drawImage(video, (canvas.width - drawWidth) / 2, (canvas.height - drawHeight) / 2, drawWidth, drawHeight);
    var caption = String(title || '').trim();
    if (caption) {
      var size = Math.max(24, Math.round(fontSize * canvas.width / 1280));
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
    if (fadeAlpha > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0, Math.min(1, fadeAlpha)) + ')';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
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
    var scale = Math.min(1, resolution / Math.max(sourceWidth, sourceHeight));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.floor(sourceWidth * scale / 2) * 2);
    canvas.height = Math.max(2, Math.floor(sourceHeight * scale / 2) * 2);
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('The browser could not create a video-rendering canvas.');
    var stream = canvas.captureStream(30);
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
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: resolution >= 1080 ? 6500000 : resolution >= 720 ? 3500000 : 1800000 });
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
      var totalSeconds = state.clips.reduce(function (sum, clip) { return sum + Math.max(0.1, clip.end - clip.start); }, 0);
      var elapsedBefore = 0;
      for (var clipIndex = 0; clipIndex < state.clips.length; clipIndex++) {
        var clip = state.clips[clipIndex];
        renderVideo.pause();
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
        var duration = clip.end - clip.start;
        await new Promise(function (resolve, reject) {
          var localFrameError = null;
          function frame() {
            try {
              if (renderVideo.error) throw new Error('The browser could not decode ' + clip.name + '.');
              var now = renderVideo.currentTime;
              var elapsed = Math.max(0, now - clip.start);
              var remaining = Math.max(0, clip.end - now);
              var fadeAlpha = 0;
              if (fade && clipIndex > 0 && elapsed < fade) fadeAlpha = Math.max(fadeAlpha, 1 - elapsed / fade);
              if (fade && clipIndex < state.clips.length - 1 && remaining < fade) fadeAlpha = Math.max(fadeAlpha, 1 - remaining / fade);
              drawVideoFrame(ctx, canvas, renderVideo, title, titlePosition, titleColor, titleSize, fadeAlpha);
              var percent = Math.min(99, ((elapsedBefore + Math.min(duration, elapsed)) / totalSeconds) * 100);
              setProgress(percent, 'Rendering clip ' + (clipIndex + 1) + ' of ' + state.clips.length + '…');
              if (now >= clip.end - 0.035 || renderVideo.ended) {
                renderVideo.pause();
                drawVideoFrame(ctx, canvas, renderVideo, title, titlePosition, titleColor, titleSize, clipIndex < state.clips.length - 1 && fade ? 1 : 0);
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
      if (el.id === 'kveFiles') {
        try { await addFiles(el.files); } catch (error) { status(error.message, true); }
        el.value = '';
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
        panel.querySelector('#kveMusicName').textContent = file.name;
        status(/\.mp4$/i.test(file.name) ? 'MP4 audio selected. The file must contain a supported audio track (such as AAC) for the browser to mix it during export.' : 'Background music selected. Its mix level can be changed before export.');
        return;
      }
      if (el.id === 'kveOriginalVolume') panel.querySelector('#kveOriginalVolumeValue').textContent = el.value + '%';
      if (el.id === 'kveMusicVolume') panel.querySelector('#kveMusicVolumeValue').textContent = el.value + '%';
      if (el.id === 'kveTitleSize') panel.querySelector('#kveTitleSizeValue').textContent = el.value + ' px';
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
    });
    panel.addEventListener('click', async function (event) {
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
        else if (type === 'export') {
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

  function mount(target) {
    addStyles();
    var panel = target && target.querySelector('#kveVideoEditor');
    if (!panel) return;
    if (state.boundPanel !== panel) {
      state.boundPanel = panel;
      bind(panel);
      if (state.selectedId) setPreviewClip(selectedClip());
      updateControls();
    }
  }

  function unmount() {
    if (!state.boundPanel) return;
    var preview = state.boundPanel.querySelector('#kvePreview');
    if (preview) {
      try { preview.pause(); preview.removeAttribute('src'); preview.load(); } catch (ignore) {}
    }
    state.boundPanel = null;
  }

  window.KoromaVideoEditor = { render: render, mount: mount, unmount: unmount };
})();
