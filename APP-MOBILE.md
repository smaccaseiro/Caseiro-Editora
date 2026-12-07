# App Android e iOS — Caseiro Editora

A app nativa usa **Capacitor 8** e abre o site publicado da Caseiro Editora num
ecrã próprio, com o seu ícone, splash screen, login Google nativo e botão "voltar"
do Android. Como a app carrega o site, cada atualização do site chega logo à app,
sem nova submissão nas lojas.

```
android/            projeto Android Studio (pt.caseiroeditora.app)
ios/                projeto Xcode (Swift Package Manager)
assets/             ícone e splash de origem (gerados a partir de public/icon.svg)
capacitor.config.ts configuração da app
src/native.ts       login Google nativo, barra de estado, botão voltar
```

## 1. URL do site (obrigatório)

A app precisa do endereço onde o site (`server.ts`) está publicado, porque o
catálogo, o Stripe e os downloads usam `/api/...`:

```bash
CAPACITOR_SERVER_URL=https://o-seu-dominio.pt npm run cap:sync
```

## 2. Login Google (Firebase)

O Google bloqueia o login dentro de WebViews, por isso a app usa o login nativo.

1. Firebase Console → Definições do projeto → **Adicionar app Android** com o
   pacote `pt.caseiroeditora.app`. Adicione as impressões digitais **SHA-1** e
   **SHA-256** da sua chave de assinatura (e da chave do Google Play, depois).
2. Descarregue `google-services.json` para `android/app/`.
3. **Adicionar app iOS** com o bundle ID `pt.caseiroeditora.app`, descarregue
   `GoogleService-Info.plist` e arraste-o para `ios/App/App` no Xcode.
4. No Xcode → App → Info → URL Types, adicione um URL Scheme com o valor de
   `REVERSED_CLIENT_ID` desse plist.

Estes ficheiros têm identificadores do projeto: não os publique em repositórios públicos.

## 3. Compilar

**Android** (precisa do Android Studio):
```bash
CAPACITOR_SERVER_URL=https://o-seu-dominio.pt npm run cap:sync
npm run cap:android     # abre o Android Studio → Build → Generate Signed Bundle (AAB)
```

**Sem Android Studio:** o workflow *App Android (APK)* no GitHub Actions gera um
APK de teste. Defina antes, em *Settings → Secrets and variables → Actions*:
- variável `CAPACITOR_SERVER_URL`
- segredo `GOOGLE_SERVICES_JSON` (conteúdo do ficheiro)

Depois: *Actions → App Android (APK) → Run workflow* e descarregue o artefacto.

**iOS** (precisa de um Mac com Xcode 16.3+ e conta Apple Developer):
```bash
CAPACITOR_SERVER_URL=https://o-seu-dominio.pt npm run cap:sync
npm run cap:ios         # abre o Xcode → Product → Archive
```

## 4. Ícones e splash

Para mudar o ícone, substitua os PNG em `assets/` e corra `npm run cap:assets`.

## 5. Atenção: pagamentos nas lojas

A subscrição é paga com **Stripe**. As lojas têm regras próprias para conteúdos
digitais vendidos dentro de apps:

- **Apple App Store**: em geral exige compras dentro da app (In-App Purchase).
  Há exceções (apps "leitor", links externos nos EUA, alternativas na UE com
  autorização da Apple), que devem ser confirmadas antes de submeter.
- **Google Play**: em geral exige o Google Play Billing; na UE/EEE existe
  "faturação alternativa" mediante inscrição no programa.

Antes de publicar, confirme as regras em vigor. Se for preciso, é possível
esconder o botão de subscrição dentro da app (`isNativeApp()` em `src/native.ts`)
e manter a venda apenas no site.
