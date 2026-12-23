"""Kuraterad frölista med vanliga svenska ingredienser.

Format per rad: "namn | kategori | allergener | standardenhet | alias1, alias2, ..."
Kategorier: frukt_gront | kott_chark | fisk | mejeri | skafferi | frys | brod | dryck | ovrigt
Allergener (EU14): gluten, kraftdjur, agg, fisk, jordnotter, soja, mjolk, notter, selleri, senap,
                   sesam, svaveldioxid, lupin, blotdjur
"""
from __future__ import annotations

SEED_RAW = """
# --- grönsaker ---
lök | frukt_gront | | st | gul lök, gullök, lökar, gula lökar, vanlig lök
rödlök | frukt_gront | | st | röd lök, rödlökar
vitlök | frukt_gront | | klyfta | vitlöksklyfta, vitlöksklyftor, klyfta vitlök, klyftor vitlök, vitlökar
schalottenlök | frukt_gront | | st | schalottenlökar, bananschalottenlök, charlottenlök, bananschalottenlökar
salladslök | frukt_gront | | st | vårlök, vårlökar, salladslökar, knipplök
purjolök | frukt_gront | | st | purjo, purjolökar
gräslök | frukt_gront | | msk | finskuren gräslök, finklippt gräslök
silverlök | frukt_gront | | st | silverlökar, pärllök
ramslök | frukt_gront | | g |
morot | frukt_gront | | st | morötter, minimorot, minimorötter
palsternacka | frukt_gront | | st | palsternackor
rotselleri | frukt_gront | selleri | g | rotsellerin
stjälkselleri | frukt_gront | selleri | stjälk | selleri, selleristjälk, selleristjälkar, blekselleri, bladselleri
kålrot | frukt_gront | | g | kålrötter
rödbeta | frukt_gront | | st | rödbetor, kokta rödbetor, färska rödbetor
potatis | frukt_gront | | g | potatisar, fast potatis, mjölig potatis, potatis av fast sort, potatis av mjölig sort, mandelpotatis
färskpotatis | frukt_gront | | g | färskpotatisar, nykokt färskpotatis, nypotatis, delikatesspotatis
bakpotatis | frukt_gront | | st | bakpotatisar
sötpotatis | frukt_gront | | g | sötpotatisar
tomat | frukt_gront | | st | tomater, plommontomat, plommontomater, kvisttomat, kvisttomater, bifftomat, tomater på kvist
körsbärstomat | frukt_gront | | st | körsbärstomater, cocktailtomat, cocktailtomater, miniplommontomat, miniplommontomater, cherrytomat, cherrytomater, småtomater
krossade tomater | skafferi | | burk | krossad tomat, krossade tomater med basilika, krossade tomater gärna med basilika, tomatkross
passerade tomater | skafferi | | frp | passerad tomat, passata
soltorkade tomater | skafferi | | g | soltorkad tomat, soltorkade tomater i olja, soltorkad tomat i olja
tomatpuré | skafferi | | msk | tomatpure, tomatpurè
gurka | frukt_gront | | st | gurkor, slanggurka, snackgurka, minigurka
paprika | frukt_gront | | st | paprikor, röd paprika, gul paprika, grön paprika, paprikor i olika färg, spetspaprika
chili | frukt_gront | | st | chilifrukt, chilifrukter, röd chili, grön chili, chilis, chilipeppar, habanero chili, thaichili, spansk peppar, chilli
jalapeño | frukt_gront | | st | jalapeños, jalapeno, inlagd jalapeño, inlagda jalapeño, inlagda jalapeños
zucchini | frukt_gront | | st | squash, zucchinier, squashar
aubergine | frukt_gront | | st | auberginer, äggplanta
avokado | frukt_gront | | st | avokador, avocado
broccoli | frukt_gront | | g | broccolibukett, broccolibuketter, broccolibuket
blomkål | frukt_gront | | g | blomkålshuvud, blomkålsbukett, blomkålsbuketter
vitkål | frukt_gront | | g | vitkålshuvud
rödkål | frukt_gront | | g |
spetskål | frukt_gront | | g |
grönkål | frukt_gront | | g | svartkål, grönkål/svartkål
brysselkål | frukt_gront | | g |
savoykål | frukt_gront | | g |
kål | frukt_gront | | g | kålblad
pak choi | frukt_gront | | st | pak choy, bok choy, paksoi
spenat | frukt_gront | | g | bladspenat, babyspenat, färsk spenat, fryst spenat, hackad spenat
mangold | frukt_gront | | g |
sallad | frukt_gront | | st | salladsblad, grönsallad, salladsmix, blandad sallad, sommarmix sallad, bistrosallad, salladshuvud, huvudsallat, huvudsallad, blandsallad
isbergssallad | frukt_gront | | st | isbergsallad
romansallad | frukt_gront | | st | romansalladshuvud, romaine, romansallat, romansallathuvud
rucola | frukt_gront | | g | ruccola, rucolasallad, ruccolasallad, rucolablad
hjärtsallad | frukt_gront | | st | hjärtsalladshuvud, hjärtsalladshuvuden, gemsallad, gemsalladshuvuden, krispsallad
mâchesallad | frukt_gront | | g | machesallad, mache
cosmopolitansallad | frukt_gront | | st |
krasse | frukt_gront | | g | smörgåskrasse, vattenkrasse
ärtskott | frukt_gront | | g | ärtskott och groddar
böngrodd | frukt_gront | | g | böngroddar, groddar
sparris | frukt_gront | | st | grön sparris, sparrisar, vit sparris
haricots verts | frukt_gront | | g | gröna bönor, brytbönor, brytböna, haricot verts, djupfrysta brytböna, vaxböna, vaxbönor
sockerärta | frukt_gront | | g | sockerärtor, sockerärter, salladsärta, salladsärtor, salladsärter
gröna ärtor | frys | | dl | ärta, ärtor, ärter, frysta ärtor, gröna ärter, djupfrysta gröna ärta, frysta ärta
majskorn | skafferi | | dl | majs, majskorn på burk, majs på burk
majskolv | frukt_gront | | st | majskolvar
fänkål | frukt_gront | | st | fänkålshuvud
rädisa | frukt_gront | | st | rädisor
champinjon | frukt_gront | | g | champinjoner, skogschampinjon, skogschampinjoner, kastanjechampinjon, kastanjechampinjoner
kantarell | frukt_gront | | g | kantareller, färska kantareller
shiitake | frukt_gront | | g | shiitakesvamp, shiitakesvampar
portabello | frukt_gront | | st | portobello, portabellosvamp
svamp | frukt_gront | | g | blandad svamp, blandade svampar, svampar, skogssvamp, trattkantarell, trattkantareller
pumpa | frukt_gront | | g | pumpor, butternutpumpa
ingefära | frukt_gront | | g | färsk ingefära, ingefärsrot, mald ingefära, malen ingefära, torkad malen ingefära, ingefära i pulverform
citrongräs | frukt_gront | | st | lemongrass
kronärtskocka | frukt_gront | | st | kronärtskockor, kronärtskockshjärta, kronärtskockshjärtan
oliv | skafferi | | st | oliver, svarta oliver, gröna oliver, kalamataoliver, oliver med kärna, urkärnade oliver, snackoliv
kapris | skafferi | | msk |
saltgurka | skafferi | | st | saltgurkor, ättiksgurka, ättiksgurkor, smörgåsgurka, inlagd gurka
# --- örter ---
persilja | frukt_gront | | dl | bladpersilja, färsk persilja, slätbladig persilja, krusbladig persilja, torkad persilja, finskuren persilja, hackad persilja, plockad persilja
dill | frukt_gront | | dl | färsk dill, dillkvist, dillkvistar, dillvippor, krondill, fryst dill, torkad dill
koriander | frukt_gront | | dl | färsk koriander, korianderblad, korianderrot
basilika | frukt_gront | | kruka | färsk basilika, basilikablad, torkad basilika
timjan | frukt_gront | | msk | färsk timjan, timjankvist, timjankvistar, torkad timjan, citrontimjan
rosmarin | frukt_gront | | kvist | färsk rosmarin, rosmarinkvist, rosmarinkvistar, torkad rosmarin
oregano | skafferi | | tsk | torkad oregano, färsk oregano
mynta | frukt_gront | | dl | färsk mynta, myntablad, torkad mynta, pepparmynta
dragon | frukt_gront | | msk | torkad dragon, färsk dragon, estragon
salvia | frukt_gront | | blad | salviablad, färsk salvia
körvel | frukt_gront | | dl |
citronmeliss | frukt_gront | | dl |
lagerblad | skafferi | | st |
ört | frukt_gront | | dl | örter, blandade örter, färska örter, blandade hackade ört, kryddörter
# --- frukt & bär ---
citron | frukt_gront | | st | citroner, citronskal, rivet citronskal, citronzest
lime | frukt_gront | | st | limefrukt, limefrukter, limeskal
apelsin | frukt_gront | | st | apelsiner, apelsinskal, blodapelsin
grapefrukt | frukt_gront | | st |
äpple | frukt_gront | | st | äpplen, syrligt äpple, syrliga äpplen, grönt äpple
päron | frukt_gront | | st |
banan | frukt_gront | | st | bananer
mango | frukt_gront | | st | mangos, fryst mango
ananas | frukt_gront | | st | färsk ananas
melon | frukt_gront | | st | cantaloupemelon, honungsmelon, galiamelon, vattenmelon, nätmelon
vindruva | frukt_gront | | g | vindruvor, druvor, druva
granatäpple | frukt_gront | | st | granatäpplekärnor
persika | frukt_gront | | st | persikor, nektarin, nektariner
plommon | frukt_gront | | st |
aprikos | frukt_gront | | st | aprikoser
torkade aprikoser | skafferi | svaveldioxid | g | torkad aprikos
fikon | frukt_gront | | st | färska fikon, torkade fikon
dadel | skafferi | | st | dadlar, torkade dadlar
russin | skafferi | | dl | extra russin, sultanrussin
jordgubbe | frukt_gront | | g | jordgubbar, färska jordgubbar, frysta jordgubbar
hallon | frukt_gront | | dl | frysta hallon, färska hallon, fryst hallon
blåbär | frukt_gront | | dl | frysta blåbär, färska blåbär, fryst blåbär
lingon | frukt_gront | | dl | frysta lingon, rårörda lingon, lingonsylt
björnbär | frukt_gront | | dl |
tranbär | skafferi | | dl | torkade tranbär
körsbär | frukt_gront | | g | bigarråer, bigarrå
bär | frukt_gront | | dl | blandade bär, frysta bär, färska bär, fryst bär
rabarber | frukt_gront | | g |
kokos | skafferi | | dl | kokosflingor, riven kokos, kokosflakes, kokoschips
# --- kött & chark ---
nötfärs | kott_chark | | g | köttfärs, nötköttfärs, hushållsfärs
blandfärs | kott_chark | | g | blandad färs
fläskfärs | kott_chark | | g | grisfärs
lammfärs | kott_chark | | g |
kycklingfärs | kott_chark | | g |
kycklingfilé | kott_chark | | st | kycklingfiléer, kycklingbröstfilé, kycklingbröstfiléer, kycklingbröst, fryst kycklingfilé, kycklingfile
kycklinglårfilé | kott_chark | | g | kycklinglårfiléer, kycklinglår, kycklinglår utan ben, strimlat kycklinglår
kycklingklubba | kott_chark | | st | kycklingklubbor, kycklingben, kycklingvingar, kycklingvinge
kyckling | kott_chark | | st | hel kyckling, grillad kyckling, kycklingkött, kokt kyckling
kalkonfilé | kott_chark | | g | kalkonbröst, kalkon, kalkonfärs, rökt kalkonbröst
oxfilé | kott_chark | | g |
entrecôte | kott_chark | | g | entrecote, entrecôter
ryggbiff | kott_chark | | g | biff
rostbiff | kott_chark | | g |
lövbiff | kott_chark | | st | lövbiffar
högrev | kott_chark | | g | grytbitar av nöt, nötkött i bitar, grytkött
nötkött | kott_chark | | g | nötkött t ex bog, benfritt nötkött, innanlår, ytterlår, fransyska
kalvkött | kott_chark | | g | kalvfärs, kalvschnitzel, kalvytterfilé, benfritt kalvkött
fläskfilé | kott_chark | | g | fläskfiléer, fläskytterfilé
fläskkarré | kott_chark | | g | karré, benfri fläskkarré, fläskkarre, karrékotlett
fläskkotlett | kott_chark | | st | fläskkotletter, kotlett, kotletter
sidfläsk | kott_chark | | g | rimmat sidfläsk, rökt sidfläsk, färskt sidfläsk
fläskkött | kott_chark | | g | griskött, grytbitar av gris, halvspjut av fläskkött
revbensspjäll | kott_chark | | g | tjocka revbensspjäll, tunna revbensspjäll, spjäll, kamben
lammkött | kott_chark | | g | lamm, lammkött t ex bog, lammstek, lammbog
lammkotlett | kott_chark | | st | lammkotletter, lammracks, lammrack
lammfilé | kott_chark | | g | lammytterfilé
viltkött | kott_chark | | g | älgkött, älgfärs, hjortkött, renkött, vildsvin, viltfärs, rådjur
bacon | kott_chark | | skiva | baconskivor, baconskiva, karré bacon, rökt bacon, baconstrimlor
skinka | kott_chark | | g | rökt skinka, kokt skinka, helgskinka, julskinka, skinkschnitzel, rökt bog
lufttorkad skinka | kott_chark | | skiva | parmaskinka, serranoskinka, prosciutto, lufttorkad skinka
pancetta | kott_chark | | g | guanciale
salami | kott_chark | | g |
chorizo | kott_chark | | st | chorizor, chorizokorv
falukorv | kott_chark | | g | falukorvar
korv | kott_chark | | st | korvar, grillkorv, grillkorvar, kryddkorv, salsicciakorv, salsiccia, bratwurst, wienerkorv, prinskorv, prinskorvar, kabanoss, kabanossen, köttkorv, stekta korv
kassler | kott_chark | | g |
köttbulle | kott_chark | gluten, agg, mjolk | st | köttbullar, färdiga köttbullar
leverpastej | kott_chark | | g | glutenfri leverpastej
# --- fisk & skaldjur ---
lax | fisk | fisk | g | laxfilé, laxfiléer, laxsida, fryst lax, laxfilé utan skinn, färsk lax, laxbit, frysta laxfilé
rökt lax | fisk | fisk | g | kallrökt lax, varmrökt lax, gravad lax, gravlax
torsk | fisk | fisk | g | torskfilé, torskfiléer, torskrygg, torskryggar, fryst torsk, fryst torskrygg, torskryggfilé, msc-märkt torskryggfilé, skinnfri torskfilé
sej | fisk | fisk | g | sejfilé, sejfiléer, fiskfilé t ex sej
fiskfilé | fisk | fisk | g | fiskfiléer, vit fisk, vit fiskfilé, fisk
röding | fisk | fisk | g | rödingfilé, fjällröding, fjällrödingfilé, regnbåge, regnbågsfilé, regnbågslax, öring
sill | fisk | fisk | g | sillfilé, sillfiléer, inlagd sill, matjessill, matjesfilé, matjesfiléer
strömming | fisk | fisk | g | strömmingsfilé, strömmingsfiléer
makrill | fisk | fisk | g | makrillfilé, rökt makrill
tonfisk | fisk | fisk | burk | tonfisk i vatten, tonfisk i olja, tonfisk på burk, vit tonfisk, färsk tonfisk
ansjovis | fisk | fisk | st | ansjovisfilé, ansjovisfiléer, sardell, sardeller, sardeller i olja
gädda | fisk | fisk | g | gäddfilé, gös, gösfilé, abborre, abborrfilé
räka | fisk | kraftdjur | g | räkor, skalade räkor, räkor i lake, oskalade räkor, oskalde räka, frysta räkor, handskalade räkor, tigerräka, tigerräkor, scampi, jätteräka, jätteräkor
kräfta | fisk | kraftdjur | st | kräftor, kräftstjärt, kräftstjärtar, kräftstjärtar i lake
hummer | fisk | kraftdjur | st | humrar
krabba | fisk | kraftdjur | g | krabbkött, krabbklor
mussla | fisk | blotdjur | g | musslor, blåmussla, blåmusslor, musslor i vatten, hjärtmussla
pilgrimsmussla | fisk | blotdjur | st | pilgrimsmusslor, kammussla, kammusslor
ostron | fisk | blotdjur | st |
bläckfisk | fisk | blotdjur | g | bläckfiskar, bläckfiskringar, calamari
löjrom | fisk | fisk | g | kalixlöjrom, laxrom, forellrom, regnbågslaxrom, stenbitsrom
skaldjur | fisk | kraftdjur, blotdjur | g | skaldjursmix, blandade skaldjur
fisksås | skafferi | fisk | msk | fiskesås, fish sauce
ostronsås | skafferi | blotdjur | msk |
# --- mejeri & ägg ---
ägg | mejeri | agg | st | stora ägg, färska ägg, kokta ägg, löskokta ägg, hårdkokta ägg, ekologiska ägg
äggula | mejeri | agg | st | äggulor
äggvita | mejeri | agg | st | äggvitor
mjölk | mejeri | mjolk | dl | standardmjölk, mellanmjölk, lättmjölk, lättmjölk
vispgrädde | mejeri | mjolk | dl | grädde, lättvispad grädde, vispad grädde
matlagningsgrädde | mejeri | mjolk | dl | kaffegrädde, lätt matlagningsgrädde
crème fraiche | mejeri | mjolk | dl | creme fraiche, crème fraîche, créme fraiche, lätt crème fraiche, lätt creme fraiche, lätt crème fraîche
gräddfil | mejeri | mjolk | dl |
smetana | mejeri | mjolk | dl |
filmjölk | mejeri | mjolk | dl | fil, lättfil, a-fil
yoghurt | mejeri | mjolk | dl | naturell yoghurt, matyoghurt, matlagningsyoghurt, grekisk yoghurt, turkisk yoghurt, yoghurt av medelhavstyp, lättyoghurt, vaniljyoghurt
kvarg | mejeri | mjolk | dl | kesella, vaniljkvarg
kondenserad mjölk | skafferi | mjolk | burk | sötad kondenserad mjölk, kondenserad mjölk sötad
smör | mejeri | mjolk | g | smör till stekning, smör att steka i, smör till formen, osaltat smör, saltat smör, rumsvarmt smör, klarifierat smör, brynt smör, skirat smör, smör och olja
margarin | mejeri | mjolk | g | matfett, flytande margarin, bakmargarin
ost | mejeri | mjolk | g | riven ost, lagrad ost, hushållsost, herrgårdsost, prästost, grevé, gouda, ost 17%, ost max 17%, vitost, hårdost
parmesan | mejeri | mjolk | g | parmesanost, riven parmesan, flagad parmesan, parmigiano, parmigiano reggiano, grana padano, pecorino
cheddar | mejeri | mjolk | g | cheddarost, riven cheddar
mozzarella | mejeri | mjolk | st | mozzarellaost, buffelmozzarella, färsk mozzarella
burrata | mejeri | mjolk | st |
fetaost | mejeri | mjolk | g | feta, fetaost i tärningar, vitost i bit, salladsost
halloumi | mejeri | mjolk | g | halloumiost, grillost
färskost | mejeri | mjolk | g | philadelphia, philadelphia färskost, lätt färskost, färskost naturell, kryddfärskost, färskost med vitlök och ört
cottage cheese | mejeri | mjolk | dl | keso
ricotta | mejeri | mjolk | g |
mascarpone | mejeri | mjolk | g |
chèvre | mejeri | mjolk | g | chevre, getost, bredbar chèvre
ädelost | mejeri | mjolk | g | blåmögelost, roquefort, roquefortost, gorgonzola, stilton
brie | mejeri | mjolk | g | camembert
västerbottensost | mejeri | mjolk | g | västerbotten, västerbottenost
gruyère | mejeri | mjolk | g | gruyere, emmentaler, comté
vaniljglass | frys | mjolk, agg | dl | glass, gräddglass
havredryck | dryck | gluten | dl | havremjölk
kokosmjölk | skafferi | | burk | kokosgrädde, kokoskräm
# --- skafferi ---
salt | skafferi | | tsk | havssalt, grovsalt, jodfritt salt, salt till kokvattnet, salt till kycklingen
flingsalt | skafferi | | nypa | flingsalt med jod, maldonsalt
salt och peppar | skafferi | | | salt och nymalen peppar, salt och svartpeppar, salt och nymalen svartpeppar, salt & peppar, salt och vitpeppar, flingsalt och peppar, salt och nymald svartpeppar, flingsalt med jod och peppar
peppar | skafferi | | krm | nymalen peppar, mald peppar
svartpeppar | skafferi | | krm | nymalen svartpeppar, svartpepparkorn, nymald svartpeppar, grovmalen svartpeppar, svart peppar
vitpeppar | skafferi | | krm | vitpepparkorn, nymalen vitpeppar, vit peppar
kryddpeppar | skafferi | | krm | kryddpepparkorn
cayennepeppar | skafferi | | krm | kajennpeppar, cayenne
röd peppar | skafferi | | krm | rosépeppar
chiliflakes | skafferi | | tsk | chiliflingor, torkad chili, torkade chiliflakes, chilipulver, krossad chili
paprikapulver | skafferi | | tsk | sött paprikapulver, starkt paprikapulver
rökt paprikapulver | skafferi | | tsk | rökigt paprikapulver, pimentón
spiskummin | skafferi | | tsk | mald spiskummin, spiskumminfrö, spiskumminfrön
kummin | skafferi | | tsk |
gurkmeja | skafferi | | tsk |
curry | skafferi | | tsk | currypulver, mild curry
garam masala | skafferi | | tsk |
kanel | skafferi | | tsk | mald kanel, malen kanel
kanelstång | skafferi | | st | kanelstänger
kardemumma | skafferi | | tsk | mald kardemumma, kardemummakärna, kardemummakärnor, krossade kardemummakärna
kryddnejlika | skafferi | | st | nejlika, nejlikor, kryddnejlikor, malda kryddnejlikor, mald nejlika
muskot | skafferi | | krm | muskotnöt, riven muskot
stjärnanis | skafferi | | st |
anis | skafferi | | tsk | mald anis, anisfrö
saffran | skafferi | | g | saffran 0,5 g
vanilj | skafferi | | tsk | vaniljpulver, vaniljpasta, vaniljpaste, vaniljextrakt, vaniljessens
vaniljstång | skafferi | | st | vaniljstänger
vaniljsocker | skafferi | | tsk |
korianderfrö | skafferi | | tsk | korianderfrön, mald koriander, malda korianderfrön
fänkålsfrö | skafferi | | tsk | fänkålsfrön, mortlade fänkålsfrö
senapsfrö | skafferi | senap | tsk | senapsfrön, gula senapsfrön
dillfrö | skafferi | | tsk | dillfrön
enbär | skafferi | | st |
sesamfrö | skafferi | sesam | msk | sesamfrön, rostade sesamfrön, vita sesamfrön, svarta sesamfrön, rostade sesam, rostad sesam, sesam
solrosfrö | skafferi | | dl | solrosfrön, solroskärna, solroskärnor
pumpafrö | skafferi | | dl | pumpafrön, pumpakärna, pumpakärnor
linfrö | skafferi | | msk | linfrön
chiafrö | skafferi | | msk | chiafrön
vallmofrö | skafferi | | msk | vallmofrön
citronpeppar | skafferi | | krm |
örtsalt | skafferi | | tsk |
vitlökspulver | skafferi | | tsk | lökpulver
buljongtärning | skafferi | selleri | st | buljong, buljongtärningar
grönsaksbuljong | skafferi | selleri | dl | grönsaksbuljongtärning, grönsaksfond, grönsaksbuljongtärningar
kycklingbuljong | skafferi | selleri | dl | hönsbuljong, hönsbuljongtärning, kycklingbuljongtärning, kycklingfond, konc kycklingfond, hönsfond
köttbuljong | skafferi | selleri | dl | köttbuljongtärning, oxbuljong, oxbuljongtärning, köttfond
kalvfond | skafferi | selleri | msk | konc kalvfond, kalvbuljong
fiskbuljong | skafferi | fisk | dl | fiskbuljongtärning, fiskfond, konc fiskfond, skaldjursfond, skaldjursbuljong
olivolja | skafferi | | msk | extra jungfruolja, god olivolja, olivolja till stekning, jungfruolja, extra virgin olivolja
rapsolja | skafferi | | msk | kallpressad rapsolja, rapsolja till stekning
olja | skafferi | | msk | matolja, neutral olja, olja till stekning, olja till fritering, frityrolja, solrosolja, olja att steka i, vegetabilisk olja
sesamolja | skafferi | sesam | tsk | rostad sesamolja
kokosolja | skafferi | | msk | kokosfett
vinäger | skafferi | | msk | ättika
vitvinsvinäger | skafferi | svaveldioxid | msk | vit vinäger
rödvinsvinäger | skafferi | svaveldioxid | msk | röd vinäger
balsamvinäger | skafferi | svaveldioxid | msk | balsamico, balsamicovinäger, vit balsamvinäger, balsamicocrème
äppelcidervinäger | skafferi | | msk | äppelvinäger, cidervinäger
risvinäger | skafferi | | msk |
sherryvinäger | skafferi | svaveldioxid | msk |
ättiksprit | skafferi | | dl | ättiksprit 12 %, ättiksprit 12%, ättiksprit 24 %
soja | skafferi | soja, gluten | msk | japansk soja, kinesisk soja, sojasås, ljus soja, mörk soja, ljus sojasås, mörk sojasås, soy sauce, tamari
dijonsenap | skafferi | senap | msk | dijon, fransk senap
senap | skafferi | senap | msk | svensk senap, skånsk senap, grov senap, grovkornig senap, sötstark senap, söt senap, söt stark senap, stark senap, grovkorning senap
ketchup | skafferi | | msk | tomatketchup
majonnäs | skafferi | agg | msk | majonäs, lättmajonnäs, växtbaserad majonnäs
sweet chilisås | skafferi | | msk | sweet chili sauce, sweet chili
chilisås | skafferi | | msk | het chilisås
sriracha | skafferi | | msk | srirachasås
sambal oelek | skafferi | | tsk | sambal
tabasco | skafferi | | droppe | tabascosås
hoisinsås | skafferi | soja, gluten | msk | hoisin
teriyakisås | skafferi | soja, gluten | msk | teriyaki, teriyakimarinad
worcestershiresås | skafferi | fisk | tsk | worcestersås, worcestershire sauce
currypasta | skafferi | kraftdjur | msk | röd currypasta, grön currypasta, gul currypasta, currypaste
misopasta | skafferi | soja | msk | miso, vit misopasta
tahini | skafferi | sesam | msk | sesampasta
harissa | skafferi | | msk | harissapaste
pesto | skafferi | mjolk, notter | msk | grön pesto, röd pesto, tomatpesto, basilikapesto
ajvar | skafferi | | msk | ajvar relish, mild ajvar relish, ajvar relish mild
mango chutney | skafferi | | msk | chutney
pepparrot | frukt_gront | | msk | färsk pepparrot, riven pepparrot
wasabi | skafferi | | tsk | wasabipasta
honung | skafferi | | msk | flytande honung
sirap | skafferi | | msk | ljus sirap, mörk sirap, lönnsirap, agavesirap
strösocker | skafferi | | dl | socker, vitt socker
florsocker | skafferi | | dl |
farinsocker | skafferi | | dl | brunt socker, mörkt muscovadosocker, ljust muscovadosocker, muscovadosocker
rörsocker | skafferi | | dl | råsocker, demerarasocker
pärlsocker | skafferi | | dl |
vetemjöl | skafferi | gluten | dl | mjöl, vetemjöl special, vetemjöl + till utbakning
rågmjöl | skafferi | gluten | dl | rågsikt, grahamsmjöl, dinkelmjöl, fullkornsmjöl
potatismjöl | skafferi | | msk | potatisstärkelse
majsstärkelse | skafferi | | msk | maizena, maizena majsstärkelse, majsmjöl
mandelmjöl | skafferi | notter | dl |
rismjöl | skafferi | | dl |
kikärtsmjöl | skafferi | | dl |
bakpulver | skafferi | | tsk |
bikarbonat | skafferi | | tsk |
jäst | skafferi | | g | färsk jäst, torrjäst
hjorthornssalt | skafferi | | tsk |
kakao | skafferi | | msk | kakaopulver
mörk choklad | skafferi | soja | g | choklad, mörk choklad 70 %, blockchoklad, choklad typ blockchoklad, mörk blockchoklad, chokladknappar
mjölkchoklad | skafferi | mjolk, soja | g | ljus choklad
vit choklad | skafferi | mjolk, soja | g | vit bakchoklad, vit blockchoklad
havregryn | skafferi | gluten | dl |
müsli | skafferi | gluten, notter | dl | musli, färdig müsli
cornflakes | skafferi | gluten | dl |
ris | skafferi | | dl | långkornigt ris, kokt ris, vitt ris, rundkornigt ris
basmatiris | skafferi | | dl | jasminris, jasminris eller basmatiris
risottoris | skafferi | | dl | arborioris, carnaroliris, avorioris
pasta | skafferi | gluten | g | penne, farfalle, fusilli, rigatoni, makaroner, pastaskruvar, pasta t ex penne, pasta gärna fiori, fettuccine, linguine, pappardelle, orzo
spaghetti | skafferi | gluten | g | spagetti
tagliatelle | skafferi | gluten, agg | g | färsk tagliatelle
lasagneplatta | skafferi | gluten | st | lasagneplattor, färska lasagneplattor, torkade lasagneplattor, lasagneblad
nudel | skafferi | gluten, agg | g | nudlar, äggnudlar, äggnudel, snabbnudlar, ramennudlar, udonnudlar
risnudel | skafferi | | g | risnudlar, breda risnudel, breda risnudlar, glasnudlar, glasnudel
couscous | skafferi | gluten | dl |
bulgur | skafferi | gluten | dl |
quinoa | skafferi | | dl | quinoamix
matvete | skafferi | gluten | dl | matkorn, dinkel
polenta | skafferi | | dl | majsgryn
linser | skafferi | | dl | lins, röda linser, gröna linser, puylinser, puylins, svarta linser, beluga linser, torra gröna lins
kikärtor | skafferi | | burk | kikärta, kokta kikärtor, kikärter, kokt kikärta
vita bönor | skafferi | | burk | vit böna, cannellinibönor, stora vita bönor, kokta vita bönor, kokta bönor
svarta bönor | skafferi | | burk | svart böna
kidneyböna | skafferi | | burk | kidneybönor, röda kidneybönor
sojaböna | frys | soja | dl | sojabönor, edamame, edamamebönor, edamameböna, frysta sojaböna, frysta sojabönor, gröna sojabönor
böna | skafferi | | burk | bönor, blandade bönor
tofu | skafferi | soja | g | fast tofu, marinerad fast tofu, silkestofu
quorn | frys | agg | g | quornfärs, quornfiléer, djupfryst quorn
mandel | skafferi | notter | dl | mandlar, sötmandel, sötmandlar, skållad mandel, mandelspån, mandelflarn, hackad mandel, bittermandel
hasselnöt | skafferi | notter | dl | hasselnötter, rostade hasselnötter
valnöt | skafferi | notter | dl | valnötter, valnötskärnor
cashewnöt | skafferi | notter | dl | cashewnötter, cashew
pistagenöt | skafferi | notter | dl | pistagenötter, pistage, pistaschnötter
pinjenöt | skafferi | notter | msk | pinjenötter, rostade pinjenötter
pekannöt | skafferi | notter | dl | pekannötter
jordnöt | skafferi | jordnotter | dl | jordnötter, salta jordnötter, rostade jordnötter
jordnötssmör | skafferi | jordnotter | msk |
nötter | skafferi | notter | dl | nöt, blandade nötter, nötter och frön
ströbröd | brod | gluten | dl | pankoströbröd, panko, brödsmulor
gelatinblad | skafferi | | st | gelatin, gelatinblad (ca 2 g)
marshmallows | skafferi | | g |
vatten | ovrigt | | dl | kokande vatten, varmt vatten, kallt vatten, ljummet vatten, vatten till buljongen, vatten till redning
is | ovrigt | | | isbitar, krossad is
# --- bröd ---
bröd | brod | gluten | skiva | vitt bröd, ljust bröd, lantbröd, vitt lantbröd, brödskivor, rostat bröd, ljust bröd till servering
surdegsbröd | brod | gluten | skiva | levain
baguette | brod | gluten | st | minibaguette, minibaguetter, minibaguet, minibaguetter flerkorn
formfranska | brod | gluten | skiva | toastbröd, franskbröd, vita brödskiva
knäckebröd | brod | gluten | skiva |
kavring | brod | gluten | skiva |
pumpernickel | brod | gluten | skiva | runda skivor pumpernickel
tortillabröd | brod | gluten | st | tortilla, tortillas, tortillabröd (mjuka), mjuka tortillabröd, vetetortilla, majstortilla
pitabröd | brod | gluten | st |
hamburgerbröd | brod | gluten, sesam | st | briochebröd, hamburgerbrödet, bagels
naanbröd | brod | gluten, mjolk | st | naan
krutong | brod | gluten | dl | krutonger, stekta brödtärning, brödtärningar
pajdeg | frys | gluten, mjolk | st | färdig pajdeg, mördeg, färdiga pajskal, pajskal, förgräddade pajskal
smördeg | frys | gluten | st | rulle smördeg, smördegsplattor, färdig smördeg, croissantdeg
filodeg | frys | gluten | st | plattor filodeg, filodegsplattor
pizzadeg | brod | gluten | st | färdig pizzadeg
kex | brod | gluten | st | digestivekex, digestive, kakor, mandelbiskvi, krossade mandelbiskvi
# --- dryck ---
vitt vin | dryck | svaveldioxid | dl | torrt vitt vin, vitt matlagningsvin, vit matlagningsvin
rött vin | dryck | svaveldioxid | dl | rödvin
öl | dryck | gluten | dl | ljus lager, mörk öl, ljus öl
cider | dryck | | dl | torr cider
sherry | dryck | svaveldioxid | msk | torr sherry
konjak | dryck | | msk | cognac, brandy
rom | dryck | | cl | mörk rom, ljus rom
gin | dryck | | cl |
vodka | dryck | | cl |
whisky | dryck | | cl | bourbon
kaffe | dryck | | dl | starkt kaffe, espresso, nybryggt kaffe, kallt kaffe
te | dryck | | dl | tepåse, tepås, svart te, grönt te
apelsinjuice | dryck | | dl | färskpressad apelsinjuice, apelsinjuice färskpressad
citronsaft | skafferi | | msk | citronjuice, färskpressad citronsaft, pressad citron, saft av citron
limejuice | skafferi | | msk | limesaft, färskpressad limejuice, pressad lime
äppelmust | dryck | | dl | äppeljuice
"""


def _parse_seed() -> list[dict]:
    from packages.pipeline.normalize.textutil import slugify

    out: list[dict] = []
    seen: set[str] = set()
    for line in SEED_RAW.strip().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        while len(parts) < 5:
            parts.append("")
        name, cat, allerg, unit, aliases = parts[:5]
        slug = slugify(name)
        if slug in seen:
            continue
        seen.add(slug)
        out.append(
            {
                "slug": slug,
                "name_sv": name[:1].upper() + name[1:],
                "category": cat or "ovrigt",
                "allergens": [a.strip() for a in allerg.split(",") if a.strip()],
                "default_unit": unit or None,
                "aliases": [name.lower()] + [a.strip().lower() for a in aliases.split(",") if a.strip()],
            }
        )
    return out


SEED = None


def get_seed() -> list[dict]:
    global SEED
    if SEED is None:
        SEED = _parse_seed()
    return SEED
