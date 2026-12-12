# Niemutowalne wersje materiału

## Kontekst

Pomyłka nazwy lub podmiana materiału nie powinna niszczyć dowodu ani poszerzać udostępnienia.

## Decyzja

Plik ma wersje z rosnącym numerem i osobnym DEK. Konflikt w obrębie folderu zwraca żądanie wyboru nowej nazwy lub jawnego utworzenia wersji. Potwierdzenie wiąże oczekiwaną bieżącą wersję. Kopia dostaje nowy identyfikator i DEK. Link wskazuje konkretne wersje. Usunięcie pliku odwołuje jego delegacje przed sprzątaniem obiektu.

## Alternatywy

Nadpisywanie uniemożliwia porównanie kopii. Blokowanie każdego konfliktu utrudnia aktualizowanie raportów.

## Konsekwencje

Dochodzi koszt przechowywania i ograniczenia pojemności muszą liczyć wszystkie wersje. Usunięcie aktywnego materiału nie usuwa już pobranych kopii ani istniejących backupów.
