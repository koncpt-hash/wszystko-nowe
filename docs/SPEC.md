# Wszystko nowe — specyfikacja interfejsu

Kopia dokumentu z 30.11.2026. Wersja robocza, edytowana na bieżąco: https://claude.ai/artifact/TVT2Mr7CVtei9DCx17Sv3F. Przy rozbieżnościach obowiązuje nowsza wersja; po zmianach w dokumencie trzeba odświeżyć ten plik.

## Cel i zakres

Aplikacja to osobisty atlas projektu fotograficznego „Wszystko nowe”: mapa nowych obiektów w Polsce (zbudowanych od 2020 lub zapowiedzianych) z planowaniem wyjazdów i archiwum zdjęć. Jedynym użytkownikiem jest autor projektu, więc interfejs ma być szybki w terenie, a nie uniwersalny.

- **Adres:** wszystko-nowe.vercel.app
- **Stos:** Vite + React + TypeScript, Supabase (baza, logowanie kodem z maila, magazyn zdjęć), Vercel
- **Mapa:** MapLibre z jasnym stylem MapTiler lub OpenFreeMap; nazwy dzielnic bez wersalików
- **Kierunek wizualny:** mapa w stylu Placeme (pełny ekran, lista z boku, wyciszone tło); typografia i paleta w duchu harvey.ai / jackandjill.ai (szeryfowe nagłówki, ciepłe kolory, przeplot jasnych i ciemnych sekcji)
- **Zasady stałe:** bez tekstu wersalikami, minimum 12 px
- **Poza zakresem tej specyfikacji:** nic; wersja na telefon, desktop, Archiwum i Kolekcje są opisane niżej.

**Jak czytać kryteria akceptacji.** Sekcje z logiką warunkową mają job story (po co to jest) i kryteria w formacie Zakładając / Kiedy / Wtedy (jak sprawdzić, że działa). Kryterium oznaczone „propozycja” to założenie, które wyszło przy pisaniu i czeka na decyzję.

## Zasady

Desktop służy do analizy i przeglądu, telefon do lokalizacji i nawigacji; przy sporze o to, co ma pierwszeństwo, rozstrzyga ta zasada.

|  | Desktop | Telefon |
| --- | --- | --- |
| Rola | Analiza, przegląd, planowanie wyjazdów | Teren: co jest blisko i jak tam dojechać |
| Pierwszeństwo | Filtry, porównywanie, eksporty, archiwum | Nawigacja, przystanki, oznaczanie sesji |
| Typowy moment | Wieczór przy laptopie, układanie trasy | Samochód, sprzęt w bagażniku, telefon w ręce |
| Cel interakcji | Pełny obraz | Dwa stuknięcia od otwarcia do trasy na CarPlay |

## Logowanie

Logowanie odbywa się bez hasła, 6-cyfrowym kodem z maila, raz na urządzenie; potem aplikacja otwiera się od razu.

- **Ekran logowania:** logo, pole e-mail, przycisk „Wyślij kod”; potem pole na 6 cyfr i „Zaloguj”.
- **Kod zamiast linku:** link z maila na iPhonie otwiera się w Safari, a aplikacja z ikony na ekranie głównym ma osobną pamięć. Kod wpisuje się w tym samym oknie, więc działa w obu miejscach.
- **Dostęp:** tylko adresy z listy dozwolonych (tabela allowed_users). Inny adres dostaje komunikat „Ten adres nie ma dostępu”.
- **Sesja:** zapamiętana na urządzeniu i odnawiana w tle. Ponowne logowanie tylko po „Wyloguj”, wyczyszczeniu danych przeglądarki, na nowym urządzeniu lub w nowej przeglądarce. Safari na iPhonie może usunąć dane strony nieużywanej przez około tydzień; aplikacja z ikony jest z tego zwolniona, dlatego na telefonie zalecana jest ikona.
- **„Wyloguj”:** w menu; potrzebne rzadko, np. na cudzym komputerze.

### Kryteria akceptacji: logowanie

*Job story: Kiedy pierwszy raz otwieram atlas na nowym urządzeniu, chcę zalogować się raz i bez hasła, żeby potem po prostu z niego korzystać.*

**KA-L1. Poprawny kod**

- Zakładając, że wpisałem swój adres i dostałem kod,
- kiedy wpisuję kod w aplikacji z ikony na ekranie głównym,
- wtedy jestem zalogowany w tej aplikacji, a po jej zamknięciu i ponownym otwarciu nie muszę się logować.

**KA-L2. Zły lub przeterminowany kod**

- Zakładając, że wpisuję błędny albo przeterminowany kod,
- kiedy naciskam „Zaloguj”,
- wtedy widzę komunikat „Kod jest nieprawidłowy lub wygasł” i przycisk „Wyślij nowy kod”.

**KA-L3. Adres spoza listy**

- Zakładając, że wpisuję adres, którego nie ma w allowed_users,
- kiedy próbuję się zalogować,
- wtedy widzę komunikat „Ten adres nie ma dostępu” i nie mam wglądu w żadne dane.

## Układ ekranu

Ekran składa się z mapy i listy miejsc, nad którą stoją trzy zakładki z licznikami.

| Element | Zachowanie |
| --- | --- |
| Nagłówek | Statystyki w formacie „100/10 (10%)”: wszystkie miejsca / sfotografowane (odsetek). Więcej nie trzeba. |
| Zakładki nad listą | Do zrobienia (domyślna), Sfotografowane, Wszystkie; każda z licznikiem |
| Pasek „Nadchodzące” | Zawsze 6 najbliższych otwarć w całej bazie, niezależnie od filtrów |
| Lista | Karty miejsc z ikoną „+” (dodaj przystanek); klik otwiera modal |
| Mapa | Piny według statusu; miejsca o przybliżonej lokalizacji mają pin przerywany |

Status w filtrze ma tylko trzy stany: otwarte, w budowie, zapowiedziane. „Sfotografowane” nie jest statusem, tylko zakładką.

## Widok startowy

