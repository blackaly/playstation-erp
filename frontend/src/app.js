const api = {
  async get(path) {
    return request(path);
  },
  async post(path, body) {
    return request(path, { method: "POST", body: JSON.stringify(body) });
  },
  async patch(path, body) {
    return request(path, { method: "PATCH", body: JSON.stringify(body) });
  },
  async delete(path) {
    return request(path, { method: "DELETE" });
  }
};

function getAppMode() {
  const mode = new URLSearchParams(window.location.search).get("app");
  return mode === "admin" ? "admin" : "pos";
}

const APP_MODE = getAppMode();
const THEME_ICONS = {
  // Sun shown while in dark mode (the action: switch to light), moon while in light.
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>'
};

function themeIcon(name) {
  return `<span class="nav-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${THEME_ICONS[name]}</svg></span>`;
}

// Password reveal. The icon shows the action rather than the current state:
// an open eye while hidden means "show it", a struck-through eye means
// "hide it again", which is the convention people already expect.
const REVEAL_ICONS = {
  show: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  hide: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.6 3.7M6.6 6.6A18.5 18.5 0 0 0 2 12s3.6 7 10 7a10.9 10.9 0 0 0 5.4-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m2 2 20 20"/></svg>'
};

function setupPasswordReveal(button, input) {
  if (!button || !input) return;
  const paint = () => {
    const hidden = input.type === "password";
    button.innerHTML = REVEAL_ICONS[hidden ? "show" : "hide"];
    const label = t(hidden ? "showPassword" : "hidePassword");
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-pressed", String(!hidden));
  };
  button.addEventListener("click", () => {
    input.type = input.type === "password" ? "text" : "password";
    paint();
    input.focus();
  });
  // Never leave a password on screen once the form is done with.
  input.form?.addEventListener("submit", () => {
    input.type = "password";
    paint();
  });
  button.dataset.revealPaint = "1";
  return paint;
}

const repaintLoginReveal = setupPasswordReveal(
  document.getElementById("loginPasswordToggle"),
  document.getElementById("loginPassword")
);

const APP_PAGES = {
  pos: new Set(["dashboard"]),
  admin: new Set(["inventory", "reports", "playstationReport", "itemsSales", "itemsBalance", "purchases", "expenses", "settings"])
};

function getDefaultPage() {
  return APP_MODE === "admin" ? "inventory" : "dashboard";
}

// Carry the owner token when admin opens in a separate window
const _adminHashToken = (() => {
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    const t = p.get("adminToken");
    if (t) history.replaceState(null, "", location.pathname + location.search);
    return t || "";
  } catch { return ""; }
})();

const state = {
  activePage: getDefaultPage(),
  appMode: APP_MODE,
  adminMode: false,
  posSession: null,
  language: localStorage.getItem("language") || "ar",
  stationSearch: "",
  theme: localStorage.getItem("appTheme") || "dark",
  token: _adminHashToken || localStorage.getItem("authToken") || "",
  user: null,
  saleType: "cash",
  saleCart: [],
  inventorySearch: "",
  consoleFilter: "all",
  devices: [],
  categories: [],
  products: [],
  users: [],
  suppliers: [],
  ledger: [],
  orders: [],
  activeShift: null,
  shifts: [],
  includeActiveSessions: true,
  selectedShiftReport: null,
  receiptSettings: null,
  pendingReceiptLogo: null,
  lastReceipt: null,
  limitNotice: null,
  lowStockNotice: null,
  expenses: [],
  license: null
};

const licenseScreen = document.getElementById("licenseScreen");
const licenseForm = document.getElementById("licenseForm");
const licenseError = document.getElementById("licenseError");
const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const topbar = document.getElementById("topbar");
const appShell = document.getElementById("appShell");
const currentUserName = document.getElementById("currentUserName");
const currentUserRole = document.getElementById("currentUserRole");
const navUserName = document.getElementById("navUserName");
const navUserRole = document.getElementById("navUserRole");
const navAvatar = document.getElementById("navAvatar");
const shiftDurationEl = document.getElementById("shiftDuration");
const activeRevenueEl = document.getElementById("activeRevenue");
const stationSummaryEl = document.getElementById("stationSummary");
const consoleOrganizerEl = document.getElementById("consoleOrganizer");
const managedConsoleOrganizerEl = document.getElementById("managedConsoleOrganizer");
const roomsEl = document.getElementById("rooms");
const managedRoomsEl = document.getElementById("managedRooms");
const managedUsersEl = document.getElementById("managedUsers");
const categoriesEl = document.getElementById("categories");
const productsEl = document.getElementById("products");
const saleProductsEl = document.getElementById("saleProducts");
const saleCartEl = document.getElementById("saleCart");
const saleTotalEl = document.getElementById("saleTotal");
const saleStatusEl = document.getElementById("saleStatus");
const submitSaleBtn = document.getElementById("submitSaleBtn");
const printReceiptBtn = document.getElementById("printReceiptBtn");
const receiptReadyDialog = document.getElementById("receiptReadyDialog");
const receiptLogoInput = document.getElementById("receiptLogoInput");
const receiptLogoName = document.getElementById("receiptLogoName");
const receiptLogoPreview = document.getElementById("receiptLogoPreview");
const receiptLogoStatus = document.getElementById("receiptLogoStatus");
const saleRoomFieldEl = document.getElementById("saleRoomField");
const saleSessionEl = document.getElementById("saleSession");
const ledgerEl = document.getElementById("ledger");
const shiftCountDialog = document.getElementById("shiftCountDialog");
const ordersEl = document.getElementById("orders");
const startDialog = document.getElementById("startDialog");
const roomDialog = document.getElementById("roomDialog");
const closeDialog = document.getElementById("closeDialog");
const productDialog = document.getElementById("productDialog");
const userDialog = document.getElementById("userDialog");
const userDialogStatus = document.getElementById("userDialogStatus");
const menuBtn = document.getElementById("menuBtn");
const sideNav = document.getElementById("sideNav");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const languageSelect = document.getElementById("languageSelect");
const connectionEl = document.getElementById("connection");
const clockEl = document.getElementById("clock");
const limitNoticeEl = document.getElementById("limitNotice");
const limitNoticeMessageEl = document.getElementById("limitNoticeMessage");
const limitNoticeOpenBtn = document.getElementById("limitNoticeOpenBtn");
const limitNoticeDismissBtn = document.getElementById("limitNoticeDismissBtn");
const lowStockNoticeEl = document.getElementById("lowStockNotice");
const lowStockNoticeMessageEl = document.getElementById("lowStockNoticeMessage");
const lowStockNoticeOpenBtn = document.getElementById("lowStockNoticeOpenBtn");
const lowStockNoticeDismissBtn = document.getElementById("lowStockNoticeDismissBtn");
const lowStockBadgeEl = document.getElementById("lowStockBadge");
const sessionTypeEl = document.getElementById("sessionType");
const sessionModeEl = document.getElementById("sessionMode");
const durationFieldEl = document.getElementById("durationField");
const durationMinutesEl = document.getElementById("durationMinutes");
const ratePreviewEl = document.getElementById("ratePreview");
const adminAccessDialog = document.getElementById("adminAccessDialog");
const adminAccessForm = document.getElementById("adminAccessForm");
const adminAccessError = document.getElementById("adminAccessError");
const billReportFiltersEl = document.getElementById("billReportFilters");
const billReportSummaryEl = document.getElementById("billReportSummary");
const exportBillReportBtn = document.getElementById("exportBillReportBtn");
const alarmedSessions = new Set();
// Matches TOTAL_OVERRIDE_MAX_DELTA in backend/src/modules/sessions.js (piasters).
const TOTAL_OVERRIDE_MAX_DELTA_MINOR = 250;
const notifiedLowStockIds = new Set();
let lastBillReport = null;
let lastPurchaseReport = null;
let lastItemsSalesReport = null;
let lastItemsBalanceReport = null;
let lastProfitLossReport = null;
let lastPlaystationReport = null;

