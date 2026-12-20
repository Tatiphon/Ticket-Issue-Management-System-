const TCC_LOGO_BASE64 = "LOGO The Thai chamber of commerce_2.png";
function applyTccLogo(img) {
  if (img && typeof TCC_LOGO_BASE64 !== 'undefined' && TCC_LOGO_BASE64) {
    img.src = TCC_LOGO_BASE64;
  }
}
(function() {
  function initAllLogos() {
    const fav = document.getElementById("tccFavicon");
    if (fav) fav.href = TCC_LOGO_BASE64;
    document.querySelectorAll(".tcc-logo-img").forEach(applyTccLogo);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAllLogos);
  } else {
    initAllLogos();
  }
})();

tailwind.config = {
  theme: {
    extend: {
      colors: {
        tcc: {
          50: '#f0f7fc',
          100: '#e0eff9',
          200: '#b9dff3',
          300: '#7cc4eb',
          400: '#38a5df',
          500: '#0f88cd',
          600: '#005ba6', /* TCC Official Royal Blue */
          700: '#004c8c',
          800: '#003f75',
          900: '#003562',
          950: '#002140',
        },
        gold: {
          50: '#fdfbf2',
          100: '#faf5de',
          200: '#f5e9b8',
          300: '#edd688',
          400: '#e2bc55',
          500: '#c59218', /* TCC Crest Gold */
          600: '#af7912',
          700: '#8c5911',
          800: '#734614',
          900: '#613a16',
        }
      }
    }
  }
}

const STORAGE_KEY_URL = "it_asset_webapp_url";
const STORAGE_KEY_DEMO_MODE = "it_asset_demo_mode";
const STORAGE_KEY_USER = "it_asset_logged_user";
const STORAGE_KEY_AUTH_TOKEN = "it_asset_auth_token";
const STORAGE_KEY_ROLES = "it_asset_custom_user_roles";
const STORAGE_KEY_INTERNAL_SYSTEMS = "it_asset_internal_systems";
const STORAGE_KEY_TICKET_CATEGORIES = "it_asset_ticket_categories";
const STORAGE_KEY_DRIVE_FOLDER = "it_asset_drive_folder_id";
const STORAGE_KEY_ATTACHMENTS = "it_asset_attachments_cache";
// Step 4: Both PROD and UAT connect to the same shared Supabase database via /api/db
const DB_API_ENDPOINT = "/api/db";
// Step 5: Keep Google Apps Script Web App URL for Google Drive attachment uploads & GAS email fallback
const GAS_ONLY_ACTIONS = new Set(["uploadFileToDrive", "sendEmailNotification", "checkEmailSetup"]);
const PROD_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbxEj-79eHal39qVlnENM2GxRTn5C1TVXYjE8IxehEKXokpOHh5VtfHCbuc7_PSr4xO0/exec";
const UAT_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbzfqBPSr-st5YVxHdl0yKgVmWz6xVPoHkS2d3IbzCKiEY6LXJMIC9h_D1Cp_3BdIUUd0Q/exec";
const IS_UAT_ENV = /(^|[.-])uat([.-]|$)/i.test(window.location.hostname) || ["localhost", "127.0.0.1"].includes(window.location.hostname);
const DEFAULT_WEB_APP_URL = IS_UAT_ENV ? UAT_WEB_APP_URL : PROD_WEB_APP_URL;

let storedUrl = localStorage.getItem(STORAGE_KEY_URL);
if (!storedUrl || storedUrl.includes("AKfycbxypntn") || storedUrl.includes("AKfycbEj-") || storedUrl === "DEMO" || (!IS_UAT_ENV && storedUrl === UAT_WEB_APP_URL)) {
  storedUrl = DEFAULT_WEB_APP_URL;
  localStorage.setItem(STORAGE_KEY_URL, DEFAULT_WEB_APP_URL);
}
const initialUrl = storedUrl || DEFAULT_WEB_APP_URL;
const initialDemoMode = localStorage.getItem(STORAGE_KEY_DEMO_MODE) === "true";

