# Retencja i integralność dzienników

## Kontekst

Zdarzenia dowodowe, techniczne dane IP i blokady mają różne cele.

## Decyzja

Dziennik audytu ma łańcuch SHA-256 per audyt, składany pod blokadą wiersza pozycji łańcucha. Domyślna retencja audytu to 365 dni, szczegółowych zdarzeń linku 90 dni. Zadanie retencji usuwa tylko kolejne przedrostki i zachowuje kotwice oraz dzienne agregaty bez IP/UA. Uprawnienie migracji i wykonywania retencji jest odrębne od zwykłych operacji, a weryfikacja wspiera niezależny eksport kotwic.

## Alternatywy

Bezterminowe logi zwiększają koszt i retencję danych połączenia. Usuwanie pojedynczych zdarzeń utrudnia weryfikację integralności.

## Konsekwencje

Sam łańcuch nie wystarcza do wykrycia przepisanego przez administratora bazy całego dziennika. Niezależnie zachowana kotwica ogranicza tę możliwość. Zdarzenia zawierają identyfikatory zamiast nazw materiałów, bez sekretów. Eksport CSV neutralizuje formuły i podlega uprawnieniom statystyk.
