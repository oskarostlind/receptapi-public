"""Parser för svenska ingrediensrader.

parse_ingredient("2 vitlöksklyftor, finhackade")
  -> {"amount": 2, "unit": "klyfta", "name": "vitlök", "note": "finhackade"}

Regler (medvetet enkla):
  * Unicode-bråk och "1 1/2" -> decimaltal. Intervall "2-3" -> lägsta värdet, intervallet i note.
  * Enhet kanonicaliseras via UNIT_MAP (msk, tsk, dl, g, st, frp, burk, ...).
  * Note = allt efter första kommat, allt inom parentes, "till stekning"-fraser,
    "ca"/"lite"-ord samt avskalade adjektiv (färsk, hackad, riven, gul, röd ...).
  * Name = gemener, trimmat, singulariserat (liten regeltabell + pluralmapp).
"""
from __future__ import annotations

import re

UNIT_MAP = {
    # vikt/volym
    "g": "g", "gram": "g", "gr": "g",
    "kg": "kg", "kilo": "kg",
    "dl": "dl", "deciliter": "dl",
    "l": "l", "liter": "l", "lit": "l",
    "ml": "ml", "milliliter": "ml",
    "cl": "cl", "centiliter": "cl",
    "msk": "msk", "matsked": "msk", "matskedar": "msk",
    "tsk": "tsk", "tesked": "tsk", "teskedar": "tsk",
    "krm": "krm", "kryddmått": "krm",
    # styck/förpackning
    "st": "st", "stycken": "st", "stycke": "st", "styck": "st",
    "frp": "frp", "förp": "frp", "förpackning": "frp", "förpackningar": "frp", "fp": "frp",
    "pkt": "pkt", "paket": "pkt",
    "burk": "burk", "burkar": "burk",
    "påse": "påse", "påsar": "påse",
    "ask": "ask", "askar": "ask",
    "flaska": "flaska", "flaskor": "flaska",
    "knippe": "knippe", "knippen": "knippe", "knippa": "knippe",
    "nypa": "nypa", "nypor": "nypa",
    "skiva": "skiva", "skivor": "skiva",
    "klyfta": "klyfta", "klyftor": "klyfta",
    "bit": "bit", "bitar": "bit",
    "kruka": "kruka", "krukor": "kruka",
    "kvist": "kvist", "kvistar": "kvist",
    "blad": "blad",
    "stjälk": "stjälk", "stjälkar": "stjälk",
    "stång": "stång", "stänger": "stång",
    "droppe": "droppe", "droppar": "droppe",
    "port": "port", "portion": "port", "portioner": "port",
    "glas": "glas",
    "kapsel": "kapsel", "kapslar": "kapsel",
    "tärning": "tärning", "tärningar": "tärning",
    "näve": "näve", "nävar": "näve",
    "skalk": "skalk",
    "cm": "cm",
    "huvud": "huvud",
}

