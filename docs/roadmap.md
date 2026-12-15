# HexoraIT – plan rozwoju

Wersja robocza z 14 grudnia 2026 r. Kolejność jest propozycją do planowania wydań. Terminy i osoby odpowiedzialne pozostają do ustalenia.

**Cel pierwszego wydania** – administrator otwiera kartę urządzenia, znajduje właściwą instrukcję, rejestruje awarię i widzi ją później w historii tego urządzenia. Zmiana nazwy sprzętu nie zrywa powiązań.

## Kolejność prac

| Priorytet | Etapy | Oczekiwany rezultat |
|---|---|---|
| P0 – najpilniejsze poprawki | 1 | Karta zasobu pokazuje wiarygodne informacje |
| P1 – najbliższe wydania | 2–4 | Dokumentacja jest powiązana z pracą zespołu, a obowiązki trafiają do planu dnia |
| P2 – kolejne rozszerzenia | 5–8 | Zespół pilnuje aktualności instrukcji, odtwarzania danych i terminów usług |
| P3 – zależnie od potrzeb firm | 9–12 | Obsługa pracowników, majątku, infrastruktury fizycznej i wielu klientów |
| P4 – do późniejszej oceny | 13–14 | Synchronizacja z innymi systemami i asystent dokumentacji |

W ramach etapu zadania są ułożone od najważniejszych. Pierwsze wydanie obejmuje etapy 1–2. Kolejne etapy można wydawać osobno. Przy rozpoczęciu prac dopisz wykonawcę i odnośnik do zadania. Zaznacz pole po sprawdzeniu wyniku. Po wydaniu dopisz datę i wersję.

## 1. P0 – poprawki karty zasobu

W [karcie zasobu](../HexoraITWeb/src/components/AssetDetails.tsx) wykorzystano istniejące przypisania planów i gwarancji. Zakładki historii i dokumentacji pozostają ukryte do czasu wdrożenia etapu 2.

- [x] Usunąć przypadkowe sugestie i pokazywać wyłącznie powiązania potwierdzone danymi.
- [x] Przekazywać identyfikator celu przy nawigacji. Sprawdzić cofanie, odświeżenie strony i otwieranie bezpośredniego linku.
- [x] Ukryć niedostępne akcje. Rozróżnić ładowanie, błąd pobierania i brak widocznych wpisów. Zachować zakładkę powiązanych zmian IT.
- [x] Dodać [test regresji](../HexoraITWeb/scripts/check-asset-details.mjs) dla organizacji z co najmniej czterema urządzeniami sieciowymi i zasobem bez powiązań. Sprawdzono w trybie demo w Edge przy 1440 i 360 px.
- [x] Powtórzono odbiór z API i PostgreSQL 17 w Edge przy 1440 i 360 px. Właściciel widział przypisany plan i gwarancję. Konto z odczytem zasobów i planów widziało wyłącznie plan. Sprawdzono także bezpośredni adres niedostępnej zakładki zmian.

**Odbiór.** Dodanie urządzenia sieciowego nie zmienia listy powiązań innych zasobów. Każdy widoczny odnośnik otwiera właściwy rekord.

## 2. P1 – karta zasobu i trwałe powiązania

Wykorzystać istniejące relacje operacji, gwarancji, adresów IP i planów. Najpierw porównać [modele API](../HexoraITApi/HexoraIT.Api/Domain/Entities/Core.cs), [operacje](../HexoraITApi/HexoraIT.Api/Domain/Entities/Operations.cs) i [typy frontendu](../HexoraITWeb/src/api/types.ts).

