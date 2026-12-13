export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  language: string; // 'pt' | 'en' | 'de' | 'es' | 'fr' | 'it'
  pages: number;
  description: string;
  coverUrl: string;
  pdfUrl?: string;
  epubUrl?: string;
  pdfData?: string; // Data URL or text content of uploaded PDF/file
  epubData?: string; // Data URL or text content of uploaded EPUB/file
  pdfName?: string;
  epubName?: string;
  isFeatured: boolean;
  content: string[]; // List of chapters or pages for reading
  publishedYear: number;
}

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFormat = 'epub' | 'pdf' | 'text';

export interface ReadingHistoryItem {
  bookId: string;
  lastRead: string;
  progress: number; // percentage
  currentPage: number;
  epubCfi?: string;
  pdfPage?: number;
  format?: ReaderFormat;
}

export interface UserProfile {
  uid?: string;
  email: string;
  name: string;
  isAdmin: boolean;
  isSubscribed: boolean;
  subscriptionPlan?: 'monthly' | 'annual';
  subscriptionRenewal?: string;
  stripeSessionId?: string;
  favorites: string[]; // book ids
  readingHistory: ReadingHistoryItem[];
  downloads: string[]; // book ids
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  status: 'new' | 'read' | 'replied';
  createdAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  language: string;
  createdAt: string;
}

export interface SystemStats {
  totalUsers: number;
  totalSubscribers: number;
  monthlyRevenue: number;
  annualRevenue: number;
  categoryDistribution: { name: string; value: number }[];
  revenueHistory: { month: string; amount: number }[];
}

export type AppLanguage = 'pt' | 'en' | 'de' | 'es' | 'fr' | 'it';

