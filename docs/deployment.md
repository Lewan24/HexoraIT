# Wdrożenie i utrzymanie HexoraIT

## Lokalna instancja z włączonym modułem audytu

Na Windows uruchom z katalogu repozytorium `pwsh -File tools/start-audit-local.ps1`. Otwórz `http://127.0.0.1:8080` i zaloguj się danymi z pliku `.artifacts/hexorait-audit-local.env`. Plik jest ignorowany przez Git i zawiera losowo wygenerowane sekrety lokalnej instancji. Parametr `-Port` pozwala wybrać inny wolny port.

Stos buduje API oraz frontend z bieżących źródeł i tworzy osobny PostgreSQL oraz ulotny Redis. Pliki audytowe i publiczny portal są aktywne. Publikowany port nasłuchuje tylko na interfejsie lokalnym. Uruchomienie skryptu ponownie wykorzystuje utworzone wolumeny. Ten wariant służy do sprawdzania funkcji i ma odrębną konfigurację od wdrożenia produkcyjnego.

Instrukcja [uruchomienia bezpośrednio ze źródeł](../README.md#uruchomienie-lokalne) jest w README projektu. Poniższe polecenia wykonuj z katalogu głównego repozytorium.

### Moduł audytu w trybie deweloperskim

Przed `dotnet run` ustaw w tym samym terminalu `AuditRepository__Redis` (adres lokalnego Redis bez RDB i AOF) i `AuditRepository__SessionKey` (32 losowe bajty zapisane w Base64). Ustaw `AuditSharing__Enabled=true`, aby umożliwić tworzenie linków. Zmienne Compose z prefiksem `HEXORAIT_` są mapowane w kontenerze. Przy starcie bez kontenera API odczytuje powyższe nazwy bezpośrednio.

Vite domyślnie łączy się z `https://localhost:7121/api`. Uruchom API z profilem `https` lub adresem HTTPS z README. Jeśli zmienisz adres frontendu, wpisz jego dokładny origin w konfiguracji `AppSettings__AllowOrigins`. Link skopiowany z frontendu uruchomionego na adresie lokalnym działa na komputerze, który go uruchamia. Link dla zewnętrznego odbiorcy wymaga frontendu pod adresem dostępnym dla odbiorcy.

## Produkcja w Portainerze

Użyj [`compose-production.yml`](../compose-production.yml) w środowisku **Docker Standalone**. Jeden stack uruchamia PostgreSQL, Adminera, ulotny Redis, API i frontend. Plik zawiera ustawienia kontenerów i sam tworzy sieci oraz wolumeny. Portainer pobiera gotowe obrazy, a istniejący Nginx Proxy Manager obsługuje domenę i HTTPS.

1. Skieruj publiczną domenę na istniejące proxy. Ustal prywatny adres hosta Docker, pod którym proxy osiąga frontend, oraz dokładny adres źródłowy proxy widoczny w logach frontendu. Stack publikuje port HTTP frontendu pod wskazanym adresem. Porty 80 i 443 pozostają do dyspozycji proxy.
2. Stack domyślnie pobiera `lewan24/hexorait-api:latest` i `lewan24/hexorait-web:latest`. Upewnij się, że oba tagi wskazują obrazy z właściwej wersji źródeł. Jeśli potrzebujesz osobnego wydania dla hosta Linux x86-64, poniższy przykład publikuje oba obrazy pod jednym tagiem. Użyj rejestru i konta, do których masz prawo publikacji. Dla hosta ARM64 podstaw `linux/arm64` lub zbuduj oba warianty platformy.

   ```powershell
   $release = 'audit-stack-20261212'
   $apiImage = "lewan24/hexorait-api:$release"
   $webImage = "lewan24/hexorait-web:$release"
   docker buildx build --platform linux/amd64 --push -t $apiImage HexoraITApi/HexoraIT.Api
   docker buildx build --platform linux/amd64 --push -t $webImage HexoraITWeb
   ```

3. Na swoim komputerze wygeneruj plik startowy dla **nowej instalacji**.

   ```powershell
   pwsh -File tools/New-ProductionCompose.ps1 -Domain it.example.com -AdminEmail admin@example.com `
     -FrontendBindIp 192.168.1.20 -ProxyIp 192.168.1.10
   ```

   Skrypt zapisuje `.artifacts/compose-production.ready.yml` z nowymi sekretami w treści YAML. Aby użyć własnego wydania z poprzedniego kroku, dodaj `-ApiImage $apiImage -WebImage $webImage`. `-FrontendPort` pozwala zmienić domyślny port 8080. Możesz również ręcznie podstawić wartości `CHANGE_ME_` w kopii szablonu. Użyj losowego hasła PostgreSQL i Redis, losowego klucza JWT oraz 32 losowych bajtów w Base64 dla sesji audytu. Wpisz to samo hasło PostgreSQL w usłudze bazy i w połączeniu API oraz to samo hasło Redis w obu usługach. Zachowaj gotowy YAML w miejscu dostępnym tylko dla administratorów.
4. W Portainerze wybierz **Stacks → Add stack → Web editor**, wklej treść gotowego pliku i wdroż stack. Wszystkie wartości aplikacji przyjmuje bezpośrednio YAML. Przy prywatnym rejestrze środowisko Portainera potrzebuje dostępu do pobrania obrazów.
5. Skonfiguruj [proxy według README](../README.md#reverse-proxy-dla-hexorait). Otwórz adres HTTPS, zaloguj się adresem i hasłem początkowym z sekcji API, zmień hasło konta i wyczyść `AppSettings__InitialAdminPassword` w edytorze stacka. Do potwierdzeń e-mail, resetu hasła i powiadomień skonfiguruj SMTP w panelu administracyjnym.

Adminer nasłuchuje na `127.0.0.1:8082` hosta Docker. Aby użyć go z drugiego komputera, otwórz tunel `ssh -L 8082:127.0.0.1:8082 użytkownik@host-docker` i wejdź na `http://127.0.0.1:8082`. Nazwa serwera PostgreSQL w Adminerze to `db`. Porty PostgreSQL i Redis nie są publikowane przez produkcyjny stack. Redis jest w wewnętrznej sieci jednego hosta, wymaga hasła i używa pamięci ulotnej. Jeśli zastąpisz go usługą na innym hoście, użyj prywatnej sieci i TLS.

API ufa dwóm dokładnym adresom. `ReverseProxy__KnownProxies__0` to adres Nginx w kontenerze frontend, a `ReverseProxy__KnownProxies__1` to adres istniejącego proxy widoczny w logu frontendu. Ogranicz dostęp do portu frontendu do samego proxy. W razie kolizji prywatnej podsieci Compose zmień `networks.app.ipam` i odpowiadający mu adres w `x-frontend-ip`.

### Przeniesienie istniejącej instalacji do Portainera

Przed wdrożeniem wykonaj spójną kopię bazy PostgreSQL, magazynu plików i całego zestawu kluczy Data Protection. Sprawdź rzeczywiste nazwy wolumenów w Dockerze. W sekcji `volumes` pliku produkcyjnego przypisz istniejące wolumeny lub odtworzone kopie za pomocą `external: true` i `name: fizyczna_nazwa_wolumenu`. Sama zmiana nazwy stacka tworzy wolumeny z innym prefiksem. Przy przeniesieniu istniejącego wolumenu PostgreSQL zatrzymaj poprzednią usługę bazy przed uruchomieniem nowej na tym wolumenie.

Zachowaj dotychczasowe hasło PostgreSQL i ustawienia JWT, jeśli bieżące logowania mają pozostać ważne. Jeśli korzystasz z istniejącego konta administratora, możesz pozostawić oba ustawienia bootstrapu puste. Zmiana `POSTGRES_PASSWORD` w YAML dotyczy inicjalizacji pustego wolumenu. Hasło istniejącego konta bazy zmieniaj po stronie PostgreSQL i zaktualizuj połączenie API. Redis nie jest częścią kopii zapasowej, a jego restart wymaga ponownego odblokowania repozytoriów i sesji publicznych.

## Docker Compose z oddzielnymi plikami

1. Wykonaj `cp .env.example .env`. Ustaw wartości z tabeli. Używaj własnych sekretów i przechowuj `.env` poza kontrolą wersji.

   | Zmienna | Wartość |
   | --- | --- |
   | `HEXORAIT_DB_PASSWORD` | Silne hasło PostgreSQL, wspólne dla bazy i konfiguracji połączenia API. |
   | `HEXORAIT_REDIS_PASSWORD` | Losowe hasło Redis. Użyj znaków alfanumerycznych, np. wartości z `openssl rand -hex 32`. |
   | `HEXORAIT_AUDIT_SESSION_KEY` | 32 losowe bajty w Base64, np. z `openssl rand -base64 32`. |
   | `HEXORAIT_AUDIT_SHARING_ENABLED` | Ustaw `true`, aby uruchomić portal odbiorcy. |
   | `HEXORAIT_JWT_SIGNING_KEY` | Losowy sekret o długości co najmniej 32 bajtów. Możesz go wygenerować poleceniem `openssl rand -hex 32`. |
   | `HEXORAIT_PUBLIC_ORIGIN` | Dokładny adres w przeglądarce bez końcowego ukośnika, np. `http://127.0.0.1:8080` w środowisku lokalnym. |
   | `HEXORAIT_FRONTEND_BIND_IP` | `127.0.0.1` dla środowiska lokalnego lub adres hosta osiągalny z serwera proxy. Zmień adres sieciowy z pliku przykładowego. |
   | `HEXORAIT_FRONTEND_PORT` | Port frontendu, domyślnie `8080`. |
   | `HEXORAIT_ADMIN_EMAIL` | Adres pierwszego administratora nowej bazy. |
   | `HEXORAIT_INITIAL_ADMIN_PASSWORD` | Jednorazowe hasło pierwszego administratora, co najmniej 15 znaków. |

2. Zbuduj i uruchom usługi w jednym projekcie Compose. W tym wariancie PostgreSQL i Adminer domyślnie wiążą porty tylko z interfejsem lokalnym, co pozwala używać PostgreSQL również z `dotnet run`. Redis pozostaje w sieci Compose. Po starcie API sprawdź logi migracji i otwórz adres ustawiony w `HEXORAIT_PUBLIC_ORIGIN`.

   ```bash
   docker compose -f docker-compose-app.yml -f docker-compose-dbs.yml up -d --build --wait

   docker compose -f docker-compose-app.yml -f docker-compose-dbs.yml logs -f api frontend
   ```

Po utworzeniu konta usuń jednorazowe hasło z `.env` i odtwórz kontener API z nową konfiguracją. Aby użyć opublikowanych obrazów, wykonaj `pull api frontend`, a następnie `up -d --no-build --wait`, z tym samym zestawem plików. Aby zatrzymać instalację z zachowaniem wolumenów, wykonaj `down` z tymi samymi plikami.

PostgreSQL zachowuje dane w wolumenie `postgres-data`. Zmiana `POSTGRES_PASSWORD` w Compose ustawia hasło przy inicjalizacji pustej bazy. W istniejącej bazie hasło zmienia się po stronie PostgreSQL i w konfiguracji API.

Przy zewnętrznym PostgreSQL ustaw `HEXORAIT_DB_CONNECTION`. Przy zewnętrznym Redis ustaw `HEXORAIT_AUDIT_REDIS`. W takim przypadku możesz uruchomić same `api frontend` z pliku aplikacji.

## Wdrożenie przez HTTPS

Skieruj domenę na reverse proxy obsługujący TLS i ustaw publiczny adres HTTPS w `HEXORAIT_PUBLIC_ORIGIN`. Proxy przekazuje całą domenę do portu frontendu. Nginx frontendu obsługuje `/api` i przekazuje je do prywatnego `api:8080`. Gdy proxy działa na innym hoście lub w kontenerze, ustaw adres nasłuchu frontendu osiągalny z tego proxy i ogranicz dostęp do portu zaporą.

Compose ufa adresowi frontendu. Dla dodatkowego proxy, np. Nginx Proxy Manager, ustaw `HEXORAIT_NPM_IP` na dokładny adres źródłowy proxy widziany przez Nginx frontendu. Przekazuj standardowe nagłówki `X-Forwarded-For` i `X-Forwarded-Proto`. Sprawdź w logach adres klienta, a w przeglądarce logowanie, pobieranie plików i działanie `/audyt`. Dla dużych plików dopasuj limity i czasy oczekiwania zewnętrznego proxy do konfiguracji Nginx frontendu i limitów odpowiednich endpointów.

## Aktualizacje i kopie zapasowe

- Twórz spójne kopie PostgreSQL, plików z wolumenu `hexorait-storage` oraz kluczy Data Protection z wolumenu `hexorait-dataprotectionkeys-storage`. Klucze są potrzebne do odszyfrowania danych sejfu. Okresowo sprawdzaj odtworzenie kopii.
- Przed aktualizacją wykonaj kopię, przetestuj migracje na osobnej bazie i wdrażaj zgodne obrazy API i frontendu. API uruchamia migracje EF Core przy starcie, więc używane konto bazy potrzebuje praw do zmian schematu. Sprawdź logowanie, uprawnienia i pobieranie plików po aktualizacji.
- Skonfiguruj trwały odbiór logów `HexoraIT.SecurityAudit` poza kontenerem. Aby korzystać z potwierdzania e-mail, resetu hasła i powiadomień, skonfiguruj SMTP w panelu administracyjnym oraz sprawdź publiczny adres aplikacji.
- Eksport ZIP przenosi wybrane dane organizacji. Do odtworzenia całej instalacji używaj kopii bazy, plików i kluczy. Projekty CyberAudit Studio zapisywane w przeglądarce zabezpieczaj osobnymi eksportami JSON.

### Migracja przestrzeni audytów

Migracja `AddOrganizationAuditWorkspace` dodaje metadane cyklu życia i odtwarza bieżący status oraz daty z istniejących aktualizacji. Zachowuje identyfikatory, historię i załączniki. Nowy widok pobiera je z zakładki „Pliki i dokumentacja”. Załączniki historyczne pozostają w PostgreSQL, więc nadal obowiązuje dotychczasowa ochrona kopii tej bazy.

Dawny endpoint aktualizacji audytu przyjmuje pola tekstowe. Nowe załączniki dodawaj przez szyfrowane repozytorium. Dotychczas zapisane materiały możesz skopiować do repozytorium po jego skonfigurowaniu. Kopiowanie pozostawia oryginalny wpis historyczny.

Przed aktualizacją przetestuj migrację na kopii i porównaj liczbę audytów, aktualizacji i załączników. Otwórz przykładowy wpis z archiwum oraz pobierz istniejący załącznik. Wycofanie zmiany schematu usuwałoby nowe metadane. W razie problemu wstrzymaj zapisy i wybierz naprawę do przodu albo przywrócenie skoordynowanej kopii sprzed aktualizacji.

Role niestandardowe mają osobne uprawnienie „Zamykanie i przywracanie audytów”. Nadaj je użytkownikom, którzy mają zamykać, archiwizować, anulować i ponownie edytować zamknięte audyty. Nadal muszą mieć prawo do zapisu audytu.

### Szyfrowane repozytoria audytów

Ustaw na wszystkich instancjach API `AuditRepository__Redis` i `AuditRepository__SessionKey`. Użyj dedykowanego Redis w prywatnej sieci, z uwierzytelnianiem. Dla połączeń między hostami użyj TLS. Wyłącz AOF, RDB i kopie tego serwera. Dostarcz 32 losowe bajty w Base64 jako klucz do zabezpieczania sesji. Zmiana klucza wymaga ponownego odblokowania. Używaj wspólnego PostgreSQL i wspólnego wolumenu obiektów na wszystkich instancjach.

W dostarczonym Compose parametry te pobierają wartości `HEXORAIT_AUDIT_REDIS` i `HEXORAIT_AUDIT_SESSION_KEY`. Globalny przełącznik `AuditSharing__Enabled` pobiera wartość `HEXORAIT_AUDIT_SHARING_ENABLED`. Pozostałe parametry API ustaw przez lokalne nadpisanie Compose.

Jeśli ekran plików zgłasza brak konfiguracji, sprawdź obecność obu wartości w środowisku **kontenera API**. Po ich ustawieniu odtwórz kontener API. Komunikat o połączeniu z magazynem sesji wskazuje na niedostępny Redis lub niepoprawne uwierzytelnienie. Tryb demonstracyjny używa pamięci przeglądarki. Do obsługi plików ustaw `HEXORAIT_APP_MODE=http` i użyj aktualnych obrazów API i frontendu.

#### Redis i klucz sesji w Portainerze

W **Stacks → Editor** edytuj poniższe wartości w istniejących usługach. W jednoplikowym `compose-production.yml` wpisy w `environment` zawierają wartości bezpośrednio. Zmienne dodane w formularzu Portainera mają znaczenie wtedy, gdy tekst Compose odwołuje się do nich przez `${...}`.

```yaml
services:
  api:
    environment:
      AuditRepository__Redis: 'audit-redis:6379,password=HASLO_REDIS'
      AuditRepository__SessionKey: 'TU_WSTAW_KLUCZ_BASE64'
      AuditSharing__Enabled: "true"
  audit-redis:
    environment:
      REDIS_PASSWORD: 'HASLO_REDIS'
```

W generowanym pliku polecenie serwisu Redis ustawia uwierzytelnianie z `REDIS_PASSWORD`. Zostaw tę samą wartość po stronie API. Użyj nazwy usługi w sieci Compose, np. `audit-redis` albo `redis`, jeśli tak nazwałeś własną usługę. `localhost` w konfiguracji API wskazuje sam kontener API. W tym samym kontenerze ustaw klucz sesji, generowany jednorazowo poleceniem `openssl rand -base64 32`. W PowerShell 7 użyj `[Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))`. Wynikiem jest Base64 o długości 44 znaków, zakończony `=`. Klucz sesji jest odrębny od hasła Redis, hasła audytu i klucza JWT. Zmiana klucza unieważnia bieżące sesje.

Po zapisie wybierz **Update the stack**, aby kontenery otrzymały nowe wartości. Sam restart uruchomi kontener z wcześniejszym środowiskiem. Przy diagnostyce otwórz konsolę **kontenera API** i sprawdź wartości bez wyświetlania sekretów.

```sh
test -n "$AuditRepository__Redis" && echo 'Redis: ustawiono' || echo 'Redis: brak'
key="${AuditRepository__SessionKey:-}"
if printf '%s' "$key" | grep -Eq '^[A-Za-z0-9+/]{43}=$'; then
    echo 'Klucz sesji: format Base64 dla 32 bajtów'
else
    echo 'Klucz sesji: brak lub nieprawidłowy format'
fi
```

W konsoli Redis polecenie `REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping` powinno zwrócić `PONG`. Jeśli API z poprawnym kluczem nadal zgłasza, że magazyn sesji jest niedostępny, sprawdź wspólną sieć obu usług, nazwę oraz zgodność hasła. W rozdzielonych plikach Compose odpowiadają za to `HEXORAIT_REDIS_PASSWORD` i `HEXORAIT_AUDIT_SESSION_KEY`. Otwórz **Pliki i dokumentacja** po odtworzeniu kontenerów i wybierz **Spróbuj ponownie**.

Domyślna ścieżka szyfrogramów to podkatalog `audit-objects` w magazynie plików. `AuditRepository__RootPath` może wskazywać oddzielny wolumen poza katalogiem publicznym. Uwzględnij ten wolumen i bazę w skoordynowanej kopii. Klucz sesyjny i Redis służą wyłącznie do odblokowań trwających w chwili awarii. Dane audytu wymagają hasła także po odtworzeniu kopii. Utrata hasła uniemożliwia odszyfrowanie.

| Zmienna | Wartość domyślna |
| --- | --- |
| `AuditRepository__IdleMinutes` | 15 minut nieaktywności |
| `AuditRepository__MaxMinutes` | 60 minut od odblokowania |
| `AuditRepository__KdfIterations` | 600 000 iteracji PBKDF2-HMAC-SHA-256 |
| `AuditRepository__MaxFileBytes` | 512 MiB na wersję |
| `AuditRepository__MaxRepositoryBytes` | 10 GiB na audyt, łącznie z poprzednimi wersjami |
| `AuditRepository__MaxItems` | 5000 plików i folderów w audycie |
| `AuditRepository__MaxVersionsPerFile` | 100 wersji na plik |
| `AuditRepository__ConcurrentTransfers` | 4 kosztowne transfery na instancję |
| `AuditRepository__ConcurrentExports` | 2 eksporty ZIP na instancję |
| `AuditRepository__AllowPlainZip` | Wyłączone |
| `AuditRepository__UnlockAttemptsPerWindow` | 8 prób sprawdzenia hasła audytu na użytkownika i audyt w 15 minut |

Przy włączonym repozytorium nowy audyt wymaga hasła przy tworzeniu. Starszy audyt wymaga inicjalizacji przed dodaniem materiału. Uprawnienie „Pliki audytu” jest odrębne od dostępu do historii audytu. Sprawdź na kopii lokalnej odblokowanie, rotację tokenu, przejście żądania między instancjami API, odmowę po wylogowaniu i brak jawnych plików w katalogach tymczasowych proxy oraz aplikacji. W razie użycia dodatkowego proxy wyłącz buforowanie treści żądań ścieżki repozytorium.

### Publiczne linki do audytów

Ustaw `AuditSharing__Enabled=true` po weryfikacji poprawności HTTPS i ForwardedHeaders. Portal `/share` oraz API `/api/audit-share` wymagają tego samego publicznego origin. Portal działa poza sesją aplikacji i używa osobnego tokena. Identyfikator linku trafia do fragmentu adresu. Frontend przekazuje go w treści żądania. Pozostaw logowanie treści i nagłówków autoryzacji wyłączone w proxy, aplikacji i telemetrii.

| Zmienna | Wartość domyślna |
| --- | --- |
| `AuditSharing__Enabled` | Wyłączone |
| `AuditSharing__SessionMinutes` | 15 minut |
| `AuditSharing__DefaultLifetimeDays` | 7 dni |
| `AuditSharing__MaximumLifetimeDays` | 90 dni |
| `AuditSharing__FailureLimit`, `AuditSharing__FailureWindowMinutes` | 3 nieudane próby w 15 minut |
| `AuditSharing__BlockMinutes`, `AuditSharing__PermanentAutomaticBlock` | Blokada 30 minut, blokada bezterminowa wyłączona |
| `AuditSharing__RequestsPerIpPerMinute`, `AuditSharing__RequestsPerLinkPerMinute`, `AuditSharing__GlobalRequestsPerMinute` | 30, 100 i 500 |
| `AuditSharing__ConcurrentAuthentications` | 4 kosztowne sprawdzenia hasła na instancję |
| `AuditSharing__RedirectHosts__0`, `AuditSharing__RedirectPaths__0` | Puste listy, odmowa z kodem 403 |

Przekierowania wymagają jawnej konfiguracji całej wewnętrznej ścieżki albo dokładnej domeny HTTPS. Żądania odbiorcy nie zawierają hasła ani tokena w adresie przekierowania. Domyślna blokada jest przypisana do linku i znormalizowanego IP. Za wspólnym NAT może objąć kilku odbiorców, również po umyślnych nieudanych próbach innej osoby. Uprawniony administrator może odblokować adres lub dostosować politykę instalacji.

Właściciel audytu potwierdza hasła konta i audytu podczas tworzenia linku. Link otrzymuje własny klucz, zaszyfrowane nazwy i opakowania DEK przypisane do konkretnych wersji. Nowsze wersje oraz pliki dodane później wymagają nowego udostępnienia. Odwołanie usuwa delegowany materiał i blokuje kolejne operacje. Odbiorcy zachowują wcześniej pobrane kopie.

### Dziennik aktywności i retencja

Domyślne okresy konfigurują `AuditJournal__ActivityDays` (365 dni), `AuditJournal__LinkDetailDays` (90 dni) oraz `AuditJournal__LinkStatisticsDays` (365 dni). Dziennik zapisuje identyfikatory i wynik operacji bez nazw materiałów, haseł i tokenów. Szczegóły linków zawierają IP oraz User-Agent, czyli dane techniczne połączenia. Unikalne adresy i eksport CSV obejmują okres, dla którego istnieją szczegóły. Starsze agregaty dzienne przechowują liczniki bez IP i User-Agent.

Po testowym odtworzeniu bazy otwórz historię audytu i sprawdź łańcuch zdarzeń. Niezależnie zachowany hash głowy pozwala porównać stan z wybranego momentu. Wbudowana weryfikacja sprawdza aktualny łańcuch względem kotwicy i głowy zapisanych w tej samej bazie. Obserwuj logi `HexoraIT.AuditJournal`, aby wykryć awarie dopisywania wpisów po obsłużeniu żądania.

### Klucze sejfu haseł

Data Protection rotuje klucze automatycznie. Zachowuj cały zestaw plików, także wygasłe klucze. Po zmianie kontenera, katalogu projektu Compose albo nazwy stosu sprawdź, czy API nadal używa tego samego fizycznego wolumenu i bazy. Polecenie poniżej pokazuje źródło i punkt montowania każdego wolumenu, bez wypisywania sekretów.

```bash
docker inspect hexoraitapi --format '{{range .Mounts}}{{println .Type .Name .Source .Destination}}{{end}}'
```

W repozytorium klucze są montowane do `/app/data-protection-keys`. Jeżeli montowanie wskazuje nowy wolumen, wykonaj kopię bazy i obu zestawów kluczy z tej samej instalacji. Przywróć brakujące pliki z poprzedniego zestawu do katalogu używanego przez API. Zachowaj pliki odwołania kluczy oraz klucze utworzone po zmianie obrazu, bo mogły już posłużyć do zapisu. Jeżeli pliki o tej samej nazwie różnią się zawartością, zachowaj obie kopie i ustal ich pochodzenie przed nadpisaniem. Sprawdź odczyt plików przez użytkownika kontenera i uruchom ponownie samo API. Zachowaj nazwę aplikacji Data Protection `HexoraITApi`. Jeśli poprzednie klucze były chronione certyfikatem, potrzebny jest również ten certyfikat z kluczem prywatnym. Przechowuj kopie kluczy z ograniczonym dostępem i unikaj `down -v` w stosie z danymi.

Jeśli zmieniasz nazwę projektu Compose, możesz przypiąć dotychczasowy wolumen w pliku nadpisującym. Ustaw `HEXORAIT_KEY_RING_VOLUME` na istniejącą nazwę z pola `Name` w `docker inspect`. Compose zgłosi błąd, jeśli wskazany wolumen nie istnieje.

```yaml
volumes:
  hexorait-dataprotectionkeys-storage:
    external: true
    name: ${HEXORAIT_KEY_RING_VOLUME:?Set the existing key volume name}
```

Przed aktualizacją przetestuj nowy obraz z kopią bazy oraz kopią całego zestawu kluczy. W uruchomionym kontenerze nowej wersji wykonaj kontrolę z tymi samymi zmiennymi środowiska, których używa API.

```bash
docker exec hexoraitapi dotnet /app/HexoraITApi.dll --check-data-protection
```

Polecenie podaje liczbę sprawdzonych i nieczytelnych zapisów sejfu oraz sekretów SMTP. Pomija migracje, zapisy w bazie i generowanie kluczy. Kod wyjścia 1 oznacza co najmniej jeden sekret, którego nie dało się odczytać. Porównaj liczbę sprawdzonych wpisów z oczekiwaną liczbą z kopii. Wynik z pustej bazy nie potwierdza możliwości odczytu danych produkcyjnych.

Jeżeli lista sejfu jest pusta, sprawdź odpowiedzi żądań organizacji w zakładce Network i upewnij się, że API używa właściwej bazy. Lista sejfu zawiera metadane. Klucze są potrzebne przy odczytaniu wartości po wybraniu „Pokaż hasło”.

## Ochrona adresów IP

Zaktualizuj jednocześnie obrazy API i frontendu. API stosuje migrację `IpAccessRules`. Nginx pyta API o zgodę na każde żądanie strony i plików statycznych, więc niedostępność API lub bazy może zatrzymać także frontend. Tryb demonstracyjny `mock` nie zapewnia tej ochrony.

1. Przed wystawieniem aplikacji ustaw `HEXORAIT_TRUSTED_IPS=192.0.2.10,2001:db8::10` w środowisku Compose, zastępując przykładowe adresy stałymi adresami administratorów. W Portainerze możesz też wpisać je bezpośrednio w `Security__TrustedIps` usługi API. Podawaj pojedyncze adresy bez CIDR. Błędna wartość blokuje start API.
2. Upewnij się, że publiczne proxy przekazuje rzeczywisty adres klienta, a dostęp do portu frontendu ma tylko proxy. W **Administracja → Inwentaryzacja IP** porównaj „Twój adres IP” z adresem wyjściowym klienta w dwóch różnych sieciach. Jeśli widać adres bramy, popraw `ReverseProxy__KnownProxies` i liczbę pośredników przed wystawieniem usługi. Wspólne IP oznacza wspólną blokadę. Samo dodanie IP do zaufanych nie nadaje uprawnień proxy ani dostępu do kont.
3. W tej samej zakładce dodawaj i usuwaj wyjątki, blokuj i odblokowuj adresy. Dodanie do zaufanych w panelu zastępuje blokadę. Wyjątki z Compose mają pierwszeństwo i są tylko do odczytu. Po zmianie konfiguracji odtwórz kontener API. W razie utraty dostępu dodaj własny adres do Compose. Usunięcie wyjątku z Compose przywraca wcześniej zapisaną regułę, jeśli nadal jest ważna.
4. Sprawdź z innego, niezaufanego adresu dostęp do strony i API. Pojedyncze żądanie np. `/.env`, `/api/.env` lub `/.git/config` powoduje odpowiedź 403 i trwałą blokadę. Po odblokowaniu następny skan może ponownie zablokować adres. Zgłoszenia przeglądarki i historyczne wpisy nie inicjują blokad. Licznik skanów obejmuje też słabsze sygnały serwerowe, które trafiają tylko do audytu.

Statystyki metod i ścieżek obejmują okres wskazany w [ustawieniach retencji](#retencja-audytu-bezpieczeństwa). Przy plikach i stronach status 204 oznacza zgodę API na obsługę przez Nginx. Dodatkowe zdarzenia konta i raporty klienta nie zwiększają liczby żądań. Reguły IP mają osobny okres ważności. Po włączeniu audytu stron monitoruj rozmiar tabeli `AuditEvents` i czas odpowiedzi.

### Odrzucanie połączeń przed HTTP na Linuksie

Aplikacja odrzuca zablokowane żądania HTTP natychmiast. Aby zablokować także zestawienie połączenia, uruchom [synchronizację nftables](../tools/ip-firewall.py) na publicznym hoście, który widzi źródłowy adres klienta. Poniższy wariant zakłada, że ten host uruchamia również kontenery API i PostgreSQL. Przy osobnym proxy lub CDN reguły muszą działać u tego pośrednika. Nie uruchamiaj synchronizacji na współdzielonym hoście bez uzgodnienia zakresu. Zapora obejmuje **wszystkie domeny i usługi** na wybranych portach TCP i UDP przed przekierowaniem Docker. Domyślne porty to 80 i 443.

Wymagane są Python 3, nftables, dostęp do Dockera i uprawnienia do zarządzania zaporą dla procesu synchronizującego. Kontenery aplikacji nie potrzebują dodatkowych uprawnień. Zastąp nazwy kontenerów wartościami z `docker ps`. Pierwsze polecenie tylko wyświetla reguły, drugie uruchamia proces ciągły. Dla innych portów dodaj np. `--ports 8080 8443`.

```bash
python3 tools/ip-firewall.py hexorait-api-1 hexorait-db-1
sudo python3 tools/ip-firewall.py hexorait-api-1 hexorait-db-1 --apply
```

W produkcji nadzoruj drugie polecenie np. przez systemd z automatycznym startem po Dockerze. Reguły odświeżają się co 5 sekund. Po restarcie hosta odtwarza je proces synchronizacji. Błąd odczytu pozostawia ostatni zestaw, a blokady czasowe wygasają także w jądrze. Pakiety zatrzymane przez zaporę nie trafiają do statystyk HTTP. Stan sprawdzisz przez `sudo nft list table inet hexorait`. Aby wyłączyć blokowanie sieciowe, zatrzymaj synchronizację i usuń wyłącznie dedykowaną tabelę poleceniem `sudo nft delete table inet hexorait`.

## Retencja audytu bezpieczeństwa

Po wdrożeniu obu obrazów API stosuje migrację `NotificationPoliciesAndRetention`. W **Administracja → Audyt bezpieczeństwa** lub **Inwentaryzacja IP** wybierz **Retencja**. Obie zakładki otwierają te same ustawienia.

| Pole | Znaczenie zera | Przykład |
| --- | --- | --- |
| Logi bezpieczeństwa | Przechowywanie bezterminowe | 90 dni do trwałego usunięcia wpisu |
| Historia adresów IP | Cały zachowany okres logów | 30 dni widocznych w zestawieniu i statystykach IP |

Do pierwszego zapisu panel korzysta z `Audit__RetentionDays` (domyślnie 0). Potem obowiązują wartości w bazie. Co 15 minut aplikacja usuwa starsze zdarzenia partiami. Skrócenie okresu logów może nieodwracalnie usunąć historię. Krótszy zakres inwentaryzacji jedynie ogranicza statystyki. Adres IP nadal występuje w zachowanym wpisie audytu. Aktywne blokady i wyjątki pozostają na liście także bez historii. Retencja nie dotyczy logów serwera, kopii zapasowych, aktywności organizacji ani dziennika CyberAudit.

## Powiadomienia e-mail

1. W **Administracja → Usługa poczty** zapisz konfigurację SMTP i użyj przycisku testowego. Reguły można skonfigurować przed włączeniem poczty.

   Dla Gmaila wpisz `smtp.gmail.com`, włącz TLS i wybierz port `587` (STARTTLS) lub `465` (TLS od początku połączenia). API wymusza TLS dla tego hosta i dla portu 465. Zapisz ustawienia przed testem. Jeśli połączenie na 587 jest zamykane na etapie `connect`, sprawdź port 465. Aplikacja nie ponawia wysyłki automatycznie na drugim porcie.

   Dla Gmaila podaj pełny adres e-mail i [hasło aplikacji Google](https://support.google.com/accounts/answer/185833?hl=pl). Panel pokazuje wymagany tryb szyfrowania w miejsce przełącznika TLS. Etap `authenticate` oznacza, że połączenie zostało już nawiązane. Kod `535` oznacza odrzucenie danych logowania. Brak kodu przy `SmtpProtocolException` nie pozwala potwierdzić przyczyny przerwania logowania.

   Przy błędzie `Name or service not known` sprawdź nazwę serwera SMTP zapisaną w panelu. W konsoli kontenera API uruchom `getent ahosts smtp.gmail.com`. Jeśli polecenie działa, ale nie zwraca adresów IP, porównaj wynik z hostem Dockera i sprawdź konfigurację DNS kontenera oraz dostęp do serwera DNS. Domena odbiorcy nie bierze udziału w nawiązywaniu tego połączenia.
2. W **Administracja → Powiadomienia** wybierz domyślnych odbiorców i wyprzedzenie od 1 do 365 dni (domyślnie 30). Administrator systemu może zmienić temat i treść osobno dla każdego zdarzenia. Wybierz **Edytuj szablon**, sprawdź podgląd na przykładowych danych, kliknij **Zastosuj**, a następnie **Zapisz**. Wpisz zwykły tekst i użyj dostępnych znaczników. Aplikacja automatycznie przygotuje wersję HTML i tekstową. Wpisane w edytorze znaczniki HTML zostaną wyświetlone dosłownie.
3. W **Ustawienia → Powiadomienia** każda reguła organizacji początkowo ma wartość **Nie skonfigurowano**. Obowiązuje wtedy bieżące ustawienie globalne. Właściciel lub administrator organizacji może wybrać odbiorców, wyłączyć pojedyncze zdarzenie lub ustawić własne wyprzedzenie. Ponowny wybór **Nie skonfigurowano** przywraca dziedziczenie tej reguły. Aby usunąć wszystkie lokalne ustawienia, również zapisane w starszych wersjach, kliknij **Przywróć ustawienia systemowe** i **Zapisz**.

| Zdarzenia | Domyślni odbiorcy |
| --- | --- |
| Zgłoszenie klienta | Wszyscy uprawnieni opiekunowie z kart wsparcia w organizacji. Przy braku takich osób właściciel i administratorzy organizacji |
| Niepodjęte zadania i incydenty klientów | Co 2 dni do uprawnionych opiekunów, a przy ich braku do właściciela i administratorów organizacji |
| Nowy incydent, zmiany członkostwa i przypisania roli, koniec licencji, umowy lub gwarancji | Właściciel i administratorzy organizacji |
| Edycja zgłoszenia, utworzenie zadania wewnętrznego lub projektu, zmiana statusu zadania lub incydentu, oznaczenie zasobu jako offline lub uszkodzonego | Do włączenia |
| Termin zadania, planu lub przeglądu opublikowanego artykułu | Do włączenia |
| Nieudane logowanie, blokada IP, podejrzane żądanie serwerowe, odrzucona autoryzacja archiwum | Aktywni administratorzy systemu. Organizacje nie mają dostępu do tych reguł ani do szablonów |

Każdy odbiorca dostaje osobną wiadomość. Konta nieaktywne, niepotwierdzone, zablokowane i klienckie są wykluczone. Przy rolach niestandardowych liczy się prawo odczytu konkretnego rekordu. Przypomnienia są sprawdzane co godzinę według czasu UTC. Powiadomienia o upływie terminu są jednorazowe dla danego terminu. W razie częściowej awarii SMTP kolejny przebieg może powtórzyć wysyłkę do części odbiorców.

W sekcji **Przypomnienia o zgłoszeniach klientów** wybierz odbiorców oddzielnie dla zadań i incydentów. Opcja **Wyłączone** wyłącza przypomnienia danego typu niezależnie od powiadomień o nowych zgłoszeniach. Wspólny odstęp wynosi od 1 do 365 dni. Czas jest liczony od utworzenia zgłoszenia, potem od ostatniego skutecznego przypomnienia. Dla incydentu liczy się data zgłoszenia, nawet jeśli samo zdarzenie wystąpiło wcześniej. Po wdrożeniu pierwszy przebieg obejmie też starsze oczekujące zgłoszenia. Po przerwie usługa wysyła jedno przypomnienie na zgłoszenie, bez nadrabiania poprzednich okresów.

Reguła `client_task_reminder` obejmuje nieprzypisane zadania w stanie początkowym, a `client_incident_reminder` otwarte incydenty. Rozpoczęcie pracy, w tym zapisanie zmian przez obsługę blokujące edycję klienta, trwale kończy przypomnienia. W szablonach `{subject}` oznacza tytuł zgłoszenia, a `{message}` zawiera jego tytuł, zgłaszającego, datę i czas oczekiwania.

Szablony są tekstowe. Dostępne zmienne to `{organization}`, `{subject}`, `{message}`, `{time}` (UTC), a dla alertów bezpieczeństwa również `{ip}` i `{account}`. Przy nieudanym logowaniu konto oznacza wpisany adres e-mail, także gdy takie konto nie istnieje. Hasło nie trafia do historii ani do wiadomości. Treść zgłoszeń, zdjęcia, klucze licencyjne i zawartość sejfu nie są dołączane.

Alerty bezpieczeństwa korzystają z kolejki w pamięci. Przez 5 minut jedna instancja API przyjmuje do wysyłki do 20 alertów każdego rodzaju, jeden na kombinację rodzaju, IP i konta. Dla automatycznej blokady wysyła jeden alert o blokadzie. Raporty przeglądarki nie inicjują wysyłki. Restart instancji lub awaria SMTP mogą przerwać dostarczanie. Historia audytu jest zapisywana przed dodaniem alertu do kolejki.