const translations = {
  ar: {
    appTitle: "كافيه بلايستيشن",
    loginTitle: "تسجيل الدخول",
    loginSubtitle: "أدخل بيانات حسابك للوصول إلى النظام",
    licenseActivation: "تفعيل الترخيص",
    licenseTitle: "أدخل كود الترخيص",
    licenseSubtitle: "هذا النظام محمي ولا يمكن استخدامه بدون كود ترخيص صالح من رقمنة.",
    licenseCode: "كود الترخيص",
    activateLicense: "تفعيل",
    invalidLicense: "كود الترخيص غير صحيح أو منتهي.",
    showPassword: "إظهار كلمة المرور",
    hidePassword: "إخفاء كلمة المرور",
    licensedSoftware: "برنامج مرخّص",
    licenseHeroTitle: "فعّل نسختك",
    licenseHeroSubtitle: "أدخل الكود الذي استلمته من رقمنة لبدء استخدام النظام.",
    licensePointOneTitle: "جهاز واحد",
    licensePointOne: "الكود مرتبط بهذا الجهاز.",
    licensePointTwoTitle: "دعم مستمر",
    licensePointTwo: "تحديثات ومساندة من رقمنة.",
    loginHeroTitle: "أدر الكافيه بالكامل",
    loginHeroSubtitle: "الجلسات والمخزون والورديات في مكان واحد.",
    systemReady: "النظام جاهز لبدء الوردية",
    secureAccess: "دخول آمن",
    authorizedOnly: "مخصص للموظفين المصرح لهم فقط",
    username: "اسم المستخدم",
    password: "كلمة المرور",
    login: "دخول",
    logout: "خروج",
    owner: "مالك / مدير",
    cashier: "موظف / كاشير",
    invalidLogin: "اسم المستخدم أو كلمة المرور غير صحيحة",
    adminOnlyApp: "برنامج الإدارة مخصص للمالك فقط.",
    permissionDenied: "ليس لديك صلاحية لتنفيذ هذا الإجراء",
    connecting: "جاري الاتصال...",
    connected: "الاتصال المباشر يعمل",
    disconnected: "غير متصل، جاري إعادة المحاولة",
    dashboard: "لوحة التحكم",
    posSystem: "نظام الكافيه",
    cafePos: "نقطة بيع الكافيه",
    inventoryLedger: "سجل المخزون",
    shiftReports: "تقارير الورديات",
    shiftInventory: "جرد الوردية",
    startShift: "بدء وردية",
    closeShift: "إغلاق الوردية",
    exportPdf: "تصدير PDF",
    shiftHistory: "سجل الورديات",
    noActiveShift: "لا توجد وردية نشطة",
    activeShiftBy: "الوردية النشطة بواسطة",
    openingInventory: "جرد بداية الوردية",
    closingInventory: "جرد نهاية الوردية",
    openingCountHelp: "أدخل الكمية الفعلية لكل صنف لبدء الوردية.",
    closingCountHelp: "أدخل الكمية الفعلية لكل صنف لإغلاق الوردية وحساب العجز.",
    shiftCountReadOnlyHelp: "هذه كميات المخزون الحالية للعرض فقط. لا يمكنك تعديلها — فقط المالك يستطيع ذلك.",
    item: "الصنف",
    openingQuantity: "الافتتاحي",
    addedQuantity: "المضاف",
    soldQuantity: "المباع / المستخدم",
    expectedQuantity: "المتبقي المتوقع",
    closingQuantity: "الختامي",
    difference: "الفرق",
    shortage: "العجز",
    responsibleEmployee: "الموظف المسؤول",
    startDate: "من تاريخ",
    endDate: "إلى تاريخ",
    startHour: "من الساعة (اختياري)",
    endHour: "إلى الساعة (اختياري)",
    openingTimeFilter: "وقت الفتح من",
    closingTimeFilter: "وقت الإغلاق إلى",
    applyFilters: "تطبيق",
    resetFilters: "إعادة ضبط",
    exportFilteredPdf: "تصدير النتائج PDF",
    noMatchingShifts: "لا توجد ورديات مطابقة للفلاتر.",
    activeSessions: "الجلسات النشطة",
    activeSession: "جلسة نشطة",
    excludeActiveSessions: "استبعاد الجلسات النشطة",
    includeActiveSessions: "تضمين الجلسات النشطة",
    playstationSessions: "جلسات البلايستيشن",
    sessionsCount: "عدد الجلسات",
    sessionNumber: "جلسة",
    noShiftSessions: "لا توجد جلسات بلايستيشن ضمن وقت الوردية.",
    shiftReportsDescription: "تقارير منظمة حسب تواريخ فتح وإغلاق الوردية.",
    openingDateRange: "نطاق تاريخ فتح الوردية",
    closingDateRange: "نطاق تاريخ إغلاق الوردية",
    includeCurrentlyOpenSessions: "تضمين الجلسات المفتوحة حاليا",
    searchAndExport: "بحث وفتح التقرير",
    printSavePdf: "طباعة / حفظ PDF",
    lightBackgroundMode: "خلفية فاتحة",
    darkBackgroundMode: "خلفية داكنة",
    lightMode: "الوضع الفاتح",
    darkMode: "الوضع الداكن",
    settings: "الإعدادات",
    stationGrid: "شبكة الأجهزة",
    activeShift: "الوردية النشطة",
    totalActiveRevenue: "إجمالي الإيراد النشط",
    stationSummary: "متاح {available} · نشط {active} · متوقف {paused} · غير متصل {offline}",
    startOpen: "وقت مفتوح",
    startFixed: "وقت محدد",
    addOrder: "إضافة طلب",
    returnItem: "إرجاع قطعة",
    returnItemConfirm: "سيتم إرجاع قطعة واحدة من {item} إلى المخزون وخصمها من حساب الغرفة. هل تريد المتابعة؟",
    closeAndBill: "إغلاق وحساب",
    closeWithoutRevenue: "إغلاق بدون إيراد",
    closeWithoutRevenueConfirm: "سيتم إغلاق الجلسة واستبعاد اللعب وطلبات الغرفة من الإيراد. هل تريد المتابعة؟",
    switchToSingle: "تحويل إلى فردي",
    switchToMulti: "تحويل إلى جماعي",
    singleTime: "وقت الفردي",
    multiTime: "وقت الجماعي",
    currentMode: "النمط الحالي",
    previousMode: "النمط السابق",
    hourlyPrice: "سعر الساعة",
    modeAmountDue: "المستحق",
    modeSwitchAmountConfirm: "المبلغ المستحق لنمط {mode} حتى الآن هو {amount} ({rate}/ساعة). هل تريد التحويل إلى {targetMode}؟",
    rooms: "الغرف",
    inventory: "المخزون",
    searchInventory: "بحث المخزون",
    searchInventoryPlaceholder: "اسم الصنف أو التصنيف أو SKU",
    noInventoryResults: "لا توجد أصناف مطابقة للبحث.",
    operationsInventory: "البلايستيشن والكافيه",
    analytics: "التحليلات",
    aboutRaqmna: "عن رقمنة",
    refresh: "تحديث",
    kitchen: "المطبخ",
    addRoom: "إضافة غرفة",
    sale: "البيع",
    cashPayment: "دفع نقدي",
    payWithCash: "دفع نقدي",
    addToRoom: "إضافة إلى غرفة",
    activeStation: "الجهاز النشط",
    deviceName: "اسم الجهاز",
    clear: "مسح",
    submitSale: "تأكيد البيع",
    submittingSale: "جاري تأكيد البيع...",
    saleCompleted: "تم تأكيد البيع بنجاح.",
    startShiftBeforeOrder: "ابدأ الوردية أولاً قبل إضافة طلبات.",
    startShiftBeforeSale: "يجب بدء وردية قبل تأكيد البيع.",
    printReceipt: "طباعة الإيصال",
    receiptReady: "الإيصال جاهز",
    receiptReadyHelp: "تم حفظ العملية ويمكن الآن طباعة إيصال العميل.",
    receiptSettings: "إعدادات الإيصال",
    chooseImage: "اختر صورة",
    noFileChosen: "لم يتم اختيار ملف",
    receiptLogo: "شعار الإيصال",
    receiptLogoHelp: "اختر شعار المتجر الذي سيظهر أعلى إيصال العميل.",
    receiptLogoFormat: "PNG أو JPEG أو WebP، بحد أقصى 3 MB.",
    saveLogo: "حفظ الشعار",
    restoreDefaultLogo: "استعادة الشعار الافتراضي",
    logoSaved: "تم تحديث شعار الإيصال.",
    logoReset: "تمت استعادة الشعار الافتراضي.",
    invalidLogo: "اختر صورة PNG أو JPEG أو WebP بحجم لا يزيد عن 3 MB.",
    customerReceipt: "إيصال العميل",
    receiptNumber: "رقم الإيصال",
    paymentMethod: "طريقة الدفع",
    station: "رقم الجهاز",
    receiptDate: "التاريخ",
    sessionStartedAt: "بداية الجلسة",
    sessionEndedAt: "نهاية الجلسة",
    totalPlayedTime: "إجمالي وقت اللعب",
    singleModeTotal: "إجمالي الفردي",
    multiModeTotal: "إجمالي الجماعي",
    discount: "الخصم",
    adjustment: "تعديل الإجمالي",
    userManagement: "إدارة المستخدمين",
    userManagementHelp: "إدارة حسابات المالك والموظفين وصلاحيات الدخول.",
    addUser: "إضافة مستخدم",
    addUserTitle: "إضافة مستخدم",
    editUser: "تعديل المستخدم",
    displayName: "الاسم الظاهر",
    role: "الصلاحية",
    newPassword: "كلمة المرور الجديدة",
    passwordOptionalHelp: "اتركها فارغة للاحتفاظ بكلمة المرور الحالية.",
    passwordRequiredHelp: "يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.",
    deleteUserConfirm: "سيتم تعطيل هذا المستخدم ومنعه من تسجيل الدخول. هل تريد المتابعة؟",
    addItem: "إضافة صنف",
    add: "إضافة",
    newCategory: "تصنيف جديد",
    ledger: "حركة المخزون",
    financialAnalytics: "التحليلات المالية",
    revenueSources: "مصادر الإيراد",
    roomProfitability: "ربحية الغرف",
    consoleUtilization: "استخدام الأجهزة",
    peakHours: "ساعات الذروة",
    dailyTrend: "الاتجاه اليومي",
    weeklyTrend: "الاتجاه الأسبوعي",
    monthlyTrend: "الاتجاه الشهري",
    sessionTime: "نوع الوقت",
    openTime: "وقت مفتوح",
    limitTime: "وقت محدد",
    duration: "المدة",
    playMode: "نمط اللعب",
    singlePlayer: "فردي (ذراعان)",
    multiplayer: "جماعي (3-4 أذرع)",
    notes: "ملاحظات",
    optional: "اختياري",
    cancel: "إلغاء",
    start: "بدء",
    save: "حفظ",
    roomName: "اسم الغرفة",
    console: "الجهاز",
    consoleOrganizer: "تنظيم الأجهزة",
    allDevices: "كل الأجهزة",
    devicesCount: "{count} جهاز",
    vipRoom: "غرفة VIP",
    singleHourlyRate: "سعر الساعة للفردي",
    multiHourlyRate: "سعر الساعة للجماعي",
    allowTotalOverride: "السماح بتعديل إجمالي الجلسة",
    allowTotalOverrideHelp: "يسمح بتعديل الإجمالي النهائي قبل إغلاق الحساب.",
    limitTotalOverride: "تحديد نطاق التعديل بـ ±2.5 ج.م",
    limitTotalOverrideHelp: "يمنع تعديل الإجمالي بأكثر من 2.5 جنيه زيادة أو نقصانًا.",
    closeBillTitle: "إغلاق الحساب",
    calculatedPlayCharge: "تكلفة اللعب المحسوبة",
    finalTotal: "الإجمالي النهائي",
    playDiscount: "خصم البلايستيشن (%)",
    cafeDiscount: "خصم الكافيه (%)",
    overrideEnabledHelp: "يمكن تعديل الإجمالي، ويجب ألا يقل عن إجمالي الكافيه.",
    overrideLimitedHelp: "يمكن تعديل الإجمالي بحد أقصى 2.5 جنيه زيادة أو نقصانًا.",
    overrideDisabledHelp: "تعديل الإجمالي غير مفعل لهذه الغرفة.",
    totalOverrideRangeError: "لا يمكن تعديل الإجمالي بأكثر من 2.5 جنيه زيادة أو نقصانًا.",
    itemName: "اسم الصنف",
    category: "التصنيف",
    costPrice: "سعر التكلفة",
    sellingPrice: "سعر البيع",
    barcodeSku: "باركود / SKU",
    openingStock: "رصيد افتتاحي",
    lowStockAlert: "تنبيه نقص المخزون",
    available: "متاح",
    occupied: "مشغول",
    maintenance: "تنظيف",
    offline: "غير متصل",
    startSession: "بدء جلسة",
    editRoom: "تعديل غرفة",
    addRoomTitle: "إضافة غرفة",
    editItem: "تعديل صنف",
    addItemTitle: "إضافة صنف",
    single: "فردي",
    multi: "جماعي",
    close: "إغلاق",
    pause: "إيقاف مؤقت",
    resume: "استئناف",
    transfer: "نقل",
    transferTo: "نقل إلى غرفة",
    noTransferStations: "لا توجد غرف فارغة للنقل إليها",
    minutes: "الدقائق",
    play: "اللعب",
    total: "الإجمالي",
    mode: "النمط",
    timer: "المؤقت",
    paused: "متوقف",
    running: "يعمل",
    cafe: "الكافيه",
    balance: "المتبقي",
    noLimit: "بدون حد",
    minLeft: "د متبقية",
    minOver: "د زيادة",
    rate: "السعر",
    estimated: "المتوقع",
    forMinutes: "لمدة",
    noItemsSelected: "لا توجد أصناف محددة.",
    noProductsAvailable: "لا توجد أصناف متاحة.",
    noActiveStations: "لا توجد أجهزة نشطة",
    selectActiveStation: "اختر جهازا نشطا أولا",
    lowStock: "مخزون منخفض",
    uncategorized: "بدون تصنيف",
    sell: "بيع",
    cost: "تكلفة",
    stock: "المخزون",
    alertBelow: "تنبيه أقل من",
    edit: "تعديل",
    remove: "حذف",
    restock: "+10",
    noMovements: "لا توجد حركات مخزون بعد.",
    noKitchenOrders: "لا توجد طلبات مطبخ نشطة.",
    preparing: "تجهيز",
    served: "تم التسليم",
    today: "اليوم",
    thisWeek: "هذا الأسبوع",
    thisMonth: "هذا الشهر",
    playstationHours: "ساعات البلايستيشن",
    coffeeCorner: "ركن الكافيه",
    noClosedSessions: "لا توجد جلسات مغلقة بعد.",
    sessions: "جلسات",
    min: "دقيقة",
    playRevenue: "إيراد اللعب",
    each: "للوحدة",
    activeSessionLimit: "وصلت الغرفة إلى الوقت المحدد",
    limitEnded: "انتهى الوقت المحدد",
    limitEndedNotice: "{device} انتهى وقته المحدد",
    goToDashboard: "فتح لوحة التحكم",
    raqmnaDescription: "رقمنة هي شركة برمجيات متخصصة في بناء حلول رقمية مبتكرة تساعد الشركات على إدارة أعمالها بكفاءة واحترافية.",
    softwareDevelopment: "تطوير البرمجيات",
    softwareDevelopmentDesc: "تطبيقات ويب وسطح مكتب مصممة حسب احتياج العمل.",
    businessAutomation: "أتمتة الأعمال",
    businessAutomationDesc: "تحويل العمليات اليومية إلى أنظمة سهلة وسريعة.",
    digitalFuture: "مستقبل رقمي",
    digitalFutureDesc: "حلول قابلة للتطوير لدعم نمو الشركات.",
    adminPanel: "لوحة الإدارة",
    navigation: "التنقل",
    removeCategory: "حذف التصنيف",
    appearance: "المظهر",
    searchStations: "بحث عن غرفة...",
    userAccount: "حساب المستخدم",
    adminAccess: "دخول لوحة الإدارة",
    adminAccessSubtitle: "أدخل بيانات المالك للوصول إلى لوحة الإدارة.",
    adminNotOwner: "هذا الحساب ليس لديه صلاحية المالك.",
    exitAdmin: "الخروج من الإدارة",
    billReport: "تقرير الفواتير",
    billReportDescription: "تقرير تفصيلي للفواتير حسب الجهاز والموظف والوقت.",
    generateBillReport: "توليد التقرير",
    dateTimeRange: "نطاق التاريخ والوقت",
    machineType: "نوع الجهاز",
    allPS: "كل الأجهزة",
    cafeOnly: "الكافيه فقط",
    billStatus: "حالة الفواتير",
    allBills: "الكل",
    openBills: "مفتوحة (نشطة)",
    closedBills: "مغلقة",
    employee: "الموظف",
    allEmployees: "كل الموظفين",
    noMatchingBills: "لا توجد فواتير مطابقة للفلاتر.",
    billSummaryTotal: "إجمالي الفواتير",
    billSummaryOpen: "مفتوحة",
    billSummaryClosed: "مغلقة",
    billSummaryPlay: "إيراد اللعب",
    billSummaryCafe: "إيراد الكافيه",
    billSummaryGrand: "الإجمالي الكلي",
    billSummaryAvgDuration: "متوسط المدة",
    billSummaryTotalSales: "إجمالي المبيعات",
    billSummaryRevenue: "الإيراد",
    billSummaryAvgSale: "متوسط البيع",
    billTableDevice: "الجهاز",
    billTableType: "النوع",
    billTableMode: "النمط",
    billTableEmployee: "الموظف",
    billTableStarted: "البداية",
    billTableEnded: "النهاية",
    billTableDuration: "المدة",
    billTablePlay: "اللعب",
    billTableCafe: "الكافيه",
    billTableCafeItems: "طلبات الكافيه",
    billTableDiscount: "الخصم",
    billTableTotal: "الإجمالي",
    billTableStatus: "الحالة",
    billTableTime: "الوقت",
    billTableItems: "الأصناف",
    billTableMethod: "طريقة الدفع",
    activeStatus: "نشطة",
    closedStatus: "مغلقة",
    filters: "فلاتر",
    purchases: "المشتريات",
    recordPurchase: "تسجيل مشتريات",
    recordPurchaseDesc: "سجّل فاتورة شراء جديدة من المورد",
    purchaseReport: "تقرير المشتريات",
    purchaseReportDesc: "تقرير مشتريات الأصناف",
    supplier: "المورد",
    suppliers: "الموردون",
    newSupplier: "+ مورد جديد",
    addSupplierTitle: "إضافة مورد جديد",
    supplierName: "اسم المورد",
    supplierPhone: "رقم الهاتف",
    supplierNameRequired: "اسم المورد مطلوب",
    selectSupplier: "اختر المورد",
    invoiceDate: "تاريخ الفاتورة",
    purchaseItems: "أصناف الفاتورة",
    addPurchaseItem: "+ إضافة صنف",
    savePurchase: "حفظ الفاتورة",
    purchaseSaved: "تم حفظ الفاتورة بنجاح",
    purchasedUnit: "وحدة الشراء",
    itemsPerUnit: "قطع/وحدة",
    unitsPurchased: "الكمية",
    totalBasePieces: "إجمالي القطع",
    totalCostEGP: "التكلفة (ج.م)",
    costPerPiece: "سعر القطعة",
    avgCostPerPiece: "متوسط سعر القطعة",
    productName: "اسم الصنف",
    unitPlaceholder: "كرتون / طرد / قطعة",
    productNamePlaceholder: "اسم الصنف",
    supplierRequired: "يرجى اختيار المورد",
    invoiceDateRequired: "يرجى إدخال تاريخ الفاتورة",
    addAtLeastOneItem: "يرجى إضافة صنف واحد على الأقل",
    productNameRequired: "يرجى إدخال اسم الصنف لكل سطر",
    noPurchasesFound: "لا توجد مشتريات في هذا النطاق",
    distinctItems: "أصناف مختلفة",
    totalPurchaseLines: "إجمالي سطور الشراء",
    grandTotalCost: "إجمالي التكلفة",
    saving: "جارٍ الحفظ...",
    loading: "جارٍ التحميل...",
    from: "من",
    to: "إلى",
    selectDateRange: "اختر نطاق تاريخ لعرض التقرير",
    itemsSalesReport: "مبيعات الأصناف",
    itemsSalesReportDesc: "مبيعات التيك أواي والمضافة على الجهاز مقسمة حسب الصنف",
    itemsBalanceReport: "أرصدة الأصناف",
    minimumLevel: "الحد الأدنى",
    currencyShort: "ج.م",
    unitPiece: "قطعة",
    listSeparator: "، ",
    itemsBalanceReportDesc: "الرصيد الحالي والقيمة التقديرية لكل صنف",
    recordAdjustment: "تسجيل هالك / تسوية",
    recordAdjustmentDesc: "إعدام / ضيافة موظفين / تسوية جرد",
    adjustReason: "السبب",
    spoilage: "إعدام (تالف)",
    staffConsumption: "ضيافة موظفين",
    auditCorrection: "تسوية جرد",
    saveAdjustment: "حفظ التسوية",
    adjustmentSaved: "تم تسجيل التسوية",
    sessionSales: "مبيعات الجهاز",
    cashSales: "تيك أواي",
    totalQty: "إجمالي الكمية",
    totalRevenue: "إجمالي الإيرادات",
    totalCost: "إجمالي التكلفة",
    totalNetProfit: "صافي الربح",
    marginPercent: "هامش الربح",
    noSalesFound: "لا توجد مبيعات في هذا النطاق",
    purchased: "المشتريات",
    sold: "المبيعات",
    adjusted: "التسويات",
    balance: "الرصيد",
    estimatedValue: "القيمة التقديرية",
    lowStock: "مخزون منخفض",
    noProductsFound: "لا توجد أصناف",
    expenses: "النفقات",
    addExpense: "إضافة نفقة",
    addExpenseDesc: "سجّل نفقة تشغيلية مثل الإيجار أو المرتبات أو الفواتير",
    expenseCategory: "نوع النفقة",
    rent: "إيجار",
    salaries: "مرتبات",
    utilities: "فواتير",
    otherExpense: "أخرى",
    expenseDate: "التاريخ",
    expenseAmountEGP: "المبلغ (ج.م)",
    saveExpense: "حفظ النفقة",
    expenseSaved: "تم حفظ النفقة بنجاح",
    expenseCategoryRequired: "يرجى اختيار نوع النفقة",
    expenseAmountRequired: "يرجى إدخال مبلغ صحيح",
    expenseDateRequired: "يرجى إدخال التاريخ",
    recentExpenses: "آخر النفقات",
    noExpensesFound: "لا توجد نفقات مسجلة",
    profitLossReport: "تقرير الأرباح والخسائر",
    profitLossReportDesc: "الإيراد ناقص تكلفة البضاعة ناقص النفقات التشغيلية",
    totalPlayRevenue: "إيراد الأجهزة",
    totalCafeRevenue: "إيراد الكافيه",
    totalCogs: "تكلفة البضاعة المباعة",
    totalExpenses: "إجمالي النفقات",
    netProfit: "صافي الربح",
    noProfitLossData: "لا توجد بيانات في هذا النطاق",
    expensesByCategory: "النفقات حسب النوع",
    exportCsv: "تصدير CSV",
    lowStockAlert: "تنبيه مخزون منخفض",
    goToInventory: "فتح المخزون",
    lowStockNoticeSingle: "الصنف \"{name}\" أقل من الحد الأدنى للمخزون",
    lowStockNoticeMultiple: "{count} أصناف أقل من الحد الأدنى للمخزون",
    dataBackup: "النسخ الاحتياطي للبيانات",
    dataBackupHelp: "نزّل نسخة كاملة من قاعدة بيانات النظام بصيغة SQLite.",
    backupDatabase: "تنزيل نسخة احتياطية",
    backupInProgress: "جارٍ إنشاء النسخة الاحتياطية...",
    backupSuccess: "تم تنزيل النسخة الاحتياطية بنجاح",
    backupFailed: "فشل تنزيل النسخة الاحتياطية",
    playstationReport: "تقرير أجهزة البلايستيشن",
    playstationReportDesc: "استخدام الغرف والأجهزة، ساعات الذروة، والإيرادات",
    stationUtilization: "استخدام الغرف",
    consoleUtilization: "استخدام الأجهزة",
    peakHours: "ساعات الذروة",
    roomCount: "عدد الغرف",
    hoursPlayed: "ساعات اللعب",
    vip: "VIP",
    noAnalyticsData: "لا توجد بيانات كافية لعرض التقرير",
    allReasons: "كل الأسباب",
    reasonOpeningStock: "مخزون افتتاحي",
    reasonSale: "بيع (جهاز)",
    reasonCashSale: "بيع (تيك أواي)",
    reasonCustomerReturn: "مرتجع عميل",
    reasonManualAdjustment: "تعديل يدوي",
    added: "المضاف",
    quantity: "الكمية",
    reference: "المرجع"
  },
  en: {
    appTitle: "PlayStation Cafe",
    loginTitle: "Sign In",
    loginSubtitle: "Enter your account details to access the system",
    licenseActivation: "License Activation",
    licenseTitle: "Enter License Code",
    licenseSubtitle: "This system is protected and cannot be used without a valid Raqmna license code.",
    licenseCode: "License Code",
    activateLicense: "Activate",
    invalidLicense: "The license code is invalid or expired.",
    showPassword: "Show password",
    hidePassword: "Hide password",
    licensedSoftware: "Licensed software",
    licenseHeroTitle: "Activate your copy",
    licenseHeroSubtitle: "Enter the code you received from Raqmna to start using the system.",
    licensePointOneTitle: "One machine",
    licensePointOne: "The code is tied to this device.",
    licensePointTwoTitle: "Ongoing support",
    licensePointTwo: "Updates and help from Raqmna.",
    loginHeroTitle: "Run the whole cafe",
    loginHeroSubtitle: "Sessions, stock and shifts in one place.",
    systemReady: "System ready to start a shift",
    secureAccess: "Secure Access",
    authorizedOnly: "Authorized employees only",
    username: "Username",
    password: "Password",
    login: "Sign In",
    logout: "Log Out",
    owner: "Owner / Admin",
    cashier: "Employee / Cashier",
    invalidLogin: "Invalid username or password",
    adminOnlyApp: "The Admin program is for the owner only.",
    permissionDenied: "You do not have permission for this action",
    connecting: "Connecting...",
    connected: "Live connection active",
    disconnected: "Offline, retrying connection",
    dashboard: "Dashboard",
    posSystem: "Cafe POS",
    cafePos: "Cafe POS",
    inventoryLedger: "Inventory Ledger",
    shiftReports: "Shift Reports",
    shiftInventory: "Shift Inventory",
    startShift: "Start Shift",
    closeShift: "Close Shift",
    exportPdf: "Export PDF",
    shiftHistory: "Shift History",
    noActiveShift: "No active shift",
    activeShiftBy: "Active shift by",
    openingInventory: "Opening Inventory Count",
    closingInventory: "Closing Inventory Count",
    openingCountHelp: "Enter the physical quantity for every item to start the shift.",
    closingCountHelp: "Enter the physical quantity for every item to close the shift and calculate shortages.",
    shiftCountReadOnlyHelp: "These are the current stock quantities for viewing only. You cannot edit them — only the owner can.",
    item: "Item",
    openingQuantity: "Opening",
    addedQuantity: "Added",
    soldQuantity: "Sold / Used",
    expectedQuantity: "Expected Remaining",
    closingQuantity: "Closing",
    difference: "Difference",
    shortage: "Shortage",
    responsibleEmployee: "Responsible Employee",
    startDate: "Start Date",
    endDate: "End Date",
    startHour: "Start Hour (optional)",
    endHour: "End Hour (optional)",
    openingTimeFilter: "Opening Time From",
    closingTimeFilter: "Closing Time To",
    applyFilters: "Apply Filters",
    resetFilters: "Reset",
    exportFilteredPdf: "Export Results PDF",
    noMatchingShifts: "No shifts match the selected filters.",
    activeSessions: "Active Sessions",
    activeSession: "Active Session",
    excludeActiveSessions: "Exclude active sessions",
    includeActiveSessions: "Include active sessions",
    playstationSessions: "PlayStation Sessions",
    sessionsCount: "Sessions",
    sessionNumber: "Session",
    noShiftSessions: "No PlayStation sessions occurred during this shift.",
    shiftReportsDescription: "Organized reports filtered by shift opening and closing dates.",
    openingDateRange: "Shift Opening Date Range",
    closingDateRange: "Shift Closing Date Range",
    includeCurrentlyOpenSessions: "Include Currently Open Sessions",
    searchAndExport: "Search and Open Report",
    printSavePdf: "Print / Save PDF",
    lightBackgroundMode: "Light Background",
    darkBackgroundMode: "Dark Background",
    lightMode: "Light Mode",
    darkMode: "Dark Mode",
    settings: "Settings",
    stationGrid: "Station Grid",
    activeShift: "Active Shift",
    totalActiveRevenue: "Total Active Revenue",
    stationSummary: "Available {available} · Active {active} · Paused {paused} · Offline {offline}",
    startOpen: "Open Time",
    startFixed: "Fixed Time",
    addOrder: "Add Order",
    returnItem: "Return one item",
    returnItemConfirm: "One {item} will be returned to stock and removed from the room bill. Continue?",
    closeAndBill: "Close & Bill",
    closeWithoutRevenue: "Close Without Revenue",
    closeWithoutRevenueConfirm: "This closes the session and excludes play and room orders from revenue. Continue?",
    switchToSingle: "Switch to Single",
    switchToMulti: "Switch to Multi",
    singleTime: "Single time",
    multiTime: "Multi time",
    currentMode: "Current mode",
    previousMode: "Previous mode",
    hourlyPrice: "Hourly price",
    modeAmountDue: "Due",
    modeSwitchAmountConfirm: "{mode} amount due so far is {amount} ({rate}/hr). Switch to {targetMode}?",
    rooms: "Rooms",
    inventory: "Inventory",
    searchInventory: "Search Inventory",
    searchInventoryPlaceholder: "Item name, category, or SKU",
    noInventoryResults: "No inventory items match the search.",
    operationsInventory: "PlayStation & Coffee",
    analytics: "Analytics",
    aboutRaqmna: "About Raqmna",
    refresh: "Refresh",
    kitchen: "Kitchen",
    addRoom: "Add Room",
    sale: "Sale",
    cashPayment: "Cash Payment",
    payWithCash: "Pay with Cash",
    addToRoom: "Add to Room",
    activeStation: "Active Station",
    deviceName: "Device Name",
    clear: "Clear",
    submitSale: "Submit Sale",
    submittingSale: "Submitting sale...",
    saleCompleted: "Sale completed successfully.",
    startShiftBeforeOrder: "Start a shift before adding orders.",
    startShiftBeforeSale: "Start a shift before confirming a sale.",
    printReceipt: "Print Receipt",
    receiptReady: "Receipt Ready",
    receiptReadyHelp: "The transaction was saved and the customer receipt is ready to print.",
    receiptSettings: "Receipt Settings",
    chooseImage: "Choose image",
    noFileChosen: "No file chosen",
    receiptLogo: "Receipt Logo",
    receiptLogoHelp: "Choose the store logo displayed at the top of customer receipts.",
    receiptLogoFormat: "PNG, JPEG, or WebP, up to 3 MB.",
    saveLogo: "Save Logo",
    restoreDefaultLogo: "Restore Default Logo",
    logoSaved: "Receipt logo updated.",
    logoReset: "Default logo restored.",
    invalidLogo: "Choose a PNG, JPEG, or WebP image no larger than 3 MB.",
    customerReceipt: "Customer Receipt",
    receiptNumber: "Receipt Number",
    paymentMethod: "Payment Method",
    station: "Device Number",
    receiptDate: "Date",
    sessionStartedAt: "Session Start",
    sessionEndedAt: "Session End",
    totalPlayedTime: "Total Played Time",
    singleModeTotal: "Single mode total",
    multiModeTotal: "Group mode total",
    discount: "Discount",
    adjustment: "Total Adjustment",
    userManagement: "User Management",
    userManagementHelp: "Manage owner and employee accounts and access roles.",
    addUser: "Add User",
    addUserTitle: "Add User",
    editUser: "Edit User",
    displayName: "Display Name",
    role: "Role",
    newPassword: "New Password",
    passwordOptionalHelp: "Leave blank to keep the current password.",
    passwordRequiredHelp: "Password must contain at least 6 characters.",
    deleteUserConfirm: "This user will be disabled and prevented from signing in. Continue?",
    addItem: "Add Item",
    add: "Add",
    newCategory: "New category",
    ledger: "Ledger",
    financialAnalytics: "Financial Analytics",
    revenueSources: "Revenue Sources",
    roomProfitability: "Room Profitability",
    consoleUtilization: "Console Utilization",
    peakHours: "Peak Hours",
    dailyTrend: "Daily Trend",
    weeklyTrend: "Weekly Trend",
    monthlyTrend: "Monthly Trend",
    sessionTime: "Session Time",
    openTime: "Open Time",
    limitTime: "Limit Time",
    duration: "Duration",
    playMode: "Play Mode",
    singlePlayer: "Single Player (2 controllers)",
    multiplayer: "Multiplayer (3-4 controllers)",
    notes: "Notes",
    optional: "Optional",
    cancel: "Cancel",
    start: "Start",
    save: "Save",
    roomName: "Room Name",
    console: "Console",
    consoleOrganizer: "Console Organizer",
    allDevices: "All Devices",
    devicesCount: "{count} devices",
    vipRoom: "VIP Room",
    singleHourlyRate: "Single Player Hourly Rate",
    multiHourlyRate: "Multiplayer Hourly Rate",
    allowTotalOverride: "Allow Session Total Override",
    allowTotalOverrideHelp: "Allows changing the final total before closing the bill.",
    limitTotalOverride: "Limit Adjustment to ±2.5 EGP",
    limitTotalOverrideHelp: "Prevents changing the total by more than 2.5 EGP up or down.",
    closeBillTitle: "Close Bill",
    calculatedPlayCharge: "Calculated Play Charge",
    finalTotal: "Final Total",
    playDiscount: "PlayStation Discount (%)",
    cafeDiscount: "Coffee Discount (%)",
    overrideEnabledHelp: "The total can be changed, but cannot be lower than the cafe total.",
    overrideLimitedHelp: "The total can be changed by at most 2.5 EGP up or down.",
    overrideDisabledHelp: "Total override is not enabled for this room.",
    totalOverrideRangeError: "The total cannot be adjusted by more than 2.5 EGP up or down.",
    itemName: "Item Name",
    category: "Category",
    costPrice: "Cost Price",
    sellingPrice: "Selling Price",
    barcodeSku: "Barcode / SKU",
    openingStock: "Opening Stock",
    lowStockAlert: "Low-Stock Alert",
    available: "Available",
    occupied: "Occupied",
    maintenance: "Cleaning",
    offline: "Offline",
    startSession: "Start Session",
    editRoom: "Edit Room",
    addRoomTitle: "Add Room",
    editItem: "Edit Item",
    addItemTitle: "Add Item",
    single: "Single",
    multi: "Multi",
    close: "Close",
    pause: "Pause",
    resume: "Resume",
    transfer: "Transfer",
    transferTo: "Transfer to room",
    noTransferStations: "No free rooms to transfer to",
    minutes: "Minutes",
    play: "Play",
    total: "Total",
    mode: "Mode",
    timer: "Timer",
    paused: "Paused",
    running: "Running",
    cafe: "Cafe",
    balance: "Balance",
    noLimit: "No limit",
    minLeft: "min left",
    minOver: "min over",
    rate: "rate",
    estimated: "estimated",
    forMinutes: "for",
    noItemsSelected: "No items selected.",
    noProductsAvailable: "No products available.",
    noActiveStations: "No active stations",
    selectActiveStation: "Select an active station first",
    lowStock: "Low stock",
    uncategorized: "Uncategorized",
    sell: "Sell",
    cost: "Cost",
    stock: "Stock",
    alertBelow: "Alert below",
    edit: "Edit",
    remove: "Remove",
    restock: "+10",
    noMovements: "No inventory movements yet.",
    noKitchenOrders: "No active kitchen orders.",
    preparing: "Preparing",
    served: "Served",
    today: "Today",
    thisWeek: "This Week",
    thisMonth: "This Month",
    playstationHours: "PlayStation Hours",
    coffeeCorner: "Coffee Corner",
    noClosedSessions: "No closed sessions yet.",
    sessions: "sessions",
    min: "min",
    playRevenue: "Play revenue",
    each: "each",
    activeSessionLimit: "reached its limit time",
    limitEnded: "Limit time ended",
    limitEndedNotice: "{device} reached its limit time",
    goToDashboard: "Open Dashboard",
    raqmnaDescription: "Raqmna is a software house specialized in building innovative digital solutions that help businesses operate efficiently and professionally.",
    softwareDevelopment: "Software Development",
    softwareDevelopmentDesc: "Web and desktop applications tailored to business needs.",
    businessAutomation: "Business Automation",
    businessAutomationDesc: "Turning daily operations into simple and fast systems.",
    digitalFuture: "Digital Future",
    digitalFutureDesc: "Scalable solutions that support business growth.",
    adminPanel: "Admin Panel",
    navigation: "Navigation",
    removeCategory: "Remove category",
    appearance: "Appearance",
    searchStations: "Search rooms...",
    userAccount: "User account",
    adminAccess: "Admin Panel Access",
    adminAccessSubtitle: "Enter owner credentials to access the admin panel.",
    adminNotOwner: "This account does not have owner permissions.",
    exitAdmin: "Exit Admin Panel",
    billReport: "Bill Report",
    billReportDescription: "Detailed bill report filtered by device, employee, and time range.",
    generateBillReport: "Generate Report",
    dateTimeRange: "Date & Time Range",
    machineType: "Machine Type",
    allPS: "All Devices",
    cafeOnly: "Cafe Only",
    billStatus: "Bill Status",
    allBills: "All",
    openBills: "Open (Active)",
    closedBills: "Closed",
    employee: "Employee",
    allEmployees: "All Employees",
    noMatchingBills: "No bills match the selected filters.",
    billSummaryTotal: "Total Bills",
    billSummaryOpen: "Open",
    billSummaryClosed: "Closed",
    billSummaryPlay: "Play Revenue",
    billSummaryCafe: "Cafe Revenue",
    billSummaryGrand: "Grand Total",
    billSummaryAvgDuration: "Avg Duration",
    billSummaryTotalSales: "Total Sales",
    billSummaryRevenue: "Revenue",
    billSummaryAvgSale: "Avg Sale",
    billTableDevice: "Device",
    billTableType: "Type",
    billTableMode: "Mode",
    billTableEmployee: "Employee",
    billTableStarted: "Started",
    billTableEnded: "Ended",
    billTableDuration: "Duration",
    billTablePlay: "Play",
    billTableCafe: "Cafe",
    billTableCafeItems: "Cafe Orders",
    billTableDiscount: "Discount",
    billTableTotal: "Total",
    billTableStatus: "Status",
    billTableTime: "Time",
    billTableItems: "Items",
    billTableMethod: "Method",
    activeStatus: "Active",
    closedStatus: "Closed",
    filters: "Filters",
    purchases: "Purchases",
    recordPurchase: "Record Purchase",
    recordPurchaseDesc: "Record a new purchase invoice from a supplier",
    purchaseReport: "Purchase Report",
    purchaseReportDesc: "Items purchase report",
    supplier: "Supplier",
    suppliers: "Suppliers",
    newSupplier: "+ New Supplier",
    addSupplierTitle: "Add New Supplier",
    supplierName: "Supplier Name",
    supplierPhone: "Phone",
    supplierNameRequired: "Supplier name is required",
    selectSupplier: "Select Supplier",
    invoiceDate: "Invoice Date",
    purchaseItems: "Invoice Items",
    addPurchaseItem: "+ Add Item",
    savePurchase: "Save Invoice",
    purchaseSaved: "Invoice saved successfully",
    purchasedUnit: "Purchase Unit",
    itemsPerUnit: "Pieces/Unit",
    unitsPurchased: "Quantity",
    totalBasePieces: "Total Pieces",
    totalCostEGP: "Cost (EGP)",
    costPerPiece: "Price/Piece",
    avgCostPerPiece: "Avg Cost/Piece",
    productName: "Product Name",
    unitPlaceholder: "Carton / Pack / Piece",
    productNamePlaceholder: "Product name",
    supplierRequired: "Please select a supplier",
    invoiceDateRequired: "Please enter an invoice date",
    addAtLeastOneItem: "Please add at least one item",
    productNameRequired: "Please enter a product name for each row",
    noPurchasesFound: "No purchases found in this range",
    distinctItems: "Distinct Items",
    totalPurchaseLines: "Total Purchase Lines",
    grandTotalCost: "Grand Total Cost",
    saving: "Saving...",
    loading: "Loading...",
    from: "From",
    to: "To",
    selectDateRange: "Select a date range to view the report",
    itemsSalesReport: "Items Sales Report",
    itemsSalesReportDesc: "Walk-in and session sales grouped by item",
    itemsBalanceReport: "Items Balance Report",
    minimumLevel: "Minimum level",
    currencyShort: "EGP",
    unitPiece: "piece",
    listSeparator: ", ",
    itemsBalanceReportDesc: "Current balance and estimated value per item",
    recordAdjustment: "Record Adjustment / Waste",
    recordAdjustmentDesc: "Spoilage / Staff consumption / Audit correction",
    adjustReason: "Reason",
    spoilage: "Spoilage (Damaged)",
    staffConsumption: "Staff Consumption",
    auditCorrection: "Audit Correction",
    saveAdjustment: "Save Adjustment",
    adjustmentSaved: "Adjustment recorded",
    sessionSales: "Session Sales",
    cashSales: "Walk-in Sales",
    totalQty: "Total Qty",
    totalRevenue: "Total Revenue",
    totalCost: "Total Cost",
    totalNetProfit: "Net Profit",
    marginPercent: "Margin",
    noSalesFound: "No sales found in this range",
    purchased: "Purchased",
    sold: "Sold",
    adjusted: "Adjustments",
    balance: "Balance",
    estimatedValue: "Est. Value",
    lowStock: "Low Stock",
    noProductsFound: "No products found",
    expenses: "Expenses",
    addExpense: "Add Expense",
    addExpenseDesc: "Record an operating expense like rent, salaries, or utilities",
    expenseCategory: "Category",
    rent: "Rent",
    salaries: "Salaries",
    utilities: "Utilities",
    otherExpense: "Other",
    expenseDate: "Date",
    expenseAmountEGP: "Amount (EGP)",
    saveExpense: "Save Expense",
    expenseSaved: "Expense saved successfully",
    expenseCategoryRequired: "Please select a category",
    expenseAmountRequired: "Please enter a valid amount",
    expenseDateRequired: "Please enter a date",
    recentExpenses: "Recent Expenses",
    noExpensesFound: "No expenses recorded",
    profitLossReport: "Profit & Loss Report",
    profitLossReportDesc: "Revenue minus cost of goods sold minus operating expenses",
    totalPlayRevenue: "Station Revenue",
    totalCafeRevenue: "Cafe Revenue",
    totalCogs: "Cost of Goods Sold",
    totalExpenses: "Total Expenses",
    netProfit: "Net Profit",
    noProfitLossData: "No data in this range",
    expensesByCategory: "Expenses by Category",
    exportCsv: "Export CSV",
    lowStockAlert: "Low Stock Alert",
    goToInventory: "Open Inventory",
    lowStockNoticeSingle: "\"{name}\" is below its low-stock threshold",
    lowStockNoticeMultiple: "{count} items are below their low-stock threshold",
    dataBackup: "Data Backup",
    dataBackupHelp: "Download a full backup of the system database as a SQLite file.",
    backupDatabase: "Download Backup",
    backupInProgress: "Creating backup...",
    backupSuccess: "Backup downloaded successfully",
    backupFailed: "Failed to download backup",
    playstationReport: "PlayStation Report",
    playstationReportDesc: "Room/console utilization, peak hours, and revenue",
    stationUtilization: "Station Utilization",
    consoleUtilization: "Console Utilization",
    peakHours: "Peak Hours",
    roomCount: "Rooms",
    hoursPlayed: "Hours Played",
    vip: "VIP",
    noAnalyticsData: "Not enough data to show this report",
    allReasons: "All Reasons",
    reasonOpeningStock: "Opening Stock",
    reasonSale: "Sale (station)",
    reasonCashSale: "Sale (takeaway)",
    reasonCustomerReturn: "Customer Return",
    reasonManualAdjustment: "Manual Adjustment",
    added: "Added",
    quantity: "Quantity",
    reference: "Reference"
  }
};

