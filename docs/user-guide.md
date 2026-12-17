# Praca w HexoraIT

## Organizacje i uprawnienia

Po zalogowaniu utwórz organizację stałą albo tymczasowe zlecenie. W menu zębatki wybierz **Dostosuj organizację**, aby zmienić widoczne moduły. Właściciel lub administrator organizacji może zarządzać członkami, rolami i dostępem klientów oraz przenieść organizację do archiwum i później ją przywrócić. Prawa do odczytu i zapisu ustawia się w rolach i regułach dostępu.

W **Ustawienia → Role organizacji → Członkowie** wybierz **Dodaj istniejącego użytkownika**. Kliknij pole użytkownika, aby rozwinąć listę, lub wpisz część nazwy albo adresu e-mail. Wybierz osobę, ustaw rolę i kliknij **Dodaj członka**. Lista pomija obecnych członków oraz konta zablokowane, nieaktywne i niepotwierdzone. Kontami klientów zarządzasz w zakładce **Klienci**.

Administrator systemu może zmienić nazwę i adres logowania w **Panel administratora → Użytkownicy → Edytuj**. Po zmianie adresu użytkownik musi zalogować się ponownie. Poprzednie linki do resetowania hasła tracą ważność. Jeśli rejestracja nadal czeka na potwierdzenie, nowy link zostanie wysłany na poprawiony adres.

Na **Pulpicie** kafelek **Statystyki** znajduje się nad pozostałymi i zajmuje pełną szerokość. Pozostałe kafelki przeciągnij za uchwyty w nagłówkach. Możesz też zaznaczyć uchwyt klawiszem Tab i zmienić pozycję strzałką w górę lub w dół. Widoczność kafelków ustawisz w **Dostosuj pulpit**.

Wbudowaną **Instrukcję obsługi** otworzysz ikoną książki w górnym pasku. Na telefonie jest dostępna w bocznym menu. [Instrukcja w repozytorium](../HexoraITWeb/src/content/instrukcja-obslugi.md)

## Audyt wewnętrzny

1. W organizacji wybierz **Przeprowadź audyt**, a potem **Nowy audyt**. Przed utworzeniem projektu możesz otworzyć **Rozpoznanie firmy**, sprawdzić wstępną kwalifikację w Polsce, zakres i wykonawcę audytu. Studio prowadzi od zakresu i wywiadu przez pytania, dowody i ustalenia do raportu. Do audytu podstawowego możesz dodać przeglądy tematyczne oraz moduły NIS2 i ISO. Konfigurator planu jest dostępny w **Narzędziach szczegółowych**.
2. Eksportuj projekt jako JSON, jeśli chcesz zachować kopię lub kontynuować pracę w innej przeglądarce. Raport możesz zapisać jako PDF przez okno drukowania przeglądarki.
3. Otwórz **Przestrzeń audytów**, wybierz **Dodaj audyt** i zapisz zakres, terminy oraz status. Jeśli instalacja ma włączone repozytorium, ustaw niezależne hasło audytu. Utrata tego hasła uniemożliwia odzyskanie plików. Projekty Studio przechowuje przeglądarka, więc wyeksportowany plik dodaj ręcznie. Zakładka **Przebieg audytu** służy do dodawania i czytania wpisów.
4. W przestrzeni audytu otwórz **Pliki i dokumentacja**. Odblokuj repozytorium hasłem. W starszym audycie zainicjalizuj zabezpieczenia przed dodaniem materiału. Możesz tworzyć foldery, przesyłać wiele plików, sprawdzać integralność i przeglądać zapisane wersje. Z tej zakładki pobierzesz również załączniki historyczne.
5. Przy pobieraniu pojedynczego materiału wybierz zaszyfrowany kontener lub odszyfrowany plik. Eksport ZIP domyślnie używa AES-256 i hasła audytu. Nazwy plików i folderów w ZIP mogą być widoczne. Przy eksporcie potwierdź również hasło konta.
6. W **Udostępnianiu publicznym** właściciel może wybrać aktualne wersje plików, ustawić hasło linku, termin, dozwolone operacje oraz IP. Przekaż hasło osobnym kanałem. Odwołanie linku blokuje kolejne operacje. Odbiorcy zachowują wcześniej pobrane kopie.
7. W **Historii aktywności** sprawdź operacje, ich wyniki i integralność łańcucha. Zakończenie lub przeniesienie audytu do archiwum zachowuje jego dokumentację. Zmiana statusu zamkniętego audytu wymaga odpowiedniego uprawnienia.

