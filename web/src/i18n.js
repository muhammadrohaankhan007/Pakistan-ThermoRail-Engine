/**
 * Bilingual Localization Module (English LTR / Urdu RTL)
 * Pakistan-ThermoRail-Engine
 */

export const TRANSLATIONS = {
  en: {
    appTitle: 'Pakistan ThermoRail',
    appSubtitle: '1991–2020 ERA5 Relative Anomaly & Modeled Rail Steel Temp (T_rail)',
    headerTag: 'ALL-PAKISTAN ERA5 (787/787)',
    demoHot: 'Simulate heatwave',
    exitDemo: 'Exit simulation',
    demoBadge: 'SIMULATION - not a forecast',
    simBannerText: 'SIMULATION - not a forecast. Displaying synthetic hot-spell values for demonstration.',
    opMetricMode: 'Map Lens',
    modeForecast: 'Forecast (7-Day)',
    modeRailTemp: 'Rail Temp (T_rail, modeled)',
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
    appTitle: 'پاکستان تھرمو ریل',
    appSubtitle: '1991–2020 موسمیاتی انحراف اور ماڈل شدہ ریل اسٹیل درجہ حرارت (T_rail)',
    headerTag: 'آل پاکستان ERA5 (787/787)',
    demoHot: 'گرمی کی نقل چلائیں',
    exitDemo: 'نقل بند کریں',
    demoBadge: 'نقل (سمیولیشن) — یہ پیش گوئی نہیں ہے',
    simBannerText: 'نقل (سمیولیشن) — یہ پیش گوئی نہیں ہے۔ نمائش کے لیے مصنوعی گرمی کا ڈیٹا دکھایا جا رہا ہے۔',
    opMetricMode: 'نقشہ میٹرک موڈ',
    modeForecast: 'پیش گوئی (7 دن)',
    modeRailTemp: 'ریل درجہ حرارت (T_rail، ماڈل شدہ)',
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

export function applyDocumentDirection(lang) {
  const isUr = lang === 'ur';
  document.documentElement.lang = isUr ? 'ur' : 'en';
  document.documentElement.dir = isUr ? 'rtl' : 'ltr';
  document.body.classList.toggle('rtl-mode', isUr);
}