function t(key) {
  return translations[state.language][key] || translations.en[key] || key;
}

let socket;
let isClearingAuthentication = false;

menuBtn.addEventListener("click", () => {
  const isOpen = sideNav.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", String(isOpen));
});

adminAccessForm.addEventListener("submit", submitAdminAccess);

document.querySelectorAll(".nav-link").forEach((button) => {
  button.addEventListener("click", () => {
    setActivePage(button.dataset.page);
    sideNav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
  });
});

document.getElementById("refreshBtn").addEventListener("click", loadAll);
document.getElementById("startShiftBtn").addEventListener("click", () => openShiftCountDialog("start"));
document.getElementById("closeShiftBtn").addEventListener("click", () => openShiftCountDialog("close"));
billReportFiltersEl.addEventListener("submit", (e) => { e.preventDefault(); openBillReportWindow(); });
document.getElementById("resetBillReportBtn").addEventListener("click", resetBillReportFilters);
exportBillReportBtn.addEventListener("click", openBillReportWindow);
document.getElementById("billReportMachineType").addEventListener("change", onBillReportMachineTypeChange);
document.getElementById("purchaseReportFilters").addEventListener("submit", (e) => { e.preventDefault(); applyPurchaseReport(); });
document.getElementById("addPurchaseRowBtn").addEventListener("click", addPurchaseRow);
document.getElementById("savePurchaseBtn").addEventListener("click", savePurchaseInvoice);
document.getElementById("newSupplierBtn").addEventListener("click", openSupplierDialog);
document.getElementById("supplierForm").addEventListener("submit", (e) => { e.preventDefault(); saveSupplier(); });
document.getElementById("itemsSalesFilters").addEventListener("submit", (e) => { e.preventDefault(); applyItemsSalesReport(); });
document.getElementById("exportItemsSalesBtn").addEventListener("click", openItemsSalesReportWindow);
document.getElementById("adjustmentForm").addEventListener("submit", (e) => { e.preventDefault(); saveAdjustment(); });
document.getElementById("refreshBalanceBtn").addEventListener("click", loadItemsBalanceReport);
document.getElementById("exportItemsBalanceBtn").addEventListener("click", openItemsBalanceReportWindow);
document.getElementById("exportPurchaseReportBtn").addEventListener("click", openPurchaseReportWindow);
document.getElementById("exportBillReportCsvBtn").addEventListener("click", exportBillReportCsv);
document.getElementById("exportItemsSalesCsvBtn").addEventListener("click", exportItemsSalesCsv);
document.getElementById("exportItemsBalanceCsvBtn").addEventListener("click", exportItemsBalanceCsv);
document.getElementById("exportPurchaseReportCsvBtn").addEventListener("click", exportPurchaseReportCsv);
document.getElementById("exportProfitLossCsvBtn").addEventListener("click", exportProfitLossCsv);
document.getElementById("saveExpenseBtn").addEventListener("click", saveExpense);
document.getElementById("profitLossFilters").addEventListener("submit", (e) => { e.preventDefault(); applyProfitLossReport(); });
document.getElementById("exportProfitLossBtn").addEventListener("click", openProfitLossReportWindow);
document.getElementById("backupDatabaseBtn").addEventListener("click", downloadDatabaseBackup);
document.getElementById("playstationReportFilters").addEventListener("submit", (e) => { e.preventDefault(); applyPlaystationReport(); });
document.getElementById("resetPlaystationReportBtn").addEventListener("click", resetPlaystationReportFilters);
document.getElementById("exportPlaystationReportBtn").addEventListener("click", openPlaystationReportWindow);
document.getElementById("exportPlaystationReportCsvBtn").addEventListener("click", exportPlaystationReportCsv);
document.getElementById("ledgerFilters").addEventListener("submit", (e) => {
  e.preventDefault();
  loadAll();
  openLedgerReportWindow();
});
document.getElementById("resetLedgerFiltersBtn").addEventListener("click", resetLedgerFilters);
document.getElementById("exportLedgerCsvBtn").addEventListener("click", exportLedgerCsv);
lowStockNoticeOpenBtn.addEventListener("click", () => {
  hideLowStockNotice();
  setActivePage("inventory");
});
lowStockNoticeDismissBtn.addEventListener("click", hideLowStockNotice);
licenseForm.addEventListener("submit", activateLicense);
loginForm.addEventListener("submit", login);
document.getElementById("navLogoutBtn")?.addEventListener("click", logout);
document.getElementById("stationSearch")?.addEventListener("input", (event) => {
  state.stationSearch = event.target.value;
  renderRooms();
});
limitNoticeOpenBtn.addEventListener("click", () => {
  setActivePage("dashboard");
  hideLimitNotice();
});
limitNoticeDismissBtn.addEventListener("click", hideLimitNotice);
document.querySelectorAll("[data-dialog-close]").forEach((button) => {
  button.addEventListener("click", () => {
    document.getElementById(button.dataset.dialogClose).close();
  });
});
languageSelect.value = state.language;
applyTheme();
applyLanguage();
languageSelect.addEventListener("change", () => {
  setLanguage(languageSelect.value);
  render();
});

// Language toggle on the pre-login license/login screens. These fire before
// any auth state exists, so they only need to flip the language, not re-render
// app data the way the topbar selector's listener does.
const langToggleButtons = document.querySelectorAll(".lang-toggle-btn");
langToggleButtons.forEach((button) => {
  button.classList.toggle("selected", button.dataset.lang === state.language);
  button.addEventListener("click", () => setLanguage(button.dataset.lang));
});

function setLanguage(lang) {
  state.language = lang === "en" ? "en" : "ar";
  localStorage.setItem("language", state.language);
  languageSelect.value = state.language;
  langToggleButtons.forEach((button) => {
    button.classList.toggle("selected", button.dataset.lang === state.language);
  });
  applyLanguage();
}
themeToggleBtn.addEventListener("click", toggleTheme);
document.getElementById("newRoomBtn").addEventListener("click", () => openRoomDialog());
document.getElementById("newUserBtn").addEventListener("click", () => openUserDialog());
document.getElementById("userSubmit").addEventListener("click", saveUser);
document.getElementById("roomSubmit").addEventListener("click", async (event) => {
  event.preventDefault();
  await saveRoom();
});
document.getElementById("closeSubmit").addEventListener("click", async (event) => {
  event.preventDefault();
  const sessionId = Number(document.getElementById("closeSessionId").value);
  const bill = getActiveBill(sessionId);
  const totalInput = document.getElementById("closeTotalAmount");
  const playDiscountInput = document.getElementById("closePlayDiscount");
  const cafeDiscountInput = document.getElementById("closeCafeDiscount");
  const enteredTotal = inputToMinor(totalInput.value);
  const playDiscountPercent = Number(playDiscountInput.value);
  const cafeDiscountPercent = Number(cafeDiscountInput.value);
  const playDiscount = percentageAmount(Number(totalInput.dataset.playTotal), playDiscountPercent);
  const cafeDiscount = percentageAmount(Number(totalInput.dataset.cafeTotal), cafeDiscountPercent);
  const discountedTotal = Number(totalInput.dataset.baseTotal) - playDiscount - cafeDiscount;
  totalInput.setCustomValidity(
    totalInput.dataset.limitOverride === "1" && Math.abs(enteredTotal - discountedTotal) > TOTAL_OVERRIDE_MAX_DELTA_MINOR
      ? t("totalOverrideRangeError")
      : ""
  );
  if (![totalInput, playDiscountInput, cafeDiscountInput].every((input) => input.checkValidity())) {
    [totalInput, playDiscountInput, cafeDiscountInput].find((input) => !input.checkValidity())?.reportValidity();
    return;
  }
  const payload = { playDiscountPercent, cafeDiscountPercent };
  if (bill?.allowTotalOverride && enteredTotal !== discountedTotal) payload.totalAmount = enteredTotal;
  const closedBill = await api.post(`/api/sessions/${sessionId}/close`, payload);
  setLastReceipt(buildSessionReceipt(closedBill));
  closeDialog.close();
  await loadAll();
  showReceiptReady();
});
document.getElementById("shiftCountSubmit").addEventListener("click", submitShiftCount);
document.getElementById("closePlayDiscount").addEventListener("input", updateCloseDialogTotal);
document.getElementById("closeCafeDiscount").addEventListener("input", updateCloseDialogTotal);
document.getElementById("newProductBtn").addEventListener("click", () => openProductDialog());
document.getElementById("inventorySearch").addEventListener("input", (event) => {
  state.inventorySearch = event.target.value;
  renderProducts();
});
window.addEventListener("resize", () => {
  snapshotScrollPositions();
  scheduleOverflowLimits();
  // Positions are measured in pixels, so a reflow invalidates them.
  LIQUID_GROUPS.forEach(({ container, item, axis }) => {
    document.querySelectorAll(container).forEach((group) => {
      const state = liquidState.get(group);
      if (state) liquidLastRect.delete(state.key);
      moveLiquidIndicator(group, group.querySelector(`${item}.selected`), axis);
    });
  });
});
document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    state.saleType = button.dataset.saleType;
    setSaleStatus("");
    renderSale();
  });
});
document.getElementById("clearSaleBtn").addEventListener("click", () => {
  state.saleCart = [];
  setSaleStatus("");
  renderSale();
});
submitSaleBtn.addEventListener("click", submitSale);
printReceiptBtn.addEventListener("click", printLastReceipt);
document.getElementById("printReadyReceiptBtn").addEventListener("click", printLastReceipt);
receiptLogoInput.addEventListener("change", () => {
  updateReceiptLogoName();
  previewReceiptLogo();
});

function updateReceiptLogoName() {
  if (!receiptLogoName) return;
  const file = receiptLogoInput.files?.[0];
  receiptLogoName.textContent = file ? file.name : t("noFileChosen");
  receiptLogoName.classList.toggle("has-file", Boolean(file));
}
document.getElementById("saveReceiptLogoBtn").addEventListener("click", saveReceiptLogo);
document.getElementById("resetReceiptLogoBtn").addEventListener("click", resetReceiptLogo);
document.getElementById("categoryForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const nameEl = document.getElementById("categoryName");
  if (!nameEl.value.trim()) return;
  await api.post("/api/categories", { name: nameEl.value });
  nameEl.value = "";
  await loadAll();
});
document.getElementById("productSubmit").addEventListener("click", async (event) => {
  event.preventDefault();
  await saveProduct();
});
sessionTypeEl.addEventListener("change", updateStartDialogPreview);
sessionModeEl.addEventListener("change", updateStartDialogPreview);
durationMinutesEl.addEventListener("input", updateStartDialogPreview);
document.getElementById("startForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const deviceId = Number(document.getElementById("startDeviceId").value);
  const sessionType = sessionTypeEl.value;
  await api.post("/api/sessions", {
    deviceId,
    mode: sessionModeEl.value,
    sessionType,
    durationMinutes: sessionType === "limit" ? Number(durationMinutesEl.value) : null,
    notes: document.getElementById("sessionNotes").value
  });
  startDialog.close();
  await loadAll();
});

setInterval(() => {
  clockEl.textContent = new Date().toLocaleString();
  shiftDurationEl.textContent = state.activeShift
    ? formatDuration(Math.floor((Date.now() - new Date(state.activeShift.started_at).getTime()) / 1000))
    : "00:00:00";
  checkLimitAlarms();
  updateLiveDashboard();
}, 1000);

async function initializeApplication() {
  try {
    state.license = await api.get("/api/license/status");
  } catch {
    state.license = { active: false };
  }
  if (!state.license?.active) {
    showLicenseScreen();
    return;
  }
  await initializeAuthentication();
}

async function initializeAuthentication() {
  if (!state.token) {
    clearAuthentication();
    return;
  }
  try {
    state.user = await api.get("/api/auth/me");
    if (!canUseCurrentApp(state.user)) {
      clearAuthentication();
      loginError.textContent = t("adminOnlyApp");
      loginError.classList.remove("hidden");
      return;
    }
    showApplication();
    connectSocket();
    await Promise.all([loadAll(), loadReceiptSettings()]);
  } catch {
    clearAuthentication();
  }
}

async function activateLicense(event) {
  event.preventDefault();
  licenseError.classList.add("hidden");
  try {
    state.license = await api.post("/api/license/activate", {
      code: document.getElementById("licenseCode").value
    });
    document.getElementById("licenseCode").value = "";
    showLoginScreen();
  } catch (error) {
    licenseError.textContent = error.status === 400 ? t("invalidLicense") : error.message;
    licenseError.classList.remove("hidden");
  }
}

async function login(event) {
  event.preventDefault();
  loginError.classList.add("hidden");
  try {
    const result = await api.post("/api/auth/login", {
      username: document.getElementById("loginUsername").value,
      password: document.getElementById("loginPassword").value
    });
    if (!canUseCurrentApp(result.user)) {
      document.getElementById("loginPassword").value = "";
      loginError.textContent = t("adminOnlyApp");
      loginError.classList.remove("hidden");
      return;
    }
    state.token = result.token;
    state.user = result.user;
    localStorage.setItem("authToken", state.token);
    document.getElementById("loginPassword").value = "";
    showApplication();
    connectSocket();
    await Promise.all([loadAll(), loadReceiptSettings()]);
  } catch (error) {
    loginError.textContent = error.status === 401 ? t("invalidLogin") : error.message;
    loginError.classList.remove("hidden");
  }
}

async function logout() {
  try {
    await api.post("/api/auth/logout", {});
  } finally {
    clearAuthentication();
  }
}

function showApplication() {
  isClearingAuthentication = false;
  state.activePage = normalizePageForApp(state.activePage);
  licenseScreen.classList.add("hidden");
  loginScreen.classList.add("hidden");
  topbar.classList.remove("hidden");
  appShell.classList.remove("hidden");
  renderPermissions();
}

function showLicenseScreen() {
  isClearingAuthentication = false;
  topbar.classList.add("hidden");
  appShell.classList.add("hidden");
  loginScreen.classList.add("hidden");
  licenseScreen.classList.remove("hidden");
  window.requestAnimationFrame(() => document.getElementById("licenseCode").focus());
}

function showLoginScreen() {
  isClearingAuthentication = false;
  licenseScreen.classList.add("hidden");
  topbar.classList.add("hidden");
  appShell.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  window.requestAnimationFrame(() => document.getElementById("loginUsername").focus());
}

function clearAuthentication() {
  if (isClearingAuthentication) return;
  isClearingAuthentication = true;
  resetTransientUiForLogin();
  state.token = "";
  state.user = null;
  state.adminMode = false;
  state.posSession = null;
  state.activePage = getDefaultPage();
  state.devices = [];
  state.categories = [];
  state.products = [];
  state.users = [];
  state.ledger = [];
  state.orders = [];
  state.activeShift = null;
  state.shifts = [];
  state.selectedShiftReport = null;
  state.receiptSettings = null;
  state.pendingReceiptLogo = null;
  state.lastReceipt = null;
  state.limitNotice = null;
  state.lowStockNotice = null;
  alarmedSessions.clear();
  notifiedLowStockIds.clear();
  hideLimitNotice();
  hideLowStockNotice();
  localStorage.removeItem("authToken");
  socket?.disconnect();
  socket = null;
  licenseScreen.classList.add("hidden");
  topbar.classList.add("hidden");
  appShell.classList.add("hidden");
  loginScreen.classList.toggle("hidden", !state.license?.active);
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      if (!state.license?.active) {
        showLicenseScreen();
        return;
      }
      const usernameInput = document.getElementById("loginUsername");
      usernameInput.focus();
      usernameInput.select();
      isClearingAuthentication = false;
    });
  });
}

function resetTransientUiForLogin() {
  document.querySelectorAll("dialog").forEach((dialog) => {
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute("open");
      }
    }
    dialog.removeAttribute("open");
  });
  document.querySelectorAll("[inert]").forEach((element) => element.removeAttribute("inert"));
  document.body.classList.remove("printing-shift-report");
  document.body.style.removeProperty("pointer-events");
  loginScreen.removeAttribute("aria-hidden");
  sideNav.classList.remove("open");
  menuBtn.setAttribute("aria-expanded", "false");
  submitSaleBtn.disabled = false;
  loginForm.removeAttribute("inert");
  loginForm.removeAttribute("aria-hidden");
  loginForm.querySelectorAll("input, button").forEach((control) => {
    control.disabled = false;
    control.readOnly = false;
    control.removeAttribute("inert");
    control.removeAttribute("aria-disabled");
  });
}

// The status line is only worth screen space when something is wrong, so a
// healthy connection clears and hides it rather than announcing itself.
function setConnectionStatus(message) {
  connectionEl.textContent = message || "";
  connectionEl.classList.toggle("hidden", !message);
}

function connectSocket() {
  socket?.disconnect();
  socket = io({ auth: { token: state.token } });
  socket.on("connect", () => {
    setConnectionStatus("");
  });
  socket.on("disconnect", () => {
    setConnectionStatus(t("disconnected"));
  });
  socket.on("connect_error", (error) => {
    setConnectionStatus(error.message);
  });
  socket.on("receipt-settings:changed", loadReceiptSettings);
  socket.on("users:changed", loadAll);
  socket.on("expenses:changed", () => {
    if (state.activePage === "expenses") loadExpensesList();
  });
  [
    "dashboard:changed",
    "device:created",
    "device:updated",
    "device:removed",
    "device:statusChanged",
    "session:started",
    "session:paused",
    "session:resumed",
    "session:modeChanged",
    "session:transferred",
    "session:closed",
    "bill:updated",
    "inventory:changed",
    "sale:created",
    "order:created",
    "order:updated",
    "shift:changed"
  ].forEach((eventName) => socket.on(eventName, loadAll));
}

// Two-letter monogram for the sidebar account block; falls back to a dash
// so the avatar never renders as an empty circle before the user loads.
function initialsFor(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "--";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function isOwner() {
  return state.user?.role === "owner";
}

function canUseCurrentApp(user) {
  // Single-window app: role gating (data-owner-only) decides what is visible,
  // so there is no separate admin window to lock a cashier out of.
  return Boolean(user);
}

function openAdminAccess() {
  if (isOwner()) {
    window.open(`${location.pathname}?app=admin`, "_blank", "width=1440,height=900");
    return;
  }
  adminAccessForm.reset();
  adminAccessError.classList.add("hidden");
  adminAccessDialog.showModal();
  window.requestAnimationFrame(() => document.getElementById("adminAccessUsername").focus());
}

async function submitAdminAccess(event) {
  event.preventDefault();
  adminAccessError.classList.add("hidden");
  try {
    const result = await api.post("/api/auth/login", {
      username: document.getElementById("adminAccessUsername").value,
      password: document.getElementById("adminAccessPassword").value
    });
    if (result.user?.role !== "owner") {
      adminAccessError.textContent = t("adminNotOwner");
      adminAccessError.classList.remove("hidden");
      document.getElementById("adminAccessPassword").value = "";
      return;
    }
    adminAccessDialog.close();
    window.open(`${location.pathname}?app=admin#adminToken=${encodeURIComponent(result.token)}`, "_blank", "width=1440,height=900");
  } catch (error) {
    adminAccessError.textContent = error.status === 401 ? t("invalidLogin") : error.message;
    adminAccessError.classList.remove("hidden");
    document.getElementById("adminAccessPassword").value = "";
  }
}

function enterAdminMode(user, token, sameUser) {
  if (!sameUser) {
    state.token = token;
    state.user = user;
    localStorage.setItem("authToken", state.token);
    connectSocket();
  }
  state.adminMode = true;
  state.activePage = "inventory";
  loadAll();
}

function exitAdminMode() {
  if (state.posSession) {
    state.token = state.posSession.token;
    state.user = state.posSession.user;
    state.posSession = null;
    localStorage.setItem("authToken", state.token);
    connectSocket();
  }
  state.adminMode = false;
  state.activePage = "dashboard";
  loadAll();
}

function isPageAllowedInApp(page) {
  // One window now lists every page, so app mode no longer restricts which
  // pages can open. Role restrictions below still apply.
  return APP_PAGES.pos.has(page) || APP_PAGES.admin.has(page);
}

function normalizePageForApp(page) {
  const normalizedPage = page === "cafe" ? "dashboard" : page;
  if (!isPageAllowedInApp(normalizedPage)) return getDefaultPage();
  if (!isOwner() && ["purchases", "itemsSales", "itemsBalance", "settings"].includes(normalizedPage)) return getDefaultPage();
  return normalizedPage;
}

function applyAppModeVisibility() {
  const effectiveMode = (state.appMode === "admin" || state.adminMode) ? "admin" : "pos";
  document.body.dataset.appMode = effectiveMode;
  document.querySelectorAll("[data-app-scope]").forEach((element) => {
    const scopes = String(element.dataset.appScope || "").split(/\s+/);
    element.classList.toggle("app-scope-hidden", !scopes.includes(effectiveMode));
  });
}

async function request(path, options = {}) {
  const requestToken = state.token;
  const res = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {})
    },
    ...options
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== "/api/auth/login" && requestToken && requestToken === state.token) {
      clearAuthentication();
    }
    const error = new Error(res.status === 403 ? t("permissionDenied") : body?.error || "Request failed");
    error.status = res.status;
    throw error;
  }
  return body;
}

async function loadAll() {
  if (!state.user) return;
  try {
    const requests = [
      api.get("/api/devices"),
      api.get("/api/categories"),
      api.get("/api/products"),
      api.get("/api/orders"),
      api.get(`/api/shifts/active?includeActiveSessions=${state.includeActiveSessions}`)
    ];
    if (isOwner()) {
      requests.push(
        api.get(`/api/inventory-movements?${buildLedgerQuery()}`),
        api.get("/api/users"),
        api.get("/api/suppliers")
      );
    }
    const [devices, categories, products, orders, activeShift, ledger = [], users = [], suppliers = []] = await Promise.all(requests);
    state.devices = devices;
    state.categories = categories;
    state.products = products;
    state.users = users;
    state.suppliers = suppliers;
    state.ledger = ledger;
    state.orders = orders;
    state.activeShift = activeShift;
    if (!state.selectedShiftReport || state.selectedShiftReport.status === "active") state.selectedShiftReport = activeShift;
    render();
  } catch (error) {
    setConnectionStatus(error.message);
  }
}

