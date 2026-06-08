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

const state = {
  activePage: "dashboard",
  language: localStorage.getItem("language") || "ar",
  token: localStorage.getItem("authToken") || "",
  user: null,
  saleType: "cash",
  saleCart: [],
  inventorySearch: "",
  inventoryScope: "coffee",
  devices: [],
  categories: [],
  products: [],
  ledger: [],
  orders: [],
  analytics: null,
  activeShift: null,
  shifts: [],
  filteredShiftReports: [],
  includeActiveSessions: false,
  selectedShiftReport: null
};

const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const topbar = document.getElementById("topbar");
const appShell = document.getElementById("appShell");
const currentUserName = document.getElementById("currentUserName");
const currentUserRole = document.getElementById("currentUserRole");
const shiftDurationEl = document.getElementById("shiftDuration");
const activeRevenueEl = document.getElementById("activeRevenue");
const stationSummaryEl = document.getElementById("stationSummary");
const roomsEl = document.getElementById("rooms");
const managedRoomsEl = document.getElementById("managedRooms");
const categoriesEl = document.getElementById("categories");
const productsEl = document.getElementById("products");
const saleProductsEl = document.getElementById("saleProducts");
const saleCartEl = document.getElementById("saleCart");
const saleTotalEl = document.getElementById("saleTotal");
const saleRoomFieldEl = document.getElementById("saleRoomField");
const saleSessionEl = document.getElementById("saleSession");
const ledgerEl = document.getElementById("ledger");
const analyticsSummaryEl = document.getElementById("analyticsSummary");
const sourceBreakdownEl = document.getElementById("sourceBreakdown");
const stationUtilizationEl = document.getElementById("stationUtilization");
const consoleUtilizationEl = document.getElementById("consoleUtilization");
const peakHoursEl = document.getElementById("peakHours");
const dailyTrendEl = document.getElementById("dailyTrend");
const weeklyTrendEl = document.getElementById("weeklyTrend");
const monthlyTrendEl = document.getElementById("monthlyTrend");
const shiftInventoryStatusEl = document.getElementById("shiftInventoryStatus");
const shiftInventoryReportEl = document.getElementById("shiftInventoryReport");
const shiftHistoryEl = document.getElementById("shiftHistory");
const shiftCountDialog = document.getElementById("shiftCountDialog");
const ordersEl = document.getElementById("orders");
const startDialog = document.getElementById("startDialog");
const roomDialog = document.getElementById("roomDialog");
const closeDialog = document.getElementById("closeDialog");
const productDialog = document.getElementById("productDialog");
const menuBtn = document.getElementById("menuBtn");
const sideNav = document.getElementById("sideNav");
const languageSelect = document.getElementById("languageSelect");
const connectionEl = document.getElementById("connection");
const clockEl = document.getElementById("clock");
const sessionTypeEl = document.getElementById("sessionType");
const sessionModeEl = document.getElementById("sessionMode");
const durationFieldEl = document.getElementById("durationField");
const durationMinutesEl = document.getElementById("durationMinutes");
const ratePreviewEl = document.getElementById("ratePreview");
const alarmedSessions = new Set();

