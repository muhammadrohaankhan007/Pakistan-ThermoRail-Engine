/**
 * Bilingual Localization Module (English LTR / Urdu RTL)
 * Pakistan-ThermoRail-Engine
 */

export const TRANSLATIONS = {
  en: {
    appTitle: 'ThermoRail',
    navMapView: 'Map View',
    menuBtn: 'Menu',
    controlsBtn: 'Controls',
    aboutMethodBtn: 'About the method',
    aboutMethodTitle: 'About the method & data provenance',
    viewFullSummaryLink: 'Full network summary on Operations Dashboard',
    railTempExpTag: 'Experimental — formula not sourced',
    railTempScaleNote: 'Colour scale only, not thresholds.',
    loadingTitle: 'Loading Pakistan rail network data…',
    loadingSub: 'Fetching 10,216 track segments and 787-cell forecast snapshot.',
    errorLoadTitle: 'Unable to load forecast or rail network data.',
    retryBtn: 'Retry',
    opsLocalOnly: 'Operations console is only available when the local backend is running.',
    localDbConnected: 'Local SQLite connected',
    localDbOffline: 'Local backend not running',
    opDisclaimerFull: 'Operational Disclaimers: Advisory prototype. Statistical Z-scores reflect deviations relative to 1991–2020 ERA5 normal, not track-failure thresholds; T_rail is a modeled steel-surface estimate (formula not sourced) and not an in-situ track thermometer.',
    localGovTitle: 'Local Governance, Audit & Backups',
    localGovDesc: 'Local SQLite backend (backend/server.py, local deployment only) tracks Admin-provisioned accounts, security audit trails, authorized user activity, endpoint reachability probes, and SHA-256 verified backup snapshots.',
    openAuditLog: 'Open Audit Log',
    openActivityLog: 'Authorized Activity Log',
    openProbesBackups: 'Probes & Backups',
    dataCoverageLabel: 'Data coverage',
    dataCoverageSub: 'cells have ERA5 baseline (0 fallback)',
    colCorridor: 'Corridor / Track',
    colCell: 'Cell / Grid Pt',
    colBand: 'Relative Band',
    colForecast: 'Forecast Mean / Max',
    colZScore: 'Daily Mean Z-Score (σ)',
    colPeakRail: 'Peak T_rail (modeled)',
    colLength: 'Track Length',
    colAction: 'Map Action',
    colShare: 'Network Share',
    totalLabel: 'Total',
    segDetailTitle: 'Segment Detail & Provenance',
    segMetric: 'Metric',
    segValue: 'Value',
    segProvenance: 'Source, Period, Basis',
    segModeled: 'Modeled',
    segMeasured: 'Mapped geometry',
    segCloseLabel: 'Close segment details',
    segBaselineMetric: 'Baseline',
    segBaselineUnvalidated: 'Calibration & bias audited',
    segBaselineUnvalidatedProv: 'Calibration done (1.81% Z>=2); 10-point bias audit mean -0.48°C (varies by region); no bias correction applied.',
    segForecastSourceTpl: "Open-Meteo forecast at ERA5 grid point {gp} ({elev}); the track's own elevation may differ",
    segElevUnavailable: 'grid-point elevation; exact m not in payload',
    dashSubtitle: 'Ranked by active relative metric across 787 railway cells (advisory prototype)',
    kpiMedianRail: 'Median T_rail (modeled)',
    kpiMinRail: 'Min T_rail (modeled)',
    kpiMaxRail: 'Max T_rail (modeled)',
    kpiLowestCell: 'Lowest cell estimate',
    kpiPeakZ: 'Largest departure from local normal (ungated)',
    seasonalGateNote: 'Bands are only assigned when the forecast is also near the local May–June high range; off-season departures are not banded.',
    kpiPeakAir: 'Peak Air P95',
    kpiPeakSoil: 'Peak Ground P95',
    kpiHighestRank: 'Highest relative rank score',
    statMin: 'Network Minimum',
    statMedian: 'Network Median',
    statMax: 'Network Maximum',
    statTotalTrack: 'Total Monitored Track',
    statColHeading: 'Modeled T_rail Statistic',
    statValHeading: 'Value',
    appSubtitle: '1991–2020 ERA5 Relative Anomaly & Modeled Rail Steel Temp (T_rail)',
    headerTag: 'ALL-PAKISTAN ERA5 (787/787)',
    demoHot: 'Simulate heatwave',
    exitDemo: 'Exit simulation',
    demoBadge: 'SIMULATION - not a forecast',
    simBannerText: 'SIMULATION - not a forecast. Displaying synthetic hot-spell values for demonstration.',
    opMetricMode: 'Map Lens',
    modeForecast: 'Forecast (7-Day)',
    modeRailTemp: 'Rail Temp (T_rail)',
    modeCombined: 'Combined (Hist)',
    modeAir: 'Air (P95)',
    modeSoil: 'Ground (P95)',
    corridorQuickJump: 'Corridor Quick-Jump',
    corridorAll: 'All Pakistan (Full Network)',
    corridorMl1South: 'Karachi – Rohri (ML-1 South)',
    corridorMl1Central: 'Rohri – Multan (ML-1 Central)',
    corridorMl1Punjab: 'Multan – Lahore (ML-1 Punjab)',
    corridorMl1North: 'Lahore – Peshawar (ML-1 North)',
    corridorQuettaSibi: 'Quetta – Sibi / Rohri',
    anomalyTiers: 'Relative Anomaly Bands',
    cwrTiers: 'Modeled Rail Steel Temp (Continuous)',
    histTiers: 'Historical Network Rank Bands',
    uncheckFilter: 'Uncheck to filter',
    networkSummary: 'Network Summary',
    dualLayerTitle: 'Dual-Layer Analytical Architecture',
    disclaimerStat: 'Z-scores denote statistical deviations relative to 1991–2020 normal, not deterministic track-failure thresholds.',
    disclaimerRail: 'T_rail is a modeled estimate (formula not sourced from a cited railway standard) and is not a substitute for in-situ trackside rail thermometers.',
    riskDashboardBtn: 'Operations Dashboard',
    adminOpsBtn: 'Admin / Ops',
    reset3DView: 'Reset 3D View',
    dashEyebrow: 'FORECAST SNAPSHOT // ALL-PAKISTAN ERA5 (787/787)',
    dashTitle: 'Operations Dashboard',
    liveSynced: 'Forecast snapshot',
    demoOverride: 'SIMULATION - not a forecast',
    syncNow: '↻ Refresh snapshot',
    criticalHighZones: 'Cells Above Local Normal',
    severeRanking: 'Largest departures from local normal, next 7 days (relative, not a danger rating)',
    rankingTitleForecast: 'Largest departures from local normal, next 7 days (relative, not a danger rating)',
    rankingTitleRailTemp: 'Highest modeled rail steel temperature estimates, next 7 days (not measured, formula not sourced)',
    rankingTitleHistorical: 'Historical heat exposure ranking, 1991–2020 baseline (relative network rank, not a danger rating)',
    staleBannerPrefix: 'Forecast is out of date',
    top5: 'Top 5',
    top10: 'Top 10',
    focus3D: 'Focus on map',
    coolFallbackNote: 'No cells above local normal in current window — showing highest-reading cells below.',
    opsConsoleTitle: 'Governance & Operations Console',
    tabAccounts: 'Auth & Accounts',
    tabAudit: 'Audit Log',
    tabActivity: 'Activity Log',
    tabUptime: 'Probes & Backups',
    noPublicSignup: 'Admin-only provisioning. Public self-registration is disabled.',
    heroHeadline: 'Relative thermal exposure across Pakistan’s mapped railway network',
    heroLead: 'Pakistan-ThermoRail-Engine compares 7-day Open-Meteo daily-mean forecasts against local 1991–2020 ERA5 climate normals across 787 railway cells and 10,216 track segments, surfacing relative departures and provenance transparently while disclosing experimental rail-steel temperature math and elevation caveats.',
    heroCtaMap: 'Open Map View',
    heroCtaDash: 'Jump to Operations Table',
    flapBaselineLabel: 'Climate baseline',
    flapCellsLabel: 'Monitored grid coverage',
    flapSegmentsLabel: 'Mapped track segments',
    flapHorizonLabel: 'Forecast window',
    whatWeDoTitle: 'What we do',
    whatWeDoBody: 'Every railway cell in Pakistan is matched to its nearest ERA5 climate grid point (1991–2020 daily-mean normals, zero national fallback cells). For each 7-day Open-Meteo forecast, we compute local standard-deviation departures (Z-scores) at the grid point’s elevation, apply a May–June high-range seasonal gate so cool-season departures are never overstated as summer anomalies, and pair the forecast with an experimental modeled rail-steel temperature estimate (formula not sourced; colour scale only, not thresholds).',
    whyWeDoItTitle: 'Why we do it',
    whyWeDoItBody: 'Extreme heat affects rail corridors unevenly across Sindh, Balochistan, Punjab, and Khyber Pakhtunkhwa, yet public climate tools often obscure baseline periods or present relative statistics as danger alarms. This prototype keeps every figure traceable to its source grid point, period, and elevation, discloses known limitations upfront (uncorrected model bias, elevation differences on roughly 6% of cells, and zero confirmed buckling incidents in our Phase A2 audit), and keeps synthetic heatwave demonstrations clearly labeled as simulations.',
    techArchTitle: 'Pipeline & Grid Architecture',
    techArchBody: 'A decoupled Python pipeline maps 787 railway cells across Pakistan to 305 unique elevation-matched ERA5 grid points (selected from 820 ERA5 grid coordinates) using 1991–2020 daily-mean baselines, day-of-year Z-scores, and a May–June daily-mean P95 gate. Each run exports lightweight forecast.json snapshots paired at build time with a trimmed public GeoJSON (10,216 track segments totaling 7,852.7 km).',
    techProvTitle: 'Data Provenance, Limitations & Simulation Mode',
    techProvBody: 'Every segment reading reports its source, reference period, and modeled or measured status. All 787 cells use local ERA5 baselines (zero national fallback cells). Forecast temperatures are queried at the snapped grid point’s elevation, so absolute values can differ on roughly 6% of cells where track and grid elevations diverge. Model bias remains uncorrected (bias-correction branch unmerged), T_rail uses an experimental unsourced formula (colour scale only, not thresholds), and toggling Simulate heatwave displays a persistent SIMULATION - not a forecast banner.',
    techNavTitle: 'Navigation & Views',
    techNavBody: 'Start here on the Hero overview, open the interactive Map View (index.html) for corridor quick-jumps, 3D zone focus, and per-segment provenance panels, or inspect network-wide KPIs and sortable Top-10 tables on the Operations Dashboard (dashboard.html). Both views share the EN / UR (LTR / RTL) toggle and simulation state, while scheduled GitHub Actions (.github/workflows/refresh-forecast.yml), scripts/refresh_forecast.ps1, and the optional local SQLite backend (backend/server.py) handle forecast refresh and governance locally.',
    footerScope: 'Railway thermal departure and forecast exploration prototype for Pakistan; relative anomaly tiers and experimental T_rail scale only.',
    footerHero: 'Hero',
    footerSimNote: 'SIMULATION - not a forecast when active',
    tiers: {
      strong_anomaly: 'Well above normal',
      elevated_anomaly: 'Above normal',
      mild_anomaly: 'Slightly above normal',
      near_normal: 'Near normal',
      critical_cwr_stress: 'Modeled estimate',
      high_cwr_stress: 'Modeled estimate',
      watch_cwr: 'Modeled estimate',
      normal_thermal: 'Modeled estimate',
      extreme: 'Highest share',
      high: 'Next share',
      elevated: 'Next share',
      moderate: 'Lower share',
    },
  },
  ur: {
    appTitle: 'تھرمو ریل', // Needs native review
    navMapView: 'نقشہ',
    menuBtn: 'مینیو',
    controlsBtn: 'کنٹرولز',
    aboutMethodBtn: 'طریقہ کار',
    aboutMethodTitle: 'طریقہ کار اور ڈیٹا کی تفصیلات',
    viewFullSummaryLink: 'مکمل نیٹ ورک خلاصہ آپریشنز ڈیش بورڈ پر دیکھیں', // Needs native review
    railTempExpTag: 'تجرباتی — فارمولا غیر مستند',
    railTempScaleNote: 'صرف رنگ پیمانہ، حدیں نہیں۔',
    loadingTitle: 'پاکستان ریل نیٹ ورک کا ڈیٹا لوڈ ہو رہا ہے…',
    loadingSub: '10,216 ٹریک حصے اور 787 سیلز کی پیش گوئی حاصل کی جا رہی ہے۔',
    errorLoadTitle: 'پیش گوئی یا ریل نیٹ ورک ڈیٹا لوڈ نہیں ہو سکا۔',
    retryBtn: 'دوبارہ کوشش کریں',
    opsLocalOnly: 'آپریشنز کنسول صرف اس وقت دستیاب ہے جب مقامی بیک اینڈ چل رہا ہو۔',
    localDbConnected: 'مقامی SQLite منسلک ہے',
    localDbOffline: 'مقامی بیک اینڈ بند ہے',
    opDisclaimerFull: 'آپریشنل وضاحتیں: یہ مشاورتی پروٹوٹائپ ہے۔ Z-اسکور 1991–2020 کے مقامی اوسط سے فرق ظاہر کرتے ہیں، ٹریک ناکامی کی حد نہیں؛ T_rail ایک ماڈل شدہ تخمینہ ہے (فارمولا غیر مستند) اور حقیقی ریل تھرمامیٹر کا متبادل نہیں۔',
    localGovTitle: 'مقامی گورننس، آڈٹ اور بیک اپ',
    localGovDesc: 'مقامی SQLite بیک اینڈ (صرف مقامی تنصیب) ایڈمن اکاؤنٹس، سیکیورٹی آڈٹ، سرگرمی لاگ، اور بیک اپ اسنیپ شاٹس محفوظ کرتا ہے۔',
    openAuditLog: 'آڈٹ لاگ کھولیں',
    openActivityLog: 'سرگرمی لاگ',
    openProbesBackups: 'پروبز اور بیک اپ',
    dataCoverageLabel: 'ڈیٹا کوریج',
    dataCoverageSub: 'سیلز میں ERA5 بیس لائن موجود ہے (0 فال بیک)',
    colCorridor: 'کوریڈور / ٹریک',
    colCell: 'سیل / گرڈ پوائنٹ',
    colBand: 'نسبتی درجہ',
    colForecast: 'پیش گوئی اوسط / زیادہ سے زیادہ',
    colZScore: 'روزانہ اوسط Z-اسکور (σ)',
    colPeakRail: 'زیادہ سے زیادہ T_rail (ماڈل شدہ)',
    colLength: 'ٹریک لمبائی',
    colAction: 'نقشہ عمل',
    colShare: 'نیٹ ورک حصہ',
    totalLabel: 'کل',
    segDetailTitle: 'ٹریک حصے کی تفصیل اور ماخذ',
    segMetric: 'پیمانہ',
    segValue: 'قدر',
    segProvenance: 'ماخذ، مدت، نوعیت', // Needs native review
    segModeled: 'ماڈل شدہ',
    segMeasured: 'نقشہ جغرافیہ',
    segCloseLabel: 'تفصیل بند کریں',
    segBaselineMetric: 'بیس لائن',
    segBaselineUnvalidated: 'کیلیبریشن اور تعصب آڈٹ مکمل',
    segBaselineUnvalidatedProv: 'کیلیبریشن مکمل (1.81% Z>=2)؛ 10 پوائنٹس تعصب آڈٹ اوسط -0.48°C (علاقے کے لحاظ سے مختلف)؛ کوئی تعصب اصلاح لاگو نہیں۔',
    segForecastSourceTpl: 'ERA5 گرڈ پوائنٹ {gp} ({elev}) پر Open-Meteo پیش گوئی؛ ٹریک کی اصل بلندی مختلف ہو سکتی ہے',
    segElevUnavailable: 'گرڈ پوائنٹ کی بلندی؛ درست میٹر ڈیٹا میں شامل نہیں',
    dashSubtitle: '787 ریلوے سیلز میں فعال نسبتی پیمانے کے مطابق درجہ بندی (مشاورتی پروٹوٹائپ)',
    kpiMedianRail: 'درمیانی T_rail (ماڈل شدہ)',
    kpiMinRail: 'کم از کم T_rail (ماڈل شدہ)',
    kpiMaxRail: 'زیادہ سے زیادہ T_rail (ماڈل شدہ)',
    kpiLowestCell: 'سب سے کم سیل تخمینہ',
    kpiPeakZ: 'مقامی معمول سے سب سے بڑا فرق (بغیر موسمی حد)',
    seasonalGateNote: 'درجے صرف اس وقت تفویض کیے جاتے ہیں جب پیش گوئی مقامی مئی–جون کی بلند حد کے قریب ہو؛ غیر موسمی فرق کو درجہ بند نہیں کیا جاتا۔',
    kpiPeakAir: 'زیادہ سے زیادہ ہوا P95',
    kpiPeakSoil: 'زیادہ سے زیادہ زمین P95',
    kpiHighestRank: 'سب سے زیادہ نسبتی رینک اسکور',
    statMin: 'نیٹ ورک کم از کم',
    statMedian: 'نیٹ ورک درمیانی',
    statMax: 'نیٹ ورک زیادہ سے زیادہ',
    statTotalTrack: 'کل مانیٹر شدہ ٹریک',
    statColHeading: 'ماڈل شدہ T_rail اعداد و شمار',
    statValHeading: 'قدر',
    appSubtitle: '1991–2020 موسمیاتی انحراف اور ماڈل شدہ ریل اسٹیل درجہ حرارت (T_rail)',
    headerTag: 'آل پاکستان ERA5 (787/787)',
    demoHot: 'گرمی کی نقل چلائیں',
    exitDemo: 'نقل بند کریں',
    demoBadge: 'نقل (سمیولیشن) — یہ پیش گوئی نہیں ہے',
    simBannerText: 'نقل (سمیولیشن) — یہ پیش گوئی نہیں ہے۔ نمائش کے لیے مصنوعی گرمی کا ڈیٹا دکھایا جا رہا ہے۔',
    opMetricMode: 'نقشہ میٹرک موڈ',
    modeForecast: 'پیش گوئی (7 دن)',
    modeRailTemp: 'ریل درجہ حرارت (T_rail)',
    modeCombined: 'مشترکہ (تاریخی)',
    modeAir: 'ہوا (P95)',
    modeSoil: 'زمین (P95)',
    corridorQuickJump: 'کوریڈور فوری نیویگیشن',
    corridorAll: 'مکمل پاکستان (ریل نیٹ ورک)',
    corridorMl1South: 'کراچی – روہڑی (ML-1 جنوب)',
    corridorMl1Central: 'روہڑی – ملتان (ML-1 وسطی)',
    corridorMl1Punjab: 'ملتان – لاہور (ML-1 پنجاب)',
    corridorMl1North: 'لاہور – پشاور (ML-1 شمال)',
    corridorQuettaSibi: 'کوئٹہ – سبی / روہڑی',
    anomalyTiers: 'موسمیاتی انحراف کے درجات',
    cwrTiers: 'ماڈل شدہ ریل درجہ حرارت (مسلسل پیمانہ)',
    histTiers: 'تاریخی نیٹ ورک رینک درجات',
    uncheckFilter: 'فلٹر کے لیے نشان ہٹائیں',
    networkSummary: 'نیٹ ورک خلاصہ',
    dualLayerTitle: 'دوہرا تجزیاتی نظام',
    disclaimerStat: 'Z-اسکور 1991–2020 کے اوسط سے شماریاتی فرق ظاہر کرتے ہیں، یہ ٹریک کی ناکامی کی حتمی حد نہیں ہیں۔',
    disclaimerRail: 'T_rail ایک ماڈل شدہ تخمینہ ہے (فارمولا کسی مستند ریلوے معیار سے ماخوذ نہیں) اور حقیقی ریل تھرمامیٹر کا متبادل نہیں ہے۔',
    riskDashboardBtn: 'آپریشنز ڈیش بورڈ',
    adminOpsBtn: 'ایڈمن / آپریشنز',
    reset3DView: '3D منظر ری سیٹ کریں',
    dashEyebrow: 'پیش گوئی اسنیپ شاٹ // آل پاکستان ERA5 (787/787)',
    dashTitle: 'آپریشنز ڈیش بورڈ',
    liveSynced: 'پیش گوئی اسنیپ شاٹ',
    demoOverride: 'نقل (سمیولیشن) — یہ پیش گوئی نہیں ہے',
    syncNow: '↻ ڈیٹا تازہ کریں',
    criticalHighZones: 'معمول سے زیادہ درجہ حرارت والے زونز',
    severeRanking: 'مقامی معمول سے سب سے بڑا فرق، اگلے 7 دن (نسبتی پیمانہ، خطرے کی درجہ بندی نہیں)',
    rankingTitleForecast: 'مقامی معمول سے سب سے بڑا فرق، اگلے 7 دن (نسبتی پیمانہ، خطرے کی درجہ بندی نہیں)',
    rankingTitleRailTemp: 'سب سے زیادہ ماڈل شدہ ریل درجہ حرارت کے تخمینے، اگلے 7 دن (حقیقی پیمائش نہیں، فارمولا غیر مستند)',
    rankingTitleHistorical: 'تاریخی حرارتی نمائش کی درجہ بندی، 1991–2020 بیس لائن (نسبتی نیٹ ورک رینک، خطرے کی درجہ بندی نہیں)',
    staleBannerPrefix: 'پیش گوئی کا ڈیٹا پرانا ہو چکا ہے',
    top5: 'ٹاپ 5',
    top10: 'ٹاپ 10',
    focus3D: 'نقشے پر دیکھیں',
    coolFallbackNote: 'موجودہ ونڈو میں کوئی زون مقامی معمول سے اوپر نہیں — سب سے زیادہ ریڈنگ والے زونز نیچے درج ہیں۔',
    opsConsoleTitle: 'گورننس اور آپریشنز کنسول',
    tabAccounts: 'اکاؤنٹس اور لاگ اِن',
    tabAudit: 'آڈٹ لاگ',
    tabActivity: 'سرگرمی لاگ',
    tabUptime: 'پروبز اور بیک اپ',
    noPublicSignup: 'صرف ایڈمن اکاؤنٹس بنا سکتا ہے۔ عوامی رجسٹریشن بند ہے۔',
    heroHeadline: 'پاکستان کے نقشہ شدہ ریلوے نیٹ ورک پر نسبتی حرارتی نمائش', // Needs native review
    heroLead: 'پاکستان تھرمو ریل انجن 787 ریلوے سیلز اور 10,216 ٹریک حصوں پر 7 دن کی Open-Meteo روزانہ اوسط پیش گوئی کا مقامی 1991–2020 ERA5 موسمی معمول سے موازنہ کرتا ہے، اور تجرباتی ریل درجہ حرارت فارمولے اور بلندی کی حدود کو شفافیت کے ساتھ واضح کرتا ہے۔', // Needs native review
    heroCtaMap: 'نقشہ کھولیں', // Needs native review
    heroCtaDash: 'آپریشنز ٹیبل پر جائیں', // Needs native review
    flapBaselineLabel: 'موسمی بیس لائن', // Needs native review
    flapCellsLabel: 'گرڈ کوریج', // Needs native review
    flapSegmentsLabel: 'نقشہ شدہ ٹریک حصے', // Needs native review
    flapHorizonLabel: 'پیش گوئی کی مدت', // Needs native review
    whatWeDoTitle: 'ہم کیا کرتے ہیں', // Needs native review
    whatWeDoBody: 'پاکستان کے ہر ریلوے سیل کو قریب ترین ERA5 گرڈ پوائنٹ (1991–2020 روزانہ اوسط معمول، صفر فال بیک سیلز) سے جوڑا گیا ہے۔ ہر 7 دن کی Open-Meteo پیش گوئی کے لیے گرڈ پوائنٹ کی بلندی پر مقامی Z-اسکور نکالا جاتا ہے، مئی تا جون کی موسمی حد لاگو کی جاتی ہے، اور ساتھ تجرباتی ماڈل شدہ ریل درجہ حرارت کا تخمینہ دیا جاتا ہے (فارمولا غیر مستند؛ صرف رنگ پیمانہ، حدیں نہیں)۔', // Needs native review
    whyWeDoItTitle: 'ہم یہ کیوں کرتے ہیں', // Needs native review
    whyWeDoItBody: 'شدید گرمی سندھ، بلوچستان، پنجاب اور خیبر پختونخوا کے ریل کوریڈورز کو یکساں متاثر نہیں کرتی، جبکہ عمومی ٹولز نسبتی اعداد کو خطرے کے الارم کے طور پر دکھاتے ہیں۔ یہ پروٹوٹائپ ہر قدر کا ماخذ، مدت اور بلندی واضح رکھتا ہے، معلوم حدود (غیر اصلاح شدہ ماڈل جھکاؤ، تقریباً 6% سیلز پر بلندی کا فرق، اور فیز A2 آڈٹ میں صفر مصدقہ ریل بکلنگ واقعات) سامنے رکھتا ہے، اور مصنوعی گرمی کے مظاہرے کو واضح طور پر سمولیشن کے طور پر دکھاتا ہے۔', // Needs native review
    techArchTitle: 'پائپ لائن اور گرڈ ڈھانچہ', // Needs native review
    techArchBody: 'پائتھن پائپ لائن پاکستان کے 787 ریلوے سیلز کو 305 منفرد ERA5 گرڈ پوائنٹس (820 کوآرڈینیٹس میں سے) سے 1991–2020 کے روزانہ اوسط معمول، Z-اسکور اور مئی تا جون P95 حد کے ساتھ جوڑتی ہے، اور forecast.json کے ساتھ 10,216 ٹریک حصوں (7,852.7 کلومیٹر) پر مشتمل GeoJSON فراہم کرتی ہے۔', // Needs native review
    techProvTitle: 'ڈیٹا ماخذ، حدود اور سمولیشن موڈ', // Needs native review
    techProvBody: 'ہر ٹریک حصے کے ساتھ ماخذ، مدت اور ماڈل شدہ یا پیمائش شدہ حیثیت درج ہے۔ تمام 787 سیلز مقامی ERA5 بیس لائن استعمال کرتے ہیں (صفر فال بیک)۔ تقریباً 6% سیلز پر بلندی کا فرق ممکن ہے، ماڈل جھکاؤ غیر اصلاح شدہ ہے، T_rail تجرباتی غیر مستند فارمولا ہے، اور سمولیشن فعال ہونے پر واضح بینر دکھایا جاتا ہے۔', // Needs native review
    techNavTitle: 'نیویگیشن اور مناظر', // Needs native review
    techNavBody: 'ہیرو صفحے سے آغاز کریں، انٹرایکٹو نقشہ (index.html) کھولیں یا آپریشنز ڈیش بورڈ (dashboard.html) پر نیٹ ورک خلاصہ اور ٹاپ 10 فہرست دیکھیں۔ دونوں صفحات پر اردو/انگریزی اور سمولیشن حالت مشترک ہے، جبکہ GitHub Actions، مقامی PowerShell اسکرپٹ اور SQLite بیک اینڈ ڈیٹا ریفریش اور گورننس سنبھالتے ہیں۔', // Needs native review
    footerScope: 'پاکستان کے لیے ریلوے حرارتی فرق اور پیش گوئی کا تحقیقی پروٹوٹائپ؛ صرف نسبتی درجے اور تجرباتی T_rail پیمانہ۔', // Needs native review
    footerHero: 'ہیرو', // Needs native review
    footerSimNote: 'فعال ہونے پر سمولیشن — پیش گوئی نہیں', // Needs native review
    tiers: {
      strong_anomaly: 'معمول سے کافی زیادہ',
      elevated_anomaly: 'معمول سے زیادہ',
      mild_anomaly: 'معمول سے قدرے زیادہ',
      near_normal: 'معمول کے قریب',
      critical_cwr_stress: 'ماڈل شدہ تخمینہ',
      high_cwr_stress: 'ماڈل شدہ تخمینہ',
      watch_cwr: 'ماڈل شدہ تخمینہ',
      normal_thermal: 'ماڈل شدہ تخمینہ',
      extreme: 'سب سے اوپری حصہ',
      high: 'اگلا حصہ',
      elevated: 'اگلا حصہ',
      moderate: 'نچلا حصہ',
    },
  },
};

export function getStoredLang() {
  try {
    const v = localStorage.getItem('thermorail_lang');
    return v === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

export function setStoredLang(lang) {
  try {
    localStorage.setItem('thermorail_lang', lang);
  } catch {
    // ignore storage errors
  }
}

const URDU_FONT_LINK_ID = 'thermorail-noto-nastaliq-font';

function ensureUrduFontLoaded() {
  if (document.getElementById(URDU_FONT_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = URDU_FONT_LINK_ID;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap';
  document.head.appendChild(link);
}

export function applyDocumentDirection(lang) {
  const isUr = lang === 'ur';
  document.documentElement.lang = isUr ? 'ur' : 'en';
  document.documentElement.dir = isUr ? 'rtl' : 'ltr';
  document.body.classList.toggle('rtl-mode', isUr);
  if (isUr) ensureUrduFontLoaded();
}