// Native number spinners are drawn by the platform and ignore the app's
// styling, so they are hidden in CSS and replaced with buttons here. Runs
// after each render because most number inputs are rendered dynamically.
function enhanceNumberInputs(root = document) {
  root.querySelectorAll('input[type="number"]:not([data-stepper])').forEach((input) => {
    if (input.closest(".number-field")) return;
    input.dataset.stepper = "1";

    const wrap = document.createElement("div");
    wrap.className = "number-field";
    input.parentNode.insertBefore(wrap, input);

    const step = (direction) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "num-step";
      btn.tabIndex = -1;
      btn.textContent = direction > 0 ? "+" : "\u2212";
      btn.addEventListener("click", () => {
        if (input.disabled || input.readOnly) return;
        direction > 0 ? input.stepUp() : input.stepDown();
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      return btn;
    };

    wrap.appendChild(step(-1));
    wrap.appendChild(input);
    wrap.appendChild(step(1));
  });
}

// ── Liquid selection indicator ────────────────────────────────────────
// One highlight per group rather than a fill on each item. It travels to
// whichever item is selected, stretching along the axis it moves on and
// settling back, so the selection reads as a single body of colour moving.
const LIQUID_GROUPS = [
  { container: ".nav-links", item: ".nav-link", axis: "y" },
  { container: ".tabs", item: ".tab", axis: "x" },
  { container: ".console-filter-track", item: ".console-filter", axis: "x" }
];

const liquidState = new WeakMap();
const liquidLastRect = new Map();

function syncLiquidIndicators() {
  LIQUID_GROUPS.forEach(({ container, item, axis }) => {
    document.querySelectorAll(container).forEach((group, index) => {
      if (!group.classList.contains("has-liquid") || !group.querySelector(".liquid-indicator")) {
        group.classList.add("has-liquid");
        const el = document.createElement("span");
        el.className = "liquid-indicator";
        group.prepend(el);
        liquidState.set(group, { el, key: `${container}#${index}` });
      }
      moveLiquidIndicator(group, group.querySelector(`${item}.selected`), axis);
    });
  });
}

function moveLiquidIndicator(group, target, axis) {
  const state = liquidState.get(group);
  if (!state) return;
  const { el, key } = state;

  // Nothing selected in this group: fade out and keep the last position so
  // the next move animates from somewhere sensible rather than the corner.
  if (!target || target.offsetParent === null) {
    el.classList.remove("is-visible");
    return;
  }

  // offsetLeft/Top are measured from the container's border box while an
  // absolutely positioned child at left:0 sits against its padding box, so on
  // any bordered container the two disagree. Rects avoid that, and they are
  // direction-agnostic, which matters for the RTL layout.
  const groupRect = group.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const borderLeft = parseFloat(getComputedStyle(group).borderLeftWidth) || 0;
  const borderTop = parseFloat(getComputedStyle(group).borderTopWidth) || 0;
  const next = {
    x: targetRect.left - groupRect.left - borderLeft,
    y: targetRect.top - groupRect.top - borderTop + group.scrollTop,
    w: targetRect.width,
    h: targetRect.height
  };
  if (!next.w || !next.h) return;

  const prev = liquidLastRect.get(key);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const place = () => {
    el.style.width = `${next.w}px`;
    el.style.height = `${next.h}px`;
    el.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
  };

  // First paint, a reduced-motion preference, or no real movement: just set it.
  if (!prev || reduced || (prev.x === next.x && prev.y === next.y)) {
    place();
    el.classList.add("is-visible");
    liquidLastRect.set(key, next);
    return;
  }

  const distance = axis === "y" ? Math.abs(next.y - prev.y) : Math.abs(next.x - prev.x);
  // Stretch grows with distance but is capped, so a jump across a long list
  // does not smear the shape the length of the sidebar.
  const stretch = Math.min(1 + distance / 260, 1.45);
  const squash = 1 / (1 + (stretch - 1) * 0.55);
  const midScale = axis === "y" ? `scaleY(${stretch}) scaleX(${squash})` : `scaleX(${stretch}) scaleY(${squash})`;

  el.classList.add("is-visible");
  el.animate(
    [
      { width: `${prev.w}px`, height: `${prev.h}px`, transform: `translate3d(${prev.x}px, ${prev.y}px, 0)` },
      {
        width: `${(prev.w + next.w) / 2}px`,
        height: `${(prev.h + next.h) / 2}px`,
        transform: `translate3d(${(prev.x + next.x) / 2}px, ${(prev.y + next.y) / 2}px, 0) ${midScale}`,
        offset: 0.5
      },
      { width: `${next.w}px`, height: `${next.h}px`, transform: `translate3d(${next.x}px, ${next.y}px, 0)` }
    ],
    { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
  );

  place();
  liquidLastRect.set(key, next);
}


function render() {
  snapshotScrollPositions();
  applyTranslations();
  renderThemeToggle();
  renderPermissions();
  renderNavigation();
  renderRooms();
  renderManagedRooms();
  renderManagedUsers();
  renderSale();
  renderCategories();
  renderProducts();
  renderLedger();
  renderOrders();
  renderShiftInventory();
  renderReceiptSettings();
  renderBillReportFilters();
  renderPurchasesPage();
  renderItemsBalancePage();
  renderLimitNotice();
  renderLowStockBadge();
  checkLowStockAlerts();
  scheduleOverflowLimits();
  enhanceNumberInputs();
  syncLiquidIndicators();
}

function renderPermissions() {
  state.activePage = normalizePageForApp(state.activePage);
  document.querySelectorAll("[data-owner-only]").forEach((element) => {
    element.classList.toggle("role-hidden", !isOwner());
  });
  applyAppModeVisibility();
  const displayName = state.user?.displayName || "";
  const roleLabel = state.user ? t(state.user.role) : "";
  currentUserName.textContent = displayName;
  currentUserRole.textContent = roleLabel;
  if (navUserName) navUserName.textContent = displayName;
  if (navUserRole) navUserRole.textContent = roleLabel;
  if (navAvatar) navAvatar.textContent = initialsFor(displayName);
  state.activePage = normalizePageForApp(state.activePage);
}

function applyLanguage() {
  document.documentElement.lang = state.language;
  document.documentElement.dir = state.language === "ar" ? "rtl" : "ltr";
  applyTranslations();
  renderThemeToggle();
  repaintLoginReveal?.();
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.title = t("appTitle");
}

function applyTheme() {
  document.body.dataset.appTheme = state.theme === "light" ? "light" : "dark";
}

function renderThemeToggle() {
  if (!themeToggleBtn) return;
  const isLight = state.theme === "light";
  const label = isLight ? t("darkMode") : t("lightMode");
  themeToggleBtn.innerHTML = `${themeIcon(isLight ? "moon" : "sun")}<span>${escapeHtml(label)}</span>`;
  themeToggleBtn.setAttribute("aria-label", label);
  themeToggleBtn.setAttribute("aria-pressed", String(isLight));
  themeToggleBtn.classList.toggle("light-active", isLight);
}

function toggleTheme() {
  state.theme = state.theme === "light" ? "dark" : "light";
  localStorage.setItem("appTheme", state.theme);
  applyTheme();
  renderThemeToggle();
}

function renderManagedRooms() {
  ensureConsoleFilter(state.devices);
  const devices = filterDevicesByConsole(state.devices);
  updateConsoleOrganizer(managedConsoleOrganizerEl);
  managedRoomsEl.innerHTML = devices.map(renderManagedRoomCard).join("");
}

function renderManagedRoomCard(device) {
  return `
    <div class="managed-room">
      <div>
        <strong>${escapeHtml(device.name)}</strong>
        <small>
          ${escapeHtml(device.type)} &middot;
          ${t("single")} ${money(device.hourly_single_rate)}/hr &middot;
          ${t("multi")} ${money(device.hourly_multi_rate)}/hr &middot;
          ${statusLabel(device.status)}
        </small>
      </div>
      <div class="product-actions">
        <button onclick="openRoomDialog(${device.id})">${t("edit")}</button>
        <button class="danger" onclick="removeRoom(${device.id})" ${device.activeSession ? "disabled" : ""}>${t("remove")}</button>
      </div>
    </div>
  `;
}

function renderManagedUsers() {
  if (!managedUsersEl) return;
  managedUsersEl.innerHTML = state.users.map((user) => `
    <div class="managed-user">
      <div>
        <strong>${escapeHtml(user.displayName)}</strong>
        <small>@${escapeHtml(user.username)} &middot; ${t(user.role)}</small>
      </div>
      <div class="product-actions">
        <button onclick="openUserDialog(${user.id})">${t("edit")}</button>
        <button class="danger" onclick="removeUser(${user.id})" ${user.id === state.user?.id ? "disabled" : ""}>${t("remove")}</button>
      </div>
    </div>
  `).join("");
}

function setActivePage(page) {
  state.activePage = normalizePageForApp(page);
  if (state.activePage === "dashboard") hideLimitNotice();
  renderNavigation();
  renderLimitNotice();
  scheduleOverflowLimits();
  if (state.activePage === "itemsBalance") loadItemsBalanceReport();
  if (state.activePage === "expenses") loadExpensesList();
}

function renderNavigation() {
  state.activePage = normalizePageForApp(state.activePage);
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("selected", button.dataset.page === state.activePage);
  });
  document.querySelectorAll(".page").forEach((pageEl) => {
    pageEl.classList.toggle("selected", pageEl.id === `${state.activePage}Page`);
  });
  renderPageTitle();
  syncLiquidIndicators();
}

// The topbar heading names the page being viewed rather than repeating the
// product name, which the sidebar brand already carries. Falls back to the
// nav link's own label so a page without a translation key still reads right.
function renderPageTitle() {
  const heading = document.querySelector(".topbar h1");
  if (!heading) return;
  const activeLink = document.querySelector(`.nav-link[data-page="${state.activePage}"]`);
  const label = activeLink?.querySelector("[data-i18n]")?.textContent?.trim();
  heading.textContent = label || t("dashboard");
}

function renderShiftInventory() {
  const shiftOpen = Boolean(state.activeShift);
  document.getElementById("startShiftBtn").classList.toggle("hidden", shiftOpen);
  document.getElementById("closeShiftBtn").classList.toggle("hidden", !shiftOpen);
  // Mark the whole topbar while a shift is open so the stat block and the
  // close button read as live rather than looking identical to the idle state.
  document.body.classList.toggle("shift-active", shiftOpen);
}

function renderShiftReport(report) {
  return `
    <section class="shift-report printable-shift-report">
      <div class="shift-report-head">
        <div><strong>${t("responsibleEmployee")}</strong><span>${escapeHtml(report.employee_name)}</span></div>
        <div><strong>${t("startShift")}</strong><span>${new Date(report.started_at).toLocaleString()}</span></div>
        <div><strong>${t("closeShift")}</strong><span>${report.ended_at ? new Date(report.ended_at).toLocaleString() : t("running")}</span></div>
        <div><strong>${t("shortage")}</strong><span>${report.totalShortage || 0}</span></div>
      </div>
      <section class="shift-inventory-group">
        <h3>${t("operationsInventory")}</h3>
        ${renderShiftItems(report.items.filter((item) => (item.shift_inventory_group || "operations") === "operations"))}
        ${renderShiftSessions(report)}
      </section>
    </section>
  `;
}

function renderShiftSessions(report) {
  return `
    <section class="shift-session-section">
      <div class="shift-session-head">
        <h3>${t("playstationSessions")}</h3>
        <span>${t("sessionsCount")}: ${(report.sessions || []).length}</span>
      </div>
      <div class="shift-session-list shift-session-screen" data-overflow-list data-overflow-items="4" data-overflow-extra-height="48">
        ${(report.sessions || []).length ? report.sessions.map((session) => {
    const activeClass = session.active ? " shift-session-active" : "";
    return `
          <article class="shift-session-item${activeClass}" data-report-session-id="${session.id}">
            <div>
              <strong>${escapeHtml(session.deviceName)} · ${t("sessionNumber")} #${session.id} ${session.active ? `<span class="shift-session-status">${t("activeSession")}</span>` : ""}</strong>
              <small>${escapeHtml(session.consoleType || "PS")} · ${session.mode === "multi" ? t("multi") : t("single")} · ${new Date(session.startTime).toLocaleString()}</small>
            </div>
            <div class="session-report-total">
              <strong data-report-session-total>${money(session.total)}</strong>
              <small><span>${t("play")}</span> <span data-report-session-play>${money(session.playCost)}</span> · <span>${t("cafe")}</span> <span data-report-session-cafe>${money(session.cafeTotal)}</span></small>
            </div>
          </article>
        `;
  }).join("") : `<p>${t("noShiftSessions")}</p>`}
      </div>
      ${renderShiftSessionsPrintTable(report.sessions || [])}
    </section>
  `;
}

function renderShiftSessionsPrintTable(sessions) {
  if (!sessions.length) return `<p class="shift-session-print-empty">${t("noShiftSessions")}</p>`;
  return `
    <div class="shift-session-print-table">
      <table class="shift-table shift-session-table">
        <thead>
          <tr>
            <th>${t("sessionNumber")}</th>
            <th>${t("deviceName")}</th>
            <th>${t("console")}</th>
            <th>${t("mode")}</th>
            <th>${t("sessionStartedAt")}</th>
            <th>${t("sessionEndedAt")}</th>
            <th>${t("play")}</th>
            <th>${t("cafe")}</th>
            <th>${t("total")}</th>
          </tr>
        </thead>
        <tbody>
          ${sessions.map((session) => `
            <tr class="${session.active ? "shift-session-active-row" : ""}" data-report-session-id="${session.id}">
              <td><strong>#${session.id}</strong>${session.active ? `<small>${t("activeSession")}</small>` : ""}</td>
              <td>${escapeHtml(session.deviceName)}</td>
              <td>${escapeHtml(session.consoleType || "PS")}</td>
              <td>${session.mode === "multi" ? t("multi") : t("single")}</td>
              <td>${new Date(session.startTime).toLocaleString()}</td>
              <td>${session.endTime ? new Date(session.endTime).toLocaleString() : t("activeSession")}</td>
              <td data-report-session-play>${money(session.playCost)}</td>
              <td data-report-session-cafe>${money(session.cafeTotal)}</td>
              <td data-report-session-total><strong>${money(session.total)}</strong></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderShiftItems(items) {
  return `
    <div class="shift-table-wrap">
        <table class="shift-table">
          <thead><tr>
            <th>${t("item")}</th><th>${t("openingQuantity")}</th><th>${t("addedQuantity")}</th>
            <th>${t("soldQuantity")}</th><th>${t("expectedQuantity")}</th><th>${t("closingQuantity")}</th><th>${t("difference")}</th>
          </tr></thead>
          <tbody>${items.map((item) => `
            <tr class="${(item.difference_quantity || 0) < 0 ? "shortage-row" : ""}">
              <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category_name || t("uncategorized"))}</small></td>
              <td>${item.opening_quantity}</td><td>${item.added_quantity || 0}</td><td>${item.sold_quantity || 0}</td>
              <td>${item.expected_quantity ?? item.opening_quantity}</td><td>${item.closing_quantity ?? "-"}</td>
              <td>${item.difference_quantity ?? "-"}</td>
            </tr>
          `).join("")}</tbody>
        </table>
    </div>
  `;
}

function openShiftCountDialog(mode) {
  const isClosing = mode === "close";
  const readOnly = !isOwner();
  document.getElementById("shiftCountTitle").textContent = t(isClosing ? "closingInventory" : "openingInventory");
  document.getElementById("shiftCountHelp").textContent = readOnly
    ? t("shiftCountReadOnlyHelp")
    : t(isClosing ? "closingCountHelp" : "openingCountHelp");
  document.getElementById("shiftCountSubmit").dataset.mode = mode;
  document.getElementById("shiftNotes").closest("label").classList.toggle("hidden", isClosing || readOnly);
  document.getElementById("shiftNotes").value = "";
  document.getElementById("shiftCountList").innerHTML = `
    <h3 class="shift-count-group-title">${t("operationsInventory")}</h3>
    ${state.products.filter((product) => (product.shift_inventory_group || "operations") === "operations").map((product) => `
    <label class="shift-count-row">
      <span><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.category_name || t("uncategorized"))}</small></span>
      <input type="number" min="0" step="1" required data-shift-product="${product.id}" value="${product.stock_count}" ${readOnly ? "readonly" : ""} />
    </label>
    `).join("")}
  `;
  shiftCountDialog.showModal();
  enhanceNumberInputs(shiftCountDialog);
  scheduleOverflowLimits();
}

async function submitShiftCount(event) {
  event.preventDefault();
  const inputs = [...document.querySelectorAll("[data-shift-product]")];
  if (!inputs.every((input) => input.checkValidity())) {
    inputs.find((input) => !input.checkValidity())?.reportValidity();
    return;
  }
  const counts = inputs.map((input) => ({ productId: Number(input.dataset.shiftProduct), quantity: Number(input.value) }));
  if (event.currentTarget.dataset.mode === "close") {
    await api.post(`/api/shifts/${state.activeShift.id}/close`, { counts });
  } else {
    await api.post("/api/shifts", { counts, notes: document.getElementById("shiftNotes").value });
  }
  shiftCountDialog.close();
  state.selectedShiftReport = null;
  await loadAll();
}

window.selectShiftReport = async function selectShiftReport(shiftId) {
  state.selectedShiftReport = await api.get(`/api/shifts/${shiftId}?includeActiveSessions=${state.includeActiveSessions}`);
  renderShiftInventory();
};

function printShiftReport() {
  if (!state.selectedShiftReport && !state.activeShift) return;
  document.body.classList.add("printing-shift-report");
  window.print();
  setTimeout(() => document.body.classList.remove("printing-shift-report"), 500);
}

function renderBillReportFilters() {
  const employeeSelect = document.getElementById("billReportEmployee");
  if (!employeeSelect) return;
  const currentValue = employeeSelect.value;
  const allOption = `<option value="">${t("allEmployees")}</option>`;
  const userOptions = (state.users || []).map((user) =>
    `<option value="${user.id}"${String(user.id) === currentValue ? " selected" : ""}>${escapeHtml(user.display_name || user.displayName || user.username)}</option>`
  ).join("");
  employeeSelect.innerHTML = allOption + userOptions;
}

function onBillReportMachineTypeChange() {
  const isCafe = document.getElementById("billReportMachineType")?.value === "cafe";
  document.getElementById("billReportEmployeeField")?.classList.toggle("hidden", isCafe);
}

function buildBillReportQuery() {
  const params = new URLSearchParams();
  const from = document.getElementById("billReportFrom")?.value;
  const to = document.getElementById("billReportTo")?.value;
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const fromHour = document.getElementById("billReportFromHour")?.value;
  const toHour = document.getElementById("billReportToHour")?.value;
  if (fromHour) params.set("fromHour", fromHour);
  if (toHour) params.set("toHour", toHour);
  const machineType = document.getElementById("billReportMachineType")?.value || "all";
  params.set("machineType", machineType);
  const reportType = document.getElementById("billReportType")?.value || "all";
  params.set("reportType", reportType);
  const userId = document.getElementById("billReportEmployee")?.value;
  if (userId && machineType !== "cafe") params.set("userId", userId);
  return params.toString();
}

function resetBillReportFilters() {
  billReportFiltersEl.reset();
  onBillReportMachineTypeChange();
  billReportSummaryEl.classList.add("hidden");
  billReportSummaryEl.innerHTML = "";
}

function renderBillReportSummaryPanel(report) {
  if (report.type === "cafe") {
    const s = report.summary;
    billReportSummaryEl.innerHTML = `
      <div class="bill-summary-stats">
        <div><small>${t("billSummaryTotalSales")}</small><strong>${s.totalSales}</strong></div>
        <div><small>${t("billSummaryRevenue")}</small><strong>${money(s.totalRevenue)}</strong></div>
        <div><small>${t("billSummaryAvgSale")}</small><strong>${money(s.avgSale)}</strong></div>
      </div>`;
  } else {
    const s = report.summary;
    billReportSummaryEl.innerHTML = `
      <div class="bill-summary-stats">
        <div><small>${t("billSummaryTotal")}</small><strong>${s.totalBills}</strong></div>
        <div><small>${t("billSummaryOpen")}</small><strong>${s.openBills}</strong></div>
        <div><small>${t("billSummaryClosed")}</small><strong>${s.closedBills}</strong></div>
        <div><small>${t("billSummaryPlay")}</small><strong>${money(s.totalPlayRevenue)}</strong></div>
        <div><small>${t("billSummaryCafe")}</small><strong>${money(s.totalCafeRevenue)}</strong></div>
        <div><small>${t("billSummaryGrand")}</small><strong>${money(s.grandTotal)}</strong></div>
        <div><small>${t("billSummaryAvgDuration")}</small><strong>${s.avgDurationMinutes} ${t("min")}</strong></div>
      </div>`;
  }
  billReportSummaryEl.classList.remove("hidden");
}