const translations = {
  ar: {
    appTitle: "كافيه بلايستيشن",
    loginTitle: "تسجيل الدخول",
    loginSubtitle: "أدخل بيانات حسابك للوصول إلى النظام",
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
    openingTimeFilter: "وقت الفتح من",
    closingTimeFilter: "وقت الإغلاق إلى",
    applyFilters: "تطبيق",
    resetFilters: "إعادة ضبط",
    exportFilteredPdf: "تصدير النتائج PDF",
    noMatchingShifts: "لا توجد ورديات مطابقة للفلاتر.",
    activeSessions: "الجلسات النشطة",
    excludeActiveSessions: "استبعاد الجلسات النشطة",
    includeActiveSessions: "تضمينها كعنصر معلق",
    playstationSessions: "جلسات البلايستيشن",
    completedSessions: "جلسات مكتملة",
    pendingSessions: "جلسات نشطة معلقة",
    pendingFinalBill: "جلسة نشطة - الحساب النهائي معلق",
    sessionNumber: "جلسة",
    noShiftSessions: "لا توجد جلسات بلايستيشن ضمن وقت الوردية.",
    settings: "الإعدادات",
    stationGrid: "شبكة الأجهزة",
    activeShift: "الوردية النشطة",
    totalActiveRevenue: "إجمالي الإيراد النشط",
    stationSummary: "متاح {available} · نشط {active} · متوقف {paused} · غير متصل {offline}",
    startOpen: "وقت مفتوح",
    startFixed: "وقت محدد",
    addOrder: "إضافة طلب",
    closeAndBill: "إغلاق وحساب",
    closeWithoutRevenue: "إغلاق بدون إيراد",
    closeWithoutRevenueConfirm: "سيتم إغلاق الجلسة واستبعاد اللعب وطلبات الغرفة من الإيراد. هل تريد المتابعة؟",
    switchToSingle: "تحويل إلى فردي",
    switchToMulti: "تحويل إلى جماعي",
    singleTime: "وقت الفردي",
    multiTime: "وقت الجماعي",
    rooms: "الغرف",
    inventory: "المخزون",
    searchInventory: "بحث المخزون",
    searchInventoryPlaceholder: "اسم الصنف أو التصنيف أو SKU",
    noInventoryResults: "لا توجد أصناف مطابقة للبحث.",
    coffeeInventory: "مخزون الكافيه",
    storeInventory: "المخزون العام",
    inventoryType: "نوع المخزون",
    analytics: "التحليلات",
    aboutRaqmna: "عن رقمنة",
    refresh: "تحديث",
    kitchen: "المطبخ",
    addRoom: "إضافة غرفة",
    sale: "البيع",
    cashPayment: "دفع نقدي",
    addToRoom: "إضافة إلى غرفة",
    activeStation: "الجهاز النشط",
    clear: "مسح",
    submitSale: "تأكيد البيع",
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
    vipRoom: "غرفة VIP",
    singleHourlyRate: "سعر الساعة للفردي",
    multiHourlyRate: "سعر الساعة للجماعي",
    allowTotalOverride: "السماح بتعديل إجمالي الجلسة",
    allowTotalOverrideHelp: "يسمح بتعديل الإجمالي النهائي قبل إغلاق الحساب.",
    closeBillTitle: "إغلاق الحساب",
    calculatedPlayCharge: "تكلفة اللعب المحسوبة",
    finalTotal: "الإجمالي النهائي",
    playDiscount: "خصم البلايستيشن (%)",
    cafeDiscount: "خصم الكافيه (%)",
    overrideEnabledHelp: "يمكن تعديل الإجمالي، ويجب ألا يقل عن إجمالي الكافيه.",
    overrideDisabledHelp: "تعديل الإجمالي غير مفعل لهذه الغرفة.",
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
    noTransferStations: "لا توجد غرف متاحة للنقل",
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
    coffeeCorner: "الكافيه",
    noClosedSessions: "لا توجد جلسات مغلقة بعد.",
    sessions: "جلسات",
    min: "دقيقة",
    playRevenue: "إيراد اللعب",
    each: "للوحدة",
    activeSessionLimit: "وصلت الغرفة إلى الوقت المحدد",
    raqmnaDescription: "رقمنة هي شركة برمجيات متخصصة في بناء حلول رقمية مبتكرة تساعد الشركات على إدارة أعمالها بكفاءة واحترافية.",
    softwareDevelopment: "تطوير البرمجيات",
    softwareDevelopmentDesc: "تطبيقات ويب وسطح مكتب مصممة حسب احتياج العمل.",
    businessAutomation: "أتمتة الأعمال",
    businessAutomationDesc: "تحويل العمليات اليومية إلى أنظمة سهلة وسريعة.",
    digitalFuture: "مستقبل رقمي",
    digitalFutureDesc: "حلول قابلة للتطوير لدعم نمو الشركات."
  },
  en: {
    appTitle: "PlayStation Cafe",
    loginTitle: "Sign In",
    loginSubtitle: "Enter your account details to access the system",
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
    openingTimeFilter: "Opening Time From",
    closingTimeFilter: "Closing Time To",
    applyFilters: "Apply Filters",
    resetFilters: "Reset",
    exportFilteredPdf: "Export Results PDF",
    noMatchingShifts: "No shifts match the selected filters.",
    activeSessions: "Active Sessions",
    excludeActiveSessions: "Exclude active sessions",
    includeActiveSessions: "Include as pending placeholder",
    playstationSessions: "PlayStation Sessions",
    completedSessions: "Completed Sessions",
    pendingSessions: "Pending Active Sessions",
    pendingFinalBill: "Active session - final bill pending",
    sessionNumber: "Session",
    noShiftSessions: "No PlayStation sessions occurred during this shift.",
    settings: "Settings",
    stationGrid: "Station Grid",
    activeShift: "Active Shift",
    totalActiveRevenue: "Total Active Revenue",
    stationSummary: "Available {available} · Active {active} · Paused {paused} · Offline {offline}",
    startOpen: "Open Time",
    startFixed: "Fixed Time",
    addOrder: "Add Order",
    closeAndBill: "Close & Bill",
    closeWithoutRevenue: "Close Without Revenue",
    closeWithoutRevenueConfirm: "This closes the session and excludes play and room orders from revenue. Continue?",
    switchToSingle: "Switch to Single",
    switchToMulti: "Switch to Multi",
    singleTime: "Single time",
    multiTime: "Multi time",
    rooms: "Rooms",
    inventory: "Inventory",
    searchInventory: "Search Inventory",
    searchInventoryPlaceholder: "Item name, category, or SKU",
    noInventoryResults: "No inventory items match the search.",
    coffeeInventory: "Coffee Inventory",
    storeInventory: "Store Inventory",
    inventoryType: "Inventory Type",
    analytics: "Analytics",
    aboutRaqmna: "About Raqmna",
    refresh: "Refresh",
    kitchen: "Kitchen",
    addRoom: "Add Room",
    sale: "Sale",
    cashPayment: "Cash Payment",
    addToRoom: "Add to Room",
    activeStation: "Active Station",
    clear: "Clear",
    submitSale: "Submit Sale",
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
    vipRoom: "VIP Room",
    singleHourlyRate: "Single Player Hourly Rate",
    multiHourlyRate: "Multiplayer Hourly Rate",
    allowTotalOverride: "Allow Session Total Override",
    allowTotalOverrideHelp: "Allows changing the final total before closing the bill.",
    closeBillTitle: "Close Bill",
    calculatedPlayCharge: "Calculated Play Charge",
    finalTotal: "Final Total",
    playDiscount: "PlayStation Discount (%)",
    cafeDiscount: "Coffee Discount (%)",
    overrideEnabledHelp: "The total can be changed, but cannot be lower than the cafe total.",
    overrideDisabledHelp: "Total override is not enabled for this room.",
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
    noTransferStations: "No available transfer stations",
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
    raqmnaDescription: "Raqmna is a software house specialized in building innovative digital solutions that help businesses operate efficiently and professionally.",
    softwareDevelopment: "Software Development",
    softwareDevelopmentDesc: "Web and desktop applications tailored to business needs.",
    businessAutomation: "Business Automation",
    businessAutomationDesc: "Turning daily operations into simple and fast systems.",
    digitalFuture: "Digital Future",
    digitalFutureDesc: "Scalable solutions that support business growth."
  }
};

