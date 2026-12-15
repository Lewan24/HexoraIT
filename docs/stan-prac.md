# HexoraIT – przekazanie prac, 15 grudnia 2026

**Punkt zatrzymania** Użytkownik potwierdził wcześniejsze zmiany karty zasobu i nawigacji z Sieci. Etapy 3 i 4 zostały odłożone na jego życzenie. Etap 5 i rozszerzenia ewidencji oraz sejfu są gotowe do sprawdzenia. Zaczekać na weryfikację i wyraźne zatwierdzenie przed dalszymi pracami.

[Start kolejnej rozmowy](kontynuacja.md) zawiera wiadomość do wklejenia, scenariusze odbioru oraz zadania 6.1–6.5. Użytkownik zaakceptował kierunek nowej roadmapy. Nadal obowiązuje punkt zatrzymania dotyczący odbioru implementacji.

## Kontekst

- [Roadmapa](roadmap.md) opisuje kolejność i kryteria odbioru. Etapy 1 i 2 obejmują kartę zasobu, 20 typów, opiekuna, krytyczność, trwałe powiązania przez ID i historię poprzednich oraz nowych wartości z ochroną treści notatek. Kliknięcie nazwy urządzenia w Sieciach otwiera tę samą kartę, środkowy przycisk otwiera nową.
- Etap 5 obejmuje terminy ręczne, cykl w dniach, właściciela, szkice, akceptację, publikację, wycofanie, wersje, porównania, przywracanie, szkice z incydentów, potwierdzanie aktualności i raporty procedur. Kafelek przeglądów na pulpicie ma okno 30 dni. Główne pliki to `KnowledgeWorkflow.cs`, `KnowledgeService.cs`, `ArticleReview.tsx` i `articleReviews.ts`.
- Księga inwentarzowa ma osobny moduł uprawnień, unikalny numer w organizacji, pola własne kopiowane między wpisami i historię. Jeden zasób należy do najwyżej jednego wpisu. Wpis może obejmować kilka urządzeń. Główne pliki to `InventoryService.cs` i `InventoryLedger.tsx`.
- Statusy sprzętu mają pięć opcji. Dla zgodności zachowano starsze identyfikatory API. Sejf obsługuje wspólne przeniesienie zaznaczonych haseł do kosza, z kontrolą uprawnień do całej grupy.
- Plan od etapu 6 został przeorganizowany pod jednego administratora. Uzgodniona kolejność to lokalizacje, spis QR, naprawy, odnowienia usług, kopie i testy odtworzenia, kompletność dokumentacji, szafy RACK oraz dokumentacja awaryjna. Używać numeracji z aktualnej roadmapy. Etapy 3 i 4 pozostają odłożone. Funkcje kadrowe, zespołowe i integracje pozostają poza bieżącym planem.
- Najbliższy zakres po odbiorze obejmuje strukturę lokalizacji, przyporządkowanie istniejących opisów z podglądem i historię przenosin. Zmiana planu nie oznacza zgody na rozpoczęcie wdrożenia.

## Wytyczne do wznowienia

Prowadzić rozmowę po polsku. Sprawdzić git status i aktualną roadmapę. Rozwijać istniejące mechanizmy API, uprawnień, archiwum i demo. Pilnować granic organizacji, ukrytych modułów, retencji i ochrony sekretów. Utrzymać tłumaczenia PL i EN. Aktualizować [API](api/overview.md), OpenAPI i instrukcję użytkownika. Testować .NET z izolowanym PostgreSQL 17, frontend przez testy Node, lint i build oraz sprawdzać widok mobilny i desktopowy. Migracje w repozytorium i testy na tymczasowej bazie nie potwierdzają wdrożenia na bazie użytkownika.

## Wynik i miejsce wznowienia

Migracje `KnowledgeReviews` i `InventoryLedger` przetestowano na izolowanym PostgreSQL 17. Nie zastosowano ich na bazie użytkownika. Testy .NET zakończone z 409 zaliczonymi i 3 pominiętymi. Przeszło 117 testów frontendu, lint i kompilacja produkcyjna. W Chromium w trybie demo przy 360 i 1440 px sprawdzono szkic z rozwiązania incydentu, publikację, procedurę, pulpit i weryfikację, zmianę dodatkowego pola księgi, historię, nawigację w obie strony, zmianę statusu oraz zbiorcze przeniesienie haseł do kosza.

Przed wznowieniem przeczytać także [instrukcję użytkownika](../HexoraITWeb/src/content/instrukcja-obslugi.md). Zachować niezatwierdzone zmiany katalogu roboczego.
