You have to create a `.env` file with these variables:
- `DB_STRING`
- `SECRET`
- `ADMIN_USERNAME`
- `ADMIN_PASSWORD`
- `ipAddress` (case-sensitive)
- `port`
- `SESSION_COOKIE_SECURE` (`true` when serving through HTTPS; otherwise `false`)

Node.js version required is v14.17.6.

## HTTPS preko Caddy-ja (Ubuntu + PM2)

Ova konfiguracija pretpostavlja da Caddy i aplikacija rade na istom serveru,
bez Docker-a. Caddy prima javne zahteve na portovima 80/443, a Node radi lokalno.

1. Registruj domen ili poddomen i podesi DNS A zapis na javnu IPv4 adresu
   servera. AAAA zapis dodaj samo ako server ima ispravno podesenu javnu IPv6
   adresu. Sacekaj da DNS pokazuje na server.
2. Instaliraj Caddy prema zvanicnom Ubuntu/Debian uputstvu:
   https://caddyserver.com/docs/install#debian-ubuntu-raspbian
3. U firewall-u servera i kod hosting provajdera omoguci dolazni TCP saobracaj
   na portovima 80 i 443. Pre ukljucivanja firewall-a sacuvaj pristup SSH-u.
   Proveri da drugi web server ne zauzima portove 80/443.
4. U postojecem `.env` fajlu aplikacije postavi (ostale vrednosti sacuvaj):

   ```dotenv
   ipAddress=127.0.0.1
   port=3000
   SESSION_COOKIE_SECURE=true
   ```

   Ako aplikacija koristi drugi port, koristi isti i u Caddy konfiguraciji.
   PM2 promenljive imaju prednost nad `.env` vrednostima: ako su ove vrednosti
   zadate u PM2 ecosystem fajlu, izmeni ih i tamo i restartuj sa `--update-env`.

5. U `/etc/caddy/Caddyfile` dodaj sledeci blok, sa svojim domenom i portom.
   Sacuvaj postojece blokove za druge sajtove, ako ih ima:

   ```caddyfile
   kurir.tvoj-domen.rs {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   Projektni `Caddyfile` je alternativni sablon sa promenljivama `APP_DOMAIN`
   i `APP_UPSTREAM`. Caddy systemd servis ne cita aplikacijski `.env`;
   za standardnu instalaciju koristi gornji blok sa konkretnim domenom.

6. Proveri konfiguraciju, restartuj aplikaciju i ucitaj Caddy konfiguraciju:

   ```sh
   sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   pm2 restart IME_APLIKACIJE --update-env
   sudo systemctl enable --now caddy
   sudo systemctl reload caddy
   ```

   `IME_APLIKACIJE` zameni nazivom iz `pm2 list`. Pre restarta postavi i
   validiraj Caddy konfiguraciju: secure cookie zahteva HTTPS za prijavu.

7. Proveri lokalni backend i javni HTTPS (zameni domen):

   ```sh
   curl -I http://127.0.0.1:3000/user/login
   curl -I http://kurir.tvoj-domen.rs/user/login
   curl -I https://kurir.tvoj-domen.rs/user/login
   sudo journalctl -u caddy -n 100 --no-pager
   ```

   HTTP treba da preusmeri na HTTPS. Otvori HTTPS adresu u browser-u i proveri
   prijavu, unos paketa i PDF. Caddy automatski pribavlja i obnavlja sertifikat.
   Node port vise ne treba da bude javno dostupan.

Dok nemas domen, mozes nastaviti da koristis postojeci HTTP pristup sa
`SESSION_COOKIE_SECURE=false` i trenutnom `ipAddress` vrednoscu. Gornje
produkcijske promene u `.env` primeni tek pri prelasku na HTTPS.

## API za unos paketa

Administrator otvara `/user/register` (tabela korisnika sa poštarinama).
Za klijenta bira **Generiši API ključ**, kopira jednokratno prikazani ključ i
prosleđuje ga klijentu bezbednim kanalom. **Opozovi ključ** odmah ukida pristup.
Pri zameni prvo izdaj novi ključ, prebaci integraciju, zatim opozovi stari.
U bazi se čuva SHA-256 hash nasumičnog 256-bitnog ključa, ne njegov original.
Ključ koristi isključivo iz klijentovog backend-a preko HTTPS-a.

```sh
curl https://kurir.tvoj-domen.rs/api/v1/paketi \
  -H "Authorization: Bearer $KURIR_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"externalId":"POR-123","grad":"BG","adresa":"Primer 12","telefon":"0611234567","cena":3500,"napomena":"Pozvati pre dostave"}'
