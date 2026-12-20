import { DEFAULT_JOB_CATEGORIES } from "../jobs/categories";
import { dublinDate } from "../scrapers/dates";
import type { Discipline, NewOpportunity, NewSource, SourceKind } from "./schema";

type SeedSource = {
  id: string;
  name: string;
  kind: SourceKind;
  url: string;
  disciplines: Discipline[];
  country?: string;
  description: string;
  adapterKey?: string;
  listUrl?: string;
};

/**
 * Starter directory of Irish funding, publication and residency sources.
 *
 * `adapterKey` is only set where a deterministic scraper exists (or is being
 * written). Everything else stays manual for now — better an honest "not
 * automated yet" than a silent failure.
 */
export const SEED_SOURCES: SeedSource[] = [
  {
    id: "arts-council-ie",
    name: "Arts Council of Ireland / An Chomhairle Ealaíon",
    kind: "funder",
    url: "https://www.artscouncil.ie/funding/",
    disciplines: ["film", "literature", "theatre", "visual", "music", "multidisciplinary"],
    description:
      "Bursaries, Project Awards and the Festivals Investment Scheme. Deadlines published on the funding page, applications via Online Services.",
    adapterKey: "arts_council",
    listUrl: "https://www.artscouncil.ie/funding/",
  },
  {
    id: "screen-ireland",
    name: "Fís Éireann / Screen Ireland",
    kind: "funder",
    url: "https://www.screenireland.ie/funding",
    disciplines: ["film", "tv", "documentary", "animation"],
    description:
      "Development, production, short film (Focus Shorts, Frameworks) and company supports. Note: tax clearance certificate required; awards are repayable loans.",
    adapterKey: "screen_ireland",
    listUrl: "https://www.screenireland.ie/funding",
  },
  {
    id: "creative-europe-desk-ie",
    name: "Creative Europe Desk Ireland",
    kind: "funder",
    url: "https://www.creativeeuropeireland.eu/",
    disciplines: ["film", "literature", "multidisciplinary"],
    description:
      "EU Culture and MEDIA strands: cooperation projects, platforms, literary translation and development funding.",
  },
  {
    id: "culture-ireland",
    name: "Culture Ireland",
    kind: "funder",
    url: "https://www.cultureireland.ie/",
    disciplines: ["film", "literature", "theatre", "music", "multidisciplinary"],
    description:
      "Grants to bring Irish work abroad: touring, festival invitations and international showcases.",
  },
  {
    id: "arts-council-ni",
    name: "Arts Council of Northern Ireland",
    kind: "funder",
    url: "https://artscouncil-ni.org/funding",
    disciplines: ["film", "literature", "theatre", "visual", "multidisciplinary"],
    country: "GB",
    description:
      "Individual Awards and project funding for artists in the North — relevant for cross-border and all-island projects.",
  },
  {
    id: "coimisiun-na-mean",
    name: "Coimisiún na Meán — Sound & Vision",
    kind: "funder",
    url: "https://www.cnam.ie/general-public/media-development/support-funding/sound-vision/",
    disciplines: ["radio", "tv", "documentary", "animation"],
    description:
      "Sound & Vision funds radio and TV programmes on Irish culture, history, language and diversity, made by independent producers and broadcasters for national, local and community stations. Several rounds a year; apply through cnamonline.ie.",
  },
  {
    id: "ifi",
    name: "Irish Film Institute",
    kind: "funder",
    url: "https://www.ifi.ie/",
    disciplines: ["film", "documentary"],
    description: "IFI programmes, archive access and occasional production/curatorial supports.",
  },
  {
    id: "literature-ireland",
    name: "Literature Ireland",
    kind: "funder",
    url: "https://www.literatureireland.com/",
    disciplines: ["literature", "poetry", "fiction"],
    description: "Translation and international promotion supports for Irish literature.",
  },
  {
    id: "poetry-ireland",
    name: "Poetry Ireland",
    kind: "funder",
    url: "https://www.poetryireland.ie/",
    disciplines: ["poetry"],
    description:
      "Poetry Ireland's own awards plus the Irish Poetry Reading Archive; publishes submission calls.",
  },
  {
    id: "words-ireland",
    name: "Words Ireland",
    kind: "funder",
    url: "https://www.wordsireland.ie/",
    disciplines: ["literature", "poetry", "fiction"],
    description:
      "Information hub for writers in Ireland — funding notices, submission calls and professional development.",
  },
  {
    id: "stinging-fly",
    name: "The Stinging Fly",
    kind: "publisher",
    url: "https://stingingfly.org/",
    disciplines: ["literature", "poetry", "fiction"],
    description: "Ireland's leading literary magazine — submission windows usually twice yearly.",
  },
  {
    id: "doire-press",
    name: "Doire Press",
    kind: "publisher",
    url: "https://doirepress.com/",
    disciplines: ["poetry", "fiction"],
    description: "Galway-based independent press; open reading periods for poetry and short fiction.",
  },
  {
    id: "salmon-poetry",
    name: "Salmon Poetry",
    kind: "publisher",
    url: "https://www.salmonpoetry.com/",
    disciplines: ["poetry"],
    description: "Long-running Irish poetry publisher based in Co. Clare.",
  },
  {
    id: "tramp-press",
    name: "Tramp Press",
    kind: "publisher",
    url: "https://tramppress.com/",
    disciplines: ["fiction", "nonfiction"],
    description: "Dublin independent publisher of literary fiction and non-fiction.",
  },
  {
    id: "new-island",
    name: "New Island Books",
    kind: "publisher",
    url: "https://www.newisland.ie/",
    disciplines: ["fiction", "nonfiction", "literature"],
    description: "Irish trade publisher — fiction, non-fiction and poetry.",
  },
  {
    id: "the-moth",
    name: "The Moth Magazine",
    kind: "publisher",
    url: "https://themothmagazine.com/",
    disciplines: ["poetry", "fiction"],
    description: "Irish literary magazine with the Moth Poetry Prize and short story prize.",
  },
  {
    id: "banshee",
    name: "Banshee",
    kind: "publisher",
    url: "https://bansheelit.com/",
    disciplines: ["literature", "fiction", "poetry"],
    description: "Irish literary journal publishing new writing; periodic open calls.",
  },
  {
    id: "fish-publishing",
    name: "Fish Publishing",
    kind: "publisher",
    url: "https://www.fishpublishing.com/",
    disciplines: ["fiction", "nonfiction", "poetry"],
    description:
      "West Cork literary competition — short story, flash fiction, poetry and memoir prizes.",
  },
  {
    id: "granta",
    name: "Granta",
    kind: "publisher",
    url: "https://granta.com/submissions/",
    disciplines: ["literature", "fiction", "nonfiction"],
    country: "GB",
    description: "International literary magazine; submission windows announced periodically.",
  },
  {
    id: "tyrone-guthrie",
    name: "Tyrone Guthrie Centre, Annaghmakerrig",
    kind: "residency",
    url: "https://www.tyroneguthrie.ie/",
    disciplines: ["literature", "film", "visual", "music", "multidisciplinary"],
    description:
      "Residential artists' retreat in Co. Monaghan — bursaries available through the Arts Council.",
  },
  {
    id: "centre-culturel-irlandais",
    name: "Centre Culturel Irlandais, Paris",
    kind: "residency",
    url: "https://www.centreculturelirlandais.com/",
    disciplines: ["literature", "film", "visual", "multidisciplinary"],
    country: "FR",
    description: "Residencies for Irish artists in Paris; annual call for applications.",
  },
  {
    id: "imma",
    name: "Irish Museum of Modern Art",
    kind: "residency",
    url: "https://imma.ie/",
    disciplines: ["visual", "multidisciplinary"],
    description: "IMMA residencies and studio programmes at the Royal Hospital Kilmainham.",
  },
  {
    id: "fire-station-studios",
    name: "Fire Station Artists' Studios",
    kind: "residency",
    url: "https://www.fire-station.org/",
    disciplines: ["visual", "multidisciplinary"],
    description: "Dublin studio residencies and awards for artists.",
  },
  {
    id: "galway-film-fleadh",
    name: "Galway Film Fleadh",
    kind: "festival",
    url: "https://www.galwayfilmfleadh.com/",
    disciplines: ["film", "documentary", "animation"],
    description:
      "June festival with the Film Fair and pitching opportunities — key market for new Irish features.",
  },
  {
    id: "docs-ireland",
    name: "Docs Ireland",
    kind: "festival",
    url: "https://www.docsireland.ie/",
    disciplines: ["documentary"],
    description: "Belfast documentary festival with industry days and pitching forums.",
  },
  {
    id: "cork-film-festival",
    name: "Cork International Film Festival",
    kind: "festival",
    url: "https://www.corkfilmfest.org/",
    disciplines: ["film", "documentary"],
    description: "November festival — short film and documentary submission windows.",
  },
  {
    id: "dublin-film-festival",
    name: "Dublin International Film Festival",
    kind: "festival",
    url: "https://www.diff.ie/",
    disciplines: ["film", "documentary"],
    description: "February festival; submissions open in the preceding autumn.",
  },
  {
    id: "screen-producers-ireland",
    name: "Screen Producers Ireland",
    kind: "market",
    url: "https://www.screenproducersireland.com/",
    disciplines: ["film", "tv", "documentary", "animation"],
    description: "Industry body — news on funds, markets and policy affecting Irish producers.",
  },

  /* Regional / county council film schemes.
     Details come from a supplied list and are marked unverified: these cycles move
     and several 2026 windows have already closed. */
  {
    id: "kildare-arts",
    name: "Kildare County Council — Arts Service",
    kind: "funder",
    url: "https://kildarecoco.ie/ArtsService/GrantsandFundingOpportunities/ShortGrassFilmBursaryandCommissions/",
    disciplines: ["film", "multidisciplinary"],
    description:
      "Short Grass Film Bursary (around €14,000 plus a development bursary). Part of the annual Kildare arts call, usually mid-January. Dates unverified.",
  },
  {
    id: "wicklow-arts",
    name: "Wicklow County Council — Arts Office",
    kind: "funder",
    url: "https://wicklowcountycouncil.submittable.com/submit",
    disciplines: ["film"],
    description:
      "Wicklow Short Film Award, up to €15,000 for two films shot in the county; established track record expected. 2026 closed 5 February. Dates unverified.",
  },
  {
    id: "laois-arts",
    name: "Laois County Council — Arts Office",
    kind: "funder",
    url: "https://laois.ie/arts-and-culture/grants-awards-supports/grants-awards-supports",
    disciplines: ["film", "multidisciplinary"],
    description:
      "Laois Short Film Award, around €10,000. 2026 closed 27 February. Dates unverified.",
  },
  {
    id: "offaly-arts",
    name: "Offaly County Council — Film Offaly",
    kind: "funder",
    url: "https://www.offaly.ie/",
    disciplines: ["film"],
    description:
      "Film Offaly Short Film Award, around €12,000, live-action fiction filmed entirely in Offaly with a Midlands team. Cycle runs mid-March. Contact filmoffaly@offalycoco.ie. Dates unverified.",
  },
  {
    id: "creative-heartlands",
    name: "Creative Heartlands (Sligo, Leitrim, Roscommon)",
    kind: "funder",
    url: "https://www.sligo.ie/",
    disciplines: ["film", "multidisciplinary"],
    description:
      "Creative Heartlands Short Film Bursary, around €6,000, across the three counties. 2026 closed 23 March. Dates unverified; check each council's arts page.",
  },
  {
    id: "engine-shorts",
    name: "ENGINE Shorts (Limerick, Clare, Tipperary)",
    kind: "funder",
    url: "https://www.limerick.ie/",
    disciplines: ["film"],
    description:
      "ENGINE Shorts, up to €12,500, a regional short-film scheme across Limerick, Clare and Tipperary. 2026 deadline 10 April. Dates unverified.",
  },
  {
    id: "deasceal",
    name: "Deascéal Short Film Scheme (Cork, Kerry, Waterford)",
    kind: "funder",
    url: "https://www.corkcoco.ie/",
    description:
      "Deascéal, €14,000 for four shorts — Cork City, Cork County, Kerry and Waterford. Launched in 2026 with awards announced in September. Dates unverified.",
    disciplines: ["film"],
  },
  {
    id: "dlr-arts",
    name: "Dún Laoghaire–Rathdown — Arts Service",
    kind: "funder",
    url: "https://www.dlrcoco.ie/",
    disciplines: ["film"],
    description:
      "DLR First Frames, €15,000 ×2 for emerging filmmakers developing films based in Dún Laoghaire–Rathdown. 2026 closed 20 July. Dates unverified.",
  },
  {
    id: "south-dublin-arts",
    name: "South Dublin County Council — Arts Office",
    kind: "funder",
    url: "https://www.sdcc.ie/",
    disciplines: ["film", "multidisciplinary"],
    description:
      "Creative Ireland South Dublin Film Award, around €10,000. 2026 deadline 25 September. Dates unverified.",
  },
  {
    id: "clones-film-festival",
    name: "Clones Film Festival",
    kind: "festival",
    url: "https://www.clonesfilmfestival.com/",
    disciplines: ["film"],
    description:
      "Clones Film Festival Commission, around €7,000, shot in Clones, Co. Monaghan; festival runs the October bank holiday. 2026 call closed 21 June. Dates unverified.",
  },
  {
    id: "tg4",
    name: "TG4 — Tús & Céim Eile",
    kind: "funder",
    url: "https://www.tg4.ie/",
    disciplines: ["film", "documentary"],
    description:
      "Irish-language shorts: Tús around €30,000 (maximum 12 minutes) and Céim Eile around €100,000 (up to 30 minutes). Dates unverified.",
  },
  {
    id: "wexford-arts",
    name: "Wexford County Council — Screen Wexford",
    kind: "funder",
    url: "https://www.wexford.ie/",
    disciplines: ["film"],
    description:
      "Screen Wexford — New Voices, €10,000 ×2 for emerging Wexford filmmakers (€7,000 cash plus €3,000 equipment per film). Dates unverified.",
  },
  {
    id: "national-talent-academies",
    name: "National Talent Academies",
    kind: "funder",
    url: "https://nationaltalentacademies.ie/",
    disciplines: ["film", "animation"],
    description:
      "First Credit (around €8,000) for a first professional writing, directing or producing credit; Short Film Fund (around €15,000) for those moving into writing or directing. Live action and animation pathways. 2026 deadline 6 March. Dates unverified.",
  },
  {
    id: "ardan-rte",
    name: "Ardán / RTÉ Short Film Commission",
    kind: "funder",
    url: "https://www.ardan.ie/",
    disciplines: ["film"],
    description:
      "Nationally accessible short-film commission with RTÉ. 2026 deadline 21 January. Dates unverified.",
  },
  {
    id: "film-mayo",
    name: "Mayo County Council — Film Mayo",
    kind: "funder",
    url: "https://www.mayo.ie/",
    disciplines: ["film"],
    description:
      "Film Mayo Bursary, around €15,000 for an original film by a Mayo-based filmmaker or team; inaugural award in 2026, so its future is not guaranteed. Dates unverified.",
  },
  {
    id: "galway-film-centre",
    name: "Galway Film Centre",
    kind: "funder",
    url: "https://www.galwayfilmcentre.ie/",
    disciplines: ["film", "documentary"],
    description:
      "Ceantar Scannán documentary bursary (around €3,000) and the Galway Film Fair Short Film Exchange development bursary. Dates unverified.",
  },

  /* Radio and audio ------------------------------------------------ */
  {
    id: "hearsay-festival",
    name: "HearSay International Audio Arts Festival",
    kind: "festival",
    url: "https://hearsayfestival.ie/",
    disciplines: ["radio"],
    description:
      "Audio arts festival in Kilfinane, Co. Limerick, with the HearSay Audio Prize. A creative residency is planned for May 2027; the next festival is May 2028.",
  },
  {
    id: "whickers-podcast-pitch",
    name: "The Whickers — Podcast Pitch",
    kind: "funder",
    url: "https://www.whickerawards.com/apply/the-podcast-pitch/",
    disciplines: ["radio", "documentary"],
    country: "GB",
    description:
      "Yearly pitch for documentary podcasts with Sheffield DocFest: a £15,000 production award and a £5,000 development award.",
  },
  {
    id: "filmstiftung-nrw-audio",
    name: "Film- und Medienstiftung NRW — Audioförderung",
    kind: "funder",
    url: "https://www.filmstiftung.de/foerderung/audio/h%C3%B6rspiel-und-podcast",
    disciplines: ["radio"],
    country: "DE",
    description:
      "Grants for audio drama, series, podcasts and documentary: up to €5,000 concept, €7,500 script, €20,000 production. Applicants need to be based in North Rhine-Westphalia or have a business premises in Germany. Three deadlines a year.",
  },
  {
    id: "swr-karl-sczuka",
    name: "SWR — Karl-Sczuka-Preis (radio art)",
    kind: "festival",
    url: "https://www.swr.de/swrkultur/hoerspiel/karl-sczuka-preis/index.html",
    disciplines: ["radio", "music"],
    country: "DE",
    description:
      "Yearly prize for radio art, works that use musical material and structure in acoustic play forms, with a research stipend. The 2026 call closed on 23 May; dates for 2027 not checked.",
  },

  /* Fine art: Ireland ---------------------------------------------- */
  {
    id: "golden-fleece",
    name: "Golden Fleece Award",
    kind: "funder",
    url: "https://www.goldenfleeceaward.com/",
    disciplines: ["visual"],
    description:
      "Independent prize fund for visual, craft and applied artists resident in or from the island of Ireland. The open call usually runs in autumn.",
  },
  {
    id: "visual-artists-ireland",
    name: "Visual Artists Ireland — opportunities",
    kind: "other",
    url: "https://visualartists.ie/adverts/",
    disciplines: ["visual"],
    description:
      "The representative body for visual artists: open calls, residencies, commissions and studio listings.",
  },
  {
    id: "rha-annual",
    name: "Royal Hibernian Academy — Annual Exhibition",
    kind: "festival",
    url: "https://rhagallery.ie/rha-annual/",
    disciplines: ["visual"],
    description:
      "Open-submission annual exhibition in Dublin with a range of prizes. Entries usually close around March.",
  },
  {
    id: "temple-bar-gallery-studios",
    name: "Temple Bar Gallery + Studios",
    kind: "residency",
    url: "https://www.templebargallery.com/studios-residencies",
    disciplines: ["visual"],
    description:
      "Dublin studio memberships, a recent graduate residency and international residency exchanges (Helsinki, New York, Paris).",
  },

  /* Fine art: Germany ---------------------------------------------- */
  {
    id: "stiftung-kunstfonds",
    name: "Stiftung Kunstfonds",
    kind: "funder",
    url: "https://www.kunstfonds.de/",
    disciplines: ["visual"],
    country: "DE",
    description:
      "National foundation for contemporary visual art: working stipends, solo projects, publications and catalogues raisonnés. Stipends need a main residence in Germany.",
  },
  {
    id: "berlin-visual-arts",
    name: "Berlin Senate — visual arts funding",
    kind: "funder",
    url: "https://www.berlin.de/sen/kultur/en/funding/funding-programmes/visual-arts/",
    disciplines: ["visual"],
    country: "DE",
    description:
      "Work and research stipends, exchange stipends, studios and project funding for artists living and working in Berlin. The work stipend call is usually in summer for the following year.",
  },
  {
    id: "krull-stiftung",
    name: "Hans und Charlotte Krull Stiftung",
    kind: "funder",
    url: "https://www.krull-stiftung.de/ausschreibungen/",
    disciplines: ["visual"],
    country: "DE",
    description:
      "Twelve-month working stipends (€1,200 a month in 2027) for visual artists living in Berlin or Brandenburg. The 2027 call closed on 31 May 2026.",
  },
  {
    id: "kuenstlerhaus-bethanien",
    name: "Künstlerhaus Bethanien, Berlin",
    kind: "residency",
    url: "https://bethanien.de/bewerbung/",
    disciplines: ["visual"],
    country: "DE",
    description:
      "International studio programme in Berlin. Many places are funded by partner bodies in the artist's home country; direct applications are also possible.",
  },
  {
    id: "akademie-schloss-solitude",
    name: "Akademie Schloss Solitude, Stuttgart",
    kind: "residency",
    url: "https://www.akademie-solitude.de/en/fellowship/",
    disciplines: ["visual", "literature", "music", "multidisciplinary"],
    country: "DE",
    description:
      "Six or nine month fellowships for international artists, with a studio, a monthly stipend and travel costs.",
  },
  {
    id: "kuenstlerdorf-schoeppingen",
    name: "Stiftung Künstlerdorf Schöppingen",
    kind: "residency",
    url: "https://www.stiftung-kuenstlerdorf.de/de/home",
    disciplines: ["visual", "literature", "music"],
    country: "DE",
    description:
      "Funded residencies of two to six months for visual art, literature and composition.",
  },

  /* Training and mentoring ---------------------------------------- */
  {
    id: "screen-skills-ireland",
    name: "Screen Skills Ireland (Fís Éireann / Screen Ireland)",
    kind: "training",
    url: "https://www.screenireland.ie/skills",
    disciplines: ["film", "tv", "documentary", "animation"],
    description:
      "Screen Ireland's skills arm: short courses and masterclasses (writing, directing, producing, IFTA masterclasses, Stowe Story Labs retreats), the yearly Screen Mentoring Scheme (up to 20 hours with a mentor, closes late September), and Bursary Awards of up to €5,000 for training abroad (deadline the last Friday of every month). Upcoming courses and their application deadlines are read automatically.",
    adapterKey: "screen_skills",
    listUrl: "https://www.screenireland.ie/skills-opportunities",
  },
  {
    id: "irish-writers-centre",
    name: "Irish Writers Centre",
    kind: "training",
    url: "https://irishwriterscentre.ie/",
    disciplines: ["literature", "fiction", "nonfiction", "poetry"],
    description:
      "National Mentoring Programme (free; three meetings with a mentor over about eight months, around 40 places; applications usually open in December), an Irish-language poetry mentorship, New Voices North, and paid writing courses. Opportunities page lists outside calls too.",
  },
  {
    id: "poetry-ireland-introductions",
    name: "Poetry Ireland — Introductions / Céadlínte",
    kind: "training",
    url: "https://www.poetryireland.ie/",
    disciplines: ["poetry"],
    description:
      "For early-career poets working towards a first collection, in English or Irish: weekend workshops in Dublin in September, an e-book and public readings in November. The 2026 call closed 22 July, so expect the next one around early summer.",
  },
  {
    id: "writers-guild-ireland",
    name: "Writers Guild of Ireland",
    kind: "training",
    url: "https://script.ie/whats-new/",
    disciplines: ["film", "tv", "theatre", "animation"],
    description:
      "The screenwriters' and playwrights' guild. Runs Script Biz with Screen Skills Ireland and posts most Irish screenwriting calls: Storyhouse Lab, Greenlight Screenwriting Lab, the Black & Irish / NTA mentorship, Stowe retreats and Skillnet writers'-room courses.",
  },
  {
    id: "screen-directors-guild-ireland",
    name: "Screen Directors Guild of Ireland",
    kind: "training",
    url: "https://sdgi.ie/",
    disciplines: ["film", "tv", "documentary"],
    description:
      "Directors' guild. Monthly work-in-progress meet-ups for members, and a newsletter that rounds up training, labs and mentorships for directors in Ireland and abroad.",
  },
  {
    id: "wft-ireland",
    name: "Women in Film & Television Ireland",
    kind: "training",
    url: "https://wft.ie/",
    disciplines: ["film", "tv", "documentary", "animation"],
    description:
      "Training and work-programme bursaries, mentoring and networking for women working in Irish screen industries.",
  },
  {
    id: "creative-industries-skillnet",
    name: "Cultural & Creative Industries Skillnet",
    kind: "training",
    url: "https://www.skillnetireland.ie/networks/cultural-creative-industries-skillnet/",
    disciplines: ["film", "tv", "animation", "multidisciplinary"],
    description:
      "Subsidised courses for people working in the creative industries, often with Screen Ireland: writers'-room courses such as The Story Room, the Certificate in Writing Television Drama and the BA in Screen Industry Practice.",
  },
  {
    id: "kerry-college-cdftv",
    name: "Kerry College — Content Development for Film & TV",
    kind: "training",
    url: "https://cdftv.com/",
    disciplines: ["film", "tv"],
    description:
      "Full-time, no-fee course in screenwriting, directing and producing, with mentoring from working professionals. Interviews in spring, starts in September.",
  },
];