async function openBillReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  writeBillReportWindow(reportWindow, `<p class="report-loading">${t("connecting")}</p>`);
  try {
    const report = await api.get(`/api/reports/bills?${buildBillReportQuery()}`);
    lastBillReport = report;
    renderBillReportSummaryPanel(report);
    const content = report.type === "cafe"
      ? renderCafeSalesReportContent(report)
      : renderSessionsReportContent(report);
    writeBillReportWindow(reportWindow, content);
  } catch (error) {
    writeBillReportWindow(reportWindow, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

function writeReportWindow(reportWindow, title, content) {
  const reportTheme = localStorage.getItem("reportPreviewTheme") || "light";
  const safeTitle = escapeHtml(title);
  reportWindow.document.open();
  reportWindow.document.write(`<!doctype html>
    <html lang="${state.language}" dir="${state.language === "ar" ? "rtl" : "ltr"}">
      <head>
        <meta charset="UTF-8" />
        <title>${safeTitle}</title>
        <link rel="stylesheet" href="/styles.css" />
      </head>
      <body class="standalone-report-window" data-report-theme="${reportTheme}">
        <header class="standalone-report-toolbar">
          <h1>${safeTitle}</h1>
          <div class="standalone-report-toolbar-actions">
            <div class="report-theme-toggle" role="group" aria-label="${safeTitle}">
              <button type="button" class="report-theme-button" data-report-theme-button="light" onclick="window.__setReportTheme('light')">${t("lightBackgroundMode")}</button>
              <button type="button" class="report-theme-button" data-report-theme-button="dark" onclick="window.__setReportTheme('dark')">${t("darkBackgroundMode")}</button>
            </div>
            <button type="button" onclick="window.print()">${t("printSavePdf")}</button>
          </div>
        </header>
        <main class="standalone-report-content">${content}</main>
        <script>
          (function () {
            const body = document.body;
            const buttons = Array.from(document.querySelectorAll('[data-report-theme-button]'));
            function applyTheme(theme) {
              const nextTheme = theme === 'dark' ? 'dark' : 'light';
              body.dataset.reportTheme = nextTheme;
              buttons.forEach((button) => {
                button.classList.toggle('selected', button.dataset.reportThemeButton === nextTheme);
              });
              try {
                localStorage.setItem('reportPreviewTheme', nextTheme);
              } catch {}
            }
            window.__setReportTheme = applyTheme;
            applyTheme(body.dataset.reportTheme || 'light');
          }());
        </script>
      </body>
    </html>`);
  reportWindow.document.close();
}

function writeBillReportWindow(reportWindow, content) {
  writeReportWindow(reportWindow, t("billReport"), content);
}

async function openItemsSalesReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("itemsSalesReport");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  const from = document.getElementById("itemsSalesFrom").value;
  const to   = document.getElementById("itemsSalesTo").value;
  const params = new URLSearchParams();
  if (from) params.set("startDate", from);
  if (to)   params.set("endDate", to);
  try {
    const data = await api.get(`/api/reports/items-sales?${params}`);
    lastItemsSalesReport = data;
    writeReportWindow(reportWindow, title, renderItemsSalesHTML(data));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

async function openItemsBalanceReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("itemsBalanceReport");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  try {
    const data = await api.get("/api/reports/items-balance");
    lastItemsBalanceReport = data;
    writeReportWindow(reportWindow, title, renderItemsBalanceHTML(data));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

async function openPurchaseReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("purchaseReport");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  const from = document.getElementById("purchaseReportFrom").value;
  const to   = document.getElementById("purchaseReportTo").value;
  const params = new URLSearchParams();
  if (from) params.set("startDate", from);
  if (to)   params.set("endDate", to);
  try {
    const data = await api.get(`/api/reports/purchases?${params}`);
    lastPurchaseReport = data;
    writeReportWindow(reportWindow, title, renderPurchaseReportHTML(data));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

function renderSessionsReportContent({ summary, sessions }) {
  if (!sessions.length) return `<p class="report-empty">${t("noMatchingBills")}</p>`;

  const summaryCards = `
    <div class="bill-report-summary-cards">
      <div><small>${t("billSummaryTotal")}</small><strong>${summary.totalBills}</strong></div>
      <div><small>${t("billSummaryOpen")}</small><strong>${summary.openBills}</strong></div>
      <div><small>${t("billSummaryClosed")}</small><strong>${summary.closedBills}</strong></div>
      <div><small>${t("billSummaryPlay")}</small><strong>${money(summary.totalPlayRevenue)}</strong></div>
      <div><small>${t("billSummaryCafe")}</small><strong>${money(summary.totalCafeRevenue)}</strong></div>
      <div><small>${t("billSummaryGrand")}</small><strong>${money(summary.grandTotal)}</strong></div>
      <div><small>${t("billSummaryAvgDuration")}</small><strong>${summary.avgDurationMinutes} ${t("min")}</strong></div>
    </div>`;

  const tableRows = sessions.map((s, i) => {
    const totalDiscount = (s.playDiscount || 0) + (s.cafeDiscount || 0);
    const durationStr = s.elapsedMinutes ? `${s.elapsedMinutes} ${t("min")}` : "-";
    const isActive = s.status === "active";
    const consoleClass = (s.consoleType || "ps").toLowerCase().replace(/\s/g, "-");
    return `
      <tr class="${isActive ? "shift-session-active-row" : ""}">
        <td><strong>${i + 1}</strong></td>
        <td>${escapeHtml(s.deviceName)}</td>
        <td><span class="console-type-badge console-${consoleClass}">${escapeHtml(s.consoleType || "PS")}</span></td>
        <td>${s.mode === "multi" ? t("multi") : t("single")}</td>
        <td>${escapeHtml(s.employeeName || "-")}</td>
        <td><small>${new Date(s.startTime).toLocaleString()}</small></td>
        <td><small>${s.endTime ? new Date(s.endTime).toLocaleString() : "-"}</small></td>
        <td>${durationStr}</td>
        <td>${money(s.playCost)}</td>
        <td>${money(s.cafeTotal)}</td>
        <td><small class="cafe-items-cell">${escapeHtml(s.cafeItems || "-")}</small></td>
        <td>${totalDiscount ? money(totalDiscount) : "-"}</td>
        <td><strong>${money(s.total)}</strong></td>
        <td><span class="bill-status-badge ${isActive ? "bill-status-open" : "bill-status-closed"}">${isActive ? t("activeStatus") : t("closedStatus")}</span></td>
      </tr>`;
  }).join("");

  const totalDurationMinutes = sessions.reduce((n, s) => n + (s.elapsedMinutes || 0), 0);
  const totalPlayCost = sessions.reduce((n, s) => n + (s.playCost || 0), 0);
  const totalCafeTotal = sessions.reduce((n, s) => n + (s.cafeTotal || 0), 0);
  const totalDiscount = sessions.reduce((n, s) => n + (s.playDiscount || 0) + (s.cafeDiscount || 0), 0);
  const grandTotal = sessions.reduce((n, s) => n + (s.total || 0), 0);

  const tfoot = `
    <tfoot>
      <tr class="report-totals-row">
        <td></td><td></td><td></td><td></td><td></td><td></td><td></td>
        <td><strong>${totalDurationMinutes} ${t("min")}</strong></td>
        <td><strong>${money(totalPlayCost)}</strong></td>
        <td><strong>${money(totalCafeTotal)}</strong></td>
        <td></td>
        <td><strong>${totalDiscount ? money(totalDiscount) : "-"}</strong></td>
        <td><strong>${money(grandTotal)}</strong></td>
        <td></td>
      </tr>
    </tfoot>`;

  return `
    <section class="shift-report bill-report-section">
      ${summaryCards}
      <div class="shift-table-wrap">
        <table class="shift-table bill-report-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${t("billTableDevice")}</th>
              <th>${t("billTableType")}</th>
              <th>${t("billTableMode")}</th>
              <th>${t("billTableEmployee")}</th>
              <th>${t("billTableStarted")}</th>
              <th>${t("billTableEnded")}</th>
              <th>${t("billTableDuration")}</th>
              <th>${t("billTablePlay")}</th>
              <th>${t("billTableCafe")}</th>
              <th>${t("billTableCafeItems")}</th>
              <th>${t("billTableDiscount")}</th>
              <th>${t("billTableTotal")}</th>
              <th>${t("billTableStatus")}</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
          ${tfoot}
        </table>
      </div>
    </section>`;
}

function renderCafeSalesReportContent({ summary, sales }) {
  if (!sales.length) return `<p class="report-empty">${t("noMatchingBills")}</p>`;

  const summaryCards = `
    <div class="bill-report-summary-cards">
      <div><small>${t("billSummaryTotalSales")}</small><strong>${summary.totalSales}</strong></div>
      <div><small>${t("billSummaryRevenue")}</small><strong>${money(summary.totalRevenue)}</strong></div>
      <div><small>${t("billSummaryAvgSale")}</small><strong>${money(summary.avgSale)}</strong></div>
    </div>`;

  const tableRows = sales.map((s, i) => `
    <tr>
      <td><strong>${i + 1}</strong></td>
      <td><small>${new Date(s.created_at).toLocaleString()}</small></td>
      <td>${escapeHtml(s.items_summary || "-")}</td>
      <td><strong>${money(s.total)}</strong></td>
      <td>${escapeHtml(s.payment_method || "cash")}</td>
    </tr>`).join("");

  const totalRevenue = sales.reduce((n, s) => n + (s.total || 0), 0);

  const tfoot = `
    <tfoot>
      <tr class="report-totals-row">
        <td></td><td></td><td></td>
        <td><strong>${money(totalRevenue)}</strong></td>
        <td></td>
      </tr>
    </tfoot>`;

  return `
    <section class="shift-report bill-report-section">
      ${summaryCards}
      <div class="shift-table-wrap">
        <table class="shift-table bill-report-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${t("billTableTime")}</th>
              <th>${t("billTableItems")}</th>
              <th>${t("billTableTotal")}</th>
              <th>${t("billTableMethod")}</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
          ${tfoot}
        </table>
      </div>
    </section>`;
}

function renderSale() {
  document.querySelectorAll(".tab").forEach((button) => {
    button.classList.toggle("selected", button.dataset.saleType === state.saleType);
  });
  syncLiquidIndicators();

  saleRoomFieldEl.classList.toggle("hidden", state.saleType !== "room");
  saleSessionEl.innerHTML = activeSessionOptions();
  saleProductsEl.innerHTML = state.products.map((product) => `
    <button
      class="sale-product ${product.is_low_stock ? "low-stock-button" : ""}"
      onclick="addToSaleCart(${product.id})"
      ${product.stock_count <= 0 ? "disabled" : ""}
    >
      <strong>${escapeHtml(product.name)}</strong>
      <span>${money(product.price)} / ${product.stock_count}</span>
    </button>
  `).join("");

  saleCartEl.innerHTML = state.saleCart.length === 0
    ? `<p>${t("noItemsSelected")}</p>`
    : state.saleCart.map((item) => {
      const product = state.products.find((candidate) => candidate.id === item.productId);
      if (!product) return "";
      return `
        <div class="cart-row">
          <div>
            <strong>${escapeHtml(product.name)}</strong>
            <small>${money(product.price)} ${t("each")}</small>
          </div>
          <div class="cart-actions">
            <button onclick="changeSaleQuantity(${product.id}, -1)">-</button>
            <strong>${item.quantity}</strong>
            <button onclick="changeSaleQuantity(${product.id}, 1)">+</button>
          </div>
        </div>
      `;
    }).join("");

  saleTotalEl.textContent = money(getSaleTotal());
  scheduleOverflowLimits();
}

function activeSessionOptions() {
  const activeDevices = state.devices.filter((device) => device.activeSession);
  if (activeDevices.length === 0) {
    return `<option value="">${t("noActiveStations")}</option>`;
  }
  return activeDevices.map((device) => `
    <option value="${device.activeSession.sessionId}">${escapeHtml(device.name)}</option>
  `).join("");
}

// Renders the console-organizer into a persistent container, but ONLY when its
// content actually changes (filter selection, device set, or language). renderRooms()
// runs on every websocket event and timer tick; if we blew away the innerHTML each
// time, the scrollable .console-filter-track would be recreated and its horizontal
// scroll position reset to the start. Gating on a content signature keeps the track
// element alive so the scrollbar stays put. Scroll is also preserved across the rare
// genuine rebuild (e.g. clicking a filter).
function updateConsoleOrganizer(container, options = {}) {
  if (!container) return;
  ensureConsoleFilter(state.devices);
  const consoleOptions = getConsoleOptions(state.devices);
  const signature = JSON.stringify({
    filter: state.consoleFilter,
    cash: Boolean(options.showCashSale),
    lang: state.language,
    options: consoleOptions.map((option) => [option.value, option.label, option.count])
  });
  if (container.dataset.organizerSignature === signature) return;
  const prevTrack = container.querySelector(".console-filter-track");
  const prevScroll = prevTrack ? prevTrack.scrollLeft : 0;
  container.innerHTML = renderConsoleOrganizer(state.devices, options);
  container.dataset.organizerSignature = signature;
  if (prevScroll) {
    const newTrack = container.querySelector(".console-filter-track");
    if (newTrack) newTrack.scrollLeft = prevScroll;
  }
}

function renderConsoleOrganizer(devices, options = {}) {
  ensureConsoleFilter(devices);
  const consoleOptions = getConsoleOptions(devices);
  return `
    <section class="console-organizer">
      <div>
        <small>${t("consoleOrganizer")}</small>
        <strong>${state.consoleFilter === "all" ? t("allDevices") : escapeHtml(state.consoleFilter)}</strong>
      </div>
      <div class="console-filter-track">
        ${consoleOptions.map((option) => `
          <button
            type="button"
            class="console-filter ${state.consoleFilter === option.value ? "selected" : ""} ${consoleClass(option.value)}"
            onclick="setConsoleFilter('${encodeURIComponent(option.value)}')"
            aria-pressed="${state.consoleFilter === option.value}"
          >
            <span>${escapeHtml(option.label)}</span>
            <strong>${option.count}</strong>
          </button>
        `).join("")}
        ${options.showCashSale ? `
          <button
            type="button"
            class="console-filter cash-sale-filter"
            onclick="openCashSale()"
          >
            <span>${t("payWithCash")}</span>
            <strong>EGP</strong>
          </button>
        ` : ""}
      </div>
    </section>
  `;
}

function getConsoleOptions(devices) {
  const counts = devices.reduce((summary, device) => {
    const consoleType = getConsoleType(device);
    summary.set(consoleType, (summary.get(consoleType) || 0) + 1);
    return summary;
  }, new Map());
  const options = [{ value: "all", label: t("allDevices"), count: devices.length }];
  [...counts.entries()]
    .sort(([a], [b]) => consoleRank(a) - consoleRank(b) || a.localeCompare(b))
    .forEach(([value, count]) => options.push({ value, label: value, count }));
  return options;
}

function filterDevicesByConsole(devices) {
  const query = state.stationSearch.trim().toLocaleLowerCase();
  const matchesSearch = (device) => !query
    || String(device.name || "").toLocaleLowerCase().includes(query)
    || String(device.console_type || device.type || "").toLocaleLowerCase().includes(query);
  const byConsole = state.consoleFilter === "all"
    ? devices
    : devices.filter((device) => getConsoleType(device) === state.consoleFilter);
  return byConsole.filter(matchesSearch);
}

function ensureConsoleFilter(devices) {
  if (state.consoleFilter === "all") return;
  const exists = devices.some((device) => getConsoleType(device) === state.consoleFilter);
  if (!exists) state.consoleFilter = "all";
}

function getConsoleType(device) {
  return String(device.console_type || device.type || "Other").toUpperCase();
}

function consoleRank(consoleType) {
  return { ALL: -1, PS5: 0, PS4: 1, PS3: 2 }[consoleType] ?? 99;
}

function consoleClass(consoleType) {
  return `console-${String(consoleType).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

window.setConsoleFilter = function setConsoleFilter(value) {
  state.consoleFilter = decodeURIComponent(value);
  renderRooms();
  renderManagedRooms();
  scheduleOverflowLimits();
};

window.openCashSale = function openCashSale() {
  state.activePage = "dashboard";
  state.saleType = "cash";
  setSaleStatus("");
  renderNavigation();
  renderSale();
  document.querySelector(".dashboard-cafe-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

function renderRooms() {
  ensureConsoleFilter(state.devices);
  const counts = state.devices.reduce((summary, device) => {
    if (device.activeSession?.isPaused) summary.paused += 1;
    else if (device.status === "occupied") summary.active += 1;
    else if (device.status === "available") summary.available += 1;
    else if (device.status === "maintenance") summary.paused += 1;
    else if (device.status === "offline") summary.offline += 1;
    return summary;
  }, { available: 0, active: 0, paused: 0, offline: 0 });
  stationSummaryEl.textContent = t("stationSummary")
    .replace("{available}", counts.available)
    .replace("{active}", counts.active)
    .replace("{paused}", counts.paused)
    .replace("{offline}", counts.offline);

  const sortedDevices = [...state.devices].sort((a, b) => {
    const aOverLimit = isDeviceOverLimit(a) ? 1 : 0;
    const bOverLimit = isDeviceOverLimit(b) ? 1 : 0;
    if (aOverLimit !== bOverLimit) return bOverLimit - aOverLimit;
    return a.id - b.id;
  });
  const visibleDevices = filterDevicesByConsole(sortedDevices);

  updateConsoleOrganizer(consoleOrganizerEl, { showCashSale: true });
  roomsEl.innerHTML = visibleDevices.map(renderRoomCard).join("");
  syncLiquidIndicators();
}

function renderRoomCard(device) {
  const bill = device.activeSession;
  const status = device.status;
  const occupied = status === "occupied";
  const canStart = status === "available";
  const overLimit = occupied && getLiveLimitState(bill).isOverLimit;
  const visualState = bill?.isPaused ? "paused" : status;
  const liveSeconds = bill ? getLiveElapsedSeconds(bill) : 0;
  return `
    <article class="room room-${visualState} ${overLimit ? "room-overlimit" : ""}" data-session-id="${bill?.sessionId || ""}">
      <div class="room-head">
        <div>
          <strong class="station-name">${escapeHtml(device.name)}</strong>
          <small>${device.is_vip ? "VIP · " : ""}${escapeHtml(device.console_type || device.type)}</small>
        </div>
        <span class="console-badge ${consoleClass(getConsoleType(device))}">${escapeHtml(device.console_type || "PS")}</span>
      </div>

      <div class="station-state state-${visualState}">
        <i class="state-dot"></i>
        <span data-live-state-label>${bill?.isPaused ? t("paused") : statusLabel(status)}</span>
      </div>

      <div class="station-display">
        <strong class="station-timer" data-live-timer>${occupied ? formatDuration(liveSeconds) : "--:--:--"}</strong>
        ${occupied ? `<span class="station-cost" data-live-cost>${money(getLiveTotal(bill))}</span>` : ""}
      </div>
      <div class="station-meta">
        ${occupied ? `<small data-live-session-meta>${bill.sessionType === "limit" ? formatLimit(bill) : t("openTime")} · ${bill.mode === "multi" ? t("multi") : t("single")}</small>` : `<small>${t("single")} ${money(device.hourly_single_rate)}/hr · ${t("multi")} ${money(device.hourly_multi_rate)}/hr</small>`}
      </div>
      ${overLimit ? `<div class="limit-ended-badge"><span>!</span>${t("limitEnded")}</div>` : ""}
      ${occupied ? `<div class="mode-breakdown" data-live-mode-breakdown>${renderModeBreakdown(bill)}</div>` : ""}

      <div class="station-actions">
        ${occupied
          ? renderSessionControls(bill)
          : `
            <button class="station-action start-open" onclick="openStart(${device.id}, 'open')" ${canStart ? "" : "disabled"} title="${t("startOpen")}"><span>▶</span>${t("startOpen")}</button>
            <button class="station-action start-fixed" onclick="openStart(${device.id}, 'limit')" ${canStart ? "" : "disabled"} title="${t("startFixed")}"><span>◷</span>${t("startFixed")}</button>
          `}
      </div>

      ${occupied || !isOwner() ? "" : renderStatusControls(device)}
      ${occupied ? renderTransferControl(bill) : ""}
      ${occupied ? renderStationCoffeeCorner(bill) : ""}
    </article>
  `;
}

function renderStationCoffeeCorner(bill) {
  const products = state.products;
  return `
    <section class="station-coffee-corner">
      <div class="station-cafe-head">
        <strong>${t("coffeeCorner")}</strong>
        <span>${money(bill.cafeTotal || 0)}</span>
      </div>
      <div class="station-coffee-products">
        ${products.length === 0
          ? `<p>${t("noProductsAvailable")}</p>`
          : products.map((product) => `
            <button
              type="button"
              class="station-coffee-product ${product.is_low_stock ? "low-stock-button" : ""}"
              onclick="addItem(${bill.sessionId}, ${product.id})"
              ${product.stock_count <= 0 ? "disabled" : ""}
              title="${escapeHtml(product.name)}"
            >
              <strong>${escapeHtml(product.name)}</strong>
              <span>${money(product.price)} · ${product.stock_count}</span>
            </button>
          `).join("")}
      </div>
      ${renderStationCafeItems(bill)}
    </section>
  `;
}

function renderStationCafeItems(bill) {
  const items = bill?.cafeItems || [];
  if (items.length === 0) return "";
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return `
    <section class="station-cafe-box">
      <div class="station-cafe-head">
        <strong>${t("cafe")}</strong>
        <span>${itemCount} · ${money(bill.cafeTotal || 0)}</span>
      </div>
      <div class="station-cafe-list">
        ${items.map((item) => `
          <div class="station-cafe-item">
            <span title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
            <strong>×${item.quantity}</strong>
            <small>${money(item.total)}</small>
            <button
              type="button"
              class="station-cafe-return"
              onclick="returnCafeItem(${bill.sessionId}, ${item.productId}, ${item.unitPrice})"
              title="${t("returnItem")}"
              aria-label="${t("returnItem")}"
            >−</button>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function updateLiveDashboard() {
  let activeRevenue = 0;

  for (const device of state.devices) {
    const bill = device.activeSession;
    if (!bill) continue;

    const liveTotal = getLiveTotal(bill);
    const liveCafeTotal = bill.cafeTotal || 0;
    const livePlayCost = Math.max(0, liveTotal - liveCafeTotal);
    activeRevenue += liveTotal;

    document.querySelectorAll(`[data-report-session-id="${bill.sessionId}"]`).forEach((sessionRow) => {
      const reportTotal = sessionRow.querySelector("[data-report-session-total]");
      const reportPlay = sessionRow.querySelector("[data-report-session-play]");
      const reportCafe = sessionRow.querySelector("[data-report-session-cafe]");
      if (reportTotal) reportTotal.textContent = money(liveTotal);
      if (reportPlay) reportPlay.textContent = money(livePlayCost);
      if (reportCafe) reportCafe.textContent = money(liveCafeTotal);
    });

    const card = roomsEl.querySelector(`[data-session-id="${bill.sessionId}"]`);
    if (!card) continue;

    const timer = card.querySelector("[data-live-timer]");
    const cost = card.querySelector("[data-live-cost]");
    const meta = card.querySelector("[data-live-session-meta]");
    const modeBreakdown = card.querySelector("[data-live-mode-breakdown]");
    if (timer) timer.textContent = formatDuration(getLiveElapsedSeconds(bill));
    if (cost) cost.textContent = money(liveTotal);
    if (meta) {
      meta.textContent = `${bill.sessionType === "limit" ? formatLimit(bill) : t("openTime")} · ${bill.mode === "multi" ? t("multi") : t("single")}`;
    }
    if (modeBreakdown) modeBreakdown.innerHTML = renderModeBreakdown(bill);

    card.classList.toggle("room-overlimit", getLiveLimitState(bill).isOverLimit);
  }

  activeRevenueEl.textContent = money(activeRevenue);
}

function renderSessionControls(bill) {
  const targetMode = bill.mode === "multi" ? "single" : "multi";
  const switchLabel = targetMode === "multi" ? t("switchToMulti") : t("switchToSingle");
  return `
    <button class="station-action add-order" onclick="openCafeForSession(${bill.sessionId})" title="${t("addOrder")}"><span>＋</span>${t("addOrder")}</button>
    <button class="station-action switch-mode" onclick="switchSessionMode(${bill.sessionId}, '${targetMode}')" ${bill.isPaused ? "disabled" : ""} title="${switchLabel}"><span>⇄</span>${switchLabel}</button>
    ${bill.isPaused
      ? `<button class="station-action resume-action" onclick="resumeSession(${bill.sessionId})" title="${t("resume")}"><span>▶</span>${t("resume")}</button>`
      : `<button class="station-action pause-action" onclick="pauseSession(${bill.sessionId})" title="${t("pause")}"><span>Ⅱ</span>${t("pause")}</button>`}
    <button class="station-action close-action" onclick="openCloseDialog(${bill.sessionId})" title="${t("closeAndBill")}"><span>■</span>${t("closeAndBill")}</button>
  `;
}

function renderModeBreakdown(bill) {
  const durations = getLiveModeDurations(bill);
  const currentSegment = getCurrentModeSegment(bill);
  const previousSegment = getPreviousModeSegment(bill);
  return `
    <span><small>${t("singleTime")}</small><strong>${formatDuration(durations.single)}</strong></span>
    <span><small>${t("multiTime")}</small><strong>${formatDuration(durations.multi)}</strong></span>
    <span class="mode-rate-row"><small>${t("currentMode")}: ${modeLabel(bill.mode)} · ${t("hourlyPrice")} ${money(currentSegment?.hourlyRate ?? bill.hourlyRate)}/hr</small><strong>${t("modeAmountDue")} ${money(getModeSegmentCost(currentSegment))}</strong></span>
    ${previousSegment ? `<span class="mode-rate-row previous-mode"><small>${t("previousMode")}: ${modeLabel(previousSegment.mode)} · ${t("hourlyPrice")} ${money(previousSegment.hourlyRate)}/hr</small><strong>${t("modeAmountDue")} ${money(getModeSegmentCost(previousSegment))}</strong></span>` : ""}
  `;
}

function renderTransferControl(bill) {
  const targets = state.devices.filter((device) => device.status === "available" && device.id !== bill.deviceId);
  if (targets.length === 0) {
    return `<div class="transfer-row"><span>${t("noTransferStations")}</span></div>`;
  }

  return `
    <div class="transfer-row">
      <select id="transfer-${bill.sessionId}" aria-label="${t('transferTo')}">
        ${targets.map((device) => `<option value="${device.id}">${escapeHtml(device.name)} (${escapeHtml(device.type)})</option>`).join("")}
      </select>
      <button onclick="transferSession(${bill.sessionId})">${t("transfer")}</button>
    </div>
  `;
}

function renderQuickProducts(sessionId) {
  return `
    <div class="quick-products">
      ${state.products.slice(0, 5).map((product) => `
        <button
          class="${product.is_low_stock ? "low-stock-button" : ""}"
          onclick="addItem(${sessionId}, ${product.id})"
          ${product.stock_count <= 0 ? "disabled" : ""}
        >
          ${escapeHtml(product.name)} (${product.stock_count})
        </button>
      `).join("")}
    </div>
  `;
}

function renderStatusControls(device) {
  const statuses = ["available", "maintenance", "offline"];
  return `
    <div class="status-controls" aria-label="Device status">
      ${statuses.map((status) => `
        <button
          class="status-control ${device.status === status ? "selected" : ""}"
          onclick="setDeviceStatus(${device.id}, '${status}')"
          ${device.status === status ? "disabled" : ""}
        >
          ${statusLabel(status)}
        </button>
      `).join("")}
    </div>
  `;
}

function renderProducts() {
  const query = state.inventorySearch.trim().toLocaleLowerCase();
  const filteredProducts = state.products.filter((product) => {
    if (!query) return true;
    return [product.name, product.category_name, product.sku]
      .some((value) => String(value || "").toLocaleLowerCase().includes(query));
  });
  productsEl.innerHTML = filteredProducts.length === 0
    ? `<p class="empty-inventory-results">${t("noInventoryResults")}</p>`
    : filteredProducts.map((product) => `
    <div class="product ${product.is_low_stock ? "product-low-stock" : ""}">
      <div>
        <strong>
          ${escapeHtml(product.name)}
          ${product.is_low_stock ? `<span class="low-stock-label">${t("lowStock")}</span>` : ""}
        </strong>
        <small>
          ${escapeHtml(product.category_name || t("uncategorized"))} &middot;
          ${t("sell")} ${money(product.price)} &middot;
          ${isOwner() ? `${t("cost")} ${money(product.cost_price || 0)} &middot;` : ""}
          ${t("stock")} ${product.stock_count} / ${t("alertBelow")} ${product.low_stock_threshold}
          ${product.sku ? `&middot; SKU ${escapeHtml(product.sku)}` : ""}
        </small>
      </div>
      ${isOwner() ? `<div class="product-actions">
        <button onclick="openProductDialog(${product.id})">${t("edit")}</button>
        <button onclick="restock(${product.id})">${t("restock")}</button>
        <button class="danger" onclick="removeProduct(${product.id})">${t("remove")}</button>
      </div>` : ""}
    </div>
  `).join("");
  scheduleOverflowLimits();
}

function renderCategories() {
  categoriesEl.innerHTML = state.categories.map((category) => `
    <span class="category-chip">
      ${escapeHtml(category.name)}
      ${isOwner() ? `<button class="chip-remove" type="button" title="${t("removeCategory")}" aria-label="${t("removeCategory")}" onclick="removeCategory(${category.id})">&times;</button>` : ""}
    </span>
  `).join("");
}

const LEDGER_REASON_LABEL_KEYS = {
  opening_stock: "reasonOpeningStock",
  sale: "reasonSale",
  cash_sale: "reasonCashSale",
  customer_return: "reasonCustomerReturn",
  manual_adjustment: "reasonManualAdjustment",
  spoilage: "spoilage",
  staff_consumption: "staffConsumption",
  audit_correction: "auditCorrection"
};

function reasonLabel(reason) {
  const key = LEDGER_REASON_LABEL_KEYS[reason];
  return key ? t(key) : reason;
}

function buildLedgerQuery() {
  const params = new URLSearchParams();
  const from = document.getElementById("ledgerFrom")?.value;
  const to = document.getElementById("ledgerTo")?.value;
  const reason = document.getElementById("ledgerReason")?.value;
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (reason && reason !== "all") params.set("reason", reason);
  return params.toString();
}

function resetLedgerFilters() {
  document.getElementById("ledgerFilters")?.reset();
  loadAll();
}

async function exportLedgerCsv() {
  try {
    const params = new URLSearchParams(buildLedgerQuery());
    params.set("limit", "5000");
    const movements = await api.get(`/api/inventory-movements?${params}`);
    downloadCSV("inventory-ledger.csv", movements.map((movement) => ({
      date: movement.created_at,
      product: movement.product_name,
      sku: movement.sku || "",
      category: movement.category_name || "",
      reason: reasonLabel(movement.reason),
      quantity: movement.quantity,
      reference: movement.reference_type ? `${movement.reference_type} #${movement.reference_id}` : ""
    })));
  } catch (error) {
    alert(error.message);
  }
}

async function openLedgerReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("ledger");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  try {
    const params = new URLSearchParams(buildLedgerQuery());
    params.set("limit", "5000");
    const movements = await api.get(`/api/inventory-movements?${params}`);
    writeReportWindow(reportWindow, title, renderLedgerReportHTML(movements));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

function renderLedgerReportHTML(movements) {
  if (!movements.length) return `<p class="purchase-report-empty">${t("noMovements")}</p>`;

  const totalIn = movements.filter((m) => m.quantity > 0).reduce((n, m) => n + m.quantity, 0);
  const totalOut = movements.filter((m) => m.quantity < 0).reduce((n, m) => n + Math.abs(m.quantity), 0);

  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("distinctItems")}</small><strong>${movements.length}</strong></div>
      <div><small>${t("added")}</small><strong class="profit-positive">+${totalIn}</strong></div>
      <div><small>${t("sold")}</small><strong class="profit-negative">-${totalOut}</strong></div>
    </div>`;

  const rows = movements.map((movement) => `
    <tr>
      <td>${new Date(movement.created_at).toLocaleString()}</td>
      <td>${escapeHtml(movement.product_name)}</td>
      <td>${escapeHtml(movement.category_name || t("uncategorized"))}</td>
      <td>${escapeHtml(reasonLabel(movement.reason))}</td>
      <td class="${movement.quantity >= 0 ? "profit-positive" : "profit-negative"}">${movement.quantity > 0 ? "+" : ""}${movement.quantity}</td>
      <td>${movement.reference_type ? `${escapeHtml(movement.reference_type)} #${movement.reference_id}` : ""}</td>
    </tr>`).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("billTableTime")}</th>
          <th>${t("productName")}</th>
          <th>${t("category")}</th>
          <th>${t("adjustReason")}</th>
          <th>${t("quantity")}</th>
          <th>${t("reference")}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderLedger() {
  ledgerEl.innerHTML = state.ledger.length === 0
    ? `<p>${t("noMovements")}</p>`
    : state.ledger.map((movement) => `
      <div class="ledger-row ${movement.quantity < 0 ? "out" : "in"}">
        <div>
          <strong>${escapeHtml(movement.product_name)}</strong>
          <small>
            ${escapeHtml(reasonLabel(movement.reason))}
            ${movement.reference_type ? `&middot; ${escapeHtml(movement.reference_type)} #${movement.reference_id}` : ""}
          </small>
        </div>
        <div class="ledger-meta">
          <strong>${movement.quantity > 0 ? "+" : ""}${movement.quantity}</strong>
          <small>${new Date(movement.created_at).toLocaleString()}</small>
          <button class="danger compact-button" onclick="removeMovement(${movement.id})">${t("remove")}</button>
        </div>
      </div>
    `).join("");
}

function renderOrders() {
  ordersEl.innerHTML = state.orders.length === 0
    ? `<p>${t("noKitchenOrders")}</p>`
    : state.orders.map((order) => `
      <article class="order">
        <div class="order-head">
          <strong>#${order.id} &middot; ${escapeHtml(order.device_name)}</strong>
          <small>${escapeHtml(order.status)}</small>
        </div>
        <p>${order.items.map((item) => `${item.quantity}x ${escapeHtml(item.name)}`).join(", ")}</p>
        <div class="actions">
          <button onclick="setOrderStatus(${order.id}, 'preparing')">${t("preparing")}</button>
          <button class="primary" onclick="setOrderStatus(${order.id}, 'served')">${t("served")}</button>
        </div>
      </article>
    `).join("");
}

window.openStart = function openStart(deviceId, sessionType = "open") {
  const device = state.devices.find((item) => item.id === deviceId);
  const notesEl = document.getElementById("sessionNotes");
  document.getElementById("startDeviceId").value = deviceId;
  document.getElementById("startTitle").textContent = `${t("startSession")} ${device?.name || ""}`.trim();
  notesEl.value = "";
  sessionTypeEl.value = sessionType;
  sessionModeEl.value = "single";
  durationMinutesEl.value = 120;
  [sessionTypeEl, sessionModeEl, durationMinutesEl, notesEl].forEach((control) => {
    control.disabled = false;
    control.readOnly = false;
    control.removeAttribute("inert");
    control.removeAttribute("aria-disabled");
  });
  updateStartDialogPreview();
  showInteractiveDialog(startDialog, sessionType === "limit" ? durationMinutesEl : notesEl);
};

window.openCafeForSession = function openCafeForSession(sessionId) {
  state.activePage = "dashboard";
  state.saleType = "room";
  renderNavigation();
  renderSale();
  saleSessionEl.value = String(sessionId);
};

window.openRoomDialog = function openRoomDialog(deviceId) {
  const device = deviceId ? state.devices.find((item) => item.id === deviceId) : null;
  document.getElementById("roomTitle").textContent = device ? t("editRoom") : t("addRoomTitle");
  document.getElementById("roomId").value = device?.id || "";
  document.getElementById("roomName").value = device?.name || "";
  document.getElementById("roomConsoleType").value = device?.console_type || "PS5";
  document.getElementById("roomIsVip").checked = Boolean(device?.is_vip);
  document.getElementById("roomAllowTotalOverride").checked = Boolean(device?.allow_total_override);
  document.getElementById("roomLimitTotalOverride").checked = Boolean(device?.limit_total_override);
  document.getElementById("roomSingleRate").value = device ? minorToInput(device.hourly_single_rate) : "";
  document.getElementById("roomMultiRate").value = device ? minorToInput(device.hourly_multi_rate) : "";
  roomDialog.showModal();
  enhanceNumberInputs(roomDialog);
};

window.openUserDialog = function openUserDialog(userId) {
  const user = userId ? state.users.find((item) => item.id === userId) : null;
  document.getElementById("userTitle").textContent = t(user ? "editUser" : "addUserTitle");
  document.getElementById("userId").value = user?.id || "";
  document.getElementById("userDisplayName").value = user?.displayName || "";
  document.getElementById("userUsername").value = user?.username || "";
  document.getElementById("userRole").value = user?.role || "cashier";
  document.getElementById("userRole").disabled = user?.id === state.user?.id;
  document.getElementById("userPassword").value = "";
  document.getElementById("userPassword").required = !user;
  document.getElementById("userPasswordHelp").textContent = t(user ? "passwordOptionalHelp" : "passwordRequiredHelp");
  setUserDialogStatus("");
  userDialog.showModal();
  enhanceNumberInputs(userDialog);
};

async function saveUser() {
  const userId = document.getElementById("userId").value;
  const fields = [
    document.getElementById("userDisplayName"),
    document.getElementById("userUsername"),
    document.getElementById("userPassword")
  ];
  if (!fields.every((field) => field.checkValidity())) {
    fields.find((field) => !field.checkValidity())?.reportValidity();
    return;
  }
  const existingUser = userId ? state.users.find((user) => user.id === Number(userId)) : null;
  const password = document.getElementById("userPassword").value;
  const payload = {
    displayName: document.getElementById("userDisplayName").value,
    username: document.getElementById("userUsername").value,
    role: existingUser?.id === state.user?.id ? existingUser.role : document.getElementById("userRole").value
  };
  if (password) payload.password = password;

  try {
    const savedUser = userId
      ? await api.patch(`/api/users/${userId}`, payload)
      : await api.post("/api/users", payload);
    if (savedUser.id === state.user?.id) state.user = savedUser;
    userDialog.close();
    await loadAll();
  } catch (error) {
    setUserDialogStatus(error.message, "error");
  }
}

window.removeUser = async function removeUser(userId) {
  if (!window.confirm(t("deleteUserConfirm"))) return;
  try {
    await api.delete(`/api/users/${userId}`);
    await loadAll();
  } catch (error) {
    setConnectionStatus(error.message);
  }
};

function setUserDialogStatus(message, type = "") {
  userDialogStatus.textContent = message;
  userDialogStatus.className = `sale-status${message ? "" : " hidden"}${type ? ` sale-status-${type}` : ""}`;
}

async function saveRoom() {
  const roomId = document.getElementById("roomId").value;
  const payload = {
    name: document.getElementById("roomName").value,
    consoleType: document.getElementById("roomConsoleType").value,
    isVip: document.getElementById("roomIsVip").checked,
    allowTotalOverride: document.getElementById("roomAllowTotalOverride").checked,
    limitTotalOverride: document.getElementById("roomLimitTotalOverride").checked,
    hourlySingleRate: inputToMinor(document.getElementById("roomSingleRate").value),
    hourlyMultiRate: inputToMinor(document.getElementById("roomMultiRate").value)
  };

  if (roomId) {
    await api.patch(`/api/devices/${roomId}`, payload);
  } else {
    await api.post("/api/devices", payload);
  }

  roomDialog.close();
  await loadAll();
}

window.openProductDialog = function openProductDialog(productId) {
  const product = productId ? state.products.find((item) => item.id === productId) : null;
  document.getElementById("productTitle").textContent = product ? t("editItem") : t("addItemTitle");
  document.getElementById("productId").value = product?.id || "";
  document.getElementById("productName").value = product?.name || "";
  document.getElementById("productCostPrice").value = product ? minorToInput(product.cost_price || 0) : "";
  document.getElementById("productSellingPrice").value = product ? minorToInput(product.price) : "";
  document.getElementById("productSku").value = product?.sku || "";
  document.getElementById("productStock").value = product?.stock_count ?? 0;
  document.getElementById("productLowStockThreshold").value = product?.low_stock_threshold ?? 5;
  document.getElementById("productStockField").classList.remove("hidden");
  renderProductCategoryOptions(product?.category_id || "");
  productDialog.showModal();
  enhanceNumberInputs(productDialog);
};

window.addToSaleCart = function addToSaleCart(productId) {
  changeSaleQuantity(productId, 1);
};

window.changeSaleQuantity = function changeSaleQuantity(productId, delta) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;
  setSaleStatus("");

  const existing = state.saleCart.find((item) => item.productId === productId);
  const nextQuantity = (existing?.quantity || 0) + delta;
  if (nextQuantity <= 0) {
    state.saleCart = state.saleCart.filter((item) => item.productId !== productId);
  } else if (nextQuantity <= product.stock_count) {
    if (existing) existing.quantity = nextQuantity;
    else state.saleCart.push({ productId, quantity: nextQuantity });
  }

  renderSale();
};

async function submitSale() {
  if (submitSaleBtn.disabled) return;
  if (state.saleCart.length === 0) {
    setSaleStatus(t("noItemsSelected"), "error");
    return;
  }
  if (!state.activeShift) {
    setSaleStatus(t("startShiftBeforeSale"), "error");
    return;
  }
  const payload = {
    saleType: state.saleType,
    paymentMethod: "cash",
    items: state.saleCart
  };

  if (state.saleType === "room") {
    const sessionId = Number(saleSessionEl.value);
    if (!sessionId) {
      setSaleStatus(t("selectActiveStation"), "error");
      return;
    }
    payload.sessionId = sessionId;
  }

  submitSaleBtn.disabled = true;
  setSaleStatus(t("submittingSale"), "progress");
  try {
    const result = await api.post("/api/sales", payload);
    if (result.saleType === "cash") setLastReceipt(buildCashReceipt(result.sale));
    state.saleCart = [];
    await loadAll();
    setSaleStatus(t("saleCompleted"), "success");
    if (result.saleType === "cash") showReceiptReady();
  } catch (error) {
    setSaleStatus(error.message, "error");
  } finally {
    submitSaleBtn.disabled = false;
  }
}

function setSaleStatus(message, type = "") {
  saleStatusEl.textContent = message;
  saleStatusEl.className = `sale-status${message ? "" : " hidden"}${type ? ` sale-status-${type}` : ""}`;
}

async function loadReceiptSettings() {
  try {
    state.receiptSettings = await api.get("/api/settings/receipt");
    renderReceiptSettings();
  } catch (error) {
    setConnectionStatus(error.message);
  }
}

function renderReceiptSettings() {
  if (!receiptLogoPreview) return;
  receiptLogoPreview.src = state.pendingReceiptLogo || state.receiptSettings?.logoUrl || "/assets/raqmna-logo.png";
  printReceiptBtn.classList.toggle("hidden", !state.lastReceipt);
}

async function previewReceiptLogo(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) {
    state.pendingReceiptLogo = null;
    setReceiptLogoStatus(t("invalidLogo"), "error");
    receiptLogoInput.value = "";
    updateReceiptLogoName();
    renderReceiptSettings();
    return;
  }
  try {
    state.pendingReceiptLogo = await readFileAsDataUrl(file);
    setReceiptLogoStatus("");
    renderReceiptSettings();
  } catch {
    state.pendingReceiptLogo = null;
    receiptLogoInput.value = "";
    updateReceiptLogoName();
    setReceiptLogoStatus(t("invalidLogo"), "error");
    renderReceiptSettings();
  }
}

async function saveReceiptLogo() {
  if (!state.pendingReceiptLogo) {
    setReceiptLogoStatus(t("invalidLogo"), "error");
    return;
  }
  try {
    state.receiptSettings = await api.patch("/api/settings/receipt-logo", { logoDataUrl: state.pendingReceiptLogo });
    state.pendingReceiptLogo = null;
    receiptLogoInput.value = "";
    updateReceiptLogoName();
    setReceiptLogoStatus(t("logoSaved"), "success");
    renderReceiptSettings();
  } catch (error) {
    setReceiptLogoStatus(error.message, "error");
  }
}

async function resetReceiptLogo() {
  try {
    state.receiptSettings = await api.patch("/api/settings/receipt-logo", { logoDataUrl: null });
    state.pendingReceiptLogo = null;
    receiptLogoInput.value = "";
    updateReceiptLogoName();
    setReceiptLogoStatus(t("logoReset"), "success");
    renderReceiptSettings();
  } catch (error) {
    setReceiptLogoStatus(error.message, "error");
  }
}

function setReceiptLogoStatus(message, type = "") {
  receiptLogoStatus.textContent = message;
  receiptLogoStatus.className = `sale-status${message ? "" : " hidden"}${type ? ` sale-status-${type}` : ""}`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function buildCashReceipt(sale) {
  return {
    type: "cash",
    number: `C-${sale.id}`,
    date: sale.created_at,
    paymentMethod: sale.payment_method || "cash",
    items: groupReceiptItems(sale.items),
    playCost: 0,
    cafeTotal: sale.total || 0,
    total: sale.total || 0
  };
}

function buildSessionReceipt(bill) {
  const playSubtotal = bill.calculatedPlayCost ?? (bill.playCost || 0) + (bill.playDiscount || 0);
  const cafeSubtotal = bill.grossCafeTotal ?? (bill.cafeTotal || 0) + (bill.cafeDiscount || 0);
  const discountTotal = (bill.playDiscount || 0) + (bill.cafeDiscount || 0);
  const modeTotals = buildReceiptModeTotals(bill.modeSegments);
  return {
    type: "session",
    number: `S-${bill.sessionId}`,
    date: bill.endTime || new Date().toISOString(),
    station: bill.deviceName || `#${bill.deviceId}`,
    sessionStartTime: bill.startTime,
    sessionEndTime: bill.endTime || new Date().toISOString(),
    totalPlayedSeconds: getReceiptPlayedSeconds(bill),
    items: groupReceiptItems(bill.cafeItems),
    modeTotals,
    playCost: playSubtotal,
    cafeTotal: cafeSubtotal,
    playDiscount: bill.playDiscount || 0,
    cafeDiscount: bill.cafeDiscount || 0,
    adjustment: (bill.total || 0) - (playSubtotal + cafeSubtotal - discountTotal),
    total: bill.total || 0
  };
}

function buildReceiptModeTotals(modeSegments = []) {
  return modeSegments.reduce((totals, segment) => {
    if (!["single", "multi"].includes(segment.mode)) return totals;
    totals[segment.mode] += Number(segment.cost || 0);
    return totals;
  }, { single: 0, multi: 0 });
}

function getReceiptPlayedSeconds(bill) {
  const modeDurationSeconds = Object.values(bill.modeDurations || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
  if (modeDurationSeconds > 0) return Math.floor(modeDurationSeconds);
  const segmentSeconds = (bill.modeSegments || []).reduce((sum, segment) => sum + (Number(segment.elapsedSeconds) || 0), 0);
  if (segmentSeconds > 0) return Math.floor(segmentSeconds);
  return Math.max(0, Math.round((Number(bill.elapsedMinutes) || 0) * 60));
}

function groupReceiptItems(items = []) {
  const grouped = new Map();
  for (const item of items) {
    const name = String(item.name || t("item"));
    const unitPrice = Number(item.unit_price ?? item.unitPrice ?? 0);
    const quantity = Math.max(1, Number(item.quantity) || 1);
    const key = String(item.product_id ?? item.productId ?? name);
    const existing = grouped.get(key) || { name, unitPrice, quantity: 0, total: 0 };
    existing.quantity += quantity;
    existing.total += Number(item.line_total ?? item.total ?? unitPrice * quantity);
    grouped.set(key, existing);
  }
  return [...grouped.values()];
}

function setLastReceipt(receipt) {
  state.lastReceipt = receipt;
  printReceiptBtn.classList.toggle("hidden", !receipt);
}

function showReceiptReady() {
  if (state.lastReceipt && !receiptReadyDialog.open) receiptReadyDialog.showModal();
}

function printLastReceipt() {
  if (!state.lastReceipt) return;
  const receiptWindow = window.open("", "_blank", "width=440,height=760");
  if (!receiptWindow) return;
  const receipt = state.lastReceipt;
  const logoUrl = state.receiptSettings?.logoUrl || "/assets/raqmna-logo.png";
  const itemRows = receipt.items.length
    ? receipt.items.map((item) => `
      <tr>
        <td>${escapeHtml(item.name)} × ${item.quantity}</td>
        <td>${money(item.total)}</td>
      </tr>
    `).join("")
    : "";
  const modeTotalRows = receipt.modeTotals
    ? [
      receipt.modeTotals.single ? `<div class="line"><span>${t("singleModeTotal")}</span><strong>${money(receipt.modeTotals.single)}</strong></div>` : "",
      receipt.modeTotals.multi ? `<div class="line"><span>${t("multiModeTotal")}</span><strong>${money(receipt.modeTotals.multi)}</strong></div>` : ""
    ].join("")
    : "";
  const discountTotal = (receipt.playDiscount || 0) + (receipt.cafeDiscount || 0);

  receiptWindow.document.open();
  receiptWindow.document.write(`<!doctype html>
    <html lang="${state.language}" dir="${state.language === "ar" ? "rtl" : "ltr"}">
      <head>
        <meta charset="UTF-8" />
        <title>${t("customerReceipt")} ${escapeHtml(receipt.number)}</title>
        <style>
          * { box-sizing: border-box; }
          body { width: 80mm; margin: 0 auto; padding: 8mm 5mm; color: #111; background: #fff; font-family: Arial, sans-serif; font-size: 12px; }
          .toolbar { display: flex; justify-content: center; margin-bottom: 14px; }
          button { min-height: 36px; border: 0; padding: 8px 14px; color: #fff; background: #08647d; font: inherit; font-weight: 700; cursor: pointer; }
          header { display: grid; justify-items: center; gap: 6px; padding-bottom: 10px; border-bottom: 1px dashed #555; text-align: center; }
          img { display: block; width: 80mm; max-width: 100%; height: auto; max-height: 50mm; object-fit: contain; }
          h1 { margin: 0; font-size: 17px; }
          .meta, .totals { display: grid; gap: 5px; padding: 10px 0; border-bottom: 1px dashed #555; }
          .line { display: flex; justify-content: space-between; gap: 10px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th, td { padding: 6px 0; border-bottom: 1px dotted #aaa; text-align: start; }
          th:last-child, td:last-child { text-align: end; white-space: nowrap; }
          .total { padding-top: 7px; font-size: 15px; font-weight: 800; }
          footer { padding-top: 12px; text-align: center; font-size: 10px; }
          @media print { .toolbar { display: none; } body { width: auto; padding: 2mm; } }
        </style>
      </head>
      <body>
        <div class="toolbar"><button onclick="window.print()">${t("printReceipt")}</button></div>
        <header>
          <img src="${escapeHtml(logoUrl)}" alt="" />
          <h1>${t("customerReceipt")}</h1>
        </header>
        <section class="meta">
          <div class="line"><span>${t("receiptNumber")}</span><strong>${escapeHtml(receipt.number)}</strong></div>
          <div class="line"><span>${t("receiptDate")}</span><strong>${new Date(receipt.date).toLocaleString()}</strong></div>
          ${receipt.station ? `<div class="line"><span>${t("station")}</span><strong>${escapeHtml(receipt.station)}</strong></div>` : ""}
          ${receipt.sessionStartTime ? `<div class="line"><span>${t("sessionStartedAt")}</span><strong>${new Date(receipt.sessionStartTime).toLocaleString()}</strong></div>` : ""}
          ${receipt.sessionEndTime ? `<div class="line"><span>${t("sessionEndedAt")}</span><strong>${new Date(receipt.sessionEndTime).toLocaleString()}</strong></div>` : ""}
          ${receipt.totalPlayedSeconds != null ? `<div class="line"><span>${t("totalPlayedTime")}</span><strong>${formatDuration(receipt.totalPlayedSeconds)}</strong></div>` : ""}
          ${receipt.paymentMethod ? `<div class="line"><span>${t("paymentMethod")}</span><strong>${t("cashPayment")}</strong></div>` : ""}
        </section>
        ${itemRows ? `<table><thead><tr><th>${t("item")}</th><th>${t("total")}</th></tr></thead><tbody>${itemRows}</tbody></table>` : ""}
        <section class="totals">
          ${modeTotalRows}
          ${receipt.playCost ? `<div class="line"><span>${t("play")}</span><strong>${money(receipt.playCost)}</strong></div>` : ""}
          ${receipt.cafeTotal ? `<div class="line"><span>${t("cafe")}</span><strong>${money(receipt.cafeTotal)}</strong></div>` : ""}
          ${discountTotal ? `<div class="line"><span>${t("discount")}</span><strong>-${money(discountTotal)}</strong></div>` : ""}
          <div class="line total"><span>${t("total")}</span><strong>${money(receipt.total)}</strong></div>
        </section>
        <footer>${t("appTitle")}</footer>
      </body>
    </html>`);
  receiptWindow.document.close();
  if (receiptReadyDialog.open) receiptReadyDialog.close();
}

async function saveProduct() {
  const productId = document.getElementById("productId").value;
  const existingProduct = productId ? state.products.find((product) => product.id === Number(productId)) : null;
  const stockInput = document.getElementById("productStock");
  const nextStock = Number(stockInput.value);
  if (!stockInput.checkValidity() || !Number.isInteger(nextStock)) {
    stockInput.reportValidity();
    return;
  }
  const payload = {
    name: document.getElementById("productName").value,
    categoryId: document.getElementById("productCategory").value || null,
    costPrice: inputToMinor(document.getElementById("productCostPrice").value),
    sellingPrice: inputToMinor(document.getElementById("productSellingPrice").value),
    sku: document.getElementById("productSku").value || null,
    lowStockThreshold: Number(document.getElementById("productLowStockThreshold").value) || 0,
    shiftInventoryGroup: existingProduct?.shift_inventory_group || "operations"
  };

  if (productId) {
    await api.patch(`/api/products/${productId}`, payload);
    const stockAdjustment = nextStock - (existingProduct?.stock_count || 0);
    if (stockAdjustment !== 0) {
      await api.post(`/api/products/${productId}/stock`, {
        quantity: stockAdjustment,
        reason: "manual_stock_count"
      });
    }
  } else {
    await api.post("/api/products", {
      ...payload,
      stockCount: nextStock
    });
  }

  productDialog.close();
  await loadAll();
}

function renderProductCategoryOptions(selectedCategoryId) {
  document.getElementById("productCategory").innerHTML = `
    <option value="">${t("uncategorized")}</option>
    ${state.categories.map((category) => `
      <option value="${category.id}" ${Number(selectedCategoryId) === category.id ? "selected" : ""}>
        ${escapeHtml(category.name)}
      </option>
    `).join("")}
  `;
}

window.openCloseDialog = function openCloseDialog(sessionId) {
  const bill = getActiveBill(sessionId);
  if (!bill) return;
  const totalInput = document.getElementById("closeTotalAmount");
  const playDiscountInput = document.getElementById("closePlayDiscount");
  const cafeDiscountInput = document.getElementById("closeCafeDiscount");
  const livePlayCost = getLiveTotal(bill) - bill.cafeTotal;
  const baseTotal = livePlayCost + bill.cafeTotal;
  document.getElementById("closeSessionId").value = sessionId;
  document.getElementById("closePlayCost").textContent = money(livePlayCost);
  document.getElementById("closeCafeTotal").textContent = money(bill.cafeTotal);
  playDiscountInput.value = "0.0";
  cafeDiscountInput.value = "0.0";
  totalInput.value = minorToInput(baseTotal);
  totalInput.dataset.baseTotal = String(baseTotal);
  totalInput.dataset.playTotal = String(livePlayCost);
  totalInput.dataset.cafeTotal = String(bill.cafeTotal);
  totalInput.dataset.limitOverride = bill.limitTotalOverride ? "1" : "0";
  totalInput.disabled = !bill.allowTotalOverride;
  totalInput.setCustomValidity("");
  applyCloseTotalBounds(totalInput, baseTotal);
  document.getElementById("closeOverrideHelp").textContent = !bill.allowTotalOverride
    ? t("overrideDisabledHelp")
    : bill.limitTotalOverride
      ? t("overrideLimitedHelp")
      : t("overrideEnabledHelp");
  closeDialog.showModal();
};

function applyCloseTotalBounds(totalInput, naturalTotal) {
  if (totalInput.dataset.limitOverride === "1") {
    totalInput.min = minorToInput(Math.max(0, naturalTotal - TOTAL_OVERRIDE_MAX_DELTA_MINOR));
    totalInput.max = minorToInput(naturalTotal + TOTAL_OVERRIDE_MAX_DELTA_MINOR);
  } else {
    totalInput.min = "0.0";
    totalInput.removeAttribute("max");
  }
}

function updateCloseDialogTotal() {
  const totalInput = document.getElementById("closeTotalAmount");
  const baseTotal = Number(totalInput.dataset.baseTotal) || 0;
  const playDiscount = percentageAmount(
    Number(totalInput.dataset.playTotal),
    Number(document.getElementById("closePlayDiscount").value)
  );
  const cafeDiscount = percentageAmount(
    Number(totalInput.dataset.cafeTotal),
    Number(document.getElementById("closeCafeDiscount").value)
  );
  const naturalTotal = Math.max(0, baseTotal - playDiscount - cafeDiscount);
  totalInput.value = minorToInput(naturalTotal);
  totalInput.setCustomValidity("");
  applyCloseTotalBounds(totalInput, naturalTotal);
}

function percentageAmount(subtotal, percentage) {
  return Math.round((subtotal * Math.max(0, Math.min(100, Number(percentage) || 0))) / 100);
}

window.switchSessionMode = async function switchSessionMode(sessionId, mode) {
  const bill = getActiveBill(sessionId);
  if (bill) {
    const currentSegment = getCurrentModeSegment(bill);
    const confirmation = t("modeSwitchAmountConfirm")
      .replace("{mode}", modeLabel(bill.mode))
      .replace("{amount}", money(getModeSegmentCost(currentSegment)))
      .replace("{rate}", money(currentSegment?.hourlyRate ?? bill.hourlyRate))
      .replace("{targetMode}", modeLabel(mode));
    if (!window.confirm(confirmation)) return;
  }
  await api.post(`/api/sessions/${sessionId}/mode`, { mode });
  await loadAll();
};

function getActiveBill(sessionId) {
  return state.devices.find((device) => device.activeSession?.sessionId === sessionId)?.activeSession || null;
}

window.pauseSession = async function pauseSession(sessionId) {
  try {
    await api.post(`/api/sessions/${sessionId}/pause`, {});
    await loadAll();
  } catch (error) {
    showToast(error.message, "error");
  }
};

window.resumeSession = async function resumeSession(sessionId) {
  try {
    await api.post(`/api/sessions/${sessionId}/resume`, {});
    await loadAll();
  } catch (error) {
    showToast(error.message, "error");
  }
};

window.transferSession = async function transferSession(sessionId) {
  const targetDeviceId = Number(document.getElementById(`transfer-${sessionId}`).value);
  try {
    await api.post(`/api/sessions/${sessionId}/transfer`, { targetDeviceId });
    await loadAll();
  } catch (error) {
    showToast(error.message, "error");
    return;
  }
};

window.setDeviceStatus = async function setDeviceStatus(deviceId, status) {
  await api.patch(`/api/devices/${deviceId}/status`, { status });
  await loadAll();
};

window.removeRoom = async function removeRoom(deviceId) {
  await api.delete(`/api/devices/${deviceId}`);
  await loadAll();
};


// Transient message for actions that happen away from the sale panel, such
// as the coffee corner on a room card, which has no status line of its own.
let toastTimer = null;
function showToast(message, kind = "warn") {
  document.querySelector(".app-toast")?.remove();
  const el = document.createElement("div");
  el.className = `app-toast toast-${kind}`;
  el.setAttribute("role", "status");
  el.textContent = message;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4000);
}

window.addItem = async function addItem(sessionId, productId) {
  // Ordering requires an open shift. Without this the request fails on the
  // server and the click looks like it simply did nothing.
  if (!state.activeShift) {
    showToast(t("startShiftBeforeOrder"), "warn");
    return;
  }
  try {
    await api.post("/api/orders", {
      sessionId,
      items: [{ productId, quantity: 1 }]
    });
    await loadAll();
  } catch (error) {
    showToast(error.message, "error");
  }
};

window.returnCafeItem = async function returnCafeItem(sessionId, productId, unitPrice) {
  const bill = getActiveBill(sessionId);
  const item = bill?.cafeItems?.find((entry) => entry.productId === productId && entry.unitPrice === unitPrice);
  if (!item) return;
  const confirmation = t("returnItemConfirm").replace("{item}", item.name);
  if (!window.confirm(confirmation)) return;
  await api.post(`/api/sessions/${sessionId}/cafe-items/${productId}/return`, {
    quantity: 1,
    unitPrice,
    itemName: item.name
  });
  await loadAll();
};

window.restock = async function restock(productId) {
  await api.post(`/api/products/${productId}/stock`, {
    quantity: 10,
    reason: "restock"
  });
  await loadAll();
};

window.removeProduct = async function removeProduct(productId) {
  await api.delete(`/api/products/${productId}`);
  await loadAll();
};

window.removeCategory = async function removeCategory(categoryId) {
  await api.delete(`/api/categories/${categoryId}`);
  await loadAll();
};

window.removeMovement = async function removeMovement(movementId) {
  await api.delete(`/api/inventory-movements/${movementId}`);
  await loadAll();
};

window.setOrderStatus = async function setOrderStatus(orderId, status) {
  await api.patch(`/api/orders/${orderId}`, { status });
  await loadAll();
};

function money(value) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value / 100);
}