/* BUILT-IN ACCOUNT METADATA (passwords are verified server-side via /api/db) */
const BUILTIN_ROLES = [
  { email: "itsupport@thaichamber.or.th", role: "superadmin", first_name: "IT Support", last_name: "(TCC)", name: "IT Support (TCC)", dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", status: "active", remark: "อีเมลกลางฝ่ายไอที (ผู้ส่งระบบแจ้งเตือน)" },
  { email: "tatiphon.hi@thaichamber.or.th", role: "superadmin", first_name: "Tatiphon", last_name: "(Super Admin)", name: "Tatiphon (Super Admin)", dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", status: "active", remark: "ผู้ดูแลระบบหลัก หอการค้าไทย" },
  { email: "tatitop07@gmail.com", role: "superadmin", first_name: "Tatitop", last_name: "(Super Admin)", name: "Tatitop (Super Admin)", dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", status: "active", remark: "ผู้ดูแลระบบสำรอง (งดใช้ส่ง/รับอีเมล)" }
];

const INITIAL_DEMO_ROLES = [
  { email: "wattanachai.mi@thaichamber.or.th", role: "admin", first_name: "Wattanachai", last_name: "(Admin)", name: "Wattanachai (Admin)", dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", status: "active", remark: "เจ้าหน้าที่ฝ่ายไอที" },
  { email: "supakon.su@thaichamber.or.th", role: "admin", first_name: "Supakon", last_name: "(Admin)", name: "Supakon (Admin)", dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", status: "active", remark: "เจ้าหน้าที่ฝ่ายไอที" },
  { email: "somchai.user@thaichamber.or.th", role: "user", first_name: "สมชาย", last_name: "ใจดี", name: "สมชาย ใจดี", dept: "ฝ่ายการเงินและการบัญชี", status: "active", remark: "พนักงานทั่วไป" }
];

const INITIAL_DEMO_CATEGORIES = [
  "Laptop", "Monitor", "Projector", "Adapter", "Audio", "Tablet", "Accessory", "Other"
];

const INITIAL_DEMO_TICKET_CATEGORIES = [
  "ฮาร์ดแวร์ / เครื่องคอมพิวเตอร์ / จอภาพ",
  "ซอฟต์แวร์ / MS Office / โปรแกรมทั่วไป",
  "ระบบเครือข่าย / อินเทอร์เน็ต / Wi-Fi / VPN",
  "อีเมลองค์กร / บัญชีผู้ใช้งาน / รหัสผ่าน",
  "เครื่องพิมพ์ / สแกนเนอร์",
  "ระบบสารสนเทศภายใน / เว็บไซต์",
  "งานบริการไอทีอื่นๆ"
];

const INITIAL_DEMO_INTERNAL_SYSTEMS = [
  "เว็บไซต์หลักหอการค้าไทย (thaichamber.org)",
  "ระบบสมาชิกหอการค้าไทย (TCC Member Portal)",
  "ระบบสารบรรณอิเล็กทรอนิกส์ (e-Document / e-Office)",
  "ระบบทรัพยากรบุคคล / ลางานออนไลน์ (HRIS / ESS)",
  "ระบบบัญชีการเงินและงบประมาณ (ERP / SAP)",
  "ระบบออกหนังสือรับรองถิ่นกำเนิดสินค้า (CO Online)",
  "ระบบจองห้องประชุมและยานพาหนะ",
  "ระบบอินทราเน็ตภายใน (TCC Intranet)",
  "ระบบอื่นๆ (ระบุในรายละเอียด)"
];

function loadSavedInternalSystems() {
  const saved = localStorage.getItem(STORAGE_KEY_INTERNAL_SYSTEMS);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {}
  }
  return [...INITIAL_DEMO_INTERNAL_SYSTEMS];
}

function loadSavedTicketCategories() {
  const saved = localStorage.getItem(STORAGE_KEY_TICKET_CATEGORIES);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {}
  }
  return [...INITIAL_DEMO_TICKET_CATEGORIES];
}

function saveTicketCategoriesToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY_TICKET_CATEGORIES, JSON.stringify(state.ticketCategories || []));
  } catch (e) {}
}

const INITIAL_DEMO_DEPTS = [
  "ฝ่ายเทคโนโลยีสารสนเทศ (IT)",
  "สำนักเลขาธิการและประสานงาน",
  "ฝ่ายสมาชิกสัมพันธ์และการบริการ",
  "ฝ่ายส่งเสริมการค้าและเศรษฐกิจระหว่างประเทศ",
  "ฝ่ายพัฒนาธุรกิจและนวัตกรรม",
  "ฝ่ายประชาสัมพันธ์และสื่อสารองค์กร",
  "ฝ่ายการเงินและการบัญชี",
  "ฝ่ายทรัพยากรบุคคล (HR)"
];

