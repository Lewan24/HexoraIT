# Dokumentacja HexoraIT

**Kolejna rozmowa o projekcie** — zacznij od [przekazania prac i planu etapów](kontynuacja.md), a następnie sprawdź [aktualny stan prac](stan-prac.md).

- [README projektu](../README.md) zawiera opis aplikacji, listę funkcji i szybki start.
- [Wdrożenie](deployment.md) obejmuje Docker Compose, HTTPS, aktualizacje i kopie zapasowe.
- [API](api/overview.md) zawiera listę metod i tras, zasady uwierzytelniania oraz odnośnik do aktualnego OpenAPI.
- [Przewodnik użytkownika](user-guide.md) obejmuje organizacje, dokumentację, audyty i przenoszenie danych.
- [Rozwój](development.md) opisuje strukturę projektu, testy i aktualizowanie kontraktu API.
- [Plan rozwoju HexoraIT](roadmap.md) porządkuje poprawki i nowe funkcje według priorytetu oraz określa kryteria odbioru etapów.
- [Moduł audytów](design/analysis.md) obejmuje analizę architektury i zagrożeń. [Kryptografia audytów](design/audit-cryptography.md) opisuje formaty plików, klucze i odtwarzanie. [Odbiór wydania](design/audit-acceptance.md) zawiera procedurę weryfikacji migracji oraz granice wdrożenia.

Wcześniejsze plany wdrożeniowe, wyniki testów i raporty audytu bezpieczeństwa są dostępne w historii Git. Stan dokumentacji sprzed uporządkowania można odczytać poleceniem `git ls-tree -r --name-only 7df33ea docs`.
