import { ReaderFormat, ReaderTheme, ReadingHistoryItem } from '../types';

export interface ReaderPreferences {
  theme: ReaderTheme;
  fontSize: number; // percentage 85..160
  fontFamily: 'serif' | 'sans';
}

export interface PersistedBookProgress {
  bookId: string;
  currentPage: number;
  totalPages: number;
  progress: number;
  epubCfi?: string;
  pdfPage?: number;
  format?: ReaderFormat;
  updatedAt: string;
}

const PREFS_STORAGE_KEY = 'caseiro_reader_preferences_v1';
const PROGRESS_PREFIX = 'caseiro_reader_progress_v1_';

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  theme: 'sepia',
  fontSize: 105,
  fontFamily: 'serif',
};

export function loadReaderPreferences(): ReaderPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_READER_PREFERENCES;
    const parsed = JSON.parse(raw);
    const theme: ReaderTheme =
      parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'sepia'
        ? parsed.theme
        : DEFAULT_READER_PREFERENCES.theme;
    const fontSize =
      typeof parsed.fontSize === 'number' && parsed.fontSize >= 80 && parsed.fontSize <= 170
        ? parsed.fontSize
        : DEFAULT_READER_PREFERENCES.fontSize;
    const fontFamily: 'serif' | 'sans' =
      parsed.fontFamily === 'sans' ? 'sans' : 'serif';
    return { theme, fontSize, fontFamily };
  } catch {
    return DEFAULT_READER_PREFERENCES;
  }
}

export function saveReaderPreferences(prefs: ReaderPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function loadBookProgress(bookId: string): PersistedBookProgress | null {
  try {
    const raw = localStorage.getItem(`${PROGRESS_PREFIX}${bookId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      bookId,
      currentPage: typeof parsed.currentPage === 'number' ? Math.max(0, parsed.currentPage) : 0,
      totalPages: typeof parsed.totalPages === 'number' ? Math.max(1, parsed.totalPages) : 1,
      progress: typeof parsed.progress === 'number' ? Math.min(100, Math.max(0, parsed.progress)) : 0,
      epubCfi: typeof parsed.epubCfi === 'string' && parsed.epubCfi.length > 0 ? parsed.epubCfi : undefined,
      pdfPage: typeof parsed.pdfPage === 'number' && parsed.pdfPage >= 1 ? parsed.pdfPage : undefined,
      format:
        parsed.format === 'epub' || parsed.format === 'pdf' || parsed.format === 'text'
          ? parsed.format
          : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveBookProgress(bookId: string, progress: Omit<PersistedBookProgress, 'bookId' | 'updatedAt'>): PersistedBookProgress {
  const payload: PersistedBookProgress = {
    bookId,
    currentPage: Math.max(0, Math.floor(progress.currentPage)),
    totalPages: Math.max(1, Math.floor(progress.totalPages)),
    progress: Math.min(100, Math.max(0, Math.round(progress.progress))),
    epubCfi: progress.epubCfi || undefined,
    pdfPage: progress.pdfPage && progress.pdfPage >= 1 ? Math.floor(progress.pdfPage) : undefined,
    format: progress.format,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(`${PROGRESS_PREFIX}${bookId}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
  return payload;
}

export function mergeInitialProgress(
  bookId: string,
  cloudHistory?: ReadingHistoryItem | null,
  fallbackPage = 0
): PersistedBookProgress {
  const local = loadBookProgress(bookId);

  if (local && cloudHistory) {
    // Prefer whichever has richer or further progress (or newer local state)
    const localHasPosition = local.currentPage > 0 || Boolean(local.epubCfi) || (local.pdfPage ?? 1) > 1;
    const cloudHasPosition = cloudHistory.currentPage > 0 || Boolean(cloudHistory.epubCfi) || (cloudHistory.pdfPage ?? 1) > 1;

    if (localHasPosition && !cloudHasPosition) return local;
    if (cloudHasPosition && !localHasPosition) {
      return {
        bookId,
        currentPage: Math.max(0, cloudHistory.currentPage || 0),
        totalPages: 1,
        progress: cloudHistory.progress || 0,
        epubCfi: cloudHistory.epubCfi,
        pdfPage: cloudHistory.pdfPage,
        format: cloudHistory.format,
        updatedAt: cloudHistory.lastRead || new Date().toISOString(),
      };
    }

    return {
      bookId,
      currentPage: local.currentPage || cloudHistory.currentPage || fallbackPage,
      totalPages: local.totalPages || 1,
      progress: Math.max(local.progress || 0, cloudHistory.progress || 0),
      epubCfi: local.epubCfi || cloudHistory.epubCfi,
      pdfPage: local.pdfPage || cloudHistory.pdfPage,
      format: local.format || cloudHistory.format,
      updatedAt: local.updatedAt,
    };
  }

  if (local) return local;

  if (cloudHistory) {
    return {
      bookId,
      currentPage: Math.max(0, cloudHistory.currentPage || fallbackPage),
      totalPages: 1,
      progress: cloudHistory.progress || 0,
      epubCfi: cloudHistory.epubCfi,
      pdfPage: cloudHistory.pdfPage,
      format: cloudHistory.format,
      updatedAt: cloudHistory.lastRead || new Date().toISOString(),
    };
  }

  return {
    bookId,
    currentPage: Math.max(0, fallbackPage),
    totalPages: 1,
    progress: 0,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Safely converts a base64 Data URL into an ArrayBuffer for react-reader (epubjs) or pdfjs-dist.
 */
export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const binaryStr = window.atob(base64);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return bytes.buffer;
  } catch (err) {
    console.warn('Falha ao converter Data URL para ArrayBuffer:', err);
    return null;
  }
}
