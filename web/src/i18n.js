/**
 * Bilingual Localization Module (English LTR / Urdu RTL)
 * Pakistan-ThermoRail-Engine
 */

export const TRANSLATIONS = {
  en: {
    appTitle: 'Pakistan ThermoRail',
    appSubtitle: '1991–2020 ERA5 Anomaly & Physical Rail Steel Temp (T_rail)',
    headerTag: 'ALL-PAKISTAN ERA5 (787/787)',
    demoHot: 'DEMO HOT',
    exitDemo: 'EXIT DEMO',
    demoBadge: 'DEMO MODE ACTIVE (?demo=hot)',
    opMetricMode: 'Operational Metric Mode',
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
    anomalyTiers: 'Anomaly Tiers',
    cwrTiers: 'CWR Thermal Stress Tiers',
    histTiers: 'Historical Exposure Tiers',
    uncheckFilter: 'Uncheck to filter',
    networkSummary: 'Network Summary',
    dualLayerTitle: 'Dual-Layer Analytical Architecture',
    disclaimerStat: 'Z-scores denote statistical deviations relative to 1991–2020 normal, not deterministic track-failure thresholds.',
    disclaimerRail: 'T_rail assumes dark oxidized steel (α=0.80) on unshaded ballast and is not a substitute for in-situ trackside rail thermometers.',
    riskDashboardBtn: 'Risk Dashboard',
    adminOpsBtn: 'Admin / Ops',
    reset3DView: 'Reset 3D View',
    dashEyebrow: 'LIVE-SYNCED MONITOR',
    dashTitle: 'Operational Risk Dashboard',
    liveSynced: 'LIVE SYNCED',
    demoOverride: 'DEMO HOT OVERRIDE',
    syncNow: '↻ Sync Now',
    criticalHighZones: 'Critical & High-Risk Zones',
    severeRanking: 'Severe Warning Ranking',
    top5: 'Top 5',
    top10: 'Top 10',
    focus3D: 'Focus 3D',
    coolFallbackNote: 'No severe alerts active in current window — ranking highest-reading zones below.',
    opsConsoleTitle: 'Governance & Operations Console',
    tabAccounts: 'Auth & Accounts',
    tabAudit: 'Audit Log',
    tabActivity: 'Activity Log',
    tabUptime: 'Uptime & Backups',
    noPublicSignup: 'Admin-only provisioning. Public self-registration is disabled.',
    tiers: {
      strong_anomaly: 'Strong Anomaly',
      elevated_anomaly: 'Elevated Anomaly',
      mild_anomaly: 'Mild Anomaly',
      near_normal: 'Near Normal',
      critical_cwr_stress: 'Critical CWR Stress (≥65°C)',
      high_cwr_stress: 'High CWR Stress (≥58°C)',
      watch_cwr: 'Watch CWR (≥50°C)',
      normal_thermal: 'Normal Thermal (<50°C)',
      extreme: 'Extreme',
      high: 'High',
      elevated: 'Elevated',
      moderate: 'Moderate',
    },
  },
  ur: {
    appTitle: 'پاکستان تھرمو ریل',
    appSubtitle: '1991–2020 موسمیاتی انحراف اور ریل اسٹیل درجہ حرارت (T_rail)',
    headerTag: 'آل پاکستان ERA5 (787/787)',
    demoHot: 'گرمی ڈیمو',
    exitDemo: 'ڈیمو بند کریں',
    demoBadge: 'ڈیمو موڈ فعال ہے (?demo=hot)',
    opMetricMode: 'آپریشنل میٹرک موڈ',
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
    anomalyTiers: 'حرارتی انحراف کے درجات',
    cwrTiers: 'CWR ریل حرارتی دباؤ کے درجات',
    histTiers: 'تاریخی حرارتی درجات',
    uncheckFilter: 'فلٹر کے لیے نشان ہٹائیں',
    networkSummary: 'نیٹ ورک خلاصہ',
    dualLayerTitle: 'دوہرا تجزیاتی نظام',
    disclaimerStat: 'Z-اسکور 1991–2020 کے اوسط سے شماریاتی فرق ظاہر کرتے ہیں، یہ ٹریک کی ناکامی کی حتمی حد نہیں ہیں۔',
    disclaimerRail: 'T_rail ایک ماڈل شدہ تخمینہ ہے اور ٹریک پر لگے حقیقی ریل تھرمامیٹر کا متبادل نہیں ہے۔',
    riskDashboardBtn: 'رسک ڈیش بورڈ',
    adminOpsBtn: 'ایڈمن / آپریشنز',
    reset3DView: '3D منظر ری سیٹ کریں',
    dashEyebrow: 'لائیو سنک مانیٹر',
    dashTitle: 'آپریشنل رسک ڈیش بورڈ',
    liveSynced: 'لائیو سنک',
    demoOverride: 'ڈیمو موڈ فعال',
    syncNow: '↻ ابھی سنک کریں',
    criticalHighZones: 'شدید اور زیادہ خطرے والے زونز',
    severeRanking: 'شدید انتباہ کی درجہ بندی',
    top5: 'ٹاپ 5',
    top10: 'ٹاپ 10',
    focus3D: '3D فوکس',
    coolFallbackNote: 'موجودہ ونڈو میں کوئی شدید انتباہ نہیں — سب سے زیادہ درجہ حرارت والے زونز نیچے درج ہیں۔',
    opsConsoleTitle: 'گورننس اور آپریشنز کنسول',
    tabAccounts: 'اکاؤنٹس اور لاگ اِن',
    tabAudit: 'آڈٹ لاگ',
    tabActivity: 'سرگرمی لاگ',
    tabUptime: 'اپ ٹائم اور بیک اپ',
    noPublicSignup: 'صرف ایڈمن اکاؤنٹس بنا سکتا ہے۔ عوامی رجسٹریشن بند ہے۔',
    tiers: {
      strong_anomaly: 'شدید انحراف',
      elevated_anomaly: 'بلند انحراف',
      mild_anomaly: 'ہلکا انحراف',
      near_normal: 'معمول کے قریب',
      critical_cwr_stress: 'انتہائی CWR دباؤ (≥65°C)',
      high_cwr_stress: 'شدید CWR دباؤ (≥58°C)',
      watch_cwr: 'نگرانی CWR (≥50°C)',
      normal_thermal: 'معمول کا درجہ حرارت (<50°C)',
      extreme: 'انتہائی',
      high: 'زیادہ',
      elevated: 'بلند',
      moderate: 'معتدل',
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