/* ------------------------------------------------------------------ */
/* Job boards                                                          */
/* ------------------------------------------------------------------ */

type SeedJobBoard = {
  id: string;
  name: string;
  url: string;
  adapterKey: string;
  disciplines: Discipline[];
  country?: string;
  description: string;
  config?: Record<string, string>;
};

/**
 * Verified job boards. LinkedIn, Indeed and Glassdoor are deliberately absent:
 * their terms forbid automated access, so a role there is captured by pasting
 * its URL instead.
 */
export const SEED_JOB_BOARDS: SeedJobBoard[] = [
  {
    id: "iftn-jobs",
    name: "IFTN Jobs — Irish Film & Television Network",
    url: "https://www.iftn.ie/jobs/",
    adapterKey: "iftn_jobs",
    country: "IE",
    disciplines: ["film", "tv", "documentary", "animation"],
    description: "Crew and production-office roles across Irish film and television, with deadlines.",
  },
  {
    id: "paf-jobs",
    name: "Performing Arts Forum Jobs",
    url: "https://www.performingartsforum.ie/jobs/",
    adapterKey: "paf_jobs",
    country: "IE",
    disciplines: ["theatre", "multidisciplinary"],
    description: "Theatre, dance and opera roles and opportunities across Ireland.",
  },
  {
    id: "artsjobs-uk",
    name: "ArtsJobs (Arts Council England)",
    url: "https://www.artsjobs.org.uk/",
    adapterKey: "artsjobs",
    country: "GB",
    disciplines: ["film", "literature", "theatre", "visual", "music", "multidisciplinary"],
    description:
      "The UK's main cultural-sector job board. Filters by region (including Ireland and Remote) and art form.",
    config: { region: "", artForm: "" },
  },
  {
    id: "jobs-ac-uk",
    name: "jobs.ac.uk",
    url: "https://www.jobs.ac.uk/",
    adapterKey: "jobs_ac_uk",
    country: "GB",
    disciplines: ["film", "literature", "theatre", "visual"],
    description:
      "University posts including film, media, creative writing and literature — also lists Irish institutions.",
    config: { keywords: "film" },
  },
  {
    id: "arbeitnow-de",
    name: "Arbeitnow (Germany)",
    url: "https://www.arbeitnow.com/",
    adapterKey: "arbeitnow",
    country: "DE",
    disciplines: ["film", "literature", "multidisciplinary"],
    description:
      "Public JSON API over Berlin job adverts, filtered to English-language roles.",
    config: { city: "Berlin", language: "en" },
  },
  {
    id: "jobs-ge",
    name: "jobs.ge (Georgia)",
    url: "https://jobs.ge/?lang=eng",
    adapterKey: "jobs_ge",
    country: "GE",
    disciplines: ["film", "literature", "multidisciplinary"],
    description:
      "Georgia's main job board, filtered to film, arts, media and lecturing roles. Titles are matched in English and Georgian.",
    config: { focus: "arts" },
  },
];