# Ord som tas bort från namnet och läggs i note (ändrar inte produkten).
ADJECTIVES = {
    "rågad", "rågade", "rågat", "struken", "strukna", "struket",
    "färsk", "färska", "färskt", "finhackad", "finhackade", "finhackat", "hackad", "hackade", "hackat",
    "grovhackad", "grovhackade", "riven", "rivet", "rivna", "finriven", "finrivet", "finrivna",
    "skivad", "skivade", "skivat", "tunt", "tärnad", "tärnade", "tärnat", "strimlad", "strimlade",
    "pressad", "pressade", "pressat", "stor", "stora", "stort", "liten", "litet", "små", "lite",
    "gul", "gula", "gult", "röd", "röda", "rött", "grön", "gröna", "grönt", "svart", "svarta",
    "nymalen", "nymald", "nymalet", "nymalda", "malen", "grovmalen", "skalad", "skalade", "skalat",
    "urkärnad", "urkärnade", "mogen", "mogna", "moget", "ekologisk", "ekologiska", "ekologiskt",
    "kallpressad", "finklippt", "klippt", "klippta", "smält", "rumsvarm", "rumsvarmt", "rumsvarma",
    "rumstempererad", "rumstempererat", "kall", "kallt", "kalla", "ljummen", "ljummet", "mjuk",
    "mjukt", "mjuka", "tunn", "tunna", "tunt", "tjock", "tjocka", "tjockt", "hel", "hela", "helt",
    "delad", "delade", "fast", "fasta", "mjölig", "mjöliga", "fin", "fina", "fint", "grov", "grova",
    "grovt", "skuren", "skurna", "skuret", "fintärnad", "fintärnade", "finstrimlad", "finstrimlade",
    "hackat", "mixad", "mixade", "medelstor", "medelstora", "stora", "väl", "gärna", "nyriven",
    "sköljd", "sköljda", "avrunnen", "avrunna", "urvattnad", "urvattnade", "krossad", "krossat",
    "kokt", "kokta", "kokat", "vispad", "vispat", "vispade", "halv", "halva", "halvt",
    "osaltat", "osaltad", "saltat", "saltad", "finmalen", "finmald", "rostad", "rostade",
    "torkad", "torkade", "torkat", "fryst", "frysta", "djupfryst", "djupfrysta", "tinad", "tinade",
    "konc", "konc.", "koncentrerad", "flytande", "färskpressad", "färskpressade", "neutral",
    "lätt", "lätta", "lagrad", "lagrade", "god", "goda", "gott", "mald", "malda", "finskuren",
    "finskurna", "plockad", "plockade", "tunnskivad", "tunnskivade", "hyvlad", "hyvlade", "flagad",
    "mortlad", "mortlade", "nykokt", "nykokta", "skinnfri", "skinnfria", "benfri", "benfria",
    "oskalad", "oskalade", "vit", "vita", "vitt", "grovkornig", "grovkorning", "stark", "starka",
    "starkt", "mild", "milda", "milt", "varm", "varma", "varmt", "het", "heta", "hett", "extra",
    "färdig", "färdiga", "färdigt", "stekt", "stekta", "grillad", "grillade", "grillat",
    "slät", "slät", "sötad", "osötad", "osötat", "rimmad", "rimmat", "rimmade", "ugnsbakad",
    "tunnskuren", "tunnskurna", "nyriven", "nyrivna", "finrivet", "ljummet", "mogen", "fasta",
    "urkärnad", "nymald", "lättvispad", "kallrökt", "varmrökt", "rökt", "rökta", "halverad",
    "halverade", "kvartad", "kvartade", "kokande", "iskallt", "iskall", "iskalla", "skuren", "skurna",
}
# Adjektiv som bara skalas av när de står FÖRE ett annat ord (annars är de produkten).
# "krossade tomater" ändrar produkten -> behåll. Hanteras via KEEP_COMPOUNDS.
KEEP_COMPOUNDS = {
    "krossade tomater", "krossad tomat", "kokt skinka", "kokta ägg", "kokt ris", "kokt potatis",
    "kokta räkor", "rostad lök", "rostade nötter", "rostad paprika", "rostade pinjenötter",
    "halv citron", "hela tomater", "hel kyckling", "kokt kyckling", "kokt pasta", "röd curry",
    "grön curry", "röd currypasta", "grön currypasta", "röd chili", "grön chili",
    "rött vin", "vitt vin", "vit sparris",
    "gröna ärtor", "gröna bönor", "svarta bönor", "vita bönor", "röda linser", "gröna linser",
    "röd peppar", "svart peppar", "vit choklad", "mörk choklad", "ljus choklad", "kokta bönor",
    "soltorkade tomater", "passerade tomater", "torkade aprikoser", "torkad frukt", "torkade tranbär",
    "torkade fikon", "torkade dadlar", "torkad svamp", "torkade trattkantareller", "rökt lax",
    "kallrökt lax", "varmrökt lax", "rökt skinka", "rökt sidfläsk", "rökt paprikapulver", "rökt makrill",
    "kokt skinka", "stekt lök", "grillad paprika", "vitt bröd", "vita bönor", "vit sparris", "stark senap",
    "mild chili", "het chilisås", "mald ingefära", "mald koriander", "mald spiskummin", "mald kanel",
    "malen kanel", "malda kryddnejlikor", "torkad chili", "extra jungfruolja", "lättmjölk", "lättyoghurt",
    "kokta kikärtor", "kokt kikärta", "rostad sesam", "rostade sesamfrön", "kall sås",
}

