# Tymczasowy materiał kluczowy sesji

## Kontekst

Sesja musi działać na każdej instancji, a utrata procesu nie może zmieniać opakowań kluczy audytu.

## Decyzja

PostgreSQL przechowuje hash losowego tokena, jti, zakres i ważność. AMK i klucz linku na czas sesji przechowuje Redis z wyłączonymi AOF, RDB i kopiami. Rekordy mają krótki TTL i opakowanie AES-GCM pod krótkotrwałym kluczem współdzielonym przez bieżące instancje. Jawne klucze trafiają do pamięci procesu na czas operacji. Po odwołaniu rekord PostgreSQL odcina dostęp i inicjuje usunięcie rekordu Redis. Obrót tokena używa transakcyjnego porównania wersji, jeden odświeżający wygrywa, równoległy klient synchronizuje wynik.

## Alternatywy

Cache procesu lub sticky sessions utrudniają spójne działanie i unieważnianie. Trwały pierścień Data Protection umożliwiłby odzyskanie klucza sesyjnego z kopii.

## Konsekwencje

Wdrożenie repozytorium wymaga chronionego, ulotnego Redis, również gdy API działa w jednej instancji. Przełączenie klastra lub zmiana klucza sesyjnego może wymusić odblokowanie. Hasło audytu i modele trwałego zapisu pozostają jedyną standardową ścieżką odblokowania.
