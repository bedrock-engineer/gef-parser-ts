// Codes for borehole layers that are not in GEF-BORE-Report but that DINO, the
// database of the Dutch geological survey (TNO), also uses. They come from its
// Standaard Boor Beschrijvingsmethode (SBB 5.1), as published in:
//   - Alterra-rapport 1817 bijlagen (2009), column "TNO (DINO)":
//     https://edepot.wur.nl/5425
//   - the code list of the Archeologische Standaard Boorbeschrijvingsmethode
//     (SIKB), for the tables that the report shortens with "enz."
//
// Left out: codes that mean something else in GEF-BORE-Report, and colours of
// gravel and admixtures, of which the report gives only an example.

type CodeTable = Record<string, string>;

const QUANTITIES = ["spoor", "weinig", "veel", "zeer veel", "uiterst veel"];

/**
 * Add the codes with a quantity: PL gives PL1 "spoor plantenresten" to PL3
 * "veel plantenresten", and PLX for an unknown quantity.
 */
function withQuantities(table: CodeTable, highest = 3): CodeTable {
  const result: CodeTable = {};
  for (const [code, text] of Object.entries(table)) {
    result[code] = text;
    result[`${code}X`] = text;
    for (const [i, quantity] of QUANTITIES.slice(0, highest).entries()) {
      result[`${code}${String(i + 1)}`] = `${quantity} ${text}`;
    }
  }
  return result;
}

export const DINO_SOILS: CodeTable = {
  DIA: "diatomiet",
  DOP: "doppleriet",
  MFE: "moerasijzererts",
  MKA: "moeraskalk",
  OER: "ijzeroer",
  SID: "sideriet",
  SLU: "slurrie",
  // Rock; the report refers to SBB 5.1 for these
  VUS: "vuursteen",
};

export const DINO_COARSE_ADMIXTURES = withQuantities(
  { ST: "stenen", KE: "keien", BK: "blokken" },
  4,
);

export const DINO_SUBLAYERS = withQuantities({
  SLG: "grindlagen",
  SLK: "kleilagen",
  SLL: "leemlagen",
  SLS: "stenenlagen",
  SLV: "veenlagen",
  SLZ: "zandlagen",
  SLBR: "bruinkoollagen",
  SLDE: "detrituslagen",
  SLGY: "gyttjalagen",
  SLSC: "schelpenlagen",
  SLCO: "conglomeraatlagen",
  SLKA: "kalksteenlagen",
  SLKL: "kleisteenlagen",
  SLSI: "siltsteenlagen",
  SLKO: "koollagen",
  SLZA: "zandsteenlagen",
});

export const DINO_SUBLAYER_THICKNESS: CodeTable = {
  SLDM: "zeer dunne sublagen",
  SLDC: "dunne sublagen",
  SLDD: "dikke sublagen",
  SLDW: "sublagen met wisselende laagdikten",
};

export const DINO_MAIN_COLORS: CodeTable = { ON: "kleur onbekend" };

export const DINO_MOTTLES = withQuantities({
  VBL: "blauwe vlekken",
  VBR: "bruine vlekken",
  VGE: "gele vlekken",
  VGN: "groene vlekken",
  VGR: "grijze vlekken",
  VOR: "oranje vlekken",
  VRO: "rode vlekken",
  VWI: "witte vlekken",
  VZW: "zwarte vlekken",
  VDOBL: "donker-blauwe vlekken",
  VDOBR: "donker-bruine vlekken",
  VDOGE: "donker-gele vlekken",
  VDOGR: "donker-grijze vlekken",
});

/** Classes with the names of NEN 5104 "(O)" but not its limits, and Wentworth */
export const DINO_SAND_MEDIANS: CodeTable = {
  ZUFO: "uiterst fijn (O)",
  ZZFO: "zeer fijn (O)",
  ZMFO: "matig fijn (O)",
  ZMGO: "matig grof (O)",
  ZZGO: "zeer grof (O)",
  ZUGO: "uiterst grof (O)",
  ZFC: "fijne categorie (O)",
  ZMC: "midden categorie (O)",
  ZGC: "grove categorie (O)",
  WZF: "zeer fijn (W)",
  WF: "fijn (W)",
  WM: "midden (W)",
  WG: "grof (W)",
  WZG: "zeer grof (W)",
};

export const DINO_SAND_SPREAD: CodeTable = { SMA: "matige spreiding" };

