# HexoraIT — instrukcja obsługi

Przewodnik dla nowych użytkowników, administratorów systemu i opiekunów organizacji.

Nazwy zakładek i przycisków podano dla polskiej wersji interfejsu. Dostępne funkcje zależą od Twojej roli i ustawień instalacji.

## Spis treści

1. [Użytkownik — codzienna praca](#1-użytkownik--codzienna-praca)
2. [Administrator systemu — zarządzanie kontami](#2-administrator-systemu--zarządzanie-kontami)
3. [Opiekun organizacji — organizacje, osoby i uprawnienia](#3-opiekun-organizacji--organizacje-osoby-i-uprawnienia)
4. [Operacje i zmiany IT](#4-operacje-i-zmiany-it)
5. [Przestrzeń audytów](#5-przestrzeń-audytów)
6. [Najczęstsze pytania](#6-najczęstsze-pytania)

## 1. Użytkownik — codzienna praca

### Do czego służy system?

HexoraIT gromadzi dokumentację infrastruktury IT: urządzenia, sieci, hasła, pliki, instrukcje oraz informacje o bieżących pracach. Dane są podzielone na **organizacje**, czyli osobne przestrzenie np. dla firm, klientów lub oddziałów.

To, co widzisz i możesz zmieniać, zależy od uprawnień w wybranej organizacji. Ta sama osoba może mieć różne role w różnych organizacjach.

### Pierwsze logowanie i orientacja na ekranie

1. Otwórz adres HexoraIT przekazany przez administratora.
2. Zaloguj się adresem e-mail i hasłem do swojego konta.
3. Sprawdź nazwę aktualnej organizacji w lewym panelu. Kliknij ją, aby wybrać inną dostępną organizację.
4. Wybierz zakładkę z menu po lewej stronie. Na małym ekranie rozwiń menu przyciskiem w nagłówku.
5. Skorzystaj z wyszukiwarki w górnym pasku, aby znaleźć dostępne dane. Wpisz co najmniej dwa znaki.
6. Na dole menu znajdziesz **Ustawienia** i, jeśli masz odpowiednią rolę, **Panel administratora**. Przycisk **Ustawienia organizacji** na górnym pasku otwiera dostosowanie organizacji i dokumentację PDF.
7. **Instrukcję obsługi** otworzysz przyciskiem na górnym pasku.
8. W **Ulubionych** domyślnie znajdziesz dostępne dla Ciebie opcje z listy **Zadania, Operacje i zmiany IT, Zasoby, Hasła, Pliki**. Kliknij gwiazdkę obok pozycji, aby dodać lub usunąć skrót. Przycisk **Zarządzaj ulubionymi** pozwala je wyłączyć, ponownie włączyć albo przywrócić domyślną kolejność. Wybór jest zapisywany dla konta w tej przeglądarce.

W **Ustawienia → Wygląd** zmienisz język i motyw. W **Ustawienia → Profil** możesz zmienić swoją nazwę, a w **Ustawienia → Bezpieczeństwo** — hasło, podając obecne i nowe hasło. Nowe hasło musi mieć co najmniej 15 znaków. Przycisk wylogowania znajduje się przy danych użytkownika i w górnym pasku.

### Jakie zakładki są dostępne?

| Zakładka | Do czego służy |
| --- | --- |
| Pulpit | Incydenty, zadania, terminy na najbliższe 30 dni, audyty do realizacji, operacje i zmiany IT, plany, ulubione kontakty i ostatnia aktywność. W trybie dostosowania można przeciągać lub ukrywać kafelki. Układ zapisuje się osobno dla użytkownika w każdej organizacji. |
| Zasoby | Ewidencja komputerów, serwerów, drukarek i pozostałych urządzeń. |
| Księga inwentarzowa | Numery, daty przyjęcia, ilości, wartości, dodatkowe pola i historia sprzętu. |
| Sieci | Dokumentacja sieci, podsieci i adresów IP. |
| Licencje | Informacje o licencjach oprogramowania i ich terminach. |
| Pliki | Przechowywanie i przeglądanie plików organizacji. |
| Hasła | Wpisy z danymi dostępowymi do urządzeń i usług. |
| Zadania | Lista prac do wykonania, ich priorytety i postęp. |
| Plany | Planowane zmiany i rozwój infrastruktury. |
| Incydenty | Dokumentowanie awarii i problemów. |
| Umowy i usługi | Umowy, załączniki, domeny, certyfikaty, hosting, abonamenty i historia odnowień. |
| Gwarancja | Ewidencja gwarancji sprzętu. |
| Grupy | Dokumentowanie grup infrastruktury, np. grup AD; role dostępu do HexoraIT ustawia się osobno. |
| Projekty sieci | Biblioteka plików JSON organizacji z odnośnikiem do Network Architect. Pobierz plik i zaimportuj go w edytorze. Po eksporcie dodaj nowy plik lub podmień zawartość istniejącego. |
| Baza wiedzy | Wspólne procedury, instrukcje i artykuły. |
| Prywatne notatki | Własne notatki użytkownika w kontekście organizacji. |
| Kontakty | Dane osób i firm związanych z infrastrukturą. |
| Przestrzeń audytów | Bieżące i zarchiwizowane audyty, wpisy, pliki i linki do materiałów. |
| Przeprowadź audyt | CyberAudit Studio do przygotowania i przeprowadzenia audytu. |

Nie wszystkie pozycje muszą być widoczne na Twoim koncie. Brak przycisku dodawania albo nieaktywny przycisk edycji może oznaczać dostęp tylko do odczytu.

### Przykład 1: znajdź i dodaj urządzenie

**Cel:** zarejestrowanie nowego laptopa. Dodawanie wymaga prawa zapisu do modułu **Zasoby**.

1. Wybierz właściwą organizację i otwórz **Zasoby**.
2. Sprawdź w wyszukiwarce, czy laptop jest już na liście. Możesz szukać po nazwie, IP, lokalizacji, właścicielu lub opiekunie technicznym. Dostępne są też filtry typu, statusu i krytyczności.
3. Kliknij **Dodaj zasób**.
4. Wypełnij formularz, np.:
   - nazwa zasobu: `LAP-BIURO-015`;
   - typ: **Laptop**;
   - status: wybierz wartość odpowiadającą stanowi urządzenia;
   - lokalizacja: `Biuro Warszawa`;
   - właściciel: `Anna Kowalska`;
   - opiekun techniczny: `Zespół wsparcia`;
   - krytyczność: **Średnia**;
   - opcjonalnie: adres IP, numer seryjny, tagi i notatki.
5. Kliknij **Utwórz zasób**. Nazwa, lokalizacja i właściciel są wymagane.
6. Odszukaj wpis i otwórz jego szczegóły, klikając nazwę lub ikonę oka. Ikona ołówka służy do edycji.
7. Jeśli masz dostęp do planów lub gwarancji, otwórz **Powiązane elementy**. Kliknij kafelek, aby otworzyć przypisany plan lub gwarancję. Przycisk Wstecz w przeglądarce przywróci kartę zasobu.
8. W formularzu planu lub szczegółach gwarancji kliknij nazwę powiązanego urządzenia z ikoną strzałki. Zasób otworzy się w nowej karcie. Możesz wrócić do formularza bez utraty wpisanych zmian.

Pole **Właściciel** zachowuje dotychczasowy opis osoby odpowiedzialnej za sprzęt. W polu **Opiekun techniczny** wpisz osobę lub zespół, który utrzymuje urządzenie. Żadne z tych pól nie nadaje uprawnień. **Krytyczność** określa wpływ awarii na pracę firmy. Jeżeli nie dokonano jeszcze oceny, pozostaw **Nieokreślona**.

**Efekt:** urządzenie pojawi się w ewidencji organizacji. Osoba mająca tylko odczyt może wyszukać i obejrzeć wpis, ale nie utworzy ani nie zmieni urządzenia.

**Jak zaplanować pracę przy urządzeniu**

Wybierz **Powiązane elementy → Dodaj zadanie**. W formularzu możesz przypisać projekt i zaznaczyć kolejne urządzenia. Po zapisaniu zadanie znajdziesz na karcie każdego z nich. Kliknij kafelek zadania, aby otworzyć podgląd i przejść do powiązanych zasobów.

W formularzu zadania wybierz **Dodaj zdjęcia**. Do jednego zadania można dołączyć maksymalnie 5 zdjęć JPEG, PNG lub WebP po 10 MB przed kompresją. Aplikacja zmniejszy duże zdjęcia i zapisze je jako JPEG. Kliknij miniaturę, aby otworzyć podgląd. Usunięcie załącznika zatwierdzisz, zapisując zmiany. W zgłoszeniach klienta zdjęcia dodane przez opiekuna widzi także autor zgłoszenia.

Zmiana statusu na zakończony zachowuje przypisania. Przed usunięciem urządzenia z ewidencji odznacz je w zadaniach i incydentach, również zakończonych.

**Jak zarejestrować awarię urządzenia**

W karcie urządzenia otwórz **Powiązane elementy** i wybierz **Zarejestruj incydent**. Urządzenie jest już zaznaczone. W polu **Powiązane zasoby** możesz wyszukać kolejne urządzenia po nazwie, adresie IP lub lokalizacji. Przy podobnych nazwach sprawdź adres IP. Systemy spoza ewidencji wpisz w polu **Dotknięte systemy**.

Po zapisie kliknij kafelek incydentu, aby otworzyć szczegóły. Zmiana nazwy urządzenia nie zrywa powiązania. Jeśli chcesz usunąć urządzenie z ewidencji, odznacz je wcześniej w powiązanych incydentach i zapisz zmiany. Jeżeli nie widzisz wszystkich tych wpisów, poproś opiekuna organizacji o sprawdzenie powiązań.

### Lokalizacje i przenoszenie urządzeń

1. W **Zasobach** wybierz **Lokalizacje**. W oknie wybierz **Wszystkie lokalizacje → Dodaj lokalizację**. Po zapisaniu budynku wybierz **Dodaj miejsce podrzędne**, aby utworzyć pokój. Możesz użyć od jednego do pięciu poziomów.
2. Wyszukaj miejsce albo rozwiń gałąź drzewa. Licznik przy budynku obejmuje także dostępny sprzęt z jego pomieszczeń. Kliknij **Pokaż zasoby**. Aby usunąć filtr, kliknij jego nazwę z krzyżykiem.
3. Przy tworzeniu i edycji urządzenia wybierz miejsce z listy albo pozostaw **Bez lokalizacji**. Dotychczasowy opis tekstowy pozostanie przy zapisie innych zmian. Po przypisaniu lub wyczyszczeniu pola pierwotny opis pozostaje w danych archiwalnych.
4. Aby zbiorczo przypisać sprzęt, wybierz **Lokalizacje → Dotychczasowe opisy** lub **Nieprzypisane**. Zaznacz do 200 urządzeń i kliknij **Przenieś do lokalizacji**. Wybierz cel lub **Bez lokalizacji**, sprawdź podgląd i potwierdź. Potrzebujesz prawa zapisu każdego urządzenia.
5. Przeniesienie oznacza powiązane instrukcje do przeglądu. Sama zmiana nazwy miejsca aktualizuje ścieżki bez takiego oznaczenia. Usunąć można tylko puste miejsce bez podlokalizacji.

### Parametry i zdjęcia sprzętu

W formularzu zasobu wybierz typ urządzenia. W sekcji **Parametry techniczne** skorzystaj z podpowiedzi, np. **Procesor** i **RAM** dla laptopa, lub dodaj własne pole. Możesz zapisać do 40 par nazw i wartości. Zmiana typu nie usuwa wpisanych parametrów. Numer i wartość jednostkowa pochodzą z księgi inwentarzowej.

W module **Pliki** powiąż zdjęcie z urządzeniem. Na karcie pojawią się miniatury maksymalnie trzech dostępnych zdjęć JPEG, PNG lub WebP do 8 MiB każde. Kliknij miniaturę, aby otworzyć podgląd. Pozostałe załączniki znajdziesz na karcie w zakładce plików.

### Etykiety QR i spis z natury

1. Otwórz HexoraIT pod adresem HTTPS dostępnym także z telefonu. Na karcie sprzętu wybierz ikonę **Etykieta QR PDF**. W **Zasobach** możesz też zaznaczyć do 200 urządzeń i pobrać **Etykiety QR PDF**. Jedna etykieta ma 64 × 32 mm. Przy większym wyborze na stronie A4 mieszczą się 24 etykiety, po trzy w rzędzie. Drukuj w skali 100%. Przed drukiem całej serii sprawdź jedną etykietę telefonem.
2. Kod otwiera kartę przez identyfikator urządzenia w danej organizacji. Dostęp wymaga zalogowania i uprawnień. Obok kodu jest nazwa, dostępny numer księgi i skrócony identyfikator. Zmiana adresu aplikacji lub import do nowej organizacji może wymagać ponownego wydruku.
3. W **Zasobach** zaznacz urządzenia lub zastosuj filtr lokalizacji. Bez zaznaczenia spis obejmuje wszystkie wyniki filtrów ze wszystkich stron. Wybierz **Spis z natury → Rozpocznij spis**. Limit wynosi 2000 urządzeń fizycznych. Maszyny wirtualne są pomijane.
4. Na telefonie zaloguj się na to samo konto i otwórz **Spis z natury** w tej samej organizacji. Wybierz **Miejsce sprawdzenia**, jeśli chcesz wykrywać różnice lokalizacji. Domyślne ustawienie potwierdza tylko obecność. Kliknij **Skanuj kod QR** i zezwól na dostęp do aparatu. Obraz jest przetwarzany na urządzeniu. Po odczycie aparat się wyłącza. Kolejny skan tego samego sprzętu nie zwiększa wyniku.
5. Bez aparatu wyszukaj sprzęt po nazwie, numerze księgi, numerze seryjnym lub ID. Sprzęt spoza listy można dodać jako dodatkowy. Przy pomyłce kliknij **Cofnij** i potwierdź ponownie. Zamknięcie okna pozostawia spis do wznowienia.
6. Wybierz **Sprawdź wyniki**. Kliknij licznik, aby zobaczyć daną grupę. Po sprawdzeniu wybierz **Zamknij spis → Pobierz CSV**. Zamkniętego spisu nie można edytować. Aby skorygować przypisanie, wybierz **Skoryguj lokalizację** i potwierdź zmianę. Raport zachowuje poprzedni stan.
7. Zamknięte raporty należą do konta i organizacji. Widoczne są tylko wiersze zasobów nadal dostępnych dla użytkownika. Pobierz CSV przed usuwaniem sprzętu lub przenoszeniem danych do innej organizacji. Archiwum organizacji nie obejmuje prywatnych spisów. W demo dane pozostają w tej samej przeglądarce.

### Księga inwentarzowa i status urządzenia

W **Zasobach** wybierz stan sprzętu **Używany**, **Nieużywany**, **W konserwacji**, **Uszkodzony** lub **W naprawie**. W starszych danych możesz też zobaczyć stan nieokreślony. Po ustaleniu stanu wybierz jedną z pięciu dostępnych opcji.

1. Wybierz **Księga inwentarzowa → Nowy wpis**. Podaj numer unikalny w tej organizacji, nazwę sprzętu i ilość. Data przyjęcia i wartość jednostkowa są opcjonalne. Wartość łączna to iloczyn ilości i wartości jednostkowej.
2. Przyciskiem **Dodaj pole** dopisz np. numer faktury, dostawcę lub źródło finansowania. Aby powtórzyć układ, wybierz **Skopiuj nazwy pól z innego wpisu**. Wartości wpisz osobno. Można dodać do 40 pól tekstowych.
3. Zaznacz zasoby i zapisz. Jeden wpis może obejmować kilka urządzeń, maksymalnie tyle, ile wynosi ilość. Urządzenie ma jeden bieżący numer. Aby je przenieść, najpierw odznacz je w starym wpisie i zapisz zmianę.
4. Wyszukaj wpis po numerze, nazwie, urządzeniu lub dodatkowym polu. W szczegółach kliknij nazwę zasobu. Na karcie urządzenia kliknij numer, aby wrócić do wpisu.
5. Otwórz **Historia**, aby porównać zmiany wraz z autorem i czasem. Usunięcie wpisu wymaga wcześniejszego odpięcia urządzeń i usuwa również jego historię.

Księga ma osobne uprawnienia. Widoczne powiązania zależą też od uprawnień do poszczególnych zasobów.

### Od adresu IP do historii urządzenia

W module **Sieci** rozwiń podsieć. W wierszu adresu IP kliknij nazwę w kolumnie **Zasób**. Szczegóły urządzenia otworzą się w tej samej karcie. Aby otworzyć je w nowej karcie, kliknij nazwę środkowym przyciskiem myszy. Jeśli widzisz kreskę, do wpisu nie przypisano dostępnego urządzenia. Sama etykieta adresu nie tworzy powiązania.

W zakładce **Historia** zobaczysz zdarzenia od najnowszego, wraz z datą, autorem i nazwami zmienionych pól. Przy nowych zmianach po lewej stronie strzałki widnieje poprzednia wartość, a po prawej nowa, np. **Serwerownia → Magazyn B**. Puste pole oznaczono jako **Brak wartości**. Historia nie odtwarza wartości, których wcześniej nie zapisywano. Zmiana notatek pojawi się jako **Notatki**, bez ich treści. Starsze wpisy mogą nie zawierać listy pól. Data nad osią czasu określa początek okresu przechowywania aktywności organizacji.

Historia obejmuje też zdarzenia z obecnie powiązanych operacji IT, do których masz dostęp. Mogą być starsze od aktywności urządzenia. Szczegóły operacji znajdziesz w zakładce **Powiązane zmiany**.

### Jak sprawdzić, które urządzenia zależą od serwera

1. Na karcie maszyny wirtualnej wybierz **Zależności → Dodaj relację**.
2. Wybierz **Działa na**. Wyszukaj serwer po nazwie, adresie IP lub lokalizacji. Zaznacz go, sprawdź kierunek i kliknij **Dodaj relację**.
3. Kliknij kafelek serwera. W jego zakładce **Zależności** zobaczysz tę samą maszynę z opisem **Hostuje**. Przycisk Wstecz przywraca poprzednią kartę.

| Na pierwszym urządzeniu | Na drugim urządzeniu |
| --- | --- |
| Działa na | Hostuje |
| Zależy od | Wymagany przez |
| Łączy się przez | Zapewnia połączenie dla |

Wystarczy dodać relację raz. Obie karty korzystają z jednego wpisu. Zobaczysz go tylko wtedy, gdy masz dostęp do obu urządzeń. Dodawanie i usuwanie wymaga prawa zapisu do urządzenia źródłowego.

Aby rozłączyć urządzenia, kliknij **Usuń powiązanie** na kafelku i potwierdź. Oba urządzenia pozostaną w ewidencji. Przed usunięciem urządzenia odłącz wszystkie jego zależności.

### Pliki przypisane do urządzenia

W module **Pliki** otwórz folder z dokumentem i kliknij ikonę łańcucha **Powiązane zasoby**. Zaznacz urządzenia i wybierz **Zapisz zmiany**. Kliknięcie nazwy już przypisanego urządzenia otwiera jego kartę w nowej karcie przeglądarki.

Na karcie urządzenia wybierz **Pliki**. Możesz pobrać dokumenty ze wszystkich dostępnych folderów, a dla obsługiwanych formatów otworzyć podgląd. Zmiana nazwy, przeniesienie do innego folderu i aktualizacja zawartości zachowują przypisania.

Aby odpiąć plik bez usuwania go, w module **Pliki** otwórz **Powiązane zasoby**, odznacz urządzenie i zapisz zmiany. Przypisanie wymaga prawa zapisu do pliku i odczytu urządzenia. Nie zmienia uprawnień do dokumentu. Biblioteka projektów sieciowych jest oddzielna.

### Przykład 2: przeczytaj i utwórz instrukcję w bazie wiedzy

**Cel:** zapisanie procedury zgłaszania problemów z drukarką. Tworzenie wymaga prawa zapisu do modułu **Baza wiedzy**.

1. Otwórz **Baza wiedzy**. Użyj wyszukiwarki lub filtra kategorii i wybierz artykuł, aby przeczytać jego treść.
2. Aby dodać własny artykuł, kliknij **Nowy artykuł**.
3. Wpisz tytuł `Problemy z drukarką — pierwsze kroki`. Możesz przypisać kategorię, np. `Wsparcie`.
4. Wpisz treść, np.:

   ```markdown
   # Problemy z drukarką

   - Sprawdź, czy drukarka jest włączona.
   - Sprawdź komunikat na wyświetlaczu.
   - Zapisz nazwę drukarki i treść błędu.
   - Przekaż te informacje osobie obsługującej zgłoszenie.
   ```

5. Opcjonalnie dodaj tagi oddzielone przecinkami, np. `drukarka, wsparcie`.
6. W polu **Powiązane zasoby** zaznacz drukarki, których dotyczy instrukcja. Możesz wyszukiwać urządzenia po nazwie, adresie IP lub lokalizacji.
7. Kliknij **Utwórz artykuł**. Aby zmienić istniejący wpis, otwórz kafelek, wybierz **Edytuj**, wprowadź poprawki i kliknij **Zapisz zmiany**.

Na karcie drukarki otwórz **Dokumentacja** i kliknij tytuł instrukcji. Z podglądu artykułu możesz otworzyć kartę każdego przypisanego urządzenia w nowej karcie przeglądarki. Jeśli wybierzesz **Dokumentacja → Nowy artykuł**, bieżące urządzenie będzie już zaznaczone.

Aby odpiąć instrukcję, edytuj artykuł, odznacz urządzenie i zapisz zmiany. Artykuł pozostanie w bazie wiedzy. Przed usunięciem urządzenia odłącz je od artykułów, plików, zadań, incydentów, planów, gwarancji i wpisów IP. Przy adresie IP możesz wybrać brak przypisania bez usuwania samego wpisu.

**Efekt:** instrukcja będzie dostępna osobom mającym uprawnienia do tego artykułu. Edytor obsługuje m.in. nagłówki, listy i pogrubienia w składni Markdown, jak w przykładzie powyżej.

### Terminy przeglądów i procedury

W edycji artykułu wpisz właściciela, np. zespół IT. W polu **Przegląd co (dni)** ustaw np. 90. Jeśli to pierwszy przegląd, termin jest liczony od dziś, a dla zweryfikowanego artykułu od ostatniej weryfikacji. Pole **Następny przegląd** pozwala wskazać konkretną datę zamiast wyliczonego terminu. Możesz też pozostawić samą datę bez cyklu.

Na pulpicie kafelek **Przeglądy dokumentacji** pokazuje zmiany powiązanych zasobów, zaległości, terminy na dziś, artykuły do akceptacji i przeglądy na najbliższe 30 dni. Kliknij pozycję lub w bazie wiedzy wybierz filtr **Wymagające uwagi i nadchodzące**. Po sprawdzeniu instrukcji wybierz **Potwierdź aktualność**. Treść pozostaje bez zmian. Data jednorazowa zostaje zastąpiona terminem wynikającym z cyklu lub wyczyszczona, jeśli cyklu nie ma.

Aby przygotować artykuł do akceptacji, zaznacz zapis jako szkic. W szczegółach incydentu z opisanym rozwiązaniem możesz wybrać **Utwórz szkic artykułu**. Sprawdź treść, usuń poufne dane i zweryfikuj powiązania. Szkic widzą osoby z prawem edycji artykułu. Po wybraniu **Przekaż do akceptacji** edytor sprawdza treść oraz zakres dostępu i wybiera **Zatwierdź i opublikuj**. Czytelnicy zobaczą opublikowany artykuł. Wycofanie ukrywa artykuł przed czytelnikami. Przywrócenie starej wersji wymaga uzasadnienia i tworzy nowy szkic.

Aby utworzyć procedurę, wybierz **Dodaj krok** i wpisz instrukcję. Jeśli wykonanie kroku wymaga kontaktu z inną osobą lub zespołem, wpisz dane w polu **Kontakt (opcjonalnie)**.

W podglądzie artykułu wybierz **Pobierz instrukcję PDF**, aby zapisać numerowane kroki wraz z podanymi kontaktami. Plik zawiera tytuł, status i wersję artykułu. Komentarze znajdziesz pod artykułem.

Po publikacji edytor może wybrać **Rozpocznij procedurę**. Potwierdzaj kroki po kolei. W **Wersje i raporty** znajdziesz używaną wersję treści, podane kontakty, wykonawców i godziny potwierdzeń. Kolejna edycja instrukcji nie zmienia rozpoczętego wykonania.

### Zbiorcze przenoszenie haseł do kosza

Zaznacz pola przy wpisach lub użyj **Zaznacz wszystko** w bieżącym widoku. Możesz też zaznaczać kafelki z wciśniętym Ctrl. Wybierz **Przenieś zaznaczone hasła do kosza** na pasku lub w menu kontekstowym. Sprawdź listę i potwierdź. Jedna operacja obejmuje do 1000 wpisów z prawem zapisu. Jeśli któryś z nich jest już niedostępny, cała operacja zostanie przerwana. Każdy wpis można osobno przywrócić z kosza przez 7 dni.

### Kopiowanie danych z sejfu haseł

W **Hasła** otwórz kafelek. W szczegółach przy loginie i haśle znajdują się osobne przyciski kopiowania. **Kopiuj hasło** umieszcza wartość w schowku bez odsłaniania jej na ekranie. Ikona oka służy do jawnego podglądu. Te same akcje znajdziesz w menu kafelka. Po skopiowaniu wklej dane do zaufanej aplikacji.

### Osobna ścieżka dla klienta

Konto **Klient** jest przypisane do jednej organizacji. Po zalogowaniu otwiera **Moje zgłoszenia** i ma dostęp do osobistych ustawień konta. Dodatkowe moduły dokumentacji pojawią się po udostępnieniu ich przez opiekuna.

1. Wybierz **Zgłoś zadanie**, jeśli potrzebujesz pomocy lub planujesz zmianę. Przy awarii, przerwie w działaniu lub zagrożeniu bezpieczeństwa wybierz **Zgłoś incydent**.
2. Wpisz tytuł i opisz, co się stało. Przyciskiem **Dodaj zdjęcia** możesz dołączyć do 5 zdjęć JPEG, PNG lub WebP po 10 MB. Kliknij miniaturę, aby sprawdzić zdjęcie.
3. Dla zadania wybierz priorytet. Dla incydentu określ wagę i czas wystąpienia. Możesz wymienić dotknięte systemy, oddzielając ich nazwy przecinkami.
4. Kliknij **Wyślij zgłoszenie**. W zakładkach **Zadania** i **Incydenty** możesz filtrować swoje zgłoszenia według statusu. Kliknij tytuł, aby zobaczyć szczegóły.

Przycisk **Edytuj zgłoszenie** jest dostępny do pierwszej edycji przez zespół, przypisania zadania lub rozpoczęcia pracy. Cofnięcie statusu nie przywraca edycji. Nadal możesz śledzić własne zgłoszenia i oglądać zdjęcia.

Jeśli otrzymasz dodatkowy dostęp, przyciski **Udostępnione zadania** i **Udostępnione incydenty** otworzą odpowiednie moduły w trybie odczytu. Jeśli opiekun udostępnił wizytówkę, znajdziesz ją nad listą.

## 2. Administrator systemu — zarządzanie kontami

### Dwa rodzaje administratora

| Rola | Zakres |
| --- | --- |
| Administrator systemu (`Admin` na koncie) | Panel administratora: tworzenie kont, blokowanie, reset haseł i zmiana roli systemowej. |
| Administrator organizacji (`Admin` w organizacji) | Zarządzanie konkretną organizacją, jej zwykłymi członkami, rolami i klientami. |
| Właściciel organizacji (`Owner`) | Pełne zarządzanie organizacją, w tym jej administratorami oraz usuwaniem i przywracaniem organizacji. |

Rola administratora systemu sama nie przyznaje członkostwa ani dostępu do dokumentacji wszystkich organizacji. Uprawnienia organizacji ustawia się oddzielnie.

### Utworzenie konta pracownika

1. Kliknij zębatkę w górnym pasku i wybierz **Panel administratora**.
2. Kliknij **Dodaj użytkownika**.
3. Wpisz nazwę wyświetlaną, adres e-mail i hasło o długości co najmniej 15 znaków.
4. Wybierz rolę systemową **Użytkownik**. Wybierz **Administrator** tylko dla osoby, która ma zarządzać kontami całej aplikacji.
5. Kliknij **Utwórz**.
6. Przekaż dane logowania pracownikowi bezpiecznym kanałem. Po pierwszym logowaniu powinien ustawić własne hasło.
7. Opiekun organizacji dodaje istniejące konto do odpowiedniej organizacji według instrukcji w części 3.

Konta klientów tworzy się w **Ustawienia → Role organizacji**, aby od razu przypisać je do właściwej organizacji.

### Zmiana roli systemowej

Na liście użytkowników wybierz **Użytkownik** lub **Administrator** w polu roli przy wskazanej osobie. Zmiana jest zapisywana od razu. Nie możesz zmienić w ten sposób swojej własnej roli ani przekształcić konta klienta w zwykłe konto.

### Reset hasła

1. Znajdź użytkownika i kliknij ikonę klucza **Zresetuj hasło**.
2. Wpisz nowe hasło, minimum 15 znaków.
3. Kliknij **Ustaw hasło** i przekaż nowe hasło użytkownikowi.

Przy następnym logowaniu użytkownik używa nowego hasła. Jest to ustawienie hasła przez administratora, a nie wysłanie wiadomości z linkiem resetującym.

### Blokowanie i odblokowanie

Przy użytkowniku kliknij **Zablokuj**. Konto otrzyma oznaczenie blokady. Aby przywrócić możliwość korzystania z konta, kliknij **Odblokuj**. Nie możesz zablokować własnego konta.

Blokada dotyczy konta w całym systemie. Jeżeli chodzi tylko o odebranie dostępu do jednej organizacji, usuń członkostwo w tej organizacji. Panel administratora nie udostępnia przycisku usuwania konta.

### Jak odnowić domenę lub certyfikat?

1. W **Umowy i usługi** wybierz **Dodaj usługę**. Podaj dostawcę, koszt, okres rozliczeniowy i datę wygaśnięcia. Dla domeny uzupełnij rejestratora i DNS, a dla certyfikatu wystawcę, domeny i miejsca instalacji.
2. Jeśli masz termin wypowiedzenia lub wcześniejszą datę odnowienia, wpisz je osobno. Możesz powiązać sprzęt, instrukcję, licencję i wpis sejfu. Hasło pozostaje w sejfie.
3. Kliknij termin na pulpicie. Po potwierdzeniu wyniku u dostawcy wybierz **Zarejestruj odnowienie**, wpisz nową datę i cenę, sprawdź kolejne terminy i wybierz **Potwierdź odnowienie**. Dotyczy to również automatycznych odnowień. W historii sprawdzisz poprzednią datę i koszt.

### Jak przygotować dokumentację organizacji?

Właściciel lub administrator otwiera **Dokumentację PDF organizacji** w menu ustawień. Wybierz sekcje i w razie potrzeby konkretne pozycje. Umowy i usługi mają osobne listy. Do sprzętu możesz dołączyć lokalizacje, księgę i własne zamknięte spisy. Jeden spis może zajmować wiele wierszy w raporcie.

Sprawdź zakres przed pobraniem. Kwoty, notatki oraz jawne hasła i klucze licencji są domyślnie wyłączone. Eksport sekretów wymaga dodatkowego potwierdzenia. Przekazuj taki plik wyłącznie uprawnionym odbiorcom.

## 3. Opiekun organizacji — organizacje, osoby i uprawnienia

### Utworzenie i wybór organizacji

1. Kliknij nazwę organizacji w lewym panelu i wybierz **Nowa organizacja**. Alternatywnie otwórz **Ustawienia → Organizacje → Dodaj**.
2. Podaj nazwę, np. `Firma Alfa`, opcjonalny opis i kolor.
3. Kliknij **Utwórz**. Twórca zostaje właścicielem organizacji.
4. Przed dodawaniem danych lub ustawianiem ról sprawdź, czy pracujesz w odpowiedniej organizacji.

Zwykłe konto może tworzyć organizacje; konto klienta nie ma tej możliwości. Firma obsługiwana przez Twój zespół może mieć własną organizację, a jej przedstawiciel osobne konto klienta w tej organizacji.

### Dodanie osoby do organizacji

Wymagana rola: **Właściciel** lub **Administrator organizacji**.

1. Upewnij się, że osoba ma już konto w HexoraIT. Jeśli nie ma, administrator systemu tworzy je wcześniej.
2. Wybierz organizację i otwórz **Ustawienia → Role organizacji**.
3. Przejdź do sekcji **Dodaj istniejącego użytkownika**.
4. Wpisz dokładny adres e-mail konta.
5. Wybierz rolę wbudowaną lub wcześniej utworzoną rolę własną.
6. Kliknij **Dodaj członka**.

Dodanie odbywa się bezpośrednio po adresie e-mail — system nie wysyła zaproszenia do rejestracji. Konto klienta nie może zostać dodane tą ścieżką do kolejnej organizacji.

### Jak wybrać rolę?

| Rola organizacji | Znaczenie |
| --- | --- |
| Tylko odczyt (`ReadOnly`) | Przeglądanie dokumentacji bez jej modyfikowania. |
| Członek (`Member`) | Odczyt i zapis danych modułów; bez zarządzania rolami i członkami. |
| Administrator (`Admin`) | Zarządzanie danymi, rolami, klientami i zwykłymi członkami organizacji. |
| Właściciel (`Owner`) | Dodatkowo zarządzanie administratorami i usuwanie/przywracanie organizacji. |
| Rola własna | Dostęp według wskazanych modułów i reguł pojedynczych elementów. |

Tylko właściciel może nadawać rolę administratora organizacji i zmieniać role jej administratorów. Roli właściciela nie zmienia się na liście ról członków.

### Utworzenie własnej roli i uprawnień

**Przykład:** rola `Technik` może zmieniać zasoby i czytać bazę wiedzy.

1. W **Ustawienia → Role organizacji** kliknij **Nowa rola**.
2. Podaj nazwę `Technik`.
3. Przy module **Zasoby** zaznacz **Odczyt** i **Zapis**.
4. Przy module **Baza wiedzy** zaznacz tylko **Odczyt**.
5. Pozostałe moduły zostaw wyłączone. Jeśli technik ma widzieć pulpit, zaznacz też odczyt modułu **Pulpit**.
6. Kliknij **Zapisz rolę**.
7. W sekcji **Role członków** wybierz `Technik` przy odpowiedniej osobie. Przypisanie zapisuje się od razu.

**Odczyt** pozwala oglądać dane. **Zapis** pozwala je modyfikować, w tym usuwać tam, gdzie moduł to umożliwia; zapis na poziomie modułu pozwala też tworzyć nowe wpisy. Zaznaczenie zapisu automatycznie włącza odczyt. Wyłączenie odczytu wyłącza zapis.

Rola własna określa dostęp osoby zamiast standardowych uprawnień roli wbudowanej. Nadanie zapisu modułu Ustawienia nie czyni z niej administratora organizacji.

### Wyjątki dla pojedynczych elementów

Reguła konkretnego elementu ma pierwszeństwo przed ustawieniami całego modułu. Może udostępnić pojedynczy wpis albo zablokować wybrany wpis z szerzej udostępnionego modułu.

**Przykład: udostępnienie tylko jednego artykułu.**

1. Otwórz edycję roli.
2. Wyłącz odczyt i zapis całego modułu **Baza wiedzy**.
3. W sekcji **Indywidualne uprawnienia zasobów** wybierz moduł bazy wiedzy i konkretny artykuł.
4. Kliknij **Dodaj regułę**, następnie zaznacz **Odczyt** przy dodanej regule. Samo dodanie reguły nie włącza odczytu.
5. Zapisz rolę.

Osoba zobaczy udostępniony artykuł, ale nie pozostałe artykuły. Usunięcie reguły przywraca dla tego elementu ustawienie całego modułu. Reguła sieci obejmuje również jej adresy IP. Dla pulpitu i ustawień edytor udostępnia uprawnienia modułu. Biblioteka projektów sieci korzysta z uprawnień modułu Pliki.

Przyciski **Zezwól na wszystko** i **Zablokuj wszystko** zastępują aktualną konfigurację edytowanej roli, w tym usuwają jej indywidualne reguły. Przed zapisaniem sprawdź wynik.

### Zmiana i usuwanie ról

- Przy roli kliknij **Edytuj**, zmień uprawnienia i wybierz **Zapisz rolę**. Zmiana dotyczy wszystkich osób z tą rolą w tej organizacji.
- Aby zmienić rolę jednej osoby, użyj listy w sekcji **Role członków**.
- **Usuń** jest dostępne tylko dla roli nieprzypisanej do żadnego członka. Najpierw przypisz tym osobom inną rolę.

Nowe uprawnienia obowiązują przy kolejnych operacjach, a otwarte aplikacje automatycznie odświeżają dostęp.

### Kopiowanie ról między swoimi organizacjami

1. Wybierz organizację źródłową i otwórz **Ustawienia → Role organizacji**.
2. Przy zapisanej roli kliknij **Kopiuj do organizacji**.
3. Zaznacz organizacje docelowe. Możesz wybrać te, w których jesteś właścicielem lub administratorem.
4. Kliknij **Kopiuj**.
5. Jeśli w organizacji docelowej istnieje rola o tej samej nazwie, sprawdź listę konfliktów i wybierz **Potwierdź nadpisanie**, jeśli chcesz zastąpić jej uprawnienia modułów.
6. Przełącz się do organizacji docelowej i przypisz nową rolę odpowiednim osobom.

To **kopiowanie**: rola pozostaje w organizacji źródłowej. Kopiowane są tylko uprawnienia całych modułów. Indywidualne reguły elementów ze źródła nie przechodzą do innej organizacji.

Przy nadpisaniu istniejącej roli jej członkowie i lokalne reguły pojedynczych elementów pozostają zachowane. Zmiana uprawnień modułów obejmie więc osoby już przypisane do roli docelowej. Wielkość liter w nazwie roli nie rozróżnia konfliktów. Kolejne edycje roli źródłowej nie synchronizują automatycznie jej kopii.

### Utworzenie konta klienta

1. Wybierz organizację klienta.
2. Otwórz **Ustawienia → Role organizacji → Utwórz konto klienta**.
3. Podaj nowy adres e-mail, nazwę wyświetlaną i hasło mające co najmniej 15 znaków.
4. Kliknij **Utwórz konto klienta**.
5. Przekaż klientowi adres aplikacji i dane logowania.

Adres e-mail nie może już należeć do istniejącego konta. Formularz tworzy nowe konto klienta przypisane do tej jednej organizacji. Klient nie może tworzyć organizacji ani zarządzać ich członkami i rolami.

### Udostępnienie danych klientowi

1. W tej samej zakładce znajdź osobę w sekcji **Klienci**.
2. Kliknij **Uprawnienia klienta**.
3. Zaznacz odczyt/zapis wybranych modułów albo dodaj reguły pojedynczych elementów — tak jak przy roli własnej.
4. Kliknij **Zapisz rolę**. Tak podpisany przycisk zapisuje tutaj indywidualne uprawnienia wskazanego klienta.

Przy tworzeniu konta zaznacz **Pokaż wizytówkę w panelu klienta**. Wybierz opiekuna z organizacji i wpisz firmę lub zespół wsparcia oraz telefon. Sprawdź podpowiedziany adres e-mail i opcjonalnie dodaj logo. Później w **Klientach** kliknij **Wizytówka** przy odpowiednim koncie, aby zmienić kontakt lub wyłączyć jego wyświetlanie.

Domyślnie klient nie ma dostępu do dokumentacji. Jego uprawnienia ustawia się indywidualnie, bez przypisywania zwykłej roli własnej. **Moje zgłoszenia** i osobiste ustawienia są dostępne niezależnie od tych uprawnień. Klient nie otrzyma pulpitu ani ustawień organizacji, a do zadań i incydentów można nadać wyłącznie odczyt całego modułu lub wybranych wpisów.

**Przykład:** aby klient czytał instrukcję drukowania, pozostaw odczyt całej bazy wiedzy wyłączony, dodaj indywidualną regułę dla tej instrukcji, włącz w niej odczyt i zapisz.

### Usuwanie osób i pozostałe operacje organizacji

- **Usunięcie członka:** otwórz **Ustawienia → Organizacje → Członkowie** przy danej organizacji i użyj ikony usunięcia przy osobie. Odbiera to członkostwo, bez kasowania konta systemowego. Administrator organizacji nie usuwa właściciela ani innych administratorów; właściciela nie można usunąć jako członka.
- **Edycja organizacji:** w **Ustawienia → Organizacje** użyj ikony edycji, zmień nazwę, opis lub kolor i zapisz.
- **Opuszczenie organizacji:** przy dostępnej opcji **Opuść** tracisz własny dostęp do czasu ponownego dodania. Właściciel nie może opuścić organizacji tą operacją.
- **Usunięcie organizacji:** właściciel może użyć ikony usunięcia i potwierdzić operację. Organizacja zostaje ukryta dla wszystkich.
- **Przywrócenie organizacji:** właściciel w sekcji **Usunięte organizacje** klika **Sprawdź**, a następnie **Przywróć** przy wybranej organizacji.

### Szybki scenariusz wdrożenia nowej firmy

1. Utwórz organizację `Firma Alfa`.
2. Administrator systemu tworzy konta pracowników obsługujących firmę, jeśli jeszcze nie istnieją.
3. Utwórz rolę `Technik` lub skopiuj ją z innej organizacji.
4. Dodaj pracowników po adresach e-mail i przypisz role.
5. Dodaj urządzenia i pierwsze instrukcje.
6. Utwórz konto klienta dla przedstawiciela firmy.
7. Udostępnij mu potrzebne dane i pokaż, jak działa strona **Moje zgłoszenia**.

## 4. Operacje i zmiany IT

W aktywnej organizacji wybierz **Operacje i zmiany IT**. **Dokument podstawowy** pozwala szybko zapisać tytuł, opis, treść i opcjonalnie zasób lub odnośniki do dowodów. W polu **Szablon dokumentu** wyszukaj formularz dopasowany do pracy, np. A19 do zmiany adresacji IP zasobu, A20 do uruchomienia nowej usługi lub D02 do testu odtworzenia.

1. Utwórz wpis, wskaż wykonawcę, właściciela i powiązany zasób, a następnie uzupełnij formularz. Powtarzalne ustawienia dodawaj przyciskiem **Dodaj wiersz**.
2. **Zapisz szkic** pozwala wrócić do niepełnego formularza. Zapisuj przed zmianą organizacji lub przejściem do innego modułu.
3. Aby zapisać dokument i jednocześnie wysłać go do zespołu, w polu **Status po zapisaniu** wybierz **Przekaż do obiegu**. Zatwierdzanie, odrzucanie, wykonanie i zamknięcie są dostępne jako akcje procesu zależne od typu dokumentu i uprawnień.
4. Jeśli jesteś jedynym członkiem wewnętrznym organizacji, masz rolę administratora i wykonujesz zmianę samodzielnie, możesz zapisać ją od razu np. ze statusem **Zatwierdzony** lub **Ukończone**. Uzupełnij wymagane pola i wpisz uzasadnienie decyzji lub wynik wykonania. Nadal obowiązują zapisane reguły organizacji i wymogi zatwierdzenia szablonu.
5. Jeśli dokument wymaga poprawki, otwórz go i wybierz **Wprowadź korektę**. Opisz, co poprawiono i dlaczego. W **Historii wersji** znajdziesz poprzednie wersje oraz zapis korekty.
6. W menu kontekstowym dokumentu wybierz **Podgląd dokumentu (PDF)**. Podgląd umożliwia pobranie także zapisanego szkicu. Właściciel lub administrator może również uwzględnić operacje i zmiany w **Dokumentacji PDF organizacji**. W szczegółach zasobu znajdziesz **Powiązane zmiany**.

Administrator może klonować szablony do organizacji, importować/eksportować JSON, publikować nowe wersje i ustalać ich dostępność. Istniejące dokumenty zachowują pierwotną wersję. **Polityka operacji organizacji** określa zasady zgód, wyjątki, retencję i dane kryteriów zgłoszeń. Aplikacja nie wyznacza prawnego obowiązku zgłoszenia i nie usuwa dowodów automatycznie.

Pola ograniczone są pomijane w odpowiedziach, PDF i historii dla osób bez uprawnień administratora. Sekrety przechowuj w module **Hasła** i podawaj wyłącznie odnośnik. Obecny eksport organizacji do ZIP nie obejmuje operacji — kopia bezpieczeństwa musi obejmować całą bazę danych.

## 5. Przestrzeń audytów

### Studio a przestrzeń audytu

**Przeprowadź audyt** otwiera CyberAudit Studio do planowania, wywiadu, zbierania ustaleń i przygotowania raportu. Projekty Studio są zapisywane w przeglądarce. Wyeksportuj projekt do JSON, jeśli chcesz go przenieść lub dołączyć do repozytorium. PDF raportu Studio uzyskasz przez drukowanie w przeglądarce.

**Przestrzeń audytów** gromadzi dokumentację organizacji podczas audytu i po jego zakończeniu. Wybierz **Dodaj audyt** albo otwórz istniejący kafelek. Dane i status edytujesz przez menu `⋯` przy tytule. Zakończenie lub archiwizacja zachowuje dokumentację. Ponowne otwarcie lub edycja zamkniętego audytu wymaga odpowiednich uprawnień.

### Wpisy, pliki i historia aktywności

1. W **Przebieg audytu** dodawaj wpisy zespołu. Kliknij wpis, aby przeczytać pełną treść.
2. W **Pliki i dokumentacja** odblokuj repozytorium hasłem audytu. W starszym audycie bez zabezpieczonego repozytorium najpierw je skonfiguruj. Hasło audytu jest odrębne od hasła logowania. Utrata hasła audytu uniemożliwia odzyskanie jego plików.
3. Prześlij plik lub utwórz folder z menu `⋯`. Kliknięcie nazwy pliku otwiera podgląd. Przenoszenie, pobieranie, wersje i weryfikacja integralności są w menu pliku. Eksport ZIP znajdziesz w menu listy plików. Menu obok licznika czasu służy do przedłużenia lub zablokowania sesji.
4. W **Historii aktywności** sprawdź wynik operacji i otwórz szczegóły zdarzenia. Weryfikacja łańcucha zdarzeń znajduje się w menu nagłówka dziennika.

Przy eksporcie ZIP potwierdź także hasło konta. Domyślny ZIP używa AES-256 i hasła audytu. Nazwy plików i folderów w archiwum mogą być widoczne.

### Udostępnianie dokumentacji odbiorcy

1. Otwórz **Udostępnianie publiczne** i odblokuj repozytorium. Wybierz **Nowy link publiczny**, wskaż pliki i foldery, uprawnienia i termin ważności.
2. Ustaw osobne hasło linku. Potwierdź operację hasłem konta i audytu. Opcjonalnie ogranicz liczbę pobrań lub adresy IP.
3. Z menu linku skopiuj URL i przekaż hasło innym kanałem. Odbiorca otwiera portal, wpisuje hasło linku i widzi wyłącznie udostępnione materiały.
4. W menu linku zmienisz jego ustawienia, sprawdzisz statystyki i blokady IP albo odwołasz link. Odwołanie blokuje dalsze działania odbiorcy. Wcześniej pobrane kopie pozostają u odbiorcy.

## 6. Najczęstsze pytania

| Sytuacja | Co sprawdzić lub zrobić |
| --- | --- |
| Nie widzę danych firmy | Sprawdź wybraną organizację i swoje członkostwo. |
| Nie widzę zakładki lub nie mogę zapisać zmian | Poproś opiekuna o sprawdzenie roli, odczytu/zapisu i indywidualnych reguł elementu. |
| Nie mogę dodać osoby po e-mailu | Konto musi już istnieć; sprawdź adres i czy osoba nie jest już członkiem. Klientów dodaje się osobnym formularzem. |
| Nie mogę usunąć roli | Przypisz inną rolę wszystkim korzystającym z niej osobom. |
| Skopiowana rola nie daje identycznego dostępu | Kopia obejmuje moduły. Sprawdź lokalne reguły elementów oraz przypisanie roli w organizacji docelowej. |
| Klient widzi tylko zgłaszanie problemów i ustawienia | To prawidłowy stan początkowy. Opiekun musi udostępnić dokumentację w Uprawnieniach klienta. |
| Nie pamiętam hasła logowania | Użyj odzyskiwania hasła, jeśli w instalacji działa poczta, lub skontaktuj się z administratorem systemu. |
| Nie pamiętam hasła audytu | Hasło audytu jest potrzebne do odszyfrowania jego plików. Zmiana hasła do konta go nie zastępuje. |
| Repozytorium audytu wymaga Redis i klucza sesji | Administrator instalacji musi skonfigurować oba ustawienia w kontenerze API. Samo hasło audytu i sam działający Redis nie wystarczą. |
