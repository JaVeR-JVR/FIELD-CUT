/* FIELD CUT / DIRECTOR NODE MAP
   A projection of the existing scene collection. It never owns scene records. */
(() => {
  'use strict';

  const api = window.FIELD_CUT_API;
  if (!api) return;

  const STORAGE_KEY = 'field-cut-director-node-map-ui:v1';
  const NODE_W = 232;
  const NODE_H = 112;
  const GRID_X = 292;
  const GRID_Y = 150;
  const MIN_ZOOM = 0.001;
  const MAX_ZOOM = 1.8;

  const TYPES = [
    {id:'general', label:'Общая связь', color:'#a69a91', dash:'', directed:false},
    {id:'cause-effect', label:'Причина / следствие', color:'#c52335', dash:'', directed:true},
    {id:'parallel-action', label:'Параллельное действие', color:'#9b88ad', dash:'9 5', directed:false},
    {id:'temporal', label:'Временная связь', color:'#c49a62', dash:'2 6', directed:true},
    {id:'visual-echo', label:'Визуальная перекличка', color:'#e7a2b0', dash:'12 4 2 4', directed:false},
    {id:'sound-bridge', label:'Звуковой мост', color:'#7da6a0', dash:'5 4', directed:true}
  ];

  let root = null;
  let restoreTab = null;
  let viewport = null;
  let world = null;
  let nodesLayer = null;
  let svgLayer = null;
  let menu = null;
  let dialog = null;
  let launchButton = null;
  let mapData = {schemaVersion:1, layout:{}, connections:[]};
  let hasSavedUIState = false;
  let ui = readUIState();
  let pinnedSceneId = null;
  let hoveredSceneId = null;
  let connectMode = false;
  let connectSourceId = null;
  let reorderMode = false;
  let showConnections = true;
  let selectedConnectionId = null;
  let colorTargetSceneId = null;
  let pointerAction = null;
  let spaceDown = false;
  let ignoreClickUntil = 0;
  let saveUiFrame = 0;
  let d3DragReady = false;
  let d3DragBehavior = null;
  let d3Select = null;
  let d3Quadtree = null;
  let d3NodeIndex = null;
  let d3LoadPromise = null;

  const t = value => window.FIELD_CUT_I18N && window.FIELD_CUT_I18N.t
    ? window.FIELD_CUT_I18N.t(value) : value;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
    }[char]));
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId() {
    return window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : 'fc-link-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function readUIState() {
    const fallback = {
      collapsed:false,
      left:null,
      top:16,
      width:1080,
      height:620,
      view:{x:90,y:150,zoom:0.82},
      viewFitVersion:0
    };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return fallback;
      hasSavedUIState = true;
      return {
        collapsed:!!saved.collapsed,
        left:Number.isFinite(saved.left) ? saved.left : fallback.left,
        top:Number.isFinite(saved.top) ? saved.top : fallback.top,
        width:Number.isFinite(saved.width) ? saved.width : fallback.width,
        height:Number.isFinite(saved.height) ? saved.height : fallback.height,
        view:{
          x:Number.isFinite(saved.view && saved.view.x) ? saved.view.x : fallback.view.x,
          y:Number.isFinite(saved.view && saved.view.y) ? saved.view.y : fallback.view.y,
          zoom:Number.isFinite(saved.view && saved.view.zoom) ? saved.view.zoom : fallback.view.zoom
        },
        viewFitVersion:Number.isFinite(saved.viewFitVersion) ? saved.viewFitVersion : 0
      };
    } catch (_) {
      return fallback;
    }
  }

  function saveUIState() {
    if (saveUiFrame) cancelAnimationFrame(saveUiFrame);
    saveUiFrame = requestAnimationFrame(() => {
      saveUiFrame = 0;
      if (root && !ui.collapsed && window.innerWidth > 760) {
        const rect = root.getBoundingClientRect();
        ui.width = Math.round(rect.width);
        ui.height = Math.round(rect.height);
        ui.left = Math.round(rect.left);
        ui.top = Math.round(rect.top);
      }
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ui)); } catch (_) {}
    });
  }

  function clampWindow() {
    if (!root || ui.collapsed) return;
    const minWidth = Math.min(360, Math.max(300, window.innerWidth - 24));
    const maxWidth = Math.max(minWidth, window.innerWidth - 24);
    const maxHeight = Math.max(280, window.innerHeight - 24);
    ui.width = Math.min(maxWidth, Math.max(minWidth, ui.width || Math.min(1080, maxWidth)));
    ui.height = Math.min(maxHeight, Math.max(280, ui.height || Math.min(620, maxHeight)));
    const left = ui.left == null ? (window.innerWidth - ui.width) / 2 : ui.left;
    ui.left = Math.min(window.innerWidth - ui.width - 12, Math.max(12, left));
    ui.top = Math.min(window.innerHeight - ui.height - 12, Math.max(12, ui.top || 12));
    root.style.width = ui.width + 'px';
    root.style.height = ui.height + 'px';
    root.style.left = ui.left + 'px';
    root.style.top = ui.top + 'px';
  }

  function getScenes() {
    return typeof api.getScenes === 'function' ? api.getScenes() : [];
  }

  function getScene(id) {
    return getScenes().find(scene => scene.id === id) || null;
  }

  function getType(id) {
    return TYPES.find(type => type.id === id) || TYPES[0];
  }

  function layoutFor(id) {
    return mapData.layout && Object.prototype.hasOwnProperty.call(mapData.layout,id)
      ? mapData.layout[id] : {x:72,y:100,color:null};
  }

  function layoutForDisplay(id) {
    const point = layoutFor(id);
    return pointerAction && pointerAction.type === 'reorder' && pointerAction.active && pointerAction.id === id
      ? {...point,x:pointerAction.dragX,y:pointerAction.dragY}
      : point;
  }

  function getNodeCenter(id) {
    const point = layoutForDisplay(id);
    return {x:point.x + NODE_W / 2, y:point.y + NODE_H / 2};
  }

  function applyView() {
    if (!world) return;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, ui.view.zoom || 1));
    ui.view.zoom = zoom;
    world.style.transform = 'translate(' + ui.view.x + 'px,' + ui.view.y + 'px) scale(' + zoom + ')';
    const readout = root && root.querySelector('[data-zoom-readout]');
    if (readout) readout.textContent = Math.round(zoom * 100) + '%';
  }

  function setStatus(message) {
    const status = root && root.querySelector('[data-map-status]');
    if (status) status.textContent = message;
  }

  function updateToolbar() {
    if (!root) return;
    const connect = root.querySelector('[data-action="connect"]');
    const reorder = root.querySelector('[data-action="reorder"]');
    const toggle = root.querySelector('[data-action="toggle-connections"]');
    if (connect) {
      connect.classList.toggle('active', connectMode);
      connect.setAttribute('aria-pressed', String(connectMode));
      connect.textContent = connectMode ? t('Отменить связь') : t('＋ Связь');
    }
    if (reorder) {
      reorder.classList.toggle('active', reorderMode);
      reorder.setAttribute('aria-pressed', String(reorderMode));
    }
    if (toggle) {
      toggle.classList.toggle('active', showConnections);
      toggle.setAttribute('aria-pressed', String(showConnections));
      toggle.textContent = showConnections ? t('Связи: Вкл.') : t('Связи: Выкл.');
    }
    const add = root.querySelector('[data-action="add-scene"]');
    if (add) add.textContent = t('＋ Сцена');
    const arrange = root.querySelector('[data-action="arrange"]');
    if (arrange) arrange.textContent = t('Авто-компоновка');
    const fit = root.querySelector('[data-action="fit"]');
    if (fit) fit.textContent = t('Вписать');
    const reset = root.querySelector('[data-action="reset"]');
    if (reset) reset.textContent = t('Сброс');
    const clear = root.querySelector('[data-action="clear-selection"]');
    if (clear) clear.textContent = t('Снять выделение');
    const orderLabel = root.querySelector('[data-action="reorder"]');
    if (orderLabel) orderLabel.textContent = reorderMode ? t('Завершить перестановку') : t('Переставить сцены');
    if (launchButton) launchButton.textContent = t('Открыть карту');
    const collapse = root.querySelector('[data-action="collapse"]');
    if (collapse) collapse.setAttribute('aria-label', t('Свернуть карту'));
    const title = root.querySelector('[data-window-title]');
    if (title) title.textContent = t('Нодовая карта');
    root.setAttribute('aria-label',t('Нодовая карта'));
    const subtitle = root.querySelector('.dmap-head-copy small');
    if (subtitle) subtitle.textContent = 'FIELD CUT / ' + t('СТРУКТУРА ПРОЕКТА');
    const shortcuts = root.querySelector('.dmap-shortcuts');
    if (shortcuts) shortcuts.textContent = t('ПРОБЕЛ + ПЕРЕТАСКИВАНИЕ / СРЕДНЯЯ КНОПКА · CTRL/CMD + КОЛЕСО');
    const empty = root.querySelector('[data-map-empty]');
    if (empty) empty.textContent = t('Добавь сцену, чтобы увидеть структуру фильма.');
    const mapViewport = root.querySelector('[data-map-viewport]');
    if (mapViewport) mapViewport.setAttribute('aria-label',t('Рабочая область нодовой карты'));
    if (collapse) collapse.title = t('Свернуть карту');
    const zoomOut = root.querySelector('[data-action="zoom-out"]');
    if (zoomOut) { zoomOut.title = t('Уменьшить масштаб'); zoomOut.setAttribute('aria-label',t('Уменьшить масштаб')); }
    const zoomIn = root.querySelector('[data-action="zoom-in"]');
    if (zoomIn) { zoomIn.title = t('Увеличить масштаб'); zoomIn.setAttribute('aria-label',t('Увеличить масштаб')); }
    updateStatus();
  }

  function updateStatus() {
    if (!root) return;
    if (connectMode) {
      setStatus(connectSourceId ? t('Теперь выбери целевую сцену.') : t('Выбери исходную сцену, затем целевую.'));
    } else if (reorderMode) {
      setStatus(t('Режим перестановки: перетащи нод на другую сцену.'));
    } else {
      setStatus(t('Перемещение нода меняет только его положение на карте.'));
    }
  }

  function setCollapsed(value) {
    ui.collapsed = !!value;
    if (root) root.hidden = ui.collapsed;
    if (!ui.collapsed) clampWindow();
    if (restoreTab) restoreTab.hidden = !ui.collapsed;
    saveUIState();
  }

  function bringToFront() {
    if (!root) return;
    root.style.zIndex = '120';
  }

  function buildUI() {
    root = document.createElement('section');
    root.id = 'fieldcutDirectorNodeMap';
    root.className = 'dmap-window';
    root.setAttribute('aria-label', t('Нодовая карта'));
    root.innerHTML =
      '<header class="dmap-head" data-window-drag>' +
        '<div class="dmap-head-copy"><span class="dmap-mark">FC</span><div><strong data-window-title>' + esc(t('Нодовая карта')) + '</strong><small>FIELD CUT / ' + esc(t('СТРУКТУРА ПРОЕКТА')) + '</small></div></div>' +
        '<div class="dmap-head-actions"><span class="dmap-head-status" data-engine-status>DIRECTOR / 001</span><button class="dmap-icon-btn" data-action="collapse" aria-label="' + esc(t('Свернуть карту')) + '" title="' + esc(t('Свернуть карту')) + '">—</button></div>' +
      '</header>' +
      '<div class="dmap-toolbar">' +
        '<div class="dmap-tools-primary">' +
          '<button class="dmap-tool" data-action="add-scene">＋ Сцена</button>' +
          '<button class="dmap-tool" data-action="connect">＋ Связь</button>' +
          '<button class="dmap-tool" data-action="reorder">Переставить сцены</button>' +
          '<button class="dmap-tool" data-action="arrange">Авто-компоновка</button>' +
        '</div>' +
        '<div class="dmap-tools-secondary">' +
          '<button class="dmap-tool" data-action="toggle-connections">Связи: Вкл.</button>' +
          '<button class="dmap-tool" data-action="clear-selection">Снять выделение</button>' +
          '<button class="dmap-tool" data-action="fit">Вписать</button>' +
          '<button class="dmap-tool dmap-zoom" data-action="zoom-out" aria-label="' + esc(t('Уменьшить масштаб')) + '" title="' + esc(t('Уменьшить масштаб')) + '">−</button>' +
          '<span class="dmap-zoom-readout" data-zoom-readout>82%</span>' +
          '<button class="dmap-tool dmap-zoom" data-action="zoom-in" aria-label="' + esc(t('Увеличить масштаб')) + '" title="' + esc(t('Увеличить масштаб')) + '">＋</button>' +
          '<button class="dmap-tool" data-action="reset">Сброс</button>' +
        '</div>' +
      '</div>' +
      '<div class="dmap-viewport" data-map-viewport tabindex="0" aria-label="' + esc(t('Рабочая область нодовой карты')) + '">' +
        '<div class="dmap-world" data-map-world>' +
          '<svg class="dmap-svg" data-map-svg aria-hidden="true"><g class="dmap-primary-edges" data-primary-edges></g><g class="dmap-extra-edges" data-extra-edges></g></svg>' +
          '<div class="dmap-nodes" data-map-nodes></div>' +
        '</div>' +
        '<div class="dmap-empty-overlay" data-map-empty hidden>' + esc(t('Добавь сцену, чтобы увидеть структуру фильма.')) + '</div>' +
      '</div>' +
      '<footer class="dmap-foot"><span data-map-status></span><span class="dmap-shortcuts">' + esc(t('ПРОБЕЛ + ПЕРЕТАСКИВАНИЕ / СРЕДНЯЯ КНОПКА · CTRL/CMD + КОЛЕСО')) + '</span></footer>';

    restoreTab = document.createElement('button');
    restoreTab.type = 'button';
    restoreTab.className = 'dmap-restore';
    restoreTab.innerHTML = '<span class="dmap-restore-mark">FC</span><span data-restore-label>' + esc(t('DIRECTOR NODE MAP')) + '</span><span class="dmap-restore-arrow">＋</span>';

    const connectionDialog = document.createElement('dialog');
    connectionDialog.id = 'fieldcutConnectionDialog';
    connectionDialog.className = 'dmap-dialog';
    connectionDialog.innerHTML =
      '<form method="dialog" data-connection-form>' +
        '<div class="dmap-dialog-head"><div><small>FIELD CUT / DIRECTOR</small><strong data-dialog-title>' + esc(t('Настройка связи')) + '</strong></div><button type="button" class="dmap-icon-btn" data-dialog-cancel aria-label="' + esc(t('Закрыть')) + '">×</button></div>' +
        '<div class="dmap-dialog-body">' +
          '<label class="dmap-field"><span>' + esc(t('Тип связи')) + '</span><select name="type" data-connection-type></select></label>' +
          '<div class="dmap-dialog-pair" data-connection-pair></div>' +
          '<label class="dmap-field"><span>' + esc(t('Подпись / заметка')) + '</span><input name="label" type="text" maxlength="120" data-connection-label placeholder="' + esc(t('Необязательное пояснение')) + '"></label>' +
          '<div class="dmap-field-row"><label class="dmap-field dmap-field-color"><span>' + esc(t('Цвет связи')) + '</span><input name="color" type="color" value="#a69a91" data-connection-color></label>' +
          '<label class="dmap-check"><input name="directed" type="checkbox" data-connection-directed><span>' + esc(t('Направленная связь')) + '</span></label></div>' +
        '</div>' +
        '<div class="dmap-dialog-actions"><button type="button" class="dmap-tool" data-swap-direction hidden>' + esc(t('Поменять направление')) + '</button><button type="button" class="dmap-tool dmap-danger" data-delete-connection hidden>' + esc(t('Удалить связь')) + '</button><button type="button" class="dmap-tool" data-dialog-cancel>' + esc(t('Отмена')) + '</button><button type="submit" class="dmap-tool dmap-primary" data-dialog-save>' + esc(t('Сохранить связь')) + '</button></div>' +
      '</form>';

    menu = document.createElement('div');
    menu.className = 'dmap-context-menu';
    menu.hidden = true;
    menu.setAttribute('role','menu');

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'dmap-hidden-color';
    colorInput.setAttribute('aria-label', t('Цвет нода'));

    document.body.append(root, restoreTab, connectionDialog, menu, colorInput);
    viewport = root.querySelector('[data-map-viewport]');
    world = root.querySelector('[data-map-world]');
    nodesLayer = root.querySelector('[data-map-nodes]');
    svgLayer = root.querySelector('[data-map-svg]');
    dialog = connectionDialog;

    const timelineTools = document.querySelector('#timelinePanel .timeline-toolbar-right');
    if (timelineTools && !document.querySelector('[data-open-director-map]')) {
      launchButton = document.createElement('button');
      launchButton.type = 'button';
      launchButton.className = 'btn small';
      launchButton.dataset.openDirectorMap = '';
      launchButton.textContent = t('Открыть карту');
      timelineTools.insertBefore(launchButton, document.querySelector('#clearPlanBtn'));
    }

    clampWindow();
    root.hidden = ui.collapsed;
    restoreTab.hidden = !ui.collapsed;
    applyView();
    bindEvents();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (root && !root.hidden) scheduleFitToView();
      });
      observer.observe(viewport);
    }
    updateToolbar();
    render();
    setupD3NodeDrag();
  }

  function bindEvents() {
    root.addEventListener('click', onToolbarClick);
    restoreTab.addEventListener('click', () => { setCollapsed(false); bringToFront(); render(); fitInitialViewIfNeeded(); });
    if (launchButton) launchButton.addEventListener('click', () => { setCollapsed(false); bringToFront(); render(); fitInitialViewIfNeeded(); });

    const head = root.querySelector('[data-window-drag]');
    head.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) return;
      const rect = root.getBoundingClientRect();
      pointerAction = {
        type:'window',
        pointerId:event.pointerId,
        startX:event.clientX,
        startY:event.clientY,
        left:rect.left,
        top:rect.top,
        active:false
      };
      head.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    viewport.addEventListener('pointerdown', onViewportPointerDown);
    viewport.addEventListener('click', onViewportClick);
    viewport.addEventListener('pointerover', onPointerOver);
    viewport.addEventListener('pointerout', onPointerOut);
    viewport.addEventListener('contextmenu', onContextMenu);
    viewport.addEventListener('wheel', onWheel, {passive:false});
    nodesLayer.addEventListener('input', onNodeInput);
    nodesLayer.addEventListener('keydown', onNodeKeyDown);
    svgLayer.addEventListener('click', onEdgeClick);
    svgLayer.addEventListener('contextmenu', onEdgeContextMenu);

    menu.addEventListener('click', onMenuClick);
    dialog.querySelector('[data-connection-form]').addEventListener('submit', onConnectionSubmit);
    dialog.querySelectorAll('[data-dialog-cancel]').forEach(button => button.addEventListener('click', () => dialog.close()));
    dialog.querySelector('[data-delete-connection]').addEventListener('click', deleteSelectedConnection);
    dialog.querySelector('[data-connection-type]').addEventListener('change', event => {
      const type = getType(event.target.value);
      dialog.querySelector('[data-connection-directed]').checked = !!type.directed;
      if (dialog.dataset.colorModified !== 'true') dialog.querySelector('[data-connection-color]').value = type.color;
    });
    dialog.querySelector('[data-connection-color]').addEventListener('input', () => { dialog.dataset.colorModified = 'true'; });
    dialog.querySelector('[data-connection-directed]').addEventListener('change', event => {
      dialog.querySelector('[data-swap-direction]').hidden = !dialog.dataset.connectionId || !event.target.checked;
    });
    dialog.querySelector('[data-swap-direction]').addEventListener('click', () => {
      const from = dialog.dataset.fromId;
      dialog.dataset.fromId = dialog.dataset.toId;
      dialog.dataset.toId = from;
      renderConnectionPair();
      api.toast(t('Направление связи изменено.'));
    });
    colorInput.addEventListener('input', () => {
      if (!colorTargetSceneId) return;
      const next = clone(mapData);
      const record = next.layout[colorTargetSceneId] || {x:72,y:100,color:null};
      record.color = colorInput.value;
      next.layout[colorTargetSceneId] = record;
      mapData = next;
      api.setDirectorNodeMap(mapData);
      renderNodes();
    });

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onWindowResize);
    if (typeof api.subscribeScenesChanged === 'function') {
      api.subscribeScenesChanged(onScenesChanged);
    } else {
      window.addEventListener('fieldcut:scenes-changed', onScenesChanged);
    }
    window.addEventListener('fieldcut:scene-title-changed', onSceneTitleChanged);
    window.addEventListener('fieldcut:language-changed', () => {
      hideMenu();
      updateToolbar();
      renderNodes();
      updateDialogLanguage();
    });

    if (window.ResizeObserver) {
      const observer = new ResizeObserver(() => {
        if (ui.collapsed) return;
        const rect = root.getBoundingClientRect();
        if (!rect.width || !rect.height || window.innerWidth <= 760) return;
        ui.width = Math.round(rect.width);
        ui.height = Math.round(rect.height);
        saveUIState();
      });
      observer.observe(root);
    }
    document.addEventListener('pointerdown', event => {
      if (menu && !menu.hidden && !menu.contains(event.target) && !event.target.closest('[data-node-menu]')) hideMenu();
    });
  }

  function updateDialogLanguage() {
    if (!dialog) return;
    dialog.querySelector('[data-dialog-title]').textContent = t('Настройка связи');
    dialog.querySelector('[data-connection-label]').placeholder = t('Необязательное пояснение');
    const labels = dialog.querySelectorAll('.dmap-field > span');
    if (labels[0]) labels[0].textContent = t('Тип связи');
    if (labels[1]) labels[1].textContent = t('Подпись / заметка');
    renderConnectionPair();
    dialog.querySelector('.dmap-field-color span').textContent = t('Цвет связи');
    dialog.querySelector('.dmap-check span').textContent = t('Направленная связь');
    dialog.querySelector('[data-delete-connection]').textContent = t('Удалить связь');
    dialog.querySelector('[data-swap-direction]').textContent = t('Поменять направление');
    dialog.querySelectorAll('[data-dialog-cancel]').forEach(button => {
      if (button.textContent.trim() !== '×') button.textContent = t('Отмена');
      else button.setAttribute('aria-label',t('Закрыть'));
    });
    dialog.querySelector('[data-dialog-save]').textContent = t('Сохранить связь');
    fillConnectionTypes();
  }

  function fillConnectionTypes(keepValue) {
    const select = dialog.querySelector('[data-connection-type]');
    const value = keepValue || select.value || 'general';
    select.innerHTML = TYPES.map(type => '<option value="' + esc(type.id) + '">' + esc(t(type.label)) + '</option>').join('');
    if (!TYPES.some(type => type.id === value)) {
      select.insertAdjacentHTML('beforeend', '<option value="' + esc(value) + '">' + esc(t('Неизвестный тип') + ': ' + value) + '</option>');
    }
    select.value = value;
  }

  function onToolbarClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'collapse') setCollapsed(true);
    else if (action === 'add-scene') {
      const createdId = api.createScene();
      if (createdId) scheduleFitToView();
      setStatus(t('Новая сцена добавлена.'));
    } else if (action === 'connect') {
      if (connectMode) cancelConnectionMode();
      else startConnectionMode();
    } else if (action === 'reorder') {
      reorderMode = !reorderMode;
      if (reorderMode) cancelConnectionMode();
      if (reorderMode) pinnedSceneId = null;
      updateToolbar();
      renderNodes();
    } else if (action === 'arrange') autoArrange();
    else if (action === 'toggle-connections') {
      showConnections = !showConnections;
      updateToolbar();
      drawEdges();
      scheduleFitToView();
    } else if (action === 'clear-selection') clearSelection();
    else if (action === 'fit') fitToView();
    else if (action === 'zoom-in') zoomAt(root.querySelector('[data-map-viewport]').clientWidth/2, root.querySelector('[data-map-viewport]').clientHeight/2, 1.18);
    else if (action === 'zoom-out') zoomAt(root.querySelector('[data-map-viewport]').clientWidth/2, root.querySelector('[data-map-viewport]').clientHeight/2, 1/1.18);
    else if (action === 'reset') fitToView();
  }

  function onScenesChanged() {
    if (!root) return;
    const signature = getSceneSignature();
    const structureChanged = lastSceneSignature !== null && signature !== lastSceneSignature;
    lastSceneSignature = signature;
    mapData = api.getDirectorNodeMap();
    if (pinnedSceneId && !getScene(pinnedSceneId)) pinnedSceneId = null;
    if (hoveredSceneId && !getScene(hoveredSceneId)) hoveredSceneId = null;
    if (connectSourceId && !getScene(connectSourceId)) cancelConnectionMode();
    if (selectedConnectionId && !(mapData.connections || []).some(connection => connection.id === selectedConnectionId)) selectedConnectionId = null;
    render();
    if (structureChanged) {
      // A live D3/native reorder changes scene IDs in the model on every
      // threshold crossing. Do not recenter the viewport underneath the drag.
      if (!(pointerAction && pointerAction.type === 'reorder' && pointerAction.active)) scheduleFitToView();
    } else fitInitialViewIfNeeded();
  }

  function render() {
    if (!root) return;
    mapData = api.getDirectorNodeMap();
    renderNodes();
    drawEdges();
    applyView();
    updateToolbar();
  }

  function renderNodes() {
    if (!nodesLayer) return;
    const scenes = getScenes();
    const empty = root.querySelector('[data-map-empty]');
    empty.hidden = scenes.length > 0;
    if (!scenes.length) {
      nodesLayer.innerHTML = '';
      rebuildD3NodeQuadtree();
      bindD3NodeDrag();
      drawEdges();
      return;
    }
    const previousRects = new Map();
    if (pointerAction && pointerAction.type === 'reorder' && pointerAction.active) {
      nodesLayer.querySelectorAll('[data-node-id]').forEach(node => {
        previousRects.set(node.dataset.nodeId,node.getBoundingClientRect());
      });
    }
    const related = getRelatedSceneIds();
    nodesLayer.innerHTML = scenes.map((scene,index) => {
      const layout = layoutFor(scene.id);
      const isDraggedNode = pointerAction && pointerAction.type === 'reorder' && pointerAction.active && pointerAction.id === scene.id;
      const displayPosition = isDraggedNode ? {x:pointerAction.dragX,y:pointerAction.dragY} : layout;
      const color = layout.color || '#5a4b45';
      const classes = ['dmap-node'];
      if (scene.id === pinnedSceneId) classes.push('is-pinned');
      if (scene.id === hoveredSceneId) classes.push('is-hovered');
      if (connectMode && scene.id === connectSourceId) classes.push('is-connect-source');
      if (connectMode && connectSourceId && scene.id !== connectSourceId) classes.push('is-connect-target');
      if (reorderMode) classes.push('is-reorder-mode');
      if (pointerAction && pointerAction.type === 'reorder' && pointerAction.active && pointerAction.id === scene.id) classes.push('is-reorder-dragging');
      if (related.active && !related.ids.has(scene.id) && !(connectMode && connectSourceId)) classes.push('is-dimmed');
      if (related.ids.has(scene.id)) classes.push('is-related');
      const count = Number(scene.itemsCount) || 0;
      const previousDisabled = index === 0 ? ' disabled aria-disabled="true"' : '';
      const nextDisabled = index === scenes.length-1 ? ' disabled aria-disabled="true"' : '';
      const moveLeftLabel = t('Сдвинуть сцену влево');
      const moveRightLabel = t('Сдвинуть сцену вправо');
      return '<article class="' + classes.join(' ') + '" data-node-id="' + esc(scene.id) + '" tabindex="0" role="group" aria-label="' + esc(t('СЦЕНА') + ' ' + String(index+1).padStart(2,'0') + ' / ' + (scene.title || '')) + '" style="left:' + displayPosition.x + 'px;top:' + displayPosition.y + 'px;--node-accent:' + color + '">' +
        '<div class="dmap-node-top"><span class="dmap-node-index">' + esc(t('СЦЕНА')) + ' ' + String(index+1).padStart(2,'0') + '</span><div class="dmap-node-order">' +
          '<button type="button" class="dmap-node-order-btn" data-node-order="-1" data-order-scene="' + esc(scene.id) + '" aria-label="' + esc(moveLeftLabel) + '" title="' + esc(moveLeftLabel) + '"' + previousDisabled + '>←</button>' +
          '<button type="button" class="dmap-node-order-btn" data-node-order="1" data-order-scene="' + esc(scene.id) + '" aria-label="' + esc(moveRightLabel) + '" title="' + esc(moveRightLabel) + '"' + nextDisabled + '>→</button>' +
        '</div><span class="dmap-node-dot"></span><button type="button" class="dmap-node-menu" data-node-menu="' + esc(scene.id) + '" aria-label="' + esc(t('Меню сцены')) + '" title="' + esc(t('Меню сцены')) + '">···</button></div>' +
        '<input class="dmap-node-title" data-node-title="' + esc(scene.id) + '" value="' + esc(scene.title || '') + '" aria-label="' + esc(t('Название сцены')) + '" maxlength="120">' +
        '<div class="dmap-node-bottom"><span>' + esc(t('КАДРОВ')) + ' / ' + count + '</span><span class="dmap-node-id">' + esc(scene.id.slice(0,8)) + '</span></div>' +
      '</article>';
    }).join('');
    applyHighlight();
    rebuildD3NodeQuadtree();
    bindD3NodeDrag();

    if (previousRects.size && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      const scale = Math.max(MIN_ZOOM,ui.view.zoom || 1);
      nodesLayer.querySelectorAll('[data-node-id]').forEach(node => {
        const previous = previousRects.get(node.dataset.nodeId);
        if (!previous || typeof node.animate !== 'function') return;
        const current = node.getBoundingClientRect();
        const dx = (previous.left-current.left)/scale;
        const dy = (previous.top-current.top)/scale;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        node.animate(
          [{transform:'translate(' + dx + 'px,' + dy + 'px)'},{transform:'translate(0,0)'}],
          {duration:170,easing:'cubic-bezier(.2,.72,.25,1)'}
        );
      });
    }
  }

  function importModuleWithTimeout(specifier,timeoutMs) {
    let timeoutId = 0;
    const load = import(specifier);
    const timeout = new Promise((resolve,reject) => {
      timeoutId = window.setTimeout(() => reject(new Error('D3 import timed out: ' + specifier)),timeoutMs || 10000);
    });
    return Promise.race([load,timeout]).finally(() => window.clearTimeout(timeoutId));
  }

  function rebuildD3NodeQuadtree() {
    if (typeof d3Quadtree !== 'function') {
      d3NodeIndex = null;
      return;
    }
    const excludedId = pointerAction && pointerAction.type === 'reorder' ? pointerAction.id : null;
    const points = getScenes().filter(scene => scene.id !== excludedId).map(scene => {
      const point = layoutFor(scene.id);
      return {id:scene.id,x:point.x + NODE_W/2,y:point.y + NODE_H/2};
    });
    d3NodeIndex = d3Quadtree()
      .x(point => point.x)
      .y(point => point.y)
      .addAll(points);
  }

  function bindD3NodeDrag() {
    if (!d3DragReady || !d3Select || !d3DragBehavior || !nodesLayer) return;
    d3Select(nodesLayer).selectAll('[data-node-id]').call(d3DragBehavior);
  }

  function d3EventToClient(event) {
    const source = event && event.sourceEvent ? event.sourceEvent : event;
    const touch = source && source.changedTouches && source.changedTouches[0]
      ? source.changedTouches[0]
      : (source && source.touches && source.touches[0] ? source.touches[0] : null);
    const pointer = touch || source;
    if (pointer && Number.isFinite(pointer.clientX) && Number.isFinite(pointer.clientY)) {
      return {clientX:pointer.clientX,clientY:pointer.clientY};
    }
    const rect = viewport.getBoundingClientRect();
    return {
      clientX:rect.left + viewport.clientLeft + (Number(event && event.x) || 0),
      clientY:rect.top + viewport.clientTop + (Number(event && event.y) || 0)
    };
  }

  function startD3NodeDrag(event) {
    const source = event.sourceEvent || event;
    const node = source.target && source.target.closest ? source.target.closest('[data-node-id]') : null;
    if (!node || connectMode || spaceDown) return;
    const id = node.dataset.nodeId;
    if (!getScene(id)) return;
    const point = d3EventToClient(event);
    const position = layoutFor(id);
    if (reorderMode) {
      const rect = node.getBoundingClientRect();
      const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
      pointerAction = {
        type:'reorder',
        pointerId:null,
        id,
        startX:point.clientX,
        startY:point.clientY,
        grabOffsetX:(point.clientX-rect.left)/zoom,
        grabOffsetY:(point.clientY-rect.top)/zoom,
        dragX:position.x,
        dragY:position.y,
        startOrder:getScenes().map(scene => scene.id),
        active:false,
        changed:false
      };
      rebuildD3NodeQuadtree();
    } else {
      pointerAction = {
        type:'node',
        pointerId:null,
        id,
        element:node,
        startX:point.clientX,
        startY:point.clientY,
        x:position.x,
        y:position.y,
        active:false
      };
    }
  }

  function moveD3NodeDrag(event) {
    const action = pointerAction;
    if (!action || (action.type !== 'node' && action.type !== 'reorder')) return;
    const point = d3EventToClient(event);
    const dx = point.clientX-action.startX;
    const dy = point.clientY-action.startY;
    if (!action.active && Math.hypot(dx,dy)>4) action.active = true;
    if (!action.active) return;

    if (action.type === 'node') {
      const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
      const x = Math.max(0,action.x + dx/zoom);
      const y = Math.max(0,action.y + dy/zoom);
      action.element.style.left = x + 'px';
      action.element.style.top = y + 'px';
      const temporary = clone(mapData);
      temporary.layout[action.id] = {...(temporary.layout[action.id] || {}),x,y};
      const previous = mapData;
      mapData = temporary;
      updateEdgesForScene(action.id);
      mapData = previous;
      action.next = {x,y};
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
    const worldX = (point.clientX-rect.left-ui.view.x)/zoom;
    const worldY = (point.clientY-rect.top-ui.view.y)/zoom;
    action.dragX = Math.max(0,worldX-action.grabOffsetX);
    action.dragY = Math.max(0,worldY-action.grabOffsetY);
    const draggedNode = nodesLayer.querySelector('[data-node-id="' + CSS.escape(action.id) + '"]');
    if (draggedNode) {
      draggedNode.style.left = action.dragX + 'px';
      draggedNode.style.top = action.dragY + 'px';
    }
    reorderAtPointer(point);
    drawEdges();
  }

  function finishD3NodeDrag(event) {
    const action = pointerAction;
    if (!action || (action.type !== 'node' && action.type !== 'reorder')) return;
    const sourceType = event && event.sourceEvent ? event.sourceEvent.type : '';
    const canceled = sourceType === 'touchcancel' || sourceType === 'pointercancel';
    if (canceled) {
      if (action.type === 'reorder') cancelReorderAction(action);
      else {
        pointerAction = null;
        renderNodes();
        drawEdges();
      }
      return;
    }

    pointerAction = null;
    if (action.active) ignoreClickUntil = Date.now()+260;
    if (action.type === 'node' && action.active && action.next) {
      const next = clone(mapData);
      next.layout[action.id] = {...(next.layout[action.id] || {}),x:action.next.x,y:action.next.y};
      mapData = next;
      api.setDirectorNodeMap(mapData);
      rebuildD3NodeQuadtree();
      drawEdges();
      saveUIState();
    } else if (action.type === 'reorder') {
      render();
      if (action.changed) setStatus(t('Порядок сцен обновлён.'));
    }
  }

  async function setupD3NodeDrag() {
    if (d3LoadPromise) return d3LoadPromise;
    d3LoadPromise = Promise.all([
      importModuleWithTimeout('https://esm.sh/d3-drag@3.0.0',10000),
      importModuleWithTimeout('https://esm.sh/d3-selection@3.0.0',10000),
      importModuleWithTimeout('https://esm.sh/d3-quadtree@3.0.1',10000)
    ]).then(([dragModule,selectionModule,spatialModule]) => {
      const drag = dragModule.drag;
      d3Select = selectionModule.select;
      d3Quadtree = spatialModule.quadtree;
      if (typeof drag !== 'function' || typeof d3Select !== 'function' || typeof d3Quadtree !== 'function') {
        throw new Error('D3 drag, selection or quadtree export is unavailable');
      }
      d3DragBehavior = drag()
        .container(() => viewport)
        .filter(event => {
          const target = event.target;
          if (!target || !target.closest || !target.closest('[data-node-id]')) return false;
          if (target.closest('button,input,textarea,select') || connectMode || spaceDown) return false;
          return event.button == null || event.button === 0;
        })
        .on('start',startD3NodeDrag)
        .on('drag',moveD3NodeDrag)
        .on('end',finishD3NodeDrag);
      d3DragReady = true;
      rebuildD3NodeQuadtree();
      bindD3NodeDrag();
      const indicator = root && root.querySelector('[data-engine-status]');
      if (indicator) {
        indicator.textContent = 'D3 DRAG 3.0.0 / QUADTREE 3.0.1';
        indicator.title = 'D3 drag 3.0.0 + D3 quadtree 3.0.1';
      }
      setStatus('D3 drag 3.0.0 / D3 Quadtree 3.0.1');
      return true;
    }).catch(error => {
      d3DragReady = false;
      d3Select = null;
      d3DragBehavior = null;
      d3Quadtree = null;
      d3NodeIndex = null;
      const indicator = root && root.querySelector('[data-engine-status]');
      if (indicator) {
        indicator.textContent = 'POINTER EVENTS / FALLBACK';
        indicator.title = 'D3 could not be loaded; native Pointer Events remain active';
      }
      setStatus('D3 недоступен — используется Pointer Events.');
      console.warn('FIELD CUT D3 drag initialization failed; native fallback remains active.',error);
      return false;
    });
    return d3LoadPromise;
  }

  const EDGE_LANE_GAP = 34;
  const EDGE_LANE_CLEARANCE = 38;
  const EDGE_TRACK_GAP = 14;
  const EDGE_PORT_INSET = 16;
  const EDGE_NODE_CLEARANCE = 10;
  const EDGE_ESCAPE = 18;
  const EDGE_ROUTE_MARGIN = 64;
  let fitFrame = 0;
  let fitPending = false;
  let lastSceneSignature = null;
  let needsInitialFit = (ui.viewFitVersion || 0) < 2;

  function getConnectionLanePlan(scenes) {
    const indexById = new Map(scenes.map((scene,index) => [scene.id,index]));
    const layouts = scenes.map(scene => layoutForDisplay(scene.id));
    const minTop = layouts.reduce((value,point) => Math.min(value,point.y),Infinity);
    const maxBottom = layouts.reduce((value,point) => Math.max(value,point.y + NODE_H),-Infinity);
    const edges = [];

    for (let index=0; index<scenes.length-1; index++) {
      edges.push({
        key:'primary:' + index,
        primary:true,
        primaryIndex:index,
        fromSceneId:scenes[index].id,
        toSceneId:scenes[index+1].id,
        fromIndex:index,
        toIndex:index+1,
        side:'bottom'
      });
    }

    if (showConnections) {
      (mapData.connections || []).forEach(connection => {
        if (!indexById.has(connection.fromSceneId) || !indexById.has(connection.toSceneId)) return;
        const fromIndex = indexById.get(connection.fromSceneId);
        const toIndex = indexById.get(connection.toSceneId);
        edges.push({
          key:'connection:' + connection.id,
          connectionId:connection.id,
          primary:false,
          fromSceneId:connection.fromSceneId,
          toSceneId:connection.toSceneId,
          fromIndex,
          toIndex,
          side:toIndex < fromIndex ? 'top' : 'bottom',
          connection
        });
      });
    }

    const endpointGroups = new Map();
    edges.forEach(edge => {
      const startKey = edge.fromSceneId + '\u0000' + edge.side;
      const endKey = edge.toSceneId + '\u0000' + edge.side;
      if (!endpointGroups.has(startKey)) endpointGroups.set(startKey,[]);
      if (!endpointGroups.has(endKey)) endpointGroups.set(endKey,[]);
      endpointGroups.get(startKey).push({edge,role:'from',otherIndex:edge.toIndex});
      endpointGroups.get(endKey).push({edge,role:'to',otherIndex:edge.fromIndex});
    });

    endpointGroups.forEach((endpoints,key) => {
      const separator = key.lastIndexOf('\u0000');
      const sceneId = key.slice(0,separator);
      const side = key.slice(separator+1);
      const layout = layoutForDisplay(sceneId);
      endpoints.sort((a,b) =>
        a.otherIndex-b.otherIndex ||
        a.edge.key.localeCompare(b.edge.key) ||
        a.role.localeCompare(b.role)
      );
      const count = endpoints.length;
      endpoints.forEach((endpoint,index) => {
        const offset = count === 1
          ? NODE_W/2
          : EDGE_PORT_INSET + index*(NODE_W-EDGE_PORT_INSET*2)/(count-1);
        endpoint.edge[endpoint.role + 'Point'] = {
          x:layout.x + offset,
          y:layout.y + (side === 'top' ? 0 : NODE_H)
        };
      });
    });

    const laneEnds = {top:[],bottom:[]};
    ['top','bottom'].forEach(side => {
      const sideEdges = edges.filter(edge => edge.side === side).sort((a,b) =>
        Math.min(a.fromPoint.x,a.toPoint.x)-Math.min(b.fromPoint.x,b.toPoint.x) ||
        Math.max(a.fromPoint.x,a.toPoint.x)-Math.max(b.fromPoint.x,b.toPoint.x) ||
        a.key.localeCompare(b.key)
      );
      sideEdges.forEach(edge => {
        const startX = Math.min(edge.fromPoint.x,edge.toPoint.x);
        const endX = Math.max(edge.fromPoint.x,edge.toPoint.x);
        let lane = 0;
        while (lane < laneEnds[side].length && startX <= laneEnds[side][lane] + EDGE_TRACK_GAP) lane++;
        if (lane === laneEnds[side].length) laneEnds[side].push(endX);
        else laneEnds[side][lane] = endX;
        edge.lane = lane;
        edge.laneY = side === 'top'
          ? minTop - EDGE_LANE_CLEARANCE - lane*EDGE_LANE_GAP
          : maxBottom + EDGE_LANE_CLEARANCE + lane*EDGE_LANE_GAP;
      });
    });

    const byId = new Map();
    const primaryByIndex = new Map();
    edges.forEach(edge => {
      if (edge.primary) primaryByIndex.set(edge.primaryIndex,edge);
      else byId.set(edge.connectionId,edge);
    });

    return {
      edges,
      byId,
      primaryByIndex,
      backwardCount:laneEnds.top.length,
      forwardCount:laneEnds.bottom.length,
      minTop:Number.isFinite(minTop) ? minTop : 0,
      maxBottom:Number.isFinite(maxBottom) ? maxBottom : 0
    };
  }

  function getMapBounds(scenes,lanePlan) {
    if (!scenes.length) return {minX:-EDGE_ROUTE_MARGIN,maxX:1600,minY:-EDGE_ROUTE_MARGIN,maxY:900};
    const layouts = scenes.map(scene => layoutForDisplay(scene.id));
    const minNodeX = layouts.reduce((value,point) => Math.min(value,point.x),Infinity);
    const maxNodeX = layouts.reduce((value,point) => Math.max(value,point.x + NODE_W),-Infinity);
    const minNodeY = layouts.reduce((value,point) => Math.min(value,point.y),Infinity);
    const maxNodeY = layouts.reduce((value,point) => Math.max(value,point.y + NODE_H),-Infinity);
    const topLaneY = lanePlan.backwardCount
      ? lanePlan.minTop - EDGE_LANE_CLEARANCE - (lanePlan.backwardCount-1)*EDGE_LANE_GAP
      : minNodeY;
    const bottomLaneY = lanePlan.forwardCount
      ? lanePlan.maxBottom + EDGE_LANE_CLEARANCE + (lanePlan.forwardCount-1)*EDGE_LANE_GAP
      : maxNodeY;
    return {
      minX:minNodeX-EDGE_ROUTE_MARGIN,
      maxX:maxNodeX+EDGE_ROUTE_MARGIN,
      minY:Math.min(minNodeY,topLaneY)-EDGE_ROUTE_MARGIN,
      maxY:Math.max(maxNodeY,bottomLaneY)+EDGE_ROUTE_MARGIN
    };
  }

  function drawEdges() {
    if (!svgLayer || !world) return;
    const scenes = getScenes();
    const lanePlan = getConnectionLanePlan(scenes);
    const bounds = getMapBounds(scenes,lanePlan);
    const obstacles = scenes.map(scene => {
      const point = layoutForDisplay(scene.id);
      return {
        left:point.x-EDGE_NODE_CLEARANCE,
        top:point.y-EDGE_NODE_CLEARANCE,
        right:point.x+NODE_W+EDGE_NODE_CLEARANCE,
        bottom:point.y+NODE_H+EDGE_NODE_CLEARANCE
      };
    });

    const jobs = lanePlan.edges.map(edge => {
      const sign = edge.side === 'top' ? -1 : 1;
      const start = edge.fromPoint;
      const end = edge.toPoint;
      return {
        edge,
        sign,
        start,
        end,
        startStub:{x:start.x,y:start.y + sign*EDGE_ESCAPE},
        endStub:{x:end.x,y:end.y + sign*EDGE_ESCAPE},
        laneStart:{x:start.x,y:edge.laneY},
        laneEnd:{x:end.x,y:edge.laneY}
      };
    });

    const needsRouter = jobs.some(job =>
      segmentBlocked(job.startStub,job.laneStart,obstacles) ||
      segmentBlocked(job.laneEnd,job.endStub,obstacles)
    );
    const router = needsRouter ? createOrthogonalRouter(jobs,obstacles,bounds) : null;

    world.style.width = Math.max(1600,bounds.maxX+320) + 'px';
    world.style.height = Math.max(900,bounds.maxY+320) + 'px';
    const svgLeft = bounds.minX;
    const svgTop = bounds.minY;
    const svgWidth = Math.max(1,bounds.maxX-bounds.minX);
    const svgHeight = Math.max(1,bounds.maxY-bounds.minY);
    svgLayer.style.left = svgLeft + 'px';
    svgLayer.style.top = svgTop + 'px';
    svgLayer.style.width = svgWidth + 'px';
    svgLayer.style.height = svgHeight + 'px';
    svgLayer.setAttribute('width',svgWidth);
    svgLayer.setAttribute('height',svgHeight);
    svgLayer.setAttribute('viewBox',svgLeft + ' ' + svgTop + ' ' + svgWidth + ' ' + svgHeight);

    const activeIds = new Set([hoveredSceneId || pinnedSceneId || connectSourceId,connectMode ? connectSourceId : null].filter(Boolean));
    const mainMarkup = [];
    const extras = [];

    jobs.forEach(job => {
      const edge = job.edge;
      const curve = makeLaneCurve(job,obstacles,router);
      if (edge.primary) {
        mainMarkup.push('<path class="dmap-edge dmap-primary-edge" data-edge-role="line" data-primary-from="' +
          esc(edge.fromSceneId) + '" data-primary-to="' + esc(edge.toSceneId) + '" d="' + curve.path +
          '" fill="none" stroke="#76645b" stroke-width="2.1" opacity=".8"></path>');
        mainMarkup.push('<path class="dmap-edge-arrow dmap-primary-arrow" data-edge-role="arrow" data-primary-from="' +
          esc(edge.fromSceneId) + '" data-primary-to="' + esc(edge.toSceneId) + '" d="' +
          curve.arrow + '" fill="#a28d82"></path>');
        return;
      }

      const connection = edge.connection;
      const type = getType(connection.type);
      const color = connection.color || type.color;
      const related = !activeIds.size || activeIds.has(connection.fromSceneId) || activeIds.has(connection.toSceneId);
      const selected = connection.id === selectedConnectionId;
      const opacity = selected ? '1' : (activeIds.size && !related ? '.13' : '.85');
      extras.push('<path class="dmap-edge dmap-extra-edge-hit" data-connection-id="' + esc(connection.id) +
        '" data-edge-role="hit" d="' + curve.path + '" fill="none" stroke="transparent" stroke-width="14" pointer-events="stroke"></path>');
      extras.push('<path class="dmap-edge dmap-extra-edge' + (selected ? ' is-selected' : '') +
        '" data-connection-id="' + esc(connection.id) + '" data-edge-role="line" d="' + curve.path +
        '" fill="none" stroke="' + color + '" stroke-width="' + (selected ? '3.2' : '2.25') +
        '" stroke-dasharray="' + esc(type.dash) + '" opacity="' + opacity + '" pointer-events="none"></path>');
      if (connection.directed) {
        extras.push('<path class="dmap-edge-arrow" data-connection-id="' + esc(connection.id) +
          '" data-edge-role="arrow" d="' + curve.arrow + '" fill="' + color + '" opacity="' + opacity +
          '" pointer-events="all"></path>');
      }
      if (connection.label) {
        extras.push('<text class="dmap-edge-label" data-connection-id="' + esc(connection.id) +
          '" data-edge-role="label" x="' + curve.label.x + '" y="' + curve.label.y +
          '" text-anchor="middle" fill="' + color + '" opacity="' + opacity + '">' +
          esc(connection.label) + '</text>');
      }
    });

    root.querySelector('[data-primary-edges]').innerHTML = mainMarkup.join('');
    root.querySelector('[data-extra-edges]').innerHTML = extras.join('');
  }

  function updateEdgesForScene() {
    // All links use shared outer lanes. Moving one node can change the global
    // bounds, so redraw all paths instead of updating only incident edges.
    drawEdges();
  }

  function segmentBlocked(a,b,obstacles) {
    if (Math.abs(a.x-b.x) < 0.01) {
      const x = (a.x+b.x)/2;
      const minY = Math.min(a.y,b.y), maxY = Math.max(a.y,b.y);
      return obstacles.some(rect =>
        x > rect.left && x < rect.right &&
        maxY > rect.top && minY < rect.bottom
      );
    }
    if (Math.abs(a.y-b.y) < 0.01) {
      const y = (a.y+b.y)/2;
      const minX = Math.min(a.x,b.x), maxX = Math.max(a.x,b.x);
      return obstacles.some(rect =>
        y > rect.top && y < rect.bottom &&
        maxX > rect.left && minX < rect.right
      );
    }
    return true;
  }

  function pointBlocked(point,obstacles) {
    return obstacles.some(rect =>
      point.x > rect.left && point.x < rect.right &&
      point.y > rect.top && point.y < rect.bottom
    );
  }

  function createOrthogonalRouter(jobs,obstacles,bounds) {
    return {
      route(start,goal,preferredSign) {
        if (!segmentBlocked(start,goal,obstacles)) return [{x:start.x,y:start.y},{x:goal.x,y:goal.y}];

        const candidates = new Set([start.x]);
        obstacles.forEach(rect => {
          candidates.add(rect.left-12);
          candidates.add(rect.right+12);
        });
        candidates.add(bounds.minX-16);
        candidates.add(bounds.maxX+16);
        // Keep the search bounded even when nodes were moved far apart.
        for (let distance=32; distance<=320; distance+=32) {
          candidates.add(start.x-distance);
          candidates.add(start.x+distance);
        }

        const ordered = [...candidates]
          .filter(Number.isFinite)
          .sort((a,b) => Math.abs(a-start.x)-Math.abs(b-start.x) || a-b);

        for (const x of ordered) {
          const points = [
            {x:start.x,y:start.y},
            {x,y:start.y},
            {x,y:goal.y},
            {x:goal.x,y:goal.y}
          ];
          let blocked = false;
          for (let index=1; index<points.length; index++) {
            if (segmentBlocked(points[index-1],points[index],obstacles)) {
              blocked = true;
              break;
            }
          }
          if (!blocked) return simplifyRoutePoints(points);
        }
        return null;
      }
    };
  }

  function simplifyRoutePoints(points) {
    const clean = [];
    points.forEach(point => {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      const previous = clean[clean.length-1];
      if (previous && Math.abs(previous.x-point.x)<0.01 && Math.abs(previous.y-point.y)<0.01) return;
      clean.push({x:point.x,y:point.y});
      while (clean.length >= 3) {
        const a = clean[clean.length-3];
        const b = clean[clean.length-2];
        const c = clean[clean.length-1];
        const sameX = Math.abs(a.x-b.x)<0.01 && Math.abs(b.x-c.x)<0.01;
        const sameY = Math.abs(a.y-b.y)<0.01 && Math.abs(b.y-c.y)<0.01;
        if (sameX || sameY) clean.splice(clean.length-2,1);
        else break;
      }
    });
    return clean;
  }

  function routeOrthogonalLeg(start,goal,obstacles,router,preferredSign) {
    if (!segmentBlocked(start,goal,obstacles)) return [start,goal];
    if (router) {
      const routed = router.route(start,goal,preferredSign);
      if (routed && routed.length) return routed;
    }
    return [start,goal];
  }

  function roundedOrthogonalPath(points) {
    const route = simplifyRoutePoints(points);
    if (!route.length) return '';
    if (route.length === 1) return 'M ' + route[0].x + ' ' + route[0].y;
    let path = 'M ' + route[0].x + ' ' + route[0].y;
    for (let index=1; index<route.length-1; index++) {
      const previous = route[index-1];
      const current = route[index];
      const next = route[index+1];
      const beforeLength = Math.hypot(previous.x-current.x,previous.y-current.y);
      const afterLength = Math.hypot(next.x-current.x,next.y-current.y);
      const radius = Math.min(12,beforeLength/2,afterLength/2);
      if (radius < 1) {
        path += ' L ' + current.x + ' ' + current.y;
        continue;
      }
      const before = {
        x:current.x+(previous.x-current.x)/beforeLength*radius,
        y:current.y+(previous.y-current.y)/beforeLength*radius
      };
      const after = {
        x:current.x+(next.x-current.x)/afterLength*radius,
        y:current.y+(next.y-current.y)/afterLength*radius
      };
      path += ' L ' + before.x + ' ' + before.y +
        ' Q ' + current.x + ' ' + current.y + ' ' + after.x + ' ' + after.y;
    }
    const last = route[route.length-1];
    path += ' L ' + last.x + ' ' + last.y;
    return path;
  }

  function makeLaneCurve(job,obstacles,router) {
    const sign = job.sign;
    const startRoute = routeOrthogonalLeg(job.startStub,job.laneStart,obstacles,router,sign);
    const endRoute = routeOrthogonalLeg(job.laneEnd,job.endStub,obstacles,router,-sign);
    const points = simplifyRoutePoints([
      job.start,
      job.startStub,
      ...startRoute.slice(1),
      job.laneEnd,
      ...endRoute.slice(1),
      job.end
    ]);
    const previous = points.length > 1 ? points[points.length-2] : job.endStub;
    const tangentX = job.end.x-previous.x;
    const tangentY = job.end.y-previous.y;
    const tangentLength = Math.hypot(tangentX,tangentY) || 1;
    const ux = tangentX/tangentLength;
    const uy = tangentY/tangentLength;
    const px = -uy, py = ux;
    const baseX = job.end.x-ux*11;
    const baseY = job.end.y-uy*11;
    const arrow = 'M ' + job.end.x + ' ' + job.end.y +
      ' L ' + (baseX+px*5) + ' ' + (baseY+py*5) +
      ' L ' + (baseX-px*5) + ' ' + (baseY-py*5) + ' Z';
    return {
      path:roundedOrthogonalPath(points),
      arrow,
      start:job.start,
      end:job.end,
      label:{x:(job.start.x+job.end.x)/2,y:job.edge.laneY+(job.edge.side === 'top' ? -8 : 15)}
    };
  }

  function getRelatedSceneIds() {
    const activeIds = new Set([hoveredSceneId || pinnedSceneId || connectSourceId, connectMode ? connectSourceId : null].filter(Boolean));
    const ids = new Set(activeIds);
    if (!activeIds.size) return {active:false,ids};
    (mapData.connections || []).forEach(connection => {
      if (activeIds.has(connection.fromSceneId)) ids.add(connection.toSceneId);
      if (activeIds.has(connection.toSceneId)) ids.add(connection.fromSceneId);
    });
    return {active:true,ids};
  }

  function applyHighlight() {
    if (!nodesLayer) return;
    const related = getRelatedSceneIds();
    nodesLayer.querySelectorAll('[data-node-id]').forEach(node => {
      const id = node.dataset.nodeId;
      node.classList.toggle('is-active', id === (hoveredSceneId || pinnedSceneId || connectSourceId));
      node.classList.toggle('is-related', related.ids.has(id));
      node.classList.toggle('is-connect-target', !!(connectMode && connectSourceId && id !== connectSourceId && id !== hoveredSceneId));
      node.classList.toggle('is-dimmed', related.active && !related.ids.has(id) && !(connectMode && connectSourceId));
    });
    drawEdges();
  }

  function onPointerOver(event) {
    const node = event.target.closest('[data-node-id]');
    if (!node || node.contains(event.relatedTarget)) return;
    hoveredSceneId = node.dataset.nodeId;
    applyHighlight();
  }

  function onPointerOut(event) {
    const node = event.target.closest('[data-node-id]');
    if (!node || node.contains(event.relatedTarget)) return;
    hoveredSceneId = null;
    applyHighlight();
  }

  function onViewportClick(event) {
    if (Date.now() < ignoreClickUntil) return;
    const orderButton = event.target.closest('[data-node-order]');
    if (orderButton) {
      const sceneId = orderButton.dataset.orderScene;
      const delta = Number(orderButton.dataset.nodeOrder);
      if (sceneId && (delta === -1 || delta === 1) && !orderButton.disabled) api.moveScene(sceneId,delta);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const menuButton = event.target.closest('[data-node-menu]');
    if (menuButton) {
      const rect = menuButton.getBoundingClientRect();
      showMenu(rect.right,rect.bottom,{sceneId:menuButton.dataset.nodeMenu});
      event.preventDefault();
      return;
    }
    const node = event.target.closest('[data-node-id]');
    if (node) {
      const id = node.dataset.nodeId;
      if (event.target.closest('input,button')) return;
      if (connectMode) {
        chooseConnectionNode(id);
        return;
      }
      if (reorderMode) return;
      pinnedSceneId = pinnedSceneId === id ? null : id;
      selectedConnectionId = null;
      applyHighlight();
      return;
    }
    if (!event.target.closest('[data-connection-id]')) clearSelection();
  }

  function onNodeKeyDown(event) {
    const node = event.target.closest('[data-node-id]');
    if (!node || event.target.closest('input,button,textarea,select') || event.key !== 'Enter') return;
    event.preventDefault();
    const id = node.dataset.nodeId;
    if (connectMode) {
      chooseConnectionNode(id);
      return;
    }
    if (reorderMode) return;
    pinnedSceneId = pinnedSceneId === id ? null : id;
    selectedConnectionId = null;
    applyHighlight();
  }

  function onNodeInput(event) {
    const input = event.target.closest('[data-node-title]');
    if (!input) return;
    api.renameScene(input.dataset.nodeTitle, input.value);
  }

  function onViewportPointerDown(event) {
    if (event.button === 1 || (event.button === 0 && spaceDown)) {
      pointerAction = {
        type:'pan',
        pointerId:event.pointerId,
        startX:event.clientX,
        startY:event.clientY,
        x:ui.view.x,
        y:ui.view.y,
        active:false
      };
      viewport.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const node = event.target.closest('[data-node-id]');
    if (node) {
      if (d3DragReady) return;
      if (event.button !== 0 || event.target.closest('button,input,textarea,select')) return;
      if (connectMode) return;
      if (!reorderMode && !spaceDown) {
        const id = node.dataset.nodeId;
        const position = layoutFor(id);
        pointerAction = {
          type:'node',
          pointerId:event.pointerId,
          id,
          element:node,
          startX:event.clientX,
          startY:event.clientY,
          x:position.x,
          y:position.y,
          active:false
        };
        node.setPointerCapture(event.pointerId);
        event.preventDefault();
      } else if (reorderMode) {
        const nodeRect = node.getBoundingClientRect();
        const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
        pointerAction = {
          type:'reorder',
          pointerId:event.pointerId,
          id:node.dataset.nodeId,
          startX:event.clientX,
          startY:event.clientY,
          grabOffsetX:(event.clientX-nodeRect.left)/zoom,
          grabOffsetY:(event.clientY-nodeRect.top)/zoom,
          dragX:layoutFor(node.dataset.nodeId).x,
          dragY:layoutFor(node.dataset.nodeId).y,
          startOrder:getScenes().map(scene => scene.id),
          active:false,
          changed:false
        };
        viewport.setPointerCapture(event.pointerId);
        event.preventDefault();
      }
      return;
    }
  }

  function onPointerMove(event) {
    if (!pointerAction || event.pointerId !== pointerAction.pointerId) return;
    const dx = event.clientX - pointerAction.startX;
    const dy = event.clientY - pointerAction.startY;
    if (!pointerAction.active && Math.hypot(dx,dy) > 4) pointerAction.active = true;
    if (pointerAction.type === 'window') {
      ui.left = pointerAction.left + dx;
      ui.top = pointerAction.top + dy;
      const width = root.getBoundingClientRect().width;
      const height = root.getBoundingClientRect().height;
      ui.left = Math.min(window.innerWidth-width-8, Math.max(8, ui.left));
      ui.top = Math.min(window.innerHeight-height-8, Math.max(8, ui.top));
      root.style.left = ui.left + 'px';
      root.style.top = ui.top + 'px';
      return;
    }
    if (!pointerAction.active) return;
    if (pointerAction.type === 'pan') {
      ui.view.x = pointerAction.x + dx;
      ui.view.y = pointerAction.y + dy;
      applyView();
    } else if (pointerAction.type === 'node') {
      const x = Math.max(0, pointerAction.x + dx / ui.view.zoom);
      const y = Math.max(0, pointerAction.y + dy / ui.view.zoom);
      pointerAction.element.style.left = x + 'px';
      pointerAction.element.style.top = y + 'px';
      const temp = clone(mapData);
      temp.layout[pointerAction.id] = {...(temp.layout[pointerAction.id] || {}),x,y};
      const previous = mapData;
      mapData = temp;
      updateEdgesForScene(pointerAction.id);
      mapData = previous;
      pointerAction.next = {x,y};
    } else if (pointerAction.type === 'reorder') {
      const rect = viewport.getBoundingClientRect();
      const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
      const worldX = (event.clientX-rect.left-ui.view.x)/zoom;
      const worldY = (event.clientY-rect.top-ui.view.y)/zoom;
      pointerAction.dragX = Math.max(0,worldX-pointerAction.grabOffsetX);
      pointerAction.dragY = Math.max(0,worldY-pointerAction.grabOffsetY);
      const draggedNode = Array.from(nodesLayer.querySelectorAll('[data-node-id]'))
        .find(node => node.dataset.nodeId === pointerAction.id);
      if (draggedNode) {
        draggedNode.style.left = pointerAction.dragX + 'px';
        draggedNode.style.top = pointerAction.dragY + 'px';
      }
      reorderAtPointer(event);
      drawEdges();
    }
  }

  function findSceneAtWorldPoint(worldX,worldY,excludeId,scenes) {
    if (d3NodeIndex && typeof d3NodeIndex.visit === 'function') {
      const minX = worldX-NODE_W/2;
      const maxX = worldX+NODE_W/2;
      const minY = worldY-NODE_H/2;
      const maxY = worldY+NODE_H/2;
      let target = null;
      let targetIndex = -1;
      const indexById = new Map(scenes.map((scene,index) => [scene.id,index]));
      d3NodeIndex.visit((quadrant,x0,y0,x1,y1) => {
        if (x0 > maxX || x1 < minX || y0 > maxY || y1 < minY) return true;
        if (!quadrant.length) {
          for (let leaf=quadrant; leaf; leaf=leaf.next) {
            const point = leaf.data;
            if (!point || point.id === excludeId) continue;
            if (worldX < point.x-NODE_W/2 || worldX > point.x+NODE_W/2 ||
                worldY < point.y-NODE_H/2 || worldY > point.y+NODE_H/2) continue;
            const index = indexById.get(point.id);
            if (index != null && index > targetIndex) {
              target = point.id;
              targetIndex = index;
            }
          }
        }
        return false;
      });
      return target ? getScene(target) : null;
    }

    // Native fallback uses the same exact rectangle semantics when D3 is unavailable.
    for (let index=scenes.length-1; index>=0; index--) {
      const scene = scenes[index];
      if (scene.id === excludeId) continue;
      const point = layoutFor(scene.id);
      if (worldX >= point.x && worldX <= point.x+NODE_W &&
          worldY >= point.y && worldY <= point.y+NODE_H) return scene;
    }
    return null;
  }

  function reorderAtPointer(event) {
    const action = pointerAction;
    const viewportRect = viewport.getBoundingClientRect();
    const zoom = Math.max(MIN_ZOOM,ui.view.zoom || 1);
    const worldX = (event.clientX-viewportRect.left-ui.view.x)/zoom;
    const worldY = (event.clientY-viewportRect.top-ui.view.y)/zoom;
    const scenes = getScenes();
    const target = findSceneAtWorldPoint(worldX,worldY,action.id,scenes);
    if (!target) return;

    const midpoint = layoutFor(target.id).x + NODE_W/2;
    const deadZone = Math.min(NODE_W*0.06,12/zoom);
    let after;
    if (worldX < midpoint-deadZone) after = false;
    else if (worldX > midpoint+deadZone) after = true;
    else return;

    const sourceIndex = scenes.findIndex(scene => scene.id === action.id);
    const targetIndex = scenes.findIndex(scene => scene.id === target.id);
    if (sourceIndex < 0 || targetIndex < 0) return;

    // Calculate the final index after source removal. Do not issue no-op
    // reorder calls while the pointer remains on the already-correct side.
    const resultingIndex = targetIndex + (after ? 1 : 0) - (sourceIndex < targetIndex ? 1 : 0);
    if (resultingIndex === sourceIndex) return;

    if (api.reorderScene(action.id,target.id,after)) action.changed = true;
  }

  function onPointerUp(event) {
    if (!pointerAction || event.pointerId !== pointerAction.pointerId) return;
    const action = pointerAction;
    pointerAction = null;
    if (action.active) ignoreClickUntil = Date.now() + 260;
    if (action.type === 'node' && action.active && action.next) {
      const next = clone(mapData);
      next.layout[action.id] = {...(next.layout[action.id] || {}),x:action.next.x,y:action.next.y};
      mapData = next;
      api.setDirectorNodeMap(mapData);
      rebuildD3NodeQuadtree();
      drawEdges();
      saveUIState();
    } else if (action.type === 'pan' && action.active) {
      saveUIState();
    } else if (action.type === 'reorder') {
      // The source node follows the pointer while dragging; on release it
      // settles into its committed order slot.
      render();
      if (action.changed) setStatus(t('Порядок сцен обновлён.'));
    } else if (action.type === 'window') {
      saveUIState();
    }
  }

  function cancelReorderAction(action) {
    if (!action || action.type !== 'reorder') return false;
    pointerAction = null;
    if (action.active && Array.isArray(action.startOrder)) {
      api.setSceneOrder(action.startOrder);
      ignoreClickUntil = Date.now() + 260;
      setStatus(t('Перестановка отменена.'));
    }
    return true;
  }

  function onPointerCancel(event) {
    if (!pointerAction || event.pointerId !== pointerAction.pointerId) return;
    if (pointerAction.type === 'reorder') {
      cancelReorderAction(pointerAction);
      return;
    }
    onPointerUp(event);
  }

  function onWheel(event) {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      zoomAt(event.clientX - rect.left,event.clientY - rect.top,event.deltaY < 0 ? 1.12 : 1/1.12);
      return;
    }
    const deltaX = event.shiftKey ? event.deltaY : event.deltaX;
    const deltaY = event.shiftKey ? 0 : event.deltaY;
    if (!deltaX && !deltaY) return;
    event.preventDefault();
    ui.view.x -= deltaX;
    ui.view.y -= deltaY;
    applyView();
    saveUIState();
  }

  function zoomAt(x,y,factor) {
    const oldZoom = ui.view.zoom || 1;
    const nextZoom = Math.min(MAX_ZOOM,Math.max(MIN_ZOOM,oldZoom*factor));
    const worldX = (x-ui.view.x)/oldZoom;
    const worldY = (y-ui.view.y)/oldZoom;
    ui.view.zoom = nextZoom;
    ui.view.x = x-worldX*nextZoom;
    ui.view.y = y-worldY*nextZoom;
    applyView();
    saveUIState();
  }

  function focusScene(sceneId) {
    const point = layoutFor(sceneId);
    const zoom = ui.view.zoom || 1;
    ui.view.x = viewport.clientWidth/2 - (point.x + NODE_W/2)*zoom;
    ui.view.y = viewport.clientHeight/2 - (point.y + NODE_H/2)*zoom;
    applyView();
    saveUIState();
  }

  function getSceneSignature() {
    return getScenes().map(scene => scene.id).join('\u001f');
  }

  function fitInitialViewIfNeeded() {
    if ((!needsInitialFit && !fitPending) || !root || root.hidden || !getScenes().length) return;
    scheduleFitToView();
  }

  function scheduleFitToView() {
    fitPending = true;
    if (fitFrame) cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      if (root && !root.hidden) fitToView();
    });
  }

  function fitToView() {
    const scenes = getScenes();
    if (!scenes.length || !viewport || !viewport.clientWidth || !viewport.clientHeight) return;
    const lanes = getConnectionLanePlan(scenes);
    const bounds = getMapBounds(scenes,lanes);
    const width = Math.max(1,viewport.clientWidth-96);
    const height = Math.max(1,viewport.clientHeight-96);
    const contentWidth = Math.max(1,bounds.maxX-bounds.minX);
    const contentHeight = Math.max(1,bounds.maxY-bounds.minY);
    const zoom = Math.min(1.35,width/contentWidth,height/contentHeight);
    ui.view.zoom = Math.max(MIN_ZOOM,zoom);
    const centerX = (bounds.minX+bounds.maxX)/2;
    const centerY = (bounds.minY+bounds.maxY)/2;
    ui.view.x = viewport.clientWidth/2-centerX*ui.view.zoom;
    ui.view.y = viewport.clientHeight/2-centerY*ui.view.zoom;
    needsInitialFit = false;
    fitPending = false;
    ui.viewFitVersion = 2;
    applyView();
    saveUIState();
  }

  function autoArrange() {
    const scenes = getScenes();
    if (!scenes.length) return;
    const next = clone(mapData);
    scenes.forEach((scene,index) => {
      const previous = next.layout[scene.id] || {};
      next.layout[scene.id] = {...previous,x:72 + index*GRID_X,y:100};
    });
    mapData = next;
    api.setDirectorNodeMap(mapData);
    render();
    fitToView();
    setStatus(t('Ноды расположены в основном порядке.'));
  }

  function startConnectionMode() {
    reorderMode = false;
    pinnedSceneId = null;
    hoveredSceneId = null;
    connectMode = true;
    connectSourceId = null;
    selectedConnectionId = null;
    updateToolbar();
    renderNodes();
    setStatus(t('Выбери исходную сцену, затем целевую.'));
  }

  function cancelConnectionMode() {
    connectMode = false;
    connectSourceId = null;
    updateToolbar();
    applyHighlight();
  }

  function chooseConnectionNode(id) {
    if (!connectSourceId) {
      connectSourceId = id;
      renderNodes();
      updateStatus();
      return;
    }
    if (connectSourceId === id) {
      api.toast(t('Нельзя соединить сцену с самой собой.'));
      return;
    }
    const from = connectSourceId;
    cancelConnectionMode();
    openConnectionDialog(null,from,id);
  }

  function renderConnectionPair() {
    if (!dialog) return;
    const from = getScene(dialog.dataset.fromId);
    const to = getScene(dialog.dataset.toId);
    const pair = dialog.querySelector('[data-connection-pair]');
    if (pair) pair.textContent = (from ? from.title : '—') + '  →  ' + (to ? to.title : '—');
  }

  function openConnectionDialog(connectionId,fromId,toId) {
    const existing = (mapData.connections || []).find(connection => connection.id === connectionId);
    dialog.dataset.connectionId = existing ? existing.id : '';
    dialog.dataset.fromId = existing ? existing.fromSceneId : fromId;
    dialog.dataset.toId = existing ? existing.toSceneId : toId;
    renderConnectionPair();
    fillConnectionTypes(existing ? existing.type : 'general');
    dialog.querySelector('[data-connection-label]').value = existing ? (existing.label || '') : '';
    dialog.querySelector('[data-connection-directed]').checked = existing
      ? !!existing.directed : !!getType('general').directed;
    const type = getType(existing ? existing.type : 'general');
    dialog.dataset.colorModified = existing && existing.color ? 'true' : 'false';
    dialog.querySelector('[data-connection-color]').value = existing && existing.color ? existing.color : type.color;
    dialog.querySelector('[data-delete-connection]').hidden = !existing;
    dialog.querySelector('[data-swap-direction]').hidden = !(existing && existing.directed);
    dialog.querySelector('[data-dialog-title]').textContent = existing ? t('Редактировать связь') : t('Настройка связи');
    dialog.showModal();
  }

  function onConnectionSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const connectionId = dialog.dataset.connectionId;
    const fromId = dialog.dataset.fromId;
    const toId = dialog.dataset.toId;
    if (!fromId || !toId || !getScene(fromId) || !getScene(toId)) {
      dialog.close();
      return;
    }
    const type = form.querySelector('[data-connection-type]').value;
    const nextConnection = {
      id:connectionId || makeId(),
      fromSceneId:fromId,
      toSceneId:toId,
      type,
      directed:form.querySelector('[data-connection-directed]').checked,
      label:form.querySelector('[data-connection-label]').value.trim().slice(0,120),
      color:form.querySelector('[data-connection-color]').value
    };
    const next = clone(mapData);
    const duplicate = next.connections.find(item => {
      if (item.id === connectionId || item.type !== nextConnection.type || item.directed !== nextConnection.directed || (item.label || '') !== nextConnection.label) return false;
      const existingColor = item.color || getType(item.type).color;
      if (existingColor !== nextConnection.color) return false;
      if (nextConnection.directed) return item.fromSceneId === fromId && item.toSceneId === toId;
      return (item.fromSceneId === fromId && item.toSceneId === toId) || (item.fromSceneId === toId && item.toSceneId === fromId);
    });
    if (duplicate) {
      api.toast(t('Такая связь уже существует.'));
      return;
    }
    const index = next.connections.findIndex(item => item.id === connectionId);
    if (index >= 0) next.connections[index] = nextConnection;
    else next.connections.push(nextConnection);
    mapData = next;
    api.setDirectorNodeMap(mapData);
    selectedConnectionId = nextConnection.id;
    dialog.close();
    render();
    scheduleFitToView();
    api.toast(t('Связь сохранена.'));
  }

  function deleteSelectedConnection() {
    const id = dialog.dataset.connectionId;
    if (!id) return;
    const next = clone(mapData);
    next.connections = next.connections.filter(connection => connection.id !== id);
    mapData = next;
    selectedConnectionId = null;
    api.setDirectorNodeMap(mapData);
    dialog.close();
    render();
    scheduleFitToView();
    api.toast(t('Связь удалена.'));
  }

  function onEdgeClick(event) {
    const edge = event.target.closest('[data-connection-id]');
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    const id = edge.dataset.connectionId;
    selectedConnectionId = id;
    const connection = mapData.connections.find(item => item.id === id);
    drawEdges();
    if (connection) openConnectionDialog(id);
  }

  function onEdgeContextMenu(event) {
    const edge = event.target.closest('[data-connection-id]');
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    selectedConnectionId = edge.dataset.connectionId;
    drawEdges();
    showMenu(event.clientX,event.clientY,{connectionId:selectedConnectionId});
  }

  function onContextMenu(event) {
    const node = event.target.closest('[data-node-id]');
    if (!node) return;
    event.preventDefault();
    showMenu(event.clientX,event.clientY,{sceneId:node.dataset.nodeId});
  }

  function showMenu(x,y,target) {
    menu.dataset.sceneId = target.sceneId || '';
    menu.dataset.connectionId = target.connectionId || '';
    const items = target.sceneId
      ? [
          ['edit',t('Редактировать сцену')],
          ['color',t('Изменить цвет нода')],
          ['connect',t('Добавить связь')],
          ['delete-scene',t('Удалить сцену')]
        ]
      : [
          ['edit-connection',t('Редактировать связь')],
          ['change-type',t('Изменить тип связи')],
          ['change-color',t('Изменить цвет связи')],
          ['change-direction',t('Изменить направление связи')],
          ['delete-connection',t('Удалить связь')]
        ];
    menu.innerHTML = items.map(item => '<button type="button" role="menuitem" data-menu-action="' + item[0] + '"' + (item[2] ? ' disabled aria-disabled="true"' : '') + '>' + esc(item[1]) + '</button>').join('');
    menu.hidden = false;
    const left = Math.min(window.innerWidth-220,Math.max(8,x));
    const top = Math.min(window.innerHeight-menu.offsetHeight-8,Math.max(8,y));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function hideMenu() {
    if (menu) menu.hidden = true;
  }

  function onMenuClick(event) {
    const button = event.target.closest('[data-menu-action]');
    if (!button) return;
    const action = button.dataset.menuAction;
    const sceneId = menu.dataset.sceneId;
    const connectionId = menu.dataset.connectionId;
    hideMenu();
    if (action === 'edit') {
      const input = nodesLayer.querySelector('[data-node-title="' + CSS.escape(sceneId) + '"]');
      if (input) { input.focus(); input.select(); }
    } else if (action === 'color') {
      colorTargetSceneId = sceneId;
      const current = layoutFor(sceneId).color || '#5a4b45';
      const color = document.querySelector('.dmap-hidden-color');
      color.value = current;
      color.click();
    } else if (action === 'connect') {
      reorderMode = false;
      pinnedSceneId = null;
      hoveredSceneId = null;
      selectedConnectionId = null;
      connectMode = true;
      connectSourceId = sceneId;
      updateToolbar();
      renderNodes();
      updateStatus();
    } else if (action === 'delete-scene') {
      api.deleteScene(sceneId);
    } else if (action === 'edit-connection') openConnectionDialog(connectionId);
    else if (action === 'change-type') { openConnectionDialog(connectionId); dialog.querySelector('[data-connection-type]').focus(); }
    else if (action === 'change-color') { openConnectionDialog(connectionId); dialog.querySelector('[data-connection-color]').focus(); }
    else if (action === 'change-direction') { openConnectionDialog(connectionId); dialog.querySelector('[data-connection-directed]').focus(); }
    else if (action === 'delete-connection') {
      const next = clone(mapData);
      next.connections = next.connections.filter(item => item.id !== connectionId);
      mapData = next;
      selectedConnectionId = null;
      api.setDirectorNodeMap(mapData);
      render();
      scheduleFitToView();
      api.toast(t('Связь удалена.'));
    }
  }

  function clearSelection() {
    pinnedSceneId = null;
    hoveredSceneId = null;
    selectedConnectionId = null;
    cancelConnectionMode();
    applyHighlight();
    drawEdges();
  }

  function onKeyDown(event) {
    if (event.code === 'Space' && !event.repeat && viewport && !root.hidden && viewport.contains(event.target) && !event.target.closest('button,input,textarea,select')) {
      spaceDown = true;
      if (viewport) viewport.classList.add('is-pan-ready');
      event.preventDefault();
    }
    if (event.key === 'Escape') {
      if (pointerAction && pointerAction.type === 'reorder') {
        const action = pointerAction;
        cancelReorderAction(action);
        try {
          if (viewport.hasPointerCapture(action.pointerId)) viewport.releasePointerCapture(action.pointerId);
        } catch (_) {}
      }
      hideMenu();
      if (connectMode) {
        cancelConnectionMode();
      } else if (selectedConnectionId || pinnedSceneId) {
        clearSelection();
      }
    }
    if (isTypingTarget(event.target) || !root || root.hidden) return;
    if (event.key === '+' || event.key === '=') zoomAt(viewport.clientWidth/2,viewport.clientHeight/2,1.12);
    if (event.key === '-') zoomAt(viewport.clientWidth/2,viewport.clientHeight/2,1/1.12);
    if (event.key === '0') fitToView();
  }

  function onKeyUp(event) {
    if (event.code === 'Space') {
      spaceDown = false;
      if (viewport) viewport.classList.remove('is-pan-ready');
    }
  }

  function isTypingTarget(target) {
    return !!(target && target.closest && target.closest('input,textarea,select,[contenteditable="true"]'));
  }

  function onWindowResize() {
    if (window.innerWidth <= 760) return;
    clampWindow();
    applyView();
    scheduleFitToView();
    saveUIState();
  }

  function onSceneTitleChanged(event) {
    const detail = event.detail || {};
    const input = nodesLayer && nodesLayer.querySelector('[data-node-title="' + CSS.escape(detail.id || '') + '"]');
    if (input && input !== document.activeElement) input.value = detail.title || '';
    const node = input && input.closest('[data-node-id]');
    if (node) {
      const index = getScenes().findIndex(scene => scene.id === detail.id);
      node.setAttribute('aria-label',t('СЦЕНА') + ' ' + String(index+1).padStart(2,'0') + ' / ' + (detail.title || ''));
    }
  }

  function init() {
    if (root || window.innerWidth <= 760) return;
    buildUI();
    lastSceneSignature = getSceneSignature();
    fitInitialViewIfNeeded();
  }

  function start() {
    if (typeof api.ready === 'object' && api.ready && typeof api.ready.then === 'function') {
      api.ready.then(() => {
        init();
        if (!root) window.addEventListener('resize', () => { if (!root && window.innerWidth > 760) init(); });
      }).catch(error => console.error('FIELD CUT Director Node Map initialization failed',error));
    } else init();
  }

  start();
})();