/* ------------------------------------------------------------------ */
/* Event listings: things to do in Dublin and Berlin                   */
/* ------------------------------------------------------------------ */

type SeedEventListing = {
  id: string;
  name: string;
  /** The human-facing page. */
  url: string;
  /** What the adapter reads, when it differs from `url` (a feed, say). */
  listUrl?: string;
  adapterKey: string;
  city: "dublin" | "berlin";
  description: string;
  /** "art" or "underground" lifts every event from this listing in the picks. */
  focus?: "art" | "underground";
  /** Adapter settings, e.g. linkPattern for the `cards` adapter. */
  config?: Record<string, string>;
};

/**
 * Listings the Events tab reads. Feeds come first wherever a site offers one;
 * pages are read only where robots.txt allows (checked on every run).
 * Eventbrite is deliberately absent: its terms forbid automated access, so the
 * Events tab links out to it instead.
 */
export const SEED_EVENT_LISTINGS: SeedEventListing[] = [
  {
    id: "events-dublin-city",
    name: "Dublin City Council — Events",
    url: "https://www.dublincity.ie/events",
    adapterKey: "dublin_city_events",
    city: "dublin",
    description: "Library events, markets, exhibitions and seasonal programmes run by the city council.",
  },
  {
    id: "events-dublin-ie",
    name: "Dublin.ie — What's On",
    url: "https://dublin.ie/whats-on/",
    adapterKey: "dublin_ie_whats_on",
    city: "dublin",
    description: "The city's visitor listing: gigs, comedy, theatre, festivals and markets.",
  },
  {
    id: "events-dublin-event-guide",
    name: "Dublin Event Guide (free events)",
    url: "https://www.dublineventguide.com/",
    adapterKey: "dublin_event_guide",
    city: "dublin",
    description: "A weekly round-up of free events across Dublin, day by day.",
  },
  {
    id: "events-culture-club",
    name: "Culture Club — Dublin City Council Culture Company",
    url: "https://www.dublincitycouncilculturecompany.ie/what-we-do/programmes/culture-club",
    listUrl: "https://cultureclubdublin.ticketsolve.com/shows.xml",
    adapterKey: "ticketsolve",
    city: "dublin",
    description: "Free guided visits, talks and tours of the city's cultural places, from Ticketsolve's public feed.",
  },
  {
    id: "events-dublin-castle",
    name: "Dublin Castle — Events",
    url: "https://dublincastle.ie/events-calendar/",
    listUrl: "https://dublincastle.ie/events-calendar/?ical=1",
    adapterKey: "ical",
    city: "dublin",
    description: "Exhibitions, concerts and talks at Dublin Castle, from its calendar feed.",
  },
  {
    id: "events-project-arts-centre",
    name: "Project Arts Centre",
    url: "https://projectartscentre.ie/events/",
    adapterKey: "cards",
    city: "dublin",
    focus: "art",
    description: "Dublin's centre for contemporary art and experimental performance: exhibitions, theatre, music.",
    config: {
      linkPattern: "^/events/[^/]+/?$",
      categoryPattern: "^(exhibitions?(/visual art)?|visual art|theatre|music|special event|comedy|dance|poetry|film|talks?|live art|performance)$",
    },
  },
  {
    id: "events-temple-bar-gallery",
    name: "Temple Bar Gallery + Studios — events",
    url: "https://www.templebargallery.com/whats-on/events",
    adapterKey: "cards",
    city: "dublin",
    focus: "art",
    description: "Talks, openings and artist events at the artist-run gallery and studios.",
    config: { linkPattern: "^/whats-on/events/(?!events-archive)[^/]+/?$" },
  },
  {
    id: "events-index-berlin",
    name: "INDEX Berlin — openings and events",
    url: "https://www.indexberlin.com/events/list/",
    adapterKey: "index_berlin",
    city: "berlin",
    focus: "art",
    description: "Openings, talks and performances across Berlin galleries, institutions and project spaces.",
  },
  {
    id: "events-artatberlin",
    name: "ART@Berlin — exhibitions",
    url: "https://www.artatberlin.com/en/calendar-for-vernissagen-exhibitions-events",
    listUrl: "https://www.artatberlin.com/en/feed/",
    adapterKey: "artatberlin_rss",
    city: "berlin",
    focus: "art",
    description: "New gallery exhibitions in Berlin, from the site's feed.",
  },
  {
    id: "events-berlin-de",
    name: "berlin.de — Events (English)",
    url: "https://www.berlin.de/en/events/",
    adapterKey: "berlin_de_events",
    city: "berlin",
    description: "The city portal's weekend tips and this month's and next month's highlights.",
  },
  {
    id: "events-arena-berlin",
    name: "Arena Berlin — Events",
    url: "https://en.arena.berlin/events/",
    listUrl: "https://en.arena.berlin/events/?ical=1",
    adapterKey: "ical",
    city: "berlin",
    description: "Concerts, festivals and markets at Arena Berlin in Treptow, from its calendar feed.",
  },
];

