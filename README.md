# NW Logg — träningslogg för Nordic Wellness

Mobilanpassad webbapp för att logga gymträning på Nordic Wellness. Du skannar
QR-koden på maskinen, fyller i vikt och reps, trycker spara. Resten sköter
appen.

**Appen innehåller ingen AI.** Den samlar in och strukturerar träningsdata och
kan exportera allt som en färdig textrapport, som du klistrar in i valfri
extern AI för analys.

## Kom igång

Alla npm-kommandon måste köras i projektmappen, inte i din hemmapp:

```bash
cd C:\Users\maxen\nordic-gym
npm install
npm run dev
```

Öppna http://localhost:3000.

För att testa QR-skanning på telefonen krävs https (webbläsare ger inte
kameraåtkomst över http från en annan enhet). Enklast är att deploya — se
nedan — eller köra `npx next dev --experimental-https`.

## Så fungerar den

**Första gången — din Nordic Wellness-runda.** Gå runt på gymmet och skanna
QR-koden på varje maskin du använder. För varje ny kod fyller du i gym,
maskinnamn, muskelgrupp, maskintyp och vilka värden som ska loggas. Det görs
bara en gång per maskin.

**Sedan.** Skanna koden → rätt träningssida öppnas direkt, förifylld med dina
senaste vikter. Ändra med +/- knapparna, tryck **Spara set**.

**Passet.** Ett träningspass startas automatiskt när du sparar ditt första set
och innehåller allt du gör tills du avslutar det. Setnummer och vila mellan
seten räknas ut åt dig.

**Rapporten.** Under Statistik eller Inställningar finns *Skapa
träningsrapport*. Välj period, kopiera texten, klistra in hos din AI.

## Wee i Sigtuna (bara admin)

Under **/wee** finns en egen del för gymmet Wee på Storagatan i Sigtuna. Den
syns bara för den som står i `admins`-tabellen i Supabase (svaret sparas i
telefonen, så sidan går att öppna utan täckning). Knappen **Switch to Wee**
ligger längst ner på startsidan, under Tillskott och Inställningar, och finns
inte alls för andra konton.

Wee:s maskiner hålls helt isär från det vanliga gymmet:

- Skannern på startsidan letar bara bland Nordic Wellness-maskinerna, och
  Wee-skannern bara bland Wee:s. Samma maskinmodell har samma QR-kod på båda
  gymmen, så Wee:s QR-nycklar får prefixet `wee|`.
- Välj maskin, inställningarnas maskinlista och passplanerna visar bara det
  vanliga gymmet.
- Wee:s maskiner publiceras aldrig i den gemensamma maskinparken.
- Ett pass hör till ett gym. Loggar du på Wee medan ett Nordic-pass står öppet
  avslutas det och ett nytt startas på Wee. Historik och statistik visar båda,
  märkta med gymmet.

En Wee-maskin känns igen på **QR-kod, NFC-tagg, båda eller ingetdera**. Utan
tagg hittas den i listan på Wee-sidan.

**NFC på iPhone.** En webbsida kan inte läsa NFC på iPhone, så varje NFC-maskin
får en länk (`/wee/t/?k=<id>`) som öppnar den. Länken kopplas till taggen på
ett av två sätt:

- Går taggen att skriva till: skriv länken till den med appen NFC Tools.
- Är taggen gymmets och låst: Genvägar → Automatisering → NFC → skanna
  taggen → Öppna URL:er med länken.

Länken öppnas i Safari, som har egen lagring skild från hemskärmsappen. Logga
in i Safari en gång så synkas passen. På Android (Chrome) läser Wee-skannern
taggen direkt.

## Var sparas datan?

Lokalt i webbläsarens IndexedDB. Inget konto, ingen server, ingen kostnad —
och appen fungerar utan täckning i gymmets källare.

Baksidan: rensar du webbläsardata försvinner loggen. Under **Inställningar →
Din data** finns export till JSON-fil och import tillbaka. Importen slår ihop
data i stället för att skriva över, så det går att flytta mellan telefoner.

## Live

**https://maxtheccn.github.io/nordic-gym/**

Lägg till den på hemskärmen så körs den i helskärm som en vanlig app.

## Deploya

Appen byggs till statiska filer (`output: "export"`) och behöver ingen server.

```bash
npm run build         # för hosting på roten (Vercel, Netlify, egen mapp)
npm run build:pages   # för GitHub Pages, där sidan ligger under /nordic-gym
```

Skillnaden är `basePath`. På GitHub Pages ligger sidan i en undermapp, så alla
länkar och tillgångar måste prefixas — annars laddas ingenting. `build:pages`
sätter `NEXT_PUBLIC_BASE_PATH` åt dig (se `scripts/build-pages.mjs`).

Uppdatera den publicerade sidan — bygger och pushar i ett steg:

```bash
cd C:\Users\maxen\nordic-gym    # kommandona måste köras i projektmappen
npm run deploy
```

`git subtree push --prefix out` fungerar **inte** här: `out/` ligger i
`.gitignore` och är alltså inte incheckad, och subtree kräver att mappen finns i
historiken. `npm run deploy` gör i stället `out/` till ett engångsrepo och
tvingar upp det till `gh-pages` (se `scripts/deploy-pages.mjs`). Grenen
innehåller bara bygget — källkoden bor kvar på `main`.

`public/.nojekyll` måste följa med — utan den kastar GitHub Pages bort hela
`_next`-mappen, eftersom Jekyll ignorerar kataloger som börjar med understreck.

## Kod

| Fil | Ansvar |
| --- | --- |
| `lib/types.ts` | Datamodellen — maskiner, pass, set, profil |
| `lib/db.ts` | IndexedDB, QR-normalisering, export/import |
| `lib/stats.ts` | Statistik, muskelbalans, viktutveckling, PB |
| `lib/report.ts` | Textrapporten till extern AI |
| `components/Scanner.tsx` | QR-skanning med ZXing |
| `app/machine/page.tsx` | Loggningssidan du använder vid maskinen |

### Om QR-koderna

Koden på maskinen läses som text och normaliseras (`normalizeQr` i
`lib/db.ts`): protokoll, avslutande snedstreck och spårningsparametrar
(`utm_*`) plockas bort. Kvar blir en stabil nyckel som mappas mot maskinen.
Fungerar oavsett vilket format Nordic Wellness använder — även koder som inte
är länkar. Skulle skanningen strula går det att klistra in länken manuellt.
