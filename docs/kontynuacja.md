# HexoraIT – start kolejnej rozmowy

Stan na 15 grudnia 2026 r. Ten dokument służy do wznowienia pracy po zmianie rozmowy. [Stan prac](stan-prac.md) zawiera ostatnie wyniki, migracje i decyzje. [Roadmapa](roadmap.md) jest główną listą zadań i kryteriów odbioru.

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
| 9. Usługi oraz aktualizacja PDF | Zaimplementowano lokalnie | Sprawdzić odnowienie i wydruk na danych organizacji |
| 10–13. Plan dla pojedynczego administratora | Kierunek zaakceptowany | Następnie kopie zapasowe i testy odtworzenia |

## Regresja etapu 5

1. **Baza wiedzy.** Ustaw cykl 90 dni i wcześniejszą ręczną datę. Sprawdź termin na pulpicie. Zmień IP powiązanego zasobu dwukrotnie. Powinien pozostać jeden otwarty przegląd. Potwierdź aktualność i sprawdź nową datę oraz niezmienioną treść.
2. **Procedury.** Utwórz szkic z rozwiązania incydentu, dodaj kroki, opublikuj i rozpocznij wykonanie. Zmień instrukcję. Raport rozpoczętej procedury powinien zachować poprzednią treść i kroki.
3. **Księga i sprzęt.** Do wpisu o ilości 2 przypisz dwa urządzenia. Sprawdź przejścia w obie strony, zmianę własnego pola i jego historię. Próba ponownego przypisania urządzenia do innego wpisu powinna zostać odrzucona. Sprawdź pięć statusów w edycji i filtrach.
4. **Sejf.** Na danych testowych zaznacz dwa wpisy, sprawdź listę przed potwierdzeniem, przenieś je do kosza i przywróć jeden. Zweryfikuj, że brak uprawnień do części grupy nie powoduje częściowego usunięcia.

## Plan kolejnych etapów

| Etap | Pierwszy zakres | Praktyczny wynik |
|---|---|---|
| [6. Lokalizacje](roadmap.md#6-lokalizacje-i-karta-sprzętu) | Hierarchia miejsc, przyporządkowanie starych opisów, zdjęcia i pola według typu | Znajdowanie i przenoszenie sprzętu z zachowaniem historii |
| [7. Inwentaryzacja](roadmap.md#7-etykiety-qr-i-inwentaryzacja-z-telefonu) | Etykiety PDF, skanowanie QR, spis i raport | Każdy egzemplarz jest liczony raz, także przy wspólnym numerze księgi |
| [8. Naprawy](roadmap.md#8-naprawy-koszty-i-wycofywanie-sprzętu) | Usterki, serwis, koszty, wymiana i wycofanie | Historia kosztów i przestojów urządzenia |
| [9. Odnowienia](roadmap.md#9-domeny-certyfikaty-i-usługi-zewnętrzne) | Domeny, certyfikaty, abonamenty i terminy | Pulpit pokazuje bieżące terminy, historia zachowuje daty i ceny |
| [10. Kopie zapasowe](roadmap.md#10-kopie-zapasowe-i-testy-odtworzenia) | Zakres kopii, retencja, ręczne wyniki i próby przywrócenia | Oddzielna ocena wykonania kopii i możliwości odzyskania danych |
| [11. Kompletność](roadmap.md#11-kompletność-dokumentacji) | Reguły według typu i krytyczności, wyjątki i duplikaty | Lista braków prowadząca do konkretnych rekordów |
| [12. Szafy RACK](roadmap.md#12-szafy-rack-i-okablowanie) | Zajętość szaf, zasilanie, porty, gniazda i przewody | Prześledzenie połączenia i wykrycie konfliktu montażowego |
| [13. Ciągłość działania](roadmap.md#13-zależności-usług-i-dokumentacja-awaryjna) | Zależności usług, kolejność odtwarzania i pakiet awaryjny | Dostęp do instrukcji również podczas niedostępności Hexory |

Etapy 9 i 10 można przyspieszyć na życzenie użytkownika. Plan zakłada samodzielną pracę administratora. Kartoteka pracowników, współpraca zespołowa, synchronizacja z innymi systemami i AI pozostają poza tym zakresem.

## Etap 6 zakończony

- [x] **6.1. Model i zgodność danych.** Prześledzić użycie `Asset.Location` w [modelu](../HexoraITApi/HexoraIT.Api/Domain/Entities/Core.cs), [serwisie zasobów](../HexoraITApi/HexoraIT.Api/Application/AssetService.cs), historii, archiwum, PDF, wyszukiwarce i demo. Zaprojektować identyfikatory miejsc w obrębie organizacji, obsługę pustych poziomów i blokadę cykli. Zachować odczyt starych opisów.
- [x] **6.2. Widok lokalizacji.** Osobne okno z wyszukiwaniem, drzewem, licznikami, filtrem opisów i nieprzypisanych.
- [x] **6.3. Przenosiny.** Wybór z listy albo pusta lokalizacja. Przenoszenie zbiorcze z podglądem, zmiana nazwy miejsca bez przeglądu i usuwanie pustych miejsc.
- [x] **6.4. Karta sprzętu.** Zdjęcia z powiązanych plików, sugerowane i własne parametry, numer i wartość z księgi.
- [x] **6.5. Odbiór.** Użytkownik potwierdził wygląd i działanie.

## Etap 7 i punkt wznowienia

W Zasobach dostępne są PDF etykiet i spis z natury. Wykonano testy usług i przeglądarki z symulacją aparatu. Do weryfikacji pozostaje fizyczna etykieta na telefonie po HTTPS z rzeczywistym API. Sprawdź dwa urządzenia z jednym numerem, powtórny skan, wznowienie na telefonie, raport CSV i korektę po zamknięciu. Etap 8 pomijamy. Po odbiorze etapu 9 i PDF następny jest etap 10.

## Jak zakończyć kolejną sesję

1. Zastosować [wspólne kryteria odbioru](roadmap.md#wspólne-kryteria-ukończenia-każdego-etapu) i [zasady projektu](development.md). Zachować spójność interfejsu, tłumaczenia PL i EN, tryb demo, obsługę klawiatury, granice organizacji i ochronę sekretów.
2. Zapisać wyniki testów .NET z izolowanym PostgreSQL, testów frontendu, lint i kompilacji. Rozróżnić próby w demo i z rzeczywistym API. Sprawdzić szerokości 360 i 1440 px. Wskazać pominięte testy i stan migracji.
3. Zaktualizować zadania w roadmapie, bieżący stan w `stan-prac.md` oraz punkt wznowienia w tym pliku. Zachować rozróżnienie między implementacją, weryfikacją użytkownika i wdrożeniem.
4. W przekazaniu podać datę, ostatni ukończony krok, otwarte uwagi, istotne pliki, decyzje użytkownika i pierwszą czynność na następną rozmowę. Nie zapisywać danych dostępowych.
