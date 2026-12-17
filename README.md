# HexoraIT

HexoraIT to aplikacja do dokumentowania infrastruktury IT i obsługi organizacji na własnym serwerze. Łączy ewidencję zasobów, dokumentację, codzienną pracę zespołu oraz historię audytów. Można jej używać w dziale IT, firmie obsługującej wielu klientów lub domowym laboratorium.

![Pulpit HexoraIT](Images/Dashboard.png)

## Funkcje

| Obszar | Co można zrobić |
| --- | --- |
| Organizacje i dostęp | Prowadzić osobną dokumentację firm i zleceń, zarządzać członkami, rolami i dostępem klientów, włączać moduły i archiwizować organizacje. |
| [Ochrona IP](docs/deployment.md#ochrona-adresów-ip) | Sprawdzać ruch i skany, zarządzać zaufanymi adresami, blokować IP na wybrany czas lub bezterminowo. |
| [Powiadomienia](docs/deployment.md#powiadomienia-e-mail) | Ustawiać odbiorców oraz szablony e-mail, wysyłać alerty bezpieczeństwa i przypomnienia o terminach. |
| Zasoby i sieć | Ewidencjonować sprzęt i usługi, opisywać podsieci, VLAN-y i adresy IP oraz rysować diagram sieci powiązany z zasobami. |
| Dokumentacja | Prowadzić bazę wiedzy, kontakty, umowy, licencje, gwarancje i pliki. Przechowywać dane dostępowe w szyfrowanym sejfie. |
| Praca zespołu | Obsługiwać incydenty, zadania, projekty i plany. Dokumentować operacje oraz zmiany IT, korzystając z formularzy, zatwierdzeń i historii zmian. |
| Audyty | Przeprowadzać audyty wewnętrzne w CyberAudit Studio, a w organizacji zapisywać statusy, aktualizacje i załączniki PDF lub JSON. |
| Raporty i dane | Generować dokumentację PDF z wybranych sekcji oraz przenosić dane organizacji za pomocą szyfrowanego ZIP-a. |

Frontend używa React, TypeScript, Vite i Tailwind CSS. API działa w ASP.NET Core na .NET 10 z EF Core i PostgreSQL. W Dockerze Nginx serwuje frontend oraz przekazuje żądania `/api` do backendu.

## Uruchomienie lokalne

Potrzebujesz .NET SDK 10, Node.js 24 oraz PostgreSQL 17. Mając własną bazę, podstaw jej dane w parametrze połączenia. Poniżej przykład z osobnym PostgreSQL w Dockerze i portem `15432`.

```bash
docker run -d --name hexorait-dev-db -p 127.0.0.1:15432:5432 \
  -e POSTGRES_DB=HexoraITApp -e POSTGRES_USER=HexoraIT \
  -e POSTGRES_PASSWORD=local-dev-only postgres:17
docker exec hexorait-dev-db pg_isready -h localhost -U HexoraIT -d HexoraITApp
```

Po komunikacie `accepting connections` uruchom API z katalogu głównego repozytorium. Jeśli przeglądarka nie ufa certyfikatowi deweloperskiemu, zaufaj mu w systemie i przeglądarce.

```bash
dotnet dev-certs https --trust
export ConnectionStrings__Default='Host=localhost;Port=15432;Database=HexoraITApp;Username=HexoraIT;Password=local-dev-only'
export AppSettings__HexoraITAdmin='admin@example.test'
export AppSettings__InitialAdminPassword='Local-demo-pass-123!'
ASPNETCORE_ENVIRONMENT=Development dotnet run --project HexoraITApi/HexoraIT.Api \
  --no-launch-profile --urls https://localhost:7121
```

W drugim terminalu uruchom frontend. Otwórz <http://localhost:8443> i zaloguj się kontem z przykładu, jeśli baza jest nowa.

```bash
npm ci --prefix HexoraITWeb
npm run dev --prefix HexoraITWeb
```

Przy uruchamianiu z terminala przekaż ustawienia szyfrowanych plików i udostępniania do procesu `dotnet run`. Frontend i portal odbiorcy używają tego samego skonfigurowanego adresu API. [Konfiguracja audytów w trybie deweloperskim](docs/deployment.md#moduł-audytu-w-trybie-deweloperskim)

Aby obejrzeć interfejs bez API i bazy, po zainstalowaniu zależności uruchom `npm run dev --prefix HexoraITWeb -- --mode demo`. Konta demonstracyjne są wyświetlane na ekranie logowania.

## Uruchomienie przez Docker Compose

Skopiuj `.env.example` do `.env` i ustaw dane lokalnej instalacji według [instrukcji wdrożenia](docs/deployment.md). PostgreSQL i Redis wymagają własnych haseł, a szyfrowane repozytorium i udostępnianie wymagają klucza sesji audytu.

```bash
docker compose -f docker-compose-app.yml -f docker-compose-dbs.yml up -d --build --wait
```

W wariancie lokalnym otwórz <http://127.0.0.1:8080>. CyberAudit Studio jest częścią obrazu frontendu i uruchamia się z menu **Przeprowadź audyt** pod `/audyt`.

Do produkcyjnego wdrożenia w Portainerze użyj [jednoplikowego stacka](compose-production.yml). Kroki konfiguracji domeny, wygenerowania sekretów i przeniesienia istniejącej bazy są w [instrukcji dla Portainera](docs/deployment.md#produkcja-w-portainerze).

## Reverse proxy dla HexoraIT

Przykłady zakładają publiczną domenę `it.example.com` i frontend dostępny dla proxy pod `192.168.1.20:8080`. Ustaw w produkcyjnym YAML publiczny origin `https://it.example.com` oraz `ReverseProxy__KnownProxies__1` na rzeczywisty adres źródłowy proxy widoczny w logu kontenera frontend. Jeśli proxy działa w Dockerze, ten adres może być adresem kontenera lub bramy po translacji NAT. Sprawdź pierwsze pole wpisu dotyczącego żądania `GET /api/version` wysłanego przez publiczną domenę.

Port frontendu przeznacz wyłącznie dla proxy. Hostowe `127.0.0.1` jest odpowiednie dla proxy działającego bezpośrednio na tym hoście. Jeżeli NPM działa w osobnym kontenerze, użyj prywatnego adresu hosta osiągalnego z tego kontenera i ogranicz dostęp na poziomie sieci. Kieruj całą domenę do frontendu. Frontend przekazuje `/api` do prywatnego API.

Jeśli NPM korzysta już ze współdzielonej sieci Dockera, możesz dopisać ją do `networks` jako `external: true`, podłączyć do niej usługę `frontend` pod jednoznacznym aliasem i usunąć jej mapowanie `ports`. W NPM wskaż ten alias i port 80. Jako zaufany adres proxy w API wpisz adres NPM z tej sieci. Użyj stałego adresu lub sprawdź ustawienie po odtworzeniu kontenera proxy.

### Nginx Proxy Manager

1. Dodaj **Proxy Host**. Ustaw **Domain Names** na swoją domenę, **Scheme** na `http`, **Forward Hostname / IP** na prywatny adres hosta Docker, a **Forward Port** na port frontendu.
2. W zakładce **SSL** wybierz lub wystaw certyfikat i włącz **Force SSL**. W ustawieniach proxy pozostaw wyłączony cache zasobów. Jeśli odbiorcy mają korzystać z publicznych linków, zezwól im na dostęp do tej domeny w NPM. Portal sam sprawdza hasło i zasady IP.
3. Przy wyłączonym **Websockets Support** wklej poniższe ustawienia w **Advanced**. Limit odpowiada limitowi w Nginx frontendu, a API nadal egzekwuje limity poszczególnych operacji.

   ```nginx
   client_max_body_size 68720525312;
   client_body_timeout 3600s;
   proxy_http_version 1.1;
   proxy_request_buffering off;
   proxy_buffering off;
   proxy_read_timeout 3600s;
   proxy_send_timeout 3600s;
   ```

### Nginx

```nginx
server {
    listen 80;
    server_name it.example.com;
    return 301 https://it.example.com$request_uri;
}

server {
    listen 443 ssl;
    server_name it.example.com;
    ssl_certificate /etc/letsencrypt/live/it.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/it.example.com/privkey.pem;

    client_max_body_size 68720525312;
    client_body_timeout 3600s;

    location / {
        proxy_pass http://192.168.1.20:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

### Caddy

Jeśli Caddy jest Twoim istniejącym proxy, dodaj następujący wpis do jego `Caddyfile`. Automatyczne HTTPS Caddy wymaga poprawnej konfiguracji DNS i możliwości walidacji domeny.

```caddyfile
it.example.com {
    reverse_proxy 192.168.1.20:8080
}
```

Po podłączeniu proxy sprawdź `https://it.example.com/api/version`, logowanie, przesłanie pliku i adres odbiorcy w statystykach publicznego linku.

## Dokumentacja

- [Uruchomienie, wdrożenie i kopie zapasowe](docs/deployment.md)
- [API i lista endpointów](docs/api/overview.md)
- [Praca w organizacji i historia audytów](docs/user-guide.md)
- [Architektura, rozwój i testy](docs/development.md)

Kod jest dostępny na [licencji MIT](LICENSE).
