# Publiczne metadane na ekranie hasła

## Kontekst

Ekran logowania odbiorcy ma pokazać publiczną nazwę, opis i termin ważności. Wyświetlenie tych informacji pozwala odbiorcy z dozwolonego IP potwierdzić istnienie linku przed podaniem hasła.

## Decyzja

Po sprawdzeniu IP portal pokazuje metadane aktywnego linku przed hasłem, zgodnie z decyzją zamawiającego. Zasoby, nazwy plików i dane organizacji pozostają za uwierzytelnieniem. Endpoint hasła stosuje tę samą odpowiedź i porównywalną pracę dla błędnego hasła oraz nieaktywnego, wygasłego i nieistniejącego linku.

## Alternatywy

Jednolity ekran przed hasłem ukrywałby istnienie linku także przed odbiorcą z dozwolonego IP. Pokazywałby nazwę, opis i termin dopiero po uwierzytelnieniu.

## Konsekwencje

Publiczne pola mogą być widoczne dla każdego, kto posiada identyfikator linku i spełnia warunki dostępu IP. Autor linku powinien wpisywać do nich wyłącznie informacje przeznaczone do ujawnienia przed uwierzytelnieniem.
