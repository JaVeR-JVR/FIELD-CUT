#!/usr/bin/env python3
"""FIELD CUT media recovery helper.

Select an exported .fieldcut.json project and the original image folder.
The script matches media by relative path first, then by filename, and copies
matched images into a clean RESTORE_MEDIA folder using stable media IDs.
It writes a new JSON manifest beside that folder, ready to import into FIELD CUT.

No network access. Original files are never modified.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from collections import defaultdict

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.heic', '.heif', '.bmp', '.tif', '.tiff'}


def norm_path(value: str) -> str:
    return str(value or '').replace('\\', '/').lstrip('./').strip('/').casefold()


def norm_name(value: str) -> str:
    return ' '.join(str(value or '').casefold().split())


def choose_paths():
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        try:
            project_file = filedialog.askopenfilename(
                title='Выбери резервный файл FIELD CUT',
                filetypes=[('FIELD CUT project', '*.fieldcut.json'), ('JSON', '*.json')],
            )
            if not project_file:
                return None
            source_dir = filedialog.askdirectory(title='Выбери папку с оригинальными фотографиями')
            if not source_dir:
                return None
            output_dir = filedialog.askdirectory(title='Выбери папку, куда сохранить восстановленный проект')
            if not output_dir:
                return None
            return Path(project_file), Path(source_dir), Path(output_dir)
        finally:
            root.destroy()
    except Exception:
        print('Не удалось открыть диалоги выбора файлов. Используй аргументы командной строки:')
        print('python3 fieldcut-restore.py PROJECT.fieldcut.json /path/to/photos /path/to/output')
        return None


def main() -> int:
    if len(sys.argv) >= 4:
        project_file, source_dir, output_dir = map(Path, sys.argv[1:4])
    else:
        selected = choose_paths()
        if not selected:
            print('Отменено.')
            return 1
        project_file, source_dir, output_dir = selected

    if not project_file.is_file():
        print(f'Файл проекта не найден: {project_file}')
        return 2
    if not source_dir.is_dir():
        print(f'Папка фотографий не найдена: {source_dir}')
        return 2
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        data = json.loads(project_file.read_text(encoding='utf-8-sig'))
    except Exception as exc:
        print(f'Не удалось прочитать JSON: {exc}')
        return 2

    media = data.get('media')
    if not isinstance(media, list):
        media = data.get('shots', [])
    if not isinstance(media, list):
        print('В файле проекта нет списка media/shots.')
        return 2

    by_path = defaultdict(list)
    by_name = defaultdict(list)
    scanned = []
    for path in source_dir.rglob('*'):
        if path.is_file() and path.suffix.casefold() in IMAGE_EXTENSIONS:
            rel = norm_path(path.relative_to(source_dir).as_posix())
            by_path[rel].append(path)
            by_name[norm_name(path.name)].append(path)
            scanned.append(path)
    for bucket in by_path.values():
        bucket.sort(key=lambda p: str(p).casefold())
    for bucket in by_name.values():
        bucket.sort(key=lambda p: str(p).casefold())

    used: set[Path] = set()
    restore_dir = output_dir / 'RESTORE_MEDIA'
    restore_dir.mkdir(parents=True, exist_ok=True)
    restored = 0
    missing = 0
    ambiguous = 0
    updated_media = []

    for index, item in enumerate(media, start=1):
        if not isinstance(item, dict):
            continue
        item = dict(item)
        media_id = str(item.get('id') or f'frame-{index:06d}')
        source_name = str(item.get('originalFilename') or item.get('filename') or item.get('name') or '')
        wanted_path = norm_path(item.get('relativePath') or item.get('src') or source_name)
        candidate = None

        # Prefer exact path match, or a suffix match when the selected folder is a parent.
        for rel, bucket in by_path.items():
            if rel == wanted_path or rel.endswith('/' + wanted_path) or wanted_path.endswith('/' + rel):
                candidate = next((p for p in bucket if p not in used), None)
                if candidate:
                    break

        # Fallback to filename. If duplicates exist, use the first unused match and report it.
        if candidate is None and source_name:
            options = [p for p in by_name.get(norm_name(Path(source_name).name), []) if p not in used]
            if options:
                candidate = options[0]
                if len(options) > 1:
                    ambiguous += 1

        if candidate:
            used.add(candidate)
            suffix = candidate.suffix.lower() or '.jpg'
            safe_id = ''.join(ch for ch in media_id if ch.isalnum() or ch in '-_') or f'frame-{index:06d}'
            target_name = f'{safe_id}{suffix}'
            target = restore_dir / target_name
            shutil.copy2(candidate, target)
            item['filename'] = source_name or item.get('filename') or candidate.name
            item['relativePath'] = f'RESTORE_MEDIA/{target_name}'
            item['originalFilename'] = source_name or candidate.name
            item['restoredFilename'] = target_name
            item['restored'] = True
            item.pop('missing', None)
            restored += 1
        else:
            item['restored'] = False
            item['missing'] = True
            missing += 1
        updated_media.append(item)

    data['format'] = 'field-cut-project'
    data['version'] = max(2, int(data.get('version') or 1))
    data['media'] = updated_media
    data['recovery'] = {
        'createdBy': 'fieldcut-restore.py',
        'sourceProject': project_file.name,
        'sourceFolder': source_dir.name,
        'scannedImages': len(scanned),
        'restored': restored,
        'missing': missing,
        'ambiguousFilenameMatches': ambiguous,
    }
    out_json = output_dir / 'fieldcut-restored.fieldcut.json'
    out_json.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')

    report = [
        'FIELD CUT / MEDIA RECOVERY',
        f'Project: {data.get("projectName", data.get("project", "FIELD CUT"))}',
        f'Files scanned: {len(scanned)}',
        f'Media entries: {len(updated_media)}',
        f'Restored: {restored}',
        f'Missing: {missing}',
        f'Ambiguous filename matches: {ambiguous}',
        '',
        'NEXT:',
        '1. Open FIELD CUT in your browser.',
        '2. Import fieldcut-restored.fieldcut.json.',
        '3. Press “Найти фото” and select the RESTORE_MEDIA folder.',
        '4. Missing images remain visible as MISSING MEDIA placeholders.',
    ]
    (output_dir / 'RECOVERY-REPORT.txt').write_text('\n'.join(report) + '\n', encoding='utf-8')

    print('\n'.join(report))
    print(f'\nSaved project: {out_json}')
    print(f'Restored images: {restore_dir}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
