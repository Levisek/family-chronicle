[English](README.md) · **Čeština**

# family-chronicle

Z GEDCOM souboru a několika kronik v Markdownu vytvoří statický rodinný web: interaktivní
strom, vějíř předků, animovanou mapu stěhování, jednu stránku na každou kroniku a na každého
zemřelého člověka a k tomu doklady, na kterých všechno stojí. Stejné kroniky lze vysázet i do
PDF knihy. Živé lidi chrání pravidla a sestavení končí kontrolou, která se odmítne dokončit,
pokud by něco uniklo.

Web tvoří obyčejné HTML, JSON a trochu JavaScriptu. Žádný server, žádná databáze, žádné
sledování, takže ho můžete umístit kamkoli, kde se dají zveřejnit soubory.

Tři vzhledy (Chronicle, Night a Atlas) a barvy stromu se vybírají v panelu nastavení (ozubené
kolečko v záhlaví). Strom i vějíř umí barvit lidi podle větve, podle země narození (s malými
vlajkami historických států), podle období narození nebo podle toho, zda je doložuje nějaký
dokument; strom navíc vyznačí cestu od vybraného člověka ke kořeni, popíše generace roky
narození a když se nevejde na obrazovku, ukáže minimapu.

| Strom | Vějíř předků |
|---|---|
| ![Family tree](docs/screenshots/tree.png) | ![Ancestor fan chart](docs/screenshots/fan.png) |
| **Mapa stěhování (film)** | **Kronika s mapou** |
| ![Animated migration map](docs/screenshots/map.png) | ![Chronicle page](docs/screenshots/chronicle.png) |
| **Stránka osoby** | **Stránka PDF knihy** |
| ![Person page](docs/screenshots/person.png) | ![Book page](docs/screenshots/book-page.png) |
| **Vzhled Night, strom obarvený podle období narození** | **Vzhled Atlas, celá mapa** |
| ![Tree in the Night theme](docs/screenshots/tree-night.png) | ![Map in the Atlas theme](docs/screenshots/map-atlas.png) |
| **Panel nastavení** | **Vějíř obarvený podle země narození, s vlajkami** |
| ![Settings panel](docs/screenshots/settings.png) | ![Fan chart coloured by country of birth](docs/screenshots/fan-states.png) |