```

Jedan zahtev kreira jedan paket. `grad` je `BG` ili `NS`, `cena` nenegativan
broj bez poštarine, `telefon` tekst, `napomena` opciona. `externalId` je obavezan
neprazan tekst (do 200 znakova) i mora biti jedinstven po klijentu, kroz sve
njegove ključeve. Klijenta, poštarinu i datum određuje server.

- `201`: nov paket, npr. `{"id":"...","externalId":"POR-123","status":"kreiran","ptt":300}`.
- `200`: identičan ponovljeni zahtev, originalni odgovor, bez duplog unosa.
- `400`: neispravni podaci / JSON; `401`: nevažeći ili opozvan ključ.
- `403`: ista vremenska zabrana kao za formu, radnim danima 11:15–14:00.
- `409 EXTERNAL_ID_CONFLICT`: isti externalId, drugačiji podaci.
- `409 REQUEST_PENDING`: zahtev je u toku ili je prethodni upis prekinut;
  ponoviti kasnije sa istim externalId. Ako ostane zaglavljen, administrator
  proverava `ApiUnos` i paket prema `paketId` pre daljeg postupanja.
- `413`: telo veće od 16 KiB; `415`: pogrešan Content-Type.
- `422`: klijentu nije podešena poštarina za grad.
- `429`: limit; sačekati prema `Retry-After` zaglavlju.

Forma i API dele validaciju i kreiranje paketa. Vremenska zabrana koristi isti
postojeći middleware i vremensku zonu Node procesa; za srpsko lokalno vreme
podesi `TZ=Europe/Belgrade` u okruženju aplikacije.

Evidencija `ApiUnos` ostaje i nakon dnevnog brisanja paketa u 13h. Replay
vraća originalni rezultat prihvatanja, ne potvrdu da paket i dalje postoji.
Ovu kolekciju nemoj brisati zajedno sa paketima. TTL indeks automatski briše
zapise 14 dana od `createdAt` (1.209.600 sekundi); ponovljeni zahtevi ne
produžavaju rok. Brisanje radi u pozadini, pa nije trenutno po isteku roka.
Zaštita od duplikata nakon brisanja evidencije više nije garantovana;
klijent i dalje treba da koristi novi externalId za svaku novu porudžbinu.
Na pokretanju aplikacija čeka kreiranje jedinstvenih indeksa za API ključeve,
evidenciju zahteva i pakete. Potrebne su MongoDB dozvole za kreiranje indeksa.
API limit od 60 zahteva po kalendarskom minutu po korisniku koristi atomsku
MongoDB evidenciju sa TTL indeksom; deli se između svih Node/PM2 procesa.

### Caddy IP limit

Projektni `Caddyfile` sada koristi dodatni modul
[github.com/mholt/caddy-ratelimit](https://github.com/mholt/caddy-ratelimit).
Standardni Caddy neće prihvatiti `rate_limit` direktivu. Uz instaliran Go i
`xcaddy`, napravi prilagođeni binarni fajl:

```sh
xcaddy build --with github.com/mholt/caddy-ratelimit
./caddy list-modules
./caddy validate --config Caddyfile --adapter caddyfile
```

Pre validacije postavi `APP_DOMAIN` i po potrebi `APP_UPSTREAM` u shell-u.
Za produkciju koristi proverenu, fiksiranu verziju modula. Instaliraj dobijeni
binarni fajl kao Caddy koji systemd servis zaista koristi, sačuvaj postojeće
sajtove i prenesi API blok iz projektnog Caddyfile-a u `/etc/caddy/Caddyfile`.
Validiraj tom istom verzijom Caddy-ja, pa ponovo pokreni servis ako menjaš
binarni fajl. Raniji jednostavni primer u ovom README-u omogućava HTTPS,
ali nema API IP limit.

Limit je 300 zahteva u kliznom prozoru od jednog minuta po stvarnoj IP adresi,
samo za `/api/*`, pre provere ključa u aplikaciji. Node mora slušati na
`127.0.0.1`. Caddyfile veruje CF-Connecting-IP zaglavlju samo kada zahtev dolazi sa
navedenih Cloudflare mreža i koristi `{client_ip}` za limit. Ova konfiguracija
pretpostavlja jednu javnu Caddy instancu.

### Provere

```sh
npm test
```

Test skripta zahteva Node 18+ zbog ugrađenog `fetch` i koristi privremeni lokalni
HTTP server i simulirane MongoDB modele. Ne učitava `.env`, ne povezuje se sa
produkcijskom bazom i ne pokreće zakazano brisanje. Proverava validaciju,
serversku poštarinu, vremensku zabranu forme/API-ja, ponovljene zahteve,
konflikte, limit i odbijanje nevažećeg ključa. Pre produkcije proveri stvarnu
MongoDB bazu, admin dashboard i Caddy na probnom okruženju.

## Izbor adresnice po klijentu

Format se čuva na korisniku u polju `adresnicaFormat`. Novi korisnici dobijaju
`pdf1`. Administrator menja format na `/user/register`, kroz **Izmeni korisnika**
i padajući meni **Format adresnice**. Izbor se prikazuje samo za ulogu klijenta.
Klijentovo dugme za PDF i provera direktnih PDF ruta koriste ovo podešavanje.

- PDF 1: 6 po strani — cena i poštarina odvojeno.
- PDF 2: 6 po strani — samo ukupna cena.
- PDF 3: 4 po strani — samo ukupna cena (raniji PDF 4).
- PDF 4: 4 po strani — cena i poštarina odvojeno (raniji PDF 5).

Raniji posebni PDF 3 je uklonjen. Pri prvom pokretanju nova migracija popunjava
samo korisnike bez polja `adresnicaFormat`:
`PDF4_CLIENTS` prelazi na PDF 3, `PDF5_CLIENTS` na PDF 4, a `SPECIAL_CLIENTS`
ostaje PDF 2. Ostali dobijaju PDF 1. Stare env promenljive zadrži pri prvom
pokretanju radi prenosa; nakon migracije izbor se menja kroz dashboard.
Ponovno pokretanje ne prepisuje sačuvane izbore. Ranije PDF linkove zameni
linkom iz aplikacije jer su brojevi formata promenjeni, a ruta PDF 5 uklonjena.


## Cloudflare proxy ispred Caddy-ja

Projektni Caddyfile je prilagođen narandžastom oblaku (Proxied).
Podrazumevani domen je `testapp.gripe`; `APP_DOMAIN` ga može zameniti.
Cloudflare SSL/TLS režim postavi na **Full (strict)**. Caddy mora imati važeći
sertifikat za domen. Node ostaje `127.0.0.1:3000` i
`SESSION_COOKIE_SECURE=true`.

`trusted_proxies static` navodi samo zvanične Cloudflare IPv4 i IPv6 mreže.
`client_ip_headers CF-Connecting-IP` koristi Cloudflare podatak o posetiocu
samo za te proxy-je. Nepoverljivi direktni zahtevi koriste adresu pošiljaoca,
pa proizvoljno CF-Connecting-IP zaglavlje ne menja njihov rate-limit ključ.
Lista mreža je statička; proveri je pri održavanju na:
https://www.cloudflare.com/ips-v4 i https://www.cloudflare.com/ips-v6.
U Cloudflare-u ostavi opciju Pseudo IPv4 isključenu da zadržiš izvornu IP adresu.

Na server prenesi ovaj Caddyfile uz očuvanje drugih sajtova i objedinjavanje
postojećeg globalnog bloka (sme postojati samo jedan). Caddy servis ne čita
aplikacijski `.env`. Koristi isti upstream port kao aplikacija. Zatim:

```sh
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

Potreban je Caddy sa modulom `github.com/mholt/caddy-ratelimit` i podrškom za
`trusted_proxies` i `{client_ip}`. Nemoj učitavati konfiguraciju ako validacija
ne prođe. Ne uključuj Cache Everything za aplikaciju, API i adresnice.
Ovo podešava poverenje u proxy zaglavlja; samo po sebi ne zatvara direktan
pristup javnim portovima servera.

## Uvoz paketa iz Excel-a

Na klijentskoj stranici `/paket` nalazi se **Uvoz paketa iz Excel-a** i link za
preuzimanje šablona. Prihvataju se `.xlsx` i `.xls`, do 1 MB, najviše 500 redova ispod
zaglavlja. Čita se prvi radni list; prazni redovi se preskaču.

Kolone redom: **Grad, Cena, Adresa - ime i prezime, Telefon, Napomena**.
Prvi red sadrži ova zaglavlja. Prve četiri kolone su obavezne, napomena nije.
Grad je BG ili NS. Cena može biti i negativna, kao pri ručnom unosu. API i dalje odbija
negativnu cenu. Telefon mora biti tekst da se
sačuva početna nula; u šablonu je kolona već formatirana kao Text. Ako je
Excel ranije uklonio početnu nulu, ponovno unesite broj kao tekst.
Formule, datumi i linkovi nisu prihvaćeni kao vrednosti polja.

Fajl se prvo proverava. Ako ima grešaka, prikazuju se redovi i razlozi i ništa
se ne upisuje. Nakon uspešnog pregleda korisnik bira **Potvrdi uvoz**.
Poštarinu i vlasništvo određuje server. I provera i potvrda poštuju istu
vremensku zabranu kao forma. Upload i potvrda imaju CSRF proveru.

Pregled se čuva u `ExcelImport` do 24h, sa TTL indeksom. Nakon potvrde lični
podaci se uklanjaju iz evidencije uvoza i ostaju samo u paketima. Ponovljena
potvrda istog pregleda vraća postojeći rezultat bez novih paketa. Ponovno
slanje istog fajla kao novog pregleda nije deduplikovano.

Upis paketa i završetak uvoza izvršavaju se u jednoj MongoDB transakciji.
Potreban je replica set (MongoDB Atlas ga podržava); samostalna lokalna
MongoDB instanca bez replica set-a ne podržava potvrdu uvoza. Nove pakete
prepoznaje polje `izvor: excel`. Postojeći API i forma koriste isti servis.

Za `.xls` uvoz koristi se SheetJS 0.20.3 iz zvanične distribucije, sačuvan
u `vendor/xlsx-0.20.3.tgz`. Taj fajl mora biti prenet kroz Git zajedno sa
package.json i package-lock.json; zatim na serveru pokreni `npm ci`.

## Ograničenje prijave i provera vlasništva

Prijava ima odvojene brojače za nalog (5 neuspešnih pokušaja) i IP adresu
(30 neuspešnih pokušaja), u fiksnim vremenskim intervalima od 15 minuta.
Nakon potrošenog limita server vraća status 429, `Retry-After` i poruku na
stranici za prijavu. Isti odgovor za pogrešnu šifru i nepostojeći nalog
sprečava otkrivanje naloga kroz tekst greške. Uspešna prijava ne troši limit;
raniji neuspešni pokušaji ostaju do kraja intervala. Zahtevi koji su u toku
privremeno rezervišu mesto da paralelne prijave ne zaobiđu limit.
Brojači su u MongoDB kolekciji LoginAttempt, sa TTL indeksom, zajednički svim
PM2 procesima. Vrednosti naloga i IP-a u ključevima brojača su hashovane.

Za ispravnu IP adresu u Express-u prenesi ažurirani Caddyfile na server:
oba `reverse_proxy` bloka postavljaju `X-Forwarded-For` na Caddy `{client_ip}`.
Caddy i dalje prihvata `CF-Connecting-IP` samo od poznatih Cloudflare mreža,
a Express veruje samo loopback proxy-ju. Node mora ostati na `127.0.0.1`.
Bez ovog Caddy ažuriranja Express može videti Cloudflare IP umesto posetioca.

Pojedinačno brisanje, grupno brisanje i izmena proveravaju vlasništvo:
klijent pristupa samo svojim paketima, administrator svim. Za stare pakete
bez klijentId koristi se korisničko ime, samo ako klijentId ne postoji.

Uklonjeni su ispisi celih korisnika i sesija. Osnovni HTTP log prikazuje metod,
putanju bez query stringa, status i trajanje. Evidencija uspešne prijave i
kreiranja naloga sadrži samo ID korisnika i ulogu; ne sadrži šifru, hash, salt,
session cookie niti API ključ.

## CSRF zaštita formi i brisanje paketa

Sve izmene preko `/user` i `/paket` zahtevaju zajednički nasumičan CSRF token
vezan za sesiju. Standardne forme ga šalju kao skriveno `csrfToken` polje,
a JavaScript zahtevi kroz `X-CSRF-Token`. Nedostajući ili nevažeći token daje
403 i ne izvršava radnju. Posle puštanja ove izmene osveži već otvorene
stranice da preuzmu novi token. API `/api/v1` sa Bearer ključem je odvojen i
ne zahteva ovaj session token.

Odjava koristi POST `/user/logout`, uništava sesiju i uklanja session cookie.
Generisanje API ključa dodatno ima jednokratni nonce da ponovno slanje forme
ne izda novi ključ; to ne poništava CSRF token ostalih otvorenih stranica.

Dugme i GET ruta `/paket/deleteall` su uklonjeni. Za ručno brisanje koristi
izbor pošiljaka i **Obriši označene**. Skripta `scripts/deleteAllPakets.js`
ostaje učitana pri pokretanju aplikacije i direktno poziva `Paket.deleteMany({})`
radnim danima u 13:00, prema vremenskoj zoni servera. Nije zavisna od HTTP
ruta, sesije, dugmeta niti CSRF tokena. Ne briše API evidenciju i evidenciju
Excel uvoza. Proverena je simuliranim izvršavanjem zakazanog callback-a bez
brisanja stvarne baze.
