/* FIELD CUT / browser-local video frame extraction + media bins */
(() => {
  'use strict';
  const $ = (s, root=document) => root.querySelector(s);
  const api = window.FIELD_CUT_API;
  const tr = value => window.FIELD_CUT_I18N?.t?.(value) ?? value;
  if (!api) { console.error('FIELD CUT API unavailable'); return; }
  const imageExt = /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp|tiff?)$/i;
  const videoExt = /\.(mp4|mov|m4v|webm|mkv|avi|mpg|mpeg|3gp|mts|m2ts)$/i;
  const panel = $('#videoExtractPanel');
  const mediaPanel = $('#mediaPanel');
  const binList = $('#binList');
  let videoQueue = [];
  let running = false;
  let cancel = false;
  let dragDepth = 0;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function tc(seconds) {
    const ms = Math.max(0, Math.round(seconds * 1000));
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return [h,m,s].map(v => String(v).padStart(2,'0')).join(':') + '.' + String(ms % 1000).padStart(3,'0');
  }
  function frameFilename(name, n, seconds) {
    const stem = String(name || 'VIDEO').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);
    return stem + '_FC_' + String(n).padStart(4,'0') + '_' + tc(seconds).replace(/[:.]/g,'-') + '.jpg';
  }
  function stableFrameId(file,seconds) {
    const sourcePath = file.relativePath || file.webkitRelativePath || file.name;
    const value = [sourcePath,file.size || 0,file.lastModified || 0,tc(seconds)].join('::');
    let first = 0x811c9dc5, second = 0x9e3779b9;
    for (let i=0;i<value.length;i++) {
      const code = value.charCodeAt(i);
      first = Math.imul(first ^ code,0x01000193);
      second = Math.imul(second ^ code,0x85ebca6b);
    }
    return 'fc-video-' + (first >>> 0).toString(16).padStart(8,'0') + (second >>> 0).toString(16).padStart(8,'0');
  }
  function status(text) { $('#extractStatus').textContent = text; }
  function progress(value) { $('#extractProgressBar').style.width = Math.max(0, Math.min(100, value)) + '%'; }
  function updateInterval() { $('#frameIntervalValue').textContent = Number($('#frameInterval').value || 5) + ' SEC'; }

  async function handleFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const images = files.filter(f => imageExt.test(f.name) || (f.type && f.type.startsWith('image/')));
    const imageSet = new Set(images);
    const videos = files.filter(f => !imageSet.has(f) && ((f.type && f.type.startsWith('video/')) || videoExt.test(f.name)));
    if (images.length) await api.importImages(images);
    if (videos.length) {
      videoQueue.push(...videos);
      $('#videoQueueInfo').textContent = 'В очереди: ' + videoQueue.length + ' видео. Интервал — 4–35 секунд; первый и последний кадры сохраняются всегда.';
      panel.classList.remove('hidden');
      panel.classList.remove('is-visible');
      requestAnimationFrame(() => panel.classList.add('is-visible'));
      $('#extractFramesBtn').disabled = false;
      status('Видео остаются на устройстве. Нажми «Извлечь кадры».');
      progress(0);
    }
    const skipped = files.length - images.length - videos.length;
    if (!images.length && !videos.length) api.toast('Поддерживаемые фото или видео не найдены.');
    if (skipped) status('Пропущено неподдерживаемых файлов: ' + skipped);
  }

  function waitVideo(video, url) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Тайм-аут чтения видео. Проверь формат и кодек.')), 30000);
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('loadeddata', onData);
        video.removeEventListener('error', onError);
      };
      const finish = error => {
        if (settled) return;
        settled = true;
        cleanup();
        error ? reject(error) : resolve();
      };
      const onMeta = () => {
        if (!Number.isFinite(video.duration) || video.duration <= 0) finish(new Error('Не удалось определить длительность видео.'));
      };
      const onData = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) finish();
      };
      const onError = () => finish(new Error('Браузер не смог декодировать файл. Попробуй MP4/H.264.'));
      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('loadeddata', onData);
      video.addEventListener('error', onError);
      video.src = url;
      video.load();
    });
  }

  function seek(video, seconds) {
    if (Math.abs(video.currentTime - seconds) < 0.02 && video.readyState >= 2) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Тайм-аут перемотки.')), 15000);
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeek);
        video.removeEventListener('error', onError);
      };
      const finish = error => {
        if (settled) return;
        settled = true;
        cleanup();
        error ? reject(error) : resolve();
      };
      const onSeek = () => finish();
      const onError = () => finish(new Error('Ошибка декодирования при перемотке.'));
      video.addEventListener('seeked', onSeek);
      video.addEventListener('error', onError);
      try { video.currentTime = seconds; } catch (error) { finish(error); }
    });
  }

  function canvasBlob(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Не удалось создать JPEG-кадр.')), 'image/jpeg', 0.86);
      } catch (error) { reject(error); }
    });
  }

  async function saveFrame(video, file, seconds, number, folderId, interval) {
    const scale = Math.min(1, 1600 / video.videoWidth);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {alpha:false});
    if (!ctx) throw new Error('Canvas недоступен в этом браузере.');
    ctx.drawImage(video, 0, 0, width, height);
    const blob = await canvasBlob(canvas);
    const sourcePath = file.relativePath || file.webkitRelativePath || file.name;
    const filename = frameFilename(file.name, number, seconds);
    const id = stableFrameId(file,seconds);
    await api.addGeneratedMedia({
      id, filename, originalFilename: filename,
      relativePath: sourcePath + '::' + tc(seconds),
      camera: '', video: file.name, sourceVideo: sourcePath, timecode: tc(seconds),
      width, height, size: blob.size, type: 'image/jpeg', folderId,
      generatedFromVideo: true, sourceDuration: video.duration, extractionInterval: interval
    }, blob);
  }

  async function extractFile(file, interval, folderId, fileIndex, fileCount, stats) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    try {
      await waitVideo(video, url);
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Не удалось определить длительность видео.');
      const lastFrameTime = Math.max(0, duration - Math.min(0.04, duration / 100));
      const frameTimes = [0];
      for (let seconds = interval; seconds < lastFrameTime - 0.01; seconds += interval) frameTimes.push(seconds);
      if (lastFrameTime > 0.01 && Math.abs(frameTimes[frameTimes.length - 1] - lastFrameTime) > 0.05) frameTimes.push(lastFrameTime);
      const frameCount = frameTimes.length;
      let wasCancelled = false;
      for (let index = 0; index < frameTimes.length; index++) {
        if (cancel) { wasCancelled = true; break; }
        const seconds = frameTimes[index];
        if (seconds > 0) await seek(video, seconds);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (!video.videoWidth || !video.videoHeight) throw new Error('Видеокадр недоступен после перемотки.');
        await saveFrame(video, file, seconds, index + 1, folderId, interval);
        stats.done++;
        progress(((fileIndex + (index + 1) / frameCount) / fileCount) * 100);
        status(file.name + ' · кадр ' + (index + 1) + ' / ' + frameCount + ' · ' + tc(seconds));
        if (index % 2 === 1) await wait(0);
      }
      if (!wasCancelled) stats.files++;
      return wasCancelled;
    } finally {
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch {}
      URL.revokeObjectURL(url);
    }
  }

  async function extractAll() {
    if (running || !videoQueue.length) return;
    running = true;
    cancel = false;
    const videos = videoQueue.splice(0);
    const interval = Number($('#frameInterval').value || 5);
    const folderId = api.getActiveFolderTarget();
    const stats = {done:0, files:0, failed:[]};
    $('#extractFramesBtn').disabled = true;
    $('#cancelExtractBtn').disabled = false;
    try {
      for (let index = 0; index < videos.length; index++) {
        if (cancel) { videoQueue = videos.slice(index).concat(videoQueue); break; }
        try {
          const wasCancelled = await extractFile(videos[index], interval, folderId, index, videos.length, stats);
          if (wasCancelled) {
            // Reprocessing is safe: frame IDs are deterministic, so completed frames are replaced, not duplicated.
            videoQueue = videos.slice(index).concat(videoQueue);
            break;
          }
        } catch (error) {
          stats.failed.push(videos[index].name + ': ' + (error?.message || String(error)));
          console.warn('FIELD CUT video extraction failed', videos[index].name, error);
        }
      }
    } finally {
      running = false;
      $('#cancelExtractBtn').disabled = true;
      await api.refresh();
      $('#extractFramesBtn').disabled = videoQueue.length === 0;
      if (videoQueue.length) {
        $('#videoQueueInfo').textContent = tr('В очереди ещё ' + videoQueue.length + ' видео. Нажми «Извлечь кадры», чтобы продолжить.');
      } else if (stats.failed.length) {
        $('#videoQueueInfo').textContent = tr('Часть видео не удалось декодировать. Проверь кодек; MP4/H.264 поддерживается чаще всего.');
      } else if (cancel) {
        $('#videoQueueInfo').textContent = tr('Остановлено. Можно продолжить обработку очереди.');
      } else {
        $('#videoQueueInfo').textContent = tr('Обработка завершена.');
      }
      status((cancel ? 'Остановлено. ' : 'Готово. ') + 'Сохранено кадров: ' + stats.done + '.' + (stats.failed.length ? ' Проблемы: ' + stats.failed.join(' | ') : ''));
      api.toast('Извлечено кадров: ' + stats.done);
      cancel = false;
    }
  }

  async function readDropFiles(dataTransfer) {
    const result = [];
    async function walk(entry, parent) {
      if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        Object.defineProperty(file, 'relativePath', {value:parent + entry.name, configurable:true});
        result.push(file);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
          for (const child of batch) await walk(child, parent + entry.name + '/');
        } while (batch.length);
      }
    }
    for (const item of [...(dataTransfer.items || [])]) {
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) await walk(entry, '');
      else {
        const file = item.getAsFile?.();
        if (file) result.push(file);
      }
    }
    return result.length ? result : [...(dataTransfer.files || [])];
  }

  async function onDrop(event) {
    event.preventDefault();
    dragDepth = 0;
    mediaPanel.classList.remove('is-drop-target');
    try { await handleFiles(await readDropFiles(event.dataTransfer)); }
    catch (error) { console.error(error); api.toast('Не удалось прочитать перетащенные файлы: ' + error.message); }
  }

  function renderBins() {
    const folders = api.getFolders();
    const media = api.getMedia();
    const active = api.getActiveFolder();
    const counts = new Map();
    for (const item of media) {
      const key = item.folderId || 'root';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const chips = [['all','ВСЕ МЕДИА',media.length],['root','БЕЗ ПАПКИ',counts.get('root') || 0], ...folders.map(folder => [folder.id,folder.name,counts.get(folder.id) || 0])];
    binList.innerHTML = chips.map(item => '<button class="bin-chip ' + (active === item[0] ? 'active' : '') + '" data-bin-id="' + esc(item[0]) + '" data-drop-bin="' + esc(item[0]) + '"><span>' + esc(item[1]) + '</span><span>' + item[2] + '</span></button>').join('');
    const target = $('#moveBinTarget');
    const old = target.value;
    target.innerHTML = '<option value="root">Без папки</option>' + folders.map(folder => '<option value="' + esc(folder.id) + '">' + esc(folder.name) + '</option>').join('');
    if ([...target.options].some(option => option.value === old)) target.value = old;
    const canManage = active !== 'all' && active !== 'root' && folders.some(folder => folder.id === active);
    $('#renameBinBtn').disabled = !canManage;
    $('#deleteBinBtn').disabled = !canManage;
    $('#moveSelectedToBin').disabled = api.getSelectedIds().length === 0;
  }

  function createBin() {
    const name = prompt(tr('Название папки / BIN:'));
    if (!name) return;
    try { api.createFolder(name); } catch (error) { api.toast(error.message); }
  }
  function renameBin() {
    const id = api.getActiveFolder();
    const folder = api.getFolders().find(item => item.id === id);
    if (!folder) return;
    const name = prompt(tr('Новое название папки:'), folder.name);
    if (!name) return;
    try { api.renameFolder(id, name); } catch (error) { api.toast(error.message); }
  }
  async function deleteBin() {
    const id = api.getActiveFolder();
    const folder = api.getFolders().find(item => item.id === id);
    if (!folder) return;
    if (!confirm(tr('Удалить папку «') + folder.name + tr('»? Фотографии останутся в медиатеке и перейдут в «Без папки».'))) return;
    await api.deleteFolder(id);
  }

  $('#addVideoBtn').addEventListener('click', () => $('#videoInput').click());
  $('#videoInput').addEventListener('change', event => { handleFiles(event.target.files); event.target.value = ''; });
  $('#frameInterval').addEventListener('input', updateInterval);
  $('#extractFramesBtn').addEventListener('click', extractAll);
  $('#cancelExtractBtn').addEventListener('click', () => { cancel = true; $('#cancelExtractBtn').disabled = true; status('Останавливаю после текущего кадра…'); });
  $('#closeVideoPanelBtn').addEventListener('click', () => { if (running) return; videoQueue = []; panel.classList.remove('is-visible'); panel.classList.add('hidden'); });
  $('#createBinBtn').addEventListener('click', createBin);
  $('#renameBinBtn').addEventListener('click', renameBin);
  $('#deleteBinBtn').addEventListener('click', deleteBin);
  $('#moveSelectedToBin').addEventListener('click', async () => {
    const ids = api.getSelectedIds();
    if (!ids.length) return;
    await api.moveToFolder(ids, $('#moveBinTarget').value);
    api.toast('Перемещено кадров: ' + ids.length);
  });
  binList.addEventListener('click', event => {
    const button = event.target.closest('[data-bin-id]');
    if (button) api.setActiveFolder(button.dataset.binId);
  });
  binList.addEventListener('dragover', event => {
    const target = event.target.closest('[data-drop-bin]');
    if (target) { event.preventDefault(); target.classList.add('bin-drop-hover'); }
  });
  binList.addEventListener('dragleave', event => {
    const target = event.target.closest('[data-drop-bin]');
    if (target && !target.contains(event.relatedTarget)) target.classList.remove('bin-drop-hover');
  });
  binList.addEventListener('drop', async event => {
    const target = event.target.closest('[data-drop-bin]');
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    if ([...(event.dataTransfer?.types || [])].includes('Files')) {
      api.setActiveFolder(target.dataset.dropBin);
      await handleFiles(await readDropFiles(event.dataTransfer));
      return;
    }
    binList.querySelectorAll('.bin-drop-hover').forEach(element => element.classList.remove('bin-drop-hover'));
    const id = event.dataTransfer.getData('application/x-fieldcut-media') || event.dataTransfer.getData('text/plain');
    if (id) await api.moveToFolder([id], target.dataset.dropBin);
  });
  document.addEventListener('dragstart', event => {
    const card = event.target.closest('[data-media-card]');
    if (!card || event.target.closest('.media-add,.media-select')) return;
    const id = card.dataset.mediaCard;
    event.dataTransfer.setData('application/x-fieldcut-media', id);
    event.dataTransfer.setData('text/plain', id);
    event.dataTransfer.effectAllowed = 'move';
    card.classList.add('bin-dragging');
  });
  document.addEventListener('dragend', event => event.target.closest('[data-media-card]')?.classList.remove('bin-dragging'));
  mediaPanel.addEventListener('dragenter', event => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    dragDepth++;
    mediaPanel.classList.add('is-drop-target');
  });
  mediaPanel.addEventListener('dragover', event => {
    if ([...(event.dataTransfer?.types || [])].includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  });
  mediaPanel.addEventListener('dragleave', event => {
    if (!mediaPanel.contains(event.relatedTarget)) {
      dragDepth = 0;
      mediaPanel.classList.remove('is-drop-target');
    } else {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) mediaPanel.classList.remove('is-drop-target');
    }
  });
  mediaPanel.addEventListener('drop', onDrop);
  document.addEventListener('change', event => {
    if (event.target.matches('[data-select-media]')) renderBins();
  });
  window.FIELD_CUT_MEDIA = {handleFiles, renderBins, clearPending: () => { if (running) throw new Error('Сначала останови извлечение видео.'); videoQueue = []; panel.classList.remove('is-visible'); panel.classList.add('hidden'); $('#extractFramesBtn').disabled = true; $('#videoQueueInfo').textContent = 'Выбери один или несколько видеофайлов.'; progress(0); return true; }};
  api.ready.then(() => { updateInterval(); renderBins(); }).catch(error => console.error('FIELD CUT initialization error', error));
})();
