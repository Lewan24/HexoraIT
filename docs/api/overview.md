# API HexoraIT

API używa tras z prefiksem `/api`. W Dockerze frontend i API działają pod tym samym adresem. Przy [uruchomieniu lokalnym](../../README.md#uruchomienie-lokalne) adresem API jest `https://localhost:7121`.

[OpenAPI 2.0.0 w repozytorium](openapi/v2.json) zawiera metody, parametry i dostępne schematy żądań oraz odpowiedzi. Uruchomione API udostępnia interfejs `/swagger` i dokument `/swagger/v2/swagger.json` w środowiskach `Development` i `Testing`. [Aktualizowanie specyfikacji](../development.md#aktualizacja-openapi)

## Usługi i dokumentacja organizacji

Opcjonalne pole `service` w `/api/contracts` opisuje domenę, certyfikat, hosting lub abonament. Podczas aktualizacji prześlij bieżące `serviceVersion`. Potwierdzenie odnowienia wymaga `confirmRenewal: true`, późniejszego `endDate` i zaktualizowania lub wyczyszczenia poprzednich terminów. Po odpowiedzi 409 pobierz aktualny wpis i sprawdź historię `renewals`.

Eksport PDF obsługuje maksymalnie 21 sekcji. Klucz `contracts` obejmuje zwykłe umowy. Usługi wybiera się przez `services`. Klucze `inventory`, `locations` i `stocktakes` oznaczają księgę, lokalizacje oraz zamknięte spisy autora. W spisach `itemIds` odnosi się do identyfikatorów spisów.

## Uwierzytelnianie i żądania

- `POST /api/auth/login` przyjmuje JSON z polami `email` i `password`. Token z pola `token` przekaż do chronionych tras w nagłówku `Authorization: Bearer <token>`.
- Dla tras korzystających z bieżącej organizacji wybierz ją przez `POST /api/auth/switch-org` i użyj zwróconego tokenu. Trasy zawierające identyfikator organizacji sprawdzają dostęp do wskazanej organizacji.
- Wysyłaj JSON z nagłówkiem `Content-Type: application/json`. Pliki przekazuj jako `multipart/form-data`, gdy wymaga tego endpoint. Używając `FormData` w przeglądarce, pozostaw tworzenie nagłówka z granicą formularza przeglądarce.
- Typowe kody błędów to `400` dla błędnych danych, `401` dla braku ważnej sesji, `403` dla braku dostępu i `429` po przekroczeniu limitu żądań. Odpowiedź Problem Details może zawierać `traceId` do wyszukania żądania w logach.
- Wiele list przyjmuje parę `page` i `pageSize` i zwraca tablicę z nagłówkami paginacji, m.in. `X-Total-Count`. Wybrane moduły mają własny format strony. Historia audytów przyjmuje `page` i zwraca obiekt `{ items, more }`.

## Historia audytów

Lista `GET /api/organizations/{organizationId}/audit-history` domyślnie pomija archiwum. Parametr `archived=true` zwraca wpisy archiwalne. Utwórz audyt przez `POST /api/organizations/{organizationId}/audit-history/{auditId}`. Szczegóły są dostępne przez `GET`, a edycja przez `PUT` pod tym samym adresem. Przy edycji prześlij ostatnią wartość `revision`. Statusy to `planned`, `in-progress`, `paused`, `completed`, `archived` i `cancelled`. Zmiana statusu zachowuje materiały.

Aktualizację tekstową prześlij do `POST /api/organizations/{organizationId}/audit-history/{auditId}/updates/{updateId}` z polami `status`, `note` i bieżącą `revision`. Nowe materiały trafiają do `/{auditId}/repository` w ramach ścieżki audytów. Operacje na materiałach oczekują nagłówka `X-Audit-Session` uzyskanego po odblokowaniu. Dołączenie pliku do wcześniejszego endpointu aktualizacji jest odrzucane. Odczyt istniejących załączników odbywa się przez `/{auditId}/attachments/{attachmentId}`.

Portal odbiorcy korzysta ze ścieżki `/api/audit-share`. Uwierzytelnienie zwraca krótkotrwały token do nagłówka `X-Public-Audit-Session`. Identyfikator linku i hasło przekazuje się w treści żądań. Szczegóły sesji, operacji na materiałach, statystyk i dziennika znajdują się w [OpenAPI v2](openapi/v2.json).

## Lista endpointów

Trasy pogrupowano według modułów. Parametry w nawiasach klamrowych trzeba zastąpić odpowiednimi wartościami.

### Konta i administracja

| Metody | Ścieżka |
| --- | --- |
| `GET` | `/api/admin/audit` |
| `GET` | `/api/admin/audit/summary` |
| `GET` | `/api/admin/audit/{id}` |
| `GET`, `PUT` | `/api/admin/email-settings` |
| `POST` | `/api/admin/email-settings/test` |
| `GET`, `POST` | `/api/admin/users` |
| `PUT` | `/api/admin/users/{id}` |
| `PATCH` | `/api/admin/users/{id}/block` |
| `POST` | `/api/admin/users/{id}/reset-password` |
| `PATCH` | `/api/admin/users/{id}/role` |
| `POST` | `/api/auth/change-password` |
| `POST` | `/api/auth/confirm-email` |
| `POST` | `/api/auth/forgot-password` |
| `POST` | `/api/auth/login` |
| `GET`, `PUT` | `/api/auth/me` |
| `POST` | `/api/auth/register` |
| `POST` | `/api/auth/reset-password` |
| `POST` | `/api/auth/switch-org` |
| `GET`, `PUT` | `/api/organizations/{organizationId}/notification-settings` |
| `GET` | `/api/version` |
| `GET` | `/api/version/latest` |

### Organizacje i dostęp

| Metody | Ścieżka |
| --- | --- |
| `GET`, `POST` | `/api/organizations` |
| `GET` | `/api/organizations/deleted` |
| `GET`, `PUT`, `DELETE` | `/api/organizations/{id}` |
| `GET` | `/api/organizations/{id}/activity` |
| `GET` | `/api/organizations/{id}/activity/export` |
| `PUT` | `/api/organizations/{id}/activity/settings` |
| `POST` | `/api/organizations/{id}/archive` |
| `GET`, `PUT` | `/api/organizations/{id}/customization` |
| `GET` | `/api/organizations/{id}/member-candidates` |
| `GET`, `POST` | `/api/organizations/{id}/members` |
| `DELETE` | `/api/organizations/{id}/members/{userId}` |
| `POST` | `/api/organizations/{id}/restore` |
| `POST` | `/api/organizations/{id}/unarchive` |
| `GET`, `POST` | `/api/organizations/{organizationId}/clients` |
| `GET`, `PUT` | `/api/organizations/{organizationId}/clients/{clientId}/permissions` |
| `PUT` | `/api/organizations/{organizationId}/members/{userId}/role` |
| `GET` | `/api/organizations/{organizationId}/permissions` |
| `POST` | `/api/organizations/{organizationId}/reports` |
| `GET` | `/api/organizations/{organizationId}/role-resources/{resource}` |
| `GET`, `POST` | `/api/organizations/{organizationId}/roles` |
| `PUT`, `DELETE` | `/api/organizations/{organizationId}/roles/{roleId}` |
| `POST` | `/api/organizations/{organizationId}/roles/{roleId}/copy` |

### Audyty organizacji

| Metody | Ścieżka |
| --- | --- |
| `GET` | `/api/organizations/{organizationId}/audit-history` |
| `GET`, `POST`, `PUT` | `/api/organizations/{organizationId}/audit-history/{auditId}` |
| `GET` | `/api/organizations/{organizationId}/audit-history/{auditId}/attachments/{attachmentId}` |
| `GET` | `/api/organizations/{organizationId}/audit-history/{auditId}/updates` |
| `POST` | `/api/organizations/{organizationId}/audit-history/{auditId}/updates/{updateId}` |

### Dokumentacja i transfer danych

| Metody | Ścieżka |
| --- | --- |
| `POST` | `/api/audit/client` |
| `GET` | `/api/data-transfer/download` |
| `GET` | `/api/files` |
| `GET`, `POST` | `/api/files/folders` |
| `PATCH`, `DELETE` | `/api/files/folders/{id}` |
| `PATCH` | `/api/files/folders/{id}/move` |
| `POST` | `/api/files/upload` |
| `PATCH`, `DELETE` | `/api/files/{id}` |
| `PATCH` | `/api/files/{id}/assets` |
| `GET` | `/api/files/{id}/content` |
| `GET` | `/api/files/{id}/download` |
| `PATCH` | `/api/files/{id}/move` |
| `POST` | `/api/files/{id}/replace` |
| `GET`, `POST` | `/api/stocktakes` |
| `GET`, `PATCH` | `/api/stocktakes/{id}` |
| `GET`, `POST` | `/api/inventory` |
| `PUT`, `DELETE` | `/api/inventory/{id}` |
| `GET` | `/api/inventory/{id}/history` |
| `POST` | `/api/passwords/trash` |
| `GET`, `POST` | `/api/knowledge` |
| `GET` | `/api/knowledge/{id}/history` |
| `POST` | `/api/knowledge/{id}/actions` |
| `GET`, `PUT`, `DELETE` | `/api/knowledge/{id}` |
| `PATCH` | `/api/knowledge/{id}/star` |
| `GET` | `/api/organizations/{organizationId}/data-transfer/capabilities` |
| `POST` | `/api/organizations/{organizationId}/data-transfer/export` |
| `POST` | `/api/organizations/{organizationId}/data-transfer/export-download` |
| `POST` | `/api/organizations/{organizationId}/data-transfer/import` |
| `GET` | `/api/organizations/{organizationId}/data-transfer/options` |
| `POST` | `/api/organizations/{organizationId}/data-transfer/preview` |
| `GET` | `/api/organizations/{organizationId}/documentation/items/{section}` |
| `GET` | `/api/organizations/{organizationId}/documentation/options` |
| `POST` | `/api/organizations/{organizationId}/documentation/pdf` |

### Zasoby, sieć i sejf

| Metody | Ścieżka |
| --- | --- |
| `GET`, `POST` | `/api/assets` |
| `GET`, `POST`, `PATCH` | `/api/assets/locations` |
| `PUT`, `DELETE` | `/api/assets/locations/{id}` |
| `GET`, `PUT`, `DELETE` | `/api/assets/{id}` |
| `PATCH` | `/api/assets/{id}/star` |
| `GET` | `/api/assets/{id}/history` |
| `GET`, `POST` | `/api/assets/{id}/relations` |
| `DELETE` | `/api/assets/{id}/relations/{relationId}` |
| `GET`, `PUT` | `/api/diagram` |
| `GET`, `POST` | `/api/groups` |
| `GET`, `PUT`, `DELETE` | `/api/groups/{id}` |
| `GET`, `POST` | `/api/passwords` |
| `POST` | `/api/passwords/import` |
| `PUT`, `DELETE` | `/api/passwords/{id}` |
| `GET` | `/api/passwords/{id}/reveal` |
| `PATCH` | `/api/passwords/{id}/star` |
| `GET`, `POST` | `/api/subnets` |
| `POST` | `/api/subnets/sync-assets` |
| `GET`, `PUT`, `DELETE` | `/api/subnets/{id}` |
| `POST` | `/api/subnets/{subnetId}/ips` |
| `POST` | `/api/subnets/{subnetId}/ips/reserve` |
| `PUT`, `DELETE` | `/api/subnets/{subnetId}/ips/{entryId}` |

### Kontakty, umowy i licencje

| Metody | Ścieżka |
| --- | --- |
| `GET`, `POST` | `/api/contacts` |
| `GET`, `PUT`, `DELETE` | `/api/contacts/{id}` |
| `PATCH` | `/api/contacts/{id}/star` |
| `GET`, `POST` | `/api/contracts` |
| `GET`, `PUT`, `DELETE` | `/api/contracts/{id}` |
| `GET`, `POST` | `/api/contracts/{id}/document` |
| `PATCH` | `/api/contracts/{id}/star` |
| `GET`, `POST` | `/api/licenses` |
| `GET`, `PUT`, `DELETE` | `/api/licenses/{id}` |
| `PATCH` | `/api/licenses/{id}/star` |
| `GET`, `POST` | `/api/warranties` |
| `GET`, `PUT`, `DELETE` | `/api/warranties/{id}` |
| `GET`, `POST` | `/api/warranties/{id}/document` |
| `PATCH` | `/api/warranties/{id}/star` |

### Typ, odpowiedzialność i historia zasobu

Do dotychczasowych typów dopisano `VirtualMachine`, `Laptop`, `CashRegister`, `PaymentTerminal`, `BarcodeScanner`, `Tablet`, `Monitor`, `Switch`, `Router`, `Firewall` i `UPS`. Numery dotychczasowych wartości pozostają bez zmian.

Pole `owner` zachowuje wcześniejsze znaczenie. `technicalOwner` zawiera nazwę osoby lub zespołu do 200 znaków. `criticality` przyjmuje `Unspecified`, `Low`, `Medium`, `High` lub `Critical`. Przy aktualizacji pominięcie lub przekazanie `null` dla nowych pól zachowuje ich wartości. Aby je wyczyścić, wyślij pusty tekst i `Unspecified`.

`/api/assets/locations?organizationId=…` wymaga dostępu do zasobów organizacji. GET zwraca miejsca z polami `id`, `parentId`, `name`, `path`. POST przyjmuje nazwę (do 96 znaków) i opcjonalne `parentId`. Ścieżka może mieć do pięciu poziomów. PATCH przyjmuje listę `assetIds` (1–200 różnych identyfikatorów) oraz `locationId`. Wymaga zapisu każdego urządzenia. Wartość null usuwa przypisanie i czyści opis. PUT na `/api/assets/locations/{id}?organizationId=…` przyjmuje `name` i zmienia ścieżki w całej gałęzi bez wymuszania przeglądu instrukcji. Wymaga zapisu wszystkich powiązanych zasobów. DELETE usuwa puste miejsce, w razie zależności zwraca 409.

POST i PUT zasobu przyjmują `locationId`. Ścieżkę wyznacza serwer. Aby wyczyścić pole, przekaż `locationId: null` i pusty `location`. Zachowanie niezmienionego starego opisu jest dozwolone. Nowy dowolny tekst bez identyfikatora zwraca 400. Opcjonalne `specifications` zawiera do 40 par `label` i `value` z unikalnymi nazwami do 80 znaków i wartościami do 1000 znaków.

`GET /api/assets/{id}/history?page=1` zwraca do 50 zdarzeń od najnowszego. `hasMore` wskazuje kolejną stronę. `activitySince` wyznacza granicę retencji aktywności urządzenia. Historia zawiera autora, czas, nazwy pól (`changedFields`) i porównania (`changes`). Każde porównanie zawiera `field`, `oldValue` i `newValue`. Wartości są tekstem lub `null`, tagi są połączone przecinkiem. Dla notatek zwracana jest wyłącznie nazwa pola. Starsze wpisy mogą nie mieć porównań ani listy pól. Przy zmianie nazwy można wykorzystać wcześniej zapisane etykiety. Porównania podlegają retencji zdarzenia i nie trafiają do ogólnego eksportu dziennika aktywności. Dla obecnie powiązanych, dostępnych operacji IT uwzględniane są również zdarzenia z rejestru operacji, niezależnie od retencji aktywności organizacji. Odpowiedź nie zawiera opisów operacji, komentarzy ani treści rewizji.

### Zależności między urządzeniami

`GET /api/assets/{id}/relations` zwraca relacje przychodzące i wychodzące. Każda zawiera `id`, `sourceId`, `targetId` oraz `kind`. Użytkownik musi mieć odczyt obu urządzeń. Kierunek widoku wynika z porównania identyfikatora bieżącego urządzenia z `sourceId`.

`POST` przyjmuje `targetId` i `kind` o wartości `runsOn`, `dependsOn` lub `connectsThrough`. Przy dodawaniu i odpinaniu `{id}` oznacza źródło, do którego wymagane jest prawo zapisu. Powiązanie z samym sobą, obcą organizacją lub niedostępnym celem zwraca HTTP 400. Powtórzenie tej samej relacji w tym samym kierunku zwraca HTTP 409. `DELETE` usuwa wyłącznie powiązanie.

Każdy typ urządzenia może występować po dowolnej stronie zależności. Zapis relacji w `AssetRelation` jest wspólny dla obu kart. Zarchiwizowanie organizacji zachowuje powiązania. Po przywróceniu są ponownie dostępne.

| Rekord | Źródło przypisania do zasobu |
| --- | --- |
| Plan, incydent, zadanie, artykuł i plik | Lista `AssetIds` w rekordzie |
| Gwarancja lub wpis IP | Jedno opcjonalne `AssetId` w rekordzie |
| Operacja IT | Główny zasób w `OperationRecord.AssetId` oraz odnośniki do dodatkowych zasobów w `OperationResourceLink`. Historia operacji zachowuje własne rewizje. |

Pełny eksport oraz eksport sekcji zasobów zawierają sekcję `asset-relations`. Import starszego archiwum bez tej sekcji pozostawia listę zależności pustą. Jeżeli zasoby dołączono tylko jako wymagane przez inne sekcje, eksport nie rozszerza ich o kolejne urządzenia.

### Praca zespołu i operacje IT

Zadanie, artykuł i incydent mogą zawierać do 1000 różnych identyfikatorów w `assetIds`. API przyjmuje wyłącznie dostępne zasoby tej samej organizacji. Lista i szczegóły zwracają tylko widoczne powiązania. Przy aktualizacji pominięcie pola lub `null` zachowuje relacje, a `[]` odłącza wszystkie widoczne zasoby. Powiązania spoza uprawnień edytującego pozostają bez zmian. Pole tekstowe `affectedSystems` incydentu oraz przypisanie zadania do projektu działają niezależnie. Zmiana statusu zadania przez `PATCH` zachowuje przypisane zasoby.

Dla plików `PATCH /api/files/{id}/assets` wymaga pola `assetIds`. `GET /api/files?organizationId={org}&assetId={id}` wyszukuje przypisane pliki niezależnie od folderu. Filtr wyklucza projekty sieciowe.

Próba usunięcia zasobu z zależnościami lub przypisanego do zadania, incydentu, artykułu, pliku, planu, gwarancji, księgi inwentarzowej lub wpisu IP zwraca HTTP 409. Przed usunięciem należy odpiąć te powiązania. Przy imporcie archiwum identyfikatory są mapowane na zasoby organizacji docelowej. Starsze wpisy bez pola `AssetIds` otrzymują pustą listę.

| Metody | Ścieżka |
| --- | --- |
| `GET`, `PUT`, `DELETE` | `/api/dashboard-layout` |
| `GET`, `POST` | `/api/incidents` |
| `GET`, `PUT`, `DELETE` | `/api/incidents/{id}` |
| `GET` | `/api/operations/{organizationId}/members` |
| `GET`, `POST` | `/api/operations/{organizationId}/records` |
| `GET`, `PUT` | `/api/operations/{organizationId}/records/{id}` |
| `GET` | `/api/operations/{organizationId}/records/{id}/pdf` |
| `GET` | `/api/operations/{organizationId}/records/{id}/revisions/{revisionId}` |
| `POST` | `/api/operations/{organizationId}/records/{id}/transitions` |
| `GET`, `PUT` | `/api/operations/{organizationId}/settings` |
| `GET` | `/api/operations/{organizationId}/templates` |
| `POST` | `/api/operations/{organizationId}/templates/import` |
| `POST` | `/api/operations/{organizationId}/templates/validate` |
| `POST` | `/api/operations/{organizationId}/templates/{id}/clone` |
| `PUT` | `/api/operations/{organizationId}/templates/{key}/activation` |
| `POST` | `/api/operations/{organizationId}/templates/{key}/versions` |
| `GET`, `POST` | `/api/organizations/{organizationId}/private-notes` |
| `PUT`, `DELETE` | `/api/organizations/{organizationId}/private-notes/{id}` |
| `GET`, `PATCH` | `/api/organizations/{organizationId}/record-order/{resource}` |
| `GET`, `POST` | `/api/plans` |
| `GET`, `PUT`, `DELETE` | `/api/plans/{id}` |
| `GET`, `POST` | `/api/projects` |
| `GET`, `PUT`, `DELETE` | `/api/projects/{id}` |
| `GET`, `POST` | `/api/tasks` |
| `GET`, `PUT`, `DELETE` | `/api/tasks/{id}` |
| `PATCH` | `/api/tasks/{id}/status` |


### Aktualność dokumentacji

W żądaniach zapisu artykułu opcjonalne `settings` zawiera `owner`, `reviewDays` (1–3650 dni lub null), `nextReview` (data ISO lub null), `steps` (do 100 kroków z wymaganą instrukcją `instruction` do 500 znaków i opcjonalnym kontaktem `responsible` do 150 znaków), `reason`, `draft` oraz przy edycji aktualny `changeToken`. Data ma pierwszeństwo przed cyklem. Bez daty serwer wylicza termin od ostatniej weryfikacji lub dnia zapisu w UTC. Istniejące artykuły pozostają opublikowane. Nieopublikowane artykuły i historia są dostępne dla edytorów danego artykułu.

`GET /api/knowledge/{id}/procedure.pdf?language=pl&version=3` zwraca PDF z krokami i kontaktami na prawach odczytu artykułu. Parametr `language` obsługuje `pl` (domyślnie) i `en`. Opcjonalny parametr `version` pozwala sprawdzić aktualność podglądu. Serwer zwraca 409 przy różnicy wersji lub 404 przy braku kroków albo widocznego artykułu.

`GET /api/knowledge/{id}/history?page=1` zwraca po 10 zapisów z migawkami treści. `POST /api/knowledge/{id}/actions` przyjmuje `action` i `changeToken`. Dozwolone akcje to `submit`, `publish`, `retire`, `draft`, `verify`, `restore`, `start` i `confirm`. Przywracanie wymaga `recordId` i `reason`, tworzy nową wersję roboczą i zachowuje bieżące powiązania. Potwierdzenie kroku wskazuje wykonanie przez `recordId` oraz numer `step` liczony od zera. Każde wykonanie ma własny zapis treści i kroków. Konflikt wersji lub numeru kroku zwraca 409.

Zmiana IP, nazwy, lokalizacji, typu, numeru seryjnego lub krytyczności zasobu ustawia `requiresReview` raz dla każdego powiązanego niewycofanego artykułu. Potwierdzenie aktualności zapisuje weryfikację, zeruje flagę i wylicza kolejny termin według cyklu. Eksport sekcji wiedzy obejmuje również `knowledge-records`.

### Spis z natury

Wszystkie operacje wymagają parametru `organizationId`, uwierzytelnienia i zapisu w module zasobów. Spisy należą do użytkownika. GET kolekcji zwraca daty i identyfikatory. POST przyjmuje `assetIds` z 1–2000 różnymi identyfikatorami dostępnych urządzeń fizycznych. Zapisuje nazwę i lokalizację każdego egzemplarza. Jeden użytkownik może mieć jeden otwarty spis w organizacji.

GET szczegółów zwraca wiersze ograniczone do aktualnie dostępnych urządzeń. PATCH wymaga `version` i `action`. Akcje `scan` oraz `undo` wymagają `assetId`. Opcjonalne `foundId` określa miejsce sprawdzenia. Skan urządzenia spoza listy dodaje wiersz z `expected=false` do limitu 4000 wierszy. Powtórzenie skanu przy aktualnej wersji nie zmienia wyniku. Akcja `close` blokuje dalsze zmiany. Konflikt wersji lub zamknięty spis zwraca 409. Korekty ewidencji wykonuje odrębna operacja przeniesienia zasobu. PDF i CSV generuje przeglądarka.

### Księga, statusy i hasła

Lista, utworzenie i edycja wpisu księgi wymagają parametru `organizationId`. Numer jest unikalny w organizacji bez rozróżniania wielkości liter. `fields` zawiera do 40 par `label` i `value`, a `assetIds` do 1000 urządzeń i nie więcej niż `quantity`. Edycja wymaga bieżącej wartości `version`. Usunięcie wymaga parametru `version` i pustej listy powiązań. Historia zwraca do 20 migawek na stronę, od najnowszej. Eksport sekcji `inventory` obejmuje historię i powiązane zasoby.

Dla zgodności zapisane statusy `online`, `offline` i `maintenance` odpowiadają stanom Używany, Nieużywany i W konserwacji. Dodano `damaged` i `repair`. Poprzedni `unknown` pozostaje czytelny dla istniejących danych.

`POST /api/passwords/trash?organizationId={org}` przyjmuje tablicę od 1 do 1000 różnych identyfikatorów. Po sprawdzeniu zapisu dla całej grupy i przynależności do organizacji serwer przenosi wpisy do kosza w jednej transakcji. Sukces zwraca 204. Przywracanie pojedynczych wpisów działa przez 7 dni.