export const DINO_SAND_VARIEGATION: CodeTable = {
  ZNB: "niet bont",
  ZMB: "matig bont",
  ZZB: "zeer bont",
  ZBG: "grijze korrels",
  ZBR: "roze korrels",
  ZBW: "witte korrels",
  ZBZ: "zwarte korrels",
  ZBO1: "geen bont materiaal",
  ZBO2: "spoor bont materiaal",
  ZBO3: "weinig bont materiaal",
  ZBO4: "veel bont materiaal",
  ZBO5: "zeer veel bont materiaal",
  ZBO6: "uiterst veel bont materiaal",
};

export const DINO_GRAVEL_MEDIANS: CodeTable = { GGR: "grof grind" };

export const DINO_GRAVEL_FRACTIONS = withQuantities(
  { FN: "fijn grind", MG: "matig grof grind", ZG: "zeer grof grind" },
  5,
);

export const DINO_GRAVEL_SHAPES: CodeTable = {
  GHO: "hoekig grind",
  GMA: "matig afgerond grind",
  GAF: "afgerond grind",
  GNB: "niet bont grind",
  GMB: "matig bont grind",
  GZB: "zeer bont grind",
};

export const DINO_GRAVEL_KINDS = withQuantities({
  BZA: "bontzandsteen",
  GRT: "graniet",
  GVU: "gerolde vuursteen",
  GZA: "glauconiethoudende zandsteen",
  HKW: "heldere kwarts",
  KLK: "kalksteen",
  KRN: "kristallijn",
  KWR: "kwartsiet",
  LST: "leisteen",
  LYD: "lydiet",
  MRG: "mergel",
  NGV: "niet gerolde vuursteen",
  OOL: "ooliet",
  POF: "porfier",
  RAD: "radiolariet",
  RKW: "rode kwarts",
  RVE: "rode veldspaat",
  RZA: "rode zandsteen",
  SHL: "schalie",
  VRK: "verkiezeling",
  VSP: "veldspaat",
  VUU: "vuursteen",
  WKW: "witte kwarts",
  WVS: "witte/grijze veldspaat",
  ZAN: "zandsteen",
});

export const DINO_PEAT_AMORPHOSITY: CodeTable = { AVX: "amorf" };

export const DINO_SAND_COMPACTION: CodeTable = { COM: "compact" };

export const DINO_PLANT_REMAINS: CodeTable = {
  PL0: "geen plantenresten",
  ...withQuantities({
    PL: "plantenresten",
    BLA: "bladresten",
    DOH: "dopheide",
    EIB: "eikenbladeren",
    EIH: "eikenhout",
    ELB: "elzenbladeren",
    ELH: "elzenhout",
    GAG: "gagel",
    GAL: "galigaan",
    HEI: "heide",
    HOU: "hout",
    HOR: "houtresten",
    HOF: "fijne houtresten",
    HOG: "grove houtresten",
    MEN: "Menyanthes",
    MOS: "mossen",
    PAS: "paardestaart",
    RIE: "riet",
    RIR: "rietresten",
    RIS: "rietstolonen",
    RIW: "rietwortels",
    VEM: "veenmos",
    VEP: "verspoelde plantenresten",
    WIB: "wilgenbladeren",
    WIH: "wilgenhout",
    WOG: "wollegras",
    WOS: "wortels",
    WOR: "wortelresten",
    ZEG: "zegge",
    CAL: "Calamites",
    CAR: "Carbonicula",
    COR: "Cordiatales",
    STG: "Stigmaria",
  }),
};