function inputToMinor(value) {
  return Math.round((Number(value) || 0) * 100);
}

function minorToInput(value) {
  return (value / 100).toFixed(1);
}

function getSaleTotal() {
  return state.saleCart.reduce((sum, item) => {
    const product = state.products.find((candidate) => candidate.id === item.productId);
    return sum + (product ? product.price * item.quantity : 0);
  }, 0);
}

function getLiveElapsedSeconds(bill) {
  const start = new Date(bill.startTime).getTime();
  const end = bill.isPaused && bill.pausedAt ? new Date(bill.pausedAt).getTime() : Date.now();
  return Math.max(0, Math.floor((end - start) / 1000) - (bill.totalPausedSeconds || 0));
}

function getLiveTotal(bill) {
  const segments = getLiveModeSegments(bill);
  const livePlayCost = segments.length
    ? Math.ceil(segments.reduce((sum, segment) => sum + (segment.hourlyRate * segment.elapsedSeconds) / 3600, 0))
    : Math.ceil((bill.hourlyRate / 3600) * getLiveElapsedSeconds(bill));
  return livePlayCost + (bill.cafeTotal || 0);
}

function getLiveModeSegments(bill) {
  return (bill.modeSegments || []).map((segment) => {
    if (segment.endTime) return segment;
    const end = bill.isPaused && bill.pausedAt ? new Date(bill.pausedAt).getTime() : Date.now();
    return {
      ...segment,
      elapsedSeconds: Math.max(
        0,
        Math.floor((end - new Date(segment.startTime).getTime()) / 1000) - (segment.pausedSeconds || 0)
      )
    };
  });
}