Na starcie aplikacja pokazuje zakładkę „Do zrobienia” z filtrem województwa, w którym jesteś; to samo na desktopie i na telefonie.

- **Domyślny filtr:** Lokalizacja = województwo według geolokalizacji, widoczny jako etykieta (np. „Mazowieckie ×”). Bez zgody na lokalizację: mazowieckie.
- **Mapa:** wyśrodkowana na Twojej lokalizacji, a bez zgody na wybranym województwie.
- **Dane:** ładowane są wszystkie miejsca; filtr decyduje tylko o tym, co widać.
- **„Wyczyść filtry”** zdejmuje wszystko, łącznie z domyślnym województwem, i pokazuje całą Polskę.
- **„Nadchodzące” nie jest włączone na starcie:** pasek u góry już pokazuje 6 najbliższych otwarć, a stuknięcie w kartę z paska przesuwa mapę na to miejsce i otwiera jego kartę.

### Kryteria akceptacji: widok startowy

**KA-W1. Start z lokalizacją**

- Zakładając, że dałem zgodę na lokalizację i jestem w zachodniopomorskim,
- kiedy otwieram aplikację,
- wtedy widzę zakładkę „Do zrobienia”, etykietę „Zachodniopomorskie ×” i mapę wyśrodkowaną na mnie.

**KA-W2. Start bez lokalizacji**

- Zakładając, że nie dałem zgody na lokalizację,
- kiedy otwieram aplikację,
- wtedy filtr to „Mazowieckie ×”, a mapa pokazuje to województwo.

**KA-W3. Wyczyszczenie domyślnego filtra**

- Zakładając, że aktywny jest tylko domyślny filtr województwa,
- kiedy naciskam „Wyczyść filtry”,
- wtedy etykieta znika, a lista i mapa pokazują miejsca z całej Polski.

**KA-W4. Karta z paska „Nadchodzące”**

- Zakładając, że miejsce z paska leży poza aktywnym województwem,
- kiedy stukam w jego kartę,
- wtedy mapa przesuwa się na to miejsce i otwiera się jego karta, a filtry się nie zmieniają (propozycja).

## Filtry

Panel filtrów ma pięć grup, a aktywne filtry widać jako etykiety nad listą.

1. **Data otwarcia:** „Nadchodzące” na pierwszym miejscu, potem lata
2. **Status:** otwarte, w budowie, zapowiedziane
3. **Typ:** kategorie alfabetycznie
4. **Lokalizacja:** według województw
5. **Trasy:** zapisane trasy

Ta sama kolejność obowiązuje na desktopie i na telefonie.

**Etykiety aktywnych filtrów** stoją nad listą, każda z krzyżykiem, obok licznik wyników w formacie „6 z 109”.

**„Wyczyść filtry”** zdejmuje wszystkie filtry z panelu, ale nie zmienia wybranej zakładki. Osobnego przycisku „Widok domyślny” nie ma: powrót to Wyczyść filtry, a potem Data otwarcia → Nadchodzące.

**„Nadchodzące”** oznacza 6 najbliższych otwarć. Połączone z innymi filtrami daje 6 najbliższych w ich obrębie (np. 6 najbliższych data center w mazowieckim). Pasek na górze ekranu pokazuje zawsze globalne 6.

### Kryteria akceptacji: filtry

*Job story: Kiedy planuję wyjazd, chcę zawęzić mapę do regionu, typu i terminu, żeby widzieć tylko to, co warto objechać.*

**KA-F1. „Wyczyść filtry” nie zmienia zakładki**

- Zakładając, że jestem w zakładce „Sfotografowane” i mam aktywne filtry Status i Typ,
- kiedy naciskam „Wyczyść filtry”,
- wtedy wszystkie filtry panelu są odznaczone, etykiety nad listą znikają, a zakładka „Sfotografowane” zostaje wybrana.

**KA-F2. Usunięcie jednej etykiety**

- Zakładając, że aktywne są filtry Typ = data center i Lokalizacja = mazowieckie,
- kiedy klikam krzyżyk na etykiecie „data center”,
- wtedy znika tylko ten filtr, a lista, mapa i licznik „X z 109” odświeżają się od razu.

**KA-F3. „Nadchodzące” w połączeniu z innym filtrem**

- Zakładając, że wybieram Data otwarcia = Nadchodzące i Typ = data center,
- kiedy lista się odświeża,
- wtedy pokazuje najwyżej 6 data center z najbliższą przyszłą datą otwarcia, od najbliższej, a pasek na górze nadal pokazuje globalne 6.

**KA-F4. Mniej niż 6 wyników (propozycja)**

- Zakładając, że filtry zostawiają tylko 2 nadchodzące otwarcia,
- kiedy lista się odświeża,
- wtedy pokazuje te 2 miejsca bez komunikatu o braku pozostałych.

**KA-F5. Miejsca bez dokładnej daty (propozycja)**

- Zakładając, że miejsce ma tylko rok otwarcia (np. „2027”),
- kiedy liczę „Nadchodzące”,
- wtedy traktuję je jak grudzień tego roku, a miejsca bez żadnej daty pomijam.

**KA-F6. Brak wyników (propozycja)**

- Zakładając, że żadne miejsce nie spełnia filtrów,
- kiedy lista się odświeża,
- wtedy widzę komunikat „Brak miejsc dla tych filtrów” i przycisk „Wyczyść filtry”.

## Wyszukiwarka

Jedno pole wyszukiwania przeszukuje Twoje miejsca i adresy, a wynik działa jak dodatkowy filtr.

- **Miejsce w układzie:** nad listą, nad zakładkami. Na telefonie ikona lupy, która rozwija pole.
- **Wyniki w dwóch grupach:**
  - *Miejsca:* dopasowanie po nazwie, mieście i notatce (np. „Dino”, „Garwolin”, „Atman”).
  - *Adresy i miejscowości:* wyszukiwanie MapTiler; wybór wyniku przesuwa mapę, nie filtruje listy.
