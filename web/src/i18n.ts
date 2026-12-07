/**
 * Interface strings, in Arabic.
 *
 * These are ordinary modern-Arabic UI labels written for this application.
 * They are *not* Quranic text: no verse, and no word of a verse, appears in
 * this file. Verse text reaches the screen only by being copied out of the
 * Tanzil file by the pipeline (see panel.ts).
 */

export const UI = {
  title: "خريطة القرآن الذهنية",
  searchHint: "الجذر · بالعربية أو بحروف بكوالتر",

  // panel headings
  rootEyebrow: "جذر",
  themeEyebrow: "عصبون موضوعي",
  verseEyebrow: (root: string) => `آية · تشترك في الجذر ${root}`,
  close: "إغلاق",

  // statistics
  occurrences: "عدد المواضع",
  verses: "الآيات",
  versesTotal: "مجموع الآيات",
  themeNeurons: "العصبونات الموضوعية",
  buckwalter: "بحروف بكوالتر",
  sharedVerses: "الآيات المشتركة",
  scoreCount: "العدد المحتسب (بحدٍّ لكل سورة)",
  pmi: "المعلومات المتبادلة",
  score: "الدرجة",

  // sections
  derivedForms: "الصيغ المشتقة في المدونة",
  versesWithBothRoots: (n: number) => `الآيات التي تجمع الجذرين (${n})`,
  tanzilNote: "النص كما نشره مشروع تنزيل بالرسم العثماني، دون تعديل.",

  // status line
  loading: (root: string) => `جارٍ تحميل ${root} …`,
  prompt: "اكتب جذرًا عربيًا في الأعلى لعرض خريطته.",
  noNeighbours: (root: string) =>
    `الجذر ${root} ليس له جار يتجاوز الحد الأدنى للاقتران.`,
  notInIndex: (root: string, count: number) =>
    `لم نجد الجذر ${root} ضمن ${count} جذرًا في الفهرس.`,
  didYouMean: "هل تقصد؟",
  tryAnother: "جرّب جذرًا آخر من خانة البحث في الأعلى.",
  noData:
    "لا توجد بيانات، فلا يُعرض شيء — هذا التطبيق لا يستبدل النص بنصٍّ بديل أبدًا.",
  cannotShow: (root: string, detail: string) =>
    `تعذّر عرض ${root}: ${detail}`,

  // accessibility
  mapLabel: (root: string) => `الخريطة الذهنية للجذر ${root}`,
  verseLabel: (key: string) => `الآية ${key}`,
  themeLabel: (root: string) => `الجذر الموضوعي ${root}`,
  rootLabel: (root: string) => `الجذر ${root}`,
} as const;