export const DINO_SHELLS = withQuantities({
  SCH: "schelpmateriaal",
  DOU: "doubletten",
  SLP: "sluitplaatjes",
  SRE: "schelpresten",
  SGR: "schelpgruis",
  SFR: "schelpfragmenten",
  HES: "hele schelpen",
  JUV: "juveniele schelpen",
  SLA: "schelpenlagen",
  SNS: "schelpennestjes",
  VOL: "volwassen schelpen",
  DIW: "dikwandige schelpen",
  DUW: "dunwandige schelpen",
  ONV: "onverweerde schelpen",
  MVE: "matig verweerde schelpen",
  SVE: "sterk verweerde schelpen",
  CERD: "Cerastoderma doubletten",
  MACD: "Macoma doubletten",
  MYTD: "Mytilus doubletten",
  SCPD: "Scrobicularia doubletten",
  DBT: "doublet",
  SCL: "schelpenlaag",
  SCN: "schelpennestje",
  ABR: "Abra sp.",
  ACC: "Acila cobboldiae",
  ANG: "Angulus sp.",
  ANP: "Angulus pygmaeus",
  ARI: "Arctica islandica",
  AST: "Astartidae",
  BAR: "Barnea sp.",
  BIR: "Bittium reticulatum",
  BTN: "Bithyniidae",
  CER: "Cerastoderma sp.",
  CHG: "Chamelea gallina striatula",
  COB: "Corbula gibba",
  COF: "Corbicula fluminalis",
  DOV: "Donax vittatus",
  ENS: "Ensis sp.",
  EUS: "Euspira sp.",
  GAS: "Gastropoda",
  GIB: "Gibbula sp.",
  GLY: "Glycymeris sp.",
  HNA: "Hinia sp.",
  HYD: "Hydrobiidae",
  LIT: "Littorina sp.",
  LUC: "Lucinella divaricata",
  MAC: "Macoma sp.",
  MAS: "mariene schelpen",
  MCC: "Mactra corallina",
  MYA: "Mya sp.",
  MYT: "Mytilus edulis",
  NUC: "Nucula sp.",
  OSE: "Ostrea edulis",
  PAL: "Palliolum sp.",
  PEC: "Pectinidae (geribd)",
  REO: "Retusa obtusa",
  SCP: "Scrobicularia plana",
  SEG: "Serripes groenlandicus",
  SPI: "Spisula sp.",
  THE: "Theodoxus sp.",
  TUR: "Turritella sp.",
  UNI: "Unionidae",
  VAL: "Valvata sp.",
  VIG: "Viviparus glacialis",
  VNR: "Venerupis sp.",
  YOA: "Yoldia sp.",
  YOL: "Yoldia lanceolata",
  ZOS: "zoetwater- en landschelpen",
});

export const DINO_MINERALS: CodeTable = {
  GL0: "geen glimmer",
  GL1: "spoor glimmer",
  GL2: "weinig glimmer",
  GL3: "veel glimmer",
  GLX: "glimmer",
  GCX: "glauconiet",
  DK0: "geen donkere korrels",
  ...withQuantities({ DK: "donkere korrels" }, 4),
};

/** Nieuwvormingen */
export const DINO_NEOFORMATIONS = withQuantities({
  COL: "concretielagen",
  CCR: "concreties",
  DPP: "doppleriet",
  FEB: "ijzercarbonaat",
  FEC: "ijzerconcreties",
  FEH: "ijzeroxide huidjes",
  FEL: "ijzerlagen",
  FFC: "fosfaatconcreties",
  MNC: "mangaanconcreties",
  ROV: "roestvlekken",
  VKZ: "verkiezeling",
  VIV: "vivianiet",
  ZAV: "zandverkittingen",
});

/** Clastic, biogenic and organic admixtures, and inclusions */
export const DINO_ADMIXTURES = withQuantities({
  KLB: "kleibrokjes",
  LEB: "leembrokjes",
  PKB: "potkleibrokjes",
  KEB: "keileembrokjes",
  GRL: "granuul",
  GKO: "grove korrels",
  BAL: "Balanus",
  BOT: "botresten",
  BRY: "Bryozoa",
  DIT: "Ditrupa",
  ECC: "Echinocardium cordatum",
  ECP: "Echinocyamus pusillus",
  LIN: "Lingula",
  OST: "Ostracoda",
  VIS: "visresten",
  ZEF: "zee-egelfragmenten",
  ZES: "zee-egelstekels",
  ZOT: "zoogdiertanden",
  BIT: "bitumen",
  DTR: "detritus",
  DTF: "fijne detritus",
  DTG: "grove detritus",
  GYB: "gyttja brokjes",
  HOK: "houtskool",
  LIG: "ligniet",
  ORM: "organisch materiaal",
  VEB: "veenbrokjes",
  BRB: "bruinkoolbrokjes",
  STB: "steenkoolbrokjes",
  SGS: "steenkoolgruis",
  INA: "insluitsels algemeen",
  IND: "insluitsels detritus",
  ING: "insluitsels grind",
  INK: "insluitsels klei",
  INL: "insluitsels leem",
  INS: "insluitsels stenen",
  INV: "insluitsels veen",
  INZ: "insluitsels zand",
});

