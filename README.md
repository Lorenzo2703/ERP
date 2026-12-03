# Magazzino · ERP

ERP per un piccolo negozio, con interfaccia italiana e tema chiaro/scuro. Pagine: **Panoramica**, **Articoli**, **Movimenti**, **Statistiche**, **Impostazioni**. La voce **Impostazioni**, con icona a ingranaggio, raccoglie l'account collegato e i suoi permessi, **Utenti** e **Registro attività**, anche su mobile.

Next.js App Router con TypeScript, Tailwind CSS, shadcn/ui (Radix), Lucide, Sonner, Zod e react-hook-form. Prisma 7 con adapter better-sqlite3 salva tutti i dati nel file **dev.db** nella radice del progetto. Non servono account cloud, container o database esterni.

Il funzionamento locale resta il default. È predisposto anche un backend Supabase Cloud, da attivare **solo dopo** la procedura di migrazione e verifica seguente: non viene attivato automaticamente dalla presenza delle chiavi. Le sezioni locali sotto restano valide per il backend SQLite.

## Migrazione controllata a Supabase Cloud

Lo schema e il codice cloud sono predisposti, ma non applicati automaticamente. Servono accesso amministrativo al progetto Supabase e un account Auth creato dall'amministratore. L'URL e la chiave pubblicabile non consentono di applicare SQL o creare l'utente. Non inserire mai service-role key, password del database o credenziali in file versionati, SQL esportato o browser.