- **Jak filtr:** zatwierdzone wyszukiwanie zawęża listę i mapę, pojawia się etykieta „Szukaj: Dino ×” obok innych filtrów. „Wyczyść filtry” zdejmuje także ją; zakładka się nie zmienia.
- **Polskie znaki:** wielkość liter i polskie znaki są ignorowane.

### Kryteria akceptacji: wyszukiwarka

*Job story: Kiedy przypominam sobie obiekt albo planuję wyjazd w konkretne miejsce, chcę wpisać kilka liter, żeby od razu go znaleźć albo zobaczyć, co jest w okolicy.*

**KA-S1. Wyszukiwanie miejsca**

- Zakładając, że w bazie są sklepy Dino,
- kiedy wpisuję „dino”,
- wtedy w grupie „Miejsca” widzę pasujące sklepy, a po zatwierdzeniu lista i mapa pokazują tylko je, z etykietą „Szukaj: dino ×”.

**KA-S2. Polskie znaki**

- Zakładając, że w bazie jest miejsce w Łochowie,
- kiedy wpisuję „lochow”,
- wtedy to miejsce jest wśród wyników.

**KA-S3. Wyszukiwanie adresu**

- Zakładając, że wpisuję „Ustronie Morskie”,
- kiedy wybieram wynik z grupy „Adresy i miejscowości”,
- wtedy mapa przesuwa się na tę miejscowość, a filtry i lista zostają bez zmian.

**KA-S4. Wyszukiwanie razem z filtrami**

- Zakładając, że aktywny jest filtr Lokalizacja = mazowieckie,
- kiedy szukam „dino”,
- wtedy widzę tylko sklepy Dino w mazowieckim, a licznik pokazuje ich liczbę (np. „4 z 109”).

**KA-S5. Wyczyszczenie wyszukiwania**

- Zakładając, że aktywna jest etykieta „Szukaj: dino”,
- kiedy klikam jej krzyżyk albo czyszczę pole,
- wtedy wyszukiwanie znika, a pozostałe filtry zostają.

**KA-S6. Brak wyników**

- Zakładając, że żadne miejsce ani adres nie pasuje do wpisanego tekstu,
- kiedy patrzę na listę podpowiedzi,
- wtedy widzę komunikat „Nic nie znaleziono”.

**KA-S7. Szukanie w innej zakładce (propozycja)**

- Zakładając, że jestem w zakładce „Do zrobienia”, a szukane miejsce jest sfotografowane,
- kiedy wpisuję jego nazwę,
- wtedy podpowiedź pokazuje je z dopiskiem „w Sfotografowanych”, a jej wybór przełącza zakładkę i otwiera modal.

## Sortowanie listy

Lista ma cztery opcje sortowania, a domyślna zależy od zakładki i lokalizacji.

| Sortowanie | Zasada | Domyślne gdy |
| --- | --- | --- |
| Najbliżej mnie | Od najbliższego według lokalizacji | Do zrobienia, Wszystkie (z lokalizacją) |
| Data otwarcia | Od najbliższej przyszłej daty; miejsca bez daty na końcu | Do zrobienia, Wszystkie (bez lokalizacji) |
| Ostatnio dodane | Od najnowszego wpisu w bazie | — |
| Nazwa A–Z | Alfabetycznie, z polskimi znakami | — |
| Data sesji (najnowsze) | Tylko w zakładce Sfotografowane | Sfotografowane |

- **Miejsce:** rząd „Sortuj: … ▾” nad listą, tylko w widoku Lista (na desktopie też nad listą). Na telefonie wybór otwiera kartę od dołu z opcjami.
- **To nie filtr:** sortowanie nie ma etykiety, a „Wyczyść filtry” go nie zmienia.
- **Z „Nadchodzące”:** gdy ten filtr jest aktywny, lista sortuje się po dacie otwarcia, a wybór sortowania jest chwilowo nieaktywny z dopiskiem dlaczego.
- **Zapamiętywanie:** wybrane sortowanie zostaje dla danej zakładki do końca sesji (propozycja).

### Kryteria akceptacji: sortowanie

*Job story: Kiedy przeglądam listę, chcę ułożyć ją według tego, co teraz jest ważne (odległość, termin, nowości), żeby od razu widzieć właściwe miejsca na górze.*

**KA-O1. Domyślne z lokalizacją**

- Zakładając, że lokalizacja jest włączona i jestem w zakładce „Do zrobienia”,
- kiedy otwieram widok Lista,
- wtedy sortowanie to „Najbliżej mnie”, a każda karta pokazuje odległość.

**KA-O2. Domyślne bez lokalizacji**

- Zakładając, że lokalizacja jest wyłączona,
- kiedy otwieram widok Lista,
- wtedy sortowanie to „Data otwarcia”, a opcja „Najbliżej mnie” jest na liście z dopiskiem „włącz lokalizację”.

**KA-O3. Zakładka Sfotografowane**

- Zakładając, że przechodzę do zakładki „Sfotografowane”,
- kiedy patrzę na sortowanie,
- wtedy domyślnie jest „Data sesji (najnowsze)”.

**KA-O4. Ostatnio dodane**

- Zakładając, że poniedziałkowy przegląd dodał 3 miejsca,
- kiedy wybieram „Ostatnio dodane”,
- wtedy te 3 miejsca są na górze listy.

**KA-O5. Sortowanie a czyszczenie filtrów**

- Zakładając, że wybrałem „Nazwa A–Z” i mam aktywne filtry,
- kiedy naciskam „Wyczyść filtry”,
- wtedy filtry znikają, a sortowanie zostaje „Nazwa A–Z”.

**KA-O6. Sortowanie przy „Nadchodzące”**

- Zakładając, że aktywny jest filtr „Nadchodzące”,
- kiedy patrzę na sortowanie,
- wtedy lista jest ułożona po dacie otwarcia, a wybór sortowania jest nieaktywny z dopiskiem „Nadchodzące sortują się po dacie”.

## Skróty

Dwa skróty w nagłówku prowadzą do widoków specjalnych.