# Fraser som i sig är en note (användning), ej produkt.
USAGE_PHRASES = [
    "till stekning", "till servering", "till garnering", "till formen", "till fritering",
    "till pensling", "till kokning", "till gratinering", "till dekoration", "till bakning",
    "att steka i", "att fritera i", "att pensla med", "att strö över", "för servering",
    "för stekning", "efter smak", "vid servering", "till plåten", "till ugnsformen",
    "till smörjning", "till garnityr", "som garnering", "som tillbehör", "till toppning",
]

APPROX_WORDS = {"ca", "ca.", "cirka", "ungefär", "knappt", "drygt", "minst", "max", "ev", "ev."}

WORD_AMOUNTS = {
    "en": 1, "ett": 1, "två": 2, "tre": 3, "fyra": 4, "fem": 5, "sex": 6,
    "halv": 0.5, "halvt": 0.5, "halva": 0.5,
}

FRACTIONS = {
    "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅛": "1/8", "⅜": "3/8",
}

# Pluralmapp (explicit) – kollas före regler.
PLURAL_MAP = {
    "tomater": "tomat", "körsbärstomater": "körsbärstomat", "cocktailtomater": "cocktailtomat",
    "lökar": "lök", "rödlökar": "rödlök", "gullökar": "gullök", "schalottenlökar": "schalottenlök",
    "salladslökar": "salladslök", "vårlökar": "vårlök", "silverlökar": "silverlök",
    "potatisar": "potatis", "färskpotatisar": "färskpotatis", "sötpotatisar": "sötpotatis",
    "morötter": "morot", "äggulor": "äggula", "äggvitor": "äggvita", "ägg": "ägg",
    "vitlöksklyftor": "vitlöksklyfta", "äpplen": "äpple", "päron": "päron", "citroner": "citron",
    "limefrukter": "lime", "limefrukt": "lime", "apelsiner": "apelsin", "gurkor": "gurka",
    "paprikor": "paprika", "zucchinier": "zucchini", "avokador": "avokado", "bananer": "banan",
    "oliver": "oliv", "champinjoner": "champinjon", "räkor": "räka", "musslor": "mussla",
    "köttbullar": "köttbulle", "korvar": "korv", "filéer": "filé", "kycklingfiléer": "kycklingfilé",
    "fläskfiléer": "fläskfilé", "nötter": "nöt", "mandlar": "mandel", "ärtor": "ärta",
    "ärter": "ärta", "kikärtor": "kikärta", "kikärter": "kikärta", "bönor": "böna", "linser": "lins",
    "nudlar": "nudel", "dadlar": "dadel", "valnötter": "valnöt", "hasselnötter": "hasselnöt",
    "jordnötter": "jordnöt", "cashewnötter": "cashewnöt", "pistagenötter": "pistagenöt",
    "pekannötter": "pekannöt", "pinjenötter": "pinjenöt", "paranötter": "paranöt",
    "rödbetor": "rödbeta", "kotletter": "kotlett", "sardeller": "sardell", "ansjovisfiléer": "ansjovisfilé",
    "frön": "frö", "kvistar": "kvist", "lagerblad": "lagerblad", "kryddnejlikor": "kryddnejlika",
    "kardemummakärnor": "kardemummakärna", "selleristjälkar": "selleristjälk",
    "jordgubbar": "jordgubbe", "hallon": "hallon", "blåbär": "blåbär", "lingon": "lingon",
    "körsbär": "körsbär", "vindruvor": "vindruva", "druvor": "druva", "fikon": "fikon",
    "aprikoser": "aprikos", "plommon": "plommon", "persikor": "persika", "nektariner": "nektarin",
    "mangos": "mango", "kiwi": "kiwi", "vaniljstänger": "vaniljstång", "kanelstänger": "kanelstång",
    "chilifrukter": "chili", "chilis": "chili", "jalapeños": "jalapeño", "majskolvar": "majskolv",
    "sparrisar": "sparris", "kronärtskockor": "kronärtskocka", "auberginer": "aubergine",
    "squashar": "squash", "pumpor": "pumpa", "kålrötter": "kålrot", "palsternackor": "palsternacka",
    "rotfrukter": "rotfrukt", "svampar": "svamp", "kantareller": "kantarell", "portabello": "portabello",
    "skinkor": "skinka", "biffar": "biff", "entrecôter": "entrecôte", "kycklinglår": "kycklinglår",
    "kycklingben": "kycklingben", "kycklingklubbor": "kycklingklubba", "revbensspjäll": "revbensspjäll",
    "lammkotletter": "lammkotlett", "fläskkotletter": "fläskkotlett", "fiskfiléer": "fiskfilé",
    "laxfiléer": "laxfilé", "torskfiléer": "torskfilé", "torskryggar": "torskrygg", "sillfiléer": "sillfilé",
    "pilgrimsmusslor": "pilgrimsmussla", "blåmusslor": "blåmussla", "kräftor": "kräfta",
    "kräftstjärtar": "kräftstjärt", "scampi": "scampi", "ostron": "ostron", "bläckfiskar": "bläckfisk",
    "tortillas": "tortilla", "tortillabröd": "tortillabröd", "pitabröd": "pitabröd", "hamburgerbröd": "hamburgerbröd",
    "skivor": "skiva", "klyftor": "klyfta", "bitar": "bit", "tärningar": "tärning", "blad": "blad",
    "lasagneplattor": "lasagneplatta", "pajskal": "pajskal", "vårrullar": "vårrulle",
    "krutonger": "krutong", "kex": "kex", "kakor": "kaka", "bullar": "bulle", "ägg­gulor": "äggula",
    "sötmandlar": "sötmandel", "bittermandlar": "bittermandel", "russin": "russin",
    "tranbär": "tranbär", "havregryn": "havregryn", "cornflakes": "cornflakes",
    "chilipeppar": "chilipeppar", "pepparkorn": "pepparkorn", "svartpepparkorn": "svartpepparkorn",
    "enbär": "enbär", "kapris": "kapris", "oliverna": "oliv", "sojabönor": "sojaböna",
    "edamamebönor": "edamameböna", "vita bönor": "vita bönor", "kidneybönor": "kidneyböna",
    "fänkålsfrön": "fänkålsfrö", "sesamfrön": "sesamfrö", "solrosfrön": "solrosfrö",
    "pumpafrön": "pumpafrö", "linfrön": "linfrö", "chiafrön": "chiafrö", "senapsfrön": "senapsfrö",
    "korianderfrön": "korianderfrö", "spiskumminfrön": "spiskumminfrö", "kummin": "kummin",
    "rosmarinkvistar": "rosmarinkvist", "timjankvistar": "timjankvist", "dillkvistar": "dillkvist",
    "basilikablad": "basilikablad", "myntablad": "myntablad", "salviablad": "salviablad",
    "koriander": "koriander", "persilja": "persilja", "gräslök": "gräslök", "purjolökar": "purjolök",
    "äggskivor": "äggskiva", "baconskivor": "baconskiva", "ostskivor": "ostskiva",
    "wienerkorvar": "wienerkorv", "prinskorvar": "prinskorv", "chorizor": "chorizo", "falukorvar": "falukorv",
    "glasnudlar": "glasnudel", "risnudlar": "risnudel", "äggnudlar": "äggnudel", "wokgrönsaker": "wokgrönsaker",
    "rotselleri": "rotselleri", "sellerier": "selleri", "ingefära": "ingefära",
    "vitlökar": "vitlök", "chilifrukt": "chili", "schalottenlök": "schalottenlök",
    "baguetter": "baguette", "humrar": "hummer", "kycklingvingar": "kycklingvinge", "vingar": "vinge",
    "kiwis": "kiwi", "burgare": "burgare", "pizzabottnar": "pizzabotten", "bottnar": "botten", "hamburgare": "hamburgare", "steklökar": "steklök",
    "klyftpotatisar": "klyftpotatis", "chipotlechilifrukter": "chipotlechili",
}

