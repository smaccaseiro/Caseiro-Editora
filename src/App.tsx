import { useState, useEffect, useRef, MouseEvent, ComponentType } from 'react';
import { onAuthStateChanged, signOut, getRedirectResult } from 'firebase/auth';
import { translations, translateCategory, formatWorkCount } from './data/translations';
import { initialBooks } from './data/initialBooks';
import { Book, UserProfile, AppLanguage } from './types';
import { loadBooksFromIndexedDB, saveBooksToIndexedDB, cleanBookForLocalStorage } from './utils/dbStorage';
import {
  auth,
  ADMIN_EMAIL,
  fetchBooksFromFirestore,
  syncBookToFirestore,
  deleteBookFromFirestore,
  fetchCategoriesFromFirestore,
  syncCategoryToFirestore,
  deleteCategoryFromFirestore,
  ensureAdminDocInFirestore,
  fetchUserProfileFromFirestore,
  createOrUpdateUserProfileInFirestore,
  updateUserReadingStateInFirestore,
  updateUserSubscriptionInFirestore,
  fetchAllUsersForAdmin,
} from './firebase';
import Header from './components/Header';
import Hero from './components/Hero';
import BookCard from './components/BookCard';
import BookDetailModal from './components/BookDetailModal';
import ReaderModal, { ReaderProgressUpdate } from './components/ReaderModal';
import SubscriptionModal from './components/SubscriptionModal';
import UserArea from './components/UserArea';
import AdminPanel from './components/AdminPanel';
import Footer from './components/Footer';
import AuthModal from './components/AuthModal';
import InfoModals from './components/InfoModals';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  Search,
  Bell,
  CheckCircle,
  ChevronDown,
  RotateCcw,
  BookOpen,
  Rocket,
  Sparkles,
  Heart,
  Landmark,
  Briefcase,
  UtensilsCrossed,
  HeartPulse,
  Compass,
} from 'lucide-react';

const SUPPORTED_LANGUAGES: AppLanguage[] = ['pt', 'en', 'de', 'es', 'fr', 'it'];

const DEFAULT_CATEGORIES = [
  'Mistério',
  'Ficção Científica',
  'Desenvolvimento Pessoal',
  'Romance',
  'História',
  'Negócios',
  'Gastronomia',
  'Saúde',
];

const CATEGORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  'Mistério': Compass,
  'Ficção Científica': Rocket,
  'Desenvolvimento Pessoal': Sparkles,
  'Romance': Heart,
  'História': Landmark,
  'Negócios': Briefcase,
  'Gastronomia': UtensilsCrossed,
  'Saúde': HeartPulse,
};

function getCategoryIcon(category: string): ComponentType<{ className?: string }> {
  return CATEGORY_ICONS[category] || BookOpen;
}

