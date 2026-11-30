# Uruchomienie: krok po kroku

Kolejność ma znaczenie. Klucze wklejasz tylko w panelach Supabase, Vercela i GitHuba, nigdy w czacie.

## 1. Supabase: baza

1. Wejdź na supabase.com → **New project**. Nazwa: `wszystko-nowe`, region: **Central EU (Frankfurt)**. Zapisz hasło bazy w menedżerze haseł.
2. Gdy projekt się utworzy: **SQL Editor → New query**.
3. Wklej całą zawartość pliku `supabase/schema.sql` z tego repozytorium.
4. Na samym dole odkomentuj ostatnią linię i wpisz swój e-mail, np.:
   `insert into public.allowed_users (email) values ('twoj@adres.pl');`
5. Kliknij **Run**. Powinno pokazać „Success. No rows returned”.
6. **New query** jeszcze raz: wklej całą zawartość pliku `supabase/voivodeships.sql` i kliknij **Run**. Plik włącza PostGIS, zapisuje granice województw i od tej pory baza sama wpisuje województwo każdemu miejscu. Na końcu pokazuje miejsca bez przypisanego województwa: lista powinna być pusta.

**Aktualizacja istniejącej bazy.** Plik `schema.sql` można uruchamiać wielokrotnie: niczego nie usuwa i nie dubluje. Po każdej jego zmianie w repozytorium wklej go w całości jeszcze raz i kliknij **Run** (ostatnią linię z e-mailem zostaw zakomentowaną, adres już jest w bazie). To samo dotyczy `voivodeships.sql`; uruchamiaj go zawsze po `schema.sql`.

## 2. Supabase: logowanie

1. **Authentication → Sign In / Providers → Email**: włączone (domyślnie jest). W tym samym miejscu ustaw **Email OTP Length** na `6`.
2. **Własna poczta (SMTP).** Na wbudowanej poczcie Supabase szablonów nie da się edytować, a domyślny mail ma tylko link, bez kodu. Wysyłamy więc z Gmaila:
   - Google: włącz weryfikację dwuetapową, potem na https://myaccount.google.com/apppasswords utwórz hasło aplikacji (nazwa np. `Supabase Wszystko nowe`). Skopiuj 16 liter, drugi raz się nie pokażą.
   - Supabase: **Authentication → Emails → Set up SMTP** (albo **SMTP Settings**), włącz **Enable custom SMTP** i wpisz: Sender email i Username = Twój adres Gmail, Sender name `Wszystko nowe`, Host `smtp.gmail.com`, Port `465`, Password = hasło aplikacji bez spacji. **Save changes**.
   - Hasło aplikacji można w każdej chwili unieważnić w tym samym miejscu w Google; wtedy trzeba wygenerować nowe i wpisać je w Supabase.
3. **Authentication → Emails → Magic link or OTP** (odblokowany po kroku 2): aplikacja loguje kodem, nie linkiem, więc mail musi zawierać kod. Ustaw:
   - Subject: `Kod do atlasu Wszystko nowe`
   - Body:
     ```html
     <p>Twój kod do atlasu Wszystko nowe:</p>
     <p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p>
     <p>Kod jest ważny przez godzinę. Jeśli to nie Ty, zignoruj tę wiadomość.</p>
     ```
   Body wklejasz w widoku **Source**. Tak samo ustaw szablon **Confirm signup** (Supabase wysyła go tylko przy pierwszym logowaniu nowego adresu).
4. **Authentication → URL Configuration**:
   - Site URL: adres z Vercela (uzupełnisz po kroku 3, np. `https://wszystko-nowe.vercel.app`, później Twoja subdomena).
   - Redirect URLs: dodaj ten sam adres.

## 3. Vercel: strona

1. vercel.com → **Add New → Project** → wybierz repozytorium `koncpt-hash/wszystko-nowe` → **Import**.
2. Framework: **Vite** (wykryje sam).
3. Przed kliknięciem **Deploy** rozwiń **Environment Variables** i dodaj:

   | Nazwa | Skąd wziąć |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → anon / publishable |
   | `SUPABASE_URL` | to samo co `VITE_SUPABASE_URL` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API Keys → service_role / secret (tajny!) |
   | `CRON_SECRET` | dowolny długi losowy ciąg, np. z menedżera haseł |

4. **Deploy**. Po chwili dostaniesz adres strony. Wpisz go w Supabase (krok 2.4).

## 4. Pierwsze logowanie i import danych

1. Otwórz stronę z Vercela, wpisz swój e-mail, kliknij **Wyślij kod** i wpisz 6 cyfr z maila. Na iPhonie najlepiej od razu z ikony na ekranie głównym (Udostępnij → Do ekranu początkowego): ikona ma osobną pamięć i nie traci logowania po tygodniu.
2. W obecnym atlasie na claude.ai kliknij **Eksportuj bazę (JSON)** (pasek nad listą miejsc) i zapisz plik.
3. W nowej aplikacji: zakładka **Import danych** → wybierz zapisany plik.
4. Zakładka **Rejestr** powinna pokazać wszystkie miejsca.

## 5. GitHub: cotygodniowa kopia bazy

1. GitHub → repozytorium → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
2. Zakładka **Actions → Kopia bazy → Run workflow**, żeby sprawdzić, że działa. W repozytorium pojawi się folder `backup/`.

## Co działa automatycznie

- **Codziennie** Vercel wywołuje `/api/keepalive`, które zapisuje znacznik w tabeli `heartbeat`. Dzięki temu darmowy projekt Supabase nie zostanie wstrzymany.
- **Co wtorek** GitHub zapisuje kopię wszystkich tabel w `backup/`.
- **Każda zmiana** w repozytorium publikuje się na Vercelu sama.