# Ord som aldrig ska singulariseras av de generella reglerna.
NO_SINGULARIZE_SUFFIX = (
    "peppar", "socker", "pulver", "vinäger", "koriander", "vatten", "ister", "cider", "smör",
    "bulgur", "kefir", "kummin", "lager", "kapers", "ingefära", "persilja", "ris", "sparris",
    "potatismos", "mos", "anis", "fänkål", "senap", "sirap", "honung", "kanel", "saffran",
    "timer", "butter", "rabarber", "lever", "hummer", "burger", "bräss", "kummel", "ingefära",
    "papper", "paneer", "fjälster", "glitter", "liter", "eller", "ister", "selleri", "ingefära", "chèvre", "ananas", "sparris",
    "mozzarella", "burrata", "ricotta", "mascarpone", "kvarg", "feta", "halloumi", "tahini",
    "gorgonzola", "pecorino", "manchego", "brie", "camembert", "cheddar", "gruyère", "emmentaler",
    "vinbär", "pumpernickel", "endiv", "sherry", "cognac", "konjak", "whisky", "likör", "rom", "portvin",
    "madeira", "marsala", "sake", "mirin", "ponzu", "chutney", "relish", "salsa", "pesto", "aioli",
    "hummus", "tzatziki", "guacamole", "nachos", "chips", "dip", "dressing", "vinaigrette", "marinad",
    "glaze", "sylt", "marmelad", "gelé", "mos", "puré", "pulver", "paste", "pasta", "sås", "fond", "kräm", "kaviar", "bacon", "ketchup", "buljong", "fond", "olja", "ost",
    "pasta", "quinoa", "couscous", "havregryn", "flingor", "frukt", "safter", "saft", "juice",
    "läsk", "öl", "vin", "sprit", "mjöl", "gryn", "kli", "ägg", "fil", "yoghurt", "grädde",
    "mjölk", "citronsaft", "purjolök", "gräslök", "rödlök", "lök", "vitlök", "kyckling", "kalkon",
    "fläsk", "nötkött", "lamm", "vilt", "älg", "ren", "hjort", "vildsvin", "kött", "färs",
    "pudding", "glass", "sorbet", "marsipan", "nougat", "choklad", "kakao", "kaffe", "te",
    "muskot", "muskotnöt", "nejlika", "lagerblad", "spenat", "mangold", "grönkål", "kål",
    "broccoli", "blomkål", "brysselkål", "sallad", "ruccola", "rucola", "vattenkrasse", "krasse",
    "majs", "sesam", "tahini", "humus", "hummus", "tofu", "tempeh", "seitan", "miso", "ponzu",
    "bulgur", "polenta", "tapioka", "agar", "gelatin", "jäst", "bikarbonat", "bakpulver",
    "hjorthornssalt", "salt", "flingsalt", "havssalt", "örtsalt", "vaniljsocker", "vanilj",
    "kardemumma", "gurkmeja", "paprikapulver", "spiskummin", "curry", "garam", "chili", "sambal",
    "sriracha", "harissa", "wasabi", "pepparrot", "dijon", "mango", "kokos", "dadel", "kiwi",
    "ananas", "melon", "papaya", "granatäpple", "passionsfrukt", "physalis", "fikon", "lingon",
    "hallon", "blåbär", "björnbär", "tranbär", "körsbär", "vinbär", "krusbär", "jordgubbar",
    "mandel", "pistage", "pekan", "cashew", "valnöt", "hasselnöt", "pinjenöt", "jordnöt",
    "entrecôte", "ryggbiff", "oxfilé", "biff", "rostbiff", "högrev", "fransyska", "bog",
    "innanlår", "ytterlår", "bringa", "kotlett", "karré", "sida", "bacon", "skinka", "salami",
    "chorizo", "pancetta", "guanciale", "prosciutto", "serrano", "parma", "kassler", "korv",
    "pålägg", "leverpastej", "pastej", "paté", "lax", "torsk", "sej", "kolja", "sill", "makrill",
    "röding", "regnbåge", "öring", "abborre", "gös", "gädda", "tonfisk", "hälleflundra",
    "rödspätta", "sjötunga", "piggvar", "havskatt", "marulk", "ansjovis", "sardin", "sardeller",
    "räka", "kräfta", "hummer", "krabba", "mussla", "ostron", "bläckfisk", "surimi", "crabfish",
    "löjrom", "rom", "caviar", "krasse", "gräs", "dill", "basilika", "oregano", "timjan", "rosmarin",
    "salvia", "mynta", "dragon", "körvel", "citronmeliss", "lavendel", "libbsticka", "kyndel",
    "mejram", "estragon", "nudel", "grönsaker", "rotfrukter", "bär", "smak", "slags",
)