function getDeletedCategories(): Set<string> {
  try {
    const raw = localStorage.getItem('caseiro_deleted_categories');
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function mergeWithDefaultCategories(existing: string[]): string[] {
  const deleted = getDeletedCategories();
  const merged = new Set<string>(existing.filter((c) => typeof c === 'string' && c.trim().length > 0));
  DEFAULT_CATEGORIES.forEach((cat) => {
    if (!deleted.has(cat)) {
      merged.add(cat);
    }
  });
  return Array.from(merged);
}

function CatalogSkeletonGrid() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 animate-pulse">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl overflow-hidden bg-white dark:bg-brand-charcoal border border-brand-gray/40 dark:border-brand-medium/20 shadow-md"
        >
          <div className="aspect-[3/4] w-full bg-brand-gray/50 dark:bg-brand-dark/70" />
          <div className="p-4 space-y-2.5">
            <div className="h-4 w-3/4 rounded bg-brand-gray/60 dark:bg-white/10" />
            <div className="h-3 w-1/2 rounded bg-brand-gray/50 dark:bg-white/10" />
            <div className="h-3 w-full rounded bg-brand-gray/40 dark:bg-white/5" />
            <div className="h-3 w-5/6 rounded bg-brand-gray/40 dark:bg-white/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [currentLang, setCurrentLang] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('caseiro_lang') as AppLanguage | null;
      if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'pt';
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('caseiro_theme');
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'dark';
  });

  const DUMMY_IDS = new Set(['1', '2', '3', '4', '5', '6', '7', '8']);
  const isInitialLoadDoneRef = useRef(false);

  const [books, setBooks] = useState<Book[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState<boolean>(true);

  const [categories, setCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('caseiro_categories');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) && parsed.length > 0
        ? mergeWithDefaultCategories(parsed)
        : mergeWithDefaultCategories([]);
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('caseiro_active_tab');
      if (saved && ['home', 'library', 'plans', 'user', 'admin'].includes(saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'home';
  });

  const [isAdminMode, setAdminMode] = useState<boolean>(false);

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedLanguage, setSelectedLanguage] = useState('All');

  // Book Detail & Reader state
  const [activeBookDetailId, setActiveBookDetailId] = useState<string | null>(null);
  const [activeBookReaderId, setActiveBookReaderId] = useState<string | null>(null);
  const [readerSampleMode, setReaderSampleMode] = useState<boolean>(false);

  const activeBookDetail = books.find((b) => b.id === activeBookDetailId) || null;
  const activeBookReader = books.find((b) => b.id === activeBookReaderId) || null;

  const setActiveBookDetail = (book: Book | null) => {
    setActiveBookDetailId(book ? book.id : null);
  };

  const openBookReader = (book: Book, sampleMode?: boolean) => {
    const isMember = Boolean(currentUser?.isSubscribed);
    setReaderSampleMode(sampleMode ?? !isMember);
    setActiveBookReaderId(book.id);
  };

  const [isSubscriptionOpen, setSubscriptionOpen] = useState(false);
  const [subscriptionInitialPlan, setSubscriptionInitialPlan] = useState<'monthly' | 'annual' | undefined>(undefined);
  const [isAuthOpen, setAuthOpen] = useState(false);
  const [authSubscribeIntent, setAuthSubscribeIntent] = useState(false);
  const [activeInfoModal, setActiveInfoModal] = useState<'privacy' | 'terms' | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'info' | 'alert' } | null>(null);

  const pendingSubscribeIntentRef = useRef<'plans' | 'monthly' | 'annual' | null>(null);

  const handleRequestSubscribe = (preferredPlan?: 'monthly' | 'annual') => {
    if (!currentUser) {
      const intent: 'plans' | 'monthly' | 'annual' = preferredPlan || 'plans';
      pendingSubscribeIntentRef.current = intent;
      try {
        sessionStorage.setItem('caseiro_pending_subscribe', intent);
      } catch {
        // ignore
      }
      setAuthSubscribeIntent(true);
      setAuthOpen(true);
      return;
    }
    setSubscriptionInitialPlan(preferredPlan);
    setSubscriptionOpen(true);
  };

  const consumePendingSubscribeIntent = (): boolean => {
    let intent = pendingSubscribeIntentRef.current;
    if (!intent) {
      try {
        const stored = sessionStorage.getItem('caseiro_pending_subscribe');
        if (stored === 'plans' || stored === 'monthly' || stored === 'annual') {
          intent = stored;
        }
      } catch {
        // ignore
      }
    }
    if (!intent) return false;
    pendingSubscribeIntentRef.current = null;
    try {
      sessionStorage.removeItem('caseiro_pending_subscribe');
    } catch {
      // ignore
    }
    setAuthSubscribeIntent(false);
    setSubscriptionInitialPlan(intent === 'plans' ? undefined : intent);
    setSubscriptionOpen(true);
    return true;
  };

  const pendingVerifiedStripeRef = useRef<{
    plan: 'monthly' | 'annual';
    sessionId: string;
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'alert' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4500);
  };

  // Persist language & sync <html lang>
  useEffect(() => {
    document.documentElement.lang = currentLang;
    try {
      localStorage.setItem('caseiro_lang', currentLang);
    } catch {
      // ignore
    }
  }, [currentLang]);

  // Persist active tab
  useEffect(() => {
    try {
      localStorage.setItem('caseiro_active_tab', activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);

  // Synchronize CSS Class & persist Light / Dark Mode
  useEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;
    if (theme === 'dark') {
      root.classList.add('dark');
      body.classList.add('dark');
      body.style.backgroundColor = '#04100a';
      body.style.color = '#f9fafb';
    } else {
      root.classList.remove('dark');
      body.classList.remove('dark');
      body.style.backgroundColor = '#f4f6f4';
      body.style.color = '#1c2420';
    }
    try {
      localStorage.setItem('caseiro_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Firebase Auth listener (supports both popup and mobile redirect fallback)
  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      if (err?.code) {
        console.warn('Erro ao processar retorno de login Google:', err.code);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || !fbUser.email) {
        setCurrentUser(null);
        setAdminMode(false);
        setUsers([]);
        setIsAuthReady(true);
        return;
      }

      const email = fbUser.email.trim().toLowerCase();
      const isAdmin = email === ADMIN_EMAIL && fbUser.emailVerified;

      // Immediately unlock session & admin UI from verified Google identity (never stall on Firestore latency)
      const baseProfile: UserProfile = {
        uid: fbUser.uid,
        email,
        name: fbUser.displayName || email.split('@')[0] || 'Leitor',
        isAdmin,
        isSubscribed: isAdmin,
        subscriptionPlan: isAdmin ? 'annual' : undefined,
        favorites: [],
        readingHistory: [],
        downloads: [],
      };
      setCurrentUser((prev) => (prev?.uid === fbUser.uid ? { ...prev, isAdmin, email } : baseProfile));
      if (isAdmin) {
        setAdminMode((prev) => prev || activeTab === 'admin');
      }
      setIsAuthReady(true);
      consumePendingSubscribeIntent();

      try {
        if (isAdmin) {
          try {
            await ensureAdminDocInFirestore(fbUser.uid, email);
          } catch (adminDocErr) {
            console.warn('Aviso ao garantir documento de administrador:', adminDocErr);
          }
        }

        let profile = await fetchUserProfileFromFirestore(fbUser.uid);
        if (!profile) {
          profile = baseProfile;
          await createOrUpdateUserProfileInFirestore(fbUser.uid, profile, true);
        } else if (isAdmin && (!profile.isAdmin || !profile.isSubscribed)) {
          profile = { ...profile, isAdmin: true, isSubscribed: true };
          await createOrUpdateUserProfileInFirestore(fbUser.uid, profile, false);
        }

        // Apply pending verified Stripe payment if user returned from Checkout
        if (pendingVerifiedStripeRef.current) {
          const pending = pendingVerifiedStripeRef.current;
          pendingVerifiedStripeRef.current = null;
          const renewalDate = new Date();
          if (pending.plan === 'annual') renewalDate.setFullYear(renewalDate.getFullYear() + 1);
          else renewalDate.setMonth(renewalDate.getMonth() + 1);
          const renewalStr = renewalDate.toISOString().split('T')[0];

          profile = {
            ...profile,
            isSubscribed: true,
            subscriptionPlan: pending.plan,
            subscriptionRenewal: renewalStr,
            stripeSessionId: pending.sessionId,
          };
          await updateUserSubscriptionInFirestore(fbUser.uid, {
            isSubscribed: true,
            subscriptionPlan: pending.plan,
            subscriptionRenewal: renewalStr,
            stripeSessionId: pending.sessionId,
          });
          showToast(translations[currentLang].paymentSuccess, 'success');
        }

        setCurrentUser({ ...profile, isAdmin: isAdmin || profile.isAdmin });

        if (isAdmin || profile.isAdmin) {
          setAdminMode((prev) => prev || activeTab === 'admin');
          try {
            const allUsers = await fetchAllUsersForAdmin();
            setUsers(allUsers);
          } catch {
            setUsers([profile]);
          }
        } else {
          setUsers([profile]);
        }
      } catch (err) {
        console.error('Erro ao carregar perfil Firebase:', err);
        setCurrentUser(baseProfile);
      } finally {
        setIsAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Load books & categories from Firestore + Server API + IndexedDB/localStorage fallback (no initial 2-book flash)
  useEffect(() => {
    let isMounted = true;

    async function loadCatalog() {
      const deletedIds = new Set<string>([
        ...(() => {
          try {
            return JSON.parse(localStorage.getItem('caseiro_deleted_book_ids') || '[]');
          } catch {
            return [];
          }
        })(),
        ...Array.from(DUMMY_IDS),
      ]);

      const [serverResult, firestoreResult, fsCats] = await Promise.allSettled([
        fetch('/api/books').then((r) => (r.ok ? r.json() : null)),
        fetchBooksFromFirestore(),
        fetchCategoriesFromFirestore(),
      ]);

      if (!isMounted) return;

      const serverBooks: Book[] =
        serverResult.status === 'fulfilled' && Array.isArray(serverResult.value)
          ? serverResult.value
          : [];
      const fsBooks: Book[] =
        firestoreResult.status === 'fulfilled' && Array.isArray(firestoreResult.value)
          ? firestoreResult.value
          : [];

      if (firestoreResult.status === 'rejected') {
        console.warn('Falha ao carregar catálogo da nuvem (Firestore):', firestoreResult.reason);
      }

      // Merge cloud Firestore + server API (prefer Firestore cloud metadata & durable covers)
      const mergedMap = new Map<string, Book>();
      serverBooks.forEach((b) => {
        if (!deletedIds.has(b.id) && !DUMMY_IDS.has(b.id)) {
          mergedMap.set(b.id, b);
        }
      });
      fsBooks.forEach((b) => {
        if (!deletedIds.has(b.id) && !DUMMY_IDS.has(b.id)) {
          const existing = mergedMap.get(b.id);
          if (existing) {
            const durableCover = b.coverUrl?.startsWith('data:image/')
              ? b.coverUrl
              : existing.coverUrl || b.coverUrl;
            mergedMap.set(b.id, { ...existing, ...b, coverUrl: durableCover });
          } else {
            mergedMap.set(b.id, b);
          }
        }
      });

      if (firestoreResult.status === 'rejected') {
        const idbBooks = await loadBooksFromIndexedDB();
        if (isMounted && Array.isArray(idbBooks)) {
          idbBooks.forEach((b: Book) => {
            if (!deletedIds.has(b.id) && !DUMMY_IDS.has(b.id) && !mergedMap.has(b.id)) {
              mergedMap.set(b.id, b);
            }
          });
        }
      }

      let finalBooks = Array.from(mergedMap.values());
      const serverFailed = serverResult.status === 'rejected' || !Array.isArray(serverResult.value);
      const firestoreFailed = firestoreResult.status === 'rejected';

      if (finalBooks.length === 0 && serverFailed && firestoreFailed) {
        const idbBooks = await loadBooksFromIndexedDB();
        if (isMounted && Array.isArray(idbBooks) && idbBooks.length > 0) {
          finalBooks = idbBooks.filter((b: Book) => !deletedIds.has(b.id) && !DUMMY_IDS.has(b.id));
        }
        if (finalBooks.length === 0) {
          try {
            const saved = localStorage.getItem('caseiro_books');
            if (saved) {
              const parsed = JSON.parse(saved);
              if (Array.isArray(parsed)) {
                finalBooks = parsed.filter((b: Book) => !deletedIds.has(b.id) && !DUMMY_IDS.has(b.id));
              }
            }
          } catch {
            // ignore
          }
        }
        if (finalBooks.length === 0) {
          finalBooks = initialBooks.filter((b) => !deletedIds.has(b.id) && !DUMMY_IDS.has(b.id));
        }
      }

      if (isMounted) {
        setBooks(finalBooks);
        if (finalBooks.length > 0) {
          saveBooksToIndexedDB(finalBooks);
          try {
            localStorage.setItem('caseiro_books', JSON.stringify(finalBooks.map(cleanBookForLocalStorage)));
          } catch {
            // ignore
          }
        }

        if (fsCats.status === 'fulfilled' && Array.isArray(fsCats.value) && fsCats.value.length > 0) {
          setCategories(mergeWithDefaultCategories(fsCats.value));
        }

        isInitialLoadDoneRef.current = true;
        setIsCatalogLoading(false);
      }
    }

    loadCatalog();
    return () => {
      isMounted = false;
    };
  }, []);

  // Keep IndexedDB / localStorage updated after initial load
  useEffect(() => {
    if (!isInitialLoadDoneRef.current) return;
    saveBooksToIndexedDB(books);
    try {
      localStorage.setItem('caseiro_books', JSON.stringify(books.map(cleanBookForLocalStorage)));
    } catch {
      // ignore
    }
  }, [books]);

  useEffect(() => {
    try {
      localStorage.setItem('caseiro_categories', JSON.stringify(categories));
    } catch {
      // ignore
    }
  }, [categories]);

  // Verify Stripe Checkout completion server-side via session_id
  useEffect(() => {
    if (!isAuthReady) return;
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const sessionId = params.get('session_id');

    if (payment === 'success' && sessionId) {
      window.history.replaceState({}, document.title, window.location.pathname);

      fetch('/api/verify-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .then(async ({ ok, data }) => {
          if (!ok || !data.paid) {
            showToast(data.error || t.stripeGenericError, 'alert');
            return;
          }

          const verifiedPlan: 'monthly' | 'annual' = data.plan === 'annual' ? 'annual' : 'monthly';

          if (currentUser && currentUser.uid) {
            const renewalDate = new Date();
            if (verifiedPlan === 'annual') renewalDate.setFullYear(renewalDate.getFullYear() + 1);
            else renewalDate.setMonth(renewalDate.getMonth() + 1);
            const renewalStr = renewalDate.toISOString().split('T')[0];

            const updated: UserProfile = {
              ...currentUser,
              isSubscribed: true,
              subscriptionPlan: verifiedPlan,
              subscriptionRenewal: renewalStr,
              stripeSessionId: sessionId,
            };
            setCurrentUser(updated);
            try {
              await updateUserSubscriptionInFirestore(currentUser.uid, {
                isSubscribed: true,
                subscriptionPlan: verifiedPlan,
                subscriptionRenewal: renewalStr,
                stripeSessionId: sessionId,
              });
            } catch (err) {
              console.error('Erro ao gravar subscrição verificada:', err);
            }
            showToast(t.paymentSuccess, 'success');
          } else {
            pendingVerifiedStripeRef.current = { plan: verifiedPlan, sessionId };
            showToast(t.paymentSuccess, 'info');
            setAuthOpen(true);
          }
        })
        .catch(() => {
          showToast(t.stripeNetworkError, 'alert');
        });
    } else if (payment === 'cancel') {
      window.history.replaceState({}, document.title, window.location.pathname);
      showToast(t.toastPaymentCancelled, 'info');
    }
  }, [isAuthReady, currentUser]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const t = translations[currentLang];

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setAdminMode(false);
    setActiveTab('home');
    showToast(t.toastLogout, 'info');
  };

  // Persist Favorites / Reading History / Downloads to state + Firestore
  const persistReadingState = async (updatedUser: UserProfile) => {
    setCurrentUser(updatedUser);
    if (updatedUser.uid) {
      try {
        await updateUserReadingStateInFirestore(updatedUser.uid, {
          favorites: updatedUser.favorites,
          readingHistory: updatedUser.readingHistory,
          downloads: updatedUser.downloads,
        });
      } catch (err) {
        console.error('Erro ao sincronizar estado de leitura na nuvem:', err);
      }
    }
  };

  const handleToggleFavorite = (e: MouseEvent | null, bookId: string) => {
    if (e) e.stopPropagation();
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }

    const isFav = currentUser.favorites.includes(bookId);
    const updatedFavs = isFav
      ? currentUser.favorites.filter((id) => id !== bookId)
      : [...currentUser.favorites, bookId];

    showToast(isFav ? t.toastFavRemoved : t.toastFavAdded, isFav ? 'info' : 'success');
    persistReadingState({ ...currentUser, favorites: updatedFavs });
  };

  const handleCancelSubscription = async () => {
    if (!currentUser) return;
    const updated: UserProfile = {
      ...currentUser,
      isSubscribed: false,
      subscriptionPlan: undefined,
      subscriptionRenewal: undefined,
    };
    setCurrentUser(updated);
    if (currentUser.uid) {
      try {
        await updateUserSubscriptionInFirestore(currentUser.uid, {
          isSubscribed: false,
        });
      } catch (err) {
        console.error('Erro ao cancelar subscrição:', err);
      }
    }
    showToast(t.toastSubCancelled, 'alert');
  };

  const handleDownloadBook = (book: Book, format: 'pdf' | 'epub' = 'pdf') => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }

    const isEpub = format === 'epub';
    const fileData = isEpub
      ? book.epubData || (book.epubUrl?.startsWith('data:') ? book.epubUrl : '')
      : book.pdfData || (book.pdfUrl?.startsWith('data:') ? book.pdfUrl : '');
    const fileUrl = isEpub ? book.epubUrl : book.pdfUrl;
    const fileName = isEpub
      ? book.epubName || `${book.title.replace(/[^a-zA-Z0-9_\-]/g, '_')}.epub`
      : book.pdfName || `${book.title.replace(/[^a-zA-Z0-9_\-]/g, '_')}.pdf`;

    try {
      if (fileData && fileData.startsWith('data:')) {
        const a = document.createElement('a');
        a.href = fileData;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else if (fileUrl && (fileUrl.startsWith('/uploads/') || fileUrl.startsWith('http') || fileUrl.startsWith('/api/'))) {
        const a = document.createElement('a');
        a.href = fileUrl;
        a.download = fileName;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const fullText = `CASEIRO EDITORA - EDIÇÃO DIGITAL (${format.toUpperCase()})
========================================
${t.brand}
${book.title}
${t.author}: ${book.author}
${t.category}: ${translateCategory(book.category, t)}
${t.yearLabel}: ${book.publishedYear}
${t.language}: ${book.language.toUpperCase()}

${t.synopsis.toUpperCase()}:
${book.description}

========================================
${(book.content || []).map((chap, i) => `--- ${i + 1} ---\n\n${chap}`).join('\n\n')}
`;
        const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName.replace(/\.(pdf|epub)$/i, '.txt');
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error('Erro no descarregamento:', e);
    }

    if (!currentUser.downloads.includes(book.id)) {
      persistReadingState({ ...currentUser, downloads: [...currentUser.downloads, book.id] });
      showToast(`"${book.title}" — ${t.downloads}`, 'success');
    } else {
      showToast(`"${book.title}" — ${t.downloads}`, 'info');
    }
  };

  const upsertReadingProgress = (bookId: string, currentPage: number, progress: number, details?: ReaderProgressUpdate) => {
    if (!currentUser || readerSampleMode) return;

    const historyIndex = currentUser.readingHistory.findIndex((h) => h.bookId === bookId);
    const updatedHistory = [...currentUser.readingHistory];
    const entry = {
      bookId,
      lastRead: new Date().toISOString().split('T')[0],
      progress,
      currentPage,
      ...(details?.epubCfi ? { epubCfi: details.epubCfi } : {}),
      ...(details?.pdfPage ? { pdfPage: details.pdfPage } : {}),
      ...(details?.format ? { format: details.format } : {}),
    };

    if (historyIndex >= 0) updatedHistory[historyIndex] = entry;
    else updatedHistory.unshift(entry);

    persistReadingState({ ...currentUser, readingHistory: updatedHistory });
  };

  const handleReaderProgressChange = (details: ReaderProgressUpdate) => {
    if (!activeBookReader) return;
    upsertReadingProgress(activeBookReader.id, details.currentPage, details.progress, details);
  };

  const handleCloseReader = (currentPage: number, progress: number, details?: ReaderProgressUpdate) => {
    if (!currentUser || !activeBookReader || readerSampleMode) {
      setActiveBookReaderId(null);
      return;
    }

    upsertReadingProgress(activeBookReader.id, currentPage, progress, details);
    showToast(`${t.progressLabel}: ${progress}%`, 'success');
    setActiveBookReaderId(null);
  };

  // Admin CRUD with Server + Firestore Cloud Sync
  const handleAddBook = async (newBook: Book) => {
    try {
      const deletedArr: string[] = JSON.parse(localStorage.getItem('caseiro_deleted_book_ids') || '[]');
      localStorage.setItem('caseiro_deleted_book_ids', JSON.stringify(deletedArr.filter((did) => did !== newBook.id)));
    } catch {
      // ignore
    }

    const updated = [newBook, ...books.filter((b) => b.id !== newBook.id)];
    setBooks(updated);
    saveBooksToIndexedDB(updated);
    showToast('A guardar e-book na nuvem e no servidor...', 'info');

    let finalBook = newBook;
    try {
      const res = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBook),
      });
      if (res.ok) {
        finalBook = await res.json();
      }
    } catch {
      // continue to cloud sync
    }

    // Preserve compressed base64 cover in Firestore so covers survive Render redeploys
    const durableCoverUrl =
      newBook.coverUrl && newBook.coverUrl.startsWith('data:image/') && newBook.coverUrl.length <= 180000
        ? newBook.coverUrl
        : finalBook.coverUrl;
    const bookForCloud: Book = {
      ...finalBook,
      coverUrl: durableCoverUrl,
    };

    setBooks((prev) => prev.map((b) => (b.id === newBook.id ? bookForCloud : b)));

    try {
      await syncBookToFirestore(bookForCloud);
      showToast('Novo e-book guardado permanentemente na nuvem!', 'success');
    } catch (err) {
      console.error('Erro ao guardar e-book no Firestore:', err);
      showToast('Aviso: e-book guardado localmente, mas falhou a gravação na nuvem. Confirme a sessão de admin.', 'alert');
    }
  };

  const handleEditBook = async (editedBook: Book) => {
    setBooks((prev) => prev.map((b) => (b.id === editedBook.id ? editedBook : b)));
    showToast('A atualizar e-book...', 'info');

    let finalBook = editedBook;
    try {
      const res = await fetch(`/api/books/${editedBook.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editedBook),
      });
      if (res.ok) {
        finalBook = await res.json();
      }
    } catch {
      // continue
    }

    // Preserve compressed base64 cover in Firestore so covers survive Render redeploys
    const durableCoverUrl =
      editedBook.coverUrl && editedBook.coverUrl.startsWith('data:image/') && editedBook.coverUrl.length <= 180000
        ? editedBook.coverUrl
        : finalBook.coverUrl;
    const bookForCloud: Book = {
      ...finalBook,
      coverUrl: durableCoverUrl,
    };

    setBooks((prev) => prev.map((b) => (b.id === editedBook.id ? bookForCloud : b)));

    try {
      await syncBookToFirestore(bookForCloud);
      showToast('E-book atualizado na nuvem com sucesso!', 'success');
    } catch (err) {
      console.error('Erro ao atualizar e-book no Firestore:', err);
      showToast('Aviso: alterações guardadas localmente, mas falhou a sincronização na nuvem.', 'alert');
    }
  };

  const handleRemoveBook = async (id: string) => {
    try {
      const deletedArr: string[] = JSON.parse(localStorage.getItem('caseiro_deleted_book_ids') || '[]');
      if (!deletedArr.includes(id)) {
        deletedArr.push(id);
        localStorage.setItem('caseiro_deleted_book_ids', JSON.stringify(deletedArr));
      }
    } catch {
      // ignore
    }

    setBooks((prev) => prev.filter((b) => b.id !== id));
    showToast('Livro removido permanentemente.', 'alert');

    await Promise.allSettled([
      fetch(`/api/books/${id}`, { method: 'DELETE' }),
      deleteBookFromFirestore(id),
    ]);
  };

  const handleClearAllBooks = async () => {
    const allIds = books.map((b) => b.id);
    setBooks([]);
    saveBooksToIndexedDB([]);
    showToast('Todos os livros foram removidos do catálogo.', 'alert');

    try {
      localStorage.setItem('caseiro_books', JSON.stringify([]));
      const deletedArr: string[] = JSON.parse(localStorage.getItem('caseiro_deleted_book_ids') || '[]');
      localStorage.setItem(
        'caseiro_deleted_book_ids',
        JSON.stringify(Array.from(new Set([...deletedArr, ...allIds, ...Array.from(DUMMY_IDS)])))
      );
    } catch {
      // ignore
    }

    await Promise.allSettled([
      fetch('/api/books/clear-all', { method: 'DELETE' }),
      ...allIds.map((id) => deleteBookFromFirestore(id)),
    ]);
  };

  const handleSetFeatured = async (id: string) => {
    const updatedBooks = books.map((b) => ({ ...b, isFeatured: b.id === id }));
    setBooks(updatedBooks);
    showToast('Destaque global atualizado com sucesso.');

    const target = updatedBooks.find((b) => b.id === id);
    if (target) {
      await Promise.allSettled(
        updatedBooks.map((b) => syncBookToFirestore(b))
      );
      await fetch(`/api/books/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target),
      }).catch(() => {});
    }
  };

  const handleAddCategory = async (cat: string) => {
    try {
      const deleted = getDeletedCategories();
      deleted.delete(cat);
      localStorage.setItem('caseiro_deleted_categories', JSON.stringify(Array.from(deleted)));
    } catch {
      // ignore
    }
    setCategories((prev) => (prev.includes(cat) ? prev : [...prev, cat]));
    showToast(`Categoria "${cat}" criada com sucesso.`);
    try {
      await syncCategoryToFirestore(cat);
    } catch {
      // ignore
    }
  };

  const handleRemoveCategory = async (cat: string) => {
    try {
      const deleted = getDeletedCategories();
      deleted.add(cat);
      localStorage.setItem('caseiro_deleted_categories', JSON.stringify(Array.from(deleted)));
    } catch {
      // ignore
    }
    setCategories((prev) => prev.filter((c) => c !== cat));
    showToast(`Categoria "${cat}" removida.`, 'alert');
    try {
      await deleteCategoryFromFirestore(cat);
    } catch {
      // ignore
    }
  };

  const resetLibraryFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedLanguage('All');
  };

  const hasActiveFilters = searchQuery.trim().length > 0 || selectedCategory !== 'All' || selectedLanguage !== 'All';

  const filteredBooks = books.filter((book) => {
    const q = searchQuery.toLowerCase();
    const translatedCat = translateCategory(book.category, t).toLowerCase();
    const matchesSearch =
      book.title.toLowerCase().includes(q) ||
      book.author.toLowerCase().includes(q) ||
      book.category.toLowerCase().includes(q) ||
      translatedCat.includes(q);

    const matchesCategory = selectedCategory === 'All' || book.category === selectedCategory;
    const matchesLanguage = selectedLanguage === 'All' || book.language === selectedLanguage;

    return matchesSearch && matchesCategory && matchesLanguage;
  });

  const featuredBook = books.find((b) => b.isFeatured) || books[0];

  const userFavoriteCategories = currentUser
    ? Array.from(new Set(currentUser.favorites.map((fId) => books.find((b) => b.id === fId)?.category).filter(Boolean)))
    : [];

  const recommendedBooks = books
    .filter((b) => {
      if (currentUser?.favorites.includes(b.id)) return false;
      if (userFavoriteCategories.length > 0) return userFavoriteCategories.includes(b.category);
      return b.language === currentLang;
    })
    .slice(0, 4);

  const categoriesWithCounts = categories.map((cat) => ({
    name: cat,
    count: books.filter((b) => b.category === cat).length,
  }));
  const activeCategories = categoriesWithCounts.filter((c) => c.count > 0);
  const comingSoonCategories = categoriesWithCounts.filter((c) => c.count === 0);

  return (
    <div className="min-h-screen flex flex-col justify-between transition-colors duration-300">
      <Header
        currentLang={currentLang}
        onLangChange={setCurrentLang}
        t={t}
        theme={theme}
        toggleTheme={toggleTheme}
        user={currentUser}
        onLogout={handleLogout}
        onOpenAuth={() => setAuthOpen(true)}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isAdminMode={isAdminMode}
        setAdminMode={setAdminMode}
      />

      <OfflineIndicator t={t} />

      {notification && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-xl shadow-2xl bg-white dark:bg-brand-charcoal text-brand-charcoal dark:text-gray-100 border border-brand-gray/40 dark:border-brand-medium/30 flex items-center space-x-3 max-w-sm animate-fade-in">
          <div
            className={`p-2 rounded-lg ${
              notification.type === 'success'
                ? 'bg-green-500/15 text-green-500'
                : notification.type === 'alert'
                ? 'bg-red-500/15 text-red-500'
                : 'bg-brand-gold/15 text-brand-gold'
            }`}
          >
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold leading-relaxed">{notification.message}</p>
          </div>
        </div>
      )}

      <main className="flex-grow">
        {activeTab === 'home' && (
          <div className="space-y-16">
            <Hero
              featuredBook={featuredBook}
              isLoading={isCatalogLoading}
              t={t}
              isSubscribed={currentUser?.isSubscribed || false}
              onReadBook={(b, sampleMode) => openBookReader(b, sampleMode)}
              onSubscribe={() => handleRequestSubscribe()}
              onExplore={() => {
                setActiveTab('library');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {currentUser && currentUser.readingHistory.length > 0 && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left">
                <div className="flex items-center space-x-2.5 mb-6">
                  <span className="w-2 h-6 bg-brand-gold rounded-full block" />
                  <h3 className="font-serif text-2xl font-bold">{t.continueReading}</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {currentUser.readingHistory.slice(0, 4).map((hist) => {
                    const matchedBook = books.find((b) => b.id === hist.bookId);
                    if (!matchedBook) return null;

                    return (
                      <div
                        key={hist.bookId}
                        onClick={() => openBookReader(matchedBook, !currentUser.isSubscribed)}
                        className="p-4 rounded-xl border border-brand-gray/30 dark:border-brand-medium/15 bg-white dark:bg-brand-charcoal hover:bg-brand-gold/5 hover:border-brand-gold/45 transition-all shadow-sm flex items-center space-x-3.5 cursor-pointer group"
                      >
                        <img
                          src={matchedBook.coverUrl || '/default-cover.jpg'}
                          alt={matchedBook.title}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-cover.jpg'; }}
                          className="w-10 h-14 object-cover rounded shadow-md shrink-0"
                        />
                        <div className="min-w-0 flex-grow">
                          <h4 className="font-serif font-bold text-xs truncate text-brand-dark dark:text-white group-hover:text-brand-gold">
                            {matchedBook.title}
                          </h4>
                          <p className="text-[10px] text-gray-400 mt-0.5">{t.progressLabel}: {hist.progress}%</p>
                          <div className="w-full bg-gray-200 dark:bg-brand-dark/50 rounded-full h-1 mt-1.5 overflow-hidden">
                            <div className="bg-brand-gold h-1 rounded-full" style={{ width: `${hist.progress}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {currentUser && recommendedBooks.length > 0 && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left">
                <div className="flex items-center space-x-2.5 mb-6">
                  <span className="w-2 h-6 bg-brand-gold rounded-full block" />
                  <h3 className="font-serif text-2xl font-bold">{t.recommendations}</h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
                  {recommendedBooks.map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      t={t}
                      isSubscribed={currentUser.isSubscribed}
                      isFavorite={currentUser.favorites.includes(book.id)}
                      onToggleFavorite={(e) => handleToggleFavorite(e, book.id)}
                      onSelect={setActiveBookDetail}
                      onReadSample={(b) => openBookReader(b, true)}
                      onSubscribe={() => handleRequestSubscribe()}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Quick Catalog Preview on Home (skeleton while loading to avoid 2-book flash) */}
            {(isCatalogLoading || books.length > 0) && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left">
                <div className="flex justify-between items-center mb-8">
                  <div className="flex items-center space-x-2.5">
                    <span className="w-2 h-6 bg-brand-gold rounded-full block" />
                    <h3 className="font-serif text-2xl font-bold">{t.featuredCatalog}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('library');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-xs font-bold text-brand-medium dark:text-brand-gold hover:underline cursor-pointer"
                  >
                    {t.exploreLibrary} →
                  </button>
                </div>

                {isCatalogLoading && books.length === 0 ? (
                  <CatalogSkeletonGrid />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {books.slice(0, 4).map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        t={t}
                        isSubscribed={currentUser?.isSubscribed || false}
                        isFavorite={currentUser?.favorites.includes(book.id) || false}
                        onToggleFavorite={(e) => handleToggleFavorite(e, book.id)}
                        onSelect={setActiveBookDetail}
                        onReadSample={(b) => openBookReader(b, true)}
                        onSubscribe={() => handleRequestSubscribe()}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Showcase Categories Selection */}
            {!isCatalogLoading && categories.length > 0 && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left space-y-6">
                <div className="flex justify-between items-center">
                  <div className="flex items-center space-x-2.5">
                    <span className="w-2 h-6 bg-brand-gold rounded-full block" />
                    <h3 className="font-serif text-2xl font-bold">{t.browseByCategory}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('library');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-xs font-bold text-brand-medium dark:text-brand-gold hover:underline cursor-pointer"
                  >
                    {t.viewFullLibrary}
                  </button>
                </div>

                {activeCategories.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {activeCategories.map((cat) => {
                      const Icon = getCategoryIcon(cat.name);
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          onClick={() => {
                            setSelectedCategory(cat.name);
                            setActiveTab('library');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="group p-5 rounded-2xl border border-brand-gold/30 dark:border-brand-gold/25 bg-white dark:bg-brand-charcoal hover:border-brand-gold hover:bg-brand-gold/5 transition-all shadow-sm hover:shadow-md flex items-center space-x-4 text-left cursor-pointer"
                        >
                          <div className="p-3 rounded-xl bg-brand-gold/15 text-brand-gold-dark dark:text-brand-gold border border-brand-gold/25 group-hover:scale-105 transition-transform shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-serif font-bold text-sm text-brand-dark dark:text-white group-hover:text-brand-medium dark:group-hover:text-brand-gold truncate">
                              {translateCategory(cat.name, t)}
                            </h4>
                            <span className="text-xs text-gray-500 dark:text-gray-300 mt-0.5 block font-medium">
                              {formatWorkCount(cat.count, t)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {comingSoonCategories.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {comingSoonCategories.map((cat) => {
                      const Icon = getCategoryIcon(cat.name);
                      return (
                        <span
                          key={cat.name}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-brand-gray/40 dark:border-brand-medium/20 bg-white/60 dark:bg-brand-charcoal/50 text-xs text-gray-500 dark:text-gray-400"
                        >
                          <Icon className="w-3.5 h-3.5 text-brand-gold/70 shrink-0" />
                          <span className="font-medium">{translateCategory(cat.name, t)}</span>
                          <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-brand-gold/10 text-brand-gold-dark dark:text-brand-gold font-semibold">
                            {t.comingSoon}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!currentUser?.isSubscribed && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="relative rounded-3xl bg-brand-dark overflow-hidden p-8 sm:p-12 text-center text-white border border-brand-gold/30">
                  <div className="absolute inset-0 bg-gradient-to-br from-brand-medium/60 to-brand-dark opacity-80" />
                  <div className="relative max-w-2xl mx-auto space-y-6">
                    <span className="text-brand-gold text-xs font-bold uppercase tracking-widest block">
                      {t.promoEyebrow}
                    </span>
                    <h2 className="font-serif text-3xl sm:text-4xl font-bold">
                      {t.promoTitle}
                    </h2>
                    <p className="text-sm text-gray-300">
                      {t.promoDesc}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleRequestSubscribe('monthly')}
                      className="px-8 py-3.5 bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-extrabold rounded-xl shadow-lg transition-all text-sm cursor-pointer"
                    >
                      {t.promoCta}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'library' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-left space-y-8 animate-fade-in">
            <div>
              <h2 className="font-serif text-3xl font-bold tracking-tight">{t.digitalLibraryTitle}</h2>
              <p className="text-xs text-gray-400 mt-1">{t.digitalLibrarySub}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-white dark:bg-brand-charcoal p-4 rounded-2xl border border-brand-gray/30 dark:border-brand-medium/10 shadow-xs">
              <div className="md:col-span-6 relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder={t.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-brand-gray/55 dark:border-brand-medium/25 bg-transparent focus:ring-1 focus:ring-brand-gold focus:outline-none text-sm"
                />
              </div>

              <div className="md:col-span-3 relative">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label={t.category}
                  className="w-full appearance-none pl-3.5 pr-10 py-2.5 rounded-xl border border-brand-gray/55 dark:border-brand-medium/25 bg-white dark:bg-brand-charcoal focus:ring-1 focus:ring-brand-gold focus:outline-none text-sm font-semibold cursor-pointer"
                >
                  <option value="All">{t.allCategories}</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{translateCategory(cat, t)}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </div>

              <div className="md:col-span-3 relative">
                <select
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value)}
                  aria-label={t.language}
                  className="w-full appearance-none pl-3.5 pr-10 py-2.5 rounded-xl border border-brand-gray/55 dark:border-brand-medium/25 bg-white dark:bg-brand-charcoal focus:ring-1 focus:ring-brand-gold focus:outline-none text-sm font-semibold cursor-pointer"
                >
                  <option value="All">{t.allLanguages}</option>
                  <option value="pt">🇵🇹 Português</option>
                  <option value="en">🇬🇧 English</option>
                  <option value="de">🇩🇪 Deutsch</option>
                  <option value="es">🇪🇸 Español</option>
                  <option value="fr">🇫🇷 Français</option>
                  <option value="it">🇮🇹 Italiano</option>
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {isCatalogLoading && books.length === 0 ? (
              <CatalogSkeletonGrid />
            ) : filteredBooks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {filteredBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    t={t}
                    isSubscribed={currentUser?.isSubscribed || false}
                    isFavorite={currentUser?.favorites.includes(book.id) || false}
                    onToggleFavorite={(e) => handleToggleFavorite(e, book.id)}
                    onSelect={setActiveBookDetail}
                    onReadSample={(b) => openBookReader(b, true)}
                    onSubscribe={() => handleRequestSubscribe()}
                  />
                ))}
              </div>
            ) : (
              <div className="p-12 text-center bg-white dark:bg-brand-charcoal rounded-2xl border border-dashed border-brand-gray dark:border-brand-medium/30 space-y-4">
                <p className="text-sm text-gray-500 dark:text-gray-300">{t.noBooksFound}</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetLibraryFilters}
                    className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-xs shadow-sm transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.clearFilters}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'plans' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 animate-fade-in">
            <div className="text-center space-y-4 max-w-2xl mx-auto mb-12">
              <h2 className="font-serif text-3xl sm:text-4xl font-bold">{t.plansTitle}</h2>
              <p className="text-xs text-gray-400">
                {t.plansSub}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-3xl mx-auto text-left">
              <div className="rounded-2xl p-8 bg-white dark:bg-brand-charcoal border-2 border-brand-gray/30 dark:border-brand-medium/10 flex flex-col justify-between shadow-md">
                <div>
                  <span className="text-xs font-bold uppercase text-brand-medium dark:text-brand-gold tracking-widest">
                    {t.essentialPlan}
                  </span>
                  <h3 className="font-serif text-2xl font-bold mt-2">{t.monthly}</h3>
                  <div className="mt-4 flex items-baseline text-brand-dark dark:text-white">
                    <span className="text-4xl font-extrabold tracking-tight">€3,99</span>
                    <span className="ml-1 text-sm text-gray-400">{t.perMonth}</span>
                  </div>
                  <ul className="mt-8 space-y-3.5 text-xs text-gray-500 dark:text-gray-300">
                    {t.monthlyPageFeatures.map((feat, idx) => (
                      <li key={idx} className="flex items-start space-x-2.5">
                        <CheckCircle className="w-4.5 h-4.5 text-brand-gold shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleRequestSubscribe('monthly')}
                  className="mt-10 w-full py-3 rounded-xl bg-brand-medium hover:bg-brand-dark text-white font-bold text-sm text-center shadow-xs cursor-pointer"
                >
                  {t.subscribeNow}
                </button>
              </div>

              <div className="relative rounded-2xl p-8 bg-white dark:bg-brand-charcoal border-2 border-brand-gold flex flex-col justify-between shadow-xl">
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-brand-gold mb-2">
                  ★ {t.bestValue}
                </div>

                <div>
                  <span className="text-xs font-bold uppercase text-brand-gold tracking-widest">
                    {t.annualPremiumAccess}
                  </span>
                  <h3 className="font-serif text-2xl font-bold mt-2 text-brand-gold">{t.annual}</h3>
                  <div className="mt-4 flex items-baseline text-brand-dark dark:text-white">
                    <span className="text-4xl font-extrabold tracking-tight">€29,99</span>
                    <span className="ml-1 text-sm text-gray-400">{t.perYear}</span>
                  </div>
                  <ul className="mt-8 space-y-3.5 text-xs text-gray-500 dark:text-gray-300">
                    {t.annualPageFeatures.map((feat, idx) => (
                      <li key={idx} className="flex items-start space-x-2.5">
                        <CheckCircle className="w-4.5 h-4.5 text-brand-gold shrink-0 mt-0.5" />
                        <span className={idx === 1 ? 'font-semibold text-brand-medium dark:text-brand-gold' : ''}>
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleRequestSubscribe('annual')}
                  className="mt-10 w-full py-3 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-extrabold text-sm text-center shadow-md transition-all cursor-pointer"
                >
                  {t.subscribeNow}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'user' && currentUser && (
          <UserArea
            user={currentUser}
            t={t}
            allBooks={books}
            onCancelSubscription={handleCancelSubscription}
            onSelectBook={setActiveBookDetail}
            onReadBook={(b) => openBookReader(b, !currentUser.isSubscribed)}
          />
        )}

        {activeTab === 'admin' && (
          currentUser?.isAdmin ? (
            <AdminPanel
              t={t}
              books={books}
              users={users}
              categories={categories}
              languages={['pt', 'en', 'de', 'es', 'fr', 'it']}
              onAddBook={handleAddBook}
              onEditBook={handleEditBook}
              onRemoveBook={handleRemoveBook}
              onClearAllBooks={handleClearAllBooks}
              onSetFeatured={handleSetFeatured}
              onAddCategory={handleAddCategory}
              onRemoveCategory={handleRemoveCategory}
            />
          ) : (
            <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-5">
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-brand-dark dark:text-white">
                {t.adminPanel}
              </h2>
              {currentUser ? (
                <>
                  <p className="text-sm text-gray-500 dark:text-gray-300 leading-relaxed">
                    {t.adminRestrictedLoggedInPrefix} <strong>{currentUser.email}</strong>. {t.adminRestrictedLoggedInSuffix}
                  </p>
                  <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await handleLogout();
                        setAuthOpen(true);
                      }}
                      className="px-6 py-3 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-sm cursor-pointer"
                    >
                      {t.switchGoogleAccount}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('home')}
                      className="px-6 py-3 rounded-xl border border-brand-gray/40 dark:border-brand-medium/30 text-sm font-semibold cursor-pointer"
                    >
                      {t.backToHome}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-gray-500 dark:text-gray-300 leading-relaxed">
                    {t.adminRestrictedGuest}
                  </p>
                  <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setAuthOpen(true)}
                      className="px-6 py-3 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-sm cursor-pointer"
                    >
                      {t.loginWithGoogleAdmin}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('home')}
                      className="px-6 py-3 rounded-xl border border-brand-gray/40 dark:border-brand-medium/30 text-sm font-semibold cursor-pointer"
                    >
                      {t.backToHome}
                    </button>
                  </div>
                </>
              )}
            </div>
          )
        )}
      </main>

      <Footer
        t={t}
        currentLang={currentLang}
        onOpenPrivacy={() => setActiveInfoModal('privacy')}
        onOpenTerms={() => setActiveInfoModal('terms')}
      />

      {activeBookDetail && (
        <BookDetailModal
          book={activeBookDetail}
          t={t}
          isSubscribed={currentUser?.isSubscribed || false}
          isFavorite={currentUser?.favorites.includes(activeBookDetail.id) || false}
          allBooks={books}
          onClose={() => setActiveBookDetail(null)}
          onSelectBook={(rec) => setActiveBookDetail(rec)}
          onToggleFavorite={(id) => handleToggleFavorite(null, id)}
          onRead={(b, sampleMode) => openBookReader(b, sampleMode)}
          onSubscribe={() => handleRequestSubscribe()}
          onDownload={handleDownloadBook}
        />
      )}

      {activeBookReader && (
        <ReaderModal
          book={activeBookReader}
          t={t}
          initialPage={
            readerSampleMode
              ? 0
              : currentUser?.readingHistory.find((h) => h.bookId === activeBookReader.id)?.currentPage || 0
          }
          initialHistory={
            readerSampleMode
              ? null
              : currentUser?.readingHistory.find((h) => h.bookId === activeBookReader.id) || null
          }
          isSampleMode={readerSampleMode}
          maxSamplePages={2}
          onSubscribe={() => handleRequestSubscribe()}
          onProgressChange={handleReaderProgressChange}
          onClose={handleCloseReader}
        />
      )}

      {isSubscriptionOpen && (
        <SubscriptionModal
          t={t}
          initialPlan={subscriptionInitialPlan}
          onClose={() => {
            setSubscriptionOpen(false);
            setSubscriptionInitialPlan(undefined);
          }}
          customerEmail={currentUser?.email || undefined}
        />
      )}

      {isAuthOpen && (
        <AuthModal
          t={t}
          subscribeIntent={authSubscribeIntent}
          onClose={() => {
            setAuthOpen(false);
            if (authSubscribeIntent) {
              setAuthSubscribeIntent(false);
              pendingSubscribeIntentRef.current = null;
              try {
                sessionStorage.removeItem('caseiro_pending_subscribe');
              } catch {
                // ignore
              }
            }
          }}
          onLoginSuccess={(email) => {
            const openedPayment = consumePendingSubscribeIntent();
            if (openedPayment || authSubscribeIntent) {
              showToast(t.toastLoginContinueSub, 'success');
            } else if (email === ADMIN_EMAIL) {
              setAdminMode(true);
              setActiveTab('admin');
              showToast(t.toastLoginAdmin, 'success');
            } else {
              showToast(t.toastLoginSuccess, 'success');
            }
          }}
        />
      )}

      {activeInfoModal && (
        <InfoModals
          type={activeInfoModal}
          t={t}
          onClose={() => setActiveInfoModal(null)}
        />
      )}
    </div>
  );
}
