/**
 * Gap-fill sweep table (owner-approved rollout, Aug 10, 2026).
 *
 * Per country:
 *   qid     — Wikidata item for the country (citizenship/origin checks)
 *   name    — display name used in reports and logs
 *   mbArea  — MusicBrainz's EXACT country-area name, live-verified
 *             Aug 10, 2026 (the dedup area walk compares names, so a
 *             "Burma"-vs-"Myanmar" mismatch would silently weaken it)
 *   discogs — Discogs country string(s), probe-verified Aug 10, 2026;
 *             multi-string countries sweep each and merge by release id
 *   noFallback — display-string fallback DISABLED: the country string
 *             is a token of another Discogs country, so a release whose
 *             detail fetch failed cannot be attributed on the record;
 *             it is skipped and counted instead (rule on the record)
 *   historicalUntil — (owner go, Dec 4, 2026) the last year a historical
 *             string was the country's name. A release filed under it
 *             but dated later is a filing error (a 1996 Mozart CD under
 *             "Dahomey") and is skipped by the record guard; undated
 *             releases stand.
 *   plantSlices — (owner go, Sep 7, 2026) CANDIDATE POOLS carved out of
 *             a multi-state country string by the record's own pressing
 *             plant ("USSR" pressed at the Tashkent plant). A plant is
 *             manufacture, not presence: it never places an artist by
 *             itself. Origin is decided exactly as for any candidate —
 *             this country's Wikidata pass (Discogs-id crosswalk, then
 *             exact name) and the MusicBrainz dedup — and a slice-only
 *             candidate with no origin evidence is counted in the
 *             report and NEVER shipped. Shipped entries carry the
 *             pressing as `pressedAs` provenance ("USSR · Tashkent").
 *             {country, label, pressedBy: [company-name prefixes]}
 *
 * Batches (each runs only on its own explicit go):
 *   smoke: BT TL AF
 *   A:     remaining Tier A · B1: SE/S Asia · B2: Africa
 *   B3:    Caribbean/Central America · B4: MENA + Europe/ex-USSR
 *   C:     VN GH ZM CD TT (owner opt-in, after B4)
 */
/**
 * The Tashkent plant pressed Melodiya's Central Asian repertoire —
 * ~10,000 "USSR" releases name it (Sep 1 2026 dump: 8,628 under the
 * full name, 1,242 via its print shop, 135 short form). No Minsk plant
 * ever existed, so Belarus has no equivalent; Riga serves Latvia.
 */
const TASHKENT = {
  country: 'USSR',
  label: 'Tashkent plant',
  pressedBy: ['Ташкентский Завод', 'Типография Ташкентского Завода'],
}