const INITIAL_DEMO_ITEMS = [
  { item_id: "IT-001", item_name: "Dell Latitude 5430 (i7/16GB)", category: "Laptop", serial_number: "DL-5430-891", status: "Available" },
  { item_id: "IT-002", item_name: "MacBook Air M2 (16GB/512GB)", category: "Laptop", serial_number: "MBA-M2-044", status: "Borrowed" },
  { item_id: "IT-003", item_name: "Epson EB-X06 Projector 3600lm", category: "Projector", serial_number: "EP-X06-203", status: "Available" },
  { item_id: "IT-004", item_name: "Dell UltraSharp 27-inch 4K", category: "Monitor", serial_number: "DELL-U27-91", status: "Available" },
  { item_id: "IT-005", item_name: "Rode Wireless GO II Dual Mic", category: "Audio", serial_number: "RODE-WGO-88", status: "Borrowed" },
  { item_id: "IT-006", item_name: "USB-C Multiport Hub 8-in-1", category: "Adapter", serial_number: "HUB-8IN1-12", status: "Available" }
];

function getInitialDemoBorrows() {
  return [
    { trans_id: "ITB-2026-10-23-0001", item_id: "IT-002", borrower_name: "กิตติศักดิ์ พัฒนพงศ์", borrower_dept: "ฝ่ายประชาสัมพันธ์และสื่อสารองค์กร", borrower_contact: "kittisak@thaichamber.or.th", borrow_date: getOffsetDate(-6), expected_return: getOffsetDate(-2) },
    { trans_id: "ITB-2026-10-28-0002", item_id: "IT-005", borrower_name: "สุวิมล แสงทอง", borrower_dept: "ฝ่ายสมาชิกสัมพันธ์และการบริการ", borrower_contact: "suwimon@thaichamber.or.th", borrow_date: getOffsetDate(-1), expected_return: getOffsetDate(4) }
  ];
}

function getInitialDemoLogs() {
  const borrows = getInitialDemoBorrows();
  return [
    { trans_id: borrows[0].trans_id, timestamp: borrows[0].borrow_date + " 09:30", item_id: borrows[0].item_id, borrower_name: borrows[0].borrower_name, borrower_dept: borrows[0].borrower_dept, borrower_contact: borrows[0].borrower_contact, borrow_date: borrows[0].borrow_date, expected_return: borrows[0].expected_return, actual_return: "", trans_status: "Borrowed", notes: "นำเสนอแผนงานประจำปี" },
    { trans_id: borrows[1].trans_id, timestamp: borrows[1].borrow_date + " 14:15", item_id: borrows[1].item_id, borrower_name: borrows[1].borrower_name, borrower_dept: borrows[1].borrower_dept, borrower_contact: borrows[1].borrower_contact, borrow_date: borrows[1].borrow_date, expected_return: borrows[1].expected_return, actual_return: "", trans_status: "Borrowed", notes: "บันทึกเสียงสัมมนาผู้ประกอบการ" },
    { trans_id: "ITB-2026-10-15-0003", timestamp: getOffsetDate(-14) + " 10:00", item_id: "IT-001", borrower_name: "วิชัย สมบูรณ์", borrower_dept: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)", borrower_contact: "wichai@thaichamber.or.th", borrow_date: getOffsetDate(-14), expected_return: getOffsetDate(-10), actual_return: getOffsetDate(-10) + " 16:30", trans_status: "Returned", notes: "คืน: สภาพสมบูรณ์พร้อมสายชาร์จ" },
    { trans_id: "ITB-2026-09-24-0004", timestamp: getOffsetDate(-35) + " 13:20", item_id: "IT-003", borrower_name: "ดนัย ภักดี", borrower_dept: "ฝ่ายส่งเสริมการค้าและเศรษฐกิจระหว่างประเทศ", borrower_contact: "danai@thaichamber.or.th", borrow_date: getOffsetDate(-35), expected_return: getOffsetDate(-32), actual_return: getOffsetDate(-32) + " 17:00", trans_status: "Returned", notes: "คืน: อุปกรณ์ทำงานปกติ" }
  ];
}

