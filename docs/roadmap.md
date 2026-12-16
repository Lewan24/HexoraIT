# HexoraIT – plan rozwoju

Aktualizacja z 16 grudnia 2026 r. Plan zakłada, że jedna osoba prowadzi dokumentację, sprawdza sprzęt i obsługuje awarie. Każdy nowy etap ma być użyteczny bez kartoteki pracowników, przydzielania zadań, drugiego zatwierdzającego i połączenia z zewnętrznym systemem. Istniejące uprawnienia i izolacja organizacji pozostają w mocy.

Przy wznowieniu projektu skorzystaj z [planu na kolejne rozmowy](kontynuacja.md) i [zapisu stanu prac](stan-prac.md).

## Kolejność prac

| Priorytet | Etapy | Oczekiwany rezultat |
|---|---|---|
| Odebrane | 1, 2, 5 i 6 | Użytkownik potwierdził działanie. |
| Do odbioru | 7 i 9 | Etykiety i spis na telefonie, odnowienia usług i rozszerzony eksport PDF. |
| Pominięte | 10–11 | Decyzja użytkownika z 16 grudnia 2026 r. |
| Do odbioru | 12 | Szafy, lokalizacje, montaż w U, patchpanele i opisy portów. |
| Następny etap rozwoju | 13 | Administrator ustala, które usługi zależą od danego urządzenia i jak je przywrócić. |
| Odłożone | 3, 4 i 8 | Naprawy i koszty sprzętu, cykliczne obowiązki, Mój dzień, kalendarz i powiadomienia pozostają poza planem wdrożenia. |

Numeracja od punktu 6 odpowiada nowej kolejności. Etap 8 odłożono decyzją użytkownika. Terminy wykorzystują istniejący pulpit, ręczne daty i historię wpisów. Nie wymagają etapów 3 i 4.

Po sprawdzeniu wyniku zaznacz odpowiednie pole. Po wydaniu dopisz datę i wersję.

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

## Rozszerzenia ewidencji i sejfu

- [x] Księga inwentarzowa z własnymi polami, numerami w obrębie organizacji, historią i powiązaniami z urządzeniami.
- [x] Pięć statusów użytkowania i naprawy sprzętu.
- [x] Zbiorcze przenoszenie zaznaczonych haseł do kosza.

**Decyzja użytkownika z 15 grudnia 2026 r.** Etapy 3 i 4 odłożono. Użytkownik zaakceptował etap 5 i zlecił rozpoczęcie etapu 6.

## 3. Cykliczne obowiązki administratora – odłożone

Wrócić do planowania dopiero po potwierdzeniu potrzeby generowania cyklicznych zadań.

## 4. Mój dzień, kalendarz i powiadomienia – odłożone

Wrócić do planowania dopiero po potwierdzeniu potrzeby wspólnego widoku terminów lub przypomnień poza pulpitem.

## 5. P2 – aktualność dokumentacji i procedury krok po kroku

- [x] Dodać właściciela artykułu, datę weryfikacji, termin przeglądu oraz stany szkicu, akceptacji, publikacji i wycofania.
- [x] Zapisywać wersje treści, różnice i uzasadnienie zmian. Przywracanie powinno tworzyć kolejną wersję.
- [x] Po istotnej zmianie powiązanego zasobu utworzyć jeden przegląd dokumentu. Pozwolić potwierdzić aktualność bez zmiany treści.
- [x] Umożliwić tworzenie szkicu artykułu z rozwiązania incydentu. Przed publikacją zweryfikować treść i zakres widoczności.
- [x] Dodać wykonywalne procedury z krokami, odpowiedzialnymi osobami, potwierdzeniami i raportem. Zachować wersję instrukcji użytej podczas wykonania.
- [x] Udostępnić ręczny termin, cykl w dniach i kafelek „Przeglądy dokumentacji” na pulpicie z wyprzedzeniem 30 dni.

**Odbiór.** Zmiana IP zgłasza do przeglądu powiązaną instrukcję. Opublikowanie nowej wersji nie zmienia raportu z wcześniej wykonanej procedury.

## 6. Lokalizacje i karta sprzętu

- [x] Dodać strukturę lokalizacji organizacji, np. obiekt → budynek → piętro → pomieszczenie → miejsce. Pozwolić pominąć zbędne poziomy.
- [x] Pokazać dotychczasowe tekstowe lokalizacje i ich liczebność. Umożliwić ręczne przyporządkowanie do nowych miejsc z podglądem zmian. Zachować oryginalny opis i historię.
- [x] Dodać widok sprzętu w lokalizacji, filtry, listę urządzeń bez przyporządkowania i przenoszenie wielu zaznaczonych urządzeń. Zapisać poprzednie i nowe miejsce oraz datę.
- [x] Umożliwić przypięcie zdjęcia sprzętu z modułu Pliki i zdefiniowanie pól według typu urządzenia, np. RAM i procesor laptopa. Numer oraz wartość nadal pobierać z księgi.
- [x] Przy przeniesieniu korzystać z istniejącego oznaczania dokumentacji do przeglądu.
- [x] Rozbudować listę ścieżek o rozwijane drzewo. Dodać zmianę nazwy miejsca z aktualizacją ścieżek bez oznaczania instrukcji do przeglądu.