function t(key) {
  return translations[state.language][key] || translations.en[key] || key;
}

let socket;

menuBtn.addEventListener("click", () => {
  const isOpen = sideNav.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", String(isOpen));
});

document.querySelectorAll(".nav-link").forEach((button) => {
  button.addEventListener("click", () => {
    setActivePage(button.dataset.page);
    sideNav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
  });
});

document.getElementById("refreshBtn").addEventListener("click", loadAll);
document.getElementById("refreshAnalyticsBtn").addEventListener("click", loadAll);
document.getElementById("startShiftBtn").addEventListener("click", () => openShiftCountDialog("start"));
document.getElementById("closeShiftBtn").addEventListener("click", () => openShiftCountDialog("close"));
document.getElementById("printShiftBtn").addEventListener("click", printShiftReport);
document.getElementById("shiftReportFilters").addEventListener("submit", applyShiftFilters);
document.getElementById("resetShiftFiltersBtn").addEventListener("click", resetShiftFilters);
document.getElementById("exportFilteredShiftsBtn").addEventListener("click", printFilteredShiftReports);
document.getElementById("activeSessionReportMode").addEventListener("change", async (event) => {
  state.includeActiveSessions = event.target.value === "include";
  state.selectedShiftReport = null;
  await loadAll();
});
loginForm.addEventListener("submit", login);
document.getElementById("logoutBtn").addEventListener("click", logout);
document.querySelectorAll("[data-dialog-close]").forEach((button) => {
  button.addEventListener("click", () => {
    document.getElementById(button.dataset.dialogClose).close();
  });
});
languageSelect.value = state.language;
applyLanguage();
languageSelect.addEventListener("change", () => {
  state.language = languageSelect.value;
  localStorage.setItem("language", state.language);
  applyLanguage();
  render();
});
document.getElementById("newRoomBtn").addEventListener("click", () => openRoomDialog());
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
  if (![totalInput, playDiscountInput, cafeDiscountInput].every((input) => input.checkValidity())) {
    [totalInput, playDiscountInput, cafeDiscountInput].find((input) => !input.checkValidity())?.reportValidity();
    return;
  }
  const enteredTotal = inputToMinor(totalInput.value);
  const playDiscountPercent = Number(playDiscountInput.value);
  const cafeDiscountPercent = Number(cafeDiscountInput.value);
  const playDiscount = percentageAmount(Number(totalInput.dataset.playTotal), playDiscountPercent);
  const cafeDiscount = percentageAmount(Number(totalInput.dataset.cafeTotal), cafeDiscountPercent);
  const discountedTotal = Number(totalInput.dataset.baseTotal) - playDiscount - cafeDiscount;
  const payload = { playDiscountPercent, cafeDiscountPercent };
  if (bill?.allowTotalOverride && enteredTotal !== discountedTotal) payload.totalAmount = enteredTotal;
  await api.post(`/api/sessions/${sessionId}/close`, payload);
  closeDialog.close();
  await loadAll();
});
document.getElementById("shiftCountSubmit").addEventListener("click", submitShiftCount);
document.getElementById("closePlayDiscount").addEventListener("input", updateCloseDialogTotal);
document.getElementById("closeCafeDiscount").addEventListener("input", updateCloseDialogTotal);
document.getElementById("newProductBtn").addEventListener("click", () => openProductDialog());
document.getElementById("inventorySearch").addEventListener("input", (event) => {
  state.inventorySearch = event.target.value;
  renderProducts();
});
document.querySelectorAll("[data-inventory-scope]").forEach((button) => {
  button.addEventListener("click", () => {
    state.inventoryScope = button.dataset.inventoryScope;
    renderProducts();
  });
});
window.addEventListener("resize", scheduleOverflowLimits);
document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    state.saleType = button.dataset.saleType;
    renderSale();
  });
});
document.getElementById("clearSaleBtn").addEventListener("click", () => {
  state.saleCart = [];
  renderSale();
});
document.getElementById("submitSaleBtn").addEventListener("click", submitSale);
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
document.getElementById("startSubmit").addEventListener("click", async (event) => {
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

async function initializeAuthentication() {
  if (!state.token) {
    clearAuthentication();
    return;
  }
  try {
    state.user = await api.get("/api/auth/me");
    showApplication();
    connectSocket();
    await loadAll();
  } catch {
    clearAuthentication();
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
    state.token = result.token;
    state.user = result.user;
    localStorage.setItem("authToken", state.token);
    document.getElementById("loginPassword").value = "";
    showApplication();
    connectSocket();
    await loadAll();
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
  loginScreen.classList.add("hidden");
  topbar.classList.remove("hidden");
  appShell.classList.remove("hidden");
  renderPermissions();
}

function clearAuthentication() {
  state.token = "";
  state.user = null;
  state.activePage = "dashboard";
  state.devices = [];
  state.categories = [];
  state.products = [];
  state.ledger = [];
  state.orders = [];
  state.analytics = null;
  state.activeShift = null;
  state.shifts = [];
  state.filteredShiftReports = [];
  state.selectedShiftReport = null;
  localStorage.removeItem("authToken");
  socket?.disconnect();
  socket = null;
  topbar.classList.add("hidden");
  appShell.classList.add("hidden");
  loginScreen.classList.remove("hidden");
}

function connectSocket() {
  socket?.disconnect();
  socket = io({ auth: { token: state.token } });
  socket.on("connect", () => {
    connectionEl.textContent = t("connected");
  });
  socket.on("disconnect", () => {
    connectionEl.textContent = t("disconnected");
  });
  socket.on("connect_error", (error) => {
    connectionEl.textContent = error.message;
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

function isOwner() {
  return state.user?.role === "owner";
}

async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
    },
    ...options
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== "/api/auth/login") clearAuthentication();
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
      const shiftFilterQuery = buildShiftFilterQuery();
      requests.push(
        api.get("/api/inventory-movements"),
        api.get("/api/analytics/revenue"),
        api.get(`/api/shifts?${shiftFilterQuery}`),
        api.get(`/api/shift-reports?${shiftFilterQuery}`)
      );
    }
    const [devices, categories, products, orders, activeShift, ledger = [], analytics = null, shifts = [], filteredShiftReports = []] = await Promise.all(requests);
    state.devices = devices;
    state.categories = categories;
    state.products = products;
    state.ledger = ledger;
    state.orders = orders;
    state.analytics = analytics;
    state.activeShift = activeShift;
    state.shifts = shifts;
    state.filteredShiftReports = filteredShiftReports;
    if (!state.selectedShiftReport || state.selectedShiftReport.status === "active") state.selectedShiftReport = activeShift;
    render();
  } catch (error) {
    connectionEl.textContent = error.message;
  }
}

function render() {
  applyTranslations();
  renderPermissions();
  renderNavigation();
  renderRooms();
  renderManagedRooms();
  renderSale();
  renderCategories();
  renderProducts();
  renderLedger();
  renderOrders();
  renderAnalytics();
  renderShiftInventory();
  scheduleOverflowLimits();
}

function renderPermissions() {
  document.querySelectorAll("[data-owner-only]").forEach((element) => {
    element.classList.toggle("hidden", !isOwner());
  });
  currentUserName.textContent = state.user?.displayName || "";
  currentUserRole.textContent = state.user ? t(state.user.role) : "";
  if (!isOwner() && ["reports", "settings"].includes(state.activePage)) state.activePage = "dashboard";
}

function applyLanguage() {
  document.documentElement.lang = state.language;
  document.documentElement.dir = state.language === "ar" ? "rtl" : "ltr";
  applyTranslations();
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

function renderManagedRooms() {
  managedRoomsEl.innerHTML = state.devices.map((device) => `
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
  `).join("");
}

function setActivePage(page) {
  state.activePage = page;
  renderNavigation();
}

function renderNavigation() {
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("selected", button.dataset.page === state.activePage);
  });
  document.querySelectorAll(".page").forEach((pageEl) => {
    pageEl.classList.toggle("selected", pageEl.id === `${state.activePage}Page`);
  });
}

