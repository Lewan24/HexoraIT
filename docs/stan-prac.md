# HexoraIT – przekazanie prac, 15 grudnia 2026

**Punkt zatrzymania** Po rozszerzeniu historii zasobów poczekać na weryfikację i wyraźne zatwierdzenie użytkownika. Nie rozpoczynać etapu 3 wcześniej.

## Kontekst

- [Roadmapa](roadmap.md) zawiera kolejność etapów, listy kontrolne i kryteria odbioru. Etapy 1 i 2 zaimplementowane lokalnie. Zmiany w katalogu roboczym obejmują wiele sesji. Zachować je przy wznowieniu.
- Karta zasobu ma trwałe powiązania przez ID z incydentami, planami, gwarancjami, zadaniami, wiedzą i plikami oraz zależności między urządzeniami. Dodano 20 typów łącznie, przejście z adresu IP w Sieciach, opiekuna technicznego, krytyczność i historię.
- Bieżące zadanie użytkownika obejmuje porównanie poprzedniej i nowej wartości w historii, szczególnie kolejne lokalizacje. Sprawdzić również wyczyszczenie pola, stare zdarzenia i prywatność notatek.
- Po akceptacji zacząć od etapu 3 z roadmapy. Przejrzeć istniejące zadania i [katalog operacji](it-operations-catalog.md), oddzielić harmonogram od wykonań, uwzględnić strefy czasowe, zastępstwa, brak duplikatów po restarcie i wyniki kontroli. Etap 4 obejmie Mój dzień, kalendarz i powiadomienia.

## Wytyczne do wznowienia

Prowadzić rozmowę po polsku. Sprawdzić git status i aktualną roadmapę. Rozwijać istniejące mechanizmy API, uprawnień, archiwum i demo. Pilnować granic organizacji, ukrytych modułów, retencji i ochrony sekretów. Utrzymać tłumaczenia PL i EN. Aktualizować [API](api/overview.md), OpenAPI i instrukcję użytkownika. Testować .NET z izolowanym PostgreSQL 17, frontend przez testy Node, lint i build oraz sprawdzać widok mobilny i desktopowy. Migracje w repozytorium i testy na tymczasowej bazie nie potwierdzają wdrożenia na bazie użytkownika.

## Wynik i miejsce wznowienia

Historia jest gotowa do weryfikacji. Migracja `AssetHistoryValues` dodaje kolumnę na porównania. Zapis wykonuje `OrganizationActivityCapture`, odczyt `AssetService.GetHistoryAsync`, prezentację `AssetHistory.tsx`. Stare wpisy bez wartości pozostają czytelne. Notatki mają wyłącznie etykietę. Migrację sprawdzono na odrębnej bazie, bez zmian w bazie użytkownika.

Testy .NET zakończone z 404 zaliczonymi i 3 pominiętymi. Przeszło 113 testów frontendu, lint, kompilacja oraz próba zmiany lokalizacji w Chromium w trybie demo przy 360 i 1440 px. Oczekujemy na decyzję użytkownika. Etap 3 pozostaje nierozpoczęty.
