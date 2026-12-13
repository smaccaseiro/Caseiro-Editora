import { useState, useEffect, useMemo, useRef, useCallback, FormEvent, ChangeEvent, TouchEvent } from 'react';
import { ReactReader, ReactReaderStyle, IReactReaderStyle } from 'react-reader';
import type { NavItem, Rendition } from 'epubjs';
import {
  X,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Search,
  Sun,
  Moon,
  ScrollText,
  FileText,
  Download,
  Lock,
  Star,
  List,
  Type,
  Minus,
  Plus,
  FolderOpen,
  BookmarkCheck,
  Palette,
  Loader2,
  Calendar,
  Clock,
  Sparkles,
} from 'lucide-react';
import { Book, ReaderFormat, ReaderTheme, ReadingHistoryItem, TranslationSet } from '../types';
import { translations, translateCategory } from '../data/translations';
import {
  dataUrlToArrayBuffer,
  loadReaderPreferences,
  mergeInitialProgress,
  saveBookProgress,
  saveReaderPreferences,
} from '../utils/readerStorage';
import PdfCanvasViewer from './PdfCanvasViewer';

export interface ReaderProgressUpdate {
  currentPage: number;
  progress: number;
  epubCfi?: string;
  pdfPage?: number;
  format: ReaderFormat;
}

export interface EbookReaderProps {
  book: Book;
  t?: TranslationSet;
  initialPage?: number;
  initialHistory?: ReadingHistoryItem | null;
  isSampleMode?: boolean;
  maxSamplePages?: number;
  onSubscribe?: () => void;
  onProgressChange?: (update: ReaderProgressUpdate) => void;
  onClose: (currentPage: number, progress: number, details?: ReaderProgressUpdate) => void;
}

const THEME_PALETTES: Record<
  ReaderTheme,
  {
    label: string;
    bg: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    accent: string;
    readerBg: string;
    readerText: string;
  }
> = {
  light: {
    label: 'Claro',
    bg: '#f8faf9',
    surface: '#ffffff',
    text: '#1c2420',
    muted: '#5c6b63',
    border: 'rgba(28, 36, 32, 0.12)',
    accent: '#c5a059',
    readerBg: '#ffffff',
    readerText: '#1c2420',
  },
  sepia: {
    label: 'Sépia',
    bg: '#efe5cc',
    surface: '#f7f0dd',
    text: '#3f311b',
    muted: '#745e3c',
    border: 'rgba(63, 49, 27, 0.15)',
    accent: '#9c7322',
    readerBg: '#f6eed9',
    readerText: '#3f311b',
  },
  dark: {
    label: 'Escuro',
    bg: '#08120d',
    surface: '#0e1d15',
    text: '#e6eee9',
    muted: '#94a89d',
    border: 'rgba(230, 238, 233, 0.12)',
    accent: '#d4af37',
    readerBg: '#0b1611',
    readerText: '#e6eee9',
  },
};

function isValidRemoteOrUploadUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.startsWith('/uploads/') || url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/api/');
}

function isGenericPlaceholderContent(content?: string[]): boolean {
  if (!Array.isArray(content) || content.length === 0) return true;
  const nonEmpty = content.map((c) => (typeof c === 'string' ? c.trim() : '')).filter(Boolean);
  if (nonEmpty.length === 0) return true;
  if (/^Capítulo\s+1:\s*Introdução\s+a\s+/i.test(nonEmpty[0])) return true;
  return nonEmpty.every(
    (entry) =>
      /^Capítulo\s+\d+:\s*(Introdução\s+a\s+|Desenvolvimento de Personagens|O Clímax Decisivo|Conclusão Geral)/i.test(entry) ||
      /jornada extraordinária escrita por/i.test(entry)
  );
}

