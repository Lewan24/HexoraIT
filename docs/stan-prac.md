# HexoraIT – przekazanie prac, 16 grudnia 2026

**Stan na 16 grudnia 2026 r.** Użytkownik odebrał etapy 1, 2, 5 i 6. Etapy 7, 9 i 12 mają otwarte próby odbiorowe. Etapy 3, 4 i 8 są odłożone, a 10 i 11 pominięte decyzją użytkownika. Kolejną funkcją jest karta usługi w etapie 13.1. [Plan wznowienia](kontynuacja.md)

## 16 grudnia 2026 — usługi, szafy i porty

Harmonogram odnowień wylicza terminy od daty rozpoczęcia. Zaległy okres czeka na potwierdzenie administratora. Historia przechowuje chwilę potwierdzenia, terminy, koszt i opcjonalną datę płatności. Dotychczasowe usługi zachowują ręczne daty. Etapy 10 i 11 pominięto. Szafa ma jeden układ jednostek U. Switch pozostaje zasobem ze swoją konfiguracją. Patchpanel, jego pozycja i porty należą do szafy. Menu urządzenia pozwala edytować konfigurację lub je zdemontować. Zmniejszenie liczby portów i usunięcie patchpanelu wymagają potwierdzenia. Po demontażu switch zachowuje ustawienia portów. Pozycję urządzeń i paneli można zmieniać przeciąganiem. Prawy przycisk myszy otwiera menu przy wskaźniku. Opis portu pojawia się w dymku.

Etap 12 wykorzystuje migracje `RackMounts`, `AssetCables` i `RackPortConfiguration`. Moduł ręcznej ewidencji przewodów usunięto z interfejsu i API. Wcześniejsze dane przewodów zachowano dla zgodności archiwów. W Chromium w trybie demo przy 360 i 1440 px sprawdzono opisy i stan portów, potwierdzanie redukcji liczby portów, menu i demontaż oraz wcześniejszy przepływ odnowienia z datą płatności.

Przed ostatnią zmianą interakcji szafy w zestawie API przeszło 418 testów, 3 pominięto. Osobny test PostgreSQL potwierdził odtworzenie opisu i stanu portu wewnętrznego panelu z archiwum. Po dodaniu przeciągania przeszły kompilacja produkcyjna, lint i test reguł pozycjonowania. Otwarta pozostaje próba najnowszego gestu, menu i dymku w przeglądarce oraz odbiór na instalacji administratora.

## Etap 9 i dokumentacja organizacji

- W module umów dodano domeny, certyfikaty, hosting i abonamenty, trzy rodzaje terminów na pulpicie, powiązania i potwierdzanie odnowienia z historią cen. Migracja `20261215175824_ExternalServices` rozszerza tabelę umów. Import archiwum przepisuje dostępne powiązania.
- Raport ma 21 sekcji. Dodano lokalizacje, księgę, zamknięte spisy autora oraz usługi. Krótkie wpisy są w tabelach, długie zachowują ciągłość przez kolejne strony. Sprawdzono próbny PDF po renderowaniu. Koszty i sekrety domyślnie wyłączone.
- Testy API z PostgreSQL i Redis przeszły (418, pominięto duży ZIP64). Po korekcie podpisów ponownie przeszło 18 testów dokumentacji. Frontend przeszedł 124 testy. W Edge w trybie demo sprawdzono przejście z pulpitu do usługi, odnowienie, historię po odświeżeniu i dostępność sekcji PDF. Demo nie generuje pliku.
- Do odbioru na docelowej instalacji po migracji pozostaje odnowienie certyfikatu oraz eksport z rzeczywistej organizacji.

## Etap 7

Dodano migrację `AssetStocktakes`, usługi spisów użytkownika, etykiety PDF, skaner lokalny, ręczne sprawdzanie, wznowienie, raport CSV i potwierdzane korekty lokalizacji. Główne pliki to `StocktakeService.cs`, `StocktakeDialog.tsx`, `CameraScan.tsx`, `assetLabels.ts` i `stocktake.ts`. W Nginx aparat dopuszczono dla własnego źródła aplikacji. Konfiguracja środowiska wczytuje się przed modułem aplikacji.

Testy .NET na izolowanym PostgreSQL 17 i Redis 7 obejmowały 415 zaliczonych testów i jeden pominięty ZIP64 powyżej 4 GiB. Osobno przeszedł dodatkowy test HTTP izolacji, wykluczenia maszyn wirtualnych, cofania i zamykania spisu. Frontend zaliczył 123 testy, kompilację i lint. Edge na 1440 i 360 px z danymi demo oraz produkcyjnym pakietem za Nginx potwierdził pobieranie PDF i CSV, wznowienie oraz odczyt i powtórzenie kodu przez symulowany strumień wideo. Nie wykonano migracji w bazie użytkownika ani próby fizycznego wydruku i aparatu telefonu.