[Instrukcja CyberAudit Studio](../HexoraITWeb/public/audit-studio/README.md)

## Operacje IT i dokumentacja PDF

W **Operacjach i zmianach IT** wybierz **Dokument podstawowy**, aby zapisać prostą procedurę lub notatkę, albo wyszukaj formularz dopasowany do operacji w polu **Szablon dokumentu**. [Katalog szablonów](it-operations-catalog.md)

W polu **Status po zapisaniu** możesz zostawić szkic lub od razu przekazać dokument do obiegu. W organizacji jednoosobowej administrator wykonujący zmianę samodzielnie może zapisać ją z wybranym statusem i uzasadnieniem, zgodnie z polityką organizacji i wymogami szablonu. Polecenie **Wprowadź korektę** zapisuje poprawki z opisem i powodem w historii wersji. Na liście dokumentów **Podgląd dokumentu (PDF)** otwiera plik z opcją pobrania.

Właściciel lub administrator organizacji może z menu zębatki otworzyć **Dokumentację PDF organizacji**, określić sekcje i wpisy oraz sprawdzić zakres przed wygenerowaniem pliku. Jawne dane dostępowe, klucze licencji i finanse są domyślnie wyłączone. Zawartość załączników można pobrać osobno, PDF zawiera ich wykaz. [Przykładowy PDF z danymi fikcyjnymi](examples/organization-documentation-example.pdf)

## Przenoszenie dokumentacji

W **Ustawienia → Eksport i import danych** wybierz zakres eksportu i osobne hasło szyfrowanego ZIP-a. Zachowaj hasło oddzielnie od pliku. Uprawnienie do eksportu obejmuje wspólną dokumentację w wybranym zakresie, w tym dane sejfu po uwzględnieniu tej sekcji. Do importu przygotuj pustą organizację i przejrzyj podsumowanie przed zatwierdzeniem. Eksport i zatwierdzenie importu wymagają ponownego podania hasła do konta. Konta, role, prywatne notatki i dane z przestrzeni audytów wymagają osobnego zabezpieczenia.

## Zgłoszenia klientów

W **Moich zgłoszeniach** klient wybiera zadanie lub incydent. Oba formularze obsługują zdjęcia. Klient widzi własne zgłoszenia niezależnie od uprawnień do modułów. Po edycji przez zespół, przypisaniu zadania lub rozpoczęciu pracy klient zachowuje podgląd. Cofnięcie statusu nie przywraca edycji.

W uprawnieniach klienta można udostępnić do odczytu wybrane zadania i incydenty albo cały moduł. Pełny widok udostępnionego incydentu zawiera także rozwiązanie i zdjęcia. Przed przyznaniem dostępu sprawdź ich treść.

Wysyłka wymaga włączonej poczty SMTP. Zgłoszenie zadania korzysta z reguły `client_task_created` (domyślnie opiekunowie, a przy ich braku administratorzy i właściciele organizacji). Zgłoszenie incydentu korzysta z reguły `incident_created` (domyślnie administratorzy i właściciele organizacji). Ustawienia organizacji mają pierwszeństwo przed domyślnymi.

W **Ustawienia → Powiadomienia → Przypomnienia o zgłoszeniach klientów** możesz osobno wybrać odbiorców dla zadań i incydentów oraz wspólny odstęp w dniach. **Nie skonfigurowano** oznacza, że obowiązują ustawienia globalne. Domyślnie opiekunowie dostają przypomnienie po dwóch dniach i następne co dwa dni. Przypomnienia ustają, kiedy obsługa podejmie zgłoszenie, na przykład zmieni jego status lub przypisze zadanie.
