export type VirtualFolder = 'Documents' | 'Downloads' | 'Pictures' | 'Music' | 'Videos';

export interface WorkspaceFile {
  id: string;
  name: string;
  folder: VirtualFolder;
  type: 'text' | 'image' | 'audio' | 'file';
  sizeBytes: number;
  content?: string;
  dataUrl?: string;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  updatedAt: string;
}

export interface CalendarEventItem {
  id: string;
  dateKey: string;
  title: string;
  time: string;
}

export interface GalleryPhoto {
  id: string;
  title: string;
  src: string;
  source: 'camera' | 'scanner' | 'upload' | 'wallpaper';
  createdAt: string;
}

export interface FeedbackSubmission {
  id: string;
  category: 'bug' | 'feature' | 'performance' | 'other';
  subject: string;
  message: string;
  createdAt: string;
}

export interface RecycledEntry {
  id: string;
  kind: 'file' | 'note' | 'photo';
  name: string;
  deletedAt: string;
  payload: WorkspaceFile | NoteItem | GalleryPhoto;
}

const KEYS = {
  files: 'nexora.builtin.files.v1',
  notes: 'nexora.builtin.notes.v1',
  events: 'nexora.builtin.events.v1',
  photos: 'nexora.builtin.photos.v1',
  recycle: 'nexora.builtin.recycle.v1',
  feedback: 'nexora.builtin.feedback.v1',
  recentApps: 'nexora.builtin.recent.v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export const INITIAL_FILES: WorkspaceFile[] = [
  {
    id: 'file-welcome',
    name: 'Selamat Datang.txt',
    folder: 'Documents',
    type: 'text',
    sizeBytes: 215,
    content:
      'Selamat datang di File Manager NEXORA.\n\nFolder ini tersimpan lokal di perangkat Anda. Anda dapat membuat catatan teks, mengunggah file, atau memindahkan file ke Recycle Bin.',
    createdAt: new Date().toISOString(),
  },
];

export const INITIAL_NOTES: NoteItem[] = [
  {
    id: 'note-welcome',
    title: 'Catatan Pertama',
    body: 'Gunakan aplikasi Notes untuk menyimpan ide cepat, daftar tugas, atau ringkasan kerja.\nSemua catatan tersimpan lokal di browser/perangkat.',
    pinned: true,
    updatedAt: new Date().toISOString(),
  },
];

export function loadFiles(): WorkspaceFile[] {
  return readJson<WorkspaceFile[]>(KEYS.files, INITIAL_FILES);
}
export function saveFiles(files: WorkspaceFile[]): void {
  writeJson(KEYS.files, files);
}

export function loadNotes(): NoteItem[] {
  return readJson<NoteItem[]>(KEYS.notes, INITIAL_NOTES);
}
export function saveNotes(notes: NoteItem[]): void {
  writeJson(KEYS.notes, notes);
}

export function loadCalendarEvents(): CalendarEventItem[] {
  return readJson<CalendarEventItem[]>(KEYS.events, []);
}
export function saveCalendarEvents(events: CalendarEventItem[]): void {
  writeJson(KEYS.events, events);
}

export function loadGalleryPhotos(): GalleryPhoto[] {
  return readJson<GalleryPhoto[]>(KEYS.photos, []);
}
export function saveGalleryPhotos(photos: GalleryPhoto[]): void {
  writeJson(KEYS.photos, photos);
}

export function loadRecycleBin(): RecycledEntry[] {
  return readJson<RecycledEntry[]>(KEYS.recycle, []);
}
export function saveRecycleBin(items: RecycledEntry[]): void {
  writeJson(KEYS.recycle, items);
}

export function loadFeedback(): FeedbackSubmission[] {
  return readJson<FeedbackSubmission[]>(KEYS.feedback, []);
}
export function saveFeedback(items: FeedbackSubmission[]): void {
  writeJson(KEYS.feedback, items);
}

export function loadRecentAppIds(): string[] {
  return readJson<string[]>(KEYS.recentApps, ['files', 'notes', 'chrome', 'weather']);
}
export function saveRecentAppIds(ids: string[]): void {
  writeJson(KEYS.recentApps, ids.slice(0, 6));
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
