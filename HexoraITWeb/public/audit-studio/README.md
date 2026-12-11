# CyberAudit Studio 2.6 PL

Lokalne narzędzie do wstępnych audytów bezpieczeństwa IT dla małych i średnich firm. Projekt prowadzi od rozpoznania firmy przez wybór zakresu, wywiad, ocenę pytań, dowody i ustalenia do raportu oraz sprawdzenia poprawek.

W zakładce **Materiały pomocnicze** są raporty, poradniki, arkusze i wypełniony audyt fikcyjnej hurtowni. Pulpit pozwala także rozpocząć osobne ćwiczenie z kluczem odpowiedzi. Kliknij podkreślony termin albo znak **?** przy polu, aby otworzyć podpowiedź.

## Szybki start

1. Otwórz `index.html` z całym katalogiem pakietu. W HexoraIT wybierz organizację, następnie **Audyty → Przeprowadź audyt**.
2. Kliknij **Nowy audyt**. Wpisz nazwę, firmę, audytora, zakres i datę. Domyślnie zaznaczony jest **Audyt podstawowy IT dla MŚP**. Możesz od razu dobrać inne moduły.
3. W **Zakresie audytu** zapisz zgodę i dopasuj moduły do ustaleń z firmą. W **Wywiadzie i materiałach** znajdziesz agendę rozmów, proponowane materiały, wskazówki doboru próby i notatki robocze.
4. W **Pytaniach i ocenach** wybierz moduł. Wyszukaj pytanie po treści lub identyfikatorze i rozwiń jego kartę. Uzasadnij ocenę, przypnij dowód z rejestru i w razie potrzeby utwórz ustalenie. Pulpit pokazuje postęp ocen i pozwala wrócić do ostatniej sekcji projektu.
5. W **Ustaleniach i działaniach** uzgodnij priorytety, właścicieli i terminy. W **Raporcie** dopisz podsumowanie i ograniczenia, a następnie pobierz HTML lub zapisz PDF.
6. Na Pulpicie rozwiń **Przykład i ćwiczenie**, aby prześledzić wypełniony audyt albo ocenić materiały fikcyjnej firmy i porównać odpowiedzi z kluczem.

## Rozpoznanie firmy i sprawdzenie audytora