def _frac_to_float(tok: str) -> float | None:
    tok = tok.replace(",", ".")
    m = re.fullmatch(r"(\d+)\s+(\d+)/(\d+)", tok)
    if m:
        return int(m.group(1)) + int(m.group(2)) / int(m.group(3))
    m = re.fullmatch(r"(\d+)/(\d+)", tok)
    if m and int(m.group(2)):
        return int(m.group(1)) / int(m.group(2))
    m = re.fullmatch(r"\d+(?:\.\d+)?", tok)
    if m:
        return float(tok)
    return None


_NUM = r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?)"
_AMOUNT_RE = re.compile(rf"^(?P<a>{_NUM})(?:\s*(?:-|–|—|till)\s*(?P<b>{_NUM}))?(?=\s|$)")


def _clean_amount(v: float | None):
    if v is None:
        return None
    if abs(v - round(v)) < 1e-9:
        return int(round(v))
    return round(v, 3)


def singularize(word: str) -> str:
    w = word
    if w in PLURAL_MAP:
        return PLURAL_MAP[w]
    if len(w) <= 4 or w.endswith(NO_SINGULARIZE_SUFFIX):
        return w
    # sammansatta ord där sista ledet finns i pluralmappen: "körsbärstomater" -> "körsbärstomat"
    for plural, sing in PLURAL_MAP.items():
        if plural != sing and len(plural) >= 5 and w.endswith(plural) and len(w) > len(plural) + 2:
            return w[: -len(plural)] + sing
    if w.endswith("rötter"):
        return w[:-6] + "rot"
    if w.endswith("etter"):
        return w[:-2]
    if w.endswith("tter"):
        return w[:-3]
    if w.endswith("or"):
        return w[:-2] + "a"
    if w.endswith("lar") and len(w) > 5 and w[-4] in "dsgkpbt":
        return w[:-3] + "el"
    if w.endswith("pinnar"):
        return w[:-2] + "e"
    if w.endswith("ar"):
        return w[:-2]
    if w.endswith("er"):
        return w[:-2]
    if w.endswith("en") and w[-3] in "aeiouyåäö" and len(w) > 5:
        return w[:-1]
    return w