- **Sfotografowane** otwiera Archiwum: siatkę zdjęć z sesji (szczegóły w sekcji Wersja desktopowa).
- **Trasy** włącza tryb trasy: trasa narysowana na mapie, miejsca w kolejności jazdy, odległości w kilometrach i wybór promienia od trasy: 5, 10, 20 lub 40 km.

## Modal miejsca

Modal ma dwa przyciski obok siebie, trzeci pod nimi na całą szerokość i dwa linki.

- **Rząd 1:** „Nawiguj” i „Dodaj przystanek” obok siebie (bez listy rozwijanej; na telefonie wygodniej). Po dodaniu drugi przycisk zmienia się w „Przystanek ✓”.
- **Rząd 2:** „Oznacz jako sfotografowane” na całą szerokość.
- **Linki:** „Pokaż na mapie” i „Pokaż źródło ↗”.
- **Menu „⋯”:** „Cofnij oznaczenie”, z potwierdzeniem.

### Kontekstowy przycisk główny

Przycisk główny zależy od odległości (geolokalizacja) i stanu miejsca.

| Sytuacja | Przycisk główny | Pozostałe |
| --- | --- | --- |
| Domyślnie lub daleko od miejsca | Nawiguj | Oznacz jako sfotografowane jako drugorzędny |
| W promieniu ok. 500 m | Oznacz jako sfotografowane | Nawiguj jako drugorzędny |
| Miejsce już sfotografowane | Sfotografowane ✓ (stan) | Dodaj sesję |

### Okno oznaczania

Oznaczenie tworzy sesję zdjęciową; jedno miejsce może mieć wiele sesji.

- **Pola:** data sesji, kilka zdjęć z wyborem okładki, notatka. Nic więcej.
- **Bez zdjęć:** zapis jest dozwolony; miejsce dostaje oznaczenie „brak zdjęć” i zdjęcia można dodać później.
- **Magazyn:** prywatny zasobnik „photos” w Supabase; tabele photo_sessions i photos już są w schemacie.

### Kryteria akceptacji: modal

*Job story: Kiedy stoję przy obiekcie, chcę jednym ruchem oznaczyć go jako sfotografowany, żeby nie szukać go na liście i nie tracić światła.*

**KA-M1. Daleko od miejsca**

- Zakładając, że geolokalizacja jest włączona i jestem dalej niż 500 m od miejsca,
- kiedy otwieram jego modal,
- wtedy przyciskiem głównym jest „Nawiguj”.

**KA-M2. Przy miejscu**

- Zakładając, że jestem w promieniu 500 m od miejsca,
- kiedy otwieram jego modal,
- wtedy przyciskiem głównym jest „Oznacz jako sfotografowane”, a „Nawiguj” jest drugorzędny.

**KA-M3. Brak zgody na lokalizację (propozycja)**

- Zakładając, że nie dałem zgody na geolokalizację,
- kiedy otwieram modal,
- wtedy przyciskiem głównym jest „Nawiguj” i nie pojawia się żaden komunikat o błędzie.

**KA-M4. Przycisk nie skacze pod palcem (propozycja)**

- Zakładając, że modal jest otwarty i w tym czasie wchodzę w promień 500 m,
- kiedy patrzę na przyciski,
- wtedy ich układ się nie zmienia; nowy układ pojawia się przy następnym otwarciu modalu.

**KA-M5. Zapis bez zdjęć**

- Zakładając, że w oknie oznaczania podałem datę i nie dodałem zdjęć,
- kiedy naciskam „Zapisz”,
- wtedy miejsce przechodzi do zakładki „Sfotografowane”, pinezka dostaje kolor sfotografowanych, a karta oznaczenie „brak zdjęć”.

**KA-M6. Data sesji (propozycja)**

- Zakładając, że otwieram okno oznaczania,
- kiedy patrzę na pole daty,
- wtedy domyślnie jest dzisiejsza data, a daty z przyszłości nie da się wybrać.

**KA-M7. Cofnięcie oznaczenia (do decyzji)**

- Zakładając, że miejsce jest sfotografowane i ma sesję ze zdjęciami,
- kiedy wybieram ⋯ → „Cofnij oznaczenie” i potwierdzam,
- wtedy miejsce wraca do zakładki „Do zrobienia”. Do decyzji: czy sesje i zdjęcia są usuwane, czy zostają w Archiwum.

## Przystanki i nawigacja

Przystanki zbiera się z modalu („Dodaj przystanek”) albo ikoną „+” na karcie w liście.

- Po dodaniu pierwszego pojawia się pasek: „Przystanki (n) · Nawiguj · Wyczyść”.
- „Nawiguj” otwiera trasę w Google Maps od bieżącej lokalizacji przez kolejne przystanki (limit Google: 10 punktów).
- „Nawiguj” w modalu prowadzi do jednego miejsca.

### Kryteria akceptacji: przystanki

*Job story: Kiedy jadę w trasie, chcę zebrać kilka obiektów po drodze i odpalić jedną nawigację, żeby nie wpisywać adresów po kolei.*

**KA-P1. Pierwszy przystanek**

- Zakładając, że nie mam żadnych przystanków,
- kiedy klikam „+” na karcie miejsca,
- wtedy pojawia się pasek „Przystanki (1) · Nawiguj · Wyczyść”, a „+” na karcie zmienia się w „✓”.

**KA-P2. Usunięcie przystanku z modalu**

- Zakładając, że miejsce jest przystankiem i w modalu widzę „Przystanek ✓”,
- kiedy naciskam ten przycisk,
- wtedy miejsce przestaje być przystankiem, a licznik w pasku zmniejsza się o 1.

**KA-P3. Kolejność w nawigacji**

- Zakładając, że mam 4 przystanki,
- kiedy naciskam „Nawiguj” w pasku,
- wtedy Google Maps otwiera trasę od mojej lokalizacji przez przystanki w kolejności dodania.

**KA-P4. Limit Google Maps (propozycja)**

- Zakładając, że mam już 10 przystanków,
- kiedy próbuję dodać jedenasty,
- wtedy przystanek się nie dodaje i widzę komunikat „Google Maps obsługuje do 10 przystanków”.