/** Where to browse by hand: shown as links on the Events tab, never fetched. */
export const EVENT_LINKS_OUT: Array<{ city: "dublin" | "berlin"; label: string; url: string }> = [
  { city: "dublin", label: "ArtRabbit Dublin", url: "https://www.artrabbit.com/featured/ireland/dublin" },
  { city: "dublin", label: "VAI What's On (Leinster)", url: "https://visualartists.ie/whats-on/whats-on-in-leinster" },
  { city: "dublin", label: "Nialler9 gig guide", url: "https://nialler9.com/dublin-music-guide/" },
  { city: "dublin", label: "Resident Advisor Dublin", url: "https://ra.co/events/ie/dublin" },
  { city: "dublin", label: "Eventbrite Dublin", url: "https://www.eventbrite.ie/d/ireland--dublin/events/" },
  { city: "berlin", label: "Resident Advisor Berlin", url: "https://ra.co/events/de/berlin" },
  { city: "berlin", label: "Berlin Art Link events", url: "https://berlinartlink.com/category/resources/berlin-events" },
  { city: "berlin", label: "Berlin Gig Guide", url: "https://berlingigguide.substack.com/" },
  { city: "berlin", label: "Eventbrite Berlin", url: "https://www.eventbrite.de/d/germany--berlin/events/" },
];