Otwórz **Rozpoznanie firmy** przed utworzeniem projektu lub z poziomu bieżącego audytu. Wyszukaj wśród 75 kategorii i zaznacz wszystkie faktycznie wykonywane działalności. Studio proponuje załącznik do ustawy o KSC na podstawie kategorii. Sprawdź dokładny rodzaj podmiotu, licencje i wyjątki, a w razie potrzeby wskaż własny wynik porównania z załącznikami. PKD jest wskazówką do wyszukania działalności. [Ministerstwo Cyfryzacji – samoidentyfikacja](https://www.gov.pl/web/cyfryzacja/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc---jak-dokonac-samoidentyfikacji)

Kalkulator używa zatrudnienia w rocznych jednostkach pracy (RJR), obrotu i sumy bilansowej. Uwzględnij poprawnie obliczone dane firm partnerskich i powiązanych. Przy zmianie kategorii sprawdź regułę dwóch okresów, a przy niezależności systemów lub odrębnych usługach grupy udokumentuj wyjątek. Studio pokazuje przypadki wymagające dodatkowej weryfikacji, w tym właściwość polskiego organu dla usługi, status z decyzji organu lub wyjątki niezależne od wielkości. [KSC, art. 5 i 5a](https://eli.gov.pl/eli/DU/2026/252/ogl) · [Załącznik I do rozporządzenia 651/2014](https://eur-lex.europa.eu/legal-content/PL/TXT/?uri=CELEX:02014R0651-20230701)

Wybierz rodzaj zlecenia w sekcji **Czy audytor może przyjąć zlecenie?**. Przy audycie ustawowym KSC odpowiedz dla każdej rozważanej osoby, czy wykonywała zadania z art. 8 lub 9–13 w audytowanym podmiocie obecnie lub w roku przed startem audytu. Przepis obejmuje faktyczne czynności, również przy zewnętrznej obsłudze. Sprawdź ścieżkę wykonawcy (zespół co najmniej dwóch uprawnionych osób, właściwie akredytowana jednostka albo CSIRT sektorowy) oraz ewentualne warunki decyzji organu. Przy przeglądzie wstępnym sprawdź zgodę, kompetencje i konflikt interesów. Odrębny audyt odporności podmiotu krytycznego wymaga osobnej weryfikacji, w tym dwuletniego okresu z art. 6zza ust. 4 ustawy o zarządzaniu kryzysowym. [KSC, art. 15](https://eli.gov.pl/eli/DU/2026/252/ogl) · [Wykaz certyfikatów](https://eli.gov.pl/eli/DU/2018/1999/ogl) · [Audytowanie według ISO 19011](https://www.iso.org/standard/19011) · [Nowelizacja ustawy o zarządzaniu kryzysowym](https://eli.gov.pl/eli/DU/2026/815/ogl)

**Pokaż ocenę i plan audytu** wyświetla podstawę wyniku, proponowane moduły, kroki wdrożeniowe oraz oddzielnie przepisy do zweryfikowania i dobrowolne normy wspierające. **Utwórz audyt z rozpoznania** podpowiada firmę, zakres i moduły w edytowalnym oknie projektu. W bieżącym projekcie możesz zapisać odpowiedzi i włączyć sugerowane moduły. Oceny i dowody zachowują się podczas tej operacji. Sam formularz jest szkicem do chwili zapisu w projekcie. Zapisane odpowiedzi wchodzą do kopii JSON projektu.

## Moduły projektu

| Moduł | Co obejmuje |
| --- | --- |
| **Audyt podstawowy IT dla MŚP** | 49 pytań w 13 obszarach, m.in. konta i MFA, aktualizacje, kopie, urządzenia, sieć, poczta, incydenty i dostawcy. |
| **Przeglądy tematyczne** | Po 20 pytań o konta i dostępy, kopie i ciągłość, sieć i Wi-Fi, stacje i serwery oraz pocztę i świadomość pracowników. |
| **NIS2 / KSC – Podstawowy** | 9 pytań o nadzór kierownictwa, ryzyka, incydenty, ciągłość i dostawców. |
| **NIS2 / KSC – Rozszerzony** | 23 pytania. Dodaje próbkowanie działania zabezpieczeń, obsługi alertów, odtwarzania, zmian i wyjątków. |
| **NIS2 / KSC – Kompleksowy** | 35 pytań. Dodaje analizę zastosowania wybranych obowiązków KSC, wykaz, kanały zgłoszeń, dokumentację incydentów i ślad na potrzeby nadzoru. |
| **Chmura i SaaS** | Podstawowy ma 12 pytań o role, udostępnianie, integracje, logi, retencję i odzyskiwanie danych. Rozszerzony ma 20 pytań i dodaje m.in. porównanie dzierżaw, weryfikację dostępu awaryjnego i odzyskiwanie poza zwykłym środowiskiem. |
| **Dostawcy IT i łańcuch dostaw** | 12 pytań o ryzyko, wybór i nadzór dostawcy, obsługę incydentów i zakończenie współpracy. |
| **ISO/IEC 27001** | Podstawowy (7) rozpoznaje stan SZBI. Rozszerzony (17) dodaje dowody funkcjonowania. Kompleksowy (25) bada też decyzje i wyniki z kolejnych cykli SZBI. |
| **ISO/IEC 27002** | Podstawowy (7) przegląda wybrane zabezpieczenia. Rozszerzony (15) sprawdza ich stosowanie. Kompleksowy (23) ocenia skuteczność, wyjątki i wyniki ponownych weryfikacji. |
| **RODO – ochrona danych osobowych** | 12 pytań o rozliczalność, prawa osób, dostawców, retencję, ocenę skutków, naruszenia i skuteczność zabezpieczeń. |
| **KRI – bezpieczeństwo informacji** | 12 pytań o wybrane wymagania § 19–20 dla systemów podmiotów realizujących zadania publiczne. |

Zakres można zmieniać w trakcie pracy. Wyłączenie modułu zachowuje pytania, oceny i odwołania w projekcie. Wspólny rejestr pozwala przypiąć ten sam dowód do kilku pytań lub zadań. Krótki raport domyślnie obejmuje wszystkie włączone moduły nowego projektu.

Poziomy NIS2, ISO/IEC 27001, ISO/IEC 27002 i Chmury są kumulatywne. W **Zakresie audytu** wybierz poziom odpowiedniego przeglądu. Zmiana poziomu zachowuje wyniki włączonych wcześniej części. Jeśli starszy projekt zawierał indywidualnie wybrane moduły, Studio pokazuje zapisany zestaw do chwili wyboru poziomu. Zakres formalny i wymagania sektorowe ustala się osobno dla organizacji.

**Orientacyjny koszt audytu zewnętrznego** jest widoczny przy tworzeniu projektu i w zakresie audytu. Kalkulator uwzględnia wybrane moduły i pytania własne, skalę środowiska oraz wspólny czas na przygotowanie i raport. Wynik pokazuje przybliżony nakład pracy i widełki netto w PLN. Sekcja **Założenia i przykładowe ceny** zawiera stawkę przyjętą przez Studio oraz odnośniki do polskich cenników sprawdzonych w grudniu 2026 r.

Menu **Narzędzia szczegółowe** otwiera dotychczasowy konfigurator planu, 93 karty zadań, macierz 68 kryteriów i formularze. Plan ma własne ustawienia zakresu i korzysta z danych tego samego projektu, w tym dowodów i ustaleń. Starsze projekty zachowują zapisany wariant raportu.

Każda karta opisuje stan docelowy dla oceny **Zgodne** i podpowiada roboczy priorytet. Przykładowo dla MFA administratorów celem jest wymuszanie MFA przy logowaniu na konta w badanym zakresie oraz nadzór nad uzgodnionymi wyjątkami. Priorytet pomaga dobrać kolejność pracy. Ryzyko ustalenia zależy od kontekstu firmy. [NIST SP 1301](https://csrc.nist.gov/pubs/sp/1301/final) · [CISA – MFA odporne na phishing](https://www.cisa.gov/sites/default/files/2023-01/fact-sheet-implementing-phishing-resistant-mfa-508c.pdf)

Podsumowanie podaje liczbę pytań potwierdzonych w badanym zakresie. Ocena **Zgodne** jest wliczana po wpisaniu uzasadnienia i powiązaniu jej z istniejącym dowodem. Widać też liczbę ocen częściowych, niezgodnych, zgodnych do uzupełnienia, nieocenionych oraz wyłączonych z uzasadnieniem. Filtr **Wysoki priorytet bez potwierdzenia** pomaga znaleźć najpilniejsze punkty. Krótki raport stosuje te same zasady.

Cel roboczy to potwierdzenie wszystkich pytań mających zastosowanie w badanym zakresie. Pełna ocena NIS2 wymaga ustalenia właściwych obowiązków i weryfikacji środków proporcjonalnych do ryzyka. ISO/IEC 27001 obejmuje wymagania rozdziałów 4–10 w zakresie SZBI i zabezpieczenia dobrane na podstawie ryzyka oraz deklaracji stosowania. ISO/IEC 27002 służy jako przewodnik doboru i wdrożenia zabezpieczeń. Wynik listy opisuje badaną próbę. [NIS2, art. 21](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) · [IEC – wymagania ISO/IEC 27001](https://webstore.iec.ch/en/publication/79694) · [ISO/IEC 27002](https://www.iso.org/standard/75652.html)

## Oceny, dowody i zamknięcie ustalenia

- **Wybierz z rejestru** przypina już zapisany dowód. **Dodaj dowód** otwiera formularz dla bieżącego pytania i po zapisie pozwala wrócić do oceny.
- **Dodaj własne pytanie** tworzy pozycję w sekcji „Pytania własne” bieżącego projektu. Pytanie można ocenić, powiązać z dowodem lub ustaleniem i uwzględnić w raporcie oraz kopii JSON.
- Pole **Próba i wynik weryfikacji** pozwala zapisać wielkość i sposób doboru próbki, datę, wynik oraz wyjątki. Jeśli materiały są niewystarczające, wybierz **Brak wystarczających dowodów** i opisz, czego brakuje.
- Pod polem uzasadnienia widać brak opisu, brak dowodu i identyfikatory, których nie ma już w rejestrze. Pulpit oceny pozwala wyświetlić pytania do uzupełnienia. „Nie dotyczy” bez przyczyny zapisuje się jako szkic i do chwili uzupełnienia liczy się jak „Nie oceniono”.
- Ustalenie pochodzące z pytania zachowuje moduł, jego wersję oraz ocenę, uzasadnienie i identyfikatory dowodów z chwili utworzenia. Z karty ustalenia można otworzyć pytanie. W krótkim raporcie odsyłacze prowadzą do śladu oceny i listy dowodów w tym samym dokumencie.
- W **Ustaleniach** wybierz właściciela i termin, np. „Po terminie” albo „Od dziś do 7 dni”. **Zapisz ponowne sprawdzenie** wymaga osoby, daty, wyniku, opisu i dowodu z rejestru. Skuteczna poprawka zamyka ustalenie, a niepełna zostawia je do ponownego sprawdzenia. **Zapisz akceptację ryzyka** rejestruje osobę uprawnioną, datę i uzasadnienie. Wcześniejsze decyzje są widoczne w historii karty. Dane osoby wpisuje audytor.

## Raport i druk

W **Raporcie** wpisz podsumowanie i ograniczenia. Krótki format uwzględnia zakres, dobór próby, wyniki i pokrycie każdego wybranego modułu, ustalenia, dowody, działania oraz wykaz ocenionych pytań w modułach gotowości i zabezpieczeń. Zakres raportu można ustawić na wszystkie włączone moduły, otwarty moduł albo własny wybór. Możesz także wybrać **Raport szczegółowy z planu** z opcjonalnym aneksem kart zadań.

Wybierz **Generuj / zapisz PDF**, a w oknie drukowania **Zapisz jako PDF**. W razie potrzeby wyłącz nagłówki i stopki przeglądarki. Samodzielny raport HTML można pobrać osobno. Przykład pełnego raportu zawierający fikcyjne dane znajduje się w `dodatki/przyklady_raportow/`.

## Projekty, kopie i przenoszenie

- W **Projektach** utworzysz, skopiujesz, otworzysz, wyeksportujesz i usuniesz projekt po potwierdzeniu. Eksport JSON dotyczy jednego projektu. Import tworzy nową pozycję na liście.
- Pierwsze uruchomienie przenosi lokalny zapis schematu 2 do schematu 3 i zachowuje szczegółowy format raportu z planu. Wcześniejszy zapis pozostaje pod swoim kluczem jako kopia. Plik JSON schematu 2 także można wczytać. Do plików z wersji 1.x służy wcześniejsza wersja narzędzia.
- Jeśli przeglądarka nie może odczytać danych lub brakuje miejsca na migrację, skorzystaj z widocznej opcji pobrania oryginalnego zapisu. Przy usuwaniu projektu Studio proponuje ostatnią kopię jeszcze przed zatwierdzeniem.
- Kopię JSON pobierzesz z menu **Zapis lokalny** w nagłówku albo ze strony **Projekty**. Pobieraj kopie regularnie. Limit pamięci jest współdzielony przez projekty w tej samej przestrzeni. Wskaźnik to szacunek, a nie odczyt limitu przeglądarki. Przeglądarki mogą łączyć albo rozdzielać pamięć różnych plików otwieranych z dysku.
- Unikaj edycji tej samej przestrzeni w dwóch kartach. Studio rozpoznaje zmianę zapisu z zewnątrz. Tam, gdzie przeglądarka udostępnia blokadę zapisu między kartami, używa jej do skoordynowania zapisów.
- Dane w `localStorage` są jawne. Traktuj projekty oraz wyeksportowane pliki jako potencjalnie poufne. Korzystaj z chronionej lokalizacji na kopie i przejrzyj treść przed udostępnieniem.

W HexoraIT Studio otwiera się pod adresem `/audyt` i zajmuje całą przestrzeń strony. Do HexoraIT wrócisz przyciskiem **Wróć do HexoraIT** albo przyciskiem **Wstecz** przeglądarki po wejściu z menu. Projekty zapisują się osobno dla każdej pary konto–organizacja. Aby udostępnić kopię JSON lub raport PDF organizacji, dołącz go po eksporcie w **Audyty → Historia audytów**. Historia i jej załączniki korzystają z uprawnień organizacji oraz zapisu po stronie HexoraIT.

## Ograniczenia

Aplikacja służy do organizowania, dokumentowania i nauki wewnętrznego przeglądu IT. Raport nie kwalifikuje firmy do KSC, nie jest certyfikatem i nie zastępuje audytu ustawowego. Wniosek zależy od właściwych kryteriów, zakresu i dowodów. Prowadzony przegląd opiera się na wywiadach, dokumentach i odczycie istniejących ustawień. Źródła zewnętrzne otwierają się po kliknięciu. Do pracy z projektem i wydruku aplikacja używa wyłącznie lokalnych zasobów.

### Podstawa metodyczna

- W małej firmie zacznij od kluczowych usług i odpowiedzialności. Sprawdź podstawową higienę, ciągłość działania i reakcję na incydenty. [NIST CSF 2.0 dla MŚP](https://csrc.nist.gov/pubs/sp/1300/final) · [ENISA Cybersecurity Guide for SMEs](https://www.enisa.europa.eu/publications/cybersecurity-guide-for-smes)
- Moduły gotowości używają autorskich pytań do wybranych praktyk. ISO/IEC 27001 opisuje wymagania SZBI, a ISO/IEC 27002 daje wskazówki dotyczące zabezpieczeń. [NIS2](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) · [ISO/IEC 27001](https://www.iso.org/standard/27001) · [ISO/IEC 27002](https://www.iso.org/standard/75652.html)

- Zapisz cel, kryteria, granice, wyłączenia i okres w konfiguratorze. Dobieraj próbę według ryzyka i opisuj ograniczenia w raporcie. [ISO 19011:2026](https://www.iso.org/standard/19011)
- W karcie zadania odnotuj metodę pozyskania dowodu, np. przegląd dokumentów, wywiad lub test kontroli, oraz zapisz wynik i identyfikatory dowodów. [NIST SP 800-53A](https://csrc.nist.gov/pubs/sp/800/53/a/r5/final)
- Przypisz zaleceniom właściciela i termin. Dopisz wynik weryfikacji wdrożenia albo formalną decyzję o akceptacji ryzyka. [The IIA, standardy 14.4 i 15.2](https://www.theiia.org/en/standards/2024-standards/global-internal-audit-standards/)
- W przeglądach opartych na NIST CSF ustal z organizacją stan docelowy. Przy ocenie luk porównaj ustalenia z wynikiem, który organizacja chce osiągnąć. [NIST SP 1301](https://csrc.nist.gov/pubs/sp/1301/final)

## Przepisy, standardy i uczciwe zastrzeżenia

Weryfikacja źródeł: **4 listopada 2026 r.** Potwierdzone materiały w `referencje/zrodla.md` i zakładce Źródła. Przed rozpoczęciem nowego zlecenia **zweryfikuj najnowsze brzmienie prawne i sektorowe**.

- **KSC / NIS2 (Polska):** ustawa z 23 stycznia 2026 r. o zmianie ustawy o krajowym systemie cyberbezpieczeństwa oraz niektórych innych ustaw, Dz.U. 2026 poz. 252: https://eli.gov.pl/eli/DU/2026/252/ogl ; dyrektywa (UE) 2022/2555: https://eur-lex.europa.eu/eli/dir/2022/2555/oj ; polski komunikat o datach: https://www.gov.pl/web/cyfryzacja/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc--najwazniejsze-terminy . **Termin 3.04.2028 na pierwszy audyt nie dotyczy automatycznie wszystkich organizacji**, a tym bardziej każdego małego przedsiębiorstwa.
- **ISO/IEC 27001:2022 (+Amd1:2024) i ISO 19011:2026:** normy licencjonowane; dostępne źródła informacyjne ISO: https://www.iso.org/standard/27001 i https://www.iso.org/standard/19011 . Nie odtwarzamy w pakiecie pełnej chronionej treści i nie deklarujemy zgodności z każdą kontrolą Załącznika A.
- **NIST CSF 2.0:** https://www.nist.gov/cyberframework ; **CIS Controls v8.1:** https://www.cisecurity.org/controls/v8-1 ; **OWASP:** https://owasp.org/www-project-application-security-verification-standard/ . Są to metodyki/standardy bezpieczeństwa, a ich wymagania nie zawsze są samodzielnym obowiązkiem prawnym.
- **RODO:** art. 32–35 https://eur-lex.europa.eu/eli/reg/2016/679/oj . **DORA:** https://eur-lex.europa.eu/eli/reg/2022/2554/oj . **UE 2024/2690:** https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj . **CRA:** https://eur-lex.europa.eu/eli/reg/2024/2847/oj . Przepisy sektorowe aktywuj dopiero po sprawdzeniu zakresu podmiotowego i obowiązujących terminów.

**Macierz 68 kryteriów jest roboczym przewodnikiem (crosswalk), nie literalnym reprodukowaniem pełnego tekstu prawa/norm i nie gwarantuje pełnego pokrycia.** Dla prawnego audytu zgodności doprecyzuj każdy paragraf i akt wykonawczy, a dla pełnego ISO zastosuj licencjonowany tekst, deklarację stosowania i zakres SZBI. Dodaj własne kryteria do `requirements-data.js` lub osobnego dokumentu programu. Kwalifikację statusu podmiotu KSC powinien potwierdzić kompetentny prawnik/właściciel obowiązków.

## Pliki i rozwój

| Ścieżka | Zawartość |
| --- | --- |
| `index.html`, `assets/style.css` | Punkt wejścia, widoki, dostępność i druk. |
| `assets/intake-data.js`, `assets/intake-ui.js` | Kwestionariusz, ocena potrzeb, wskazówki kwalifikacji i sprawdzenie audytora. |
| `assets/app-v2.js`, `assets/project-data.js` | Obsługa projektów, migracja, walidacja i wspólne narzędzia. |
| `assets/templates-data.js`, `assets/demo-data.js`, `assets/learning-ui.js` | Pytania, fikcyjne materiały, przewodnik i krótki raport. |
| `assets/showcase-data.js`, `assets/resources-data.js`, `assets/learning-support.js` | Wypełniony audyt, biblioteka odnośników i kontekstowa pomoc. |
| `assets/followup-ui.js` | Widok działań i formularze decyzji. |
| `assets/audit-data.js`, `assets/playbook-data.js`, `assets/requirements-data.js` | Dotychczasowy katalog zadań, kroków, kryteriów oraz źródeł. |
| `dodatki/` | Formularze PDF, odpowiedniki Markdown oraz przykładowe raporty. |
| `archiwum_v1/`, `archiwum_v2/`, `referencje/` | Starsze przykłady i zrzuty oraz bieżące zestawienia pomocnicze. |
| `narzedzia/` | Weryfikacja i narzędzia do przygotowania paczki. |

Źródłem pakietu dla Vite i obrazu web jest `HexoraITWeb/public/audit-studio`. Po zmianie pytań zachowaj stabilne identyfikatory i zwiększ wersję szablonu, gdy zmienia się jego treść. Przed wydaniem uruchom `node narzedzia/check_pack_v3.cjs`, `node --test narzedzia/*.test.cjs` i próbę druku. Sumy można odtworzyć poleceniem `node narzedzia/make_checksums.js` oraz sprawdzić z opcją `--check`. Formularze odtwarza `python narzedzia/generate_forms.py` z ReportLab i wymaganymi lokalnymi czcionkami.
