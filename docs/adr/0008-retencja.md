# Retencja i integralność dzienników

## Kontekst

Zdarzenia dowodowe, techniczne dane IP i blokady mają różne cele.

## Decyzja

Dziennik audytu ma łańcuch SHA-256 per audyt, składany pod transakcyjną blokadą doradczą PostgreSQL. Domyślna retencja audytu to 365 dni, szczegółowych zdarzeń linku 90 dni, a agregatów 365 dni. Zadanie retencji usuwa tylko zweryfikowane przedrostki i zachowuje kotwice oraz dzienne agregaty bez IP/UA. Triggery bazy odrzucają zwykłe aktualizacje i usuwanie wpisów. Weryfikacja udostępnia hash kotwicy i aktualny hash głowy łańcucha.

Zapis dziennika wewnętrznego następuje w osobnej transakcji po obsłużeniu żądania, aby uwzględnić odmowy, anulowania i wynik transferu. Awaria zapisu dziennika pozostawia komunikat operacyjny ze znacznikiem żądania. Mutacje publicznego linku i odpowiadające im zdarzenia techniczne zapisują się w tej samej transakcji.

## Alternatywy

Bezterminowe logi zwiększają koszt i retencję danych połączenia. Usuwanie pojedynczych zdarzeń utrudnia weryfikację integralności.

## Konsekwencje

Sam łańcuch nie wystarcza do wykrycia przepisanego przez administratora bazy całego dziennika. Niezależnie zachowana kotwica ogranicza tę możliwość. Zdarzenia zawierają identyfikatory zamiast nazw materiałów, bez sekretów. Eksport CSV neutralizuje formuły i podlega uprawnieniom statystyk.
