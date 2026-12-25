// Related words for each theme, to find passages by their words where nobody has labelled them. The lists were written by an AI model and are not checked by a scholar.
// "word*" stands for every word that begins so, several words together are a phrase. Endings such as loves, loved, loving need no entry (endings.js).
// Keys are the ids in `labels` of the graph. "love" is no theme of the graph, but people look for it.
export const RELATED = {
  T0101: {
    en: "courage, courageous, courageously, brave, bravely, bravery, fortitude, valour, valor, valiant, intrepid, fearless, undaunted, dauntless",
    grc: "ανδρει*, θαρσ*, θαρρ*, ευψυχ*",
    la: "fortitud*, fortiter, magnanimit*, intrepid*",
    he: "אמץ, אומץ, גבורה, גבורת",
    ar: "شجاعة, الشجاعة",
    fa: "شجاعت, دلیری, دلیر, مردانگی",
    sa: "saury*, viry*, dhairy*, abhay*, शौर्य*, वीर्य*, धैर्य*, अभय*",
    pi: "viriy*, vesarajj*, abhay*",
    zh: "勇",
    de: "mut, mutig, tapfer, tapferkeit, kuhn, kuhnheit",
    fr: "courage, courageux, bravoure, vaillance, vaillant",
  },
  T0102: {
    en: "self control, self discipline, temperance, temperate, abstinence, abstain, sobriety, continence, restrain, self restraint",
    grc: "εγκρατ*, σωφρον*, σωφροσυν*, ασκησ*, νηφ*, απεχεσθ*, απεχου",
    la: "temperanti*, continenti*, abstinenti*, sobrietas, moderatio*",
  },
  T0103: {
    en: "honest, honesty, sincere, sincerity, sincerely, candour, candor, veracity, truthful, truthfulness, speak the truth, tell the truth",
    grc: "αληθευ*, ειλικριν*, αδολ*, αψευδ*, φιλαληθ*",
    la: "veracit*, verax, sincerit*, verum dicere, vera dicere",
  },
  T0104: {
    en: "humility, humble, humbly, meek, meekness, lowly, lowliness, modesty",
    grc: "ταπειν*, πραυ*, πραοτ*, ατυφ*, μετριοφρ*",
    la: "humilit*, humilis, humiles, mansuetud*, modesti*",
  },
  T0105: {
    en: "perseverance, persevere, endurance, endure, steadfast, steadfastness, patience, patiently, constancy",
    grc: "υπομον*, υπομεν*, καρτερ*, μακροθυμ*",
    la: "perseveranti*, constantia, constantiae, constantiam, patienti*, toleranti*",
  },
  T0106: {
    en: "honor, honour, honorable, honourable, dishonor, dishonour, reputation, renown",
    grc: "τιμη, τιμησ, τιμην, ατιμι*, ευδοξ*, ενδοξ*, αδοξ*",
    la: "honos, honor, honoris, honorem, dignitas, dignitat*, honestas, honestat*",
  },
  T0201: {
    en: "attention, attentive, heedful, heedfulness, mindful, mindfulness, vigilance, vigilant, watchful, watchfulness, take heed",
    grc: "προσοχ*, προσεχ*, γρηγορ*, εγρηγορ*, αγρυπν*",
    la: "attentio*, vigilanti*, attendite, attendere",
  },
  T0202: {
    en: "desire, craving, lust, covet, covetous, covetousness, attachment, appetite, greed, greedy",
    grc: "επιθυμ*, ορεξ*, ορεγ*, πλεονεξ*",
    la: "cupidit*, concupiscenti*, libido, libidin*, desideri*, appetit*",
  },
  T0203: {
    en: "anger, angry, wrath, rage, grief, passions, freedom from passion, dispassion",
    grc: "οργη*, οργιζ*, θυμου, θυμοσ, λυπ*, απαθ*, παθοσ, παθη, παθων, ταραχ*, ταρασσ*",
    la: "ira, irae, iram, iracundi*, perturbatio*, affectus, maeror*",
  },
  T0204: {
    en: "knowledge, ignorance, ignorant, delusion, enlighten, enlightenment",
    grc: "γνωσι*, γνωσε*, αγνοι*, αγνοε*, επιστημ*, επιγνωσ*, αμαθ*",
    la: "scientia, scientiae, scientiam, ignoranti*, inscitia, cognitio*",
  },
  T0205: {
    en: "selfhood, ego, egoism, egotism, the self, true self, own self, self love",
    grc: "φιλαυτ*, γνωθι σαυτον, γνωθι σεαυτον",
    la: "amor sui, se ipsum",
  },
  T0206: {
    en: "tranquillity, tranquility, tranquil, serenity, serene, calm, calmness, peace of mind, inner peace, untroubled, repose, equanimity",
    grc: "αταραξ*, αταραχ*, ευθυμ*, γαλην*, ησυχ*, ευσταθ*, ευροι*",
    la: "tranquillit*, tranquill*, quietem, quietis, aequanimit*, serenit*",
  },
  T0207: {
    en: "joy, joyful, joyfully, joyous, rejoice, gladness, delight, cheerful, cheerfulness",
    grc: "χαρα, χαρασ, χαραν, χαιρ*, αγαλλι*, ευφροσυν*, ευφραιν*",
    la: "gaudi*, gaudet, gaudere, laetiti*, laetus, laeti, laetari",
  },
  T0208: {
    en: "public opinion, opinion of others, opinions of others, opinion of the multitude, opinion of men, praise of men, what others think, what people think, what people say, good opinion, ill repute, good repute",
    grc: "δοξα ανθρωπων, δοξησ, δοξαν των ανθρωπων, των πολλων δοξασ, των πολλων δοξα, φιλοδοξ*, κενοδοξ*, ανθρωπαρεσκ*",
    la: "fama, famae, famam, opinio populi, opiniones hominum, iudicia hominum, rumor*",
  },
  T0301: {
    en: "godhead, the absolute, supreme being, supreme reality, first cause, the infinite, deity, brahman, almighty, the eternal",
    grc: "θεοτη*, εν αρχη, εγω ειμι, το οντωσ ον, πρωτη αιτια, παντοκρατ*",
    la: "divinitat*, deitat*, prima causa, omnipotens, omnipotent*",
  },
  T0302: {
    en: "salvation, saviour, savior, redeem, redemption, redeemer, deliverance, liberation, eternal life, nirvana",
    grc: "σωτηρι*, σωτηρ, σωζ*, σωθ*, λυτρω*, απολυτρωσ*, ζωην αιωνιον",
    la: "salvator*, redempti*, redemptor*, vitam aeternam, vita aeterna, salvatio*",
  },
  T0303: {
    en: "faith, grace, believe, believer",
    grc: "πιστι*, πιστε*, χαρισ, χαριτοσ, χαριτι",
    la: "fides, fidem, fidei, credere, credunt, credidit",
  },
  T0304: {
    en: "prayer, pray, worship, devotion, piety, pious, praise, adore, adoration, hymn",
    grc: "προσευχ*, ευχη*, ευχομ*, προσκυν*, ευσεβ*, αινε*, υμν*, δοξαζ*",
    la: "precatio*, preces, precibus, pietas, pietat*, adora*, devotio*, hymn*",
  },
  T0305: {
    en: "mystical union, union with god, one with god, unity with god, deification, oneness with, abide in me, dwell in me, absorbed in, merged in",
    grc: "θεωσ*, ενωσισ, ενωσε*, μενει εν, μενετε εν, εν εμοι, ομοιωσισ θεω",
    la: "unio mystica, unitas spiritus, deificat*, manet in",
  },
  T0306: {
    en: "providence, providential, will of god, god s will, will of heaven, divine will, foreordained, ordained, predestined, predestination",
    grc: "προνοι*, θελημα του θεου, προορι*, το θελημα",
    la: "providenti*, voluntas dei, voluntate dei, praedestinat*",
  },
  T0307: {
    en: "love of god, god loved, god is love, god loves, divine love, lovingkindness, loving kindness, loved us, loved me, loves me, loves the son",
    grc: "αγαπ*",
    la: "caritas, caritat*, amor dei, amore dei, dilectio*",
  },
  T0308: {
    en: "messiah, messianic, the christ, son of man, son of david, son of god, anointed one, the mahdi, the lamb of god",
    grc: "χριστοσ ει, ο χριστοσ, μεσσιασ, μεσσιαν, υιοσ του ανθρωπου, υιοσ δαυιδ, υιοσ του θεου, υιον του ανθρωπου",
    la: "messias, messiam, filius hominis, filius david, filius dei, filium hominis",
  },
  T0309: {
    en: "kingdom of god, kingdom of heaven, god s kingdom, reign of god, thy kingdom, his kingdom, kingdom of the father",
    grc: "βασιλεια του θεου, βασιλειαν του θεου, βασιλεια των ουρανων, βασιλειαν των ουρανων, βασιλεια θεου, βασιλειαν θεου",
    la: "regnum dei, regno dei, regnum caelorum, regno caelorum, regni dei",
  },
  T0310: {
    en: "hope, hopeful, hopefully, expectation, look forward to",
    grc: "ελπισ, ελπιδ*, ελπιζ*, προσδοκ*",
    la: "spes, spem, spei, sperare, sperat, sperant, exspectatio*",
  },
  T0401: {
    en: "compassion, compassionate, mercy, merciful, mercifully, pity, lovingkindness, loving kindness",
    grc: "ελεο*, ελεη*, οικτιρ*, οικτειρ*, σπλαγχν*, συμπαθ*, φιλανθρωπ*",
    la: "misericordi*, clementia, clementiae, clementiam, miserer*, miserat*",
  },
  T0402: {
    en: "ahimsa, non violence, nonviolence, harmless, harmlessness, non injury, do no harm, not harm, not to injure, not kill, not injure, abstain from killing, abstains from killing",
    grc: "αβλαβ*, ου φονευσεισ, μη φονευσησ, μη αδικειν, αποχη εμψυχων",
    la: "innocenti*, non occides, non nocere, nemini nocere",
  },
  T0403: {
    en: "charity, charitable, generosity, generous, generously, alms, almsgiving, bounty, bountiful, beneficence, liberality, give to the poor",
    grc: "ελεημοσυν*, ευεργε*, μεταδιδ*, ευποι*",
    la: "liberalit*, beneficenti*, eleemosyn*, munificenti*, benefici*, largit*",
  },
  T0404: {
    en: "golden rule, do unto others, do unto you, do to you, do not do to others, done to yourself, love your neighbour, love thy neighbour, love your neighbor, love thy neighbor, reciprocity, treat others",
    grc: "αγαπησεισ τον πλησιον, ποιειτε αυτοισ, ανταποδιδ*, αντευεργετ*, αμοιβ*",
    la: "diliges proximum, proximum tuum, alteri ne feceris, mutua, mutuum",
  },
  T0405: {
    en: "forgive, forgiveness, forgiven, forgave, pardon, remission",
    grc: "αφεσι*, αφεσε*, συγγνωμ*, συγχωρ*",
    la: "venia, veniam, ignosc*, remissio*",
  },
  T0406: {
    en: "purity, pure, pollution, pollute, defile, defilement, unclean, uncleanness, cleanse, purify, purification, impure, impurity",
    grc: "καθαρ*, ακαθαρ*, μιαιν*, μιασμ*, μολυν*, αγνει*, αγνιζ*",
    la: "purit*, impur*, pollut*, mundit*, immund*, purgatio*, purificat*",
  },
  T0407: {
    en: "indifferent, neither good nor evil, neither good nor bad, external things, externals, not in our power, outward things",
    grc: "αδιαφορ*, τα εκτοσ, των εκτοσ, προηγμεν*, απροαιρετ*",
    la: "indifferent*, externa, fortuit*",
  },
  T0408: {
    en: "gratitude, grateful, gratefully, ungrateful, ingratitude, thankful, thankfulness, thankfully, thanksgiving, give thanks, gave thanks",
    grc: "ευχαριστ*, αχαριστ*, χαριν εχω, χαριν εχων, χαριν εχομεν",
    la: "gratias ago, gratias agere, gratias agimus, gratias egit, gratus, grati, ingrat*",
  },
  T0501: {
    en: "commandment, law of god, god commanded, lord commanded, divine law, law of the lord, statutes",
    grc: "εντολ*, νομοσ θεου, νομον θεου, νομον του θεου, νομω του θεου, προσταγμα*",
    la: "mandatum, mandata, lex dei, legem dei, lege dei, legem domini, lex divina",
  },
  T0502: {
    en: "duty, dutiful, obligation, thy part, your part, your station",
    grc: "καθηκ*, προσηκ*",
    la: "officium, officia, officio, officii, officiorum",
  },
  T0503: {
    en: "authority, obey, obedience, obedient, disobey, disobedience, disobedient, submission",
    grc: "εξουσι*, υπακο*, υπηκο*, πειθαρχ*, υποτασσ*, υποταγ*, απειθ*",
    la: "auctorit*, obedi*, oboedi*, potestas, potestat*, imperium, parere",
  },
  T0504: {
    en: "sin, sinful, sinner, transgression, transgress, iniquity, trespass, wickedness, guilt, guilty",
    grc: "αμαρτ*, ανομι*, παρανομ*, παραβα*, ασεβ*, πλημμελ*",
    la: "peccat*, peccare, peccant*, iniquit*, nefas, delict*, scelus, sceler*",
  },
  T0505: {
    en: "retribution, recompense, punishment, punish, judgment, judgement, vengeance, reward, karma, requite",
    grc: "κρισι*, κρισε*, κολασ*, κολαζ*, τιμωρ*, ανταποδ*, νεμεσ*, δικην",
    la: "poena, poenam, poenae, poenas, ultio*, vindict*, retributio*, supplici*",
  },
  T0506: {
    en: "repentance, repent, repentant, penitence, penitent, atonement, atone, expiation, expiate, contrition",
    grc: "μετανο*, μεταμελ*, ιλασμ*, εξιλασ*",
    la: "paenit*, poenit*, expia*, satisfactio",
  },
  T0601: {
    en: "good king, just king, righteous king, wise king, good ruler, wise ruler, good government, duty of a king, duties of a king, govern the people, governing the people, govern the state, govern well, rule the people, benevolent government, good prince, wise prince, just ruler",
    grc: "βασιλευσ αγαθοσ, αγαθοσ βασιλευσ, φιλοσοφοσ βασιλευσ, πολιτει*, αρχων αγαθοσ",
    la: "bonus princeps, boni principis, bonus rex, rex iustus, iustus rex, optimus princeps",
  },
  T0602: {
    en: "high rank, low rank, rank and, superior and inferior, caste, castes, hierarchy, high and low, noble birth, low birth, lowly birth, station in life, nobility, aristocracy",
    grc: "ευγεν*, δυσγεν*, ταξισ και, υπερεχοντ*, πρωτοκλισι*, πρωτοκαθεδρι*",
    la: "nobilit*, ignobil*, ordo equester, plebs, plebis, patricii, inferiores, superiores",
  },
  T0603: {
    en: "war, warfare, battle, fight, slaughter, violence, violent, sword",
    grc: "πολεμ*, μαχ*, στρατ*, σφαγ*, βια, βιασ, βιαν",
    la: "bellum, belli, bello, proeli*, pugna*, caedes, caedem",
  },
  T0604: {
    en: "wealth, wealthy, riches, rich, poverty, poor, needy, beggar",
    grc: "πλουτοσ, πλουτου, πλουτον, πλουτω, πλουτε*, πλουσι*, πενι*, πενητ*, πτωχ*, χρηματ*",
    la: "diviti*, dives, divites, paupert*, pauper*, opes, inopia, egestas",
  },
  T0605: {
    en: "slavery, slave, servitude, bondage, bondman, bondservant, enslave, manumission, serf",
    grc: "δουλ*, ανδραποδ*, οικετ*",
    la: "servus, servi, servum, servo, servorum, servis, servitus, servitut*, ancilla*, mancipi*",
  },
  T0606: {
    en: "stranger, foreigner, alien, heathen, gentile, unbeliever, infidel, barbarian, samaritan, outsider, outcast",
    grc: "ξενοσ, ξενοι, ξενων, ξενουσ, ξενον, βαρβαρ*, εθνικ*, αλλοτρι*, εχθρ*, αλλοφυλ*, απιστοι, σαμαρ*",
    la: "hostis, hostium, peregrin*, barbar*, alienigen*, gentil*, infidel*",
  },
  T0607: {
    en: "justice, just man, righteousness, righteous, unjust, unjustly, injustice, equity, equitable, impartial, impartiality, fairness",
    grc: "δικαι*, αδικ*",
    la: "iustiti*, iustus, iusti, iustum, iniusti*, aequit*",
    he: "צדק, צדקה, צדקת, משפט",
    ar: "عدل, العدل, قسط, القسط, عدالة, انصاف",
    fa: "عدل, عدالت, انصاف",
    sa: "nyay*, dharm*, न्याय*, धर्म*",
    pi: "dhammik*, samacariy*",
    zh: "義",
    de: "gerechtigkeit, gerecht, gerechten, ungerecht",
    fr: "justice, juste, injuste, equite",
  },
  T0701: {
    en: "marriage, marry, wedlock, matrimony, husband and wife, wedding, betrothed, bridegroom, spouse, husbands, wives",
    grc: "γαμοσ, γαμου, γαμον, γαμω, γαμει*, γαμησ*, νυμφι*, συζυγ*",
    la: "matrimoni*, nupti*, coniugi*, coniunx, uxorem ducere, sponsus, sponsa",
  },
  T0702: {
    en: "filial, filial piety, honor your father, honour thy father, honor thy father, obey your parents, parents",
    grc: "γονευσ, γονεισ, γονεων, γονευσι*, γονεασ, τιμα τον πατερα",
    la: "parentes, parentum, parentibus, honora patrem",
  },
  T0703: {
    en: "woman, women, womanhood, womanly, manly, manhood",
    grc: "γυν*",
    la: "mulier*, femin*",
  },
  T0704: {
    en: "chastity, chaste, fornication, unchaste, adultery, carnal, sexual, lust, lustful, lascivious",
    grc: "αφροδισι*, πορν*, μοιχ*, συνουσι*, λαγν*",
    la: "castit*, fornicat*, adulter*, libidin*, stupr*, coitus, concubit*",
  },
  T0705: {
    en: "ancestor, ancestral, ancestry, forefathers, lineage, genealogy, descendants, our fathers, seed of",
    grc: "προγον*, γενεαλογ*, απογον*, πατερεσ ημων, σπερμα αβρααμ, πατρωι*",
    la: "maiorum, maioribus nostris, proav*, posterit*, genealog*, progeni*",
  },
  T0706: {
    en: "upbringing, bring up children, bringing up children, brought up, education of children, training of children, teach your children, train up a child, child rearing, nurture, teach the young, the education of",
    grc: "παιδαγωγ*, παιδοτροφ*, τεκνοτροφ*, ανατροφ*, παιδεια, παιδειαν, παιδειασ, παιδεια των παιδων",
    la: "educatio*, liberos educare, pueritia*, paedagog*, pueros docere",
  },
  T0801: {
    en: "creation, creator, created, made the world, made heaven, beginning of the world, cosmogony",
    grc: "κτισι*, κτισ*, κτιζ*, δημιουργ*, κοσμοποι*, κοσμογον*",
    la: "creatio, creatur*, creator*, creavit, fecit caelum",
  },
  T0802: {
    en: "cosmic order, order of nature, law of nature, laws of nature, order of the universe, natural order, nature of the universe, course of nature, dharma, the tao, according to nature",
    grc: "κατα φυσιν, διακοσμ*, των ολων φυσισ, φυσισ των ολων",
    la: "ordo naturae, lex naturae, legem naturae, secundum naturam, rerum natura",
  },
  T0803: {
    en: "impermanence, impermanent, transitory, transient, perishable, all things change, all things flow, passes away, pass away, passing away, cycle of, ebb and flow, vanity of vanities",
    grc: "μεταβολ*, φθαρτ*, προσκαιρ*, επικηρ*, παντα ρει, ρευμα, παραγει ο κοσμοσ",
    la: "caduc*, fluxa, transitori*, vicissitud*, omnia mutantur, vanitas vanitatum",
  },
  T0804: {
    en: "animals, beasts, living creatures, living beings, creatures, birds and beasts, beasts and birds, dumb animals, cattle",
    grc: "ζωα, ζωων, ζωοισ, θηρι*, αλογα ζωα, αλογων ζωων, κτην*",
    la: "animalia, animalium, animalibus, bestia*, bestiis, pecudes, pecudum, ferae",
  },
  T0805: {
    en: "stewardship, steward, dominion over, tend the earth, care of the earth, till the ground, till the earth, fruits of the earth, dress it and keep it, lay waste the",
    grc: "οικονομοσ, οικονομον, κατακυριευ*, εργαζεσθαι την γην",
    la: "dominamini, terram colere, vilicus, vilicum",
  },
  T0806: {
    en: "harmony, harmonious, harmoniously, golden mean, the mean, balance, equilibrium, due proportion, yin and yang, in proportion, moderation",
    grc: "αρμονι*, συμμετρι*, μεσοτη*, μετριοτ*, ισορροπ*",
    la: "harmoni*, aequilibri*, mediocrit*, concordi*, temperies",
  },
  T0901: {
    en: "death, die, mortal, mortality, perish",
    grc: "θανατ*, θνητ*, αποθν*, αποθαν*, τεθν*",
    la: "mors, mortis, mortem, morte, mortal*, mori, moritur",
    he: "מות, מיתה, מיתת, מתים",
    ar: "موت, الموت, مات, يموت, الموتى",
    fa: "مرگ, موت, اجل",
    sa: "mrty*, maran*, मृत्यु*, मरण*",
    pi: "maran*, maccu*",
    zh: "死",
    de: "tod, tode, todes, sterben, starb, gestorben, sterblich",
    fr: "mort, mourir, mourut, mortel",
  },
  T0902: {
    en: "afterlife, resurrection, immortality, immortal, rebirth, reborn, reincarnation, transmigration, paradise, hades, hell, next world, world to come, raised from the dead, eternal life",
    grc: "αναστασ*, αναστησ*, αθανασι*, αιδησ, αδησ, αδου, αδην, αιδου, μετεμψυχ*, παλιγγενεσ*, ζωην αιωνιον",
    la: "resurrectio*, immortalit*, inferi, inferos, inferni, infernum, paradis*, vitam aeternam",
  },
  T0903: {
    en: "fate, fated, destiny, destined, free will, predestined, freedom of the will",
    grc: "ειμαρμεν*, πεπρωμεν*, μοιρα*, προαιρεσ*, αυτεξουσ*",
    la: "fatum, fati, fato, fata, fatis, liberum arbitrium, libero arbitrio, liberi arbitrii",
  },
  T0904: {
    en: "suffering, suffer, affliction, tribulation, misery, miserable, pain, painful, sorrow, sorrowful, adversity",
    grc: "παθημα*, θλιψ*, θλιβ*, οδυν*, ταλαιπωρ*, κακοπαθ*, πονοσ, πονον, πονων, λυπη*",
    la: "dolor, dolorem, dolore, doloris, miseria*, aerumn*, tribulatio*, afflictio*, adversa",
  },
  T0905: {
    en: "golden age, end of the world, last days, last day, latter days, aeon, kalpa, yuga, end of the age, ages to come, millennium",
    grc: "συντελεια*, εσχατη ημερα, εσχατων ημερων, εκπυρωσ*",
    la: "saeculorum, aurea aetas, novissimis diebus, novissimo die, finis mundi, consummatio*",
  },
  T0906: {
    en: "purpose of life, meaning of life, aim of life, end of life, chief end, chief good, supreme good, highest good, object of life",
    grc: "τελοσ του βιου, ευδαιμον*, το τελοσ",
    la: "summum bonum, finis bonorum, vita beata, beata vita, beatam vitam",
  },
  T0907: {
    en: "in our power, in our own power, in your power, in your own power, in thy power, up to us, up to you, depends on us, depends on you, under our control, within our power",
    grc: "εφ ημιν, επι σοι, επ εμοι, εφ υμιν, προαιρετ*, απροαιρετ*",
    la: "in nostra potestate, in potestate nostra, in nobis est",
  },
  T1001: {
    en: "wisdom, wise, wisely, sage, prudence, prudent",
    grc: "σοφια, σοφιασ, σοφιαν, σοφοσ, σοφοι, σοφον, σοφου, σοφων, φρονησ*, φρονιμ*",
    la: "sapienti*, sapiens, prudenti*",
    he: "חכמה, חכמת, חכם, תבונה, בינה",
    ar: "حكمة, الحكمة, الحكماء",
    fa: "حکمت, خرد, دانش, حکیم",
    sa: "prajn*, jnan*, vidya*, प्रज्ञ*, ज्ञान*, विद्या*",
    pi: "pann*, nanam, nanena, nanassa",
    zh: "智, 慧",
    de: "weisheit, weisen, klugheit, klug",
    fr: "sagesse, sage, sages, prudence",
  },
  T1002: {
    en: "disciple, discipleship, teacher, pupil, guru, rabbi",
    grc: "μαθητ*, διδασκαλ*, ραββι",
    la: "discipul*, magister, magistri, magistrum, magistro, praeceptor*",
  },
  T1003: {
    en: "revelation, scripture, revealed, prophecy, prophet, word of god, it is written, oracle",
    grc: "αποκαλυ*, γραφαι, γραφασ, γραφη, γεγραπται, προφητ*, χρησμ*, λογοσ του θεου, λογον του θεου",
    la: "revelatio*, revelat*, scriptura, scripturae, scripturam, scripturis, prophet*, oracul*, scriptum est, verbum dei",
  },
  T1004: {
    en: "ineffable, paradox, unspeakable, inexpressible, unutterable, incomprehensible, beyond words, cannot be told, cannot be named",
    grc: "αρρητ*, αφατ*, ανεκφραστ*, ακαταληπτ*, αφραστ*, ανεκλαλητ*",
    la: "ineffabil*, inenarrabil*, incomprehensibil*",
  },
  T1005: {
    en: "silence, silent, silently, tongue, speak evil, talkative, idle talk, idle words, eloquence",
    grc: "σιωπ*, σιγη, σιγησ, σιγα*, γλωσσ*, γλωττ*, λαλι*, φλυαρ*, βλασφημ*",
    la: "silenti*, tacere, taciturn*, lingua, linguam, linguae, loquacit*",
  },
  T1006: {
    en: "simplicity, frugal, frugality, non action, inaction, without effort, artless, contentment, unadorned, plain living",
    grc: "απλοτ*, απλουσ, λιτοτ*, ευτελ*, αυταρκ*",
    la: "simplicit*, frugalit*, parsimoni*",
  },
  T1007: {
    en: "doers of the word, not in words, in deeds, deeds not words, words and deeds, word and deed, precept and example, theory and practice, by his works, by their fruits, put into practice",
    grc: "εργω και λογω, λογω και εργω, τοισ εργοισ, τα εργα",
    la: "non verbis, verbis sed rebus, factis non",
  },
  T1008: {
    en: "learning, study, studious, scholar, student, instruction, education, lessons, love of learning",
    grc: "μαθησ*, μαθημα*, φιλομαθ*, πολυμαθ*, διδασκεσθαι, μανθαν*",
    la: "discere, disciplina, disciplinae, disciplinam, studia litterarum, eruditio*, doctrina, discendi",
  },
  T1009: {
    en: "strategy, stratagem, tactics, forethought, counsel of war, good counsel, take counsel, foresight, laying plans",
    grc: "στρατηγημ*, ευβουλ*, βουλευ*, προνοειν, προβουλευ*",
    la: "consilium capere, consilium cepit, stratagema*, stratagemata, prudentia militaris, consilio et",
  },
  T1010: {
    en: "waste time, waste of time, wasting time, lose time, loss of time, redeem the time, redeeming the time, use of time, value of time, shortness of life, life is short, procrastination, put off, postpone, delay not, make haste, idleness",
    grc: "καιρον εξαγοραζομενοι, αναβαλλ*, αναβολη*, αργια, αργιασ, αργιαν, βιοσ βραχυσ",
    la: "perdere tempus, tempus perdere, iactura temporis, brevitas vitae, brevitate vitae, otiosus, otiosi, vita brevis",
  },
  T1101: {
    en: "renunciation, renounce, ascetic, asceticism, hermit, monk, forsake, forsook, leave all",
    grc: "αποτασσ*, αποταξ*, μοναχ*, ασκητ*, αναχωρη*",
    la: "renuntia*, monach*, eremit*, contemptus mundi",
  },
  T1102: {
    en: "meditation, meditate, contemplation, contemplative, contemplate, samadhi, dhyana, jhana, trance, zazen, recollection of",
    grc: "θεωρια, θεωριασ, θεωριαν, προσευχησ και",
    la: "contemplatio*, meditatio*, meditari, contemplari",
  },
  T1103: {
    en: "sacrifice, sacrificial, ritual, burnt offering, peace offering, rite, altar, libation",
    grc: "θυσ*, θυειν, βωμ*, σπονδ*, τελετ*",
    la: "sacrifici*, ara, aram, aras, altar*, libatio*, ritus, immola*",
  },
  T1104: {
    en: "initiation, initiate, baptism, baptize, baptise, mysteries, novice, born again",
    grc: "μυησ*, μυστηρι*, βαπτ*, μυστ*, τελετ*, γεννηθη ανωθεν",
    la: "initiat*, baptism*, baptiz*, mysteri*",
  },
  T1105: {
    en: "self cultivation, self improvement, make progress, making progress, moral progress, cultivate virtue, improve yourself, perfect himself, self examination",
    grc: "προκοπ*, ασκησ*, ασκει*, παιδει*, μελετ*",
    la: "proficere, proficien*, exercitatio*, cultura animi",
  },
  T1106: {
    en: "magic, magical, magician, sorcery, sorcerer, witchcraft, incantation, soothsayer, omen, conjure, invocation, augury",
    grc: "μαγει*, μαγοσ, μαγοι, μαντει*, μαντισ, μαντικ*, μαντευ*, επωδ*, γοητ*, οιων*, φαρμακ*",
    la: "magia, magiae, magic*, magus, divinatio*, incantat*, augur*, venefic*",
  },
  T1201: {
    en: "fellowship, brethren, congregation, church, brotherhood, one another",
    grc: "κοινωνι*, εκκλησι*, αδελφοι, αλληλουσ, φιλαδελφ*",
    la: "ecclesia*, fratres, communio*, congregatio*",
  },
  T1202: {
    en: "loyalty, loyal, loyally, fidelity, allegiance, betray, betrayal, treason, traitor, faithful to, faithful unto, faithful servant",
    grc: "πιστοσ, πιστοι, πιστον, προδοσ*, προδοτ*, προδιδ*, παραδιδουσ",
    la: "fidelit*, fidelis, fideles, prodit*, proditor*, perfidi*",
  },
  T1203: {
    en: "hospitality, hospitable, hospitably, inhospitable, guest, host and guest, entertain strangers, welcome the stranger, shelter the",
    grc: "ξενια, ξενιασ, ξενιαν, φιλοξεν*, ξενοδοχ*, ξενιζ*",
    la: "hospitalit*, hospitium, hospitio, hospitii, hospites, hospes",
  },
  T1204: {
    en: "friendship, friend, friendly, companion",
    grc: "φιλοσ, φιλοι, φιλον, φιλουσ, φιλων, φιλοισ, φιλια, φιλιασ, φιλιαν",
    la: "amicus, amici, amicum, amicos, amicorum, amiciti*",
  },
  T1205: {
    en: "covenant, oath, swear, sworn, swore, vow, testament, solemn promise, treaty, pledge",
    grc: "διαθηκ*, ορκοσ, ορκον, ορκου, ορκουσ, ορκω, ομνυ*, ομοσ*, συνθηκ*",
    la: "foedus, foedera, foederis, testamentum, testamenti, iuramentum, iuramento, iusiurandum, iurare, iurat",
  },
  T1206: {
    en: "all mankind, brotherhood of man, citizen of the world, citizens of the world, human race, one blood, common humanity, members of one, fellow men, fellow man, common nature, kinship, all men are brothers, born for each other, common good",
    grc: "κοσμοπολιτ*, πολιτησ του κοσμου, συγγενεια, συγγενησ, κοινωνικ*, γενοσ των ανθρωπων, ανθρωπων γενοσ",
    la: "genus humanum, generis humani, humani generis, civis mundi, humanitas, humanitat*, societas humana",
  },
  love: {
    en: "love, beloved, lover, lovingkindness, loving kindness, charity",
    grc: "αγαπ*, ερωσ, ερωτ*, φιλια, φιλιασ, φιλιαν, στοργ*",
    la: "amor, amoris, amorem, amare, caritas, caritat*, dilectio*, diligere",
    he: "אהבה, אהבת, אהב, אהבתי, אהבתו, אוהב",
    ar: "محبة, المحبة, عشق, العشق, يحب",
    fa: "عشق, محبت, مهر",
    sa: "prem*, prit*, sneh*, प्रेम*, स्नेह*, प्रीति*",
    pi: "mett*, pem*",
    zh: "愛, 慈, 仁",
    de: "liebe, lieben, liebt, geliebt",
    fr: "amour, aimer, aime, charite",
  },
};

