# Świąteczne Losowanie Prezentów

Świąteczna aplikacja webowa do rodzinnego losowania prezentów:
- **Strona dla rodziny (`/`)**: interaktywna choinka (klikalne bombki, gwiazda i prezenty), padający śnieg, wpisanie prywatnego hasła i otwarcie świątecznego bileciku z imieniem (`„Cześć, [Imię]!”`) oraz wylosowaną osobą.
- **Osobny panel admina (`/admin`)**: chroniony hasłem (`ADMIN_PASSWORD`), pozwala tworzyć **Rodziny / Domy** (np. małżeństwo + dzieci), dodawać uczestników, sprawdzać wykonalność losowania, zatwierdzić losowanie i kopiować prywatne hasła lub gotowe wiadomości do wysłania.
- **Zabezpieczenia i zapis danych**: dane są zapisywane atomowo w `/app/data/state.json`, a aplikacja obsługuje nagłówki `CF-Connecting-IP` oraz `X-Forwarded-Proto` (Cloudflare Tunnel).

---

## Automatyczne budowanie obrazu (Docker Hub + GHCR)

Repozytorium zawiera workflow [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml), który przy każdym `push` na gałąź `main` automatycznie uruchamia testy i buduje wieloarchitekturowy obraz Dockera (`linux/amd64`, `linux/arm64`):
- **GitHub Container Registry (GHCR):** publikuje automatycznie pod `ghcr.io/dzwiedzi/losowanie-swiateczne:latest` (działa od razu bez dodatkowej konfiguracji — pamiętaj tylko, by w razie potrzeby ustawić widoczność pakietu na *Public* w ustawieniach paczki na GitHubie).
- **Docker Hub:** aby wypychać obraz na `<twój-login>/losowanie-swiateczne:latest`, dodaj w ustawieniach repozytorium GitHub (**Settings -> Secrets and variables -> Actions -> New repository secret**) dwa sekrety:
  - `DOCKERHUB_USERNAME` — Twój login na Docker Hub
  - `DOCKERHUB_TOKEN` — Access Token z [hub.docker.com](https://hub.docker.com/settings/security)

Po dodaniu sekretów uruchom ponownie workflow w zakładce **Actions -> Build & Publish Docker Image -> Run workflow**.

---

## Uruchomienie na Unraid (Docker)

### Opcja A: Bezpośrednio z Docker Hub / GHCR w panelu Unraid (najprościej)
1. W Unraid przejdź do **Docker -> Add Container** (albo skopiuj `unraid-template.xml` do `/boot/config/plugins/dockerMan/templates-user/my-losowanie-swiateczne.xml`).
2. Uzupełnij pola:
   - **Repository:** `<twój-login-dockerhub>/losowanie-swiateczne:latest` (lub `ghcr.io/dzwiedzi/losowanie-swiateczne:latest`)
   - **Network Type:** `bridge`
   - **Port:** host `3080` -> container `3000` (`tcp`)
   - **Path:** `/mnt/user/appdata/losowanie-swiateczne` -> `/app/data`
   - **Variable `ADMIN_PASSWORD`:** ustaw silne hasło do `/admin`
   - **Variable `TRUST_PROXY`:** `true`

### Opcja B: Docker Compose Manager
1. Skopiuj `docker-compose.yml` do Compose Managera na Unraid.
2. Ustaw własne `ADMIN_PASSWORD` oraz ścieżkę wolumenu `/mnt/user/appdata/losowanie-swiateczne:/app/data`.
3. Kliknij **Compose Up**.

---

## Udostępnienie przez Cloudflare Tunnel

1. W panelu **Cloudflare Zero Trust -> Networks -> Tunnels** wybierz swój tunel `cloudflared` działający na Unraid.
2. Dodaj nowy **Public Hostname**, np.:
   - **Subdomain:** `prezenty`
   - **Domain:** `twojadomena.pl`
   - **Service Type:** `HTTP`
   - **URL:** `IP_UNRAIDA:3080` (lub `losowanie-swiateczne:3000`, jeśli `cloudflared` działa w tej samej sieci Docker bridge).
3. Gotowe:
   - Rodzina wchodzi na `https://prezenty.twojadomena.pl/`
   - Ty zarządzasz losowaniem na `https://prezenty.twojadomena.pl/admin`

> **Wskazówka:** Jeśli chcesz dodatkowo ukryć sam panel `/admin` przed światem, możesz w **Cloudflare Zero Trust -> Access -> Applications** dodać regułę Access tylko dla ścieżki `prezenty.twojadomena.pl/admin*` (zostawiając `/` otwarte dla rodziny).

---

## Testy lokalne (bez Dockera)

Wymagany Node.js 20+:
```bash
npm test
npm start
```
Aplikacja wystartuje pod `http://localhost:3000` (panel admina: `http://localhost:3000/admin`, domyślne hasło lokalne: `swieta2026`).