**Odbiór.** Dwa laptopy przeniesione jednym działaniem są widoczne w nowym pokoju. Każdy ma historię obu lokalizacji. Numer z księgi i wcześniejsze wpisy historii pozostają bez zmian.

## 7. Etykiety QR i inwentaryzacja z telefonu

- [x] Generować pojedyncze etykiety i arkusze PDF dla wybranych zasobów. Na etykiecie podać nazwę urządzenia i dostępny numer inwentarzowy. Kod prowadzi do konkretnego zasobu przez trwały identyfikator, także gdy kilka urządzeń dzieli jeden numer inwentarzowy.
- [x] Rozpoczynać spis dla lokalizacji lub wybranych urządzeń. Zachować listę oczekiwaną na dzień rozpoczęcia. Oddzielić sprzęt fizyczny od maszyn wirtualnych.
- [x] Umożliwić skanowanie telefonem, ręczne wyszukanie i wznowienie spisu. Rozróżniać urządzenia potwierdzone, brakujące, dodatkowe i znalezione w innym miejscu.
- [x] Pokazać rozbieżności przed zmianą ewidencji, wymagać potwierdzenia korekt i zapisać zamknięty raport PDF lub CSV.

**Odbiór.** Powtórny skan nie zawyża wyniku. Dwa urządzenia z jednym numerem można sprawdzić oddzielnie. Skan bez uprawnień nie ujawnia danych. Raport zachowuje stan sprzed korekty.

## 8. Naprawy, koszty i wycofywanie sprzętu

- [ ] Rejestrować usterkę, daty wysyłki i powrotu, serwis, numer zgłoszenia, koszt, wynik i załączniki. Rozróżnić naprawy gwarancyjne i pogwarancyjne. Powiązać wpis z gwarancją, incydentem i zasobem.
- [ ] Przy otwarciu i zamknięciu naprawy proponować odpowiednią zmianę istniejącego statusu urządzenia. Zachować historię napraw i przestojów.
- [ ] Zestawiać koszt zakupu i napraw. Przy wpisach zbiorczych używać wartości jednostkowej. Pokazać datę zakupu, datę przyjęcia, wiek urządzenia, koniec gwarancji, koniec wsparcia producenta i planowaną datę wymiany.
- [ ] Dodać wycofanie z datą, przyczyną i dokumentem. Zachować historię i wykluczyć wycofany sprzęt z nowych spisów.

**Odbiór.** Dwie naprawy za 150 i 300 zł dają 450 zł kosztów serwisowych jednego urządzenia. Wycofanie zachowuje wcześniejsze raporty i nie usuwa pozostałych urządzeń z tego samego wpisu księgi.

## 9. Domeny, certyfikaty i usługi zewnętrzne

- [x] Zapisać domenę, certyfikat, hosting lub abonament, dostawcę, koszt, okres rozliczeniowy, termin i sposób odnowienia. Dla domen uwzględnić rejestratora i serwery DNS, a dla certyfikatów wystawcę, objęte domeny i miejsca instalacji. Wykorzystać istniejące umowy i licencje.
- [x] Pokazać na pulpicie terminy przekroczone i nadchodzące z przejściem do wpisu. Rozróżnić datę wypowiedzenia, odnowienia i wygaśnięcia.
- [x] Rejestrować odnowienie z poprzednią i nową datą oraz kosztem. Powiązać instrukcję, zasób i dostępny wpis sejfu bez kopiowania sekretów.

**Odbiór.** Po odnowieniu certyfikatu pulpit uwzględnia nowy termin. Historia zachowuje poprzednią datę i cenę. Automatyczne odnowienie wymaga potwierdzenia wyniku.

## 10. Kopie zapasowe i testy odtworzenia

- [ ] Przypisać do zasobów zakres danych, oprogramowanie, częstotliwość kopii, retencję, źródło, miejsce przechowywania, informację o szyfrowaniu i procedurę odtworzenia. Rozróżniać kopie lokalne i zewnętrzne.
- [ ] Oddzielnie zapisywać wynik kopii i wynik próby przywrócenia, datę, dowód oraz faktycznie odzyskany punkt w czasie. Umożliwić ręczne wprowadzenie wyników.
- [ ] Określić dopuszczalną utratę danych w czasie (RPO) i docelowy czas odtworzenia (RTO). Porównać je z pomiarami.
- [ ] Ustawić termin kolejnego testu ręcznie lub według odstępu w dniach. Na pulpicie pokazać zasoby bez ochrony, brak potwierdzenia, zaległe testy i przekroczenia celów.

**Odbiór.** Poprawna kopia bez testu nadal ma widoczny brak testu. Przywracanie przez 6 godzin przy celu 4 godzin wskazuje przekroczenie o 2 godziny. Wynik można zapisać bez integracji z narzędziem backupowym.

## 11. Kompletność dokumentacji

