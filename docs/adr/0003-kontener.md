# Wersjonowany kontener AES-GCM

## Kontekst

Repozytorium i eksport muszą wykrywać obcięcie, zmianę kolejności, podmianę i uszkodzenie przy stałej pamięci.

## Decyzja

Wersja 1 ma magic, wersję, tryb, identyfikatory wersji pliku i klucza, 8-bajtowy losowy prefiks nonce i domyślny chunk 1 MiB. Kolejne rekordy mają długość, flagę końca, szyfrogram i 16-bajtowy tag. Nonce to prefiks i 32-bitowy licznik big-endian. AAD wiąże nagłówek, identyfikator wersji pliku, licznik, długość i flagę końca. Każdy obiekt ma osobny DEK. Czytnik wymaga końcowego rekordu, również dla pustego pliku, oraz końca strumienia bez dodatkowych bajtów. W eksporcie weryfikowane pola zawierają także KDF i opakowanie DEK; eksport szyfruje treść świeżym DEK i unikalnymi nonce. Ścisłe kodowanie pól, wektory i narzędzie odczytu są kryteriami etapu eksportu.

## Alternatywy

Jednorazowy AES-GCM wymaga buforowania całego pliku. Surowy obiekt magazynu zawiera odwołanie do klucza dostępnego tylko w audycie.

## Konsekwencje

Należy zweryfikować granicę licznika, odrzucić formaty nieznane i odrębnie sprawdzać hash dowodowy. Magazyn zapisuje tylko szyfrogram, sprawdza jego kompletność przed atomowym rename i sprząta osierocone obiekty po uzgodnieniu z bazą.

[NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final)
