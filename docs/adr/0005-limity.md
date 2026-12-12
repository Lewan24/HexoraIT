# Atomowe limity i blokady w PostgreSQL

## Kontekst

Limity na poziomie procesu nie obejmują kilku instancji.

## Decyzja

PostgreSQL trzyma blokady, liczniki i rezerwacje prób per IP, link i globalnie. Klucze są kanoniczne i indeksowane. Warunkowy upsert lub blokada wiersza w transakcji wymusza limit, inkrementację i blokadę. Równoległe próby rezerwują miejsce przed KDF. Lokalne semafory chronią CPU, a współdzielone wygasające rezerwacje ograniczają globalną równoległość i pobrania.

## Alternatywy

Liczniki w ASP.NET RateLimiter ograniczają pojedynczą instancję. Redis byłby szybszy, ale restart ulotnej sesyjnej instancji wyzerowałby blokady.

## Konsekwencje

Baza staje się zależnością przed kosztowną operacją; przy niedostępności odmowa jest bezpieczniejsza niż przepuszczenie. Ustalona kolejność kluczy, czyszczenie starych okien i testy kilku backendów ograniczają ryzyko zakleszczenia i obciążenia. Blokada dotyka odbiorców za wspólnym NAT, a panel pokazuje czas i pozwala odblokować IP.
