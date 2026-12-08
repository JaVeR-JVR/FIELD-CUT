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
import subprocess
import re
import sys
from pathlib import Path
from collections import defaultdict

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.heic', '.heif', '.bmp', '.tif', '.tiff'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mpg', '.mpeg', '.3gp', '.mts', '.m2ts'}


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

    if not isinstance(data, dict):
        print('Корень JSON должен быть объектом проекта FIELD CUT.')
        return 2

    media = data.get('media')
    if not isinstance(media, list):
        media = data.get('shots', [])
    if not isinstance(media, list):
        print('В файле проекта нет списка media/shots.')
        return 2

    by_path = defaultdict(list)
    by_name = defaultdict(list)
    video_by_path = defaultdict(list)
    video_by_name = defaultdict(list)
    scanned = []
    scanned_videos = []
    restore_dir = output_dir / 'RESTORE_MEDIA'
    restore_dir.mkdir(parents=True, exist_ok=True)
    restore_root = restore_dir.resolve()
    for path in source_dir.rglob('*'):
        if not path.is_file():
            continue
        try:
            resolved_path = path.resolve()
            if resolved_path == restore_root or restore_root in resolved_path.parents:
                continue
        except OSError:
            continue
        rel = norm_path(path.relative_to(source_dir).as_posix())
        suffix = path.suffix.casefold()
        if suffix in IMAGE_EXTENSIONS:
            by_path[rel].append(path)
            by_name[norm_name(path.name)].append(path)
            scanned.append(path)
        elif suffix in VIDEO_EXTENSIONS:
            video_by_path[rel].append(path)
            video_by_name[norm_name(path.name)].append(path)
            scanned_videos.append(path)
    for mapping in (by_path, by_name, video_by_path, video_by_name):
        for bucket in mapping.values():
            bucket.sort(key=lambda p: str(p).casefold())
    ffmpeg_bin = shutil.which('ffmpeg')

    used: set[Path] = set()
    restored = 0
    missing = 0
    ambiguous = 0
    video_frames_restored = 0
    missing_video_frames = 0
    ambiguous_video_matches = 0
    updated_media = []

    for index, item in enumerate(media, start=1):
        if not isinstance(item, dict):
            continue
        item = dict(item)
        media_id = str(item.get('id') or f'frame-{index:06d}')
        source_name = str(item.get('originalFilename') or item.get('filename') or item.get('name') or '')
        safe_id = ''.join(ch for ch in media_id if ch.isalnum() or ch in '-_') or f'frame-{index:06d}'

        # Recreate video-derived frames from their original video and stored timecode.
        if item.get('generatedFromVideo'):
            source_video = str(item.get('sourceVideo') or item.get('video') or '')
            wanted_video = norm_path(source_video)
            video_candidate = None
            for rel, bucket in video_by_path.items():
                if wanted_video and (rel == wanted_video or rel.endswith('/' + wanted_video) or wanted_video.endswith('/' + rel)):
                    if bucket:
                        video_candidate = bucket[0]
                        break
            if video_candidate is None and source_video:
                options = video_by_name.get(norm_name(Path(source_video).name), [])
                if not options and item.get('video'):
                    options = video_by_name.get(norm_name(Path(str(item.get('video'))).name), [])
                if options:
                    video_candidate = options[0]
                    if len(options) > 1:
                        ambiguous_video_matches += 1

            timestamp = str(item.get('timecode') or '')
            if timestamp and not re.fullmatch(r'\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?', timestamp):
                try:
                    timestamp = f'{float(timestamp):.3f}'
                except ValueError:
                    timestamp = ''

            if video_candidate and ffmpeg_bin and timestamp:
                target_name = f'{safe_id}.jpg'
                target = restore_dir / target_name
                command = [
                    ffmpeg_bin, '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
                    '-ss', timestamp, '-i', str(video_candidate),
                    '-frames:v', '1', '-vf', "scale='min(1600,iw)':-2",
                    '-q:v', '3', str(target),
                ]
                try:
                    result = subprocess.run(command, capture_output=True, text=True, timeout=90, check=False)
                    if result.returncode != 0 or not target.is_file() or target.stat().st_size == 0:
                        raise RuntimeError((result.stderr or 'FFmpeg did not create an image.').strip())
                    item['filename'] = source_name or item.get('filename') or target_name
                    item['relativePath'] = f'RESTORE_MEDIA/{target_name}'
                    item['restoredFilename'] = target_name
                    item['restored'] = True
                    item.pop('missing', None)
                    item.pop('recoveryError', None)
                    restored += 1
                    video_frames_restored += 1
                    updated_media.append(item)
                    continue
                except Exception as exc:
                    item['recoveryError'] = str(exc)[:500]
            else:
                if not video_candidate:
                    item['recoveryError'] = 'Original video was not found in the selected folder.'
                elif not ffmpeg_bin:
                    item['recoveryError'] = 'FFmpeg is not installed. Install FFmpeg to recreate video frames.'
                else:
                    item['recoveryError'] = 'Video frame timecode is missing or invalid.'
            item['restored'] = False
            item['missing'] = True
            missing += 1
            missing_video_frames += 1
            updated_media.append(item)
            continue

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
    try:
        source_version = int(data.get('version') or 1)
    except (TypeError, ValueError):
        source_version = 1
    data['version'] = max(4, source_version)
    data['media'] = updated_media
    data['recovery'] = {
        'createdBy': 'fieldcut-restore.py',
        'ffmpegAvailable': bool(ffmpeg_bin),
        'scannedVideos': len(scanned_videos),
        'videoFramesRestored': video_frames_restored,
        'missingVideoFrames': missing_video_frames,
        'ambiguousVideoMatches': ambiguous_video_matches,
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
        f'Images scanned: {len(scanned)}',
        f'Videos scanned: {len(scanned_videos)}',
        f'Media entries: {len(updated_media)}',
        f'Restored: {restored}',
        f'Missing: {missing}',
        f'Ambiguous image filename matches: {ambiguous}',
        f'Video-derived frames restored: {video_frames_restored}',
        f'Video-derived frames missing: {missing_video_frames}',
        f'FFmpeg available: {bool(ffmpeg_bin)}',
        f'Ambiguous video matches: {ambiguous_video_matches}',
        '',
        'NEXT:',
        '1. Open FIELD CUT in your browser.',
        '2. Import fieldcut-restored.fieldcut.json.',
        '3. Press “Найти фото” and select the RESTORE_MEDIA folder.',
        '4. Missing images remain visible as MISSING MEDIA placeholders.',
        '5. To restore video-derived frames, install FFmpeg and select the folder containing the original videos.',
    ]
    (output_dir / 'RECOVERY-REPORT.txt').write_text('\n'.join(report) + '\n', encoding='utf-8')

    print('\n'.join(report))
    print(f'\nSaved project: {out_json}')
    print(f'Restored images: {restore_dir}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