function getLiveModeDurations(bill) {
  return getLiveModeSegments(bill).reduce((durations, segment) => {
    durations[segment.mode] += segment.elapsedSeconds;
    return durations;
  }, { single: 0, multi: 0 });
}

function getCurrentModeSegment(bill) {
  const segments = getLiveModeSegments(bill);
  return segments.find((segment) => !segment.endTime) || segments.at(-1) || null;
}

function getPreviousModeSegment(bill) {
  const segments = getLiveModeSegments(bill);
  if (segments.length < 2) return null;
  return segments[segments.length - 2];
}

function getModeSegmentCost(segment) {
  if (!segment) return 0;
  return Math.ceil((segment.hourlyRate * (segment.elapsedSeconds || 0)) / 3600);
}

function modeLabel(mode) {
  return mode === "multi" ? t("multi") : t("single");
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Number(totalSeconds) || 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((value) => String(value).padStart(2, "0")).join(":");
}

function statusLabel(status) {
  return {
    available: t("available"),
    occupied: t("occupied"),
    maintenance: t("maintenance"),
    offline: t("offline")
  }[status] || status;
}

function updateStartDialogPreview() {
  const deviceId = Number(document.getElementById("startDeviceId").value);
  const device = state.devices.find((item) => item.id === deviceId);
  const isLimited = sessionTypeEl.value === "limit";
  durationFieldEl.classList.toggle("hidden", !isLimited);

  if (!device) {
    ratePreviewEl.textContent = "";
    return;
  }

  const hourlyRate = sessionModeEl.value === "multi" ? device.hourly_multi_rate : device.hourly_single_rate;
  const duration = Math.max(1, Number(durationMinutesEl.value) || 1);
  const estimated = Math.ceil((hourlyRate / 60) * duration);
  const modeText = sessionModeEl.value === "multi" ? `${t("multiplayer")} ${t("rate")}` : `${t("singlePlayer")} ${t("rate")}`;
  ratePreviewEl.textContent = isLimited
    ? `${modeText}: ${money(hourlyRate)}/hr, ${t("estimated")} ${money(estimated)} ${t("forMinutes")} ${duration} ${t("min")}`
    : `${modeText}: ${money(hourlyRate)}/hr`;
}

function showInteractiveDialog(dialog, preferredControl) {
  dialog.removeAttribute("inert");
  dialog.removeAttribute("aria-hidden");
  dialog.querySelectorAll("input, select, textarea, button").forEach((control) => {
    control.removeAttribute("inert");
  });
  if (!dialog.open) dialog.showModal();
  window.requestAnimationFrame(() => {
    if (!preferredControl?.disabled) {
      preferredControl.focus({ preventScroll: true });
      if (preferredControl instanceof HTMLInputElement && preferredControl.type !== "number") preferredControl.select();
    }
  });
}

function formatLimit(bill, limit = getLiveLimitState(bill)) {
  if (bill.sessionType !== "limit") return t("noLimit");
  if (limit.isOverLimit) return `${Math.abs(limit.remainingMinutes)} ${t("minOver")}`;
  return `${Math.max(0, limit.remainingMinutes)} ${t("minLeft")}`;
}

function checkLimitAlarms() {
  let shouldRerenderRooms = false;
  const activeSessionIds = new Set();

  for (const device of state.devices) {
    const bill = device.activeSession;
    if (!bill || bill.sessionType !== "limit") continue;
    activeSessionIds.add(bill.sessionId);
    const limit = getLiveLimitState(bill);
    if (limit.isOverLimit && !alarmedSessions.has(bill.sessionId)) {
      alarmedSessions.add(bill.sessionId);
      setConnectionStatus(`${device.name} ${t("activeSessionLimit")}`);
      playLimitEndSound();
      showLimitNotice(device);
      shouldRerenderRooms = true;
    }
    if (!limit.isOverLimit && alarmedSessions.delete(bill.sessionId)) {
      shouldRerenderRooms = true;
    }
  }

  for (const sessionId of [...alarmedSessions]) {
    if (!activeSessionIds.has(sessionId)) {
      alarmedSessions.delete(sessionId);
      shouldRerenderRooms = true;
    }
  }

  if (shouldRerenderRooms) {
    renderRooms();
    scheduleOverflowLimits();
  }
}

function isDeviceOverLimit(device) {
  const bill = device.activeSession;
  return Boolean(bill && device.status === "occupied" && getLiveLimitState(bill).isOverLimit);
}

function showLimitNotice(device) {
  if (state.activePage === "dashboard") {
    hideLimitNotice();
    return;
  }
  state.limitNotice = {
    sessionId: device.activeSession?.sessionId,
    deviceName: device.name
  };
  renderLimitNotice();
}

function renderLimitNotice() {
  if (!limitNoticeEl || !limitNoticeMessageEl) return;
  if (!state.limitNotice || state.activePage === "dashboard") {
    limitNoticeEl.classList.add("hidden");
    return;
  }
  limitNoticeMessageEl.textContent = t("limitEndedNotice").replace("{device}", state.limitNotice.deviceName);
  limitNoticeEl.classList.remove("hidden");
}

function hideLimitNotice() {
  state.limitNotice = null;
  limitNoticeEl?.classList.add("hidden");
}

function playLimitEndSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  const audioContext = new AudioContextClass();
  const now = audioContext.currentTime;
  [0, 0.18, 0.36].forEach((offset) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(880, now + offset);
    gain.gain.setValueAtTime(0.001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now + offset);
    oscillator.stop(now + offset + 0.14);
  });
  window.setTimeout(() => audioContext.close(), 800);
}

function getLiveLimitState(bill) {
  if (bill.sessionType === "limit" && bill.isPaused) {
    return {
      remainingMinutes: bill.remainingMinutes,
      isOverLimit: bill.isOverLimit
    };
  }

  if (bill.sessionType !== "limit" || !bill.limitEndTime) {
    return { remainingMinutes: null, isOverLimit: false };
  }

  const remainingMs = new Date(bill.limitEndTime).getTime() - Date.now();
  return {
    remainingMinutes: Math.ceil(remainingMs / 60000),
    isOverLimit: remainingMs <= 0
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  }[char]));
}

// ── Scroll preservation ────────────────────────────────────────────────────────
// render() runs on every websocket event and rebuilds each list's innerHTML, which
// resets the container's scrollTop/scrollLeft to 0. Overflow-managed lists also only
// become scrollable again after applyOverflowLimits() sets their max-height a frame
// later. So we snapshot every scroll container's position right before the rebuild
// and restore it once the container is scrollable again — keeping every scrollbar
// (products, ledger, rooms, users, orders, panels, …) stable across re-renders.
const SCROLL_CONTAINER_SELECTOR = "[data-overflow-list], .ledger, .panel";
const scrollSnapshot = new Map();

function snapshotScrollPositions() {
  scrollSnapshot.clear();
  document.querySelectorAll(SCROLL_CONTAINER_SELECTOR).forEach((el) => {
    if (el.scrollTop > 0 || el.scrollLeft !== 0) {
      scrollSnapshot.set(el, { top: el.scrollTop, left: el.scrollLeft });
    }
  });
}

// Restores scroll for always-scrollable containers (e.g. .ledger, .panel) whose
// scrollTop is reset only by their innerHTML being rebuilt — they are not part of the
// overflow-list class churn, so we apply the snapshot once and drop it.
function restoreStandaloneScroll() {
  scrollSnapshot.forEach((pos, el) => {
    if (el.matches && el.matches("[data-overflow-list]")) return; // handled in the loop
    if (el.isConnected) {
      if (pos.top) el.scrollTop = pos.top;
      if (pos.left) el.scrollLeft = pos.left;
    }
    scrollSnapshot.delete(el);
  });
}

function scheduleOverflowLimits() {
  window.requestAnimationFrame(() => {
    applyOverflowLimits();
    window.requestAnimationFrame(applyOverflowLimits);
  });
  window.setTimeout(applyOverflowLimits, 120);
}

function applyOverflowLimits() {
  let needsRetry = false;
  document.querySelectorAll("[data-overflow-list]").forEach((container) => {
    // Preserve scroll across the declass→reclass below: removing the max-height makes
    // the list non-scrollable for an instant, which snaps scrollTop to 0. Use the
    // pre-render snapshot position if we have one, otherwise the live position.
    const snap = scrollSnapshot.get(container);
    const desiredTop = snap ? snap.top : container.scrollTop;
    const desiredLeft = snap ? snap.left : container.scrollLeft;

    const items = [...container.children].filter((item) => !item.classList.contains("hidden"));
    const visibleCount = Math.max(1, Number(container.dataset.overflowItems) || 7);
    const extraHeight = Math.max(0, Number(container.dataset.overflowExtraHeight) || 0);
    container.classList.remove("list-overflow-scroll");
    container.style.removeProperty("--list-overflow-height");
    if (items.length <= visibleCount) {
      scrollSnapshot.delete(container); // not scrollable; nothing to preserve
      return;
    }

    const first = items[0];
    if (first.offsetHeight === 0) {
      needsRetry = true;
      return; // keep the snapshot entry so the retry pass can still restore it
    }

    container.classList.add("list-overflow-scroll");
    const lastVisibleItem = items[visibleCount - 1];
    const measuredHeight = lastVisibleItem.offsetTop + lastVisibleItem.offsetHeight - first.offsetTop;
    const visibleHeight = measuredHeight > 0 ? measuredHeight + extraHeight : 0;
    container.style.setProperty("--list-overflow-height", `${Math.max(visibleHeight, 120)}px`);

    // Now scrollable again — reapply the desired position and stop tracking it.
    if (desiredTop) container.scrollTop = desiredTop;
    if (desiredLeft) container.scrollLeft = desiredLeft;
    scrollSnapshot.delete(container);
  });
  restoreStandaloneScroll();
  if (needsRetry) window.setTimeout(applyOverflowLimits, 200);
}

// ── Items Sales Report ────────────────────────────────────────────────────────