const INITIAL_DEMO_TICKETS = [
  {
    ticket_id: "ITC-2026-10-25-0001",
    title: "หน้าจอโน้ตบุ๊กกระพริบดับบางจังหวะ",
    category: "ฮาร์ดแวร์ / เครื่องคอมพิวเตอร์ / จอภาพ",
    priority: "High",
    status: "In Progress",
    reporter_name: "สมชาย ใจดี",
    reporter_dept: "ฝ่ายการเงินและการบัญชี",
    reporter_contact: "somchai.user@thaichamber.or.th",
    description: "เวลาขยับบานพับหน้าจอ ภาพจะกระพริบเป็นเส้นแล้วดับเป็นช่วงๆ",
    created_at: getLocalTimestamp(-3),
    sla_target: getLocalTimestamp(1),
    assigned_agent: "wattanachai.mi@thaichamber.or.th",
    resolved_at: "",
    csat_score: 0,
    csat_feedback: "",
    attachment_name: "error_screen.png",
    comments: [
      { sender: "สมชาย ใจดี", message: "แจ้งเปิดเคสครับ", time: getLocalTimestamp(-3), is_internal: false },
      { sender: "Wattanachai (Admin)", message: "รับเรื่องแล้วครับ กำลังเตรียมสายแพรจอเปลี่ยนให้ครับ", time: getLocalTimestamp(-2), is_internal: false }
    ]
  },
  {
    ticket_id: "ITC-2026-10-27-0002",
    title: "ไม่สามารถเชื่อมต่อสัญญาณ Wi-Fi หอการค้าไทยได้",
    category: "ระบบเครือข่าย / อินเทอร์เน็ต / Wi-Fi / VPN",
    priority: "Critical",
    status: "Open",
    reporter_name: "สุวิมล แสงทอง",
    reporter_dept: "ฝ่ายสมาชิกสัมพันธ์และการบริการ",
    reporter_contact: "suwimon@thaichamber.or.th",
    description: "แจ้งเตือน 'Can't connect to this network' ทุกครั้งที่เชื่อมต่อ",
    created_at: getLocalTimestamp(-1),
    sla_target: getLocalTimestamp(1),
    assigned_agent: "supakon.su@thaichamber.or.th",
    resolved_at: "",
    csat_score: 0,
    csat_feedback: "",
    attachment_name: "",
    comments: [
      { sender: "สุวิมล แสงทอง", message: "รบกวนช่วยตรวจสอบหน่อยค่ะ จำเป็นต้องใช้งานด่วน", time: getLocalTimestamp(-1), is_internal: false }
    ]
  },
  {
    ticket_id: "ITC-2026-10-03-0003",
    title: "ขอลงโปรแกรม Microsoft 365 และตั้งค่า Outlook",
    category: "ซอฟต์แวร์ / MS Office / โปรแกรมทั่วไป",
    priority: "Medium",
    status: "Resolved",
    reporter_name: "กิตติศักดิ์ พัฒนพงศ์",
    reporter_dept: "ฝ่ายประชาสัมพันธ์และสื่อสารองค์กร",
    reporter_contact: "kittisak@thaichamber.or.th",
    description: "ติดตั้ง MS 365 สำหรับเครื่องที่เพิ่งเบิกใหม่",
    created_at: getLocalTimestamp(-26),
    sla_target: getLocalTimestamp(-2),
    assigned_agent: "wattanachai.mi@thaichamber.or.th",
    resolved_at: getLocalTimestamp(-4),
    csat_score: 5,
    csat_feedback: "เจ้าหน้าที่บริการรวดเร็วมากครับ ขอบคุณครับ",
    attachment_name: "",
    comments: [
      { sender: "Wattanachai (Admin)", message: "รีโมตลงโปรแกรมและตั้งค่าเมลเรียบร้อยแล้วครับ", time: getLocalTimestamp(-4), is_internal: false }
    ]
  },
  {
    ticket_id: "ITC-2026-10-28-0004",
    title: "ไม่สามารถอนุมัติเอกสารในระบบ e-Document ได้ (ขึ้น Error 500)",
    category: "ระบบสารสนเทศภายใน / เว็บไซต์",
    system_name: "ระบบสารบรรณอิเล็กทรอนิกส์ (e-Document / e-Office)",
    priority: "Low",
    status: "Resolved",
    reporter_name: "สมชาย ใจดี",
    reporter_dept: "ฝ่ายการเงินและการบัญชี",
    reporter_contact: "somchai.user@thaichamber.or.th",
    description: "กดปุ่มลงนามอนุมัติแล้วระบบค้างและแจ้ง Error 500",
    created_at: getLocalTimestamp(-12),
    sla_target: getLocalTimestamp(36),
    assigned_agent: "supakon.su@thaichamber.or.th",
    resolved_at: getLocalTimestamp(-6),
    csat_score: 5,
    csat_feedback: "แก้ไขได้ตรงจุด ขอบคุณมากครับ",
    attachment_name: "",
    comments: [
      { sender: "Supakon (Admin)", message: "ทำการ Clear Cache Session และรีสตาร์ทบริการเรียบร้อยแล้วครับ", time: getLocalTimestamp(-6), is_internal: false }
    ]
  }
];