- [x] Ujednolicić [zasady powiązań zasobów](api/overview.md#zależności-między-urządzeniami). Blokować duplikaty oraz połączenia między organizacjami.
- [x] Rozszerzyć ewidencję do 20 typów zasobów i dodać przejście z kolumny Zasób w module Sieci do karty urządzenia.
- [x] Powiązać incydenty z zasobami przez identyfikatory. Dotychczasowe nazwy systemów pozostają w oddzielnym polu. Użytkownik wybiera urządzenia z ewidencji, bez automatycznego dopasowania nazw.
- [x] Rejestrować incydent z karty urządzenia przez istniejący formularz i wyświetlać go na kartach wszystkich wskazanych zasobów. Zachować powiązania po zmianie nazwy i przy edycji przez osoby z ograniczonym dostępem.
- [x] Udostępnić nawigację w obie strony dla istniejących przypisań planów i gwarancji. Źródłami powiązań pozostają `Plan.AssetIds` i `WarrantyItem.AssetId`. Otwarcie zasobu zachowuje niezapisane zmiany planu.
- [x] Udostępnić zakładanie zadania z karty urządzenia i przejście z podglądu zadania do przypisanych zasobów. Zachować projekt oraz powiązania po zmianie statusu.
- [x] Powiązać artykuły bazy wiedzy z zasobami przez identyfikatory. Udostępnić zakładkę Dokumentacja, tworzenie artykułu z karty urządzenia i przejście z artykułu do urządzeń.
- [x] Udostępnić wybór zasobów w module Pliki, przejście do urządzeń oraz podgląd i pobieranie przypisanych plików z karty urządzenia. Zachować powiązania przy zmianie nazwy, folderu i zawartości.
- [x] Udostępnić zakładkę Zależności i relacje „działa na”, „zależy od” i „łączy się przez”. Wyświetlać relację odwrotną z tego samego wpisu oraz uwzględniać zależności w dokumentacji i archiwum organizacji.
- [x] Zbudować oś czasu z dostępnych zdarzeń organizacji i operacji. Dla nowych zmian zapisywać autora, czas i zmienione pola z pominięciem sekretów. Oznaczyć początek dostępnej historii.
- [x] Pokazać poprzednie i nowe wartości zmienionych pól zasobu, w tym kolejne lokalizacje. Dla notatek pozostawić tylko nazwę pola.
- [x] Dodać właściciela technicznego i krytyczność. Zachować dotychczasowy opis właściciela przy migracji.

**Odbiór.** Po zmianie nazwy serwera jego incydent, instrukcja i zadanie pozostają dostępne z karty. Odpięcie instrukcji zachowuje artykuł. Użytkownik bez dostępu do artykułu nie widzi jego tytułu ani śladu w liczniku.

## 3. P1 – cykliczne obowiązki administratora

- [ ] Oddzielić definicję harmonogramu od historii wykonań. Obsłużyć dni robocze, tygodnie, miesiące, strefę czasową organizacji, termin i wstrzymanie cyklu.
- [ ] Powiązać wykonawcę i zastępcę z kontami. Zachować istniejące przypisania tekstowe. Dodać kolejkę obowiązków bez wykonawcy.
- [ ] Generować jedno wystąpienie na termin, również po restarcie API. Ustalić sposób prezentacji zaległości po przerwie i sprawdzić zmianę czasu.
- [ ] Zapisywać wynik, komentarz i opcjonalny dowód. Wymagać uzasadnienia pominięcia. Przy niepowodzeniu umożliwić utworzenie powiązanego incydentu.
- [ ] Podłączyć [katalog operacji IT](it-operations-catalog.md). Pilotaż objąć kontrolą backupu, testem odtworzenia i przeglądem dostępów. Przy wymaganym zatwierdzeniu zaczekać na decyzję.

**Odbiór.** Dwukrotne uruchomienie generatora nie powiela zadania. Edycja harmonogramu pozostawia wcześniejsze wyniki bez zmian. Nieudana kontrola prowadzi do konkretnego incydentu.

## 4. P1 – Mój dzień, kalendarz i powiadomienia

- [ ] Rozszerzyć istniejący pulpit o widok osobisty z zaległościami, pracą na dziś, incydentami i decyzjami do zatwierdzenia.
- [ ] Dodać akcje wykonania, przekazania i odłożenia przypomnienia. Odłożenie przypomnienia zachowuje pierwotny termin.
- [ ] Połączyć w kalendarzu zadania, zmiany, audyty, umowy, gwarancje i licencje. Zacząć od agendy i tygodnia, następnie dodać miesiąc i eksport iCalendar.
- [ ] Rozszerzyć istniejące powiadomienia SMTP o centrum w aplikacji, preferencje, podsumowanie dzienne i ochronę przed powtórną wysyłką.
- [ ] Generować podsumowanie dyżuru z otwartych spraw, zmian i zaległych kontroli.

**Odbiór.** Wykonanie kontroli z pulpitu aktualizuje kalendarz i historię. Po zamknięciu sprawy kolejne przypomnienie nie jest wysyłane.

## 5. P2 – aktualność dokumentacji i procedury krok po kroku

- [ ] Dodać właściciela artykułu, datę weryfikacji, termin przeglądu oraz stany szkicu, akceptacji, publikacji i wycofania.
- [ ] Zapisywać wersje treści, różnice i uzasadnienie zmian. Przywracanie powinno tworzyć kolejną wersję.
- [ ] Po istotnej zmianie powiązanego zasobu utworzyć jeden przegląd dokumentu. Pozwolić potwierdzić aktualność bez zmiany treści.
- [ ] Umożliwić tworzenie szkicu artykułu z rozwiązania incydentu. Przed publikacją zweryfikować treść i zakres widoczności.
- [ ] Dodać wykonywalne procedury z krokami, odpowiedzialnymi osobami, potwierdzeniami i raportem. Zachować wersję instrukcji użytej podczas wykonania.

**Odbiór.** Zmiana IP zgłasza do przeglądu powiązaną instrukcję. Opublikowanie nowej wersji nie zmienia raportu z wcześniej wykonanej procedury.

## 6. P2 – kopie zapasowe i testy odtworzenia

- [ ] Utworzyć rejestr polityk obejmujący zasoby, zakres danych, harmonogram, retencję, lokalizację kopii, odpowiedzialność i procedurę odtworzenia.
- [ ] Zapisać dopuszczalną utratę danych w czasie (RPO) i docelowy czas przywrócenia (RTO). Oddzielić wynik wykonania kopii od wyniku testu przywracania.
- [ ] Generować kontrole i testy przez mechanizm z etapu 3. Rejestrować dowód, datę, źródło informacji, rzeczywisty czas i punkt odtworzenia.
- [ ] Pokazywać brak ochrony, brak danych, zaległe testy i przekroczenia celów. Umożliwić utworzenie działania naprawczego.

**Odbiór.** Poprawna kopia bez testu nadal ma widoczny brak testu. Odtworzenie w 6 godzin przy celu 4 godzin pokazuje przekroczenie o 2 godziny.

## 7. P2 – domeny, certyfikaty i usługi zewnętrzne

- [ ] Dodać rejestr domen, certyfikatów i subskrypcji z dostawcą, właścicielem, usługami, terminem, kosztem i sposobem odnowienia.
- [ ] Wykorzystać kalendarz i progi przypomnień. Powiązać odnowienie z istniejącym formularzem wymiany certyfikatu.
- [ ] Zachować historię kolejnych odnowień. Wskazywać instrukcję i uprawniony wpis w sejfie bez kopiowania danych dostępowych.

**Odbiór.** Po odnowieniu certyfikatu wcześniejszy termin znika z aktywnych przypomnień, a historia wymiany pozostaje dostępna.

## 8. P2 – usługi biznesowe i ciągłość działania

- [ ] Opisać usługę, działy korzystające, właścicieli, godziny działania, dostawców, umowy, zależności i cele odtworzenia.
- [ ] Wyświetlać potencjalny wpływ awarii lub planowanej zmiany wraz ze ścieżką zależności. Obsłużyć cykle, redundancję i niepełne dane.
- [ ] Ostrzegać o nakładających się oknach serwisowych dla zależnych usług oraz okresach zakazu zmian.
- [ ] Połączyć scenariusze awaryjne z kolejnością odtwarzania, kontaktami, procedurami i wynikami ćwiczeń.
- [ ] Przygotować szyfrowany pakiet awaryjny do użycia poza Hexorą. Domyślnie wykluczyć sekrety, pokazać zakres przed eksportem i rejestrować pobranie.

**Odbiór.** Dla przykładowego ERP można prześledzić zależność od hosta przez maszynę wirtualną i znaleźć instrukcję przywrócenia. Zespół otwiera wyeksportowany pakiet bez dostępu do serwera Hexory.

## 9. P3 – kompletność dokumentacji i działania naprawcze

- [ ] Zdefiniować wymagane dane według typu i krytyczności zasobu. Uwzględnić wyjątki z uzasadnieniem i datą ponownego przeglądu.
- [ ] Pokazać braki według właściciela, możliwość przejścia do rekordu i utworzenia zadania bez duplikatów.
- [ ] Podawać liczbę spełnionych i ocenianych wymagań, pominięte reguły oraz trend. Wynik opisuje kompletność zapisów i nie potwierdza bezpieczeństwa firmy.
- [ ] Powiązać ustalenia audytowe z odpowiedzialną osobą, terminem, dowodem poprawki i ponowną weryfikacją.

**Odbiór.** Uzupełnienie brakującej procedury usuwa konkretny brak. Użytkownik może odtworzyć sposób obliczenia wyniku z widocznych reguł.

## 10. P3 – pracownicy, sprzęt i dostępy

- [ ] Oddzielić kartotekę pracowników firmy od kont Hexory. Powiązać działy, przełożonych, sprzęt, licencje i dostępy.
- [ ] Przygotować profile stanowisk oraz listy czynności przy zatrudnieniu, zmianie stanowiska i odejściu. Wykorzystać istniejące operacje nadawania i odbierania dostępów.
- [ ] Dodać protokoły wydania i zwrotu PDF, historię przypisań oraz przekazanie odpowiedzialności za dokumenty i usługi.
- [ ] Uwzględnić dostęp czasowy, konta usługowe i dostawców w okresowych przeglądach uprawnień.

**Odbiór.** Przy odejściu pracownika lista rozliczeń wynika z jego przydziałów. System wskazuje niezwrócony sprzęt, niepotwierdzone odebranie dostępów i usługi bez następcy.

## 11. P3 – infrastruktura fizyczna i cykl życia sprzętu

- [ ] Dodać hierarchię lokalizacji, zdjęcia i własne pola dla typów urządzeń.
- [ ] Wprowadzić etykiety QR, mobilne potwierdzanie obecności, rozbieżności inwentaryzacyjne i magazyn części.
- [ ] Rejestrować naprawy, koszty, koniec wsparcia producenta i plan wymiany urządzeń.
- [ ] Dodać edytor szaf RACK z zajętością jednostek U, stroną montażu i zasilaniem. Powiązać porty, gniazda, przewody oraz VLAN-y z diagramem sieci.

**Odbiór.** Skan etykiety wymaga uprawnień. Można prześledzić połączenie od gniazda do portu przełącznika i wykryć konflikt zajętości szafy.

## 12. P3 – praca zespołu i obsługa wielu klientów

- [ ] Dodać komentarze, wzmianki, obserwowanie rekordów i zapisane filtry.
- [ ] Rozszerzyć widok dnia o wiele organizacji z wyraźnym oznaczeniem klienta przy każdej akcji.
- [ ] Przygotować kreator przejęcia infrastruktury klienta z szablonem organizacji, listą braków i raportem otwarcia.
- [ ] Powiązać czas pracy z zadaniami, incydentami i umowami. Rozbudować raport klienta o wykonane czynności, wykorzystane godziny i rekomendacje.

**Odbiór.** Administrator obsługujący dwie firmy może planować dzień wspólnie i wygenerować osobny raport dla każdej z nich. Odebranie uprawnień usuwa dostęp do danych danej firmy.

## 13. P4 – integracje i automatyczne aktualizacje

- [ ] Wybrać pilotaż na podstawie najczęściej przepisywanych danych, np. wyniki kopii z Veeam albo inwentarz maszyn z Proxmox.
- [ ] Zacząć od odczytu, podglądu różnic i zatwierdzania konfliktów. Zapisywać źródło, identyfikator zewnętrzny, czas synchronizacji i błędy.
- [ ] Po pilotażu ocenić integracje z katalogami pracowników, Microsoft 365, monitoringiem, NetBox, systemami zgłoszeń i komunikatorami.

**Odbiór.** Ponowny import tych samych danych nie tworzy duplikatów. Awaria integracji nie usuwa rekordów, a ręczne zmiany pozostają chronione.

## 14. P4 – opcjonalny asystent dokumentacji

- [ ] Zacząć od wyszukiwania odpowiedzi z odnośnikami do dostępnych źródeł. Wykluczyć sekrety i uwzględniać zmiany uprawnień.
- [ ] Ocenić obsługę modeli lokalnych, podsumowania historii zasobów i szkice artykułów z incydentów. Publikację pozostawić człowiekowi.

**Odbiór.** Przy braku źródeł asystent informuje o braku danych. Testy obejmują pytania o inną organizację i dokument po cofnięciu dostępu.

## Wspólne kryteria ukończenia każdego etapu

Przed wydaniem sprawdzić poniższe punkty w zakresie zmiany. Przy pominięciu punktu zanotować przyczynę w opisie wydania.

- [ ] API sprawdza organizację oraz uprawnienia do każdego rekordu, także przy wyszukiwaniu, eksporcie, powiadomieniach i agregacji danych.
- [ ] Migracja zachowuje istniejące dane. Sprawdzono starsze archiwum, eksport i ponowny import wraz z relacjami oraz sposób wycofania wydania.
- [ ] Frontend obsługuje brak danych, błąd i ponowienie operacji. Zaktualizowano tłumaczenia, tryb demo, ukrywanie modułów i nawigację klawiaturą.
- [ ] Uwzględniono historię aktywności, wyszukiwarkę, PDF i raporty klienta. Logi oraz historia nie zawierają sekretów.
- [ ] Dodano testy API i interfejsu dla scenariusza odbioru, odmowy dostępu i regresji. Sprawdzono wariant z rzeczywistym API.
- [ ] Zaktualizowano [opis API](api/overview.md), [instrukcję użytkownika](../HexoraITWeb/src/content/instrukcja-obslugi.md) i odpowiednie README zgodnie z [zasadami rozwoju](development.md).