/** Including archaeological finds */
export const DINO_ANTHROPOGENIC_ADMIXTURES = withQuantities({
  BST: "baksteen",
  PUR: "puinresten",
  SIN: "sintels",
  STO: "stortsteen",
  VUI: "vuilnis",
  AWF: "aardewerkfragmenten",
  VUF: "vuursteenfragmenten",
  AWX: "aardewerk",
  AWG: "gedraaid aardewerk",
  AWH: "handgevormd aardewerk",
  GLS: "glas",
  HKB: "brokken houtskool",
  HKF: "fijn verdeelde houtskool",
  FOV: "fosfaatvlekken",
  KST: "kooksteen",
  MSL: "metaalslak",
  MXX: "metaal",
  OXBO: "onverbrand bot",
  OXBV: "verbrand bot",
  SGK: "gebroken kwarts",
  LHU: "huttenleem",
  VKL: "verbrande klei",
  SVU: "vuursteen",
  SXX: "natuursteen",
});

export const DINO_LAYERING: CodeTable = {
  AFS: "afschuiving",
  ASY: "asymmetrische ribbels",
  AZI: "azimuth meting",
  CSU: "clast supported",
  GBG: "bimodale grootschalige scheve gelaagdheid",
  GBK: "bimodale kleinschalige scheve gelaagdheid",
  ZLK: "kronkelige zandlagen",
};

export const DINO_LAYER_BOUNDARIES: CodeTable = {
  BSE: "basis scherp",
  BGE: "basis geleidelijk",
  BDI: "basis diffuus",
};

export const DINO_TRENDS: CodeTable = {
  BAA: "aan de basis amorf",
  BAG: "aan de basis grof",
  BAGR: "aan de basis grindig",
  BAH: "aan de basis humeus",
  BAK: "aan de basis kleiig",
  BAS: "aan de basis siltig",
  BAZ: "aan de basis zandig",
  TOA: "aan de top amorf",
  TOG: "aan de top grof",
  TOH: "aan de top humeus",
  TOK: "aan de top kleiig",
  TOZ: "aan de top zandig",
  FUA: "naar boven toe fijner",
  CUA: "naar boven toe grover",
};

/** Bodemhorizonten and bodemkundige interpretaties */
export const DINO_PEDOLOGY: CodeTable = {
  BHO: "O-horizont",
  BHA: "A-horizont",
  BHE: "E-horizont",
  BHB: "B-horizont",
  BHC: "C-horizont",
  BHR: "R-horizont",
  BHAE: "AE-horizont",
  BHAB: "AB-horizont",
  BHAC: "AC-horizont",
  BHEB: "EB-horizont",
  BHBC: "BC-horizont",
  ALG: "A-laag",
  BLG: "B-laag",
  CLG: "C-laag",
  BOD: "bodem",
  BOV: "bouwvoor",
  CUR: "cultuurlaag",
  ESG: "esgrond",
  GLE: "gley-horizont",
  HIN: "humusinspoeling",
  KAT: "katteklei",
  KBR: "brokkelig",
  LOO: "loodzand",
  MOE: "moedermateriaal",
  OMG: "omgewerkte grond",
  OPG: "opgebrachte grond",
  OXR: "oxidatie-reductiegrens",
  POD: "podsol",
  POH: "haarpodsol",
  POM: "moderpodsol",
  POV: "veldpodsol",
  RYP: "gerijpt",
  SLO: "slootvulling",
  TRE: "betredingshorizont",
  TRP: "terpaarde",
  UIT: "uitspoelingshorizont",
  VEN: "vegetatieniveau",
  VNG: "gelaagd vegetatieniveau",
  VRG: "vergraven",
};

export const DINO_GEOLOGICAL_INTERPRETATIONS: CodeTable = {
  BWK: "brakwaterklei",
  CAN: "channelkool",
  ERB: "erosieve basis",
  EUV: "eutroof veen",
  GEM: "monster niet gezien",
  GLG: "glaciaal grind",
  GLI: "gliede",
  IZD: "ingestoven zand",
  KBA: "keileembandjes",
  KEZ: "keizand",
  KLE: "kleefaarde",
  LAG: "lag deposit",
  MEV: "mesotroof veen",
  NAV: "naval",
  OGR: "oostelijk grind",
  OLV: "oligotroof veen",
  OPL: "oplichtingslaag",
  OVV: "overgangsveen",
  PBA: "potkleibandjes",
  SCZ: "scherp zand",
  SHR: "schram",
  TUF: "tufkrijt",
  WIK: "windkanters",
  ZGR: "zuidelijk grind",
};
