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

PostgreSQL przechowuje hash losowego tokena, identyfikator audytu, użytkownika i sesji logowania oraz datę ważności. Redis przechowuje tylko tymczasowo zaszyfrowany AMK. Operacje sprawdzają członkostwo i bieżące uprawnienia. Zablokowanie lub wylogowanie unieważniają dostęp w PostgreSQL przed sprzątaniem wpisów Redis. Ponowne odblokowanie wymaga hasła. Kopia bazy i magazynu szyfrogramów umożliwia odtworzenie po awarii, gdy użytkownik nadal zna hasło.

Początkowy przegląd wdrożeniowy powinien objąć poprawność kontraktu kryptograficznego, obsługę błędów zapisu, topologię proxy, konfigurację Redis bez trwałości oraz zachowanie aplikacji przy odtwarzaniu kopii. Szczegóły ustawień znajdują się w [instrukcji wdrożenia](../deployment.md#szyfrowane-repozytoria-audytów).