**KA-P5. Przystanki na każdym urządzeniu**

- Zakładając, że wieczorem dodałem przystanki na laptopie,
- kiedy rano otwieram aplikację w telefonie,
- wtedy widzę te same przystanki w tej samej kolejności (zapisane w bazie, nie w przeglądarce).

## Korekta lokalizacji

Miejsca z przybliżoną lokalizacją mają przerywany pin i link „Popraw” w modalu.

Pinezkę można poprawić na trzy sposoby:

1. Przeciągnąć ją na mapie.
2. „Ustaw w mojej lokalizacji”, gdy stoi się na miejscu.
3. Wkleić współrzędne.

Po zapisie miejsce traci oznaczenie przybliżonej lokalizacji, a ręczna korekta jest chroniona: cotygodniowy przegląd jej nie nadpisuje.

### Kryteria akceptacji: korekta lokalizacji

*Job story: Kiedy stoję przy obiekcie i widzę, że pinezka jest obok, chcę ją poprawić na miejscu, żeby następnym razem nawigacja prowadziła pod właściwy adres.*

**KA-K1. Przeciągnięcie pinezki**

- Zakładając, że miejsce ma przybliżoną lokalizację i kliknąłem „Popraw”,
- kiedy przeciągam pinezkę i naciskam „Zapisz”,
- wtedy nowe współrzędne są zapisane, a pinezka ma pełny obrys zamiast przerywanego.

**KA-K2. Anulowanie**

- Zakładając, że przeciągnąłem pinezkę,
- kiedy naciskam „Anuluj”,
- wtedy pinezka wraca na poprzednie miejsce i nic się nie zapisuje.

**KA-K3. Moja lokalizacja (propozycja)**

- Zakładając, że dokładność GPS jest gorsza niż 50 m,
- kiedy naciskam „Ustaw w mojej lokalizacji”,
- wtedy widzę ostrzeżenie o niskiej dokładności i mogę mimo to zapisać.

**KA-K4. Wklejone współrzędne**

- Zakładając, że wklejam „52.48999, 21.35874” albo link z Google Maps,
- kiedy naciskam „Zapisz”,
- wtedy pinezka przenosi się w to miejsce; jeśli tekstu nie da się odczytać jako współrzędnych, widzę komunikat o błędzie i nic się nie zapisuje.

**KA-K5. Ochrona przed przeglądem**

- Zakładając, że lokalizacja miejsca została poprawiona ręcznie,
- kiedy cotygodniowy przegląd znajdzie dla niego inne współrzędne,
- wtedy współrzędne w bazie się nie zmieniają.

## Menu listy i eksporty

Eksporty są schowane w menu „⋯” przy liście, bo używa się ich rzadko.

- **Eksportuj do Google Maps (offline):** plik CSV z widocznymi miejscami do zaimportowania w Moich mapach.
- **Eksport bazy (JSON):** pełna kopia miejsc i tras.

**Usunięte z interfejsu:** oznaczenie „nowy budynek / adaptacja”. Istniejące dane zostają w bazie, ale są ukryte, a przegląd przestaje je uzupełniać.

## Dane i cotygodniowy przegląd

Decyzje z makiety wymagają trzech zmian w danych i w przeglądzie.

- **Województwo:** nowe pole, wyliczane ze współrzędnych; przegląd wypełnia je dla nowych miejsc.
- **Ochrona ręcznych korekt:** przegląd nie zmienia lokalizacji poprawionej ręcznie ani pola sfotografowania.
- **„Nowy budynek / adaptacja”:** przegląd przestaje je uzupełniać.
- **Źródło danych:** przegląd zapisuje dziś do starego atlasu; po uruchomieniu nowej aplikacji ma pisać do Supabase.

## Ikony i pinezki

Na mapie jest jeden kształt pinezki dla wszystkich typów; ikony typów pojawiają się tylko w liście, modalu i filtrach.

### Pinezka na mapie

| Cecha | Co oznacza |
| --- | --- |
| Kształt | Jeden, wspólny dla wszystkich typów (bez ikony w środku) |
| Kolor | Status: otwarte, w budowie, zapowiedziane; czwarty, osobny kolor dla sfotografowanych (niezależnie od statusu) |
| Obrys przerywany | Lokalizacja przybliżona |
| Zaznaczenie | Pinezka powiększona i z obwódką, gdy miejsce jest otwarte w modalu |
| Przystanek | Numer kolejności obok pinezki |
| Skupiska | Przy oddaleniu pinezki łączą się w kółko z liczbą |

Sfotografowane miejsca są domyślnie ukryte (zakładka „Do zrobienia”). W zakładkach „Sfotografowane” i „Wszystkie” mają własny, czwarty kolor pinezki, wyraźnie inny od trzech kolorów statusu.

### Zestaw ikon