Všechny snímky obrazovky pocházejí z `example/`, vymyšlené rodiny Huberových, která je součástí
repozitáře.
**Živé demo:** [levisek.github.io/family-chronicle/cs/](https://levisek.github.io/family-chronicle/cs/) (stejná vymyšlená rodina, česká verze).

**Stav: rozpracováno.** Běží na něm můj vlastní rodinný web, ale jako veřejný projekt je
mladý. Nejslabší místo je teď ovládání dotykem na telefonech: strom i mapa fungují, ale posun,
přibližování a klepání jsou na malém displeji těžkopádné. Hlášení chyb, nápady i pull requesty
jsou vítané.

## Odkud to je

Vytvořil jsem to pro vlastní rodinnou historii, zhruba 650 lidí v 10 větvích, spolu s Claude
Code. Tenhle repozitář je obecný nástroj, který jsem z té práce vyčlenil, a místo mé rodiny
obsahuje vymyšlenou ukázkovou. Sdílím ho, protože genealogové, kteří používají AI asistenta,
narážejí pořád na stejnou zeď: skript na kreslení grafů, který funguje pro tři generace, se
s přibývajícími generacemi a zvláštními případy stává těžko rozšiřitelným a nepřehledným.
Poslední oddíl popisuje, co tenhle projekt udrželo udržovatelný.

## Bez programování: aplikace

1. Stáhněte repozitář jako ZIP (zelené tlačítko **Code**, potom **Download ZIP**) a rozbalte ho.
2. Otevřete `Family Chronicle.html` v Chromu nebo Edgi (dvojklikem). Nic se neinstaluje a nic
   neběží na serveru: aplikace je stránka na vašem disku.
3. Vyzkoušejte ji na ukázkové rodině, nebo začněte s vlastním GEDCOM souborem exportovaným
   z vašeho genealogického programu. Průvodce se zeptá na výchozí osobu, větve, místa a živé
   lidi, pak sestaví web a zkontroluje ho.

Chrome a Edge ukládají rodinu do složky, kterou vyberete (zvolte novou, prázdnou): vaše
nastavení, místa a kroniky a web ve složce `web/`. Firefox a Safari do složky zapisovat
neumějí, takže drží rodinu v prohlížeči a web i zálohu vám nabídnou ke stažení jako ZIP.
Místa se hledají v přibalené databázi měst (GeoNames). Krok s místy potřebuje připojení
k internetu: mapa se načítá z OpenStreetMap a místo, které seznam nezná, se dohledá v Nominatimu
od OpenStreetMap; ven jde jen název místa a výřez mapy, nic o lidech. Bez internetu krok ukáže
jen prázdnou mapu a hledá pouze v přibaleném seznamu. Web se před uložením kontroluje: pokud by
mělo uniknout datum narození živého člověka, nezapíše se nic.

Z úvodní obrazovky uložené rodiny můžete:

- **Prohlédnout web** v nové záložce rovnou z aplikace, bez hledání `index.html` ve složce.
- **Načíst nový GEDCOM** po dalším bádání. Aplikace spáruje lidi z nového souboru se starým,
  zeptá se na nejasné případy a ukáže, co se změnilo; vaše nastavení a kroniky se přenesou do
  nového souboru.
- **Napsat kroniku větve.** Aplikace z dat vytvoří koncept, generaci po generaci, se žlutými
  značkami `[Doplňte: …]` tam, kde chybí datum nebo místo. Upravujete ho vedle náhledu; každé
  uložení ponechá předchozí text jako verzi.
- **Nechat ji napsat AI chatem.** Aplikace sestaví zadání (fakta o větvi, živí lidé jen jménem
  a příbuzenským vztahem), které si vložíte do vlastního ChatGPT, Claude nebo Gemini, a odpověď
  uloží jako novou verzi. Sama nic neodesílá. Co AI doplní, zkontrolujte.

Doklady (skeny s výřezy) a PDF kniha v aplikaci zatím nejsou; zatím fungují z příkazové řádky
podle následujících oddílů.

## Rychlý start (příkazová řádka)

Potřebujete Python 3 (vyvíjeno a testováno na 3.14). Node.js je potřeba jen pro volitelné
testy JavaScriptu a Chromium nebo Chrome jen pro PDF knihu.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# sestavit ukázkový web (výstupní složka musí ležet mimo složku s konfigurací)
.venv/bin/python -I build.py --config example/site.json --out /tmp/family-site --today 2026-11-23

# prohlédnout si ho: otevřete /tmp/family-site/family/index.html přímo z disku,
# nebo ho spusťte jako server, tak jak poběží na webu
cd /tmp/family-site && python3 -m http.server 8000
# otevřete http://127.0.0.1:8000/family/
```

`--today` zafixuje datum, které se používá pro pravidlo „je ten člověk živý“, takže sestavení
je reprodukovatelné. Když ho vynecháte, použije se skutečné datum.

Sestavení vypisuje varování (například místo z GEDCOM, které chybí v `places.json`, se z mapy
vynechá, nejde o chybu) a končí řádkem `Done: N files in ..., check ok.`

Návratové kódy: `0` v pořádku, `1` špatný vstup nebo nález kontroly soukromí ve výstupu, `2`
odmítnutá výstupní složka (kořen souborového systému, váš domovský adresář, složka
s konfigurací, cokoli uvnitř ní nebo nad ní, nebo existující složka `<site_dir>`, která není
výstupem předchozího sestavení). Sestavení smaže a znovu vytvoří `<out>/<site_dir>` jen tehdy,
když vedle ní leží `manifest.json` z dřívějšího sestavení; jakoukoli jinou složku téhož názvu
nechá být a skončí.

Ve výstupní složce vznikne web v `<site_dir>/`, dále `manifest.json` (SHA-256 každého souboru)
a `approval.md` (seznam toho, co si přečíst před zveřejněním). Sestavení nic nenahrává;
zveřejnění je vaše rozhodnutí.

## Nechte si to nastavit AI asistentem

Konfiguraci nemusíte psát ručně. AI asistent, který umí pracovat se soubory na vašem počítači
(Claude Code, Claude desktop, Codex, GitHub Copilot ve VS Code a podobné), umí nástroj
nainstalovat, přečíst váš GEDCOM, navrhnout větve, dohledat souřadnice vašich míst a web
sestavit. Pravidla, kterými se má řídit, jsou v `CLAUDE.md` (a v `AGENTS.md` pro nástroje,
které čtou ten).

1. Stáhněte tento repozitář (zelené tlačítko **Code** → **Download ZIP**) a rozbalte ho.
2. Exportujte svůj strom z genealogického programu jako soubor GEDCOM (`.ged`).
3. Otevřete rozbalenou složku ve svém asistentovi a vložte:

```text
I want a family website made with family-chronicle (this folder). My GEDCOM file is
<path to your .ged file>. Read README.md and CLAUDE.md first, then:
1. set up Python and build the example, so we know it works;
2. create my project in a new folder <for example ~/my-family>, outside this repository,
   starting from a copy of example/, and put my GEDCOM there as family.ged;
3. look at the GEDCOM and suggest the root person and the branches; ask me before you
   write site.json;
4. fill places.json with coordinates for the places in my GEDCOM and show me the list,
   marking every place you are not sure about;
5. build the site and tell me which file to open.
Do not change the code of this repository and never weaken the protection of living people.
```

Později můžete žádat o jednu věc po druhé: „napiš kroniku větve Novákových z GEDCOM“,
„přidej tyhle fotky jako doklady“, „přelož kroniky do němčiny“.

**Přečtěte si, než se na to spolehnete:**

- **AI si vymýšlí.** Kronika, kterou napíše, může obsahovat data, místa nebo příběhy, které ve
  vašich pramenech nejsou. Požádejte ji, aby použila jen to, co je v GEDCOM a ve vašich
  poznámkách, a vše nejisté označila, a pak každý údaj zkontrolujte. Totéž platí pro
  souřadnice: podívejte se na mapu.
- **Váš GEDCOM jde do služby AI.** Cloudový asistent přečte celý soubor, včetně žijících
  příbuzných. Pokud vám to vadí, exportujte GEDCOM bez živých lidí (většina genealogických
  programů tu možnost má) nebo použijte asistenta, který běží lokálně.
- **Zkontrolujte, než zveřejníte.** Sestavení kontroluje výstup na živé lidi, ale co půjde na
  web, rozhodujete vy. Nejdřív si přečtěte `approval.md` ve výstupní složce.

I asistent v obyčejném okně chatu (bez přístupu k vašim souborům) může pomoct: dejte mu svůj
GEDCOM a níže uvedený popis `site.json` / `places.json` a to, co napíše, si uložte do souborů
sami.

## Vaše vlastní rodina

Zkopírujte `example/` a nahraďte jeho soubory:

| soubor | co to je |
|---|---|
| `family.ged` | váš export GEDCOM (UTF-8, UTF-8 nebo UTF-16 s BOM, nebo soubor `1 CHAR ANSI`/`ASCII`, který se čte jako Windows-1252; CRLF, `CONC`/`CONT`, jakýkoli styl ID i neznámé značky nevadí). Soubory ANSEL se odmítnou se zprávou, že je nejdřív třeba převést je do UTF-8. |
| `site.json` | konfigurace, viz níže |
| `places.json` | `{town: {coords: [lat, lon], country: {lang: name}, aliases: [...], region: "..."}}` (`region` je volitelný, viz „Historické státy“); místo z GEDCOM, které tu není uvedené, se z mapy prostě vynechá |
| `states.json` | volitelné historické státy a jejich vlajky, viz „Historické státy“ |
| `events.json` | volitelné ručně psané události (stěhování, válka, transporty), které GEDCOM neobsahuje; každý `description` potřebuje text pro každý jazyk z `languages` |
| `documents.json` | volitelný seznam skenů a toho, co dokládají; může ležet v podsložce, jeho cesty jsou přesto relativní k `site.json` |
| `basemap.geojson` | volitelné pozadí mapy, viz „Podkladová mapa“ |
| `chronicles/*.md` | jedna kronika v Markdownu na větev, překlady jako `name.<lang>.md` |

### `site.json`

Všechny cesty se vztahují ke složce, v níž leží `site.json`, takže sestavení můžete spustit
odkudkoli.

| klíč | význam |
|---|---|
| `root` | GEDCOM id (`I1` nebo `@I1@`; totéž platí pro `roots`, `living_extra`, `deceased_extra`, `exclude` a klíče `living_town`) osoby, na kterou je web vystředěn. Web zahrnuje její předky, sourozence těchto předků a potomky těch sourozenců, plus manžele a manželky. Vlastní potomci kořenové osoby se nezahrnují. |
| `gedcom`, `places`, `events`, `documents`, `basemap`, `states` | názvy souborů (poslední čtyři jsou volitelné) |
| `base_url` | veřejná adresa, používá se pro `sitemap.xml` |
| `languages`, `default_language` | například `["en", "cs"]` a `"en"`. Výchozí jazyk leží v kořeni webu, ostatní pod `<lang>/`. Texty se berou z `locales/<lang>.json`; chcete-li přidat jazyk, přidejte tento soubor se stejnými klíči jako `en.json`. |
| `site_dir` | název složky uvnitř výstupu, která obsahuje web |
| `branches[]` | `key`, `name{lang: text}`, `color`, `roots[]` (GEDCOM id, kde větev začíná; zahrnuje jejich předky) a volitelně `chronicle` (cesta k `.md` ve výchozím jazyce) a `map_chapter`. Větev bez kroniky nemá stránku s příběhem, ale ve stromu i na mapě se zobrazí; s `map_chapter` (klíč jiné větve) nemá ve filmu na mapě vlastní kapitolu a její zastávky se připojí ke kapitole té větve. **Na pořadí záleží:** předek patří první větvi v seznamu, která na něj dosáhne, takže nejhlubší větve uveďte první. Build vypíše počet lidí v každé větvi a upozorní na větev, na kterou nikdo nezbyl. |
| `strings{lang: {key: value}}` | přepisuje libovolný klíč z `locales/<lang>.json`; vnořené objekty se slučují po klíčích. Sem patří texty *vaší* rodiny: `intro`, `branch_descriptions{branch key: text}`, `chapters{chronicle slug: {title, short, subtitle}}`. Dodávané jazykové soubory jsou obecné a žádnou větev neznají. `{root}` a `{root_full}` se změní na křestní jméno, resp. celé jméno kořenové osoby. |
| `map_labels` | volitelné `[{text{lang: text}, lat, lon, kind}]`, kde `kind` je `region` (rozložené verzálky), `ridge` (malé kurzivní verzálky) nebo `town` (tečka a název). Mapa nemá žádné vestavěné názvy míst; meze kamery se odvozují z vašich míst (ohraničující obdélník plus okraj), takže se hodí na libovolnou část světa. |
| `ignore_places` | názvy míst, která jsou příliš hrubá na vykreslení (země, regiony) |
| `living_town{id: town}` | jediný údaj, který se o živém člověku ukáže vedle jména a příbuzenského vztahu; musí to být místo z `places.json` |
| `living_extra`, `deceased_extra` | vynutí, aby se člověk bral jako živý / zemřelý, když to z dat nepoznat |
| `exclude` | id, která se z webu vyřadí úplně |
| `living_years` | hranice pro pravidlo o živých lidech, viz „Živí lidé“. Musí to být celé číslo **>= 100**; nižší hodnota se odmítne. |
| `check_exceptions` | řetězce, které výstupní kontrola ignoruje, viz „Živí lidé“ |
| `documents_cutoff_year`, `documents_skip_dirs` | doklady bez navázané osoby se zveřejní, jen když jsou starší než hraniční rok; složky, které se při sestavování návrhu `documents.json` přeskočí |
| `open_questions_headings{lang: [headings]}` | oddíly kronik s těmito nadpisy se sesbírají na jednu stránku „otevřené otázky“ |
| `chronicle_images` | volitelné položky `[chapter slug, snippet, source, crop, caption]` pro obrázky v kronikách |

`docs/data-format.md` je úplná smlouva mezi sestavením v Pythonu a skripty v prohlížeči.

### Značky v kronikách

Kroniky jsou obyčejný Markdown. Značky jsou HTML komentáře na samostatném řádku, umístěné před
odstavcem, ke kterému patří, takže se stejný soubor čistě vysází i do knihy.

```markdown
## Vienna, the old home

<!-- place: Vienna; Linz -->
<!-- person: I43; I44 -->
The family story begins with Johann Huber (1848-1915), a cartwright in Vienna.[^1]

<!-- web:hide -->
A passage that appears in the family's private print but never on the web.
<!-- /web:hide -->
<!-- web:text: A short public replacement for the hidden passage. -->
```

| značka | účinek |
|---|---|
| `<!-- place: A; B -->` | odstavec se naváže na tato místa; mapa vedle kroniky sleduje text |
| `<!-- person: I12; I13 -->` (nebo `@I12@`) | naváže odstavec na lidi |
| `<!-- web:hide -->...<!-- /web:hide -->` | z webu se odstraní (a ve výchozím nastavení i z knihy) |
| `<!-- web:text: ... -->` | prostý text, který se na webu zobrazí místo toho (v soukromé knize jako komentář) |
| `<!-- img: snippet -->` | umožní překladu ukotvit obrázek v knize ke stejnému odstavci |
| poznámky `[^1]` | stanou se prameny kapitoly |

Každý jiný komentář se z výstupu vypustí. Překlad `chronicles/huber.md` je
`chronicles/huber.cs.md`; když chybí, použije se soubor ve výchozím jazyce.

## Vzhledy, barvy a nastavení

Ozubené kolečko v rohu záhlaví otevře na každé stránce panel nastavení. Volby se ukládají
v prohlížeči (`localStorage`), nic se nikam neodesílá.

- **Vzhled**: *Chronicle* (výchozí papírový vzhled), *Night* (tmavý, jantarové odkazy, noční
  tisk mapy) a *Atlas* (břidlicový pruh, rezavé akcenty a zeměpisná síť). Tisk je vždy
  Chronicle. Vzhled se nastavuje v `<head>` před vykreslením stránky, takže se nemihnou
  výchozí barvy.
- **Barvy rodokmenu**, pro strom i vějíř: *větve* (barva ze `site.json`), *země narození*
  (barva vlajky prvního historického státu), *období narození* (starší je tmavší a teplejší)
  a *doložení* (osobu dokládá zveřejněný dokument, v GEDCOMu je jen citovaný pramen, nebo nic). Legenda ve stromu a ve vějíři jen říká, které
  barvy jsou zapnuté; živí mají vždy jednu neutrální barvu, kromě režimu podle větví.
  `#colors=era` v adrese vybere režim pro sdílený odkaz.
- **Strom**: klik na osobu vyznačí cestu ke kořeni (předky v přímé linii, u sourozence přes
  společné rodiče, u partnera přes manžela či manželku); řádky jsou podle generace odlišeny
  odstínem a popsány rozpětím roků narození; na širokých obrazovkách se objeví minimapa, když
  se strom nevejde.

### Historické státy

Volitelný `states.json` (uveďte ho v `site.json` jako `states`) popisuje, ke kterému státu
místo v kterých letech patřilo, aby karty, vějíř a stránky osob mohly ukazovat malé vlajky
a fungoval barevný režim „země narození“. Všechno v něm jsou vaše data; nic není vestavěné.

```json
{
  "flags":   {"empire": {"stripes": ["#1a1a1a", "#f2c200"], "color": "#c69a2e"}},
  "states":  {"austrian-empire": {"name": {"en": "Austrian Empire", "cs": "Rakouské císařství"}, "flag": "empire"}},
  "regions": {"Austria": [[0, "austrian-empire"], [1867.45, "austria-hungary"], [1918.87, "austria"]]}
}
```

Vlajka má 1 až 6 pruhů (`direction` je `horizontal` nebo `vertical`) a volitelně
`hoist_triangle`; kreslí se jako malé SVG. Region je časová osa `[from_year, state]`, každý
záznam platí do dalšího (rok může mít desetinnou část: `1918.82` je konec října 1918). Místo
patří do regionu uvedeného v jeho položce `region` v `places.json`, jinak do regionu, který se
jmenuje jako jeho země ve výchozím jazyce. U zemřelého člověka sestavení projde datované
události s místem (narození, sňatek, úmrtí, pohřeb) a z nich zjistí, v jakých státech žil;
sňatek s živým partnerem se vynechá. U živých se žádné státy ani vlajky neukazují, protože stát
v určitém roce by prozradil jejich věk. `docs/data-format.md` obsahuje podrobnosti a kontroly.

## Živí lidé

Člověk je **živý**, když nemá záznam o úmrtí ani pohřbu a narodil se nejvýše před
`living_years` (výchozí 100) lety, nebo když není znám vůbec žádný rok narození. Kontrola
používá jen rok a raději se přiklání na stranu opatrnosti. Pravidlo přebíjejí `living_extra`
a `deceased_extra`.

U živého člověka web ukazuje jméno, příbuzenský vztah ke kořenové osobě a případně město
z `living_town`. Žádná data, žádná stránka osoby a žádné doklady, které se o něm zmiňují.
Data živých lidí uvnitř textu kronik sestavení začerní.

Sestavení končí funkcí `check_output`, která prohledá každý vygenerovaný soubor `.html .json
.xml .txt .js .css` a hledá:

- datum narození nebo sňatku živého člověka v mnoha zápisech,
- rok živého člověka do 80 znaků od jeho jména,
- e-mailové adresy a telefonní čísla,
- každý soubor v `documents/`, který není na seznamu povolených odvozeném z `documents.json`.

České a anglické názvy měsíců a slova označující narození jsou vestavěné. Pro jiný jazyk
přidejte do `locales/<lang>.json` volitelný blok; začernění a kontrola ho pak používají pro
všechny nastavené jazyky (blok se do prohlížeče nikdy neposílá):

```json
"privacy": {
  "months": [["Januar", "Jänner"], ["Februar"], ["März", "Maerz"], ["April"], ["Mai"], ["Juni"],
             ["Juli"], ["August"], ["September"], ["Oktober"], ["November"], ["Dezember"]],
  "birth_prefixes": ["geb."]
}
```

`months` obsahuje 12 seznamů (všechny podoby leden ... prosinec), `birth_prefixes` slova, která
stojí před datem narození (odstraní se spolu s ním).

Když se něco najde, sestavení skončí s kódem `1` a do `manifest.json` zapíše `"check":
"failed"`. Jediná legitimní cesta ven je neškodný řetězec uvést v `check_exceptions` v
`site.json`, kde je při revizi vidět. Výstup neupravujte ručně a nezveřejňujte manifest, který
říká `failed`.

## Doklady a výřezy

`documents.json` popisuje skeny: `id`, `source`, `people`, `main`, `year`, `description`
(`{lang: text}`), `citation`, `verified`. Volitelně `crop` (výřez skenu), `marked` (kopie se
zvýrazněným příslušným místem), `foreign_work` a `crop_only`.

Doklad se zveřejní, jen když žádná z navázaných osob není živá, vyřazená ani mimo rozsah.
Cizí dílo (cizí zveřejněný sken) se zveřejní jen jako výřez a `crop_only` dělá totéž pro váš
vlastní list, který zmiňuje i živého člověka. Zveřejněné obrázky se překódují do WebP bez
metadat. Kostru pro skeny, které ještě nejsou uvedeny, získáte takto:

```bash
.venv/bin/python -I familychronicle/documents_draft.py --config example/site.json > /tmp/draft.json
```

Osoby se v návrhu nechají prázdné; doplní je člověk.

## Podkladová mapa

Pozadí mapy tvoří oříznutá data Natural Earth 50m. `example/basemap.geojson` je přiložen.
Pro vlastní místa si ho vygenerujte (potřebuje síť, nebo `--source-dir` s už staženými soubory
`ne_50m_*.geojson`). Bez `--output` se soubor zapíše na cestu uvedenou v `basemap` v
konfiguraci (nebo vedle souboru s místy), čímž by se přepsal dodaný příklad, takže při
zkoušce na příkladu zadejte `--output`:

```bash
.venv/bin/python -I familychronicle/basemap.py --places example/places.json --margin 3 --output /tmp/basemap.geojson
.venv/bin/python -I familychronicle/basemap.py --bbox 5,36,38,55 --output /tmp/basemap.geojson   # lon0,lon1,lat0,lat1
.venv/bin/python -I familychronicle/basemap.py --config my-family/site.json                       # zapíše soubor `basemap` z vaší konfigurace
```

Kamera mapy je omezena ohraničujícím obdélníkem vašich míst plus okrajem o čtvrtinu jejich
rozpětí (nejméně o jeden stupeň). Podkladovou mapu generujte s `--margin` alespoň tak velkým,
jinak bude vidět okraj dat.

## PDF kniha

```bash
.venv/bin/python -I book.py --config example/book.json --out /tmp/family-book.pdf --today 2026-11-23
```

Kniha bere stejné kroniky, jednu kapitolu na každou větev, která nějakou má, s poznámkami pod
čarou jako „Prameny“ na konci každé kapitoly a s obsahem, kde je u každé kapitoly název,
podtitul (ze `strings.<lang>.chapters` v `site.json`) a číslo stránky, a sází je písmem EB Garamond přes headless
Chromium (hledá se jako `chromium`, `chromium-browser`, `google-chrome`,
`google-chrome-stable`, `chrome`, v aplikačních balíčcích Chromu nebo Chromia na macOS, přes
proměnnou prostředí `CHROME`, ve stažených souborech Playwrightu v `~/.cache`, nebo zadejte
`--chrome PATH`). Sandbox prohlížeče zůstává zapnutý; jen root dostane `--no-sandbox`
automaticky. Pokud se Chromium nemůže spustit kvůli chybějícím user namespaces, použijte
`book.py --no-sandbox`. Bez `--out` se PDF zapíše pod názvem `output` z `book.json`, vedle
něj.

Klíče `book.json`: `site` (cesta k `site.json`), `title`, `subtitle`, `tagline`, `colophon`,
`output`, `language`, `page_size` (`"A4"`, výchozí, nebo `"Letter"`), `include_hidden` (JSON
`true` nebo `false`; jakákoli jiná hodnota je chyba) a `images[]` (`chronicle`, `after_text` = úryvek odstavce, za nímž obrázek následuje,
`source`, volitelně `crop` jako `[x0, y0, x1, y1]` v pixelech, `caption`).

`include_hidden` je ve výchozím stavu **false**: pasáže s `web:hide` se odstraní, náhrady
`web:text` se zobrazí a data živých lidí se začernějí, přesně jako na webu, takže knihu lze
rozdávat stejně bezpečně jako web. Podléhá i stejné bráně jako web: obrázek se vysází, jen
když odpovídá dokladu, který by web zveřejnil (stejný seznam povolených jako u
`documents.json` a pravidlo o živých; jiný výřez plně zveřejněného listu je v pořádku, jiné
výřezy skenu s `crop_only` nebo cizího díla ne), jinak kniha skončí chybou, která obrázek
jmenuje; a vygenerované HTML projde kontrolou soukromí (platí `check_exceptions` ze
`site.json`) dřív, než se cokoli vytiskne, nález skončí kódem `1`. Nastavte `include_hidden`
na `true` pro surový soukromý rodinný tisk, který se vysází tak, jak je napsán, bez takových
kontrol. S takovým PDF zacházejte jako se soukromým.

## Testy

```bash
.venv/bin/python -I -m unittest discover -s tests -t .     # Python
node --test tests/*.test.mjs                               # logika filmu, mapový engine, barvení, klíče řetězců, datová smlouva
```

Volitelný smoke test v prohlížeči projde každou stránku obslouženého sestavení v headless
Chromiu v rozměrech počítače i mobilu a selže při chybách v konzoli, porušení CSP, požadavcích
mimo vlastní původ, HTTP chybách >= 400, vodorovném přetékání na mobilu a závažných porušeních
z axe-core; v panelu nastavení také přepne vzhled a barevný režim a ověří, že se volba
uplatní, zapamatuje a sdílí mezi stromem a vějířem:

```bash
PLAYWRIGHT_MODULES=/path/to/node_modules node tests/browser.mjs http://127.0.0.1:8000/family/
```

`PLAYWRIGHT_MODULES` musí ukazovat na složku `node_modules`, která obsahuje `playwright`
a `axe-core`. Bez ní skript oznámí, že se přeskakuje, a skončí s kódem `0`.

## Rozšiřování s Claude Code

Smyslem tohoto repozitáře nejsou grafy, ale to, jak zůstávají udržovatelné. Co se osvědčilo:

- **Všechno se generuje z dat.** Vstupem je jeden GEDCOM a několik souborů JSON; nic se
  neumisťuje ručně. Nová větev, jazyk nebo zvláštní případ je řádek v `site.json`, ne úprava
  skriptu. Pokud přistihnete sebe (nebo Claude), že zapisujete jméno, místo či id natvrdo do
  kódu, zastavte se a přidejte raději konfigurační klíč.
- **Testy jsou zábradlí.** Pythonové unit testy pokrývají čtečku GEDCOM, rozsah, soukromí,
  místa, doklady, kroniky, sestavení i knihu. Testy v Node pokrývají čistou logiku filmu
  a mapový engine. Smoke test v prohlížeči zachytí to, co ukáže jen skutečný prohlížeč.
  S nimi může Claude směle refaktorovat a vy se do několika vteřin dozvíte, že něco rozbil.
  Požadujte test ke každému novému poli a každému zvláštnímu případu a nepříjemné skutečné
  zvláštnosti GEDCOM souborů (`tests/data/mini.ged`) udržujte jako testovací data.
- **Kontrola soukromí je poslední brána.** Dívá se na to, co se doopravdy zapíše na disk,
  ne na to, co kód zamýšlel. Když zaúřadí, nechte asistenta opravit příčinu; kontrolu nikdy
  nepovolujte kvůli zelenému sestavení.
- **`CLAUDE.md` v repozitáři.** Pravidla uvádí jednou (jak spouštět testy, nic natvrdo,
  soukromí se nikdy neobchází), takže s nimi začíná každá nová session. Držte ho krátký
  a doplňujte ho, když se nějaké pravidlo naučíte po zlém.
- **Než změníte cokoli vizuálního, podívejte se.** Nejdřív požádejte o snímek obrazovky nebo
  rychlou skicu, dohodněte se na ní, pak implementujte a znovu udělejte snímek v rozměrech
  počítače i mobilu. Kód grafu může být naprosto „správný“ a přesto vypadat špatně.
- **Malé zaměřené moduly.** Jeden soubor na jednu věc (`gedcom.py`, `scope.py`, `privacy.py`,
  `places.py`, `events.py`, `chronicles.py`, `states.py`, ...; `tree.js`, `fan.js`, `film.js`,
  `coloring.js`, `map-draw.js` v prohlížeči). Malé soubory se vejdou do kontextového okna
  a změna zůstane lokální.
- **Psaná smlouva mezi Pythonem a JS.** `docs/data-format.md` uvádí každý klíč, který
  sestavení zapisuje a skripty čtou. Když se formát změní, mění se společně dokument,
  sestavení a skripty a `tests/js-strings.test.mjs` hlídá, že každý klíč řetězce, který
  skripty používají, existuje v každém jazykovém souboru.
- **Jedna věc na session.** Malou změnu popsatelnou jednou větou i s testem se snadno
  zkontroluje; vágní „vylepši graf“ ne.

## Licence a zdroje

Kód: MIT, viz `LICENSE`.

- Písmo: **EB Garamond** od EB Garamond Project Authors, SIL Open Font License 1.1
  (`fonts/OFL.txt`).
- Pozadí mapy: **Natural Earth** (naturalearthdata.com), volné dílo.
- Mapa v kroku s místy: **Leaflet** 1.9.4 (leafletjs.com), BSD 2-Clause (`app/vendor/leaflet/LICENSE`);
  dlaždice mapy načítané online: **OpenTopoMap** (opentopomap.org, CC-BY-SA; data © přispěvatelé OpenStreetMap, SRTM)
  a jako druhá vrstva **Esri** World Street Map.
- Názvy míst: **GeoNames** (geonames.org), CC BY 4.0 (`app/data/gazetteer.js`, vytvořeno nástrojem `tools/gazetteer.mjs`).
- Myšlenka vějíře předků vychází z vějíře projektu rodokmen-skill
  (J. Šaršon, MIT); tento kód je původní (viz hlavička `static/fan.js`).
- Každá osoba, záznam místa a sken v `example/` je vymyšlený.