const KEYS = { english: "en", greek: "grc", "ancient greek": "grc", latin: "la", hebrew: "he", "hebrew and aramaic": "he", arabic: "ar", persian: "fa", sanskrit: "sa", "vedic sanskrit": "sa", pali: "pi", "classical chinese": "zh", chinese: "zh", german: "de", french: "fr" };
const NAMES = { en: "English", grc: "Greek", la: "Latin", he: "Hebrew", ar: "Arabic", fa: "Persian", sa: "Sanskrit", pi: "Pali", zh: "Classical Chinese", de: "German", fr: "French" };
export const keyOf = (language) => KEYS[language.trim().toLowerCase()];
export const languagesOf = (id) => Object.keys(RELATED[id] ?? {}).map((k) => NAMES[k]);

/** Other ways the same word is written: Latin u and v, i and j; Persian letters typed as Arabic ones; Hebrew and Arabic words with a short word joined in front. */
const SPELLINGS = {
  la: (w) => [w, w.replace(/v/gu, "u")].flatMap((x) => [x, x.replace(/(^| |[aeou])i(?=[aeou])/gu, "$1j")]),
  fa: (w) => [w, w.replace(/ی/gu, "ي").replace(/ک/gu, "ك")],
  he: (w) => ["", "ו", "ה", "ב", "ל", "כ", "מ"].map((x) => x + w),
  ar: (w) => ["", "و", "ب", "ل", "ف"].map((x) => x + w),
};

/** The related words of a theme in these languages, as a question for ask() in fold.js. */
export function question(id, keys) {
  const all = keys.flatMap((k) => (RELATED[id][k] ?? "").split(", ").filter(Boolean).flatMap(SPELLINGS[k] ?? ((w) => [w])));
  return [...new Set(all)].map((w) => (w.includes(" ") ? `"${w}"` : w)).join(" OR ");
}