/**
 * Opportunities with no scraper behind them, checked by hand. Inserted once by
 * id, so a binned or edited row stays as the person left it.
 */
type SeedOpportunity = Omit<NewOpportunity, "createdAt" | "updatedAt" | "firstSeenAt" | "lastSeenAt"> & {
  id: string;
  sourceId: string;
};

export const SEED_OPPORTUNITIES: SeedOpportunity[] = [
  {
    id: "seed-iwc-national-mentoring-2027",
    sourceId: "irish-writers-centre",
    title: "National Mentoring Programme 2027",
    kind: "training",
    disciplines: ["literature", "fiction", "nonfiction", "poetry"],
    summary:
      "Irish Writers Centre · free · three meetings with a mentor over about eight months; the mentor reads up to 10,000 words (or 180 lines of poetry) first. 42 places, mentors chosen from a catalogue of 80.",
    eligibilityMd:
      "Writers 18+ living on the island of Ireland, in fiction, creative non-fiction, children's/YA or poetry; emerging, or with one or two books, or three or more and moving to a new form. Not for anyone mentored by the programme in 2024–2026 or in full-time education. Apply by email to nmp@irishwriterscentre.ie with a statement of intent, CV and samples in one document.",
    url: "https://irishwriterscentre.ie/national-mentoring-programme",
    status: "open",
    opensAt: dublinDate(2026, 11, 1, 9, 0),
    closesAt: dublinDate(2026, 11, 29, 16, 0),
    deadlineNote: "29 Dec 2026 — the page gives both 4pm and 5pm; 4pm assumed",
    confidence: 0.7,
  },
  {
    id: "seed-poetry-ireland-introductions-2027",
    sourceId: "poetry-ireland-introductions",
    title: "Poetry Ireland Introductions / Céadlínte 2027",
    kind: "training",
    disciplines: ["poetry"],
    summary:
      "Workshops on form, craft and performance in Dublin, an e-book and November readings, for poets working towards a first collection.",
    eligibilityMd:
      "Early-career poets 18+ living on the island of Ireland, in English or Irish, ideally with poems in established journals.",
    url: "https://www.poetryireland.ie/",
    status: "unknown",
    deadlineNote: "2026 call closed 22 July; the 2027 call is not out yet",
    confidence: 0.4,
  },
  {
    id: "seed-nta-shadowing-database",
    sourceId: "national-talent-academies",
    title: "NTA Film & TV Shadowing Database",
    kind: "training",
    disciplines: ["film", "tv"],
    summary:
      "National Talent Academy for Film & TV Drama: register to shadow heads of department, writers and directors on upcoming Irish features and drama.",
    url: "https://www.nationaltalentacademies.ie/",
    status: "rolling",
    deadlineNote: "Rolling through 2027",
    confidence: 0.6,
  },
  {
    id: "seed-cnam-sound-vision",
    sourceId: "coimisiun-na-mean",
    title: "Sound & Vision 4 — radio and TV production funding",
    kind: "scheme",
    disciplines: ["radio", "tv", "documentary"],
    summary:
      "Production funding for radio and TV programmes on Irish culture, heritage, language and diversity.",
    eligibilityMd:
      "Independent producers and broadcasters; the programme is made for broadcast. Check the round's guide for what it needs from a broadcaster.",
    url: "https://www.cnam.ie/industry-and-professionals/media-development/support-funding/sound-vision/",
    status: "unknown",
    deadlineNote: "Round 62 closed 26 November 2026; the next round is not dated yet",
    confidence: 0.6,
  },
  {
    id: "seed-nrw-audio-2027-03",
    sourceId: "filmstiftung-nrw-audio",
    title: "Audioförderung NRW — 3 March 2027 round",
    kind: "scheme",
    disciplines: ["radio"],
    summary:
      "Grants for audio drama, podcasts and documentary audio, from concept to distribution (up to €20,000 for production).",
    eligibilityMd:
      "Freelance authors, podcasters, journalists and producers based in North Rhine-Westphalia or with a business premises in Germany; some projects made in NRW also qualify.",
    url: "https://www.filmstiftung.de/foerderung/audio/h%C3%B6rspiel-und-podcast",
    status: "open",
    closesAt: dublinDate(2027, 3, 3, 23, 0),
    deadlineNote: "3 March 2027 (time of day not stated); later rounds 13 July and 6 October",
    confidence: 0.7,
  },
  {
    id: "seed-whickers-podcast-2027",
    sourceId: "whickers-podcast-pitch",
    title: "Whickers Podcast Pitch 2027",
    kind: "open_call",
    disciplines: ["radio", "documentary"],
    summary:
      "£15,000 production award and £5,000 development award; finalists pitch at Sheffield DocFest in June.",
    eligibilityMd:
      "Independent podcast makers; see the core criteria on the page.",
    url: "https://www.whickerawards.com/apply/the-podcast-pitch/",
    status: "open",
    closesAt: dublinDate(2027, 2, 26, 12, 0),
    deadlineNote: "26 February 2027, 12pm GMT",
    confidence: 0.85,
  },
  {
    id: "seed-kunstfonds-stipendium-2027",
    sourceId: "stiftung-kunstfonds",
    title: "KUNSTFONDS_Stipendium 2027",
    kind: "scheme",
    disciplines: ["visual"],
    summary:
      "€18,000 working stipend over six months for professional visual artists.",
    eligibilityMd:
      "Freelance visual artists whose main residence is in Germany, not enrolled or employed during the stipend (mini-jobs allowed). Apply in German.",
    url: "https://www.kunstfonds.de/foerderung/fuer-kuenstlerinnen/kunstfonds-stipendium/bewerbung-und-vergabe",
    status: "open",
    closesAt: dublinDate(2027, 1, 15, 23, 0),
    deadlineNote: "15 January 2027, midnight German time",
    confidence: 0.95,
  },
  {
    id: "seed-rha-annual-197",
    sourceId: "rha-annual",
    title: "197th RHA Annual Exhibition — open submission",
    kind: "open_call",
    disciplines: ["visual"],
    summary:
      "Open submission to the RHA Annual in Dublin; about 70% of the show comes from it.",
    eligibilityMd:
      "Open to artists; read the terms on the page before entering.",
    url: "https://rhagallery.ie/197th-rha-annual-exhibition/",
    status: "open",
    closesAt: dublinDate(2027, 3, 1, 17, 0),
    deadlineNote: "1 March 2027 (time of day not stated; 5pm assumed)",
    confidence: 0.8,
  },
  {
    id: "seed-golden-fleece-2028",
    sourceId: "golden-fleece",
    title: "Golden Fleece Award 2028",
    kind: "scheme",
    disciplines: ["visual"],
    summary:
      "Prize fund usually around €30,000 for visual, craft and applied artists.",
    eligibilityMd:
      "Resident in, or originally from, the island of Ireland.",
    url: "https://www.goldenfleeceaward.com/how-to-apply/guidelines",
    status: "unknown",
    deadlineNote: "2027 call closed 11 December 2026; the 2028 call opens autumn 2027",
    confidence: 0.8,
  },
];

