/* FIELD CUT / RU-EN interface switch. Keeps user-entered names and media metadata untouched. */
(() => {
  'use strict';
  const KEY = 'field-cut-lang';
  const translations = {
    'Инициализация локальной монтажной доски…': 'Initializing local edit board…',
    'Вернуться на сайт JaVeR / JVR': 'Return to the JaVeR / JVR homepage',
    'Локальная монтажная доска для расстановки кадров, сборки сцен и подготовки плана монтажа. Фотографии остаются в твоём браузере — репозиторий хранит только сам инструмент.': 'A local-first visual edit board for arranging frames, building scenes and preparing edit plans. Your photos stay in your browser — this repository hosts only the tool.',
    'Название проекта': 'Project name',
    '＋ Фото': '＋ Photos',
    '＋ Видео': '＋ Video',
    '＋ Папка': '＋ Folder',
    '↥ Открыть проект': '↥ Open project',
    'Очистить проект': 'Clear project',
    '↓ Сохранить как': '↓ Save as',
    'Разделы': 'Sections',
    '01 / КАДРЫ': '01 / MEDIA',
    '02 / МОНТАЖ': '02 / TIMELINE',
    'DROP MEDIA / папки, фото и видео': 'DROP MEDIA / folders, photos and videos',
    'Файлы останутся на этом устройстве': 'Files stay on this device',
    'Библиотека кадров': 'Media library',
    'Добавляй фото и видео, целые папки или перетаскивай медиа сюда. Всё обрабатывается локально в браузере.': 'Add photos, videos or entire folders, or drag media here. Everything is processed locally in your browser.',
    'Поиск по имени, камере, таймкоду…': 'Search by filename, camera or timecode…',
    'Фильтр камеры': 'Camera filter',
    'Все камеры': 'All cameras',
    'Отметить выделение': 'Select media',
    'Удалить выбранное': 'Delete selected',
    'Удалить выбранные файлы из библиотеки?': 'Delete the selected files from the library?',
    'Файлов выбрано:': 'Selected files:',
    'Размещений в сценах будет удалено:': 'Scene placements to be removed:',
    'Они также будут убраны из монтажного плана.': 'They will also be removed from the timeline.',
    'Удалено из библиотеки:': 'Removed from library:',
    'Убрано из монтажного плана:': 'Removed from timeline:',
    'Удалено частично:': 'Partially deleted:',
    'Завершить выделение': 'Finish selection',
    'Куда добавить кадры': 'Add shots to',
    'В план (+0)': 'Add to plan (+0)',
    'MEDIA BINS / ПАПКИ ПРОЕКТА': 'MEDIA BINS / PROJECT FOLDERS',
    'Создавай папки как bins в DaVinci Resolve. Перетаскивай кадры или перемещай выбранное.': 'Create folders like bins in DaVinci Resolve. Drag shots or move selected media.',
    'Папки медиатеки': 'Media folders',
    '＋ Новая папка': '＋ New folder',
    'Переименовать': 'Rename',
    'Удалить': 'Delete',
    'ПЕРЕМЕСТИТЬ ВЫБРАННОЕ': 'MOVE SELECTED',
    'Целевая папка': 'Destination folder',
    'Без папки': 'Unfiled',
    'Переместить': 'Move',
    'Извлечение кадров из видео': 'Video frame extraction',
    'Извлечь кадры из видео': 'Extract frames from video',
    'Выбери один или несколько видеофайлов.': 'Choose one or more video files.',
    'ИНТЕРВАЛ КАДРОВ': 'FRAME INTERVAL',
    'Кадры будут созданы локально и добавлены в выбранную папку.': 'Frames will be generated locally and added to the selected folder.',
    'Извлечь кадры': 'Extract frames',
    'Отменить': 'Cancel',
    'Файлы не загружаются на сервер. Для страховки регулярно экспортируй проект.': 'Files are not uploaded to a server. Export your project regularly as a backup.',
    'Библиотека пока пустая': 'The media library is empty',
    'Добавь фотографии или целую папку, чтобы начать собирать монтаж.': 'Add photos or an entire folder to start building your edit.',
    '02 / ASSEMBLY TIMELINE': '02 / ASSEMBLY TIMELINE',
    'Монтажная последовательность': 'Edit timeline',
    'Каждая сцена — отдельная горизонтальная дорожка. Перетаскивай кадры между сценами и меняй порядок самих сцен.': 'Each scene is a separate horizontal track. Drag shots between scenes and rearrange the scenes themselves.',
    '＋ Новая сцена': '＋ New scene',
    '↻ Найти папку': '↻ Relink folder',
    '↻ Выбрать фото': '↻ Relink photos',
    '↓ Скрипт восстановления': '↓ Recovery script',
    'Удерживай ⠿ и перетащи кадр или сцену. На телефоне дорожки листаются вбок.': 'Hold ⠿ and drag a shot or scene. On mobile, tracks scroll sideways.',
    'Очистить план': 'Clear timeline',
    'Сцена готова к сборке': 'Scene ready for editing',
    'Добавь кадры из библиотеки или создай несколько сцен.': 'Add shots from the library or create several scenes.',
    'FIELD CUT — независимый инструмент для личной сборки монтажных планов. Статический сайт без аккаунта, сервера, аналитики и загрузки пользовательских фотографий на GitHub.': 'FIELD CUT is an independent tool for building edit plans. A static website with no account, server, analytics or upload of user photos to GitHub.',
    'Очистить проект?': 'Clear project?',
    'Будут удалены монтажный план, папки проекта и все импортированные медиафайлы из локального хранилища этого браузера. Это действие нельзя отменить.': 'The edit timeline, project folders and all imported media in this browser’s local storage will be deleted. This action cannot be undone.',
    'Да, очистить проект': 'Yes, clear project',
    'Сохранить монтажный план': 'Save edit plan',
    'JSON нужен для полного восстановления проекта. Остальные форматы — для передачи плана и дальнейшей работы.': 'JSON is required to fully restore a project. The other formats are for sharing the edit plan and continuing work.',
    'Проект, сцены, порядок кадров, заметки и метаданные. Без самих изображений.': 'Project, scenes, shot order, notes and metadata. Images are not included.',
    'Структурированный план со сценами и таблицами для импорта в Notion.': 'A structured plan with scenes and tables for importing into Notion.',
    'Обычный текстовый документ без форматирования.': 'A plain text document without formatting.',
    'Кадры и метаданные для Excel, Numbers или Google Sheets.': 'Shots and metadata for Excel, Numbers or Google Sheets.',
    'Экспорт PDF пока работает нестабильно и требует доработки.': 'PDF export is still unstable and needs further work.',
    'Скачать Python recovery': 'Download Python recovery',
    'Закрыть': 'Close',
    'Кадр': 'Shot',
    'Имя файла': 'Filename',
    'Камера': 'Camera',
    'Исходное видео': 'Source video',
    'Таймкод': 'Timecode',
    'Размер кадра': 'Frame size',
    'Заметка к монтажу': 'Edit note',
    'Оригинальный путь': 'Original path',
    'Сохранить': 'Save',
    'Отмена': 'Cancel',
    'Добавить в план': 'Add to timeline',
    'Без имени': 'Unnamed',
    'Источник отсутствует': 'Source missing',
    'Нет метаданных': 'No metadata',
    'Перенести в другую сцену…': 'Move to another scene…',
    'Переместить кадр': 'Move shot',
    'Название сцены': 'Scene name',
    'План пока пустой': 'The timeline is empty',
    'Создай сцену, чтобы начать монтаж.': 'Create a scene to start editing.',
    'ПЕРЕТАЩИ КАДР СЮДА': 'DRAG A SHOT HERE',
    'ИЛИ ДОБАВЬ ИЗ БИБЛИОТЕКИ': 'OR ADD IT FROM THE LIBRARY',
    '＋ Выбрать кадры для сцены': '＋ Choose shots for this scene',
    'Ничего не найдено': 'No results found',
    'Попробуй изменить поисковый запрос или фильтр.': 'Try changing your search query or filter.',
    'Добавь фотографии или папку с кадрами.': 'Add photos or a folder of shots.',
    '＋ Добавить фотографии': '＋ Add photos',
    'Показать ещё ': 'Show more ',
    ' осталось': ' remaining',
    'ВСЕ МЕДИА': 'ALL MEDIA',
    'БЕЗ ПАПКИ': 'UNFILED',
    'Подходящие изображения не найдены': 'No supported images found',
    'В выбранной папке нет изображений': 'No images in the selected folder',
    'Нет отсутствующих изображений для восстановления': 'There are no missing images to relink',
    'Проект открыт. Для возврата фотографий нажми «Найти фото» и выбери исходную папку.': 'Project opened. To restore photos, choose “Relink photos” and select the original folder.',
    'Метаданные сохранены': 'Metadata saved',
    'Проект полностью очищен': 'Project cleared',
    'Новая сцена добавлена': 'New scene added',
    'Новая сцена добавлена.': 'New scene added.',
    'В проекте должна остаться хотя бы одна сцена': 'At least one scene must remain in the project',
    'Не удалось очистить проект: ': 'Could not clear the project: ',
    'Локальное хранилище недоступно': 'Local storage unavailable',
    'Открой сайт через HTTPS (GitHub Pages) или другой современный браузер.': 'Open the site over HTTPS (GitHub Pages) or use another modern browser.',
    'Папка с таким названием уже существует': 'A folder with this name already exists',
    'БЕТА': 'BETA',
    'Выбрать кадр': 'Select shot',
    'Перенести кадр в другую сцену': 'Move shot to another scene',
    'Файл подготовлен': 'File ready',
    'Не найден список сцен или старый монтажный план': 'No scene list or legacy edit plan was found',
    'Открыть этот проект? Текущий план будет заменён. Уже сохранённые фотографии в библиотеке останутся.': 'Open this project? The current timeline will be replaced. Photos already saved in the library will remain.',
    'Браузер разрешил постоянное хранение. Файлы остаются на этом устройстве, пока не очищены данные сайта.': 'The browser granted persistent storage. Files stay on this device unless site data is cleared.',
    'Файлы хранятся локально. Браузер может очистить хранилище при нехватке места — экспортируй JSON и храни оригиналы отдельно.': 'Files are stored locally. The browser may clear storage when space is low — export JSON and keep the originals separately.',
    'Выбери кадры в библиотеке — они добавятся в эту сцену': 'Choose shots in the library — they will be added to this scene',
    'Импортированная папка': 'Imported folder',
    'Скрипт восстановления скачивается': 'Recovery script is downloading',
    'IndexedDB недоступен в этом браузере': 'IndexedDB is unavailable in this browser',
    'Не удалось открыть IndexedDB': 'Could not open IndexedDB',
    'Локальная база не открыта': 'The local database is not open',
    'Ошибка локального хранилища': 'Local storage error',
    'Новая папка': 'New folder',
    'Название папки / BIN:': 'Folder / BIN name:',
    'Новое название папки:': 'New folder name:',
    'Отметить кадр': 'Select shot',
    'Открыть': 'Open',
    'Перетащить кадр': 'Drag shot',
    'Переместить сцену': 'Move scene',
    'Сдвинуть сцену влево': 'Move scene left',
    'Сдвинуть сцену вправо': 'Move scene right',
    'Удалить сцену': 'Delete scene',
    'Влево': 'Move left',
    'Вправо': 'Move right',
    'Метаданные': 'Metadata',
    'Убрать из плана': 'Remove from timeline',
    'Название папки / BIN': 'Folder / BIN name',
    'Удалить папку «': 'Delete folder “',
    '»? Фотографии останутся в медиатеке и перейдут в «Без папки».': '”? Photos will remain in the media library and move to “Unfiled”.',
    'Убрать все кадры из монтажного плана? Фотографии останутся в библиотеке.': 'Remove all shots from the timeline? Photos will remain in the library.',
    'Видео остаются на устройстве. Нажми «Извлечь кадры».': 'Videos stay on this device. Click “Extract frames”.',
    'Поддерживаемые фото или видео не найдены.': 'No supported photos or videos found.',
    'Тайм-аут чтения видео. Проверь формат и кодек.': 'Video loading timed out. Check the format and codec.',
    'Не удалось определить длительность видео.': 'Could not determine video duration.',
    'Браузер не смог декодировать файл. Попробуй MP4/H.264.': 'The browser could not decode this file. Try MP4/H.264.',
    'Тайм-аут перемотки.': 'Seeking timed out.',
    'Ошибка декодирования при перемотке.': 'Decoding error while seeking.',
    'Не удалось создать JPEG-кадр.': 'Could not create a JPEG frame.',
    'Canvas недоступен в этом браузере.': 'Canvas is unavailable in this browser.',
    'Видеокадр недоступен после перемотки.': 'Video frame is unavailable after seeking.',
    'LOCAL STORAGE UNAVAILABLE': 'LOCAL STORAGE UNAVAILABLE',
    'Сначала останови извлечение видео.': 'Stop video extraction before clearing the project.',
    'Обработка завершена.': 'Processing complete.',
    'Остановлено. Можно продолжить обработку очереди.': 'Stopped. You can resume the queue.',
    'Часть видео не удалось декодировать. Проверь кодек; MP4/H.264 поддерживается чаще всего.': 'Some videos could not be decoded. Check the codec; MP4/H.264 is usually the most compatible.',
    'Открыть карту': 'Open node map',
    'Нодовая карта': 'Director Node Map',
    'СТРУКТУРА ПРОЕКТА': 'PROJECT STRUCTURE',
    'Свернуть карту': 'Collapse map',
    '＋ Сцена': '＋ Scene',
    '＋ Связь': '＋ Connection',
    'Отменить связь': 'Cancel connection',
    'Переставить сцены': 'Reorder scenes',
    'Завершить перестановку': 'Finish reordering',
    'Авто-компоновка': 'Auto arrange',
    'Связи: Вкл.': 'Connections: On',
    'Связи: Выкл.': 'Connections: Off',
    'Снять выделение': 'Clear selection',
    'Вписать': 'Fit to view',
    'Сброс': 'Reset view',
    'СЦЕНА': 'SCENE',
    'КАДРОВ': 'SHOTS',
    'Меню сцены': 'Scene menu',
    'Рабочая область нодовой карты': 'Node map workspace',
    'Добавь сцену, чтобы увидеть структуру фильма.': 'Add a scene to see the film structure.',
    'Выбери исходную сцену, затем целевую.': 'Choose a source scene, then a target scene.',
    'Теперь выбери целевую сцену.': 'Now choose the target scene.',
    'Режим перестановки: перетащи нод на другую сцену.': 'Reorder mode: drag a node onto another scene.',
    'Перемещение нода меняет только его положение на карте.': 'Moving a node changes only its position on the map.',
    'Порядок сцен обновлён.': 'Scene order updated.',
    'Ноды расположены в основном порядке.': 'Nodes arranged in sequence order.',
    'Настройка связи': 'Connection settings',
    'Тип связи': 'Connection type',
    'Подпись / заметка': 'Label / note',
    'Цвет связи': 'Connection color',
    'Направленная связь': 'Directed connection',
    'Сохранить связь': 'Save connection',
    'Удалить связь': 'Delete connection',
    'Редактировать связь': 'Edit connection',
    'Изменить тип связи': 'Change connection type',
    'Изменить цвет связи': 'Change connection color',
    'Изменить направление связи': 'Change connection direction',
    'Необязательное пояснение': 'Optional note',
    'Неизвестный тип': 'Unknown type',
    'Общая связь': 'General',
    'Причина / следствие': 'Cause / Effect',
    'Параллельное действие': 'Parallel Action',
    'Временная связь': 'Temporal',
    'Визуальная перекличка': 'Visual Echo',
    'Звуковой мост': 'Sound Bridge',
    'Цвет нода': 'Node color',
    'Редактировать сцену': 'Edit scene',
    'Изменить цвет нода': 'Change node color',
    'Добавить связь': 'Add connection',
    'Переместить раньше': 'Move earlier',
    'Переместить позже': 'Move later',
    'Нельзя соединить сцену с самой собой.': 'A scene cannot be connected to itself.',
    'Такая связь уже существует.': 'This connection already exists.',
    'Связь сохранена.': 'Connection saved.',
    'Связь удалена.': 'Connection deleted.',
    'Отброшено некорректных связей: ': 'Invalid connections discarded: ',
    'Уменьшить масштаб': 'Zoom out',
    'Увеличить масштаб': 'Zoom in',
    'ПРОБЕЛ + ПЕРЕТАСКИВАНИЕ / СРЕДНЯЯ КНОПКА · CTRL/CMD + КОЛЕСО': 'SPACE + DRAG / MIDDLE MOUSE · CTRL/CMD + WHEEL',
    'Поменять направление': 'Reverse direction',
    'Направление связи изменено.': 'Connection direction changed.',
    'Удалить эту сцену? Кадры будут перенесены в соседнюю сцену, а её дополнительные связи удалены.': 'Delete this scene? Its shots will be moved to an adjacent scene, and its additional connections will be removed.',
    'Связей будет удалено: ': 'Connections to be removed: ',
    'Обычная последовательность': 'Main sequence',
    'ГОРИЗОНТАЛЬНАЯ ПОСЛЕДОВАТЕЛЬНОСТЬ СЦЕН': 'HORIZONTAL SCENE SEQUENCE',
    'Горизонтальная последовательность сцен': 'Horizontal scene sequence',
    'Потяни за ⠿ и перемещай сцену по горизонтальной последовательности.': 'Drag the ⠿ handle to move a scene along the horizontal sequence.',
    '⠿ ПЕРЕТАСКИВАЙ ДЛЯ ПЕРЕСТАНОВКИ · ПРОБЕЛ + DRAG / PAN · CTRL/CMD + КОЛЕСО / ZOOM': '⠿ DRAG TO REORDER · SPACE + DRAG / PAN · CTRL/CMD + WHEEL / ZOOM',
    'Добавь сцену, чтобы увидеть монтажную последовательность.': 'Add a scene to see the edit sequence.',
    'Горизонтальный порядок': 'Horizontal order',
    'Вписать всё': 'Fit all',
    'Сброс масштаба': 'Reset zoom',
    'Перетащить сцену': 'Drag scene',
    'Перетащить для перестановки': 'Drag to reorder',
    'Показать кадры сцены': 'Show scene shots',
    'Свернуть список кадров': 'Collapse shot list',
    'КАДР': 'SHOT',
    'ЕЩЁ КАДРОВ': 'MORE SHOTS',
    'В этой сцене пока нет кадров.': 'There are no shots in this scene yet.',
    'Перестановка сцен…': 'Reordering scenes…',
    'Перестановка отменена.': 'Reorder cancelled.',
    'Сцены выстроены в горизонтальную последовательность.': 'Scenes arranged in a horizontal sequence.',
    'Развернуть карту': 'Expand map',
  };
  const patterns = [
    [/^Создана папка проекта: /, 'Project folder created: '],
    [/^Восстановлено (\d+) из (\d+)/, 'Restored $1 of $2'],
    [/^Не удалось открыть локальное хранилище: /, 'Could not open local storage: '],
    [/^Не удалось открыть проект: /, 'Could not open project: '],
    [/^Не удалось прочитать перетащенные файлы: /, 'Could not read dropped files: '],
    [/^Не удалось создать папку: /, 'Could not create folder: '],
    [/^Остановлено\. /, 'Stopped. '],
    [/^Готово\. /, 'Done. '],
    [/^Сохранено кадров: /, 'Frames saved: '],
    [/^Проблемы: /, 'Issues: '],
    [/^Пропущено неподдерживаемых файлов: /, 'Unsupported files skipped: '],
    [/^Импорт фотографий: /, 'Importing photos: '],
    [/^Извлечено кадров: /, 'Frames extracted: '],
    [/^Перемещено кадров: /, 'Shots moved: '],
    [/^В очереди: (\d+) видео\. Интервал — 4–35 секунд; первый и последний кадры сохраняются всегда\.$/, 'Queued: $1 videos. Interval: 4–35 seconds; the first and last frames are always saved.'],
    [/^В очереди ещё (\d+) видео\. Нажми «Извлечь кадры», чтобы продолжить\.$/, 'Still queued: $1 videos. Click “Extract frames” to continue.'],
    [/^Сцена удалена, (\d+) кадров перенесено$/, 'Scene deleted; $1 shots moved.'],
    [/^Добавлено (\d+) (?:изображение|изображения|изображений)(.*)$/, 'Added $1 images$2'],
    [/^В план \(\+(\d+)\)$/, 'Add to plan (+$1)'],
    [/^Показать ещё /, 'Show more '],
    [/ осталось$/, ' remaining'],
    [/ошибок: /g, 'errors: '],
    [/ · кадр /g, ' · frame '],
    [/^Камера А$/, 'Camera A'],
    [/^Камера B$/, 'Camera B'],
    [/^Открыть /, 'Open '],
    [/^В сцену добавлено: /, 'Added to scene: '],
    [/^Кадров: /, 'Shots: '],
    [/ · Сцен: /g, ' · Scenes: ']
  ];
  const skipped = 'SCRIPT,STYLE,TEXTAREA,INPUT';
  const protectedSelectors = '.media-name,.media-sub,.timeline-file,.timeline-data,.timeline-note,.scene-title,.project-name,.footer-name,.brand-name,.dmap-edge-label,.dmap-dialog-pair';
  const protectedAttributeSelectors = '.media-name,.media-sub,.timeline-file,.timeline-data,.footer-name,.brand-name';
  const originals = new WeakMap();
  const rendered = new WeakMap();
  const attrOriginals = new WeakMap();
  const attrRendered = new WeakMap();
  let lang = 'en';

  function getOriginal(node) {
    const current = node.nodeValue || '';
    let original = originals.get(node);
    if (original === undefined || (rendered.has(node) && rendered.get(node) !== current)) {
      original = current;
      originals.set(node, original);
    }
    return original;
  }
  function translate(value) {
    if (lang !== 'en') return value;
    const trimmed = value.trim();
    if (!trimmed) return value;
    let result = translations[trimmed];
    if (result === undefined) {
      result = trimmed;
      for (const [pattern, replacement] of patterns) result = result.replace(pattern, replacement);
      if (result === trimmed) return value;
    }
    const lead = value.match(/^\s*/)?.[0] || '';
    const tail = value.match(/\s*$/)?.[0] || '';
    return lead + result + tail;
  }
  function processText(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(skipped) || parent.closest(protectedSelectors)) return;
    const original = getOriginal(node);
    const next = translate(original);
    if (node.nodeValue !== next) {
      rendered.set(node, next);
      node.nodeValue = next;
    } else rendered.set(node, node.nodeValue);
  }
  const attrNames = ['placeholder','aria-label','title'];
  function processAttributes(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE || el.closest(protectedAttributeSelectors)) return;
    let originalsForEl = attrOriginals.get(el);
    if (!originalsForEl) { originalsForEl = {}; attrOriginals.set(el, originalsForEl); }
    let renderedForEl = attrRendered.get(el);
    if (!renderedForEl) { renderedForEl = {}; attrRendered.set(el, renderedForEl); }
    for (const name of attrNames) {
      if (!el.hasAttribute(name)) continue;
      const current = el.getAttribute(name);
      if (originalsForEl[name] === undefined || (renderedForEl[name] !== undefined && renderedForEl[name] !== current)) originalsForEl[name] = current;
      const next = translate(originalsForEl[name]);
      if (current !== next) { renderedForEl[name] = next; el.setAttribute(name, next); }
      else renderedForEl[name] = current;
    }
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { processText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root !== document) return;
    if (root.nodeType === Node.ELEMENT_NODE) processAttributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) processText(node);
    if (root.querySelectorAll) root.querySelectorAll('*').forEach(processAttributes);
  }
  function applyLanguage(next) {
    lang = next === 'en' ? 'en' : 'ru';
    document.documentElement.lang = lang;
    scan(document.body);
    const toggle = document.getElementById('langToggle');
    if (toggle) {
      toggle.textContent = lang === 'en' ? 'EN / RU' : 'RU / EN';
      toggle.setAttribute('aria-label', lang === 'en' ? 'Switch to Russian' : 'Switch to English');
    }
    try { localStorage.setItem(KEY, lang); } catch (_) {}
    window.dispatchEvent(new CustomEvent('fieldcut:language-changed', {detail:{lang}}));
  }
  const toggle = document.getElementById('langToggle');
  try { lang = localStorage.getItem(KEY) === 'ru' ? 'ru' : 'en'; } catch (_) { lang = 'en'; }
  if (toggle) toggle.addEventListener('click', () => applyLanguage(lang === 'en' ? 'ru' : 'en'));
  applyLanguage(lang);

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') processText(record.target);
      for (const node of record.addedNodes || []) scan(node);
    }
  });
  observer.observe(document.body, {subtree:true, childList:true, characterData:true});
  window.FIELD_CUT_I18N = {getLanguage: () => lang, applyLanguage, t: translate};
})();