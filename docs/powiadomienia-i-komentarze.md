# Powiadomienia i komentarze

## Konfiguracja poczty

W ustawieniach poczty administratora włącz SMTP i wykonaj test wysyłki. Dla każdego alertu bezpieczeństwa możesz wyłączyć powiadomienia, wybrać wszystkich administratorów systemu albo zaznaczyć konkretne osoby. Na liście są aktywni administratorzy z potwierdzonym adresem e-mail. Konto zablokowane lub pozbawione roli przestaje otrzymywać alerty, nawet jeśli pozostało w zapisanej konfiguracji.

W ustawieniach organizacji możesz niezależnie zmienić odbiorcę zdarzeń „Zakończenie zadania klienta” i „Zamknięcie incydentu klienta”. Domyślnie wiadomość otrzymuje klient, który utworzył zgłoszenie. Wybierz „Wyłączone”, aby wyłączyć dany rodzaj poczty. Usunięcie lokalnego ustawienia przywraca dziedziczenie.

Wiadomość wychodzi przy zmianie zadania na `done` lub incydentu na `closed`. Status `resolved` nie zamyka incydentu. Ponowne zapisanie tego samego statusu nie wysyła wiadomości. Ponowne otwarcie i zamknięcie to kolejne zdarzenie.

## Rozmowy

Otwórz szczegóły wpisu lub jego menu kontekstowe i wybierz „Komentarze”. Rozmowy są dostępne przy zasobach, zadaniach, incydentach, projektach, wpisach inwentarza, sieciach, licencjach, kontaktach, umowach, planach, grupach, gwarancjach, plikach i artykułach bazy wiedzy. Klient może rozwinąć własne zgłoszenie i odpowiedzieć także po zablokowaniu edycji.

**Komentarze są wspólne dla wszystkich osób z prawem odczytu, w tym klientów.** Oznaczenie osoby nie nadaje jej dostępu. Zmiana uprawnień do rekordu zmienia również dostęp do historii rozmowy. Do potwierdzenia wystarczy reakcja kciukiem. Kolejne kliknięcie cofa reakcję.

Wpisz `@`, zacznij pisać nazwę i wybierz osobę z listy. W komentarzu aplikacja ukrywa identyfikator, jeśli nazwa jest jednoznaczna. Gdy kilka osób ma tę samą nazwę, rozróżnisz je po końcówce po znaku #. W opisach i notatkach zachowaj tę końcówkę przy edycji. W komentarzach, opisach i współdzielonych notatkach nowa wzmianka tworzy powiadomienie. Zmiana pozostałego tekstu nie ponawia wysyłki. Odpowiedź bez oznaczenia jest widoczna w rozmowie. Aby powiadomić rozmówcę e-mailem, oznacz go w odpowiedzi.

Na stronie głównej dzwonek pokazuje nieprzeczytane wzmianki ze wszystkich aktywnych organizacji oraz ostrzeżenia o licencjach. Każda organizacja z wygasającymi lub wygasłymi licencjami ma jedno zbiorcze ostrzeżenie. W widoku organizacji dzwonek pokazuje tylko jej powiadomienia. Na dużym ekranie możesz zamknąć przypomnienie bez oznaczania wiadomości jako przeczytanych. Wzmianka w komentarzu znika po wyświetleniu tego komentarza. Poczta i stan przeczytania działają niezależnie.

## Wdrożenie

API stosuje migrację `20261219092635_RecordDiscussions` podczas inicjalizacji. Wątki, reakcje i wzmianki wymagają trybu HTTP. Proces w tle sprawdza kolejkę wzmianek co 10 sekund i weryfikuje aktualny dostęp przed wysyłką. Rezerwacja wiadomości poprzedza próbę SMTP, więc awaria podczas wysyłki nie powoduje automatycznego ponowienia.