const INITIAL_DEMO_KB = [
  {
    kb_id: "KB-001",
    category: "ระบบเครือข่าย / อินเทอร์เน็ต / Wi-Fi / VPN",
    title: "วิธีเชื่อมต่อ VPN หอการค้าไทยจากภายนอกสำนักงาน",
    content: "1. เปิดโปรแกรม FortiClient VPN\n2. ใส่ Remote Gateway: vpn.thaichamber.or.th\n3. ใส่ Username และ Password อีเมลองค์กร\n4. รอระบบยืนยันตัวตน OTP ทางโทรศัพท์"
  },
  {
    kb_id: "KB-002",
    category: "อีเมลองค์กร / บัญชีผู้ใช้งาน / รหัสผ่าน",
    title: "ขั้นตอนการเปลี่ยนรหัสผ่านอีเมล @thaichamber.or.th",
    content: "1. เข้าสู่ระบบ https://myaccount.google.com\n2. ไปที่เมนู Security (ความปลอดภัย)\n3. เลือก Password (รหัสผ่าน)\n4. กำหนดรหัสผ่านใหม่ความยาวอย่างน้อย 8 ตัวอักษรที่มีอักขระพิเศษ"
  },
  {
    kb_id: "KB-003",
    category: "ฮาร์ดแวร์ / เครื่องคอมพิวเตอร์ / จอภาพ",
    title: "วิธีแก้ปัญหาเครื่องปริ้นเตอร์ไม่ออกหรือเอกสารค้างคิว (Spooler)",
    content: "1. กดปุ่ม Windows + R พิมพ์ services.msc\n2. หาบริการ Print Spooler แล้วคลิกขวา Restart\n3. สั่งพิมพ์งานใหม่อีกครั้ง"
  }
];

function mergeWithBuiltinRoles(customList) {
  const merged = [...BUILTIN_ROLES.map(r => normalizeUserRole({ ...r }))];
  if (Array.isArray(customList)) {
    customList.forEach(custom => {
      if (!custom || !custom.email) return;
      const normCustom = normalizeUserRole(custom);
      const idx = merged.findIndex(m => safeLower(m.email) === safeLower(normCustom.email));
      if (idx !== -1) {
        const isPrimary = merged[idx].email === "itsupport@thaichamber.or.th" || merged[idx].email === "tatitop07@gmail.com" || merged[idx].email === "tatiphon.hi@thaichamber.or.th";
        merged[idx] = normalizeUserRole({
          ...merged[idx],
          ...normCustom,
          role: isPrimary ? "superadmin" : (normCustom.role || merged[idx].role),
          hasPassword: Boolean(normCustom.hasPassword || normCustom.password || merged[idx].hasPassword),
          status: normCustom.status || merged[idx].status || "active"
        });
      } else {
        merged.push(normCustom);
      }
    });
  }
  return merged;
}

function loadSavedUserRoles() {
  const saved = localStorage.getItem(STORAGE_KEY_ROLES);
  if (saved) {
    try { return mergeWithBuiltinRoles(JSON.parse(saved)); } catch (e) {}
  }
  return mergeWithBuiltinRoles(INITIAL_DEMO_ROLES);
}

const STORAGE_KEY_EMAIL_LOGS = "it_asset_email_notification_logs";
const STORAGE_KEY_EMAIL_ENABLED = "it_asset_email_notify_enabled";
const STORAGE_KEY_EMAIL_CONFIG = "it_asset_email_config";
const STORAGE_KEY_EMAIL_TEMPLATES = "it_asset_email_templates";
const SESSION_KEY_SMTP_PASS = "it_asset_session_smtp_pass";
const STORAGE_KEY_SMTP_PASS = "it_asset_saved_smtp_pass";
const STORAGE_KEY_KB_ENABLED = "it_asset_kb_enabled";
const STORAGE_KEY_KB_DISABLED_IDS = "it_asset_kb_disabled_ids";

const PRIMARY_SENDER_EMAIL = "itsupport@thaichamber.or.th";
const BLOCKED_NOTIFICATION_EMAILS = ["tatitop07@gmail.com"];