1. Nel dashboard Supabase **disabilita le registrazioni pubbliche** (Authentication → Providers / Sign In & Sign Up, secondo l'interfaccia corrente) e verifica anche provider OAuth e metodi di accesso non necessari. Crea manualmente un solo utente email/password confermato e annota il suo UUID. Configura i limiti anti-brute-force di Supabase Auth e, se disponibile sul piano, un limite di sessione di 8 ore; il blocco locale dopo 5 tentativi non viene trasferito automaticamente. Richiedi HTTPS in produzione.
2. Verifica progetto e destinazione, quindi applica una sola volta, in ordine, [schema iniziale](supabase/migrations/20261202000000_inventory.sql), [migrazione barcode/scanner](supabase/migrations/20261202010000_barcode_scanner.sql) e [scanner senza login con QR da 30 minuti](supabase/migrations/20261202020000_public_scanner.sql) tramite SQL Editor o CLI con accesso appropriato. Esegui **solo le migrazioni mancanti**, senza rieseguire quelle già applicate. Le migrazioni non cancellano articoli e falliscono se i nomi esistono già: non sovrascrivere o resettare un progetto con dati preesistenti. RLS permette letture dell'inventario solo all'UUID autorizzato; scritture e storico passano esclusivamente dalle funzioni transazionali, che ricontrollano l'identità. Il solo invio alla coda scanner è autorizzato tramite QR temporaneo. Inserisci l'UUID dell'utente creato, sostituendo il segnaposto nel solo SQL Editor:

   ```sql
   insert into erp_private.admin (user_id) values ('UUID-DELL-UTENTE');
   ```

   Dopo lo schema scanner applica anche la [migrazione multiutente e registro attività](supabase/migrations/20261203143000_users_audit.sql), prima di avviare questa versione dell'app. Rimuove il vincolo di singolo amministratore senza sostituire l'account esistente; non creare policy permissive e non esporre la tabella privata.
3. Ferma il server locale e ogni altro processo che modifica `dev.db`. Crea un backup nuovo senza sovrascrivere quello conservato:

   ```powershell
   npm run sqlite:backup -- dev.db dev.cutover.db
   npm run supabase:export -- dev.cutover.db
   ```

   La copia SQLite usa l'API di backup e controlla l'integrità; il secondo comando controlla anche le chiavi esterne e crea `supabase-import.sql` solo se non esiste. Il file è riservato e ignorato da Git: contiene articoli (con barcode se presenti), movimenti e catalogo fornitori, **non** hash password o sessioni, né collegamenti QR. I backup precedenti allo scanner sono ancora supportati. È necessario rigenerarlo da un nuovo backup se il database locale cambia. Il backup `dev.pre-supabase.db` creato durante la preparazione non viene modificato.
4. Esegui `supabase-import.sql` nel progetto verificato con privilegi amministrativi. L'import è atomico e si rifiuta di operare se articoli, movimenti o il catalogo da trasferire contengono già dati; non usare un reset per ritentare. Controlla conteggi e dati, compresi archiviati, barcode, catalogo, storico, date, snapshot, quantità in millesimi e prezzi in centesimi. Conserva il backup in un luogo protetto e rimuovi il file SQL temporaneo dopo l'uso.
5. In `.env.local` (non versionato) configura `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `ERP_BACKEND=supabase`. Non occorrono chiavi privilegiate nell'app. Riavvia il server; per produzione ricrea la build con le variabili pubbliche corrette. Accedi con l'email dell'utente autorizzato. Testa login/logout, utenti non autorizzati e anonimi, creazione, rettifica, scarichi concorrenti, storico e archiviazione prima del cutover.

Il passaggio non migra password o sessioni locali. Le policy Auth, durata delle sessioni e protezione dai tentativi sono gestite da Supabase e vanno configurate/verificate sul progetto. Le pagine e Server Actions verificano l'utente anche lato server, oltre ai controlli RLS/RPC. I dati rimangono in interi scalati; le transazioni cloud bloccano la riga dell'articolo per impedire scarichi concorrenti oltre la disponibilità. Il backend SQLite e i relativi test rimangono disponibili fino alla verifica del cloud. Dopo l'attivazione, non tornare al database locale senza pianificare la riconciliazione dei dati scritti nel cloud.

Se la verifica accesso segnala `PGRST002`, il servizio API non riesce a caricare la cache dello schema: non significa che l'UUID amministratore sia errato. Nel SQL Editor esegui `NOTIFY pgrst, 'reload schema';` e riprova. Se persiste, controlla stato e log del progetto Supabase e ripristina il servizio API/database prima di modificare utenti o policy.

La UI utilizza la palette **Neutral di shadcn/ui** tramite token CSS condivisi, anche per badge, KPI e toast. Gli esauriti usano `destructive`; gli articoli disponibili usano `secondary`. I soli token aggiuntivi `warning` e `warning-foreground` mantengono gli alert ambra richiesti, con valori dedicati ai temi chiaro e scuro.

## Utenti e registro attività

Ogni persona usa credenziali proprie; **tutti gli account autorizzati sono amministratori a pieno titolo**, inclusa la possibilità di aggiungere altri amministratori e consultare il registro.

### Aggiornamento di un'installazione esistente

- **Supabase:** prima di distribuire il codice aggiornato, esegui una sola volta nel SQL Editor la [migrazione utenti e registro](supabase/migrations/20261203143000_users_audit.sql), dopo le tre migrazioni precedenti. L'account già autorizzato resta abilitato. Non rieseguire lo schema iniziale e non resettare il database.
- **SQLite:** dopo un backup, esegui `npm run db:generate` e `npm run db:migrate`. La migrazione aggiunge soltanto il registro; account, sessioni e inventario esistenti sono conservati.
- Riavvia l'app dopo l'aggiornamento. Se la migrazione cloud manca, il login segnala esplicitamente che non può registrare l'accesso: applica la migrazione, non disabilitare i controlli.

### Aggiungere una persona

- **Supabase:** nel dashboard, Authentication → Users, crea un account email/password confermato e copia il suo UUID. Nell'ERP apri **Impostazioni → Gestisci utenti**, incolla l'UUID e premi **Aggiungi amministratore**. La sola creazione in Auth non concede accesso al magazzino. Mantieni disabilitata la registrazione pubblica; nessuna chiave service-role viene aggiunta all'app.
- **SQLite:** apri **Impostazioni → Gestisci utenti** e inserisci un nome utente univoco e una password di 12–128 caratteri. Le password sono salvate solo come hash. Il comando `npm run admin:setup` continua a configurare il solo account principale, revocandone le sessioni senza eliminare gli altri account o le loro sessioni.

Il **Registro attività**, accessibile da **Impostazioni → Apri registro attività**, mostra le ultime 200 operazioni con utente, data italiana, tipo e dettagli: creazione/modifica/archiviazione articoli, carichi (inclusi iniziali), scarichi e rettifiche, account aggiunti, accessi riusciti dall'app e uscite richieste. Ogni modifica di inventario e la sua registrazione sono atomiche: se il registro non può essere scritto, l'operazione non viene salvata. Su Supabase i trigger coprono anche le chiamate RPC dirette; l'autore deriva dall'identità autenticata, non dal modulo. Il registro è di sola lettura nell'app e per i client Supabase.

Lo storico precedente alla migrazione non può essere attribuito retroattivamente; seed e importazioni amministrative sono segnati come **Sistema**. Una richiesta di uscita cloud viene registrata prima di contattare Auth e non dimostra da sola la revoca riuscita; scadenze automatiche e login effettuati fuori dall'app non vengono registrati da questa vista. Per gli eventi Auth completi usa i log Supabase. Non vengono memorizzati password o token nel registro.

L'esportazione `supabase:export` resta limitata all'inventario: non trasferisce account né registro attività SQLite. Conserva il backup locale se serve consultare il registro precedente al cutover. L'importazione SQL nel cloud genera voci **Sistema**, senza attribuire gli eventi importati agli utenti originali.

## Prerequisiti

- Node.js **22.18 o superiore nella serie 22**, oppure una versione LTS successiva compatibile. Verificato con Node 22.23.5 e npm 11.11.1 su Windows.
- npm e un terminale PowerShell interattivo.
- Connessione Internet solo per scaricare le dipendenze e, facoltativamente, il browser dei test. L'applicazione non carica font, icone o dati da servizi esterni.

## Primo avvio su Windows

Dalla cartella del progetto:

```powershell
Set-Location 'C:\Users\gialo\Desktop\APP\ERP'
npm ci
Copy-Item .env.example .env
npm run db:generate
npm run db:migrate
npm run db:seed
npm run admin:setup
npm run dev
```

**Esegui ogni comando solo se quello precedente è riuscito.** Se `.env` esiste già, non sovrascriverlo: controlla invece che contenga:

```dotenv
DATABASE_URL="file:./dev.db"
```

Apri **http://127.0.0.1:3000** e accedi con le credenziali che hai scelto.

### Amministratore

`npm run admin:setup` chiede il nome utente e una password di 12–128 caratteri, con conferma e input nascosto. Non esistono credenziali predefinite né registrazione pubblica. Esegui il comando nel terminale, non dentro una pipeline.

Lo stesso comando reimposta le credenziali dell'unico amministratore e revoca tutte le sessioni esistenti, senza toccare articoli e movimenti.

Le password sono memorizzate come hash scrypt con salt casuale; le sessioni usano token casuali memorizzati solo come hash, cookie HttpOnly e durata di 8 ore. Dopo 5 tentativi errati l'accesso viene temporaneamente bloccato per 15 minuti.

### Database e seed

- `db:generate` genera il client TypeScript Prisma, escluso dal controllo versione.
- `db:migrate` applica le migrazioni versionate e crea `dev.db` se manca.
- `db:seed` inserisce **10 articoli di esempio** e i rispettivi carichi iniziali, con quantità decimali, articoli disponibili, sotto scorta ed esauriti.
- Il seed è ripetibile e **non modifica gli SKU già presenti**, comprese le loro giacenze, denominazioni e movimenti. Non usarlo per ripristinare quantità dopo una vendita.
- Non eseguire `prisma migrate reset` sui dati del negozio: elimina il database. I test usano database temporanei separati.

In questa consegna il database locale è già inizializzato e popolato. Devi ancora scegliere le tue credenziali con `npm run admin:setup`.

## Utilizzo

### Articoli

Cerca per nome/SKU/barcode, filtra per categoria e combina il filtro **Solo sotto scorta**. Crea e modifica articoli mediante il pulsante **Nuovo Articolo** e le azioni di riga.

Campi: codice SKU univoco, barcode opzionale univoco (distinto dallo SKU), nome, categoria libera, unità (`pz`, `kg`, `lt`, `conf`), quantità, scorta minima e prezzo unitario in euro. Sono accettati virgola o punto decimale, senza separatori delle migliaia.

- Quantità/scorte: massimo **3 decimali**, intervallo **0–2.000.000**.
- Prezzi: massimo **2 decimali**, intervallo **0–20.000.000 €**.
- Movimenti: quantità strettamente positiva.
- La precisione e i limiti sono verificati sia nel browser sia sul server; input non validi non vengono arrotondati silenziosamente.
- Lo SKU viene normalizzato in maiuscolo e rimane riservato anche dopo l'archiviazione.

La quantità è **sempre modificabile**. La giacenza iniziale positiva crea un carico; una variazione successiva genera un carico/scarico con causale **Rettifica inventario**. Non si crea un movimento se la quantità non cambia. Cambiare unità di misura non converte automaticamente le quantità.

**Elimina** archivia l'articolo dopo conferma: scompare da catalogo, selezione movimenti, KPI e alert, ma lo storico rimane visibile. Non è prevista una pagina di ripristino degli archiviati.

### Telefono, QR e codici a barre

Per aggiornare un'installazione SQLite esistente, senza cancellare i dati:

```powershell
npm ci
npm run db:generate
npm run db:migrate
npm run build
```

Per un'installazione Supabase esistente, applica le migrazioni mancanti: prima [barcode/scanner](supabase/migrations/20261202010000_barcode_scanner.sql), poi [scanner senza login e durata di 30 minuti](supabase/migrations/20261202020000_public_scanner.sql), sempre **dopo** lo schema iniziale. Se le prime due sono già installate, esegui **solo la terza**. Sono additive e conservano inventario, amministratore e storico. Non disabilitare RLS e non abilitare registrazioni pubbliche o account anonimi in Supabase Auth: non servono. L'app non applica SQL al progetto cloud e non aggira eventuali errori `PGRST002`: il servizio deve funzionare prima di utilizzare lo scanner.

1. Rendi l'app raggiungibile da entrambi i dispositivi con **lo stesso URL HTTPS** e lo stesso backend. È necessario ospitare anche l'app Next.js: Supabase ospita autenticazione e database, non questo sito. Non vengono aperti tunnel né porte automaticamente. `localhost` e `127.0.0.1` nel QR indicano il telefono stesso, non il computer; il server locale resta volutamente sul loopback.
2. Accedi come amministratore **solo sul computer**. In **Articoli → Collega telefono**, apri il QR con la fotocamera del telefono: lo scanner si apre **senza login**. Il QR autorizza esclusivamente l'invio di codici alla sessione, non la lettura del catalogo, della coda o la modifica delle giacenze. Non condividerlo.
3. Premi **Avvia fotocamera**, consenti l'accesso e inquadra il barcode. La lettura avviene sul telefono: non vengono caricati video o immagini. Dopo un riconoscimento la fotocamera si ferma; premi **Invia al computer**. In alternativa inserisci il codice manualmente. EAN-13, EAN-8, UPC, Code 128, Code 39 e ITF sono i formati abilitati; i dati accettati sono lettere/cifre ASCII, spazi e `. / _ + -`, massimo 64 caratteri. Non è un lettore GS1 completo.
4. Sul PC la coda si aggiorna ogni circa 2 secondi. **Usa codice** apre un carico già selezionato per un articolo esistente. Per un barcode nuovo si apre il modulo articolo: compila i dati mancanti e salva. **La volta successiva lo stesso barcode riconosce automaticamente l'articolo salvato**, senza reinserire nome, categoria o prezzo. Se è archiviato, viene segnalato e non viene creato un duplicato.
5. Conferma quantità e salvataggio sul computer: **scansionare non modifica mai le giacenze automaticamente**. Annullare un modulo lascia il codice in coda. La rimozione dalla coda è esplicita e non annulla movimenti già registrati. **Nuova scansione** sul telefono consente un altro invio, anche dello stesso prodotto.
6. **Chiudi sessione** revoca immediatamente il QR e cancella la relativa coda. I nuovi QR scadono dopo **30 minuti**; massimo **5** sessioni aperte e **500** scansioni per sessione. Dopo l'aggiornamento rigenera il QR: quelli precedenti mantengono la loro scadenza originale. Mantieni aperta la pagina Articoli: ricaricarla o navigare altrove perde il pannello corrente; la sessione precedente resta valida solo fino alla scadenza. Gli invii ritentati con lo stesso identificativo non duplicano un codice già presente in coda.

Il token casuale è nel frammento `#` del collegamento, non nella query del server; nel database è conservato solo il suo hash, insieme al proprietario e alla scadenza. L'invio senza login controlla sessione, token, scadenza e che il proprietario sia ancora amministratore; non usa credenziali privilegiate o sessioni Auth del telefono. Creazione, lettura e cancellazione della coda richiedono ancora login amministratore e proprietà della sessione. Il resto dell'ERP rimane protetto. Il QR non sostituisce HTTPS.

### Cataloghi agricoli e importazione CSV

Non è stata individuata un'API pubblica verificata che riconosca universalmente i prodotti agricoli da EAN. Le fonti istituzionali utili per consultare i prodotti sono:

- [Banca dati dei prodotti fitosanitari — Ministero della Salute](https://www.salute.gov.it/new/it/banche-dati/banca-dati-dei-prodotti-fitosanitari/): ricerca per denominazione, numero di registrazione e altre caratteristiche, non un servizio EAN garantito.
- [Registro fertilizzanti e fabbricanti SIAN](https://www.sian.it/vismiko/jsp/indexConsultazione.do): consultazione di prodotti e operatori, non un catalogo barcode universale.

L'app mostra questi riferimenti, ma non li interroga né li scarica automaticamente. La corrispondenza affidabile è quella già salvata nel tuo magazzino o fornita dal tuo fornitore; non dedurre autorizzazioni d'uso o vendita da un barcode.

**Importa catalogo CSV** accetta UTF-8, massimo **200.000 byte**, **500 prodotti** e solo queste quattro colonne (anche in ordine diverso):

```csv
barcode,nome,categoria,unitaMisura
```

Ogni riga richiede barcode, nome, categoria e unità `pz`, `kg`, `lt` oppure `conf`. Conserva gli zeri iniziali e non convertire i barcode in numeri nel foglio elettronico. Una riga non valida o barcode duplicati rifiutano l'intero file. Dopo l'anteprima conferma il numero di prodotti da importare.

L'importazione è atomica e aggiorna per barcode il **solo catalogo di riconoscimento**: non crea articoli, non modifica articoli esistenti, giacenze, prezzi o storico. Quando scansioni un codice nuovo, il catalogo precompila nome, categoria e unità; confermi SKU, prezzo e quantità nel modulo. Se manca nel catalogo, inserisci manualmente i dati una sola volta e salva l'articolo.

### Carico e scarico

Usa **+ Carico** / **- Scarico** sul catalogo, **Nuovo movimento** nello storico o **Rifornisci ora** negli alert. Il dialog propone articolo/tipo, quantità, incrementi **+1/+5/+10** e nota opzionale.

Ogni aggiornamento della giacenza e inserimento nello storico avviene nella stessa transazione SQLite. Uno scarico non può portare a una quantità negativa; un errore nell'inserimento del movimento annulla anche l'aggiornamento della giacenza. Modifiche concorrenti a un form aperto vengono segnalate, non sovrascritte: chiudi il form, ricarica e riprova.

Lo storico conserva snapshot di codice, nome e unità del momento dell'operazione, oltre alla giacenza risultante. Le date sono mostrate nel fuso **Europe/Rome**.

### Panoramica e alert

Quattro KPI, alert prioritari subito sotto i KPI e ultimi **10 movimenti**:

- **Esaurito**: quantità uguale a zero.
- **Scorta bassa**: quantità positiva uguale o inferiore alla soglia.
- **Disponibile**: quantità superiore alla soglia.

La campanella conta tutti gli articoli attivi con quantità ≤ soglia, inclusi gli esauriti, e apre un elenco rapido. Ogni scarico riuscito che termina alla soglia o sotto di essa mostra un toast di avviso con nome, quantità e unità effettiva; vale anche per le rettifiche negative.

Le Server Actions invalidano pagine e layout dopo ogni mutazione. Le altre schede si aggiornano ogni **15 secondi quando visibili**, oltre che al ritorno in primo piano, mantenendo i filtri e i form aperti. Il refresh non genera toast ripetuti. Non sono usati WebSocket.

Il KPI **Unità in Magazzino** somma quantità con unità diverse: è un totale numerico non omogeneo, non una conversione fisica. Il valore stimato è la somma di quantità × prezzo unitario, arrotondata ai centesimi dopo la somma; non è una valutazione fiscale.

Internamente quantità e soglie sono interi in millesimi e i prezzi interi in centesimi. Il contratto applicativo espone i campi `quantita`, `scortaMinima`, `prezzoUnitario` come numeri: lo storage scalato evita gli errori di virgola mobile di SQLite.

### Statistiche

La voce **Statistiche** nella sidebar apre tre grafici shadcn/ui (Recharts), disponibili con entrambi i backend e protetti dallo stesso accesso dell'ERP:

- Andamento giornaliero dei **numeri di operazioni** di carico/scarico negli ultimi **7, 30 o 90 giorni**, incluso oggi nel fuso Europe/Rome. I giorni senza movimenti valgono zero. Sono inclusi carichi iniziali, rettifiche e movimenti degli articoli archiviati; non vengono sommate quantità con unità diverse.
- Valore attuale per categoria, calcolato con la stessa aritmetica esatta del KPI, sui soli articoli attivi. Non rappresenta fatturato o valore storico; i valori delle singole categorie sono arrotondati ai centesimi separatamente.
- Distribuzione degli articoli disponibili, sotto scorta ed esauriti, senza conteggiare due volte gli esauriti.

Il selettore del periodo riguarda soltanto i movimenti; valore e stato delle scorte sono sempre attuali. Sono disponibili tooltip, tabelle dei dati e riepiloghi testuali, stati vuoti e supporto mobile/tema scuro. La sincronizzazione segue quella delle altre pagine. Un errore del backend viene segnalato, non sostituito da dati dimostrativi.

## Pubblicazione su Vercel con Supabase

Sito di produzione: **https://magazzino-erp.vercel.app**. Il computer locale non deve restare acceso. Usa questo stesso indirizzo HTTPS da PC e telefono, e accedi con l'amministratore Supabase esistente.

Il progetto Vercel `magazzino-erp` usa Node.js **22.x**. La [configurazione di build](vercel.json) genera prima il client Prisma e poi esegue la build Next.js. Non applica migrazioni, non esegue seed e non trasferisce il database SQLite. La [lista dei file ammessi](.vercelignore) esclude file delle variabili d'ambiente, database/backup, SQL esportato, cartelle di test e client Prisma generato.

Le variabili **Production** configurate nel progetto sono:

| Variabile | Valore/scopo |
| --- | --- |
| `ERP_BACKEND` | `supabase`, obbligatorio su Vercel |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proprio progetto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sola chiave pubblicabile, mai una chiave privilegiata |
| `DATABASE_URL` | `file:/tmp/erp-unused.db`, segnaposto per la generazione del client Prisma; non è il database del negozio |

Articoli, sessioni Auth e movimenti in produzione utilizzano Supabase tramite SDK/RPC, non quel file temporaneo. L'app rifiuta l'avvio su Vercel se `ERP_BACKEND` non è esplicitamente `supabase`: il filesystem serverless non è uno storage persistente. Le variabili `NEXT_PUBLIC_` sono pubbliche per definizione; RLS e controlli amministratore restano obbligatori. Non caricare password, service-role key, token Vercel o l'intero contenuto dei file delle variabili d'ambiente.

La pubblicazione è tramite CLI, senza collegamento GitHub automatico. Per pubblicare un aggiornamento dalla cartella già collegata:

```powershell
npm run lint
npm run typecheck
npm test
npx vercel@latest deploy --prod --yes
```

Procedi solo se il comando precedente riesce; se necessario, autentica prima la CLI con `npx vercel@latest login`. Non usare `vercel env pull` per sovrascrivere la configurazione locale senza verificarla. Le variabili cloud sono configurate per **Production**, non per Preview; configura e verifica un ambiente separato prima di usare anteprime con dati del negozio.

Il deployment non attiva piani o componenti aggiuntivi a pagamento. Controlla idoneità, condizioni d'uso e limiti del piano Vercel per l'impiego aziendale. Il servizio Supabase e le sue quote restano separati. La verifica pubblica del sito non sostituisce la prova di login con il proprio account e della fotocamera fisica sul telefono.

## Avvio di produzione locale

Con database inizializzato e amministratore configurato:

```powershell
npm run db:generate
npm run build
npm run start
```

Apri http://127.0.0.1:3000. Per una porta diversa:

```powershell
npm run dev -- --port 3001
# oppure
npm run start -- --port 3001
```

I server si collegano a **127.0.0.1**, non a tutte le interfacce di rete. L'app è pensata per l'uso locale: non pubblicarla su Internet senza configurare HTTPS, gestione operativa, backup e protezioni adeguate. In produzione il cookie di sessione è anche Secure; il funzionamento sul loopback è verificato con Chromium. Un browser che rifiuta cookie Secure su HTTP locale richiede HTTPS locale oppure l'avvio di sviluppo.

## Verifiche

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Test browser anche sulla build di produzione:

```powershell
$env:E2E_PRODUCTION = '1'
npm run test:e2e
Remove-Item Env:\E2E_PRODUCTION
```

- **15 test** di dominio/autenticazione: precisione, soglie, valore, seed ripetibile, unicità, rollback, scarichi concorrenti su due connessioni, rettifiche, archiviazione, protezione delle Server Actions, scadenza/revoca sessioni e blocco login.
- **8 test aggiuntivi** per backend cloud, per un totale di **23 test**. Le verifiche PostgreSQL locali non sostituiscono la verifica finale sul progetto Supabase.
- **4 test statistiche**, per un totale di **27 test**: aggregazione giornaliera nel fuso italiano, cambio d'ora, precisione dei valori per categoria, stati esclusivi e magazzino vuoto.
- **8 verifiche aggiuntive barcode/scanner**, per un totale di **35 test**: validazione CSV e zeri iniziali, unicità anche archiviati e rollback di carichi/rettifiche, proprietà/token/scadenza/revoca, limiti esatti di sessioni e coda, retry idempotenti, importazione cloud, esportazione compatibile con vecchi backup senza credenziali o token.
- **2 test di configurazione deployment**: SQLite rimane il default locale, mentre su Vercel è richiesto esplicitamente Supabase.
- **3 verifiche aggiuntive per scanner senza login**, per un totale di **40 test**: invio anonimo con QR valido, token errato, scadenza/revoca/cambio amministratore, limiti e retry, impossibilità di leggere la coda o modificare l'inventario e durata dei nuovi QR verificata a 30 minuti su entrambi i backend.
- **4 test browser** con diversi flussi: CRUD, filtri combinati, stock insufficiente, toast, rettifica, storico archiviati, campanella, carico precompilato, sincronizzazione fra schede, grafici/periodi delle statistiche, mobile, temi e logout; inoltre PC e telefono in contesti separati con QR senza login, catalogo ancora protetto sul telefono, CSV, fotocamera negata e fallback manuale, lettura EAN da video sintetico e arresto tracce, conferma carico, riconoscimento successivo dei dati inseriti a mano e revoca. La fotocamera fisica e il deployment HTTPS richiedono comunque una prova sul dispositivo reale.
- I test browser inizializzano autonomamente un database SQLite temporaneo con credenziali casuali e avviano il server sulla porta **3107**. Se la porta è occupata, non riutilizzano né terminano il servizio esistente.
- Il runner arresta il proprio server prima di eliminare il database temporaneo, anche su Windows. `test-results` contiene screenshot e tracce diagnostiche, esclusi dal controllo versione.

Le dipendenze sono fissate dal lockfile. L'override di Effect 3.22.6 per `@prisma/config` applica una patch compatibile contro un advisory nella versione transitiva di Prisma; `npm audit` verificato senza vulnerabilità note.

## Backup

Arresta il server con **Ctrl+C** prima di copiare `dev.db`, così SQLite chiude correttamente le connessioni. Conserva il backup in una posizione protetta: contiene catalogo, storico e hash delle credenziali/sessioni.

Per ripristinare, arresta il server e sostituisci il file con il backup desiderato; applica poi eventuali migrazioni con `npm run db:migrate`. Non sovrascrivere un database aperto e non usare il seed come sostituto di un backup.

## Struttura

- [Schema Prisma](prisma/schema.prisma) e [seed](prisma/seed.ts).
- [Server Actions](src/app/actions) per tutte le mutazioni.
- [Dominio magazzino](src/lib/inventory.ts), [validazione](src/lib/validation.ts), [autenticazione](src/lib/auth.ts).
- [Pagine ERP](src/app/(erp)) e [componenti UI](src/components).
- [Test](tests) con SQLite isolato e Playwright.
