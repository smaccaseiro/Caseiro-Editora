import { Capacitor } from '@capacitor/core';
import { GoogleAuthProvider, signInWithCredential, signOut, type UserCredential } from 'firebase/auth';
import { auth } from './firebase';

/** true quando o site corre dentro da app Android/iOS (Capacitor). */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/**
 * Login Google na app nativa. O Google bloqueia o OAuth dentro de WebViews,
 * por isso usa-se o ecrã de contas nativo do telemóvel e depois entra-se no
 * Firebase web com o token obtido.
 */
export async function nativeGoogleSignIn(): Promise<UserCredential> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const result = await FirebaseAuthentication.signInWithGoogle();
  const idToken = result.credential?.idToken;
  const accessToken = result.credential?.accessToken;
  if (!idToken && !accessToken) {
    throw Object.assign(new Error('Sem credencial Google'), { code: 'auth/user-cancelled' });
  }
  return signInWithCredential(auth, GoogleAuthProvider.credential(idToken ?? null, accessToken ?? null));
}

/** Termina também a sessão Google nativa, para permitir escolher outra conta. */
export async function nativeSignOut(): Promise<void> {
  if (isNativeApp()) {
    try {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut();
    } catch (err) {
      console.warn('[native] signOut nativo falhou:', err);
    }
  }
  await signOut(auth);
}

/** Barra de estado e botão "voltar" do Android. Chamado uma vez no arranque. */
export async function initNativeShell(): Promise<void> {
  if (!isNativeApp()) return;
  document.documentElement.classList.add('native-app');

  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Dark });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#04100a' });
    }
  } catch (err) {
    console.warn('[native] StatusBar indisponível:', err);
  }

  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', ({ canGoBack }) => {
      // A App fecha primeiro o modal/leitor aberto (ver listener 'native-back' em App.tsx).
      const evt = new CustomEvent('native-back', { cancelable: true });
      window.dispatchEvent(evt);
      if (evt.defaultPrevented) return;
      if (canGoBack) window.history.back();
      else App.exitApp();
    });
  } catch (err) {
    console.warn('[native] App plugin indisponível:', err);
  }
}