export interface TranslationSet {
  brand: string;
  tagline: string;
  heroSub: string;
  getStarted: string;
  subscribeNow: string;
  readSample: string;
  locked: string;
  subscribeToUnlock: string;
  viewDetails: string;
  searchPlaceholder: string;
  filterLanguage: string;
  allCategories: string;
  allLanguages: string;
  monthly: string;
  annual: string;
  bestValue: string;
  subscribeButton: string;
  paymentStripe: string;
  paymentPaypal: string;
  paymentApplePay: string;
  paymentGooglePay: string;
  paymentSuccess: string;
  userArea: string;
  adminPanel: string;
  favorites: string;
  readingHistory: string;
  downloads: string;
  changePassword: string;
  cancelSubscription: string;
  continueReading: string;
  recommendations: string;
  newsletter: string;
  newsletterSub: string;
  newsletterSuccess: string;
  contact: string;
  faq: string;
  privacyPolicy: string;
  termsConditions: string;
  logout: string;
  login: string;
  register: string;
  author: string;
  category: string;
  pages: string;
  language: string;
  pagesAbbrev: string;
  save: string;
  cancel: string;
  delete: string;
  edit: string;
  addBook: string;
  statistics: string;
  totalRevenue: string;
  subscribers: string;
  users: string;
  // Header & PWA
  editorialSubtitle: string;
  toggleTheme: string;
  authenticatedAs: string;
  activePlanSuffix: string;
  close: string;
  installApp: string;
  installAppTitle: string;
  installIosTitle: string;
  installIosSteps: [string, string, string];
  offlineBanner: string;
  // Hero & Home
  digitalEditorialLibrary: string;
  editorialHighlight: string;
  featuredCatalog: string;
  exploreLibrary: string;
  browseByCategory: string;
  viewFullLibrary: string;
  comingSoon: string;
  workSingular: string;
  workPlural: string;
  progressLabel: string;
  promoEyebrow: string;
  promoTitle: string;
  promoDesc: string;
  promoCta: string;
  categoryNames: Record<string, string>;
  // Library
  digitalLibraryTitle: string;
  digitalLibrarySub: string;
  noBooksFound: string;
  clearFilters: string;
  // Plans & SubscriptionModal
  plansTitle: string;
  plansSub: string;
  essentialPlan: string;
  annualPremiumAccess: string;
  perMonth: string;
  perYear: string;
  monthUnit: string;
  yearUnit: string;
  monthlyPageFeatures: string[];
  annualPageFeatures: string[];
  unlimitedMemberAccess: string;
  premiumTitle: string;
  premiumSub: string;
  monthlyModalFeatures: string[];
  annualModalFeatures: string[];
  selectMonthlyPlan: string;
  selectAnnualPlan: string;
  stripeSecurityFooter: string;
  changeSelectedPlan: string;
  totalLabel: string;
  stripeConfigPending: string;
  paymentErrorTitle: string;
  stripeSessionReady: string;
  stripeSessionDesc: string;
  payNowStripe: string;
  generateNewSession: string;
  officialEncryptedCheckout: string;
  payWithCardsWallets: string;
  stripePortalNote: string;
  noCommitmentNote: string;
  stripeNetworkError: string;
  stripeConfigErrorFallback: string;
  stripeGenericError: string;
  // BookCard & BookDetailModal
  addToFavorites: string;
  removeFromFavorites: string;
  synopsis: string;
  yearLabel: string;
  formatLabel: string;
  formatValue: string;
  readOnline: string;
  downloadPdf: string;
  downloadEpub: string;
  freeSampleAvailable: string;
  freeSampleDesc: string;
  recommendedForYou: string;
  // AuthModal & Admin restricted screen
  authSubscribeTitle: string;
  authSubscribeDesc: string;
  authDefaultDesc: string;
  authenticating: string;
  continueWithGoogle: string;
  openInBrowser: string;
  openGoogleSameWindow: string;
  adminNoticePrefix: string;
  adminNoticeSuffix: string;
  adminRestrictedLoggedInPrefix: string;
  adminRestrictedLoggedInSuffix: string;
  adminRestrictedGuest: string;
  switchGoogleAccount: string;
  backToHome: string;
  loginWithGoogleAdmin: string;
  authErrIframeCancel: string;
  authErrPopupCancel: string;
  authErrPopupBlockedIframe: string;
  authErrPopupBlocked: string;
  authErrNetwork: string;
  authErrGeneric: string;
  authErrRedirect: string;
  // UserArea
  userLabel: string;
  myAccount: string;
  myAccountSub: string;
  premiumSubscriptionTitle: string;
  statusLabel: string;
  statusActive: string;
  statusInactive: string;
  planLabel: string;
  nextRenewal: string;
  noActivePlans: string;
  subscribePrompt: string;
  securityAndAuth: string;
  googleProtectedTitle: string;
  googleProtectedDesc: string;
  favoritesSub: string;
  favoritesEmpty: string;
  historySub: string;
  readPercent: string;
  continueBtn: string;
  historyEmpty: string;
  downloadsSub: string;
  availableOffline: string;
  readBtn: string;
  downloadsEmpty: string;
  // Footer & FAQ
  newsletterPlaceholder: string;
  newsletterError: string;
  contactNamePlaceholder: string;
  contactEmailPlaceholder: string;
  contactMsgPlaceholder: string;
  contactValidationError: string;
  contactSendError: string;
  contactSentTitle: string;
  contactSentDesc: string;
  sending: string;
  sendMessage: string;
  allRightsReserved: string;
  faqItems: { q: string; a: string }[];
  // InfoModals
  termsTitle: string;
  lastUpdated: string;
  understood: string;
  privacySections: { heading: string; body: string }[];
  termsSections: { heading: string; body: string }[];
  // EbookReader
  readerEditorialPreviewBadge: string;
  readerEditorialPreviewNote: string;
  readerEditorialPreviewSampleNote: string;
  readerPrevious: string;
  readerNext: string;
  readerFreeSample: string;
  readerOpenLocal: string;
  readerSampleGateTitle: string;
  readerSampleGateCta: string;
  readerBackToSample: string;
  readerSwipeHint: string;
  // Toasts
  toastLogout: string;
  toastFavAdded: string;
  toastFavRemoved: string;
  toastSubCancelled: string;
  toastPaymentCancelled: string;
  toastLoginSuccess: string;
  toastLoginContinueSub: string;
  toastLoginAdmin: string;
}