## Etap 6

Migracje `AssetLocations` i `AssetSpecifications` sprawdzono na izolowanym PostgreSQL 17. Nie zastosowano ich na bazie użytkownika. Główne pliki to `AssetService.Locations.cs`, `AssetLocations.tsx`, `AssetForm.tsx` i `FileAssetLinks.tsx`. Stare opisy pozostają do przypisania lub wyczyszczenia. Zmiana nazwy miejsca aktualizuje całą gałąź bez oznaczania dokumentacji do przeglądu.

Testy .NET z PostgreSQL 17 i Redis 7 zakończyły się 415 wynikami pozytywnymi i jednym pominięciem (ZIP64 powyżej 4 GiB). Rozszerzony test PostgreSQL potwierdził historię dwóch laptopów, wspólny numer, wartość i parametry po przeniesieniu i zmianie nazwy budynku. Frontend zaliczył 118 testów. W Edge w trybie demo sprawdzono okno lokalizacji, przeniesienie grupy przy 1440 px, edycję i wyczyszczenie miejsca przy 360 px, parametry i zdjęcie po odświeżeniu. Użytkownik potwierdził działanie interfejsu.

## Kontekst

- [Roadmapa](roadmap.md) opisuje kolejność i kryteria odbioru. Etapy 1 i 2 obejmują kartę zasobu, 20 typów, opiekuna, krytyczność, trwałe powiązania przez ID i historię poprzednich oraz nowych wartości z ochroną treści notatek. Kliknięcie nazwy urządzenia w Sieciach otwiera tę samą kartę, środkowy przycisk otwiera nową.
- Etap 5 obejmuje terminy ręczne, cykl w dniach, właściciela, szkice, akceptację, publikację, wycofanie, wersje, porównania, przywracanie, szkice z incydentów, potwierdzanie aktualności i raporty procedur. Kafelek przeglądów na pulpicie ma okno 30 dni. Główne pliki to `KnowledgeWorkflow.cs`, `KnowledgeService.cs`, `ArticleReview.tsx` i `articleReviews.ts`.
- Księga inwentarzowa ma osobny moduł uprawnień, unikalny numer w organizacji, pola własne kopiowane między wpisami i historię. Jeden zasób należy do najwyżej jednego wpisu. Wpis może obejmować kilka urządzeń. Główne pliki to `InventoryService.cs` i `InventoryLedger.tsx`.
- Statusy sprzętu mają pięć opcji. Dla zgodności zachowano starsze identyfikatory API. Sejf obsługuje wspólne przeniesienie zaznaczonych haseł do kosza, z kontrolą uprawnień do całej grupy.
- Plan od etapu 6 został przeorganizowany pod jednego administratora. Uzgodniona kolejność to lokalizacje, spis QR, naprawy, odnowienia usług, kopie i testy odtworzenia, kompletność dokumentacji, szafy RACK oraz dokumentacja awaryjna. Używać numeracji z aktualnej roadmapy. Etapy 3 i 4 pozostają odłożone. Funkcje kadrowe, zespołowe i integracje pozostają poza bieżącym planem.

## Wytyczne do wznowienia

Prowadzić rozmowę po polsku. Sprawdzić git status i aktualną roadmapę. Rozwijać istniejące mechanizmy API, uprawnień, archiwum i demo. Pilnować granic organizacji, ukrytych modułów, retencji i ochrony sekretów. Utrzymać tłumaczenia PL i EN. Aktualizować [API](api/overview.md), OpenAPI i instrukcję użytkownika. Testować .NET z izolowanym PostgreSQL 17, frontend przez testy Node, lint i build oraz sprawdzać widok mobilny i desktopowy. Migracje w repozytorium i testy na tymczasowej bazie nie potwierdzają wdrożenia na bazie użytkownika.

## Wcześniejsze wyniki etapu 5

Migracje `KnowledgeReviews` i `InventoryLedger` przetestowano na izolowanym PostgreSQL 17. Nie zastosowano ich na bazie użytkownika. Testy .NET zakończone z 409 zaliczonymi i 3 pominiętymi. Przeszło 117 testów frontendu, lint i kompilacja produkcyjna. W Chromium w trybie demo przy 360 i 1440 px sprawdzono szkic z rozwiązania incydentu, publikację, procedurę, pulpit i weryfikację, zmianę dodatkowego pola księgi, historię, nawigację w obie strony, zmianę statusu oraz zbiorcze przeniesienie haseł do kosza.

Przed wznowieniem przeczytać także [instrukcję użytkownika](../HexoraITWeb/src/content/instrukcja-obslugi.md). Zachować niezatwierdzone zmiany katalogu roboczego.