Propozycja: [Phosphor Icons](https://phosphoricons.com), licencja MIT. Ma kilka grubości kreski (cienka, lekka, zwykła), więc pasuje do szeryfowej typografii i nie kojarzy się z domyślnym wyglądem shadcn/ui (który używa Lucide). Zapasowo: [Iconoir](https://iconoir.com), też MIT.

- **Grubość:** jedna w całej aplikacji (lekka lub zwykła)
- **Rozmiary:** 16 px w liście i etykietach filtrów, 20 px w przyciskach i modalu
- **Kolor:** dziedziczony z tekstu; bez kolorowania według typu
- **Zakres:** ikona przy każdym typie z listy kategorii oraz ikony akcji (nawigacja, przystanek, aparat, menu, zamknij, lokalizacja, eksport)

## Wersja na telefon

Na telefonie lista i mapa to dwa widoki pod jednym, przyklejonym blokiem sterowania; miejsce otwiera się jako karta wysuwana od dołu.

| Element | Zachowanie |
| --- | --- |
| Nagłówek | Logo, lupa (wyszukiwarka), menu. W menu: Trasy, Archiwum, statystyki, aplikacja do nawigacji, eksporty, wyloguj |
| Pasek „Nadchodzące” | Przewijane karty z datą ostatniej aktualizacji (data ostatniego cotygodniowego przeglądu) |
| Blok przyklejony do góry | Rząd 1: przycisk „Filtry (n)” i przełącznik Lista / Mapa (domyślnie Mapa). Rząd 2: zakładki Do zrobienia / Sfotografowane / Wszystkie. Rząd 3: przewijane etykiety aktywnych filtrów i licznik „X z 109”. Wspólny dla listy i mapy |
| Widok Mapa | Mapa wypełnia resztę ekranu, bez przewijania strony; przycisk „moja lokalizacja” |
| Widok Lista | Karty z oznaczeniem statusu i typu, nazwą, miejscowością, datą otwarcia i ikoną „+” (przystanek) |
| Filtry | Pełnoekranowa warstwa otwierana przyciskiem „Filtry (n)”; w nagłówku „Wyczyść”, na dole „Pokaż X wyników” z licznikiem na żywo. Zatwierdzenie wraca do widoku, z którego przyszedłeś |
| Karta miejsca | Wysuwana od dołu. Stan 1 (połowa ekranu): nazwa, status, typ, odległość i wszystkie trzy przyciski akcji. Stan 2 (pełna wysokość): plus linki, notatka, korekta lokalizacji, sesje zdjęciowe. W obu stanach przyciski akcji są przyklejone do dołu ekranu, a treść nad nimi się przewija (tak samo jak w panelu na desktopie) |
| Przystanki | Pasek „Przystanki (n) · Nawiguj · Wyczyść” przyklejony do dołu, widoczny nad mapą i listą |

**Propozycje do potwierdzenia:**

- Pasek „Nadchodzące” zwija się w widoku Mapa, żeby mapa miała więcej miejsca.
- Liczby przy opcjach filtrów uwzględniają pozostałe wybrane filtry (np. „Hotel (4)” zmienia się po zaznaczeniu województwa).
- Karta na liście pokazuje odległość od Ciebie, gdy lokalizacja jest włączona.

### Kryteria akceptacji: wersja na telefon

*Job story: Kiedy jestem w trasie z telefonem w ręce, chcę jednym kciukiem zobaczyć, co jest wokół, i uruchomić nawigację, żeby nie zatrzymywać się na długie klikanie.*

**KA-T1. Zakładka wspólna dla listy i mapy**

- Zakładając, że w widoku Lista wybrałem zakładkę „Sfotografowane”,
- kiedy przełączam na Mapa,
- wtedy mapa pokazuje tylko sfotografowane miejsca, a zakładka „Sfotografowane” jest nadal zaznaczona.

**KA-T2. Powrót z filtrów**

- Zakładając, że jestem w widoku Lista i otwieram filtry,
- kiedy naciskam „Pokaż X wyników”,
- wtedy wracam do widoku Lista z nowymi filtrami.

**KA-T3. Licznik przy przycisku filtrów**

- Zakładając, że aktywne są 2 filtry,
- kiedy patrzę na blok sterowania,
- wtedy przycisk ma etykietę „Filtry (2)”, a pod zakładkami widzę obie etykiety filtrów.

**KA-T4. Mapa nie walczy z przewijaniem**

- Zakładając, że jestem w widoku Mapa,
- kiedy przesuwam palcem po mapie,
- wtedy przesuwa się mapa, a strona stoi w miejscu.

**KA-T5. Karta po stuknięciu w pinezkę**

- Zakładając, że jestem w widoku Mapa,
- kiedy stukam w pinezkę,
- wtedy od dołu wysuwa się karta na połowę ekranu z przyciskami „Nawiguj”, „Dodaj przystanek” i „Oznacz jako sfotografowane”, a mapa nad nią zostaje widoczna.

**KA-T6. Podmiana karty**

- Zakładając, że karta jednego miejsca jest otwarta,
- kiedy stukam w inną pinezkę,
- wtedy karta pokazuje nowe miejsce bez zamykania i ponownego otwierania.

**KA-T7. Rozwinięcie karty**

- Zakładając, że karta jest w stanie 1,
- kiedy przeciągam ją w górę,
- wtedy rozwija się na pełną wysokość, przyciski akcji zostają przyklejone do dołu ekranu, a treść nad nimi się przewija.

**KA-T8. Karta z listy (propozycja)**

- Zakładając, że jestem w widoku Lista,
- kiedy stukam w kartę miejsca,
- wtedy karta otwiera się od razu w stanie 2.

**KA-T9. Korekta pinezki na telefonie**

- Zakładając, że karta jest w stanie 2,
- kiedy stukam „Popraw”,
- wtedy karta się zwija, mapa się odsłania, a pinezkę można przeciągnąć (dalej jak KA-K1 i KA-K2).

## Wersja desktopowa

Desktop ma układ trzech kolumn (filtry, lista, mapa) z dwoma stanami zwinięcia i kartą miejsca jako panelem nad prawą częścią mapy.

### Układ i jego stany

| Stan | Co widać | Jak wejść / wyjść |
| --- | --- | --- |
| Domyślny | Filtry, lista, mapa | Start aplikacji; „Przywróć układ” z pozostałych stanów |
| Lista zwinięta | Filtry i mapa; lista schowana do wąskiego paska z licznikiem | Przycisk zwijania na krawędzi listy; ten sam przycisk ją rozwija |
| Mapa na całą szerokość | Tylko mapa; aktywne filtry jako etykiety w lewym górnym rogu mapy | Przycisk rozciągnięcia na mapie; „Przywróć układ” wraca do stanu domyślnego |

- Filtry są widoczne zawsze, poza trybem mapy na całą szerokość: to jedyny sposób ich ukrycia.
- Układ zostaje zapamiętany do końca sesji (propozycja).

### Pozostałe ustalenia

- **Karta miejsca:** panel nad prawą częścią mapy; lista i wybrana pinezka zostają widoczne, kliknięcie innego miejsca podmienia panel. Treść (notatka, lokalizacja, miniatury sesji) przewija się, a przyciski akcji są przyklejone do dołu panelu: „Nawiguj” i „Dodaj przystanek” obok siebie, „Oznacz jako sfotografowane” pod nimi.
- **Podświetlanie:** najechanie na kartę w liście podświetla pinezkę na mapie.
- **Tryb trasy:** miejsca w kolejności jazdy z pozycją na trasie („km 118”) i odległością od trasy; pas na mapie pokazuje wybrany promień.
- **Archiwum:** siatka sesji z filtrami rok, typ, województwo; sesja „brak zdjęć” ma skrót „dodaj zdjęcia”; kliknięcie otwiera sesję w dużym widoku.
- **Korekta lokalizacji:** pełny ekran mapy, stara pozycja jako przerywane kółko, nowa jako pinezka; „Zapisz” i „Anuluj” w górnym pasku.
- **Nawigacja:** bez karty „Jedź” i bez wyboru aplikacji; „Nawiguj” otwiera Google Maps w przeglądarce.

### Kryteria akceptacji: wersja desktopowa

*Job story: Kiedy wieczorem przeglądam bazę i planuję wyjazd, chcę dać mapie tyle miejsca, ile potrzebuję, nie tracąc filtrów, żeby ocenić, co gdzie leży.*

**KA-D1. Zwinięcie listy**

- Zakładając, że jestem w układzie domyślnym,
- kiedy klikam przycisk zwijania listy,
- wtedy lista chowa się do wąskiego paska z licznikiem (np. „23”), mapa zajmuje jej miejsce, a filtry zostają widoczne.

**KA-D2. Rozwinięcie listy**

- Zakładając, że lista jest zwinięta,
- kiedy klikam pasek listy,
- wtedy lista wraca w tym samym miejscu przewinięcia i z tym samym sortowaniem.

**KA-D3. Mapa na całą szerokość**

- Zakładając, że mam aktywne filtry Mazowieckie i W budowie,
- kiedy klikam przycisk rozciągnięcia mapy,
- wtedy filtry i lista się chowają, a na mapie widzę etykiety „Mazowieckie ×” i „W budowie ×” oraz przycisk „Przywróć układ”.

**KA-D4. Przywrócenie układu**

- Zakładając, że mapa jest na całą szerokość albo lista jest zwinięta,
- kiedy klikam „Przywróć układ”,
- wtedy wracam do układu filtry, lista, mapa, a filtry i wybrana zakładka się nie zmieniają.

**KA-D5. Karta miejsca na pełnej mapie**

- Zakładając, że mapa jest na całą szerokość,
- kiedy klikam pinezkę,
- wtedy panel miejsca otwiera się po prawej, a mapa zostaje rozciągnięta.

**KA-D6. Przyciski zawsze w tym samym miejscu**

- Zakładając, że w panelu miejsca jest długa notatka i kilka sesji,
- kiedy przewijam treść panelu,
- wtedy przyciski akcji zostają przyklejone do dołu panelu.

## Telefon w samochodzie

Od otwarcia aplikacji do trasy na ekranie CarPlay wystarczają dwa stuknięcia; atlas wyznacza cel, a prowadzi aplikacja nawigacyjna.

- **CarPlay:** atlas nie pojawia się na ekranie samochodu (CarPlay pokazuje tylko natywne aplikacje zatwierdzone przez Apple). „Nawiguj” przekazuje cel do Apple Map albo Google Maps, które same wyświetlają się na CarPlay.
- **Karta startowa na telefonie:** na górze ekranu, nad paskiem „Nadchodzące”. Z przystankami: „Jedź: 3 przystanki” z przyciskiem „Jedź”. Bez przystanków: „Najbliżej: nazwa, odległość” z przyciskiem „Nawiguj” (najbliższe miejsce z zakładki Do zrobienia). Bez zgody na lokalizację karta się nie pokazuje.
- **Aplikacja do nawigacji:** ustawiana raz w menu: Apple Mapy albo Google Maps. Apple Mapy prowadzą do jednego miejsca; trasa z kilkoma przystankami zawsze otwiera się w Google Maps, bo oficjalny link Apple nie obsługuje wielu celów.
- **Przystanki w bazie:** zapisane w Supabase, wspólne dla laptopa i telefonu.
- **Ikona na ekranie głównym:** aplikacja działa jako PWA: otwiera się na pełnym ekranie i nie wymaga ponownego logowania.
- **Bez zasięgu:** ostatnio pobrane miejsca są zapisane w telefonie; lista, karty i „Nawiguj” działają offline (mapa w atlasie może być wtedy pusta).

### Kryteria akceptacji: telefon w samochodzie

*Job story: Kiedy siedzę już za kierownicą ze sprzętem w bagażniku, chcę jednym stuknięciem uruchomić nawigację do miejsca sesji, żeby od razu ruszyć.*

**KA-C1. Start z przystankami**

- Zakładając, że mam 3 przystanki zaplanowane na laptopie,
- kiedy otwieram aplikację w telefonie i stukam „Jedź”,
- wtedy Google Maps otwiera trasę od mojej lokalizacji przez 3 przystanki, a na podłączonym CarPlay widać ją od razu.

**KA-C2. Start bez przystanków**

- Zakładając, że nie mam przystanków i lokalizacja jest włączona,
- kiedy otwieram aplikację,
- wtedy na górze widzę najbliższe miejsce z zakładki Do zrobienia z odległością i przyciskiem „Nawiguj”.

**KA-C3. Wybrana aplikacja do nawigacji**

- Zakładając, że w menu wybrałem Apple Mapy,
- kiedy stukam „Nawiguj” przy jednym miejscu,
- wtedy otwierają się Apple Mapy z trasą do tego miejsca.

**KA-C4. Apple Mapy i kilka przystanków**

- Zakładając, że wybrałem Apple Mapy i mam 3 przystanki,
- kiedy stukam „Jedź”,
- wtedy widzę informację „Trasa z przystankami otworzy się w Google Maps” i wybór: „Otwórz w Google Maps” albo „Tylko pierwszy przystanek w Apple Mapach”.

**KA-C5. Bez zasięgu**

- Zakładając, że telefon nie ma internetu, a aplikacja była otwierana wcześniej,
- kiedy ją otwieram,
- wtedy widzę listę i karty miejsc z dopiskiem „Bez internetu, dane z 29.11, 07:40”, a „Nawiguj” otwiera aplikację nawigacyjną.

## Kolekcje

Kolekcja to uporządkowana lista zdjęć z Archiwum, z różnych miejsc i sesji, w kolejności ustalonej ręcznie. Służy do pokazywania zdjęć komuś na pełnym ekranie i do przygotowania fotoksiążki, w której kolejność ma znaczenie.

- **Dane:** tabele `collections` (nazwa, kolejność na liście) i `collection_items` (kolekcja, zdjęcie, pozycja). Kolekcja wskazuje zdjęcia, nie kopiuje ich. Jedno zdjęcie może być w wielu kolekcjach, w jednej kolekcji najwyżej raz. Usunięcie zdjęcia z Archiwum usuwa je z kolekcji; usunięcie kolekcji nie usuwa zdjęć.
- **Wejście:** osobna pozycja „Kolekcje” w menu, obok Archiwum. Lista kolekcji to kafelki z okładką, nazwą i liczbą zdjęć.
- **Okładka:** zawsze pierwsze zdjęcie kolekcji.
- **Dodawanie:** z podglądu zdjęcia w Archiwum („Dodaj do kolekcji”, z opcją „Nowa kolekcja”) albo w kolekcji przez „Dodaj zdjęcia”: siatka wszystkich zdjęć z filtrami Archiwum, wybór wielu naraz z numerami w kolejności zaznaczania.
- **Układanie:** siatka miniatur z numerami; przeciąganie (na telefonie po przytrzymaniu) oraz w menu zdjęcia „Na początek”, „Na koniec”, „Usuń z kolekcji”.
- **Pokaz:** „Pokaż” otwiera podgląd na pełnym ekranie (ten sam co w Archiwum), z licznikiem „12 / 48”. Podpisy (miejsce, miejscowość, data sesji) są domyślnie ukryte i można je włączyć.
- **Kolejność ciągła:** na razie jedna lista bez podziału na strony. Rozkładówki (pary, strony fotoksiążki) mogą dojść później.
- **Etapy:** 1) tabele, lista kolekcji, dodawanie z podglądu, pokaz; 2) wybór wielu zdjęć i przeciąganie kolejności; 3) eksport ZIP z plikami `001_…`, `002_…` w pełnej rozdzielczości.

