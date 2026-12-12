# Wdrożenie i utrzymanie HexoraIT

## Lokalna instancja z włączonym modułem audytu

Na Windows uruchom z katalogu repozytorium `pwsh -File tools/start-audit-local.ps1`. Otwórz `http://127.0.0.1:8080` i zaloguj się danymi z pliku `.artifacts/hexorait-audit-local.env`. Plik jest ignorowany przez Git i zawiera losowo wygenerowane sekrety lokalnej instancji. Parametr `-Port` pozwala wybrać inny wolny port.

Stos buduje API oraz frontend z bieżących źródeł i tworzy osobny PostgreSQL oraz ulotny Redis. Pliki audytowe i publiczny portal są aktywne. Publikowany port nasłuchuje tylko na interfejsie lokalnym. Uruchomienie skryptu ponownie wykorzystuje utworzone wolumeny. Ten wariant służy do sprawdzania funkcji i ma odrębną konfigurację od wdrożenia produkcyjnego.

Instrukcja [uruchomienia bezpośrednio ze źródeł](../README.md#uruchomienie-lokalne) jest w README projektu. Poniższe polecenia wykonuj z katalogu głównego repozytorium.

### Moduł audytu w trybie deweloperskim

Przed `dotnet run` ustaw w tym samym terminalu `AuditRepository__Redis` (adres lokalnego Redis bez RDB i AOF) i `AuditRepository__SessionKey` (32 losowe bajty zapisane w Base64). Ustaw `AuditSharing__Enabled=true`, aby umożliwić tworzenie linków. Zmienne Compose z prefiksem `HEXORAIT_` są mapowane w kontenerze. Przy starcie bez kontenera API odczytuje powyższe nazwy bezpośrednio.

Vite domyślnie łączy się z `https://localhost:7121/api`. Uruchom API z profilem `https` lub adresem HTTPS z README. Jeśli zmienisz adres frontendu, wpisz jego dokładny origin w konfiguracji `AppSettings__AllowOrigins`. Link skopiowany z frontendu uruchomionego na adresie lokalnym działa na komputerze, który go uruchamia. Link dla zewnętrznego odbiorcy wymaga frontendu pod adresem dostępnym dla odbiorcy.

## Docker Compose

1. Wykonaj `cp .env.example .env`. Ustaw wartości z tabeli. Używaj własnych sekretów i przechowuj `.env` poza kontrolą wersji.

   | Zmienna | Wartość |
   | --- | --- |
   | `HEXORAIT_DB_PASSWORD` | Silne hasło PostgreSQL, wspólne dla bazy i konfiguracji połączenia API. |
   | `HEXORAIT_JWT_SIGNING_KEY` | Losowy sekret o długości co najmniej 32 bajtów. Możesz go wygenerować poleceniem `openssl rand -hex 32`. |
   | `HEXORAIT_PUBLIC_ORIGIN` | Dokładny adres w przeglądarce bez końcowego ukośnika, np. `http://127.0.0.1:8080` w środowisku lokalnym. |
   | `HEXORAIT_FRONTEND_BIND_IP` | `127.0.0.1` dla środowiska lokalnego lub adres hosta osiągalny z serwera proxy. Zmień adres sieciowy z pliku przykładowego. |
   | `HEXORAIT_FRONTEND_PORT` | Port frontendu, domyślnie `8080`. |
   | `HEXORAIT_ADMIN_EMAIL` | Adres pierwszego administratora nowej bazy. |
   | `HEXORAIT_INITIAL_ADMIN_PASSWORD` | Jednorazowe hasło pierwszego administratora, co najmniej 15 znaków. |

2. Zapisz poniższy plik jako `docker-compose.local.yml`. Ustawia hasło usługi bazy z tego samego źródła co API i zamyka port PostgreSQL na hoście. Znacznik `!reset` wymaga aktualnego Docker Compose.

   ```yaml
   services:
     db:
       environment:
         POSTGRES_PASSWORD: ${HEXORAIT_DB_PASSWORD:?Set HEXORAIT_DB_PASSWORD}
       ports: !reset []
   ```

3. Zbuduj i uruchom trzy usługi. Po starcie API sprawdź logi migracji i otwórz adres ustawiony w `HEXORAIT_PUBLIC_ORIGIN`.

   ```bash
   docker compose -f docker-compose-app.yml -f docker-compose-dbs.yml \
     -f docker-compose.local.yml up -d --build db api frontend

   docker compose -f docker-compose-app.yml -f docker-compose-dbs.yml \
     -f docker-compose.local.yml logs -f api frontend
   ```

Po utworzeniu konta usuń jednorazowe hasło z `.env` i odtwórz kontener API z nową konfiguracją. Aby użyć opublikowanych obrazów wskazanych w Compose, wykonaj `pull api frontend`, a następnie `up -d --no-build db api frontend`, z tym samym zestawem plików. Aby zatrzymać instalację z zachowaniem wolumenów, wykonaj `down` z tymi samymi plikami.

PostgreSQL zachowuje dane w wolumenie `postgres-data`. Zmiana `POSTGRES_PASSWORD` w Compose ustawia hasło przy inicjalizacji pustej bazy. W istniejącej bazie hasło zmienia się po stronie PostgreSQL i w konfiguracji API.

Opcjonalny Adminer jest zdefiniowany w pliku bazy. Uruchamiaj go tylko z ograniczonym dostępem. Przy zewnętrznym PostgreSQL ustaw `ConnectionStrings__Default` w swoim pliku Compose dla usługi `api` i uruchom `api frontend`, używając pliku aplikacji i własnych nadpisań.

## Wdrożenie przez HTTPS

Skieruj domenę na reverse proxy obsługujący TLS i ustaw publiczny adres HTTPS w `HEXORAIT_PUBLIC_ORIGIN`. Proxy przekazuje całą domenę do portu frontendu. Nginx frontendu obsługuje `/api` i przekazuje je do prywatnego `api:8080`. Gdy proxy działa na innym hoście lub w kontenerze, ustaw adres nasłuchu frontendu osiągalny z tego proxy i ogranicz dostęp do portu zaporą.

Compose ufa adresowi frontendu. Dla dodatkowego proxy, np. Nginx Proxy Manager, ustaw w nadpisaniu usługi `api` zmienną `ReverseProxy__KnownProxies__1` na dokładny adres źródłowy proxy widziany przez Nginx frontendu. Przekazuj standardowe nagłówki `X-Forwarded-For` i `X-Forwarded-Proto`. Sprawdź w logach adres klienta, a w przeglądarce logowanie, pobieranie plików i działanie `/audyt`. Dla dużych plików dopasuj limity i czasy oczekiwania zewnętrznego proxy do konfiguracji Nginx frontendu i limitów odpowiednich endpointów.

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

Ustaw na wszystkich instancjach API `AuditRepository__Redis` i `AuditRepository__SessionKey`. Użyj dedykowanego Redis w prywatnej sieci, z TLS i uwierzytelnianiem. Wyłącz AOF, RDB i kopie tego serwera. Dostarcz 32 losowe bajty w Base64 jako krótkotrwały klucz sesji, z mechanizmu zarządzania sekretami. Zmiana klucza wymaga ponownego odblokowania. Używaj wspólnego PostgreSQL i wspólnego wolumenu obiektów na wszystkich instancjach.

W dostarczonym Compose parametry te pobierają wartości `HEXORAIT_AUDIT_REDIS` i `HEXORAIT_AUDIT_SESSION_KEY`. Globalny przełącznik `AuditSharing__Enabled` pobiera wartość `HEXORAIT_AUDIT_SHARING_ENABLED`. Pozostałe parametry API ustaw przez lokalne nadpisanie Compose.

Jeśli ekran plików zgłasza brak konfiguracji, sprawdź obecność obu wartości w środowisku **kontenera API**. Po ich ustawieniu odtwórz kontener API. Komunikat o połączeniu z magazynem sesji wskazuje na niedostępny Redis lub niepoprawne uwierzytelnienie. Tryb demonstracyjny używa pamięci przeglądarki. Do obsługi plików ustaw `HEXORAIT_APP_MODE=http` i użyj aktualnych obrazów API i frontendu.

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
