# Format magazynu audytu

Hasło audytu wyprowadza 32-bajtowy KEK przez PBKDF2-HMAC-SHA-256. Rekord audytu zawiera 32-bajtową losową sól, koszt, identyfikator klucza i zaszyfrowany AMK. Każda wersja pliku ma osobny losowy DEK zaszyfrowany pod AMK. Nazwy, opisy i kategorie materiałów stanowią zaszyfrowany dokument JSON. Indeks kolizji to HMAC-SHA-256 z identyfikatorem folderu i znormalizowaną nazwą. Służy do sprawdzania unikatowości w folderze. Filtrowanie nazw i opisów odbywa się po odblokowaniu w API.

Opakowanie AES-GCM składa się z 12 bajtów nonce, 16 bajtów tagu i szyfrogramu. AAD składa się z bajtu wersji 1, bajtu celu oraz trzech identyfikatorów GUID po 16 bajtów w porządku sieciowym. Cele 1, 2, 3 i 4 oznaczają AMK, DEK, metadane i klucz aktywnej sesji. Kontekst opakowania obejmuje audyt, rekord i identyfikator klucza. Dla sesji obejmuje audyt, identyfikator sesji i generację zabezpieczeń.

## Obiekt pliku w wersji 1

| Offset | Rozmiar | Zawartość |
| --- | --- | --- |
| 0 | 8 | ASCII HXAUDIT i bajt 0 |
| 8 | 1 | Wersja 1 |
| 9 | 16 | Identyfikator wersji pliku, GUID w porządku sieciowym |
| 25 | 16 | Identyfikator klucza audytu, GUID w porządku sieciowym |
| 41 | 8 | Losowy prefiks nonce |
| 49 | 4 | Rozmiar chunka, big-endian, 1048576 |
| 53 | 8 | Rozmiar treści przed szyfrowaniem, big-endian |

Każdy rekord ma czterobajtową długość treści, jednobajtową flagę ostatniego chunka, 16-bajtowy tag, a następnie szyfrogram. Nonce to prefiks z nagłówka i 32-bitowy licznik big-endian, począwszy od 0. AAD składa się z nagłówka, licznika i pięciu bajtów długości oraz flagi. Dla pliku pustego występuje jeden końcowy rekord zerowej długości. Odczyt sprawdza flagę i długość każdego rekordu oraz koniec strumienia.

SHA-256 jest liczony przed zaszyfrowaniem każdego chunka i zapisany razem z wersją materiału. Zapis obiektu następuje w zaszyfrowanym pliku tymczasowym. Backend sprawdza go przez odczyt i porównanie sumy, przenosi na docelową ścieżkę i zatwierdza metadane. Sprzątanie okresowe sprawdza brak referencji do obiektu, zanim usunie osierocony szyfrogram. Plik magazynu wymaga zawiniętego DEK i rekordu klucza audytu z bazy.

## Sesje i odtwarzanie

PostgreSQL przechowuje hash losowego tokena, identyfikator audytu, użytkownika i sesji logowania, zakres zapisu oraz datę ważności. Redis przechowuje tylko tymczasowo zaszyfrowany AMK i stosuje wygaśnięcie zgodne z oknem nieaktywności. Operacje sprawdzają członkostwo i bieżące uprawnienia. Zablokowanie lub wylogowanie unieważniają dostęp w PostgreSQL przed sprzątaniem wpisów Redis. Ponowne odblokowanie wymaga hasła. Kopia bazy i magazynu szyfrogramów umożliwia odtworzenie po awarii, gdy użytkownik nadal zna hasło.

Początkowy przegląd wdrożeniowy powinien objąć poprawność kontraktu kryptograficznego, obsługę błędów zapisu, topologię proxy, konfigurację Redis bez trwałości oraz zachowanie aplikacji przy odtwarzaniu kopii. Szczegóły ustawień znajdują się w [instrukcji wdrożenia](../deployment.md#szyfrowane-repozytoria-audytów).

## Przenośny kontener .hxaudit

Eksport szyfruje treść świeżym losowym DEK. Do odszyfrowania poza serwerem potrzebne jest hasło audytu z chwili eksportu. Nagłówek zewnętrzny ma 145 bajtów.

| Offset | Rozmiar | Zawartość |
| --- | --- | --- |
| 0 | 8 | ASCII HXAUEXPT |
| 8 | 1 | Wersja 1 |
| 9 | 4 | Liczba iteracji PBKDF2-HMAC-SHA-256, big-endian |
| 13 | 32 | Losowa sól |
| 45 | 16 | Identyfikator eksportowanej wersji, GUID w porządku sieciowym |
| 61 | 16 | Identyfikator klucza eksportu, GUID w porządku sieciowym |
| 77 | 8 | Długość treści, big-endian |
| 85 | 60 | DEK opakowany AES-256-GCM, AAD obejmuje bajty 0–84 |

Po nagłówku występuje kompletny strumień HXAUDIT opisany powyżej, z identyfikatorami i długością zgodnymi z nagłówkiem zewnętrznym. Prefiks nonce i rozmiar chunka znajdują się w nagłówku tego strumienia. Import weryfikuje zewnętrzne opakowanie i całą treść, następnie zapisuje nową wersję z odrębnym DEK w docelowym audycie.

```sh
dotnet run --project tools/audit-container -- dowod.pdf.hxaudit dowod.pdf
```

Wprowadź hasło na interaktywnym ekranie narzędzia. Narzędzie zapisuje odszyfrowany plik pod podaną nową ścieżką. Dobierz docelowy katalog do poufności materiału.

## Zmiana hasła a rotacja kluczy

Zmiana hasła wymaga odblokowania repozytorium i potwierdzenia aktualnego hasła audytu oraz hasła konta. Aktualizacja opakowania AMK i generacji sesji następuje w jednym zapisie bazy. Poprzednie sesje tracą dostęp po zmianie generacji, a pliki zachowują dotychczasowe DEK. Zmiana hasła nie zmienia wcześniej wyeksportowanych plików i archiwów.

W przypadku podejrzenia kompromitacji AMK potrzebna jest osobna rotacja. Zaplanuj odizolowaną migrację z odwołaniem wszystkich sesji, utworzeniem nowego AMK i nowych DEK dla wersji, strumieniowym przepisaniem szyfrogramów i metadanych oraz weryfikacją SHA-256 przed zmianą wskaźników w bazie. Zachowaj stare opakowania i obiekty do momentu weryfikacji spójnej kopii. Format zawiera identyfikatory kluczy potrzebne do rozróżnienia wersji podczas migracji. Operacja pełnej rotacji wymaga osobnego narzędzia.
