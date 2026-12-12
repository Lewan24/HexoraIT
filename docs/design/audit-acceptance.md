# Odbiór i bezpieczne wdrożenie audytów

## Sprawdzenie wydania

1. Zbuduj API poleceniem `dotnet build HexoraITApi/HexoraIT.slnx` i narzędzie kontenera poleceniem `dotnet build tools/audit-container`.
2. W katalogu `HexoraITWeb` wykonaj `npm ci`, `npm run lint`, `npm run build` i `npm test`. Build uruchamia również TypeScript.
3. Uruchom `dotnet test HexoraITApi/HexoraIT.slnx`. Testy repozytorium i portalu z prawdziwymi usługami wymagają tymczasowego Redis bez trwałości oraz tymczasowego PostgreSQL. Ustaw `HEXORA_AUDIT_TEST_REDIS` i `HEXORA_AUDIT_TEST_POSTGRES` wyłącznie na te środowiska. Test portalu tworzy własną bazę o losowej nazwie.
4. Uruchom osobno starsze testy integracyjne PostgreSQL z `HEXORA_ARCHIVE_TEST_POSTGRES` i `HEXORA_OPERATIONS_TEST_POSTGRES` oraz test ZIP64 z `HEXORA_ARCHIVE_LARGE_TEST=1`. Zestaw ZIP64 zapisuje i odczytuje plik większy niż 4 GiB.
5. Uruchom `./tools/export-openapi-from-tests.ps1` i sprawdź różnice w [OpenAPI v2](../api/openapi/v2.json). Aktualizuj API i frontend w tym samym wydaniu.

## Migracja istniejącej instalacji

- Utwórz i odtwórz skoordynowaną kopię bazy i wolumenów. Zacznij od kopii na odizolowanym sprzęcie. Przed migracją zanotuj liczby audytów, aktualizacji i załączników oraz sumę kontrolną wybranego załącznika.
- Zastosuj migracje na kopii. Porównaj liczby i sumę załącznika, sprawdź odtworzony status i daty. Zweryfikuj łańcuch historii audytu z nowymi zdarzeniami.
- Skonfiguruj repozytorium oraz wspólny, ulotny Redis według [instrukcji instalacji](../deployment.md#szyfrowane-repozytoria-audytów). Na środowisku testowym utwórz audyt z hasłem, dodaj plik i przełącz instancję API między odblokowaniem a kolejną operacją. Sprawdź blokadę, koniec sesji, zmianę hasła i odmowę odczytu obcego audytu.
- Sprawdź podgląd tekstu, rastra i PDF oraz odrzucony format aktywny. Pobierz kontener, otwórz go poza aplikacją i zaimportuj do testowego folderu. Otwórz ZIP AES-256 w aplikacji używanej przez odbiorców i porównaj SHA-256 z manifestem.
- Włącz [publiczne udostępnianie](../deployment.md#publiczne-linki-do-audytów) na odizolowanej domenie. Sprawdź zatwierdzone przekierowanie, IPv4, IPv6, brak ujawnienia metadanych spoza allowlisty, odwołanie linku i odmowę pobrania spoza zakresu. W logach reverse proxy nie powinny pojawiać się hasła, tokeny ani dane treści.

## Granice obecnej implementacji

- Załączniki historyczne pozostają w istniejących rekordach PostgreSQL. Ich starsze kopie wymagają ochrony na poziomie nośnika i ograniczenia dostępu do backupu. Nowe obiekty repozytorium są szyfrowane przed zapisem. Utworzenie linku nie udostępnia historycznych załączników.
- Szczegóły listy IP i statystyki identyfikują połączenie sieciowe. Odbiorcy za NAT mogą korzystać ze wspólnego IP. Publiczna nazwa audytu jest widoczna przed hasłem dla aktywnego linku z dozwolonego połączenia, zgodnie z [ADR metadanych](../adr/0009-metadane-portalu.md).
- Zmiana hasła przewija opakowanie AMK i zamyka sesje wewnętrzne. Przy podejrzeniu ujawnienia kluczy odwołaj również dotknięte linki i zaplanuj [pełną rotację](audit-cryptography.md#zmiana-hasła-a-rotacja-kluczy).
- Wbudowany łańcuch hashy wykrywa niespójność przechowywanego dziennika. Niezależnie zachowana kotwica jest potrzebna do sprawdzenia zmian dokonanych przez podmiot mający pełną kontrolę nad bazą. W przypadku awarii zapisu zdarzenia wewnętrznego pozostaje operacyjny wpis z identyfikatorem żądania.
- Zalecany niezależny przegląd obejmuje format i opakowania AES-GCM, koszty KDF, cykl życia kluczy sesji, konfigurację zaufanych proxy, delegowanie DEK, limity oraz działanie retencji i kopii. Pomiary CPU i transferów wymagają sprzętu i topologii planowanego wdrożenia.
