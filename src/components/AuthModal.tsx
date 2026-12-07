import { useState } from 'react';
import { signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { X, AlertCircle, Loader2, ShieldCheck, BookOpen, ExternalLink } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { TranslationSet } from '../types';
import { isNativeApp, nativeGoogleSignIn } from '../native';

interface AuthModalProps {
  t: TranslationSet;
  onClose: () => void;
  onLoginSuccess?: (email: string, name: string, uid: string) => void;
  subscribeIntent?: boolean;
}

export default function AuthModal({
  t,
  onClose,
  onLoginSuccess,
  subscribeIntent = false,
}: AuthModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setErrorMsg('');
    setShowRedirectFallback(false);

    try {
      // Na app Android/iOS usa-se o login Google nativo (o WebView não permite OAuth).
      const result = isNativeApp()
        ? await nativeGoogleSignIn()
        : await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      const email = (fbUser.email || '').toLowerCase();
      const name = fbUser.displayName || email.split('@')[0] || 'Leitor';

      if (onLoginSuccess) {
        onLoginSuccess(email, name, fbUser.uid);
      }
      onClose();
    } catch (err: any) {
      console.error('Erro na autenticação Google:', err);
      const code = err?.code || '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';

      if (isNativeApp() && /cancel/i.test(`${code} ${err?.message || ''}`)) {
        setErrorMsg('Login cancelado. Toque novamente em "Entrar com Google" para escolher a sua conta.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/user-cancelled') {
        if (isInIframe) {
          setErrorMsg(
            'No telemóvel, a pré-visualização interna do AI Studio bloqueia o regresso do login Google. Toque no botão abaixo para abrir a aplicação diretamente no Safari/navegador e entrar como Admin.'
          );
        } else {
          setErrorMsg(
            'A janela de autenticação Google foi cancelada ou bloqueada pelo Safari. Tente novamente ou use o login na mesma janela abaixo.'
          );
          setShowRedirectFallback(true);
        }
      } else if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        setErrorMsg(
          isInIframe
            ? 'O navegador bloqueou a janela pop-up dentro da pré-visualização. Abra a aplicação diretamente no navegador pelo botão abaixo.'
            : 'O navegador bloqueou a janela pop-up (comum no Safari/iPhone). Permita pop-ups ou utilize a opção abaixo na mesma janela.'
        );
        if (!isInIframe) {
          setShowRedirectFallback(true);
        }
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          `O domínio "${host}" ainda não está autorizado no Firebase Authentication (Settings → Authorized domains).`
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('Sem ligação à internet ou pedido bloqueado. Verifique a sua ligação e tente novamente.');
      } else {
        setErrorMsg(
          `Não foi possível iniciar sessão com o Google (${code || 'erro desconhecido'}). Tente novamente.`
        );
        if (!isInIframe && !isNativeApp()) {
          setShowRedirectFallback(true);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: any) {
      console.error('Erro no redirecionamento Google:', err);
      setErrorMsg(`Não foi possível redirecionar para o Google (${err?.code || 'erro'}).`);
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-brand-darker/80 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative bg-white dark:bg-brand-charcoal text-brand-charcoal dark:text-gray-100 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-brand-gray/30 dark:border-brand-medium/20 z-10 animate-fade-in">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 hover:text-brand-gold transition-colors cursor-pointer"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-xl bg-brand-medium/15 dark:bg-brand-medium/40 border border-brand-gold/30 flex items-center justify-center text-brand-gold">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="font-serif text-2xl font-bold tracking-tight text-brand-dark dark:text-white">
              {subscribeIntent ? 'Entre para continuar para o pagamento' : t.login}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-300 leading-relaxed">
              {subscribeIntent
                ? 'Inicie sessão com a sua conta Google para associar a assinatura à sua conta. O ecrã de pagamento Stripe abrirá automaticamente logo a seguir.'
                : 'Aceda à sua conta Caseiro Editora com autenticação segura Google para sincronizar favoritos, progresso de leitura, subscrições e acesso de administração.'}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/25 text-xs space-y-2.5 text-left">
              <div className="flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              {isInIframe && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-lg bg-brand-medium text-white font-semibold text-xs flex items-center justify-center space-x-1.5 hover:bg-brand-dark transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir App no Navegador (Safari)</span>
                </a>
              )}
              {showRedirectFallback && (
                <button
                  type="button"
                  onClick={handleRedirectSignIn}
                  disabled={isLoading}
                  className="w-full py-2 px-3 rounded-lg bg-brand-medium text-white font-semibold text-xs flex items-center justify-center space-x-1.5 hover:bg-brand-dark transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir login Google na mesma janela</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={isLoading}
            onClick={handleGoogleSignIn}
            className="w-full py-3.5 px-4 rounded-xl bg-brand-gold hover:bg-brand-gold-light text-brand-dark font-bold text-sm shadow-md transition-all flex items-center justify-center space-x-3 disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-brand-dark" />
                <span>A autenticar com segurança...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>Continuar com Google</span>
              </>
            )}
          </button>

          <div className="pt-4 border-t border-brand-gray/25 dark:border-brand-medium/20 flex items-start space-x-2.5 text-left">
            <ShieldCheck className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
              Para aceder ao <strong>Painel Admin</strong>, inicie sessão com a conta Google do editor (<strong>smaccaseiro@gmail.com</strong>).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