def _singularize_name(name: str) -> str:
    parts = name.split(" ")
    if not parts:
        return name
    if name in PLURAL_MAP:
        return PLURAL_MAP[name]
    parts[-1] = singularize(parts[-1])
    return " ".join(parts)


def _strip_adjectives(name: str) -> tuple[str, list[str]]:
    """Ta bort adjektiv i början/slutet av namnet, men behåll kända sammansättningar."""
    if name in KEEP_COMPOUNDS:
        return name, []
    words = name.split(" ")
    notes: list[str] = []
    # ledande adjektiv
    while len(words) > 1 and words[0] in ADJECTIVES:
        cand = " ".join(words)
        if cand in KEEP_COMPOUNDS:
            break
        notes.append(words.pop(0))
    # avslutande adjektiv ("persilja hackad")
    while len(words) > 1 and words[-1] in ADJECTIVES:
        notes.append(words.pop())
    return " ".join(words), notes


def _peel_rule(name, amount, unit, notes):
    """'skal av 1/2 citron', 'saft från 1 lime', 'skal och saft av 1 citron' -> frukt + note."""
    m4 = re.match(
        r"^(?P<what>(?:skal|skalet|saft|saften|juice|juicen|zest)"
        r"(?:\s+(?:och|&)\s+(?:färskpressad\s+|pressad\s+)?(?:skal|saft|juice))?)\s+"
        r"(?:av|från)\s+(?P<n>" + _NUM + r")?\s*(?:dl\s+)?(?P<fruit>[a-zåäö]+)$",
        name,
    )
    if not m4:
        return name, amount, unit
    notes.append(m4.group("what"))
    if amount is None and m4.group("n"):
        amount = _frac_to_float(m4.group("n"))
    return m4.group("fruit"), amount, None


