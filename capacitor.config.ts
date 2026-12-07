import type { CapacitorConfig } from '@capacitor/cli';

/**
 * App nativa Android/iOS da Caseiro Editora.
 *
 * A app carrega o site publicado (CAPACITOR_SERVER_URL), porque o catálogo,
 * os pagamentos Stripe, os uploads e os downloads dependem do servidor Express
 * (server.ts). Assim, cada atualização do site chega logo à app, sem nova
 * submissão nas lojas.
 *
 * Defina o URL antes de sincronizar:
 *   CAPACITOR_SERVER_URL=https://o-seu-dominio.pt npm run cap:sync
 *
 * Sem URL, a app usa a versão local em dist/ (útil só para testar o ecrã;
 * as chamadas /api não terão servidor).
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim().replace(/\/+$/, '');

const config: CapacitorConfig = {
  appId: 'pt.caseiroeditora.app',
  appName: 'Caseiro Editora',
  webDir: 'dist',
  backgroundColor: '#04100a',
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: serverUrl.startsWith('http://'),
        // Domínios que podem abrir dentro da app (o resto abre no navegador).
        allowNavigation: [
          new URL(serverUrl).hostname,
          'checkout.stripe.com',
          '*.stripe.com',
          '*.firebaseapp.com',
        ],
      }
    : { androidScheme: 'https' },
  experimental: {
    ios: {
      spm: {
        swiftToolsVersion: '6.1',
        // Evita colisão de nomes SPM e inclui só o SDK Google (sem Facebook).
        packageOptions: { '@capacitor-firebase/authentication': { symlink: true } },
        packageTraits: { '@capacitor-firebase/authentication': ['Google'] },
      },
    },
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#04100a',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#04100a',
      overlaysWebView: false,
    },
    FirebaseAuthentication: {
      // O login nativo só obtém o token Google; a sessão é criada pelo SDK web
      // (signInWithCredential), para o Firestore e o resto do site funcionarem.
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
};

export default config;