function renderAnalytics() {
  if (!state.analytics) return;
  const periods = [
    [t("today"), state.analytics.today],
    [t("thisWeek"), state.analytics.week],
    [t("thisMonth"), state.analytics.month]
  ];

  analyticsSummaryEl.innerHTML = periods.map(([title, summary]) => `
    <div class="summary-card">
      <span>${title}</span>
      <strong>${money(summary.totalRevenue)}</strong>
      <small>${t("play")} ${money(summary.playstationRevenue)} / ${t("cafe")} ${money(summary.coffeeRevenue)}</small>
    </div>
  `).join("");

  sourceBreakdownEl.innerHTML = renderSourceBreakdown(state.analytics.month);
  stationUtilizationEl.innerHTML = renderStationUtilization(state.analytics.stationUtilization);
  consoleUtilizationEl.innerHTML = renderConsoleUtilization(state.analytics.consoleUtilization);
  peakHoursEl.innerHTML = renderPeakHours(state.analytics.peakHours);
  dailyTrendEl.innerHTML = renderTrend(state.analytics.daily);
  weeklyTrendEl.innerHTML = renderTrend(state.analytics.weekly);
  monthlyTrendEl.innerHTML = renderTrend(state.analytics.monthly);
}

function renderShiftInventory() {
  const report = state.selectedShiftReport || state.activeShift;
  document.getElementById("startShiftBtn").classList.toggle("hidden", Boolean(state.activeShift));
  document.getElementById("closeShiftBtn").classList.toggle("hidden", !state.activeShift);
  document.getElementById("printShiftBtn").classList.toggle("hidden", !report);
  document.getElementById("activeSessionReportMode").value = state.includeActiveSessions ? "include" : "exclude";
  shiftInventoryStatusEl.textContent = state.activeShift
    ? `${t("activeShiftBy")}: ${state.activeShift.employee_name}`
    : t("noActiveShift");

  shiftInventoryReportEl.innerHTML = report ? renderShiftReport(report) : `<p>${t("noActiveShift")}</p>`;
  shiftHistoryEl.innerHTML = state.shifts.length
    ? state.shifts.map((shift) => `
      <button class="shift-history-row" onclick="selectShiftReport(${shift.id})">
        <span><strong>#${shift.id} · ${escapeHtml(shift.employee_name)}</strong><small>${new Date(shift.started_at).toLocaleString()}</small></span>
        <span><strong>${shift.status === "active" ? t("running") : t("close")}</strong><small>${t("shortage")}: ${shift.shortage_quantity}</small></span>
      </button>
    `).join("")
    : `<p>${t("noMatchingShifts")}</p>`;
  scheduleOverflowLimits();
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
      ${renderShiftItemScope(report.items, "coffee")}
      ${renderShiftItemScope(report.items, "store")}
      <section class="shift-session-section">
        <div class="shift-session-head">
          <h3>${t("playstationSessions")}</h3>
          <span>${t("completedSessions")}: ${report.completedSessionCount || 0} · ${t("pendingSessions")}: ${report.pendingSessionCount || 0}</span>
        </div>
        <div class="shift-session-list" data-overflow-list>
          ${(report.sessions || []).length ? report.sessions.map((session) => `
            <article class="shift-session-item ${session.pending ? "pending-session-placeholder" : ""}">
              <div>
                <strong>${escapeHtml(session.deviceName)} · ${t("sessionNumber")} #${session.id}</strong>
                <small>${escapeHtml(session.consoleType || "PS")} · ${session.mode === "multi" ? t("multi") : t("single")} · ${new Date(session.startTime).toLocaleString()}</small>
              </div>
              ${session.pending
                ? `<span class="pending-session-label">${t("pendingFinalBill")}</span>`
                : `<div class="session-report-total"><strong>${money(session.total)}</strong><small>${t("play")} ${money(session.playCost)} · ${t("cafe")} ${money(session.cafeTotal)}</small></div>`}
            </article>
          `).join("") : `<p>${t("noShiftSessions")}</p>`}
        </div>
      </section>
    </section>
  `;
}

function renderShiftItemScope(items, scope) {
  const scopedItems = items.filter((item) => (item.inventory_scope || "coffee") === scope);
  return `
    <section class="shift-item-scope">
      <h3>${t(scope === "coffee" ? "coffeeInventory" : "storeInventory")}</h3>
      <div class="shift-table-wrap">
        <table class="shift-table">
          <thead><tr>
            <th>${t("item")}</th><th>${t("openingQuantity")}</th><th>${t("addedQuantity")}</th>
            <th>${t("soldQuantity")}</th><th>${t("expectedQuantity")}</th><th>${t("closingQuantity")}</th><th>${t("difference")}</th>
          </tr></thead>
          <tbody>${scopedItems.map((item) => `
            <tr class="${(item.difference_quantity || 0) < 0 ? "shortage-row" : ""}">
              <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category_name || t("uncategorized"))}</small></td>
              <td>${item.opening_quantity}</td><td>${item.added_quantity || 0}</td><td>${item.sold_quantity || 0}</td>
              <td>${item.expected_quantity ?? item.opening_quantity}</td><td>${item.closing_quantity ?? "-"}</td>
              <td>${item.difference_quantity ?? "-"}</td>
            </tr>
          `).join("")}</tbody>
        </table>
      </div>
    </section>
  `;
}

function openShiftCountDialog(mode) {
  const isClosing = mode === "close";
  document.getElementById("shiftCountTitle").textContent = t(isClosing ? "closingInventory" : "openingInventory");
  document.getElementById("shiftCountHelp").textContent = t(isClosing ? "closingCountHelp" : "openingCountHelp");
  document.getElementById("shiftCountSubmit").dataset.mode = mode;
  document.getElementById("shiftNotes").closest("label").classList.toggle("hidden", isClosing);
  document.getElementById("shiftNotes").value = "";
  document.getElementById("shiftCountList").innerHTML = ["coffee", "store"].map((scope) => `
    <h3 class="shift-count-scope-title">${t(scope === "coffee" ? "coffeeInventory" : "storeInventory")}</h3>
    ${state.products.filter((product) => (product.inventory_scope || "coffee") === scope).map((product) => `
    <label class="shift-count-row">
      <span><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.category_name || t("uncategorized"))}</small></span>
      <input type="number" min="0" step="1" required data-shift-product="${product.id}" value="${product.stock_count}" />
    </label>
    `).join("")}
  `).join("");
  shiftCountDialog.showModal();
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

async function applyShiftFilters(event) {
  event.preventDefault();
  const query = buildShiftFilterQuery();
  const [shifts, reports] = await Promise.all([
    api.get(`/api/shifts?${query}`),
    api.get(`/api/shift-reports?${query}`)
  ]);
  state.shifts = shifts;
  state.filteredShiftReports = reports;
  renderShiftInventory();
}

async function resetShiftFilters() {
  document.getElementById("shiftReportFilters").reset();
  const query = buildShiftFilterQuery();
  const [shifts, reports] = await Promise.all([
    api.get(`/api/shifts?${query}`),
    api.get(`/api/shift-reports?${query}`)
  ]);
  state.shifts = shifts;
  state.filteredShiftReports = reports;
  renderShiftInventory();
}

function buildShiftFilterQuery() {
  const startDate = document.getElementById("shiftFilterStartDate").value;
  const endDate = document.getElementById("shiftFilterEndDate").value;
  const params = new URLSearchParams();
  if (startDate) params.set("startDate", new Date(`${startDate}T00:00:00`).toISOString());
  if (endDate) params.set("endDate", new Date(`${endDate}T23:59:59.999`).toISOString());
  const openingTime = document.getElementById("shiftFilterOpeningTime").value;
  const closingTime = document.getElementById("shiftFilterClosingTime").value;
  if (openingTime) params.set("openingTime", openingTime);
  if (closingTime) params.set("closingTime", closingTime);
  params.set("timezoneOffsetMinutes", String(-new Date().getTimezoneOffset()));
  params.set("includeActiveSessions", String(state.includeActiveSessions));
  return params.toString();
}

async function printFilteredShiftReports() {
  if (state.filteredShiftReports.length === 0) {
    state.filteredShiftReports = await api.get(`/api/shift-reports?${buildShiftFilterQuery()}`);
  }
  if (state.filteredShiftReports.length === 0) return;
  const original = shiftInventoryReportEl.innerHTML;
  shiftInventoryReportEl.innerHTML = `
    <section class="filtered-shift-reports">
      ${state.filteredShiftReports.map((report) => renderShiftReport(report)).join("")}
    </section>
  `;
  document.body.classList.add("printing-shift-report");
  window.print();
  setTimeout(() => {
    document.body.classList.remove("printing-shift-report");
    shiftInventoryReportEl.innerHTML = original;
  }, 500);
}

function renderStationUtilization(rows) {
  if (!rows.length) return `<p>${t("noClosedSessions")}</p>`;
  const max = Math.max(1, ...rows.map((row) => row.totalRevenue));
  return rows.map((row) => {
    const width = Math.max(3, Math.round((row.totalRevenue / max) * 100));
    return `
      <div class="report-row">
        <div>
          <strong>${escapeHtml(row.name)}</strong>
          <small>${escapeHtml(row.type)} / ${row.sessionCount} ${t("sessions")} / ${row.billableMinutes} ${t("min")}</small>
        </div>
        <div class="trend-bar"><span style="width: ${width}%"></span></div>
        <div class="report-money">
          <strong>${money(row.totalRevenue)}</strong>
          <small>PS ${money(row.playstationRevenue)} / ${t("cafe")} ${money(row.coffeeRevenue)}</small>
        </div>
      </div>
    `;
  }).join("");
}

function renderConsoleUtilization(rows) {
  if (!rows.length) return `<p>${t("noClosedSessions")}</p>`;
  const max = Math.max(1, ...rows.map((row) => row.totalRevenue));
  return rows.map((row) => {
    const width = Math.max(3, Math.round((row.totalRevenue / max) * 100));
    return `
      <div class="report-row">
        <div>
          <strong>${escapeHtml(row.consoleType || "Unknown")}</strong>
          <small>${row.roomCount} ${t("rooms")} / ${row.sessionCount} ${t("sessions")} / ${row.billableMinutes} ${t("min")}</small>
        </div>
        <div class="trend-bar"><span style="width: ${width}%"></span></div>
        <div class="report-money">
          <strong>${money(row.totalRevenue)}</strong>
          <small>PS ${money(row.playstationRevenue)} / ${t("cafe")} ${money(row.coffeeRevenue)}</small>
        </div>
      </div>
    `;
  }).join("");
}

function renderPeakHours(rows) {
  if (!rows.length) return `<p>${t("noClosedSessions")}</p>`;
  const max = Math.max(1, ...rows.map((row) => row.sessionCount));
  return rows.map((row) => {
    const width = Math.max(3, Math.round((row.sessionCount / max) * 100));
    return `
      <div class="report-row">
        <div>
          <strong>${escapeHtml(row.label)}</strong>
          <small>${row.sessionCount} ${t("sessions")} / ${row.billableMinutes} ${t("min")}</small>
        </div>
        <div class="trend-bar"><span style="width: ${width}%"></span></div>
        <div class="report-money">
          <strong>${money(row.playstationRevenue)}</strong>
          <small>${t("playRevenue")}</small>
        </div>
      </div>
    `;
  }).join("");
}

function renderSourceBreakdown(summary) {
  const total = Math.max(summary.totalRevenue, 1);
  const playPercent = Math.round((summary.playstationRevenue / total) * 100);
  const coffeePercent = Math.round((summary.coffeeRevenue / total) * 100);

  return `
    <div class="source-row">
      <div><strong>${t("playstationHours")}</strong><small>${money(summary.playstationRevenue)}</small></div>
      <div class="source-bar"><span style="width: ${playPercent}%"></span></div>
      <strong>${playPercent}%</strong>
    </div>
    <div class="source-row coffee">
      <div><strong>${t("coffeeCorner")}</strong><small>${money(summary.coffeeRevenue)}</small></div>
      <div class="source-bar"><span style="width: ${coffeePercent}%"></span></div>
      <strong>${coffeePercent}%</strong>
    </div>
  `;
}

function renderTrend(rows) {
  const max = Math.max(1, ...rows.map((row) => row.totalRevenue));
  return rows.map((row) => {
    const width = Math.max(3, Math.round((row.totalRevenue / max) * 100));
    return `
      <div class="trend-row">
        <span>${escapeHtml(row.label)}</span>
        <div class="trend-bar"><span style="width: ${width}%"></span></div>
        <strong>${money(row.totalRevenue)}</strong>
        <small>PS ${money(row.playstationRevenue)} / ${t("cafe")} ${money(row.coffeeRevenue)}</small>
      </div>
    `;
  }).join("");
}

function renderSale() {
  document.querySelectorAll(".tab").forEach((button) => {
    button.classList.toggle("selected", button.dataset.saleType === state.saleType);
  });

  saleRoomFieldEl.classList.toggle("hidden", state.saleType !== "room");
  saleSessionEl.innerHTML = activeSessionOptions();
  saleProductsEl.innerHTML = state.products.filter((product) => product.inventory_scope === "coffee").map((product) => `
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

function renderRooms() {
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

  roomsEl.innerHTML = state.devices.map((device) => {
    const bill = device.activeSession;
    const status = device.status;
    const occupied = status === "occupied";
    const canStart = status === "available";
    const overLimit = occupied && getLiveLimitState(bill).isOverLimit;
    const visualState = bill?.isPaused ? "paused" : status;
    const cafeCount = bill?.cafeItems?.reduce((sum, item) => sum + item.quantity, 0) || 0;
    const liveSeconds = bill ? getLiveElapsedSeconds(bill) : 0;
    return `
      <article class="room room-${visualState} ${overLimit ? "room-overlimit" : ""}" data-session-id="${bill?.sessionId || ""}">
        <div class="room-head">
          <div>
            <strong class="station-name">${escapeHtml(device.name)}</strong>
            <small>${device.is_vip ? "VIP · " : ""}${escapeHtml(device.console_type || device.type)}</small>
          </div>
          <span class="console-badge">${escapeHtml(device.console_type || "PS")}</span>
        </div>

        <div class="station-display">
          <strong class="station-timer" data-live-timer>${occupied ? formatDuration(liveSeconds) : "--:--:--"}</strong>
          <span class="station-cost" data-live-cost>${occupied ? money(getLiveTotal(bill)) : statusLabel(status)}</span>
          ${occupied ? `<small data-live-session-meta>${bill.sessionType === "limit" ? formatLimit(bill) : t("openTime")} · ${bill.mode === "multi" ? t("multi") : t("single")}</small>` : `<small>${t("single")} ${money(device.hourly_single_rate)}/hr · ${t("multi")} ${money(device.hourly_multi_rate)}/hr</small>`}
        </div>
        ${occupied ? `<div class="mode-breakdown" data-live-mode-breakdown>${renderModeBreakdown(bill)}</div>` : ""}

        ${cafeCount ? `<span class="cafe-badge">☕ ×${cafeCount}</span>` : ""}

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
      </article>
    `;
  }).join("");
}

function updateLiveDashboard() {
  let activeRevenue = 0;

  for (const device of state.devices) {
    const bill = device.activeSession;
    if (!bill) continue;

    const liveTotal = getLiveTotal(bill);
    activeRevenue += liveTotal;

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
    ${isOwner() ? `<button class="station-action void-action" onclick="closeWithoutRevenue(${bill.sessionId})" title="${t("closeWithoutRevenue")}"><span>⊘</span>${t("closeWithoutRevenue")}</button>` : ""}
  `;
}

function renderModeBreakdown(bill) {
  const durations = getLiveModeDurations(bill);
  return `
    <span><small>${t("singleTime")}</small><strong>${formatDuration(durations.single)}</strong></span>
    <span><small>${t("multiTime")}</small><strong>${formatDuration(durations.multi)}</strong></span>
  `;
}

function renderTransferControl(bill) {
  const targets = state.devices.filter((device) => device.status === "available" && device.id !== bill.deviceId);
  if (targets.length === 0) {
    return `<div class="transfer-row"><span>${t("noTransferStations")}</span></div>`;
  }

  return `
    <div class="transfer-row">
      <select id="transfer-${bill.sessionId}" aria-label="Transfer target">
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
    if (product.inventory_scope !== state.inventoryScope) return false;
    if (!query) return true;
    return [product.name, product.category_name, product.sku]
      .some((value) => String(value || "").toLocaleLowerCase().includes(query));
  });
  document.querySelectorAll("[data-inventory-scope]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.inventoryScope === state.inventoryScope);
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
      ${isOwner() ? `<button title="Remove category" onclick="removeCategory(${category.id})">x</button>` : ""}
    </span>
  `).join("");
}

function renderLedger() {
  ledgerEl.innerHTML = state.ledger.length === 0
    ? `<p>${t("noMovements")}</p>`
    : state.ledger.map((movement) => `
      <div class="ledger-row ${movement.quantity < 0 ? "out" : "in"}">
        <div>
          <strong>${escapeHtml(movement.product_name)}</strong>
          <small>
            ${escapeHtml(movement.reason)}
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
  document.getElementById("startDeviceId").value = deviceId;
  document.getElementById("startTitle").textContent = `${t("startSession")} ${device?.name || ""}`.trim();
  document.getElementById("sessionNotes").value = "";
  sessionTypeEl.value = sessionType;
  sessionModeEl.value = "single";
  durationMinutesEl.value = 120;
  updateStartDialogPreview();
  startDialog.showModal();
};

window.openCafeForSession = function openCafeForSession(sessionId) {
  state.activePage = "cafe";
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
  document.getElementById("roomSingleRate").value = device ? minorToInput(device.hourly_single_rate) : "";
  document.getElementById("roomMultiRate").value = device ? minorToInput(device.hourly_multi_rate) : "";
  roomDialog.showModal();
};

async function saveRoom() {
  const roomId = document.getElementById("roomId").value;
  const payload = {
    name: document.getElementById("roomName").value,
    consoleType: document.getElementById("roomConsoleType").value,
    isVip: document.getElementById("roomIsVip").checked,
    allowTotalOverride: document.getElementById("roomAllowTotalOverride").checked,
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
  document.getElementById("productStock").value = 0;
  document.getElementById("productLowStockThreshold").value = product?.low_stock_threshold ?? 5;
  document.getElementById("productInventoryScope").value = product?.inventory_scope || state.inventoryScope;
  document.getElementById("productStockField").classList.toggle("hidden", Boolean(product));
  renderProductCategoryOptions(product?.category_id || "");
  productDialog.showModal();
};

window.addToSaleCart = function addToSaleCart(productId) {
  changeSaleQuantity(productId, 1);
};

window.changeSaleQuantity = function changeSaleQuantity(productId, delta) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;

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
  if (state.saleCart.length === 0) return;
  const payload = {
    saleType: state.saleType,
    paymentMethod: "cash",
    items: state.saleCart
  };

  if (state.saleType === "room") {
    const sessionId = Number(saleSessionEl.value);
    if (!sessionId) {
      connectionEl.textContent = t("selectActiveStation");
      return;
    }
    payload.sessionId = sessionId;
  }

  await api.post("/api/sales", payload);
  state.saleCart = [];
  await loadAll();
}

async function saveProduct() {
  const productId = document.getElementById("productId").value;
  const payload = {
    name: document.getElementById("productName").value,
    categoryId: document.getElementById("productCategory").value || null,
    costPrice: inputToMinor(document.getElementById("productCostPrice").value),
    sellingPrice: inputToMinor(document.getElementById("productSellingPrice").value),
    sku: document.getElementById("productSku").value || null,
    lowStockThreshold: Number(document.getElementById("productLowStockThreshold").value) || 0,
    inventoryScope: document.getElementById("productInventoryScope").value
  };

  if (productId) {
    await api.patch(`/api/products/${productId}`, payload);
  } else {
    await api.post("/api/products", {
      ...payload,
      stockCount: Number(document.getElementById("productStock").value) || 0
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
  totalInput.min = "0.0";
  totalInput.disabled = !bill.allowTotalOverride;
  document.getElementById("closeOverrideHelp").textContent = bill.allowTotalOverride
    ? t("overrideEnabledHelp")
    : t("overrideDisabledHelp");
  closeDialog.showModal();
};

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
  totalInput.value = minorToInput(Math.max(0, baseTotal - playDiscount - cafeDiscount));
}

function percentageAmount(subtotal, percentage) {
  return Math.round((subtotal * Math.max(0, Math.min(100, Number(percentage) || 0))) / 100);
}

window.closeWithoutRevenue = async function closeWithoutRevenue(sessionId) {
  if (!window.confirm(t("closeWithoutRevenueConfirm"))) return;
  await api.post(`/api/sessions/${sessionId}/close`, { excludeRevenue: true });
  await loadAll();
};

window.switchSessionMode = async function switchSessionMode(sessionId, mode) {
  await api.post(`/api/sessions/${sessionId}/mode`, { mode });
  await loadAll();
};

function getActiveBill(sessionId) {
  return state.devices.find((device) => device.activeSession?.sessionId === sessionId)?.activeSession || null;
}

window.pauseSession = async function pauseSession(sessionId) {
  await api.post(`/api/sessions/${sessionId}/pause`, {});
  await loadAll();
};

window.resumeSession = async function resumeSession(sessionId) {
  await api.post(`/api/sessions/${sessionId}/resume`, {});
  await loadAll();
};

window.transferSession = async function transferSession(sessionId) {
  const targetDeviceId = Number(document.getElementById(`transfer-${sessionId}`).value);
  await api.post(`/api/sessions/${sessionId}/transfer`, { targetDeviceId });
  await loadAll();
};

window.setDeviceStatus = async function setDeviceStatus(deviceId, status) {
  await api.patch(`/api/devices/${deviceId}/status`, { status });
  await loadAll();
};

window.removeRoom = async function removeRoom(deviceId) {
  await api.delete(`/api/devices/${deviceId}`);
  await loadAll();
};

window.addItem = async function addItem(sessionId, productId) {
  await api.post("/api/orders", {
    sessionId,
    items: [{ productId, quantity: 1 }]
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

function formatLimit(bill, limit = getLiveLimitState(bill)) {
  if (bill.sessionType !== "limit") return t("noLimit");
  if (limit.isOverLimit) return `${Math.abs(limit.remainingMinutes)} ${t("minOver")}`;
  return `${Math.max(0, limit.remainingMinutes)} ${t("minLeft")}`;
}

function checkLimitAlarms() {
  for (const device of state.devices) {
    const bill = device.activeSession;
    if (!bill || bill.sessionType !== "limit") continue;
    const limit = getLiveLimitState(bill);
    if (limit.isOverLimit && !alarmedSessions.has(bill.sessionId)) {
      alarmedSessions.add(bill.sessionId);
      connectionEl.textContent = `${device.name} ${t("activeSessionLimit")}`;
    }
    if (!limit.isOverLimit) alarmedSessions.delete(bill.sessionId);
  }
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

function scheduleOverflowLimits() {
  window.requestAnimationFrame(applyOverflowLimits);
}

function applyOverflowLimits() {
  document.querySelectorAll("[data-overflow-list]").forEach((container) => {
    const items = [...container.children].filter((item) => !item.classList.contains("hidden"));
    container.classList.remove("list-overflow-scroll");
    container.style.removeProperty("--list-overflow-height");
    if (items.length <= 7) return;

    container.classList.add("list-overflow-scroll");
    const first = items[0];
    const seventh = items[6];
    const visibleHeight = seventh.offsetTop + seventh.offsetHeight - first.offsetTop;
    container.style.setProperty("--list-overflow-height", `${Math.max(visibleHeight, 120)}px`);
  });
}

initializeAuthentication();
