# HexoraIT – start kolejnej rozmowy

Stan na 16 grudnia 2026 r. Ten dokument służy do wznowienia pracy po zmianie rozmowy. [Stan prac](stan-prac.md) zawiera ostatnie wyniki, migracje i decyzje. [Roadmapa](roadmap.md) jest główną listą zadań i kryteriów odbioru.

## Gotowa wiadomość do wklejenia

> Kontynuujemy rozwój HexoraIT po polsku. Przeczytaj docs/kontynuacja.md, docs/stan-prac.md i docs/roadmap.md. Sprawdź git status i aktualny kod, zachowaj dotychczasowe zmiany. Ustal ostatni odebrany zakres, otwarte uwagi i pierwszy niewykonany krok. Stosuj aktualną numerację etapów. Uwzględnij moją najnowszą wiadomość o odbiorze i zakresie prac.

Jeśli nowa rozmowa nie ma dostępu do repozytorium, dołącz te trzy pliki. Do wprowadzania i testowania zmian potrzebny będzie również bieżący kod, w tym pliki jeszcze niezapisane w Git.

## Gdzie skończyliśmy

| Zakres | Stan | Co dalej |
|---|---|---|
| 1–2. Karta zasobu, powiązania, historia i nawigacja | Użytkownik potwierdził działanie | Zachować w testach regresji |
| 3–4. Cykliczne obowiązki, Mój dzień, kalendarz i powiadomienia | Odłożone | Pominąć do zmiany decyzji |
| 5. Dokumentacja i procedury | Użytkownik potwierdził działanie | Zachować w regresji |
| 6. Lokalizacje i karta sprzętu | Użytkownik potwierdził działanie | Zachować w regresji |
| 7. QR i spis | Zaimplementowano lokalnie | Próba wydruku i skanowania telefonem |
| 8. Naprawy, koszty i wycofywanie | Odłożone | Pominąć do zmiany decyzji |
| 9. Usługi oraz aktualizacja PDF | Zaimplementowano lokalnie | Potwierdzić zaległe odnowienie z datą płatności, sprawdzić historię, kolejny termin i PDF na danych organizacji |
| 10–11 | Pominięte decyzją użytkownika | Przejść do etapu 12 |
| 12. Szafy i porty | Zaimplementowano lokalnie | Sprawdzić gest przeciągania, kolizję, menu i dymek w przeglądarce |

## Regresja etapu 5

1. **Baza wiedzy.** Ustaw cykl 90 dni i wcześniejszą ręczną datę. Sprawdź termin na pulpicie. Zmień IP powiązanego zasobu dwukrotnie. Powinien pozostać jeden otwarty przegląd. Potwierdź aktualność i sprawdź nową datę oraz niezmienioną treść.
2. **Procedury.** Utwórz szkic z rozwiązania incydentu, dodaj kroki, opublikuj i rozpocznij wykonanie. Zmień instrukcję. Raport rozpoczętej procedury powinien zachować poprzednią treść i kroki.
3. **Księga i sprzęt.** Do wpisu o ilości 2 przypisz dwa urządzenia. Sprawdź przejścia w obie strony, zmianę własnego pola i jego historię. Próba ponownego przypisania urządzenia do innego wpisu powinna zostać odrzucona. Sprawdź pięć statusów w edycji i filtrach.
4. **Sejf.** Na danych testowych zaznacz dwa wpisy, sprawdź listę przed potwierdzeniem, przenieś je do kosza i przywróć jeden. Zweryfikuj, że brak uprawnień do części grupy nie powoduje częściowego usunięcia.

## Kolejność wznowienia prac

1. **Odbiór etapu 12.** W szafie z zamontowanym switchem i wewnętrznym patchpanelem sprawdzić przeciąganie myszą i dotykiem. Po odświeżeniu pozycja i opisy portów powinny pozostać zapisane. Zweryfikować dymek oraz menu urządzenia przy krawędzi ekranu.
2. **Otwarte odbiory etapów 7 i 9.** Wykonać fizyczny skan etykiety telefonem. Na usłudze testowej potwierdzić płatność za jeden okres i sprawdzić pulpit, historię oraz PDF organizacji.
3. **Pierwsza nowa funkcja.** Rozpocząć etap 13.1 od karty jednej usługi, np. ERP. Powiązać ją z istniejącą maszyną wirtualną, hostem, umową i instrukcją. Następnie realizować analizę wpływu awarii, kolejność odtwarzania i szyfrowany pakiet offline według [roadmapy](roadmap.md#13-zależności-usług-i-dokumentacja-awaryjna).

Plan zakłada samodzielną pracę administratora. Kartoteka pracowników, współpraca zespołowa, synchronizacja z innymi systemami i AI pozostają poza tym zakresem.

## Etap 6 zakończony

- [x] **6.1. Model i zgodność danych.** Prześledzić użycie `Asset.Location` w [modelu](../HexoraITApi/HexoraIT.Api/Domain/Entities/Core.cs), [serwisie zasobów](../HexoraITApi/HexoraIT.Api/Application/AssetService.cs), historii, archiwum, PDF, wyszukiwarce i demo. Zaprojektować identyfikatory miejsc w obrębie organizacji, obsługę pustych poziomów i blokadę cykli. Zachować odczyt starych opisów.
- [x] **6.2. Widok lokalizacji.** Osobne okno z wyszukiwaniem, drzewem, licznikami, filtrem opisów i nieprzypisanych.
- [x] **6.3. Przenosiny.** Wybór z listy albo pusta lokalizacja. Przenoszenie zbiorcze z podglądem, zmiana nazwy miejsca bez przeglądu i usuwanie pustych miejsc.
- [x] **6.4. Karta sprzętu.** Zdjęcia z powiązanych plików, sugerowane i własne parametry, numer i wartość z księgi.
- [x] **6.5. Odbiór.** Użytkownik potwierdził wygląd i działanie.

## Etap 7 i punkt wznowienia

W Zasobach dostępne są PDF etykiet i spis z natury. Wykonano testy usług i przeglądarki z symulacją aparatu. Do weryfikacji pozostaje fizyczna etykieta na telefonie po HTTPS z rzeczywistym API. Sprawdź dwa urządzenia z jednym numerem, powtórny skan, wznowienie na telefonie, raport CSV i korektę po zamknięciu. Etapy 8, 10 i 11 pomijamy. Etap 12 czeka na odbiór.

## Jak zakończyć kolejną sesję

1. Zastosować [wspólne kryteria odbioru](roadmap.md#wspólne-kryteria-ukończenia-każdego-etapu) i [zasady projektu](development.md). Zachować spójność interfejsu, tłumaczenia PL i EN, tryb demo, obsługę klawiatury, granice organizacji i ochronę sekretów.
2. Zapisać wyniki testów .NET z izolowanym PostgreSQL, testów frontendu, lint i kompilacji. Rozróżnić próby w demo i z rzeczywistym API. Sprawdzić szerokości 360 i 1440 px. Wskazać pominięte testy i stan migracji.
3. Zaktualizować zadania w roadmapie, bieżący stan w `stan-prac.md` oraz punkt wznowienia w tym pliku. Zachować rozróżnienie między implementacją, weryfikacją użytkownika i wdrożeniem.
4. W przekazaniu podać datę, ostatni ukończony krok, otwarte uwagi, istotne pliki, decyzje użytkownika i pierwszą czynność na następną rozmowę. Nie zapisywać danych dostępowych.