export default function EbookReader({
  book,
  t = translations.pt,
  initialPage = 0,
  initialHistory = null,
  isSampleMode = false,
  maxSamplePages = 2,
  onSubscribe,
  onProgressChange,
  onClose,
}: EbookReaderProps) {
  // Local override file loaded directly from the reader toolbar (.epub or .pdf)
  const [localFile, setLocalFile] = useState<{
    name: string;
    format: 'epub' | 'pdf';
    buffer: ArrayBuffer;
  } | null>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);

  // Detect real EPUB & PDF sources attached to the book (or loaded locally)
  const hasBookEpub =
    (typeof book.epubData === 'string' && book.epubData.startsWith('data:')) ||
    isValidRemoteOrUploadUrl(book.epubUrl);

  const hasBookPdf =
    (typeof book.pdfData === 'string' && book.pdfData.startsWith('data:application/pdf')) ||
    isValidRemoteOrUploadUrl(book.pdfUrl);

  const epubSource = useMemo<string | ArrayBuffer | null>(() => {
    if (localFile?.format === 'epub') return localFile.buffer;
    if (typeof book.epubData === 'string' && book.epubData.startsWith('data:')) {
      return dataUrlToArrayBuffer(book.epubData);
    }
    if (isValidRemoteOrUploadUrl(book.epubUrl)) {
      return book.epubUrl as string;
    }
    return null;
  }, [localFile, book.epubData, book.epubUrl]);

  const pdfSource = useMemo<string | ArrayBuffer | null>(() => {
    if (localFile?.format === 'pdf') return localFile.buffer;
    if (typeof book.pdfData === 'string' && book.pdfData.startsWith('data:application/pdf')) {
      return dataUrlToArrayBuffer(book.pdfData);
    }
    if (isValidRemoteOrUploadUrl(book.pdfUrl)) {
      return book.pdfUrl as string;
    }
    return null;
  }, [localFile, book.pdfData, book.pdfUrl]);

  const downloadHref = useMemo<string | null>(() => {
    if (book.epubData?.startsWith('data:')) return book.epubData;
    if (isValidRemoteOrUploadUrl(book.epubUrl)) return book.epubUrl || null;
    if (book.pdfData?.startsWith('data:')) return book.pdfData;
    if (isValidRemoteOrUploadUrl(book.pdfUrl)) return book.pdfUrl || null;
    return null;
  }, [book.epubData, book.epubUrl, book.pdfData, book.pdfUrl]);

  const downloadFileName = useMemo<string>(() => {
    if (book.epubData?.startsWith('data:') || isValidRemoteOrUploadUrl(book.epubUrl)) {
      return book.epubName || `${book.title}.epub`;
    }
    return book.pdfName || `${book.title}.pdf`;
  }, [book]);

  const isPlaceholderContent = useMemo(
    () => isGenericPlaceholderContent(book.content),
    [book.content]
  );

  const pages = useMemo<string[]>(() => {
    if (!isPlaceholderContent && book.content && book.content.length > 0) return book.content;
    return [book.description || t.heroSub];
  }, [isPlaceholderContent, book.content, book.description, t.heroSub]);

  // Storage key (if user opens a local file, scope persistence to that file so it also restores)
  const progressStorageKey = localFile ? `local_${localFile.name}` : book.id;

  // Merge cloud history + localStorage progress
  const restoredProgress = useMemo(
    () => mergeInitialProgress(progressStorageKey, localFile ? null : initialHistory, initialPage),
    [progressStorageKey, localFile, initialHistory, initialPage]
  );

  // Determine best initial format
  const resolveInitialFormat = (): ReaderFormat => {
    if (localFile) return localFile.format;
    if (restoredProgress.format === 'epub' && hasBookEpub) return 'epub';
    if (restoredProgress.format === 'pdf' && hasBookPdf) return 'pdf';
    if (hasBookEpub) return 'epub';
    if (hasBookPdf && isPlaceholderContent) return 'pdf';
    if (hasBookPdf && restoredProgress.pdfPage && restoredProgress.pdfPage > 1) return 'pdf';
    return 'text';
  };

  // Persisted reader preferences (theme, font size, font family)
  const initialPrefs = useMemo(() => loadReaderPreferences(), []);
  const [theme, setTheme] = useState<ReaderTheme>(initialPrefs.theme);
  const [fontSize, setFontSize] = useState<number>(initialPrefs.fontSize);
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans'>(initialPrefs.fontFamily);
  const [preservePdfColors, setPreservePdfColors] = useState<boolean>(false);

  const [activeFormat, setActiveFormat] = useState<ReaderFormat>(resolveInitialFormat);

  // Text mode pagination
  const totalTextPages = pages.length;
  const maxTextPageIndex = isSampleMode
    ? Math.min(totalTextPages - 1, Math.max(0, maxSamplePages - 1))
    : totalTextPages - 1;
  const [textPage, setTextPage] = useState<number>(() =>
    isSampleMode ? 0 : Math.min(Math.max(0, restoredProgress.currentPage || 0), totalTextPages - 1)
  );

  // PDF mode pagination (1-based)
  const [pdfTotalPages, setPdfTotalPages] = useState<number>(Math.max(1, book.pages || 1));
  const [pdfPage, setPdfPage] = useState<number>(() =>
    isSampleMode ? 1 : Math.max(1, restoredProgress.pdfPage || (restoredProgress.currentPage ? restoredProgress.currentPage + 1 : 1))
  );

  // EPUB mode (react-reader) state
  const [epubLocation, setEpubLocation] = useState<string | number>(
    () => (isSampleMode ? 0 : restoredProgress.epubCfi || 0)
  );
  const [epubToc, setEpubToc] = useState<NavItem[]>([]);
  const [epubChapterLabel, setEpubChapterLabel] = useState<string>('');
  const [epubProgressPercent, setEpubProgressPercent] = useState<number>(restoredProgress.progress || 0);
  const [epubPageInfo, setEpubPageInfo] = useState<{ page: number; total: number }>({
    page: Math.max(1, (restoredProgress.currentPage || 0) + 1),
    total: Math.max(1, book.pages || 1),
  });
  const [epubSampleTurns, setEpubSampleTurns] = useState<number>(0);
  const renditionRef = useRef<Rendition | null>(null);

  // Drawers & UI states
  const [sideDrawer, setSideDrawer] = useState<'toc' | 'search' | null>(null);
  const [appearanceOpen, setAppearanceOpen] = useState<boolean>(false);
  const [showSampleGate, setShowSampleGate] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [submittedSearch, setSubmittedSearch] = useState<string>('');
  const [textSearchResults, setTextSearchResults] = useState<{ pageIndex: number; text: string }[]>([]);
  const [epubSearchResults, setEpubSearchResults] = useState<{ cfi: string; excerpt: string }[]>([]);
  const [resumedBanner, setResumedBanner] = useState<string | null>(() => {
    if (isSampleMode) return null;
    if (restoredProgress.epubCfi && hasBookEpub) {
      return `Leitura retomada (${restoredProgress.progress || 1}% concluído)`;
    }
    if (restoredProgress.pdfPage && restoredProgress.pdfPage > 1 && hasBookPdf) {
      return `Leitura retomada na página ${restoredProgress.pdfPage}`;
    }
    if (restoredProgress.currentPage > 0) {
      return `Leitura retomada na secção ${restoredProgress.currentPage + 1}`;
    }
    return null;
  });

  const latestProgressRef = useRef<ReaderProgressUpdate>({
    currentPage: restoredProgress.currentPage || 0,
    progress: restoredProgress.progress || 0,
    epubCfi: restoredProgress.epubCfi,
    pdfPage: restoredProgress.pdfPage,
    format: activeFormat,
  });

  const syncTimerRef = useRef<number | null>(null);

  // Auto-hide resumed reading banner after 3.5s
  useEffect(() => {
    if (!resumedBanner) return;
    const timer = window.setTimeout(() => setResumedBanner(null), 3500);
    return () => window.clearTimeout(timer);
  }, [resumedBanner]);

  // Persist user reading preferences (theme, fontSize, fontFamily)
  useEffect(() => {
    saveReaderPreferences({ theme, fontSize, fontFamily });
  }, [theme, fontSize, fontFamily]);

  // Apply live theme + typography to EPUB rendition whenever settings change
  const applyEpubTheme = useCallback(
    (rendition: Rendition, nextTheme: ReaderTheme, nextFontSize: number, nextFamily: 'serif' | 'sans') => {
      const palette = THEME_PALETTES[nextTheme];
      const fontStack =
        nextFamily === 'serif'
          ? '"Playfair Display", Georgia, "Times New Roman", serif'
          : '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';

      try {
        rendition.themes.register('caseiro-active', {
          html: {
            background: `${palette.readerBg} !important`,
            color: `${palette.readerText} !important`,
          },
          body: {
            background: `${palette.readerBg} !important`,
            color: `${palette.readerText} !important`,
            'font-family': `${fontStack} !important`,
            'line-height': '1.75 !important',
            padding: '16px 24px !important',
          },
          'p, div, span, li, blockquote': {
            color: `${palette.readerText} !important`,
            'font-family': `${fontStack} !important`,
          },
          'h1, h2, h3, h4, h5, h6': {
            color: `${palette.readerText} !important`,
          },
          a: {
            color: `${palette.accent} !important`,
          },
        });
        rendition.themes.select('caseiro-active');
        rendition.themes.fontSize(`${nextFontSize}%`);
      } catch (err) {
        console.warn('Não foi possível aplicar estilo EPUB:', err);
      }
    },
    []
  );

  useEffect(() => {
    if (renditionRef.current && activeFormat === 'epub') {
      applyEpubTheme(renditionRef.current, theme, fontSize, fontFamily);
    }
  }, [theme, fontSize, fontFamily, activeFormat, applyEpubTheme]);

  // Centralized persistence helper (immediate localStorage + debounced Firestore callback)
  const recordProgress = useCallback(
    (update: ReaderProgressUpdate, totalPagesCount: number) => {
      latestProgressRef.current = update;
      if (isSampleMode) return;

      saveBookProgress(progressStorageKey, {
        currentPage: update.currentPage,
        totalPages: totalPagesCount,
        progress: update.progress,
        epubCfi: update.epubCfi,
        pdfPage: update.pdfPage,
        format: update.format,
      });

      if (onProgressChange && !localFile) {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          onProgressChange(update);
        }, 1200);
      }
    },
    [isSampleMode, progressStorageKey, onProgressChange, localFile]
  );

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Persist text page turns
  useEffect(() => {
    if (activeFormat !== 'text') return;
    const pct = Math.round(((textPage + 1) / Math.max(1, totalTextPages)) * 100);
    recordProgress(
      {
        currentPage: textPage,
        progress: pct,
        epubCfi: latestProgressRef.current.epubCfi,
        pdfPage: latestProgressRef.current.pdfPage,
        format: 'text',
      },
      totalTextPages
    );
  }, [activeFormat, textPage, totalTextPages, recordProgress]);

  // Persist PDF page turns
  useEffect(() => {
    if (activeFormat !== 'pdf') return;
    const safeTotal = Math.max(1, pdfTotalPages);
    const pct = Math.round((Math.min(pdfPage, safeTotal) / safeTotal) * 100);
    recordProgress(
      {
        currentPage: Math.max(0, pdfPage - 1),
        progress: pct,
        epubCfi: latestProgressRef.current.epubCfi,
        pdfPage,
        format: 'pdf',
      },
      safeTotal
    );
  }, [activeFormat, pdfPage, pdfTotalPages, recordProgress]);

  // Handle EPUB location changes from react-reader
  const handleEpubLocationChanged = useCallback(
    (epubcfi: string) => {
      if (isSampleMode) {
        setEpubSampleTurns((turns) => {
          const next = turns + 1;
          if (next > maxSamplePages) {
            setShowSampleGate(true);
            return turns;
          }
          return next;
        });
      }

      setEpubLocation(epubcfi);

      const rendition = renditionRef.current;
      let pageNum = epubPageInfo.page;
      let totalNum = epubPageInfo.total;
      let pct = epubProgressPercent;

      if (rendition?.location?.start) {
        const startLoc = rendition.location.start;
        if (startLoc.displayed?.page) pageNum = startLoc.displayed.page;
        if (startLoc.displayed?.total) totalNum = startLoc.displayed.total;

        // Calculate global book percentage if locations were generated
        const bookObj: any = rendition.book;
        if (bookObj?.locations?.length && bookObj.locations.length() > 0) {
          const rawPct = bookObj.locations.percentageFromCfi(epubcfi);
          if (typeof rawPct === 'number' && Number.isFinite(rawPct)) {
            pct = Math.min(100, Math.max(1, Math.round(rawPct * 100)));
          }
        } else if (typeof startLoc.index === 'number' && bookObj?.spine?.length) {
          pct = Math.min(100, Math.max(1, Math.round(((startLoc.index + 1) / bookObj.spine.length) * 100)));
        }

        // Match chapter title from TOC
        if (epubToc.length > 0 && startLoc.href) {
          const matched = epubToc.find((item) => startLoc.href.includes(item.href.split('#')[0]));
          if (matched?.label) setEpubChapterLabel(matched.label.trim());
        }
      }

      setEpubPageInfo({ page: pageNum, total: totalNum });
      setEpubProgressPercent(pct);

      recordProgress(
        {
          currentPage: Math.max(0, pageNum - 1),
          progress: pct,
          epubCfi: epubcfi,
          pdfPage: latestProgressRef.current.pdfPage,
          format: 'epub',
        },
        totalNum
      );
    },
    [isSampleMode, maxSamplePages, epubPageInfo.page, epubPageInfo.total, epubProgressPercent, epubToc, recordProgress]
  );

  // Handle react-reader getRendition callback
  const handleGetRendition = useCallback(
    (rendition: Rendition) => {
      renditionRef.current = rendition;
      applyEpubTheme(rendition, theme, fontSize, fontFamily);

      // Generate locations asynchronously for accurate percentage tracking
      rendition.book.ready
        .then(() => {
          const locations: any = rendition.book.locations;
          if (locations && (!locations.length || locations.length() === 0)) {
            return locations.generate(1200);
          }
          return undefined;
        })
        .catch(() => {
          // Non-fatal if EPUB has minimal spine
        });
    },
    [applyEpubTheme, theme, fontSize, fontFamily]
  );

  // Navigation handlers
  const effectiveMaxPdfPage = isSampleMode ? Math.min(pdfTotalPages, Math.max(1, maxSamplePages)) : pdfTotalPages;

  const handleNext = useCallback(() => {
    if (showSampleGate) return;

    if (activeFormat === 'epub') {
      if (isSampleMode && epubSampleTurns >= maxSamplePages) {
        setShowSampleGate(true);
        return;
      }
      renditionRef.current?.next();
      return;
    }

    if (activeFormat === 'pdf') {
      if (isSampleMode && pdfPage >= effectiveMaxPdfPage) {
        setShowSampleGate(true);
        return;
      }
      if (pdfPage < pdfTotalPages) {
        setPdfPage((p) => p + 1);
      }
      return;
    }

    // Text mode
    if (isSampleMode && textPage >= maxTextPageIndex) {
      setShowSampleGate(true);
      return;
    }
    if (textPage < totalTextPages - 1) {
      setTextPage((p) => p + 1);
    }
  }, [
    showSampleGate,
    activeFormat,
    isSampleMode,
    epubSampleTurns,
    maxSamplePages,
    pdfPage,
    effectiveMaxPdfPage,
    pdfTotalPages,
    textPage,
    maxTextPageIndex,
    totalTextPages,
  ]);

  const handlePrev = useCallback(() => {
    if (showSampleGate) {
      setShowSampleGate(false);
      return;
    }

    if (activeFormat === 'epub') {
      renditionRef.current?.prev();
      return;
    }

    if (activeFormat === 'pdf') {
      if (pdfPage > 1) setPdfPage((p) => p - 1);
      return;
    }

    if (textPage > 0) setTextPage((p) => p - 1);
  }, [showSampleGate, activeFormat, pdfPage, textPage]);

  const handleClose = useCallback(() => {
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    const snapshot = latestProgressRef.current;
    if (!isSampleMode) {
      saveBookProgress(progressStorageKey, {
        currentPage: snapshot.currentPage,
        totalPages:
          activeFormat === 'pdf'
            ? pdfTotalPages
            : activeFormat === 'epub'
            ? epubPageInfo.total
            : totalTextPages,
        progress: snapshot.progress,
        epubCfi: snapshot.epubCfi,
        pdfPage: snapshot.pdfPage,
        format: snapshot.format,
      });
    }
    onClose(snapshot.currentPage, snapshot.progress, snapshot);
  }, [isSampleMode, progressStorageKey, activeFormat, pdfTotalPages, epubPageInfo.total, totalTextPages, onClose]);

  // Keyboard shortcuts: Esc to close, Left/Right arrows to turn pages
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        if (sideDrawer) setSideDrawer(null);
        else if (appearanceOpen) setAppearanceOpen(false);
        else handleClose();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, handleNext, handlePrev, sideDrawer, appearanceOpen]);

  const isEditorialPreview = activeFormat === 'text' && !localFile && isPlaceholderContent;

  // Touch swipe navigation on mobile (for text & PDF modes; EPUB has native swipeable)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleTouchStart = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      if (activeFormat === 'epub' || e.touches.length !== 1) return;
      const touch = e.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    },
    [activeFormat]
  );

  const handleTouchEnd = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      if (activeFormat === 'epub' || !touchStartRef.current || e.changedTouches.length !== 1) {
        touchStartRef.current = null;
        return;
      }
      const start = touchStartRef.current;
      touchStartRef.current = null;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const elapsed = Date.now() - start.time;

      // Ignore slow drags or vertical scrolling
      if (elapsed > 700 || Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) {
        return;
      }

      if (dx < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    },
    [activeFormat, handleNext, handlePrev]
  );

  // Open a local EPUB or PDF directly in the reader
  const handleLocalFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isEpub = lower.endsWith('.epub') || file.type === 'application/epub+zip';
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    if (!isEpub && !isPdf) return;

    const buffer = await file.arrayBuffer();
    const format: 'epub' | 'pdf' = isEpub ? 'epub' : 'pdf';
    const savedLocal = mergeInitialProgress(`local_${file.name}`, null, 0);

    setLocalFile({ name: file.name, format, buffer });
    setActiveFormat(format);
    setShowSampleGate(false);

    if (format === 'epub') {
      setEpubLocation(savedLocal.epubCfi || 0);
      setEpubProgressPercent(savedLocal.progress || 0);
      if (savedLocal.epubCfi) setResumedBanner(`Retomado em ${file.name} (${savedLocal.progress}%)`);
    } else {
      const startPdf = savedLocal.pdfPage || 1;
      setPdfPage(startPdf);
      if (startPdf > 1) setResumedBanner(`Retomado na página ${startPdf} de ${file.name}`);
    }
    e.target.value = '';
  };

  // Search handler (works for both Text & EPUB)
  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setTextSearchResults([]);
      setEpubSearchResults([]);
      setSubmittedSearch('');
      return;
    }

    if (activeFormat === 'epub') {
      setSubmittedSearch(q);
      return;
    }

    const results: { pageIndex: number; text: string }[] = [];
    pages.forEach((pageText, index) => {
      if (isSampleMode && index > maxTextPageIndex) return;
      if (pageText.toLowerCase().includes(q.toLowerCase())) {
        results.push({ pageIndex: index, text: pageText });
      }
    });
    setTextSearchResults(results);
  };

  const palette = THEME_PALETTES[theme];

  // Custom ReactReaderStyle synchronized with Light / Sepia / Dark editorial palettes
  const customEpubReaderStyles = useMemo<IReactReaderStyle>(
    () => ({
      ...ReactReaderStyle,
      container: {
        ...ReactReaderStyle.container,
        backgroundColor: palette.bg,
        overflow: 'hidden',
        height: '100%',
      },
      readerArea: {
        ...ReactReaderStyle.readerArea,
        backgroundColor: palette.readerBg,
        transition: 'background-color 200ms ease',
      },
      titleArea: {
        ...ReactReaderStyle.titleArea,
        display: 'none',
      },
      reader: {
        ...ReactReaderStyle.reader,
        top: 12,
        bottom: 12,
        left: 20,
        right: 20,
      },
      arrow: {
        ...ReactReaderStyle.arrow,
        color: palette.muted,
        fontSize: 42,
      },
      arrowHover: {
        ...ReactReaderStyle.arrowHover,
        color: palette.accent,
      },
      tocButton: {
        ...ReactReaderStyle.tocButton,
        display: 'none',
      },
      tocArea: {
        ...ReactReaderStyle.tocArea,
        display: 'none',
      },
    }),
    [palette]
  );

  // Typography helper for text mode
  const textFontSizePx = Math.round((17 * fontSize) / 100);

  const highlightText = (text: string, search: string) => {
    if (!search.trim()) return text;
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === search.toLowerCase() ? (
            <mark key={i} className="bg-amber-300/80 text-gray-950 px-0.5 rounded-xs">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </span>
    );
  };

  const decreaseFontSize = () => setFontSize((prev) => Math.max(85, prev - 10));
  const increaseFontSize = () => setFontSize((prev) => Math.min(160, prev + 10));

  // Progress readout for footer
  const displayProgressPercent =
    activeFormat === 'epub'
      ? epubProgressPercent
      : activeFormat === 'pdf'
      ? Math.round((Math.min(pdfPage, effectiveMaxPdfPage) / Math.max(1, isSampleMode ? effectiveMaxPdfPage : pdfTotalPages)) * 100)
      : Math.round(((textPage + 1) / Math.max(1, isSampleMode ? maxTextPageIndex + 1 : totalTextPages)) * 100);

  const availableFormats: { id: ReaderFormat; label: string; enabled: boolean }[] = [
    { id: 'epub', label: 'EPUB', enabled: Boolean(epubSource) },
    { id: 'pdf', label: 'PDF', enabled: Boolean(pdfSource) },
    { id: 'text', label: 'Texto', enabled: true },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-200"
      style={{ backgroundColor: palette.bg, color: palette.text }}
      role="dialog"
      aria-modal="true"
      aria-label={`Leitor de e-book: ${book.title}`}
    >
      {/* Hidden local EPUB/PDF input */}
      <input
        ref={localFileInputRef}
        type="file"
        accept=".epub,.pdf,application/epub+zip,application/pdf"
        className="hidden"
        onChange={handleLocalFileSelect}
      />

      {/* TOP TOOLBAR */}
      <header
        className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b z-20 transition-colors duration-200"
        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
      >
        {/* Left: Book identity */}
        <div className="flex items-center gap-3 min-w-0">
          <BookOpen className="w-5 h-5 shrink-0" style={{ color: palette.accent }} />
          <div className="min-w-0 text-left">
            <h4 className="font-serif font-bold text-sm sm:text-base truncate leading-tight">
              {localFile ? localFile.name : book.title}
            </h4>
            <div className="flex items-center gap-1.5 text-[11px] truncate" style={{ color: palette.muted }}>
              <span className="truncate">{book.author}</span>
              {isSampleMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold whitespace-nowrap" style={{ color: palette.accent }}>
                    {t.readerFreeSample}
                  </span>
                </>
              )}
              {activeFormat === 'epub' && epubChapterLabel && (
                <>
                  <span aria-hidden="true" className="hidden md:inline">·</span>
                  <span className="hidden md:inline truncate max-w-[200px]">{epubChapterLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center: Format switcher (only show formats available or allow quick switch) */}
        <div
          className="hidden lg:flex items-center p-1 rounded-lg border shrink-0"
          style={{ borderColor: palette.border, backgroundColor: palette.bg }}
        >
          {availableFormats
            .filter((f) => f.enabled)
            .map((fmt) => {
              const isActive = activeFormat === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setShowSampleGate(false);
                    setActiveFormat(fmt.id);
                  }}
                  className="px-3 py-1 rounded-md text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  style={
                    isActive
                      ? { backgroundColor: palette.accent, color: '#0c1611' }
                      : { color: palette.muted }
                  }
                >
                  {fmt.label}
                </button>
              );
            })}
        </div>

        {/* Right: Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Open local EPUB / PDF */}
          {!isSampleMode && (
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ borderColor: palette.border, color: palette.text }}
              title={t.readerOpenLocal}
            >
              <FolderOpen className="w-3.5 h-3.5" style={{ color: palette.accent }} />
              <span className="hidden xl:inline">{t.readerOpenLocal}</span>
            </button>
          )}

          {/* Desktop Inline Font Size */}
          <div
            className="hidden md:flex items-center rounded-lg border px-1 py-0.5 shrink-0"
            style={{ borderColor: palette.border }}
            aria-label="Tamanho de letra"
          >
            <button
              type="button"
              onClick={decreaseFontSize}
              disabled={fontSize <= 85}
              className="p-1.5 rounded-md hover:opacity-80 disabled:opacity-35 cursor-pointer"
              title="Diminuir tamanho da letra"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-semibold tabular-nums select-none min-w-[44px] text-center">
              {fontSize}%
            </span>
            <button
              type="button"
              onClick={increaseFontSize}
              disabled={fontSize >= 160}
              className="p-1.5 rounded-md hover:opacity-80 disabled:opacity-35 cursor-pointer"
              title="Aumentar tamanho da letra"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Desktop Theme Switcher (Light / Sepia / Dark) */}
          <div
            className="hidden md:flex items-center p-0.5 rounded-lg border shrink-0"
            style={{ borderColor: palette.border, backgroundColor: palette.bg }}
            role="group"
            aria-label="Tema de leitura"
          >
            {(
              [
                { id: 'light', icon: Sun, label: 'Claro' },
                { id: 'sepia', icon: ScrollText, label: 'Sépia' },
                { id: 'dark', icon: Moon, label: 'Escuro' },
              ] as const
            ).map(({ id, icon: Icon, label }) => {
              const selected = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  style={
                    selected
                      ? { backgroundColor: palette.surface, color: palette.text, boxShadow: '0 1px 2px rgba(0,0,0,0.12)' }
                      : { color: palette.muted }
                  }
                  title={`Tema ${label}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Mobile / Compact Appearance Popover Trigger */}
          <button
            type="button"
            onClick={() => {
              setAppearanceOpen((v) => !v);
              setSideDrawer(null);
            }}
            className="p-2 rounded-lg border transition-colors cursor-pointer"
            style={{
              borderColor: appearanceOpen ? palette.accent : palette.border,
              color: appearanceOpen ? palette.accent : palette.text,
            }}
            title="Aparência, letra e formato"
            aria-label="Definições de leitura"
          >
            <Type className="w-4 h-4" />
          </button>

          {/* Table of Contents Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setSideDrawer((prev) => (prev === 'toc' ? null : 'toc'));
              setAppearanceOpen(false);
            }}
            className="p-2 rounded-lg border transition-colors cursor-pointer"
            style={{
              borderColor: sideDrawer === 'toc' ? palette.accent : palette.border,
              color: sideDrawer === 'toc' ? palette.accent : palette.text,
            }}
            title="Índice e Capítulos"
            aria-label="Índice e Capítulos"
          >
            <List className="w-4 h-4" />
          </button>

          {/* Search Drawer Toggle */}
          {activeFormat !== 'pdf' && (
            <button
              type="button"
              onClick={() => {
                setSideDrawer((prev) => (prev === 'search' ? null : 'search'));
                setAppearanceOpen(false);
              }}
              className="p-2 rounded-lg border transition-colors cursor-pointer"
              style={{
                borderColor: sideDrawer === 'search' ? palette.accent : palette.border,
                color: sideDrawer === 'search' ? palette.accent : palette.text,
              }}
              title="Pesquisar no livro"
              aria-label="Pesquisar no livro"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {/* Download original file */}
          {!isSampleMode && downloadHref && (
            <a
              href={downloadHref}
              download={downloadFileName}
              target={downloadHref.startsWith('http') || downloadHref.startsWith('/uploads/') ? '_blank' : undefined}
              rel="noopener noreferrer"
              className="hidden sm:inline-flex p-2 rounded-lg border transition-colors hover:opacity-80 cursor-pointer"
              style={{ borderColor: palette.border, color: palette.text }}
              title="Descarregar ficheiro original"
            >
              <Download className="w-4 h-4" />
            </a>
          )}

          {/* Close Reader */}
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg font-bold transition-transform active:scale-95 cursor-pointer shrink-0"
            style={{ backgroundColor: palette.accent, color: '#0c1611' }}
            title="Guardar progresso e fechar (Esc)"
            aria-label="Fechar leitor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* APPEARANCE POPOVER (Typography, Theme, Format, PDF Color Mode, Local File) */}
      {appearanceOpen && (
        <div
          className="absolute top-16 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl border shadow-2xl p-4 space-y-4 text-left animate-fade-in"
          style={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.text }}
        >
          <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: palette.border }}>
            <span className="text-xs font-bold tracking-wide">Preferências de Leitura</span>
            <button
              type="button"
              onClick={() => setAppearanceOpen(false)}
              className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Theme Selector */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold block" style={{ color: palette.muted }}>
              Tema de Leitura
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Claro', bg: '#ffffff', fg: '#1c2420' },
                  { id: 'sepia', label: 'Sépia', bg: '#f6eed9', fg: '#3f311b' },
                  { id: 'dark', label: 'Escuro', bg: '#0b1611', fg: '#e6eee9' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTheme(item.id)}
                  className="py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer"
                  style={{
                    backgroundColor: item.bg,
                    color: item.fg,
                    borderColor: theme === item.id ? palette.accent : 'rgba(128,128,128,0.28)',
                    boxShadow: theme === item.id ? `0 0 0 2px ${palette.accent}` : 'none',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font Size / Zoom */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold" style={{ color: palette.muted }}>
                {activeFormat === 'pdf' ? 'Ampliação do PDF' : 'Tamanho da Letra'}
              </span>
              <span className="text-xs font-bold tabular-nums">{fontSize}%</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={decreaseFontSize}
                disabled={fontSize <= 85}
                className="px-3 py-2 rounded-lg border text-xs font-bold disabled:opacity-40 cursor-pointer"
                style={{ borderColor: palette.border }}
              >
                A-
              </button>
              <input
                type="range"
                min={85}
                max={160}
                step={5}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="flex-grow accent-brand-gold cursor-pointer"
              />
              <button
                type="button"
                onClick={increaseFontSize}
                disabled={fontSize >= 160}
                className="px-3 py-2 rounded-lg border text-xs font-bold disabled:opacity-40 cursor-pointer"
                style={{ borderColor: palette.border }}
              >
                A+
              </button>
            </div>
          </div>

          {/* Font Family (EPUB & Text) */}
          {activeFormat !== 'pdf' && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold block" style={{ color: palette.muted }}>
                Tipografia
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFontFamily('serif')}
                  className="py-2 rounded-lg border text-xs font-serif font-semibold cursor-pointer"
                  style={{
                    borderColor: fontFamily === 'serif' ? palette.accent : palette.border,
                    backgroundColor: fontFamily === 'serif' ? `${palette.accent}22` : 'transparent',
                  }}
                >
                  Editorial (Serif)
                </button>
                <button
                  type="button"
                  onClick={() => setFontFamily('sans')}
                  className="py-2 rounded-lg border text-xs font-sans font-semibold cursor-pointer"
                  style={{
                    borderColor: fontFamily === 'sans' ? palette.accent : palette.border,
                    backgroundColor: fontFamily === 'sans' ? `${palette.accent}22` : 'transparent',
                  }}
                >
                  Moderna (Sans)
                </button>
              </div>
            </div>
          )}

          {/* PDF original colors toggle */}
          {activeFormat === 'pdf' && theme !== 'light' && (
            <button
              type="button"
              onClick={() => setPreservePdfColors((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer"
              style={{ borderColor: palette.border }}
            >
              <span className="flex items-center gap-2">
                <Palette className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                <span>Cores originais do PDF</span>
              </span>
              <span className="font-bold">{preservePdfColors ? 'Ativo' : 'Desligado'}</span>
            </button>
          )}

          {/* Format switcher (especially useful on mobile) */}
          <div className="space-y-2 pt-1 border-t" style={{ borderColor: palette.border }}>
            <span className="text-[11px] font-semibold block" style={{ color: palette.muted }}>
              Formato de Leitura
            </span>
            <div className="flex flex-wrap gap-2">
              {availableFormats
                .filter((f) => f.enabled)
                .map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => {
                      setShowSampleGate(false);
                      setActiveFormat(fmt.id);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                    style={
                      activeFormat === fmt.id
                        ? { backgroundColor: palette.accent, borderColor: palette.accent, color: '#0c1611' }
                        : { borderColor: palette.border, color: palette.text }
                    }
                  >
                    {fmt.label}
                  </button>
                ))}
              {!isSampleMode && (
                <button
                  type="button"
                  onClick={() => {
                    setAppearanceOpen(false);
                    localFileInputRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                  style={{ borderColor: palette.border, color: palette.accent }}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Abrir EPUB / PDF local</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RESUMED POSITION NOTICE */}
      {resumedBanner && (
        <div
          className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-lg border shadow-lg text-xs font-semibold animate-fade-in"
          style={{ backgroundColor: palette.surface, borderColor: palette.accent, color: palette.text }}
        >
          <BookmarkCheck className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
          <span>{resumedBanner}</span>
        </div>
      )}

      {/* MAIN READING VIEWPORT */}
      <div
        className="flex-grow flex relative overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Side Drawer: TOC or Search */}
        {sideDrawer && (
          <aside
            className="absolute top-0 right-0 h-full w-80 max-w-full z-30 shadow-2xl border-l flex flex-col p-4 text-left animate-fade-in"
            style={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.text }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: palette.border }}>
              <h5 className="font-serif font-bold text-sm">
                {sideDrawer === 'toc' ? 'Índice e Navegação' : 'Pesquisar no Livro'}
              </h5>
              <button
                type="button"
                onClick={() => setSideDrawer(null)}
                className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sideDrawer === 'toc' ? (
              <div className="flex-grow overflow-y-auto mt-3 space-y-1.5 pr-1">
                {activeFormat === 'epub' ? (
                  epubToc.length > 0 ? (
                    epubToc.map((item, idx) => (
                      <button
                        key={item.id || `${item.href}-${idx}`}
                        type="button"
                        onClick={() => {
                          setEpubLocation(item.href);
                          setSideDrawer(null);
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium border border-transparent hover:border-brand-gold/50 transition-colors cursor-pointer"
                        style={{ backgroundColor: palette.bg }}
                      >
                        <span className="line-clamp-2">{item.label.trim()}</span>
                      </button>
                    ))
                  ) : (
                    <p className="text-xs py-8 text-center" style={{ color: palette.muted }}>
                      Este EPUB não contém capítulos listados no índice.
                    </p>
                  )
                ) : activeFormat === 'pdf' ? (
                  <div className="space-y-3">
                    <p className="text-xs" style={{ color: palette.muted }}>
                      Ir diretamente para uma página ({pdfTotalPages} páginas no documento):
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {Array.from({ length: Math.min(effectiveMaxPdfPage, 120) }, (_, i) => i + 1).map((pg) => (
                        <button
                          key={pg}
                          type="button"
                          onClick={() => {
                            setPdfPage(pg);
                            setShowSampleGate(false);
                            setSideDrawer(null);
                          }}
                          className="py-2 rounded-md text-xs font-semibold tabular-nums border transition-colors cursor-pointer"
                          style={
                            pdfPage === pg
                              ? { backgroundColor: palette.accent, borderColor: palette.accent, color: '#0c1611' }
                              : { borderColor: palette.border, backgroundColor: palette.bg }
                          }
                        >
                          {pg}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  pages.map((section, idx) => {
                    const locked = isSampleMode && idx > maxTextPageIndex;
                    const previewLine = section.split('\n').find((l) => l.trim().length > 0) || `Secção ${idx + 1}`;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          setTextPage(idx);
                          setShowSampleGate(false);
                          setSideDrawer(null);
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-lg text-xs border transition-colors disabled:opacity-40 cursor-pointer"
                        style={{
                          backgroundColor: textPage === idx ? `${palette.accent}22` : palette.bg,
                          borderColor: textPage === idx ? palette.accent : 'transparent',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold tabular-nums">Secção {idx + 1}</span>
                          {locked && <Lock className="w-3 h-3 shrink-0" />}
                        </div>
                        <p className="truncate mt-0.5 text-[11px]" style={{ color: palette.muted }}>
                          {previewLine}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-grow flex flex-col overflow-hidden mt-3">
                <form onSubmit={handleSearchSubmit} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Introduza uma palavra..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="flex-grow px-3 py-2 rounded-lg border text-xs bg-transparent focus:outline-none"
                    style={{ borderColor: palette.border }}
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                    style={{ backgroundColor: palette.accent, color: '#0c1611' }}
                  >
                    Ir
                  </button>
                </form>

                <div className="flex-grow overflow-y-auto mt-4 space-y-2 pr-1">
                  {activeFormat === 'epub' ? (
                    epubSearchResults.length > 0 ? (
                      <>
                        <p className="text-[11px]" style={{ color: palette.muted }}>
                          {epubSearchResults.length} ocorrências encontradas
                        </p>
                        {epubSearchResults.map((res, idx) => (
                          <button
                            key={`${res.cfi}-${idx}`}
                            type="button"
                            onClick={() => {
                              setEpubLocation(res.cfi);
                              setSideDrawer(null);
                            }}
                            className="w-full text-left p-2.5 rounded-lg text-xs border border-transparent hover:border-brand-gold/50 transition-colors cursor-pointer"
                            style={{ backgroundColor: palette.bg }}
                          >
                            <p className="line-clamp-3 font-serif italic" style={{ color: palette.text }}>
                              "{res.excerpt}"
                            </p>
                          </button>
                        ))}
                      </>
                    ) : submittedSearch ? (
                      <p className="text-center text-xs pt-8" style={{ color: palette.muted }}>
                        Nenhum resultado encontrado para "{submittedSearch}".
                      </p>
                    ) : (
                      <p className="text-center text-xs pt-8" style={{ color: palette.muted }}>
                        Digite uma palavra para pesquisar no livro EPUB.
                      </p>
                    )
                  ) : textSearchResults.length > 0 ? (
                    <>
                      <p className="text-[11px]" style={{ color: palette.muted }}>
                        {textSearchResults.length} correspondências encontradas
                      </p>
                      {textSearchResults.map((res, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setTextPage(res.pageIndex);
                            setShowSampleGate(false);
                            setSideDrawer(null);
                          }}
                          className="w-full text-left p-2.5 rounded-lg text-xs border border-transparent hover:border-brand-gold/50 transition-colors cursor-pointer"
                          style={{ backgroundColor: palette.bg }}
                        >
                          <p className="font-bold mb-1 tabular-nums" style={{ color: palette.accent }}>
                            Secção {res.pageIndex + 1}
                          </p>
                          <p className="line-clamp-2 font-serif italic" style={{ color: palette.muted }}>
                            "{res.text}"
                          </p>
                        </button>
                      ))}
                    </>
                  ) : searchQuery ? (
                    <p className="text-center text-xs pt-8" style={{ color: palette.muted }}>
                      Nenhum resultado encontrado.
                    </p>
                  ) : (
                    <p className="text-center text-xs pt-8" style={{ color: palette.muted }}>
                      Digite um termo acima para pesquisar no texto.
                    </p>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* SAMPLE LIMIT GATE */}
        {showSampleGate ? (
          <div className="flex-grow flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl bg-brand-dark text-white border border-brand-gold/40 p-8 text-center space-y-5 shadow-2xl animate-fade-in">
              <div className="w-14 h-14 mx-auto rounded-full bg-brand-gold/15 border border-brand-gold/40 flex items-center justify-center text-brand-gold">
                <Lock className="w-7 h-7" />
              </div>
              <h3 className="font-serif text-2xl font-bold text-white">{t.readerSampleGateTitle}</h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                {t.freeSampleDesc}
              </p>
              <div className="flex flex-col gap-2.5 pt-2">
                {onSubscribe && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onSubscribe();
                    }}
                    className="w-full py-3.5 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    <Star className="w-4 h-4 fill-brand-dark" />
                    <span>{t.readerSampleGateCta}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSampleGate(false)}
                  className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                >
                  {t.readerBackToSample}
                </button>
              </div>
            </div>
          </div>
        ) : activeFormat === 'epub' && epubSource ? (
          /* EPUB ENGINE (react-reader + epubjs) */
          <div className="flex-grow h-full w-full relative">
            <ReactReader
              url={epubSource}
              location={epubLocation}
              locationChanged={handleEpubLocationChanged}
              getRendition={handleGetRendition}
              tocChanged={(toc) => setEpubToc(toc)}
              readerStyles={customEpubReaderStyles}
              showToc={false}
              swipeable
              searchQuery={submittedSearch || undefined}
              onSearchResults={(results) => setEpubSearchResults(results)}
              epubInitOptions={{ openAs: 'epub' }}
              epubOptions={{
                flow: 'paginated',
                manager: 'default',
                allowPopups: false,
              }}
              loadingView={
                <div className="h-full flex flex-col items-center justify-center gap-3 opacity-80">
                  <Loader2 className="w-7 h-7 animate-spin text-brand-gold" />
                  <p className="text-xs font-medium">A carregar livro EPUB...</p>
                </div>
              }
              errorView={
                <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <FileText className="w-8 h-8 text-red-400" />
                  <p className="text-sm font-semibold">Não foi possível abrir o ficheiro EPUB.</p>
                  <button
                    type="button"
                    onClick={() => setActiveFormat(pdfSource ? 'pdf' : 'text')}
                    className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#0c1611' }}
                  >
                    Mudar para {pdfSource ? 'PDF' : 'Modo Texto'}
                  </button>
                </div>
              }
            />
          </div>
        ) : activeFormat === 'pdf' && pdfSource ? (
          /* PDF ENGINE (pdfjs-dist HiDPI Canvas) */
          <PdfCanvasViewer
            source={pdfSource}
            currentPage={pdfPage}
            scalePercent={fontSize}
            theme={theme}
            preserveOriginalColors={preservePdfColors}
            onDocumentLoad={(total) => {
              setPdfTotalPages(total);
              setPdfPage((prev) => Math.min(Math.max(1, prev), isSampleMode ? Math.min(total, maxSamplePages) : total));
            }}
            onError={() => {
              if (book.content && book.content.length > 0) {
                setActiveFormat('text');
              }
            }}
          />
        ) : isEditorialPreview ? (
          /* CLEAN EDITORIAL PREVIEW (replaces generic placeholder chapters) */
          <div className="flex-grow flex justify-center p-4 sm:p-8 md:p-12 overflow-y-auto">
            <article
              className={`max-w-2xl w-full mx-auto py-4 px-2 sm:px-6 text-left select-text animate-fade-in ${
                fontFamily === 'serif' ? 'font-serif' : 'font-sans'
              }`}
            >
              <div
                className="rounded-2xl border p-6 sm:p-8 space-y-6 shadow-sm"
                style={{ backgroundColor: palette.surface, borderColor: palette.border }}
              >
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest" style={{ color: palette.accent }}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.readerEditorialPreviewBadge}</span>
                </div>

                <div className="flex flex-col sm:flex-row gap-6 items-start">
                  <div className="w-28 sm:w-32 aspect-[3/4] rounded-xl overflow-hidden shadow-lg shrink-0 border" style={{ borderColor: palette.border }}>
                    <img
                      src={book.coverUrl || '/default-cover.jpg'}
                      alt={book.title}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-cover.jpg'; }}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="space-y-2.5 min-w-0 flex-grow">
                    <p className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.accent }}>
                      {translateCategory(book.category, t)} · {book.language.toUpperCase()}
                    </p>
                    <h2 className="font-serif text-2xl sm:text-3xl font-bold leading-tight">
                      {book.title}
                    </h2>
                    <p className="text-sm font-medium" style={{ color: palette.muted }}>
                      {t.author}: <span style={{ color: palette.text }}>{book.author}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono" style={{ color: palette.muted }}>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                        <span>{book.publishedYear}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                        <span>{book.pages} {t.pagesAbbrev}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t space-y-3" style={{ borderColor: palette.border }}>
                  <h3 className="text-xs font-bold uppercase tracking-widest font-sans" style={{ color: palette.muted }}>
                    {t.synopsis}
                  </h3>
                  <div
                    className="leading-[1.85] tracking-[0.01em] whitespace-pre-line"
                    style={{ fontSize: `${textFontSizePx}px` }}
                  >
                    {highlightText(book.description || t.heroSub, searchQuery)}
                  </div>
                </div>

                <div
                  className="pt-5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-4 font-sans"
                  style={{ borderColor: palette.border }}
                >
                  <p className="text-xs leading-relaxed" style={{ color: palette.muted }}>
                    {isSampleMode ? t.readerEditorialPreviewSampleNote : t.readerEditorialPreviewNote}
                  </p>
                  {isSampleMode && onSubscribe ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onSubscribe();
                      }}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs shadow-md shrink-0 cursor-pointer"
                      style={{ backgroundColor: palette.accent, color: '#0c1611' }}
                    >
                      <Star className="w-3.5 h-3.5 fill-current" />
                      <span>{t.subscribeNow}</span>
                    </button>
                  ) : !isSampleMode ? (
                    <button
                      type="button"
                      onClick={() => localFileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-xs shrink-0 cursor-pointer"
                      style={{ borderColor: palette.accent, color: palette.accent }}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{t.readerOpenLocal}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          </div>
        ) : (
          /* REFLOWABLE EDITORIAL TEXT MODE */
          <>
            <button
              type="button"
              onClick={handlePrev}
              disabled={textPage === 0}
              className="hidden md:flex items-center justify-center w-16 lg:w-20 h-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-0 cursor-pointer shrink-0"
              title={t.readerPrevious}
            >
              <ChevronLeft className="w-7 h-7 opacity-60" />
            </button>

            <div className="flex-grow flex justify-center p-4 sm:p-8 md:p-12 overflow-y-auto">
              <article
                className={`max-w-2xl w-full mx-auto py-4 px-2 sm:px-8 text-left select-text ${
                  fontFamily === 'serif' ? 'font-serif' : 'font-sans'
                }`}
              >
                <div
                  className="flex items-center justify-between mb-8 pb-3 border-b text-xs tracking-wide"
                  style={{ borderColor: palette.border, color: palette.muted }}
                >
                  <span className="truncate">{book.title}</span>
                  <span className="tabular-nums shrink-0 ml-4">{textPage + 1} / {isSampleMode ? maxTextPageIndex + 1 : totalTextPages}</span>
                </div>

                <div
                  className="leading-[1.85] tracking-[0.01em] whitespace-pre-line"
                  style={{ fontSize: `${textFontSizePx}px` }}
                >
                  {highlightText(pages[textPage] || '', searchQuery)}
                </div>

                <div
                  className="mt-12 pt-4 border-t text-center text-xs tabular-nums space-y-1"
                  style={{ borderColor: palette.border, color: palette.muted }}
                >
                  <div>
                    {isSampleMode
                      ? `${t.readerFreeSample} · ${textPage + 1} / ${maxTextPageIndex + 1}`
                      : `${textPage + 1} / ${totalTextPages}`}
                  </div>
                  {totalTextPages > 1 && (
                    <div className="sm:hidden text-[10px] opacity-75">{t.readerSwipeHint}</div>
                  )}
                </div>
              </article>
            </div>

            <button
              type="button"
              onClick={handleNext}
              disabled={!isSampleMode && textPage === totalTextPages - 1}
              className="hidden md:flex items-center justify-center w-16 lg:w-20 h-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-0 cursor-pointer shrink-0"
              title={t.readerNext}
            >
              <ChevronRight className="w-7 h-7 opacity-60" />
            </button>
          </>
        )}
      </div>

      {/* BOTTOM NAVIGATION & PROGRESS FOOTER */}
      <footer
        className="shrink-0 border-t h-14 px-4 sm:px-6 flex items-center justify-between gap-4 z-20 select-none transition-colors duration-200"
        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
      >
        <button
          type="button"
          onClick={handlePrev}
          disabled={
            !showSampleGate &&
            ((activeFormat === 'text' && textPage === 0) || (activeFormat === 'pdf' && pdfPage <= 1))
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ borderColor: palette.border }}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{t.readerPrevious}</span>
        </button>

        {/* Center progress slider or EPUB progress bar */}
        <div className="flex items-center gap-3 flex-grow max-w-md">
          {activeFormat === 'pdf' ? (
            <>
              <input
                type="range"
                min={1}
                max={Math.max(1, effectiveMaxPdfPage)}
                value={Math.min(pdfPage, effectiveMaxPdfPage)}
                onChange={(e) => {
                  setShowSampleGate(false);
                  setPdfPage(parseInt(e.target.value, 10));
                }}
                className="flex-grow accent-brand-gold cursor-pointer"
                aria-label="PDF page"
              />
              <span className="text-xs font-mono tabular-nums whitespace-nowrap" style={{ color: palette.muted }}>
                {pdfPage}/{effectiveMaxPdfPage} · {displayProgressPercent}%
              </span>
            </>
          ) : activeFormat === 'text' ? (
            isEditorialPreview ? (
              <div className="w-full text-center text-xs font-medium truncate" style={{ color: palette.muted }}>
                {t.readerEditorialPreviewBadge}
              </div>
            ) : (
              <>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, maxTextPageIndex)}
                  value={textPage}
                  onChange={(e) => {
                    setShowSampleGate(false);
                    setTextPage(parseInt(e.target.value, 10));
                  }}
                  className="flex-grow accent-brand-gold cursor-pointer"
                  aria-label="Book section"
                />
                <span className="text-xs font-mono tabular-nums whitespace-nowrap" style={{ color: palette.muted }}>
                  {textPage + 1}/{isSampleMode ? maxTextPageIndex + 1 : totalTextPages} · {displayProgressPercent}%
                </span>
              </>
            )
          ) : (
            <div className="flex items-center gap-3 w-full">
              <div className="flex-grow h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: palette.border }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${displayProgressPercent}%`, backgroundColor: palette.accent }}
                />
              </div>
              <span className="text-xs font-mono tabular-nums whitespace-nowrap" style={{ color: palette.muted }}>
                {epubPageInfo.page}/{epubPageInfo.total} · {displayProgressPercent}%
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleNext}
          disabled={
            (!isSampleMode &&
              ((activeFormat === 'text' && textPage >= totalTextPages - 1) ||
                (activeFormat === 'pdf' && pdfPage >= pdfTotalPages))) ||
            (isEditorialPreview && !isSampleMode)
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ borderColor: palette.border }}
        >
          <span>
            {isSampleMode &&
            ((activeFormat === 'text' && textPage >= maxTextPageIndex) ||
              (activeFormat === 'pdf' && pdfPage >= effectiveMaxPdfPage))
              ? t.subscribeNow
              : t.readerNext}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}