export function buildSeedRows(): NewSource[] {
  const opportunitySources: NewSource[] = SEED_SOURCES.map((source) => ({
    id: source.id,
    name: source.name,
    kind: source.kind,
    url: source.url,
    disciplines: source.disciplines,
    country: source.country ?? "IE",
    description: source.description,
    adapterKey: source.adapterKey ?? null,
    listUrl: source.listUrl ?? null,
    enabled: true,
  }));

  const jobBoards = SEED_JOB_BOARDS.map<NewSource>((board) => ({
    id: board.id,
    name: board.name,
    kind: "job_board",
    url: board.url,
    disciplines: board.disciplines,
    country: board.country ?? "IE",
    description: board.description,
    adapterKey: board.adapterKey,
    listUrl: board.url,
    configJson: board.config ?? {},
    enabled: true,
  }));

  const eventListings = SEED_EVENT_LISTINGS.map<NewSource>((listing) => ({
    id: listing.id,
    name: listing.name,
    kind: "event_listing",
    url: listing.url,
    disciplines: ["multidisciplinary"],
    country: listing.city === "berlin" ? "DE" : "IE",
    description: listing.description,
    adapterKey: listing.adapterKey,
    listUrl: listing.listUrl ?? listing.url,
    configJson: {
      city: listing.city,
      ...(listing.focus ? { focus: listing.focus } : {}),
      ...(listing.config ?? {}),
    },
    enabled: true,
  }));

  return [...opportunitySources, ...jobBoards, ...eventListings];
}