def _split_note_comma(s: str, notes: list[str]) -> str:
    """Allt efter första 'riktiga' kommat -> note. Komma mellan adjektiv ('frysta, tinade ärtor')
    och decimalkomma ('0,5 dl') räknas inte."""
    pos = 0
    while True:
        i = s.find(",", pos)
        if i < 0:
            return s
        if i > 0 and s[i - 1].isdigit() and i + 1 < len(s) and s[i + 1].isdigit():
            pos = i + 1
            continue
        head_words = s[:i].lower().split()
        head_words = [w for w in head_words if not re.search(r"\d", w) and w.rstrip(".") not in UNIT_MAP
                      and w not in APPROX_WORDS and w not in WORD_AMOUNTS]
        if head_words and all(w in ADJECTIVES for w in head_words):
            s = s[:i] + " " + s[i + 1:]
            pos = i + 1
            continue
        tail = s[i + 1:].strip()
        if tail:
            notes.append(tail)
        return s[:i]


def parse_ingredient(raw: str) -> dict:
    """Parsa en svensk ingrediensrad till amount/unit/name/note."""
    s = (raw or "").strip()
    notes: list[str] = []
    # 1) parenteser -> note
    for m in re.finditer(r"\(([^)]*)\)", s):
        t = m.group(1).strip()
        if t:
            notes.append(t)
    s = re.sub(r"\([^)]*\)", " ", s)
    # 2) komma -> note
    s = _split_note_comma(s, notes)
    # 3) unicode-bråk
    for k, v in FRACTIONS.items():
        s = re.sub(rf"(\d)\s*{k}", rf"\1 {v}", s)
        s = s.replace(k, v)
    s = re.sub(r"\s+", " ", s).strip().strip(":").strip()
    s = s.replace(" -  ", "-").replace(" - ", "-")
    low = s.lower()

    # 4) "ca"/"lite" m.m. före mängd
    tokens = low.split(" ")
    while tokens and tokens[0] in APPROX_WORDS:
        notes.append(tokens.pop(0).rstrip("."))
    if tokens and tokens[0] in ("lite", "några", "lite grann"):
        notes.append(tokens.pop(0))
    if len(tokens) >= 2 and tokens[0] == "ett" and tokens[1] == "par":
        notes.append("ett par")
        tokens = tokens[2:]
    rest = " ".join(tokens)
    rest = re.sub(r"-\s*(?:ca\.?|cirka)\s*", "-", rest)

    amount = None
    m = _AMOUNT_RE.match(rest)
    if m:
        a = _frac_to_float(m.group("a"))
        b = _frac_to_float(m.group("b")) if m.group("b") else None
        amount = a
        if b is not None:
            notes.append(f"{m.group('a')} - {m.group('b')}")
        rest = rest[m.end():].strip()
    else:
        tokens = rest.split(" ")
        if tokens and tokens[0] in WORD_AMOUNTS:
            amount = WORD_AMOUNTS[tokens[0]]
            tokens = tokens[1:]
            if tokens and tokens[0] in ("halv", "halvt", "halva") and amount == 1:
                amount = 0.5
                tokens = tokens[1:]
            rest = " ".join(tokens)

    # 5) enhet
    unit = None
    tokens = rest.split(" ") if rest else []
    if tokens:
        t0 = tokens[0].rstrip(".")
        if t0 in UNIT_MAP and (amount is not None or len(tokens) > 1):
            unit = UNIT_MAP[t0]
            tokens = tokens[1:]
    name = " ".join(tokens).strip()

    # 5b) procent, "t ex", "+", "och/eller", "typ", "gärna" -> note
    m3 = re.search(r"\b(max |ca )?\d+(?:[.,]\d+)?\s*%", name)
    if m3:
        notes.append(m3.group(0).strip())
        name = (name[: m3.start()] + name[m3.end():]).strip()
    name = re.sub(r"^(och|samt)\s+", "", name)
    for sep in (" t ex ", " t.ex. ", " t.ex ", " tex ", " tex. ", " typ ", " gärna ", " helst ", " ev ", " ev. ",
                " + ", " och/eller ", " samt ", " ell "):
        if sep in name:
            name, tail = name.split(sep, 1)
            notes.append((sep.strip() + " " + tail.strip()).strip())
            name = name.strip()
    name = name.rstrip("+ ").strip()
    name, amount, unit = _peel_rule(name, amount, unit, notes)

    # 6) användningsfraser -> note (före "eller" så att "olja eller smör till stekning" blir rätt)
    for ph in USAGE_PHRASES:
        if ph in name:
            name = name.replace(ph, " ").strip()
            notes.append(ph)
    name = re.sub(r"\s+", " ", name).strip()
    # 6b) "eller" -> alternativ i note
    if " eller " in name:
        head, alt = name.split(" eller ", 1)
        head, alt = head.strip(), alt.strip()
        hw = [w.rstrip("-") for w in head.split(" ")]
        if head.endswith("-") or all(w in ADJECTIVES or w in ("mörk", "mörkt", "ljus", "ljust") for w in hw):
            # "färsk eller fryst fisk", "vit- eller svartpeppar" -> produkten står sist
            notes.append(head + " eller")
            name = alt
        else:
            notes.append("eller " + alt)
            name = head
    # 7) "i bitar" osv -> note
    m2 = re.search(r"\bi (bitar|skivor|strimlor|tärningar|klyftor|halvor|stavar)\b", name)
    if m2:
        notes.append(m2.group(0))
        name = (name[: m2.start()] + name[m2.end():]).strip()
    name = re.sub(r"\s+", " ", name).strip(" .:;-")
    name = re.sub(r"^(bit|bitar|skiva|skivor|klyfta|klyftor) av ", "", name)

    # 8) adjektiv
    name, adj = _strip_adjectives(name)
    notes.extend(adj)
    # "ca 20 tunna skivor helgskinka": enhet efter avskalat adjektiv
    w = name.split(" ")
    if unit is None and len(w) > 1 and w[0] in UNIT_MAP and amount is not None:
        unit = UNIT_MAP[w[0]]
        name = " ".join(w[1:])
        name, adj = _strip_adjectives(name)
        notes.extend(adj)
    name, amount, unit = _peel_rule(name, amount, unit, notes)
    # "vitlöksklyfta" -> enhet klyfta + vitlök
    if name in ("vitlöksklyfta", "vitlöksklyftor", "klyfta vitlök", "klyftor vitlök"):
        name = "vitlök"
        unit = unit or "klyfta"

    # 9) singularisera
    if name and name not in KEEP_COMPOUNDS:
        name = _singularize_name(name)

    note = "; ".join(dict.fromkeys(n for n in notes if n)) or None
    return {"amount": _clean_amount(amount), "unit": unit, "name": name, "note": note}