### Kryteria akceptacji: kolekcje

*Job story: Kiedy chcę komuś pokazać zdjęcia z kilku miejsc albo złożyć fotoksiążkę, chcę mieć je w jednym miejscu i w mojej kolejności, żeby nie szukać ich po albumach w telefonie.*

**KA-C1. Nowa kolekcja z podglądu zdjęcia**

- Zakładając, że oglądam zdjęcie w Archiwum,
- kiedy naciskam „Dodaj do kolekcji”, wybieram „Nowa kolekcja” i wpisuję nazwę,
- wtedy kolekcja powstaje z tym zdjęciem jako pierwszym i widzę ją w menu „Kolekcje”.

**KA-C2. Dodanie do istniejącej kolekcji**

- Zakładając, że kolekcja ma już zdjęcia,
- kiedy dodaję do niej kolejne zdjęcie,
- wtedy trafia ono na koniec kolekcji; jeśli już w niej jest, widzę informację i nic się nie dubluje.

**KA-C3. Wybór wielu zdjęć**

- Zakładając, że w kolekcji nacisnąłem „Dodaj zdjęcia”,
- kiedy zaznaczam trzy zdjęcia z różnych miejsc i zatwierdzam,
- wtedy trafiają na koniec kolekcji w kolejności zaznaczania, a w trakcie wyboru widzę na nich numery 1, 2, 3.