export const COUNTRIES = {
  // ------------------------------------------------- pilot (complete)
  LA: { qid: 'Q819', name: 'Laos', mbArea: 'Laos', discogs: ['Laos'] },
  PY: { qid: 'Q733', name: 'Paraguay', mbArea: 'Paraguay', discogs: ['Paraguay'] },

  // ------------------------------------------------------------ Tier A
  TD: { qid: 'Q657', name: 'Chad', mbArea: 'Chad', discogs: ['Chad'] },
  GQ: { qid: 'Q983', name: 'Equatorial Guinea', mbArea: 'Equatorial Guinea', discogs: ['Equatorial Guinea'] },
  SB: { qid: 'Q685', name: 'Solomon Islands', mbArea: 'Solomon Islands', discogs: ['Solomon Islands'] },
  DJ: { qid: 'Q977', name: 'Djibouti', mbArea: 'Djibouti', discogs: ['Djibouti'] },
  VU: { qid: 'Q686', name: 'Vanuatu', mbArea: 'Vanuatu', discogs: ['Vanuatu'] },
  SZ: { qid: 'Q1050', name: 'Eswatini', mbArea: 'Eswatini', discogs: ['Swaziland'] },
  MR: { qid: 'Q1025', name: 'Mauritania', mbArea: 'Mauritania', discogs: ['Mauritania'] },
  RW: { qid: 'Q1037', name: 'Rwanda', mbArea: 'Rwanda', discogs: ['Rwanda'] },
  TJ: { qid: 'Q863', name: 'Tajikistan', mbArea: 'Tajikistan', discogs: ['Tajikistan'], plantSlices: [TASHKENT] },
  GW: { qid: 'Q1007', name: 'Guinea-Bissau', mbArea: 'Guinea-Bissau', discogs: ['Guinea-Bissau'] },
  LS: { qid: 'Q1013', name: 'Lesotho', mbArea: 'Lesotho', discogs: ['Lesotho'] },
  OM: { qid: 'Q842', name: 'Oman', mbArea: 'Oman', discogs: ['Oman'] },
  MW: { qid: 'Q1020', name: 'Malawi', mbArea: 'Malawi', discogs: ['Malawi'] },
  NE: { qid: 'Q1032', name: 'Niger', mbArea: 'Niger', discogs: ['Niger'] },
  // Discogs records carry the formal "Gambia, The" (search tokenizes to
  // "Gambia") — found by the record guard rejecting all 41, Aug 10 run.
  GM: { qid: 'Q1005', name: 'Gambia', mbArea: 'Gambia', discogs: ['Gambia, The', 'Gambia'] },
  BT: { qid: 'Q917', name: 'Bhutan', mbArea: 'Bhutan', discogs: ['Bhutan'] },
  SO: { qid: 'Q1045', name: 'Somalia', mbArea: 'Somalia', discogs: ['Somalia'] },
  LR: { qid: 'Q1014', name: 'Liberia', mbArea: 'Liberia', discogs: ['Liberia'] },
  BW: { qid: 'Q963', name: 'Botswana', mbArea: 'Botswana', discogs: ['Botswana'] },
  CF: { qid: 'Q929', name: 'Central African Republic', mbArea: 'Central African Republic', discogs: ['Central African Republic'] },
  QA: { qid: 'Q846', name: 'Qatar', mbArea: 'Qatar', discogs: ['Qatar'] },
  BN: { qid: 'Q921', name: 'Brunei', mbArea: 'Brunei', discogs: ['Brunei'] },
  TM: { qid: 'Q874', name: 'Turkmenistan', mbArea: 'Turkmenistan', discogs: ['Turkmenistan'], plantSlices: [TASHKENT] },
  KG: { qid: 'Q813', name: 'Kyrgyzstan', mbArea: 'Kyrgyzstan', discogs: ['Kyrgyzstan'], plantSlices: [TASHKENT] },
  SL: { qid: 'Q1044', name: 'Sierra Leone', mbArea: 'Sierra Leone', discogs: ['Sierra Leone'] },
  // "Upper Volta" (137 releases) is the pre-1984 name — same historical-
  // entity treatment as South Vietnam/Zaire (owner go, Dec 4 2026: found
  // when Amadou Balaké's 14 Upper Volta releases never counted for BF).
  BF: {
    qid: 'Q965', name: 'Burkina Faso', mbArea: 'Burkina Faso',
    discogs: ['Burkina Faso', 'Upper Volta'],
    historical: ['Upper Volta'],
    historicalUntil: { 'Upper Volta': 1984 },
  },
  NA: { qid: 'Q1030', name: 'Namibia', mbArea: 'Namibia', discogs: ['Namibia'] },
  ER: { qid: 'Q986', name: 'Eritrea', mbArea: 'Eritrea', discogs: ['Eritrea'] },
  TL: { qid: 'Q574', name: 'Timor-Leste', mbArea: 'Timor-Leste', discogs: ['East Timor'] },
  PG: { qid: 'Q691', name: 'Papua New Guinea', mbArea: 'Papua New Guinea', discogs: ['Papua New Guinea'] },
  YE: { qid: 'Q805', name: 'Yemen', mbArea: 'Yemen', discogs: ['Yemen'] },
  TG: { qid: 'Q945', name: 'Togo', mbArea: 'Togo', discogs: ['Togo'] },
  AF: { qid: 'Q889', name: 'Afghanistan', mbArea: 'Afghanistan', discogs: ['Afghanistan'] },
  GA: { qid: 'Q1000', name: 'Gabon', mbArea: 'Gabon', discogs: ['Gabon'] },
  FJ: { qid: 'Q712', name: 'Fiji', mbArea: 'Fiji', discogs: ['Fiji'] },

  // ------------------------------------------------------------ Tier B
  BZ: { qid: 'Q242', name: 'Belize', mbArea: 'Belize', discogs: ['Belize'] },
  PS: { qid: 'Q219060', name: 'Palestine', mbArea: 'Palestine', discogs: ['Palestine'] },
  JO: { qid: 'Q810', name: 'Jordan', mbArea: 'Jordan', discogs: ['Jordan'] },
  GY: { qid: 'Q734', name: 'Guyana', mbArea: 'Guyana', discogs: ['Guyana'] },
  TZ: { qid: 'Q924', name: 'Tanzania', mbArea: 'Tanzania', discogs: ['Tanzania'] },
  LY: { qid: 'Q1016', name: 'Libya', mbArea: 'Libya', discogs: ['Libya'] },
  IQ: { qid: 'Q796', name: 'Iraq', mbArea: 'Iraq', discogs: ['Iraq'] },
  BD: { qid: 'Q902', name: 'Bangladesh', mbArea: 'Bangladesh', discogs: ['Bangladesh'] },
  KP: { qid: 'Q423', name: 'North Korea', mbArea: 'North Korea', discogs: ['North Korea'] },
  GL: { qid: 'Q223', name: 'Greenland', mbArea: 'Greenland', discogs: ['Greenland'] },
  XK: { qid: 'Q1246', name: 'Kosovo', mbArea: 'Kosovo', discogs: ['Kosovo'] },
  NP: { qid: 'Q837', name: 'Nepal', mbArea: 'Nepal', discogs: ['Nepal'] },
  MN: { qid: 'Q711', name: 'Mongolia', mbArea: 'Mongolia', discogs: ['Mongolia'] },
  MM: { qid: 'Q836', name: 'Myanmar', mbArea: 'Myanmar', discogs: ['Burma'] },
  UG: { qid: 'Q1036', name: 'Uganda', mbArea: 'Uganda', discogs: ['Uganda'] },
  KH: { qid: 'Q424', name: 'Cambodia', mbArea: 'Cambodia', discogs: ['Cambodia'] },
  ML: { qid: 'Q912', name: 'Mali', mbArea: 'Mali', discogs: ['Mali'] },
  GN: { qid: 'Q1006', name: 'Guinea', mbArea: 'Guinea', discogs: ['Guinea'], noFallback: true },
  SD: { qid: 'Q1049', name: 'Sudan', mbArea: 'Sudan', discogs: ['Sudan'], noFallback: true },
  // "Dahomey" (495 releases) is the pre-1975 name — same historical-
  // entity treatment (owner go, Dec 4 2026: Achille Johnny was held as a
  // foreign catalogue because his four Dahomey singles never counted).
  BJ: {
    qid: 'Q962', name: 'Benin', mbArea: 'Benin',
    discogs: ['Benin', 'Dahomey'],
    historical: ['Dahomey'],
    historicalUntil: { Dahomey: 1975 },
  },
  HN: { qid: 'Q783', name: 'Honduras', mbArea: 'Honduras', discogs: ['Honduras'] },
  KW: { qid: 'Q817', name: 'Kuwait', mbArea: 'Kuwait', discogs: ['Kuwait'] },
  AM: { qid: 'Q399', name: 'Armenia', mbArea: 'Armenia', discogs: ['Armenia'] },
  CM: { qid: 'Q1009', name: 'Cameroon', mbArea: 'Cameroon', discogs: ['Cameroon'] },
  // Discogs records carry the formal "Bahamas, The" (Gambia-class trap,
  // caught by record-level spot-check Aug 11 before the B3 sweep).
  BS: { qid: 'Q778', name: 'Bahamas', mbArea: 'Bahamas', discogs: ['Bahamas, The', 'Bahamas'] },
  SR: { qid: 'Q730', name: 'Suriname', mbArea: 'Suriname', discogs: ['Suriname'] },
  HT: { qid: 'Q790', name: 'Haiti', mbArea: 'Haiti', discogs: ['Haiti'] },
  UZ: { qid: 'Q265', name: 'Uzbekistan', mbArea: 'Uzbekistan', discogs: ['Uzbekistan'], plantSlices: [TASHKENT] },
  // Kazakhstan (proposed Sep 7, 2026, AWAITING OWNER GO for its first
  // run): MB 911 releases 1900–2005 (below the LA/PY bar), 512 MB
  // artists, 1,704 Discogs releases under its own string, 211 Wikidata
  // musicians — and 207 profile-claimed Kazakh artists on Tashkent
  // pressings. Entry present so the go is one command.
  KZ: { qid: 'Q232', name: 'Kazakhstan', mbArea: 'Kazakhstan', discogs: ['Kazakhstan'], plantSlices: [TASHKENT] },
  LK: { qid: 'Q854', name: 'Sri Lanka', mbArea: 'Sri Lanka', discogs: ['Sri Lanka'] },
  AL: { qid: 'Q222', name: 'Albania', mbArea: 'Albania', discogs: ['Albania'] },
  // Discogs records carry the formal "Moldova, Republic of" (Gambia-class
  // trap — found by the record guard rejecting all 895, Aug 14 B4 run).
  MD: { qid: 'Q217', name: 'Moldova', mbArea: 'Moldova', discogs: ['Moldova, Republic of', 'Moldova'] },
  SN: { qid: 'Q1041', name: 'Senegal', mbArea: 'Senegal', discogs: ['Senegal'] },
  ET: { qid: 'Q115', name: 'Ethiopia', mbArea: 'Ethiopia', discogs: ['Ethiopia'] },
  NI: { qid: 'Q811', name: 'Nicaragua', mbArea: 'Nicaragua', discogs: ['Nicaragua'] },

  // ------------------------------------- Tier C (owner opt-in, Aug 10)
  // "South Vietnam" owner-approved Aug 16 as a historical entity
  // (Belgian Congo/Rhodesia principle) — the pre-1975 Saigon pressing
  // industry IS the Vietnamese vintage archive; found by the record
  // guard rejecting 955 records inside the country=Vietnam search.
  VN: {
    qid: 'Q881', name: 'Vietnam', mbArea: 'Vietnam',
    discogs: ['Vietnam', 'South Vietnam'],
    // historical: the REGISTRY of owner-approved historical-entity
    // strings (each approved explicitly, per standing convention).
    // Ingest records them as `pressedAs` on the artist entry so the
    // provenance the sweep knew is never thrown away again (owner
    // fix-forward, Aug 26 2026 — the 948 Saigon entries went in
    // unmarked; recoverable from cached credits on request).
    historical: ['South Vietnam'],
  },
  GH: { qid: 'Q117', name: 'Ghana', mbArea: 'Ghana', discogs: ['Ghana'] },
  ZM: { qid: 'Q953', name: 'Zambia', mbArea: 'Zambia', discogs: ['Zambia'] },
  // "Belgian Congo" (290 releases, found Aug 11 via the CG spot-check)
  // is the colonial-era predecessor holding the vintage rumba pressings
  // — same historical-entity treatment as Rhodesia→ZW. Flagged in the
  // Batch A report; the C batch still needs its own go before this runs.
  CD: {
    qid: 'Q974',
    name: 'DR Congo',
    mbArea: 'Democratic Republic of the Congo',
    discogs: ['Zaire', 'Congo, Democratic Republic of the', 'Belgian Congo'],
    historical: ['Zaire', 'Belgian Congo'],
    noFallback: true,
  },
  TT: { qid: 'Q754', name: 'Trinidad & Tobago', mbArea: 'Trinidad and Tobago', discogs: ['Trinidad & Tobago'] },
}

/**
 * True when a release is filed under one of the country's historical
 * names but dated after that name ended (see historicalUntil).
 */
export function filedAfterNameEnded(config, recordCountry, year) {
  const lastYear = config.historicalUntil?.[recordCountry]
  return Boolean(lastYear && year && year > lastYear)
}