/** Default settings written on first run. */
export const DEFAULT_SETTINGS: Record<string, string> = {
  // Model routing — cheap tier for extraction; mid tier only when explicitly asked.
  "llm.model_extract": "gpt-5.4-mini",
  "llm.model_draft": "gpt-5.4-mini",
  // Each provider remembers its own id, so switching does not carry a foreign model.
  "llm.model_opencode": "gpt-5.4-mini",
  "llm.model_openrouter": "",
  // Hard monthly ceiling in USD. 0 disables AI features entirely.
  "llm.monthly_cap_usd": "2",
  "llm.enabled": "true",
  "notifications.desktop": "false",
  "notifications.frequency": "hourly",
  // The tick and bell when you mark an application submitted (Settings → Celebration).
  "ui.sound": "true",
  "ui.celebration": "true",
  // The Mac app looks for a newer version about once a week and only tells you; it never installs by itself.
  "updates.auto_check": "true",
  "deadline.reminder_days": "30,14,7,3,1",

  // Events tab: listings for Dublin and Berlin are read twice a day.
  "events.enabled": "true",
  // Kinds left out of the Events tab entirely (family, markets and festive by default).
  "events.hidden_kinds": "family,festive",
  // "Picks" are events scoring at least this (fine art, underground, free/cheap score high).
  "events.min_score": "40",
  // Euro: at or below this an event counts as cheap.
  "events.max_price": "15",
  // Comma-separated words that make an event a pick, and words that sink one.
  "events.extra_terms": "",
  "events.mute_terms": "",
  // Job search — everything here is editable from Settings → Job search.
  "jobs.enabled": "true",
  /** Which countries to keep. GE is Georgia (the country). */
  "jobs.locations": "IE,GB,DE,GE",
  "jobs.include_remote": "true",
  /** Below this score a posting is stored but not surfaced in the matched view. */
  "jobs.min_score": "40",
  /** At or above this, notify immediately rather than waiting for the digest. */
  "jobs.strong_match_score": "85",
  /** daily | off */
  "jobs.digest": "daily",
  "jobs.check_interval_hours": "3",
  /** Roles older than this are archived unless starred. */
  "jobs.retention_days": "30",
  /**
   * Roles whose title mentions any of these are dropped outright. Single generic
   * words like "director" are otherwise swamped by corporate job titles.
   */
  "jobs.exclude_terms":
    "sales,pricing,procurement,compliance,tax,audit,payroll,recruitment,talent acquisition,backend,frontend,full stack,devops,qa engineer,data scientist,data engineer,account manager,business development,logistics,warehouse,cashier,barista,driver,nurse,pharmacist,real estate,insurance,underwriting,claims,nominee director,partner enablement,quality assurance,security engineer,firmware,robotics,machine learning,software engineer,accountant,solicitor,developer,engineer,engineering,software,sap,cloud,network,cyber,infrastructure,platform,it support,technical support,medical,pharmaceutical",
  /** Bumped when the shape of the job settings changes. */
  "jobs.schema_version": "2",
  /** Overrides only — never a copy of the built-in vocabulary. */
  "jobs.categories": "[]",
};