- [ ] Definiować wymagane pola, dokumenty i powiązania według typu oraz krytyczności. Pozwolić oznaczyć uzasadniony wyjątek z datą ponownego sprawdzenia.
- [ ] Pokazywać brakujące dane i potencjalne duplikaty z bezpośrednim przejściem do poprawy. Uwzględnić lokalizację, numer inwentarzowy, gwarancję, instrukcję i ochronę danych tam, gdzie mają zastosowanie.
- [ ] Na pulpicie podać liczby spełnionych i ocenionych wymagań, wyjątki i trend. Umożliwić eksport listy braków. Wynik mierzy kompletność zapisów.

**Odbiór.** Maszyna wirtualna nie traci punktów za brak etykiety fizycznej. Uzupełnienie brakującej instrukcji usuwa pozycję z listy. Użytkownik może odtworzyć wynik na podstawie dostępnych reguł.

## 12. Szafy RACK i porty

- [x] Umieścić szafę w lokalizacji i prowadzić jeden układ jednostek U. Wykrywać kolizje przy montażu i zmianie pozycji.
- [x] Montować switche zarządzalne i niezarządzalne. Dodawać patchpanele bezpośrednio w szafie.
- [x] Pokazać ponumerowane porty, ich stan i opisy pomieszczeń. Udostępnić edycję portów oraz eksport układu do CSV.
- [x] Dodać przeciąganie urządzeń i paneli między jednostkami U, menu pod prawym przyciskiem myszy oraz dymki z opisami portów.
- [ ] Sprawdzić ostatnią wersję w przeglądarce przy użyciu myszy i dotyku. Przenieść urządzenie, spróbować upuścić je na zajęte U i odświeżyć widok po udanym zapisie. Sprawdzić położenie menu i dymku przy krawędzi ekranu.
- [x] Przenieść demontaż do menu urządzenia i potwierdzać operacje, które mogą usunąć konfigurację.

**Odbiór.** Administrator wskazuje port w szafie i widzi opis pokoju. Może zmienić opis, stan i liczbę portów. Anulowanie zmniejszenia liczby portów lub usunięcia panelu zachowuje dane.

## 13. Zależności usług i dokumentacja awaryjna

- [ ] **13.1. Karta usługi.** Opisać usługę, np. ERP, przez powiązane zasoby, umowy, dostawców i instrukcje. Wykorzystać istniejące relacje między urządzeniami.
- [ ] **13.2. Wpływ awarii.** Pokazać wpływ awarii na usługi, ścieżkę zależności, brakujące dane i redundancję. Zabezpieczyć widok przed zapętleniem.
- [ ] **13.3. Instrukcja odtworzenia.** Zapisać kolejność uruchamiania zależnych elementów, przypisać procedurę i opisać sposób sprawdzenia działania usługi. Ten zakres można zrealizować niezależnie od pominiętego etapu 10.
- [ ] **13.4. Pakiet awaryjny.** Przygotować szyfrowany pakiet do otwarcia poza Hexorą z podglądem zakresu i rejestrem pobrania. Uwzględnić krytyczne zasoby, adresację, schematy, instrukcje, informacje o kopiach i kontakty serwisowe. Wykluczyć sekrety.

**Odbiór.** Administrator przechodzi od hosta przez maszynę wirtualną do ERP i znajduje instrukcję odtworzenia. Po wyłączeniu dostępu do serwera Hexory nadal może otworzyć przygotowaną kopię instrukcji.

## Pomysły poza bieżącym planem

Kartoteka pracowników, obsługa zatrudnienia i odejścia, przekazywanie odpowiedzialności, dyżury, komentarze, wzmianki, rozliczanie pracy zespołu i wspólny widok wielu klientów wrócą do oceny po zgłoszeniu konkretnej potrzeby. Osobno odłożono synchronizację z zewnętrznymi systemami oraz asystenta AI. Żaden z tych pomysłów nie jest warunkiem ukończenia etapów 6–13.

## Wspólne kryteria ukończenia każdego etapu

Przed wydaniem sprawdzić poniższe punkty w zakresie zmiany. Przy pominięciu punktu zanotować przyczynę w opisie wydania.

- [ ] API sprawdza organizację oraz uprawnienia do każdego rekordu, także przy wyszukiwaniu, eksporcie i agregacji danych.
- [ ] Migracja zachowuje istniejące dane. Sprawdzono starsze archiwum, eksport i ponowny import wraz z relacjami oraz sposób wycofania wydania.
- [ ] Frontend obsługuje brak danych, błąd i ponowienie operacji. Zaktualizowano tłumaczenia, tryb demo, ukrywanie modułów i nawigację klawiaturą.
- [ ] Uwzględniono historię aktywności, wyszukiwarkę, PDF i raporty danego modułu. Logi oraz historia nie zawierają sekretów.
- [ ] Dodano testy API i interfejsu dla scenariusza odbioru, odmowy dostępu i regresji. Sprawdzono wariant z rzeczywistym API.
- [ ] Zaktualizowano [opis API](api/overview.md), [instrukcję użytkownika](../HexoraITWeb/src/content/instrukcja-obslugi.md) i odpowiednie README zgodnie z [zasadami rozwoju](development.md).
