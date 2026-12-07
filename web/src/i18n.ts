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

  // revelation timeline
  timelineTitle: "ترتيب النزول",
  timelineAria: "شريط ترتيب النزول، من 1 إلى 114",
  play: "تشغيل",
  pause: "إيقاف",
  stepForward: "خطوة إلى الأمام",
  reset: "إعادة",
  showAll: "الكل",
  meccan: "مكية",
  medinan: "مدنية",
  revealedCount: (meccan: number, medinan: number) =>
    `مكية: ${meccan} · مدنية: ${medinan}`,
  atSura: (order: number, name: string) => `${order}/114 · ${name}`,
  timelineNote:
    "الترتيب على مستوى السور، وفق ترتيب النزول في المصحف المصري كما ينشره" +
    " مشروع تنزيل. وقد اختلف العلماء في تفاصيله، ولا يُقصد به ترتيب الآيات.",

  // compare mode
  compareWith: "قارن بجذر آخر…",
  compareEyebrow: "مقارنة",
  compareTitle: (a: string, b: string) => `${a} · ${b}`,
  sharedVersesCount: (n: number) => `الآيات التي تجمع الجذرين (${n})`,
  noShared: "لا توجد آية تجمع الجذرين.",
  occurrencesOf: (root: string) => `مواضع ${root}`,
  versesOf: (root: string) => `آيات ${root}`,
  compareAria: (a: string, b: string) => `مقارنة بين الجذرين ${a} و${b}`,
  sharedVerseLabel: (key: string) => `آية مشتركة ${key}`,
  exitCompare: "إنهاء المقارنة",

  // mutashabihat
  similarEyebrow: "المتشابهات",
  similarTitle: "الآيات المتشابهة",
  similarNav: "المتشابهات",
  similarIntro: (verses: number, pairs: number) =>
    `${verses} آية تشبه آيات أخرى، في ${pairs} مقارنة. اختر سورة لتصفّح متشابهاتها.`,
  versesWithLookalikes: (n: number) => `${n} آية لها نظائر`,
  lookalikeCount: (n: number) => `${n} نظير`,
  backToSuras: "← كل السور",
  backToSura: "← آيات السورة",
  comparedWith: (other: string, pct: number, edits: number) =>
    `مقارنة مع ${other} — تشابه ${pct}% · ${edits} اختلافًا`,
  repeatedVerse: (n: number) => `هذه الآية مكررة حرفيًا في ${n} موضع آخر.`,
  rootsInThisVerse: "جذور هذه الآية",
  noLookalikes: (key: string) => `لا نظائر معروفة للآية ${key}.`,
  verseMissing: (key: string) => `تعذّر تحميل نص الآية ${key}.`,

  // practice
  practiceEyebrow: "تدريب",
  practiceStart: "ابدأ التدريب",
  practiceQuestion: (ref: string) => `أي الكلمتين في ${ref}؟`,
  practiceScore: (right: number, wrong: number) =>
    `صحيح: ${right} · خطأ: ${wrong}`,
  practiceRight: "صحيح.",
  practiceWrong: (other: string) => `خطأ — هذه كلمة ${other}.`,
  practiceBack: "← رجوع إلى المقارنة",

  // people
  peopleEyebrow: "الأشخاص",
  peopleTitle: "الأشخاص في القرآن",
  peopleNav: "الأشخاص",
  categoryLabel: (id: string) =>
    id === "prophet"
      ? "الأنبياء"
      : id === "person"
        ? "أشخاص آخرون"
        : "الملائكة والغيب",
  mentionCount: (n: number) => `${n} آية تذكره`,
  mentionsLabel: "المواضع التي يُذكر فيها",
  translitLabel: "بالحروف اللاتينية",
  scopeVerses: "آيات النطاق",
  passagesLabel: "المقاطع",
  aliasesLabel: "أسماء أخرى",
  characteristicRoots: "الجذور المميِّزة",
  noCharacteristicRoots: "لا جذور مميِّزة في هذا النطاق بعد.",
  scoreLabel: (n: number) => `الدرجة ${n.toFixed(1)}`,
  backToPeople: "← كل الأشخاص",
  backToPerson: (name: string) => `← ${name}`,
  openRootMap: (root: string) => `افتح خريطة ${root}`,
  rootNotInScope: (root: string, name: string) =>
    `الجذر ${root} ليس ضمن الجذور المميِّزة لـ${name} في هذا النطاق.`,
  versesWithRoot: (n: number) => `الآيات (${n})`,
  peopleStrip: "أشخاص",
  passageNote:
    "المقاطع نطاقات منتقاة بمراجعة بشرية، وحدودها قابلة للنقاش. تُحتسب" +
    " المقاطع المراجَعة فقط.",
  passageNoteDrafts:
    "يُعرض الآن نطاق المسوّدات (drafts=1): حدود هذه المقاطع مولّدة آليًا" +
    " ولم تُراجَع بعد.",
  noReviewedPassages: (drafts: number) =>
    `لم تُراجَع أي مقاطع بعد، فالنطاق الحالي مبني على مواضع الاسم فقط.` +
    ` توجد ${drafts} مسوّدة؛ أضف ?drafts=1 لعرضها.`,
  peopleAria: "شبكة الأشخاص المذكورين في القرآن",
  personAria: (name: string) => `خريطة ${name}`,

  // accessibility
  similarAria: (key: string) => `شبكة الآيات المشابهة للآية ${key}`,
  mapLabel: (root: string) => `الخريطة الذهنية للجذر ${root}`,
  verseLabel: (key: string) => `الآية ${key}`,
  themeLabel: (root: string) => `الجذر الموضوعي ${root}`,
  rootLabel: (root: string) => `الجذر ${root}`,
} as const;