async function applyItemsSalesReport() {
  const from = document.getElementById("itemsSalesFrom").value;
  const to   = document.getElementById("itemsSalesTo").value;
  const params = new URLSearchParams();
  if (from) params.set("startDate", from);
  if (to)   params.set("endDate", to);
  const btn = document.getElementById("applyItemsSalesBtn");
  btn.disabled = true;
  const resultsEl = document.getElementById("itemsSalesResults");
  resultsEl.innerHTML = `<p class="purchase-report-empty">${t("loading")}</p>`;
  try {
    const data = await api.get(`/api/reports/items-sales?${params}`);
    lastItemsSalesReport = data;
    resultsEl.innerHTML = renderItemsSalesHTML(data);
  } catch (error) {
    resultsEl.innerHTML = `<p class="purchase-report-empty">${escapeHtml(error.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

function renderItemsSalesHTML({ summary, items }) {
  if (!items.length) return `<p class="purchase-report-empty">${t("noSalesFound")}</p>`;

  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("distinctItems")}</small><strong>${summary.totalItems}</strong></div>
      <div><small>${t("totalQty")}</small><strong>${summary.totalQty}</strong></div>
      <div><small>${t("totalRevenue")}</small><strong>${money(summary.totalRevenue)}</strong></div>
      <div><small>${t("totalNetProfit")}</small><strong class="${summary.totalNetProfit >= 0 ? "profit-positive" : "profit-negative"}">${money(summary.totalNetProfit)}</strong></div>
      <div><small>${t("marginPercent")}</small><strong>${summary.overallMarginPercent}%</strong></div>
    </div>`;

  const rows = items.map((item) => {
    const marginClass = item.marginPercent >= 30 ? "margin-good" : item.marginPercent >= 15 ? "margin-ok" : "margin-low";
    return `
      <tr class="purchase-group-row" onclick="this.nextElementSibling.classList.toggle('hidden')">
        <td><strong>${escapeHtml(item.productName)}</strong></td>
        <td>${item.totalQty}</td>
        <td>${money(item.totalRevenue)}</td>
        <td>${money(item.totalCost)}</td>
        <td class="${item.netProfit >= 0 ? "profit-positive" : "profit-negative"}">${money(item.netProfit)}</td>
        <td><span class="margin-badge ${marginClass}">${item.marginPercent}%</span></td>
        <td class="purchase-expand-icon">▸</td>
      </tr>
      <tr class="purchase-detail-row hidden">
        <td colspan="7">
          <table class="purchase-sub-table">
            <thead><tr>
              <th>${t("sessionSales")}</th>
              <th>${t("cashSales")}</th>
            </tr></thead>
            <tbody><tr>
              <td>${item.sessionQty} × — ${money(item.sessionRevenue)}</td>
              <td>${item.cashQty} × — ${money(item.cashRevenue)}</td>
            </tr></tbody>
          </table>
        </td>
      </tr>`;
  }).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("productName")}</th>
          <th>${t("totalQty")}</th>
          <th>${t("totalRevenue")}</th>
          <th>${t("totalCost")}</th>
          <th>${t("totalNetProfit")}</th>
          <th>${t("marginPercent")}</th>
          <th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr class="purchase-totals-row">
            <td><strong>${t("total")}</strong></td>
            <td><strong>${summary.totalQty}</strong></td>
            <td><strong>${money(summary.totalRevenue)}</strong></td>
            <td><strong>${money(summary.totalCost)}</strong></td>
            <td><strong class="${summary.totalNetProfit >= 0 ? "profit-positive" : "profit-negative"}">${money(summary.totalNetProfit)}</strong></td>
            <td><strong>${summary.overallMarginPercent}%</strong></td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>`;
}

// ── Items Balance Report ──────────────────────────────────────────────────────

function renderItemsBalancePage() {
  const select = document.getElementById("adjustProductSelect");
  const currentVal = select.value;
  select.innerHTML = `<option value="">--</option>` +
    state.products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
  if (currentVal) select.value = currentVal;
}

async function loadItemsBalanceReport() {
  const resultsEl = document.getElementById("itemsBalanceResults");
  resultsEl.innerHTML = `<p class="purchase-report-empty">${t("loading")}</p>`;
  try {
    const data = await api.get("/api/reports/items-balance");
    lastItemsBalanceReport = data;
    resultsEl.innerHTML = renderItemsBalanceHTML(data);
  } catch (error) {
    resultsEl.innerHTML = `<p class="purchase-report-empty">${escapeHtml(error.message)}</p>`;
  }
}

function renderItemsBalanceHTML({ summary, items }) {
  if (!items.length) return `<p class="purchase-report-empty">${t("noProductsFound")}</p>`;

  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("distinctItems")}</small><strong>${summary.totalItems}</strong></div>
      <div><small>${t("lowStock")}</small><strong class="${summary.lowStockCount > 0 ? "profit-negative" : ""}">${summary.lowStockCount}</strong></div>
      <div><small>${t("estimatedValue")}</small><strong>${money(summary.totalEstimatedValue)}</strong></div>
    </div>`;

  const rows = items.map((item) => {
    const lowClass = item.isLowStock ? " balance-low-stock" : "";
    return `<tr class="${lowClass}">
      <td class="balance-name-cell"><strong>${escapeHtml(item.productName)}</strong>${item.categoryName ? `<small class="item-category">${escapeHtml(item.categoryName)}</small>` : ""}</td>
      <td>${item.totalPurchased}</td>
      <td>${item.totalSold}</td>
      <td>${item.totalAdjusted}</td>
      <td><strong>${item.currentBalance}</strong></td>
      <td>${item.lowStockThreshold}</td>
      <td>${item.isLowStock ? `<span class="low-stock-badge">${t("lowStock")}</span>` : "—"}</td>
      <td>${money(item.estimatedValue)}</td>
    </tr>`;
  }).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <table class="purchase-report-table balance-report-table">
        <thead><tr>
          <th>${t("productName")}</th>
          <th>${t("purchased")}</th>
          <th>${t("sold")}</th>
          <th>${t("adjusted")}</th>
          <th>${t("balance")}</th>
          <th>${t("minimumLevel")}</th>
          <th></th>
          <th>${t("estimatedValue")}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function setAdjustStatus(msg, type) {
  const el = document.getElementById("adjustStatus");
  el.textContent = msg;
  el.className = `sale-status${type ? ` sale-status-${type}` : ""}`;
  el.classList.toggle("hidden", !msg);
}

async function saveAdjustment() {
  const productId = document.getElementById("adjustProductSelect").value;
  const reason    = document.getElementById("adjustReason").value;
  const qty       = parseInt(document.getElementById("adjustQty").value) || 0;
  const notes     = document.getElementById("adjustNotes").value.trim();
  if (!productId) { setAdjustStatus(t("productNameRequired"), "error"); return; }
  if (qty <= 0)   { setAdjustStatus(t("addAtLeastOneItem"), "error"); return; }
  const btn = document.getElementById("saveAdjustBtn");
  btn.disabled = true;
  setAdjustStatus(t("saving"), "progress");
  try {
    await api.post(`/api/products/${productId}/stock`, {
      quantity: -qty,
      reason,
      notes: notes || undefined
    });
    document.getElementById("adjustQty").value = "1";
    document.getElementById("adjustNotes").value = "";
    setAdjustStatus(t("adjustmentSaved"), "success");
    await loadAll();
    loadItemsBalanceReport();
  } catch (error) {
    setAdjustStatus(error.message, "error");
  } finally {
    btn.disabled = false;
  }
}

// ── Purchases page ────────────────────────────────────────────────────────────

function renderPurchasesPage() {
  const select = document.getElementById("purchaseSupplierSelect");
  const currentVal = select.value;
  select.innerHTML = `<option value="">${t("selectSupplier")}</option>` +
    state.suppliers.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  if (currentVal) select.value = currentVal;

  const datalist = document.getElementById("productsDatalist");
  datalist.innerHTML = state.products.map((p) => `<option value="${escapeHtml(p.name)}"></option>`).join("");
}

function addPurchaseRow() {
  const tbody = document.getElementById("purchaseRowsBody");
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><input class="pr-name" list="productsDatalist" placeholder="${escapeHtml(t("productNamePlaceholder"))}" /></td>
    <td><input class="pr-unit" placeholder="${escapeHtml(t("unitPlaceholder"))}" /></td>
    <td><input class="pr-ipu" type="number" min="1" value="1" /></td>
    <td><input class="pr-qty" type="number" min="1" value="1" /></td>
    <td class="pr-computed pr-pieces">1</td>
    <td><input class="pr-cost" type="number" min="0" step="0.5" placeholder="0" /></td>
    <td class="pr-computed pr-cpp">—</td>
    <td><button type="button" class="danger compact-button purchase-remove-btn">✕</button></td>
  `;
  tr.querySelector(".purchase-remove-btn").addEventListener("click", () => {
    tr.remove();
    updatePurchaseFoot();
  });
  ["pr-ipu", "pr-qty", "pr-cost"].forEach((cls) => {
    tr.querySelector(`.${cls}`).addEventListener("input", () => recalcPurchaseRow(tr));
  });
  tbody.appendChild(tr);
  recalcPurchaseRow(tr);
  tr.querySelector(".pr-name").focus();
}

function recalcPurchaseRow(tr) {
  const ipu = Math.max(1, parseInt(tr.querySelector(".pr-ipu").value) || 1);
  const qty = Math.max(1, parseInt(tr.querySelector(".pr-qty").value) || 1);
  const costEgp = parseFloat(tr.querySelector(".pr-cost").value) || 0;
  const pieces = ipu * qty;
  const cpp = pieces > 0 && costEgp > 0 ? (costEgp / pieces).toFixed(2) : "—";
  tr.querySelector(".pr-pieces").textContent = pieces;
  const cppEl = tr.querySelector(".pr-cpp");
  cppEl.textContent = cpp !== "—" ? `${cpp} ${t("currencyShort")}` : "—";
  updatePurchaseFoot();
}

function updatePurchaseFoot() {
  const tbody = document.getElementById("purchaseRowsBody");
  const tfoot = document.getElementById("purchaseRowsFoot");
  const rows = [...tbody.children];
  if (!rows.length) { tfoot.innerHTML = ""; return; }
  let totalPieces = 0;
  let totalCostEgp = 0;
  rows.forEach((tr) => {
    totalPieces += parseInt(tr.querySelector(".pr-pieces").textContent) || 0;
    totalCostEgp += parseFloat(tr.querySelector(".pr-cost").value) || 0;
  });
  tfoot.innerHTML = `
    <tr class="purchase-totals-row">
      <td colspan="4"><strong>${t("total")}</strong></td>
      <td><strong>${totalPieces}</strong></td>
      <td><strong>${totalCostEgp.toFixed(2)} ${t("currencyShort")}</strong></td>
      <td colspan="2"></td>
    </tr>`;
}

function setPurchaseStatus(msg, type) {
  const el = document.getElementById("purchaseFormStatus");
  el.textContent = msg;
  el.className = `sale-status${type ? ` sale-status-${type}` : ""}`;
  el.classList.toggle("hidden", !msg);
}

async function savePurchaseInvoice() {
  const supplierId = document.getElementById("purchaseSupplierSelect").value;
  const invoiceDate = document.getElementById("purchaseInvoiceDate").value;
  const notes = document.getElementById("purchaseInvoiceNotes").value.trim();
  if (!supplierId) { setPurchaseStatus(t("supplierRequired"), "error"); return; }
  if (!invoiceDate) { setPurchaseStatus(t("invoiceDateRequired"), "error"); return; }
  const rows = [...document.getElementById("purchaseRowsBody").children];
  if (!rows.length) { setPurchaseStatus(t("addAtLeastOneItem"), "error"); return; }

  const items = rows.map((tr) => {
    const productName = tr.querySelector(".pr-name").value.trim();
    const matched = state.products.find((p) => p.name === productName);
    return {
      productId: matched ? matched.id : null,
      productName: productName || "—",
      purchasedUnit: tr.querySelector(".pr-unit").value.trim() || t("unitPiece"),
      itemsPerUnit: Math.max(1, parseInt(tr.querySelector(".pr-ipu").value) || 1),
      unitsPurchased: Math.max(1, parseInt(tr.querySelector(".pr-qty").value) || 1),
      totalCost: Math.round((parseFloat(tr.querySelector(".pr-cost").value) || 0) * 100)
    };
  });

  if (items.some((item) => !item.productName || item.productName === "—")) {
    setPurchaseStatus(t("productNameRequired"), "error");
    return;
  }

  const btn = document.getElementById("savePurchaseBtn");
  btn.disabled = true;
  setPurchaseStatus(t("saving"), "progress");
  try {
    await api.post("/api/purchase-invoices", {
      supplierId: Number(supplierId),
      invoiceDate,
      notes: notes || null,
      items
    });
    document.getElementById("purchaseRowsBody").innerHTML = "";
    document.getElementById("purchaseRowsFoot").innerHTML = "";
    document.getElementById("purchaseInvoiceNotes").value = "";
    addPurchaseRow();
    setPurchaseStatus(t("purchaseSaved"), "success");
  } catch (error) {
    setPurchaseStatus(error.message, "error");
  } finally {
    btn.disabled = false;
  }
}

function openSupplierDialog() {
  document.getElementById("supplierNameInput").value = "";
  document.getElementById("supplierPhoneInput").value = "";
  setSupplierDialogStatus("");
  document.getElementById("supplierDialog").showModal();
}

function setSupplierDialogStatus(msg, type) {
  const el = document.getElementById("supplierDialogStatus");
  el.textContent = msg;
  el.className = `sale-status${type ? ` sale-status-${type}` : ""}`;
  el.classList.toggle("hidden", !msg);
}

async function saveSupplier() {
  const name = document.getElementById("supplierNameInput").value.trim();
  if (!name) { setSupplierDialogStatus(t("supplierNameRequired"), "error"); return; }
  try {
    const supplier = await api.post("/api/suppliers", {
      name,
      phone: document.getElementById("supplierPhoneInput").value.trim() || null
    });
    state.suppliers.push(supplier);
    renderPurchasesPage();
    document.getElementById("purchaseSupplierSelect").value = supplier.id;
    document.getElementById("supplierDialog").close();
  } catch (error) {
    setSupplierDialogStatus(error.message, "error");
  }
}

async function applyPurchaseReport() {
  const from = document.getElementById("purchaseReportFrom").value;
  const to = document.getElementById("purchaseReportTo").value;
  const params = new URLSearchParams();
  if (from) params.set("startDate", from);
  if (to) params.set("endDate", to);
  const btn = document.getElementById("applyPurchaseReportBtn");
  btn.disabled = true;
  const resultsEl = document.getElementById("purchaseReportResults");
  resultsEl.innerHTML = `<p class="purchase-report-empty">${t("loading")}</p>`;
  try {
    const data = await api.get(`/api/reports/purchases?${params}`);
    lastPurchaseReport = data;
    resultsEl.innerHTML = renderPurchaseReportHTML(data);
  } catch (error) {
    resultsEl.innerHTML = `<p class="purchase-report-empty">${escapeHtml(error.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

function renderPurchaseReportHTML({ summary, items }) {
  if (!items.length) return `<p class="purchase-report-empty">${t("noPurchasesFound")}</p>`;

  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("distinctItems")}</small><strong>${summary.totalDistinctItems}</strong></div>
      <div><small>${t("totalPurchaseLines")}</small><strong>${summary.totalPurchaseLines}</strong></div>
      <div><small>${t("grandTotalCost")}</small><strong>${money(summary.grandTotalCost)}</strong></div>
    </div>`;

  const rows = items.map((item) => {
    const suppliersStr = item.suppliers.map(escapeHtml).join(t("listSeparator"));
    const subRows = item.purchases.map((p) => `
      <tr>
        <td>${escapeHtml(p.invoiceDate)}</td>
        <td>${escapeHtml(p.supplierName)}</td>
        <td>${escapeHtml(p.purchasedUnit)} × ${p.unitsPurchased}</td>
        <td>${p.totalBasePieces}</td>
        <td>${money(p.totalCost)}</td>
        <td>${money(p.costPerPiece)}</td>
      </tr>`).join("");

    return `
      <tr class="purchase-group-row" onclick="this.nextElementSibling.classList.toggle('hidden')">
        <td><strong>${escapeHtml(item.productName)}</strong></td>
        <td>${item.totalBasePieces}</td>
        <td>${money(item.costPerPiece)}</td>
        <td>${money(item.totalCost)}</td>
        <td><small>${suppliersStr}</small></td>
        <td class="purchase-expand-icon">▸</td>
      </tr>
      <tr class="purchase-detail-row hidden">
        <td colspan="6">
          <table class="purchase-sub-table">
            <thead><tr>
              <th>${t("invoiceDate")}</th>
              <th>${t("supplier")}</th>
              <th>${t("unitsPurchased")}</th>
              <th>${t("totalBasePieces")}</th>
              <th>${t("totalCostEGP")}</th>
              <th>${t("costPerPiece")}</th>
            </tr></thead>
            <tbody>${subRows}</tbody>
          </table>
        </td>
      </tr>`;
  }).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("productName")}</th>
          <th>${t("totalBasePieces")}</th>
          <th>${t("avgCostPerPiece")}</th>
          <th>${t("totalCostEGP")}</th>
          <th>${t("suppliers")}</th>
          <th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// ── CSV export ─────────────────────────────────────────────────────────────────

function downloadCSV(filename, rows) {
  if (!rows || !rows.length) return;
  const headers = Object.keys(rows[0]);
  const escapeCsvValue = (value) => {
    const str = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [headers.join(","), ...rows.map((row) => headers.map((key) => escapeCsvValue(row[key])).join(","))];
  const blob = new Blob([String.fromCharCode(0xFEFF) + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function exportBillReportCsv() {
  if (!lastBillReport) return;
  if (lastBillReport.type === "cafe") {
    downloadCSV("cafe-sales-report.csv", lastBillReport.sales.map((sale) => ({
      id: sale.id,
      createdAt: sale.created_at,
      items: sale.items_summary,
      total: sale.total / 100,
      paymentMethod: sale.payment_method
    })));
  } else {
    downloadCSV("bill-report.csv", lastBillReport.sessions.map((session) => ({
      id: session.id,
      device: session.deviceName,
      consoleType: session.consoleType,
      mode: session.mode,
      employee: session.employeeName || "",
      startTime: session.startTime,
      endTime: session.endTime || "",
      status: session.status,
      playCost: session.playCost / 100,
      cafeTotal: session.cafeTotal / 100,
      total: session.total / 100
    })));
  }
}

function exportPurchaseReportCsv() {
  if (!lastPurchaseReport) return;
  downloadCSV("purchase-report.csv", lastPurchaseReport.items.map((item) => ({
    productName: item.productName,
    totalBasePieces: item.totalBasePieces,
    costPerPiece: item.costPerPiece / 100,
    totalCost: item.totalCost / 100,
    suppliers: item.suppliers.join("; ")
  })));
}

function exportItemsSalesCsv() {
  if (!lastItemsSalesReport) return;
  downloadCSV("items-sales-report.csv", lastItemsSalesReport.items.map((item) => ({
    productName: item.productName,
    totalQty: item.totalQty,
    totalRevenue: item.totalRevenue / 100,
    totalCost: item.totalCost / 100,
    netProfit: item.netProfit / 100,
    marginPercent: item.marginPercent
  })));
}

function exportItemsBalanceCsv() {
  if (!lastItemsBalanceReport) return;
  downloadCSV("items-balance-report.csv", lastItemsBalanceReport.items.map((item) => ({
    productName: item.productName,
    categoryName: item.categoryName || "",
    currentBalance: item.currentBalance,
    totalPurchased: item.totalPurchased,
    totalSold: item.totalSold,
    totalAdjusted: item.totalAdjusted,
    estimatedValue: item.estimatedValue / 100,
    isLowStock: item.isLowStock ? "yes" : "no"
  })));
}

function exportProfitLossCsv() {
  if (!lastProfitLossReport) return;
  downloadCSV("profit-loss-expenses.csv", lastProfitLossReport.expenses.map((expense) => ({
    date: expense.expense_date,
    category: expense.category,
    description: expense.description || "",
    amount: expense.amount / 100,
    createdBy: expense.created_by_name || ""
  })));
}

// ── Expenses ─────────────────────────────────────────────────────────────────

function expenseCategoryLabel(category) {
  return category === "other" ? t("otherExpense") : t(category);
}

async function loadExpensesList() {
  const listEl = document.getElementById("expensesList");
  listEl.innerHTML = `<p>${t("loading")}</p>`;
  try {
    state.expenses = await api.get("/api/expenses");
    renderExpensesList();
  } catch (error) {
    listEl.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
  scheduleOverflowLimits();
}

function renderExpensesList() {
  const listEl = document.getElementById("expensesList");
  listEl.innerHTML = !state.expenses.length
    ? `<p>${t("noExpensesFound")}</p>`
    : state.expenses.map((expense) => `
      <div class="expense-row">
        <div>
          <strong>${escapeHtml(expenseCategoryLabel(expense.category))}</strong>
          <small>${escapeHtml(expense.expense_date)}${expense.description ? ` &middot; ${escapeHtml(expense.description)}` : ""}</small>
        </div>
        <div class="expense-row-meta">
          <strong>${money(expense.amount)}</strong>
          <button class="danger compact-button" onclick="removeExpenseEntry(${expense.id})">${t("remove")}</button>
        </div>
      </div>
    `).join("");
}

function setExpenseStatus(msg, type) {
  const el = document.getElementById("expenseFormStatus");
  el.textContent = msg;
  el.className = `sale-status${type ? ` sale-status-${type}` : ""}`;
  el.classList.toggle("hidden", !msg);
}

async function saveExpense() {
  const category = document.getElementById("expenseCategorySelect").value;
  const expenseDate = document.getElementById("expenseDateInput").value;
  const amountInput = document.getElementById("expenseAmountInput").value;
  const description = document.getElementById("expenseDescriptionInput").value.trim();
  if (!category) { setExpenseStatus(t("expenseCategoryRequired"), "error"); return; }
  if (!expenseDate) { setExpenseStatus(t("expenseDateRequired"), "error"); return; }
  const amount = inputToMinor(amountInput);
  if (!amount || amount <= 0) { setExpenseStatus(t("expenseAmountRequired"), "error"); return; }

  const btn = document.getElementById("saveExpenseBtn");
  btn.disabled = true;
  setExpenseStatus(t("saving"), "progress");
  try {
    await api.post("/api/expenses", { category, amount, expenseDate, description: description || null });
    document.getElementById("expenseAmountInput").value = "";
    document.getElementById("expenseDescriptionInput").value = "";
    setExpenseStatus(t("expenseSaved"), "success");
    await loadExpensesList();
  } catch (error) {
    setExpenseStatus(error.message, "error");
  } finally {
    btn.disabled = false;
  }
}

window.removeExpenseEntry = async function removeExpenseEntry(expenseId) {
  try {
    await api.delete(`/api/expenses/${expenseId}`);
    await loadExpensesList();
  } catch (error) {
    setExpenseStatus(error.message, "error");
  }
};

// ── Profit & Loss report ────────────────────────────────────────────────────

async function applyProfitLossReport() {
  const from = document.getElementById("profitLossFrom").value;
  const to = document.getElementById("profitLossTo").value;
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const btn = document.getElementById("applyProfitLossBtn");
  btn.disabled = true;
  const resultsEl = document.getElementById("profitLossResults");
  resultsEl.innerHTML = `<p class="purchase-report-empty">${t("loading")}</p>`;
  try {
    const data = await api.get(`/api/reports/profit-loss?${params}`);
    lastProfitLossReport = data;
    resultsEl.innerHTML = renderProfitLossHTML(data);
  } catch (error) {
    resultsEl.innerHTML = `<p class="purchase-report-empty">${escapeHtml(error.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

async function openProfitLossReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("profitLossReport");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  const from = document.getElementById("profitLossFrom").value;
  const to   = document.getElementById("profitLossTo").value;
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to)   params.set("to", to);
  try {
    const data = await api.get(`/api/reports/profit-loss?${params}`);
    lastProfitLossReport = data;
    writeReportWindow(reportWindow, title, renderProfitLossHTML(data));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

function renderProfitLossHTML({ summary, expensesByCategory, expenses }) {
  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("totalPlayRevenue")}</small><strong>${money(summary.totalPlayRevenue)}</strong></div>
      <div><small>${t("totalCafeRevenue")}</small><strong>${money(summary.totalCafeRevenue)}</strong></div>
      <div><small>${t("totalRevenue")}</small><strong>${money(summary.totalRevenue)}</strong></div>
      <div><small>${t("totalCogs")}</small><strong>${money(summary.totalCogs)}</strong></div>
      <div><small>${t("totalExpenses")}</small><strong>${money(summary.totalExpenses)}</strong></div>
      <div><small>${t("netProfit")}</small><strong class="${summary.netProfit >= 0 ? "profit-positive" : "profit-negative"}">${money(summary.netProfit)}</strong></div>
    </div>`;

  if (!expenses.length && summary.totalRevenue === 0) {
    return `${summaryHtml}<p class="purchase-report-empty">${t("noProfitLossData")}</p>`;
  }

  const categoryRows = expensesByCategory.map((entry) => `
    <tr>
      <td>${escapeHtml(expenseCategoryLabel(entry.category))}</td>
      <td>${money(entry.amount)}</td>
    </tr>`).join("");

  const expenseRows = expenses.map((expense) => `
    <tr>
      <td>${escapeHtml(expense.expense_date)}</td>
      <td>${escapeHtml(expenseCategoryLabel(expense.category))}</td>
      <td>${escapeHtml(expense.description || "")}</td>
      <td>${money(expense.amount)}</td>
    </tr>`).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <strong>${t("expensesByCategory")}</strong>
      <table class="purchase-report-table">
        <thead><tr><th>${t("expenseCategory")}</th><th>${t("totalCostEGP")}</th></tr></thead>
        <tbody>${categoryRows || `<tr><td colspan="2">${t("noExpensesFound")}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="purchase-report-table-wrap">
      <strong>${t("recentExpenses")}</strong>
      <table class="purchase-report-table">
        <thead><tr><th>${t("expenseDate")}</th><th>${t("expenseCategory")}</th><th>${t("notes")}</th><th>${t("expenseAmountEGP")}</th></tr></thead>
        <tbody>${expenseRows || `<tr><td colspan="4">${t("noExpensesFound")}</td></tr>`}</tbody>
      </table>
    </div>`;
}

// ── Low-stock notifications ──────────────────────────────────────────────────

function getLowStockProducts() {
  return state.products.filter((product) => product.active !== 0 && product.stock_count < product.low_stock_threshold);
}

function renderLowStockBadge() {
  if (!lowStockBadgeEl) return;
  const count = getLowStockProducts().length;
  lowStockBadgeEl.textContent = count;
  lowStockBadgeEl.classList.toggle("hidden", count === 0);
}

function checkLowStockAlerts() {
  const lowStockProducts = getLowStockProducts();
  const currentIds = new Set(lowStockProducts.map((product) => product.id));

  for (const id of [...notifiedLowStockIds]) {
    if (!currentIds.has(id)) notifiedLowStockIds.delete(id);
  }

  const newlyLow = lowStockProducts.filter((product) => !notifiedLowStockIds.has(product.id));
  if (!newlyLow.length) return;
  newlyLow.forEach((product) => notifiedLowStockIds.add(product.id));
  showLowStockNotice(newlyLow.length === 1 ? newlyLow[0] : null, lowStockProducts.length);
}

function showLowStockNotice(singleProduct, totalCount) {
  state.lowStockNotice = {
    message: singleProduct
      ? t("lowStockNoticeSingle").replace("{name}", singleProduct.name)
      : t("lowStockNoticeMultiple").replace("{count}", totalCount)
  };
  renderLowStockNoticeBanner();
}

function renderLowStockNoticeBanner() {
  if (!lowStockNoticeEl || !lowStockNoticeMessageEl) return;
  if (!state.lowStockNotice) {
    lowStockNoticeEl.classList.add("hidden");
    return;
  }
  lowStockNoticeMessageEl.textContent = state.lowStockNotice.message;
  lowStockNoticeEl.classList.remove("hidden");
}

function hideLowStockNotice() {
  state.lowStockNotice = null;
  lowStockNoticeEl?.classList.add("hidden");
}

// ── Data backup ──────────────────────────────────────────────────────────────

async function downloadDatabaseBackup() {
  const btn = document.getElementById("backupDatabaseBtn");
  const statusEl = document.getElementById("backupStatus");
  const setStatus = (msg, type) => {
    statusEl.textContent = msg;
    statusEl.className = `sale-status${type ? ` sale-status-${type}` : ""}`;
    statusEl.classList.toggle("hidden", !msg);
  };
  btn.disabled = true;
  setStatus(t("backupInProgress"), "progress");
  try {
    const res = await fetch("/api/backup", {
      headers: state.token ? { Authorization: `Bearer ${state.token}` } : {}
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error || "Request failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^"]+)"?/);
    link.href = url;
    link.download = match ? match[1] : "playstation-cafe-backup.sqlite";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus(t("backupSuccess"), "success");
  } catch (error) {
    setStatus(error.message || t("backupFailed"), "error");
  } finally {
    btn.disabled = false;
  }
}

// ── PlayStation report (device/console utilization) ────────────────────────

function formatMinutesDuration(totalMinutes) {
  const minutes = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours === 0 ? `${remainingMinutes}m` : `${hours}h ${remainingMinutes}m`;
}

function buildPlaystationReportQuery() {
  const params = new URLSearchParams();
  const from = document.getElementById("playstationReportFrom")?.value;
  const to = document.getElementById("playstationReportTo")?.value;
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const machineType = document.getElementById("playstationReportMachineType")?.value || "all";
  params.set("machineType", machineType);
  return params.toString();
}

function resetPlaystationReportFilters() {
  document.getElementById("playstationReportFilters").reset();
  document.getElementById("playstationReportResults").innerHTML =
    `<p class="purchase-report-empty">${t("selectDateRange")}</p>`;
  lastPlaystationReport = null;
}

async function applyPlaystationReport() {
  const btn = document.getElementById("applyPlaystationReportBtn");
  btn.disabled = true;
  const resultsEl = document.getElementById("playstationReportResults");
  resultsEl.innerHTML = `<p class="purchase-report-empty">${t("loading")}</p>`;
  try {
    const data = await api.get(`/api/reports/playstation-utilization?${buildPlaystationReportQuery()}`);
    lastPlaystationReport = data;
    resultsEl.innerHTML = renderPlaystationReportHTML(data);
  } catch (error) {
    resultsEl.innerHTML = `<p class="purchase-report-empty">${escapeHtml(error.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

async function openPlaystationReportWindow() {
  const reportWindow = window.open("", "_blank", "width=1440,height=900");
  if (!reportWindow) return;
  const title = t("playstationReport");
  writeReportWindow(reportWindow, title, `<p class="report-loading">${t("loading")}</p>`);
  try {
    const data = await api.get(`/api/reports/playstation-utilization?${buildPlaystationReportQuery()}`);
    lastPlaystationReport = data;
    writeReportWindow(reportWindow, title, renderPlaystationReportHTML(data));
  } catch (error) {
    writeReportWindow(reportWindow, title, `<p class="report-empty">${escapeHtml(error.message)}</p>`);
  }
}

function exportPlaystationReportCsv() {
  if (!lastPlaystationReport) return;
  downloadCSV("playstation-station-utilization.csv", lastPlaystationReport.stationUtilization.map((station) => ({
    room: station.name,
    consoleType: station.consoleType,
    vip: station.isVip ? "yes" : "no",
    sessions: station.sessionCount,
    hoursPlayed: (station.billableMinutes / 60).toFixed(2),
    stationRevenue: station.playstationRevenue / 100,
    cafeRevenue: station.coffeeRevenue / 100,
    totalRevenue: station.totalRevenue / 100
  })));
}

function renderPlaystationReportHTML({ summary, stationUtilization, consoleUtilization, peakHours }) {
  if (!stationUtilization.length) {
    return `<p class="purchase-report-empty">${t("noAnalyticsData")}</p>`;
  }

  const summaryHtml = `
    <div class="purchase-report-summary">
      <div><small>${t("roomCount")}</small><strong>${summary.totalRooms}</strong></div>
      <div><small>${t("sessions")}</small><strong>${summary.totalSessions}</strong></div>
      <div><small>${t("hoursPlayed")}</small><strong>${formatMinutesDuration(summary.totalBillableMinutes)}</strong></div>
      <div><small>${t("totalPlayRevenue")}</small><strong>${money(summary.totalPlaystationRevenue)}</strong></div>
      <div><small>${t("totalCafeRevenue")}</small><strong>${money(summary.totalCoffeeRevenue)}</strong></div>
      <div><small>${t("totalRevenue")}</small><strong>${money(summary.totalRevenue)}</strong></div>
    </div>`;

  const stationRows = stationUtilization.map((station) => `
    <tr>
      <td><strong>${escapeHtml(station.name)}</strong>${station.isVip ? ` <small>(${t("vip")})</small>` : ""}</td>
      <td>${escapeHtml(station.consoleType)}</td>
      <td>${station.sessionCount} ${t("sessions")}</td>
      <td>${formatMinutesDuration(station.billableMinutes)}</td>
      <td>${money(station.playstationRevenue)}</td>
      <td>${money(station.coffeeRevenue)}</td>
      <td><strong>${money(station.totalRevenue)}</strong></td>
    </tr>`).join("");

  const consoleRows = consoleUtilization.map((entry) => `
    <tr>
      <td><strong>${escapeHtml(entry.consoleType)}</strong></td>
      <td>${entry.roomCount}</td>
      <td>${entry.sessionCount} ${t("sessions")}</td>
      <td>${formatMinutesDuration(entry.billableMinutes)}</td>
      <td>${money(entry.playstationRevenue)}</td>
      <td>${money(entry.coffeeRevenue)}</td>
      <td><strong>${money(entry.totalRevenue)}</strong></td>
    </tr>`).join("");

  const peakHoursRows = peakHours.map((entry) => `
    <tr>
      <td><strong>${escapeHtml(entry.label)}</strong></td>
      <td>${entry.sessionCount} ${t("sessions")}</td>
      <td>${formatMinutesDuration(entry.billableMinutes)}</td>
      <td>${money(entry.playstationRevenue)}</td>
    </tr>`).join("");

  return `
    ${summaryHtml}
    <div class="purchase-report-table-wrap">
      <strong>${t("stationUtilization")}</strong>
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("billTableDevice")}</th>
          <th>${t("machineType")}</th>
          <th>${t("sessions")}</th>
          <th>${t("hoursPlayed")}</th>
          <th>${t("totalPlayRevenue")}</th>
          <th>${t("totalCafeRevenue")}</th>
          <th>${t("totalRevenue")}</th>
        </tr></thead>
        <tbody>${stationRows}</tbody>
      </table>
    </div>
    <div class="purchase-report-table-wrap">
      <strong>${t("consoleUtilization")}</strong>
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("machineType")}</th>
          <th>${t("roomCount")}</th>
          <th>${t("sessions")}</th>
          <th>${t("hoursPlayed")}</th>
          <th>${t("totalPlayRevenue")}</th>
          <th>${t("totalCafeRevenue")}</th>
          <th>${t("totalRevenue")}</th>
        </tr></thead>
        <tbody>${consoleRows}</tbody>
      </table>
    </div>
    <div class="purchase-report-table-wrap">
      <strong>${t("peakHours")}</strong>
      <table class="purchase-report-table">
        <thead><tr>
          <th>${t("billTableTime")}</th>
          <th>${t("sessions")}</th>
          <th>${t("hoursPlayed")}</th>
          <th>${t("totalPlayRevenue")}</th>
        </tr></thead>
        <tbody>${peakHoursRows || `<tr><td colspan="4">${t("noAnalyticsData")}</td></tr>`}</tbody>
      </table>
    </div>`;
}

initializeApplication();