**KA-C4. Zmiana kolejności**

- Zakładając, że kolekcja ma co najmniej dwa zdjęcia,
- kiedy przeciągam zdjęcie na inne miejsce albo wybieram „Na początek” lub „Na koniec”,
- wtedy numery się przeliczają, a nowa kolejność zostaje po ponownym otwarciu aplikacji.

**KA-C5. Okładka**

- Zakładając, że zmieniam pierwsze zdjęcie kolekcji,
- kiedy wracam do listy kolekcji,
- wtedy kafelek pokazuje nowe pierwsze zdjęcie.

**KA-C6. Pokaz bez podpisów**

- Zakładając, że otwieram kolekcję,
- kiedy naciskam „Pokaż”,
- wtedy zdjęcia przewijają się na pełnym ekranie w kolejności kolekcji, bez podpisów, z licznikiem; podpisy mogę włączyć jednym przyciskiem.

**KA-C7. Usunięcia**

- Zakładając, że zdjęcie jest w kolekcji,
- kiedy usuwam je z kolekcji, wtedy zostaje w Archiwum;
- kiedy usuwam je z Archiwum, wtedy znika też z kolekcji, a pozostałe zdjęcia zachowują kolejność.

## Otwarte punkty i następne kroki

- [x] Dorysować na makiecie wersję na telefon
- [x] Dorysować widok Archiwum
- [ ] Zbudować interfejs nowej aplikacji według tej specyfikacji
- [x] Dodać pole województwa i nauczyć przegląd je wypełniać (baza wylicza je sama ze współrzędnych, supabase/voivodeships.sql)
- [x] Przełączyć cotygodniowy przegląd na Supabase (rutyna Claude Code, środowisko wszystko-nowe)
- [ ] Wrócić do pracy w Figmie po odnowieniu limitu lub przejściu na plan Professional
- [ ] Kolekcje: etap 1 (tabele, lista, dodawanie z podglądu, pokaz)
- [ ] Kolekcje: etap 2 (wybór wielu zdjęć, przeciąganie kolejności)
- [ ] Kolekcje: etap 3 (eksport ZIP do fotoksiążki)
