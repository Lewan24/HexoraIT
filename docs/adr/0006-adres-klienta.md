# Adres klienta wyłącznie z zaufanego łańcucha proxy

## Kontekst

Compose opisuje pośrednika Nginx oraz opcjonalny zewnętrzny terminator TLS.

## Decyzja

Reużywamy ForwardedHeaders przed uwierzytelnieniem. Operacje używają wyłącznie RemoteIpAddress po middleware, z normalizacją IPv4 mapowanego do IPv6. Ustawiamy dokładną listę proxy i liczbę skoków. Brzeg kontroluje nadpisanie nagłówków i dostęp do portu pośrednika. Brak adresu blokuje dostęp do linków z allowlistą.

## Alternatywy

Ręczne parsowanie X-Forwarded-For i szerokie zaufanie do podsieci zwiększają podatność na podszycie.

## Konsekwencje

Przed uruchomieniem linków weryfikujemy zewnętrzny schemat HTTPS, poprawną trasę IPv4/IPv6, bezpośredni dostęp do API, nagłówki niezaufane i działanie po zmianie adresu proxy.

[ASP.NET Core i zaufane reverse proxy](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0)