const state = {
  webAppUrl: initialUrl,
  useDemoMode: initialDemoMode,
  isLive: !initialDemoMode,
  isInitialLoading: !initialDemoMode,
  items: initialDemoMode ? JSON.parse(JSON.stringify(INITIAL_DEMO_ITEMS)) : [],
  activeBorrows: initialDemoMode ? getInitialDemoBorrows() : [],
  allLogs: initialDemoMode ? getInitialDemoLogs() : [],
  tickets: initialDemoMode ? JSON.parse(JSON.stringify(INITIAL_DEMO_TICKETS)) : [],
  knowledgeBase: initialDemoMode ? JSON.parse(JSON.stringify(INITIAL_DEMO_KB)) : [],
  categories: initialDemoMode ? [...INITIAL_DEMO_CATEGORIES] : [],
  ticketCategories: initialDemoMode ? loadSavedTicketCategories() : [],
  internalSystems: initialDemoMode ? loadSavedInternalSystems() : [],
  departments: initialDemoMode ? [...INITIAL_DEMO_DEPTS] : [],
  driveFolderId: localStorage.getItem(STORAGE_KEY_DRIVE_FOLDER) || "",
  selectedBorrowItems: [],
  selectedReturnTransIds: [],
  selectedQuickAvailCat: "ทั้งหมด",
  currentTicketViewMode: 'kanban',
  activeDetailTicketId: null,
  tempSelectedRating: 5,
  currentAttachmentBase64: "",
  currentAttachmentName: "",
  currentAttachmentMime: "",
  currentAttachments: [],
  replyAttachments: [],
  currentKbAttachmentBase64: "",
  currentKbAttachmentName: "",
  currentKbAttachmentMime: "",
  draftItemImageAdd: { name: "", base64: "", mime: "" },
  draftItemImageEdit: { name: "", base64: "", mime: "", cleared: false },
  activePreviewAttachment: null,
  isRefreshing: false,
  autoReloadTimer: null,
  currentUser: null,
  userRoles: initialDemoMode ? loadSavedUserRoles() : mergeWithBuiltinRoles([]),
  kbEnabled: localStorage.getItem(STORAGE_KEY_KB_ENABLED) !== "false",
  emailNotifyEnabled: localStorage.getItem(STORAGE_KEY_EMAIL_ENABLED) !== "false",
  emailConfig: {},
  emailTemplates: {},
  selectedEmailTemplateEvent: "BORROW_CREATED",
  emailLogs: []
};

const PASSWORD_EYE_SVG = `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`;
const PASSWORD_EYE_OFF_SVG = `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"/></svg>`;

const ALL_TAB_IDS = [
  "borrowTab", "ticketCreateTab", "myDashboardTab", "myBorrowsTab", "myTicketsTab", "kbTab",
  "dashboardTab", "ticketAdminTab", "helpdeskReportTab", "returnTab", "inventoryTab", "historyTab", "rolesTab", "emailSettingsTab"
];

const TAB_ALIASES = {
  "borrow": "borrowTab",
  "borrows": "borrowTab",
  "ticket": "ticketCreateTab",
  "tickets": "ticketCreateTab",
  "newticket": "ticketCreateTab",
  "myborrows": "myBorrowsTab",
  "my-borrows": "myBorrowsTab",
  "mydashboard": "myDashboardTab",
  "my-dashboard": "myDashboardTab",
  "mystats": "myDashboardTab",
  "mytickets": "myTicketsTab",
  "my-tickets": "myTicketsTab",
  "kb": "kbTab",
  "faq": "kbTab",
  "dashboard": "dashboardTab",
  "stats": "dashboardTab",
  "ticketadmin": "ticketAdminTab",
  "ticket-admin": "ticketAdminTab",
  "ticketsadmin": "ticketAdminTab",
  "helpdeskreport": "helpdeskReportTab",
  "helpdesk-report": "helpdeskReportTab",
  "ticketreport": "helpdeskReportTab",
  "report": "helpdeskReportTab",
  "return": "returnTab",
  "returns": "returnTab",
  "inventory": "inventoryTab",
  "items": "inventoryTab",
  "history": "historyTab",
  "roles": "rolesTab",
  "users": "rolesTab",
  "usermanagement": "rolesTab",
  "emailsettings": "emailSettingsTab",
  "email": "emailSettingsTab",
  "emailtemplates": "emailSettingsTab"
};

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