def is_group_header(raw: str, source: str) -> bool:
    """Köket kodar grupprubriker som egna rader utan mängd, med stor bokstav ('Sås:', 'Till servering')."""
    s = (raw or "").strip()
    if not s:
        return False
    if s.endswith(":"):
        return True
    if re.search(r"\d", s):
        return False
    if not s[0].isupper():
        return False
    low = s.lower()
    if low.startswith(("till ", "för ")):
        return True
    if source == "koket":
        return True
    return False


if __name__ == "__main__":  # liten självtest
    for t in [
        "1/2 dl grädde", "2 msk olivolja", "400 g spaghetti", "4 äggulor", "1 frp guanciale",
        "2 vitlöksklyftor, finhackade", "salt och peppar", "ca 500 g potatis", "1 ½ dl mjölk",
        "2-3 st lök", "1 burk krossade tomater (400 g)", "en nypa salt", "lite olja till stekning",
        "1 kyckling (à ca 1,2 kg)", "20 svarta oliver", "2 gula lökar", "1 -  1 1/2 msk grov sötstark senap",
        "smör, till stekning", "0,5 vitlök", "4 stora tomater", "3 förp tonfisk (à 120 g)",
        "nymalen svartpeppar", "1 kruka basilika", "2 kvistar färsk rosmarin", "persilja, hackad",
        "300 g skalade räkor", "1 liten gul lök", "1 röd paprika", "olja eller smör",
    ]:
        print(f"{t!r:55} -> {parse_ingredient(t)}")
