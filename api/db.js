// Vercel Serverless Function: /api/db
// Connects both PROD and UAT environments to the same shared Supabase PostgreSQL database.
// Zero external dependencies (uses Node.js built-in fetch and crypto).

const {
  getAuthSecret,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  applyCorsHeaders
} = require("./_auth");

const TABLES = {
  items: process.env.SUPABASE_TABLE_ITEMS || "items",
  logs: process.env.SUPABASE_TABLE_LOGS || "logs",
  categories: process.env.SUPABASE_TABLE_CATEGORIES || "categories",
  departments: process.env.SUPABASE_TABLE_DEPARTMENTS || "departments",
  user_roles: process.env.SUPABASE_TABLE_USER_ROLES || "user_roles",
  ticket_categories: process.env.SUPABASE_TABLE_TICKET_CATEGORIES || "ticket_categories",
  internal_systems: process.env.SUPABASE_TABLE_INTERNAL_SYSTEMS || "internal_systems",
  tickets: process.env.SUPABASE_TABLE_TICKETS || "tickets",
  knowledge_base: process.env.SUPABASE_TABLE_KNOWLEDGE_BASE || "knowledge_base",
  email_settings: process.env.SUPABASE_TABLE_EMAIL_SETTINGS || "email_settings"
};

function getSupabaseConfig() {
  const envKeys = Object.keys(process.env || {});
  const matchedEnvKeys = envKeys.filter((k) => /supabase/i.test(k));

  let url = String(
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.REACT_APP_SUPABASE_URL ||
    ""
  ).trim().replace(/\/+$/, "");

  if (!url) {
    for (const k of matchedEnvKeys) {
      const val = String(process.env[k] || "").trim();
      if (/^https:\/\/[a-z0-9-]+\.supabase\.co/i.test(val)) {
        url = val.replace(/\/+$/, "");
        break;
      }
    }
  }

  let key = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!key) {
    for (const k of matchedEnvKeys) {
      const val = String(process.env[k] || "").trim();
      if (!/^https?:\/\//i.test(val) && val.length > 20) {
        key = val;
        break;
      }
    }
  }

  return {
    url,
    key,
    hasUrl: Boolean(url),
    hasKey: Boolean(key),
    vercelEnv: process.env.VERCEL_ENV || "unknown",
    gitBranch: process.env.VERCEL_GIT_COMMIT_REF || "unknown",
    detectedSupabaseEnvNames: matchedEnvKeys
  };
}

function getBangkokDateParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return {
    yyyy: map.year,
    mm: map.month,
    dd: map.day,
    hh: hour,
    min: map.minute,
    ss: map.second,
    ymd: `${map.year}-${map.month}-${map.day}`,
    ymdhms: `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}`,
    dmyhms: `${map.day}/${map.month}/${map.year}, ${hour}:${map.minute}:${map.second}`
  };
}

function safeJsonParse(val, fallback) {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(String(val));
  } catch (_) {
    return fallback;
  }
}

function sanitizeDrivePair(urlVal, fileIdVal) {
  let cleanUrl = String(urlVal || "").trim();
  let cleanId = String(fileIdVal || "").trim();
  if (cleanId.startsWith("DRV_")) cleanId = "";
  if (cleanUrl.includes("/file/d/DRV_")) cleanUrl = "";
  if (/^data:/i.test(cleanUrl)) cleanUrl = "";
  return { url: cleanUrl, fileId: cleanId };
}

function stripInlineDataImages(rawText) {
  const s = String(rawText || "");
  if (!s || !/data:/i.test(s)) return s;
  return s
    .replace(/<img\b[^>]*\bsrc\s*=\s*(["'])\s*data:[^"']*\1[^>]*>/gi, "")
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "");
}

function splitName(fullName, firstName, lastName) {
  const fn = String(firstName || "").trim();
  const ln = String(lastName || "").trim();
  if (fn || ln) {
    return { first_name: fn, last_name: ln, name: [fn, ln].filter(Boolean).join(" ").trim() };
  }
  const raw = String(fullName || "").trim();
  if (!raw) return { first_name: "", last_name: "", name: "" };
  const parts = raw.split(/\s+/);
  if (parts.length === 1) return { first_name: parts[0], last_name: "", name: parts[0] };
  return { first_name: parts[0], last_name: parts.slice(1).join(" "), name: raw };
}

function stripDepartmentPrefix(dept) {
  return String(dept || "")
    .trim()
    .replace(/^\d+\s*[.)-]\s*/, "")
    .trim();
}

async function sbFetch(cfg, path, options = {}) {
  const method = options.method || "GET";
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch (_) { data = text; }
  }
  if (!res.ok) {
    const msg = (data && (data.message || data.error || data.hint)) || `Supabase HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data && data.code;
    err.details = data;
    throw err;
  }
  return { data, headers: res.headers };
}

async function sbFetchAll(cfg, table, queryParams = "select=*") {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const { data } = await sbFetch(cfg, `${table}?${queryParams}`, {
      method: "GET",
      headers: {
        Range: `${offset}-${offset + pageSize - 1}`,
        "Range-Unit": "items"
      }
    });
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function sbFetchTableSafe(cfg, table, orderedQuery, fallbackQuery = "select=*") {
  try {
    return await sbFetchAll(cfg, table, orderedQuery);
  } catch (err) {
    if (err.code === "42703" || String(err.message || "").includes("column")) {
      return await sbFetchAll(cfg, table, fallbackQuery);
    }
    throw err;
  }
}

async function sbCountTable(cfg, table) {
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${table}?select=*`, {
      method: "HEAD",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Prefer: "count=exact"
      }
    });
    if (!res.ok) return null;
    const range = res.headers.get("content-range") || "";
    const parts = range.split("/");
    return parts.length === 2 ? parseInt(parts[1], 10) : null;
  } catch (_) {
    return null;
  }
}

async function handleCheckDbSetup(cfg, envName) {
  const counts = {};
  const entries = await Promise.all(
    Object.entries(TABLES).map(async ([key, tableName]) => [key, await sbCountTable(cfg, tableName)])
  );
  for (const [k, v] of entries) counts[k] = v;

  let host = "";
  try { host = new URL(cfg.url).host; } catch (_) { host = cfg.url; }

  return {
    status: "success",
    connected: true,
    database: "supabase",
    environment: envName,
    supabaseHost: host,
    tables: counts
  };
}

async function handleGetInitialData(cfg) {
  const [
    rawItems,
    rawLogs,
    rawCategories,
    rawDepartments,
    rawUserRoles,
    rawTicketCats,
    rawInternalSys,
    rawTickets,
    rawKb,
    rawEmailSettings
  ] = await Promise.all([
    sbFetchTableSafe(cfg, TABLES.items, "select=*&order=item_id.asc"),
    sbFetchTableSafe(cfg, TABLES.logs, "select=*&order=trans_id.desc"),
    sbFetchTableSafe(cfg, TABLES.categories, "select=*"),
    sbFetchTableSafe(cfg, TABLES.departments, "select=*"),
    sbFetchTableSafe(cfg, TABLES.user_roles, "select=*"),
    sbFetchTableSafe(cfg, TABLES.ticket_categories, "select=*&order=sort_order.asc"),
    sbFetchTableSafe(cfg, TABLES.internal_systems, "select=*&order=sort_order.asc"),
    sbFetchTableSafe(cfg, TABLES.tickets, "select=*&order=created_at.desc"),
    sbFetchTableSafe(cfg, TABLES.knowledge_base, "select=*&order=kb_id.asc"),
    sbFetchTableSafe(cfg, TABLES.email_settings, "select=*")
  ]);

  const items = rawItems
    .filter((r) => r && r.item_id)
    .map((r) => ({
      item_id: String(r.item_id || ""),
      item_name: String(r.item_name || ""),
      category: String(r.category || ""),
      serial_number: String(r.serial_number || ""),
      status: String(r.status || "Available"),
      image_name: String(r.image_name || ""),
      image_url: String(r.image_url || ""),
      drive_file_id: String(r.drive_file_id || "")
    }));

  let reservationExpiryDays = 2;
  for (const r of rawEmailSettings) {
    if (String(r.setting_key || "").trim() === "emailConfig") {
      const ec = safeJsonParse(r.json_value, null);
      if (ec && ec.reservationExpiryDays !== undefined && ec.reservationExpiryDays !== "") {
        const parsedDays = parseInt(ec.reservationExpiryDays, 10);
        if (!isNaN(parsedDays) && parsedDays >= 0) reservationExpiryDays = parsedDays;
      }
    }
  }

  const nowParts = getBangkokDateParts();
  const todayMidnightMs = Date.parse(`${nowParts.ymd}T00:00:00+07:00`);
  const expiredUpdates = [];

  const allLogs = [];
  const activeBorrows = [];
  for (const r of rawLogs) {
    if (!r || !r.trans_id) continue;
    const transObj = {
      trans_id: String(r.trans_id || ""),
      timestamp: String(r.timestamp || ""),
      item_id: String(r.item_id || ""),
      borrower_name: String(r.borrower_name || ""),
      borrower_dept: String(r.borrower_dept ?? r.department ?? ""),
      borrower_contact: String(r.borrower_contact ?? r.contact ?? ""),
      borrow_date: String(r.borrow_date || ""),
      expected_return: String(r.expected_return || ""),
      actual_return: String(r.actual_return || ""),
      trans_status: String(r.trans_status ?? r.status ?? "Borrowed"),
      notes: String(r.notes || "")
    };

    // Auto-release unpicked reservations older than reservationExpiryDays
    if (transObj.trans_status === "Reserved" && reservationExpiryDays > 0) {
      const dateStr = (transObj.borrow_date || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const reservedMs = Date.parse(`${dateStr}T00:00:00+07:00`);
        const daysElapsed = Math.floor((todayMidnightMs - reservedMs) / 86400000);
        if (!isNaN(daysElapsed) && daysElapsed >= reservationExpiryDays) {
          const expireNote = `[คืนอัตโนมัติ: ไม่มารับอุปกรณ์ภายใน ${reservationExpiryDays} วัน]`;
          transObj.trans_status = "Expired";
          transObj.actual_return = nowParts.ymdhms;
          transObj.notes = transObj.notes ? `${transObj.notes} ${expireNote}` : expireNote;
          expiredUpdates.push({ trans_id: transObj.trans_id, item_id: transObj.item_id, notes: transObj.notes });
        }
      }
    }

    allLogs.push(transObj);
    if (transObj.trans_status === "Borrowed" || transObj.trans_status === "Reserved") {
      activeBorrows.push({
        trans_id: transObj.trans_id,
        item_id: transObj.item_id,
        borrower_name: transObj.borrower_name,
        borrower_dept: transObj.borrower_dept,
        borrower_contact: transObj.borrower_contact,
        borrow_date: transObj.borrow_date,
        expected_return: transObj.expected_return,
        trans_status: transObj.trans_status
      });
    }
  }

  // Persist auto-expired reservations back to Supabase and release items
  if (expiredUpdates.length > 0) {
    const activeItemIds = new Set(activeBorrows.map((b) => b.item_id));
    await Promise.all(expiredUpdates.map(async (eu) => {
      try {
        await sbFetch(cfg, `${TABLES.logs}?trans_id=eq.${encodeURIComponent(eu.trans_id)}`, {
          method: "PATCH",
          body: { trans_status: "Expired", actual_return: nowParts.ymdhms, notes: eu.notes }
        });
        if (!activeItemIds.has(eu.item_id)) {
          await sbFetch(cfg, `${TABLES.items}?item_id=eq.${encodeURIComponent(eu.item_id)}`, {
            method: "PATCH",
            body: { status: "Available" }
          });
          const itemObj = items.find((i) => i.item_id === eu.item_id);
          if (itemObj) itemObj.status = "Available";
        }
      } catch (expErr) {
        console.warn("[api/db] auto-expire reservation error:", eu.trans_id, expErr.message);
      }
    }));
  }

  const categories = rawCategories
    .map((r) => String(r.category_name ?? r.name ?? "").trim())
    .filter(Boolean);

  const departments = rawDepartments
    .map((r) => String(r.department_name ?? r.name ?? "").trim())
    .filter(Boolean);

  const userRoles = rawUserRoles
    .filter((r) => r && r.email)
    .map((r) => {
      const em = String(r.email || "").trim();
      const sp = splitName(r.name || em.split("@")[0], r.first_name, r.last_name);
      return {
        email: em,
        first_name: sp.first_name,
        last_name: sp.last_name,
        name: sp.name || em.split("@")[0],
        dept: String(r.dept || "").trim(),
        role: String(r.role || "user").trim(),
        hasPassword: Boolean(String(r.password || "").trim()),
        status: String(r.status || "active").trim(),
        remark: String(r.remark || "").trim()
      };
    });

  const ticketCategories = rawTicketCats
    .map((r) => String(r.category_name ?? r.name ?? "").trim())
    .filter(Boolean);

  const internalSystems = rawInternalSys
    .map((r) => String(r.system_name ?? r.name ?? "").trim())
    .filter(Boolean);

  const tickets = rawTickets
    .filter((r) => r && r.ticket_id)
    .map((r) => {
      const comms = safeJsonParse(r.comments ?? r.comments_json, []);
      const atts = safeJsonParse(r.attachments ?? r.attachments_json, []);
      return {
        ticket_id: String(r.ticket_id || ""),
        title: String(r.title || ""),
        category: String(r.category || ""),
        priority: String(r.priority || "Medium"),
        status: String(r.status || "Open"),
        reporter_name: String(r.reporter_name || ""),
        reporter_dept: String(r.reporter_dept || ""),
        reporter_contact: String(r.reporter_contact || ""),
        description: String(r.description || ""),
        created_at: String(r.created_at || ""),
        sla_target: String(r.sla_target || ""),
        assigned_agent: String(r.assigned_agent || ""),
        resolved_at: String(r.resolved_at || ""),
        csat_score: parseInt(r.csat_score, 10) || 0,
        csat_feedback: String(r.csat_feedback || ""),
        attachment_name: String(r.attachment_name || ""),
        comments: Array.isArray(comms) ? comms : [],
        attachment_url: String(r.attachment_url || ""),
        drive_file_id: String(r.drive_file_id || ""),
        system_name: String(r.system_name || ""),
        description_html: String(r.description_html || ""),
        attachments: Array.isArray(atts) ? atts : []
      };
    });

  const knowledgeBase = rawKb
    .filter((r) => r && r.kb_id)
    .map((r) => ({
      kb_id: String(r.kb_id || ""),
      category: String(r.category || ""),
      title: String(r.title || ""),
      content: String(r.content || ""),
      doc_url: String(r.doc_url || ""),
      attachment_name: String(r.attachment_name || ""),
      attachment_base64: String(r.attachment_base64 || ""),
      attachment_url: String(r.attachment_url || ""),
      drive_file_id: String(r.drive_file_id || "")
    }));

  let emailNotifyEnabled = true;
  let emailConfig = null;
  let emailTemplates = null;
  for (const r of rawEmailSettings) {
    const key = String(r.setting_key || "").trim();
    const val = r.json_value;
    if (!key || val === undefined || val === null) continue;
    if (key === "emailNotifyEnabled") {
      if (typeof val === "boolean") emailNotifyEnabled = val;
      else if (val === "false") emailNotifyEnabled = false;
      else if (val === "true") emailNotifyEnabled = true;
      else emailNotifyEnabled = Boolean(safeJsonParse(val, true));
    } else if (key === "emailConfig") {
      const parsedCfg = safeJsonParse(val, null);
      if (parsedCfg && typeof parsedCfg === "object") {
        const hasPass = Boolean(String(parsedCfg.smtpPass || "").trim() || process.env.SMTP_PASS);
        delete parsedCfg.smtpPass;
        parsedCfg.hasSmtpPass = hasPass;
        emailConfig = parsedCfg;
      }
    } else if (key === "emailTemplates") {
      emailTemplates = safeJsonParse(val, null);
    }
  }

  return {
    status: "success",
    backend: "supabase",
    items,
    activeBorrows,
    allLogs,
    categories,
    departments,
    userRoles,
    ticketCategories,
    internalSystems,
    tickets,
    knowledgeBase,
    emailNotifyEnabled,
    emailConfig,
    emailTemplates
  };
}

async function handleBorrowItem(cfg, data) {
  const itemIds = Array.isArray(data.itemIds)
    ? data.itemIds
    : (data.itemId ? [data.itemId] : []);
  if (itemIds.length === 0) {
    return { status: "error", message: "No itemIds provided" };
  }

  const now = getBangkokDateParts();
  let maxSeq = 0;
  if (!Array.isArray(data.transIds) || data.transIds.length === 0) {
    const prefixYear = `ITB-${now.yyyy}-`;
    const existingLogs = await sbFetchAll(cfg, TABLES.logs, `select=trans_id&trans_id=like.${encodeURIComponent(prefixYear + "*")}`);
    for (const row of existingLogs) {
      const m = String(row.trans_id || "").match(/^ITB-\d{4}-\d{2}-\d{2}-(\d{4})/);
      if (m) {
        const seq = parseInt(m[1], 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
  }

  const logRows = [];
  for (let k = 0; k < itemIds.length; k++) {
    const itemId = String(itemIds[k] || "").trim();
    if (!itemId) continue;
    await sbFetch(cfg, `${TABLES.items}?item_id=eq.${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: { status: "Reserved" }
    });
    const transId = (Array.isArray(data.transIds) && data.transIds[k])
      ? String(data.transIds[k]).trim()
      : `ITB-${now.ymd}-${String(maxSeq + k + 1).padStart(4, "0")}`;
    logRows.push({
      trans_id: transId,
      timestamp: now.ymdhms,
      item_id: itemId,
      borrower_name: String(data.borrowerName || ""),
      borrower_dept: String(data.dept || ""),
      borrower_contact: String(data.contact || ""),
      borrow_date: String(data.borrowDate || now.ymd),
      expected_return: String(data.expectedReturn || ""),
      actual_return: "",
      trans_status: "Reserved",
      notes: String(data.notes || "")
    });
  }

  if (logRows.length > 0) {
    await sbFetch(cfg, `${TABLES.logs}?on_conflict=trans_id`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: logRows
    });
  }

  return { status: "success", message: "บันทึกการจองอุปกรณ์ลง Supabase เรียบร้อย" };
}

async function handleConfirmPickup(cfg, data, authUser) {
  const tid = String(data.transId || "").trim();
  if (!tid) return { status: "error", message: "No transId provided" };

  const rows = await sbFetchTableSafe(cfg, TABLES.logs, `select=*&trans_id=eq.${encodeURIComponent(tid)}&limit=1`);
  const logRow = rows[0];
  if (!logRow) return { status: "error", message: "ไม่พบรายการจองนี้ในระบบ" };

  const normalizeContact = (raw) =>
    String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/@thaichamber\.ro\.th\b/g, "@thaichamber.or.th")
      .replace(/@thaichamber\.ot\.th\b/g, "@thaichamber.or.th")
      .replace(/@thaichamber\.or\.ht\b/g, "@thaichamber.or.th");
  const normalizeName = (raw) => String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");

  const isAdmin = authUser && (authUser.role === "admin" || authUser.role === "superadmin");
  const borrowerContact = normalizeContact(logRow.borrower_contact ?? logRow.contact ?? "");
  const callerEmail = normalizeContact(authUser && authUser.email);
  const borrowerName = normalizeName(logRow.borrower_name);
  const callerName = normalizeName(authUser && authUser.name);
  const callerFullName = normalizeName(
    authUser ? [authUser.first_name, authUser.last_name].filter(Boolean).join(" ") : ""
  );

  const emailMatched = Boolean(callerEmail && borrowerContact && borrowerContact.includes(callerEmail));
  const nameMatched = Boolean(
    borrowerName && (
      (callerName && (borrowerName === callerName || (callerName.length >= 2 && borrowerName.includes(callerName)))) ||
      (callerFullName && (borrowerName === callerFullName || (callerFullName.length >= 2 && borrowerName.includes(callerFullName))))
    )
  );
  const isOwner = emailMatched || nameMatched;
  if (!isAdmin && !isOwner) {
    return { status: "error", code: "FORBIDDEN", message: "คุณไม่มีสิทธิ์กดรับอุปกรณ์แทนผู้ใช้งานท่านอื่น" };
  }

  const transStatus = String(logRow.trans_status ?? logRow.status ?? "");
  if (transStatus === "Expired") {
    return { status: "error", message: "รายการจองนี้หมดอายุแล้ว กรุณาทำรายการจองใหม่อีกครั้ง" };
  }

  const nowStr = getBangkokDateParts().ymdhms;
  const actorLabel = isAdmin && !isOwner
    ? `${authUser.name || callerEmail} (Admin รับแทน)`
    : (authUser.name || callerEmail);
  const pickupNote = `[รับอุปกรณ์จริง: ${nowStr} โดย ${actorLabel}]`;
  const existingNotes = String(logRow.notes || "").trim();
  const newNotes = existingNotes ? `${existingNotes} ${pickupNote}` : pickupNote;

  await sbFetch(cfg, `${TABLES.logs}?trans_id=eq.${encodeURIComponent(tid)}`, {
    method: "PATCH",
    body: { trans_status: "Borrowed", notes: newNotes }
  });
  if (logRow.item_id) {
    await sbFetch(cfg, `${TABLES.items}?item_id=eq.${encodeURIComponent(logRow.item_id)}`, {
      method: "PATCH",
      body: { status: "Borrowed" }
    });
  }

  return { status: "success", message: "ยืนยันรับอุปกรณ์เรียบร้อยแล้ว", trans_status: "Borrowed", notes: newNotes };
}

async function handleReturnItem(cfg, data) {
  const targetTransList = Array.isArray(data.transIds)
    ? data.transIds
    : (data.transId ? [data.transId] : []);
  const nowStr = getBangkokDateParts().ymdhms;

  for (const rawTid of targetTransList) {
    const tid = String(rawTid || "").trim();
    if (!tid) continue;
    const { data: updatedLogs } = await sbFetch(
      cfg,
      `${TABLES.logs}?trans_id=eq.${encodeURIComponent(tid)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: { trans_status: data.isCancel ? "Cancelled" : "Returned", actual_return: nowStr }
      }
    );
    if (Array.isArray(updatedLogs)) {
      for (const l of updatedLogs) {
        if (l.item_id) {
          await sbFetch(
            cfg,
            `${TABLES.items}?item_id=eq.${encodeURIComponent(l.item_id)}`,
            { method: "PATCH", body: { status: "Available" } }
          );
        }
      }
    }
  }
  return { status: "success", message: "รับคืนอุปกรณ์และอัปเดต Supabase เรียบร้อย" };
}

async function handleUpdateHistoryLog(cfg, data) {
  const u = data.updates || data.logData || {};
  const tid = String(data.transId || u.trans_id || "").trim();
  if (!tid) return { status: "error", message: "No transId provided" };

  const patch = {};
  if (u.borrower_name !== undefined) patch.borrower_name = String(u.borrower_name);
  if (u.borrower_dept !== undefined) patch.borrower_dept = String(u.borrower_dept);
  if (u.borrower_contact !== undefined) patch.borrower_contact = String(u.borrower_contact);
  if (u.borrow_date !== undefined) patch.borrow_date = String(u.borrow_date);
  if (u.expected_return !== undefined) patch.expected_return = String(u.expected_return);
  if (u.actual_return !== undefined) patch.actual_return = String(u.actual_return);
  if (u.trans_status !== undefined) patch.trans_status = String(u.trans_status);
  if (u.notes !== undefined) patch.notes = String(u.notes);

  if (Object.keys(patch).length > 0) {
    await sbFetch(cfg, `${TABLES.logs}?trans_id=eq.${encodeURIComponent(tid)}`, {
      method: "PATCH",
      body: patch
    });
  }
  return { status: "success", message: "แก้ไขประวัติใน Supabase เรียบร้อย" };
}

async function handleAddItem(cfg, data) {
  const itemId = String(data.itemId || "").trim();
  if (!itemId) return { status: "error", message: "No itemId provided" };
  const cleanDrive = sanitizeDrivePair(data.imageUrl, data.driveFileId);
  const category = String(data.category || "").trim();

  await sbFetch(cfg, `${TABLES.items}?on_conflict=item_id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: [{
      item_id: itemId,
      item_name: String(data.itemName || ""),
      category,
      serial_number: String(data.serialNumber || ""),
      status: String(data.status || "Available"),
      image_name: String(data.imageName || ""),
      image_url: cleanDrive.url,
      drive_file_id: cleanDrive.fileId
    }]
  });

  if (category) {
    try {
      await sbFetch(cfg, `${TABLES.categories}?on_conflict=category_name`, {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates" },
        body: [{ category_name: category }]
      });
    } catch (_) {}
  }

  return {
    status: "success",
    message: "เพิ่มอุปกรณ์ลง Supabase เรียบร้อย",
    image_url: cleanDrive.url,
    drive_file_id: cleanDrive.fileId
  };
}

async function handleUpdateItem(cfg, data) {
  const itemId = String(data.itemId || "").trim();
  if (!itemId) return { status: "error", message: "No itemId provided" };
  const cleanDrive = sanitizeDrivePair(data.imageUrl, data.driveFileId);

  const patch = {};
  if (data.itemName !== undefined) patch.item_name = String(data.itemName);
  if (data.category !== undefined) patch.category = String(data.category);
  if (data.serialNumber !== undefined) patch.serial_number = String(data.serialNumber);
  if (data.status !== undefined) patch.status = String(data.status);
  if (data.imageName !== undefined) patch.image_name = String(data.imageName);
  if (data.imageUrl !== undefined) patch.image_url = cleanDrive.url;
  if (data.driveFileId !== undefined) patch.drive_file_id = cleanDrive.fileId;

  if (Object.keys(patch).length > 0) {
    await sbFetch(cfg, `${TABLES.items}?item_id=eq.${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: patch
    });
  }

  return {
    status: "success",
    message: "อัปเดตอุปกรณ์ใน Supabase เรียบร้อย",
    image_url: cleanDrive.url,
    drive_file_id: cleanDrive.fileId
  };
}

async function handleAddDepartment(cfg, data) {
  const name = stripDepartmentPrefix(data.deptName || "");
  if (!name) return { status: "error", message: "No deptName provided" };
  await sbFetch(cfg, `${TABLES.departments}?on_conflict=department_name`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: [{ department_name: name }]
  });
  return { status: "success", message: "เพิ่มแผนกลง Supabase เรียบร้อย", deptName: name };
}

async function handleUpdateDepartment(cfg, data) {
  const oldName = String(data.oldName || "").trim();
  const newName = stripDepartmentPrefix(data.newName || "");
  if (!oldName || !newName) return { status: "error", message: "Missing department names" };
  await sbFetch(cfg, `${TABLES.departments}?department_name=eq.${encodeURIComponent(oldName)}`, {
    method: "PATCH",
    body: { department_name: newName }
  });
  return { status: "success", message: "แก้ไขแผนกใน Supabase เรียบร้อย", deptName: newName };
}

async function handleDeleteDepartment(cfg, data) {
  const name = String(data.deptName || "").trim();
  if (!name) return { status: "success" };
  await sbFetch(cfg, `${TABLES.departments}?department_name=eq.${encodeURIComponent(name)}`, {
    method: "DELETE"
  });
  return { status: "success", message: "ลบแผนกจาก Supabase เรียบร้อย" };
}

async function replaceOrderedLookupList(cfg, table, colName, list) {
  const cleanList = Array.from(
    new Set((Array.isArray(list) ? list : []).map((x) => String(x || "").trim()).filter(Boolean))
  );
  // Delete all existing rows then insert ordered rows
  await sbFetch(cfg, `${table}?${colName}=neq.__never_match__`, { method: "DELETE" });
  if (cleanList.length === 0) return;
  const rowsWithOrder = cleanList.map((val, idx) => ({ [colName]: val, sort_order: idx + 1 }));
  try {
    await sbFetch(cfg, table, { method: "POST", body: rowsWithOrder });
  } catch (err) {
    if (err.code === "42703" || String(err.message || "").includes("sort_order")) {
      const rowsBasic = cleanList.map((val) => ({ [colName]: val }));
      await sbFetch(cfg, table, { method: "POST", body: rowsBasic });
    } else {
      throw err;
    }
  }
}

async function handleSaveTicketCategoriesOrder(cfg, data) {
  await replaceOrderedLookupList(cfg, TABLES.ticket_categories, "category_name", data.categoriesList);
  return { status: "success", message: "บันทึกลำดับหมวดหมู่ปัญหาลง Supabase เรียบร้อย" };
}

async function handleAddTicketCategory(cfg, data) {
  if (Array.isArray(data.categoriesList) && data.categoriesList.length > 0) {
    return handleSaveTicketCategoriesOrder(cfg, data);
  }
  const name = String(data.categoryName || "").trim();
  if (!name) return { status: "error", message: "No categoryName provided" };
  await sbFetch(cfg, `${TABLES.ticket_categories}?on_conflict=category_name`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: [{ category_name: name }]
  });
  return { status: "success", message: "เพิ่มหมวดหมู่ลง Supabase เรียบร้อย" };
}

async function handleUpdateTicketCategory(cfg, data) {
  if (Array.isArray(data.categoriesList) && data.categoriesList.length > 0) {
    return handleSaveTicketCategoriesOrder(cfg, data);
  }
  const oldName = String(data.oldName || "").trim();
  const newName = String(data.newName || "").trim();
  if (oldName && newName) {
    await sbFetch(cfg, `${TABLES.ticket_categories}?category_name=eq.${encodeURIComponent(oldName)}`, {
      method: "PATCH",
      body: { category_name: newName }
    });
  }
  return { status: "success", message: "แก้ไขหมวดหมู่ใน Supabase เรียบร้อย" };
}

async function handleDeleteTicketCategory(cfg, data) {
  if (Array.isArray(data.categoriesList)) {
    return handleSaveTicketCategoriesOrder(cfg, data);
  }
  const name = String(data.categoryName || "").trim();
  if (name) {
    await sbFetch(cfg, `${TABLES.ticket_categories}?category_name=eq.${encodeURIComponent(name)}`, {
      method: "DELETE"
    });
  }
  return { status: "success", message: "ลบหมวดหมู่จาก Supabase เรียบร้อย" };
}

async function handleSaveInternalSystemsOrder(cfg, data) {
  await replaceOrderedLookupList(cfg, TABLES.internal_systems, "system_name", data.systemsList);
  return { status: "success", message: "บันทึกลำดับระบบสารสนเทศลง Supabase เรียบร้อย" };
}

async function handleAddInternalSystem(cfg, data) {
  if (Array.isArray(data.systemsList) && data.systemsList.length > 0) {
    return handleSaveInternalSystemsOrder(cfg, data);
  }
  const name = String(data.systemName || "").trim();
  if (!name) return { status: "error", message: "No systemName provided" };
  await sbFetch(cfg, `${TABLES.internal_systems}?on_conflict=system_name`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: [{ system_name: name }]
  });
  return { status: "success", message: "เพิ่มชื่อระบบสารสนเทศลง Supabase เรียบร้อย" };
}

async function handleUpdateInternalSystem(cfg, data) {
  if (Array.isArray(data.systemsList) && data.systemsList.length > 0) {
    return handleSaveInternalSystemsOrder(cfg, data);
  }
  const oldName = String(data.oldName || "").trim();
  const newName = String(data.newName || "").trim();
  if (oldName && newName) {
    await sbFetch(cfg, `${TABLES.internal_systems}?system_name=eq.${encodeURIComponent(oldName)}`, {
      method: "PATCH",
      body: { system_name: newName }
    });
  }
  return { status: "success", message: "แก้ไขชื่อระบบสารสนเทศใน Supabase เรียบร้อย" };
}

async function handleDeleteInternalSystem(cfg, data) {
  if (Array.isArray(data.systemsList)) {
    return handleSaveInternalSystemsOrder(cfg, data);
  }
  const name = String(data.systemName || "").trim();
  if (name) {
    await sbFetch(cfg, `${TABLES.internal_systems}?system_name=eq.${encodeURIComponent(name)}`, {
      method: "DELETE"
    });
  }
  return { status: "success", message: "ลบชื่อระบบสารสนเทศจาก Supabase เรียบร้อย" };
}

function buildUserRoleRow(r, timestamp, existingPassword = "") {
  const email = String(r.email || "").trim().toLowerCase();
  if (!email) return null;
  const sp = splitName(r.name || email.split("@")[0], r.first_name, r.last_name);
  const rawPass = String(r.password !== undefined ? r.password : "").trim();
  let passwordToStore = String(existingPassword || "").trim();
  if (rawPass) {
    passwordToStore = rawPass.startsWith("scrypt$") ? rawPass : hashPassword(rawPass);
  }
  const row = {
    email,
    first_name: sp.first_name,
    last_name: sp.last_name,
    dept: String(r.dept !== undefined ? r.dept : (r.department || "")).trim(),
    role: String(r.role || "user").trim(),
    status: String(r.status || "active").trim(),
    remark: String(r.remark || "").trim(),
    updated_at: timestamp
  };
  if (passwordToStore) {
    row.password = passwordToStore;
  }
  return row;
}

async function fetchExistingUserPasswordsMap(cfg) {
  const rows = await sbFetchTableSafe(cfg, TABLES.user_roles, "select=email,password");
  const map = new Map();
  for (const r of rows) {
    const em = String(r.email || "").trim().toLowerCase();
    if (em && r.password) map.set(em, String(r.password).trim());
  }
  return map;
}

async function handleSaveUserRole(cfg, data) {
  const timestamp = getBangkokDateParts().dmyhms;
  const roleData = data.roleData || {};
  const email = String(roleData.email || "").trim().toLowerCase();
  if (!email) return { status: "error", message: "No email provided" };

  let existingPassword = "";
  if (!String(roleData.password || "").trim()) {
    const existingRows = await sbFetchTableSafe(cfg, TABLES.user_roles, `select=password&email=ilike.${encodeURIComponent(email)}&limit=1`);
    existingPassword = existingRows[0]?.password ? String(existingRows[0].password).trim() : "";
  }

  const row = buildUserRoleRow(roleData, timestamp, existingPassword);
  if (!row) return { status: "error", message: "No email provided" };

  await sbFetch(cfg, `${TABLES.user_roles}?on_conflict=email`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: [row]
  });
  return { status: "success", message: "บันทึกสิทธิ์ผู้ใช้งานลง Supabase เรียบร้อย" };
}

async function handleSaveUserRolesBatch(cfg, data) {
  const list = Array.isArray(data.rolesList) ? data.rolesList : [];
  if (list.length === 0) {
    return { status: "success", count: 0, message: "No data to save" };
  }
  const timestamp = getBangkokDateParts().dmyhms;
  const existingMap = await fetchExistingUserPasswordsMap(cfg);
  const dedupMap = new Map();
  for (const u of list) {
    if (!u) continue;
    const em = String(u.email || "").trim().toLowerCase();
    const row = buildUserRoleRow(u, timestamp, existingMap.get(em) || "");
    if (row) dedupMap.set(row.email, row);
  }
  const rows = Array.from(dedupMap.values());
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await sbFetch(cfg, `${TABLES.user_roles}?on_conflict=email`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: chunk
    });
  }
  return {
    status: "success",
    count: rows.length,
    message: `บันทึกข้อมูลผู้ใช้งานจำนวน ${rows.length} รายการลง Supabase เรียบร้อยแล้ว`
  };
}

async function handleDeleteUserRole(cfg, data) {
  const email = String(data.email || "").trim().toLowerCase();
  if (!email) return { status: "success" };
  await sbFetch(cfg, `${TABLES.user_roles}?email=ilike.${encodeURIComponent(email)}`, {
    method: "DELETE"
  });
  return { status: "success", message: "ลบผู้ใช้งานจาก Supabase เรียบร้อย" };
}

function cleanAttachmentList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((att) => {
    const a = { ...att };
    const clean = sanitizeDrivePair(a.url || a.driveUrl, a.drive_file_id || a.driveFileId);
    if (a.url !== undefined || a.driveUrl !== undefined) {
      if (a.driveUrl !== undefined) a.driveUrl = clean.url;
      else a.url = clean.url;
    }
    if (a.drive_file_id !== undefined || a.driveFileId !== undefined) {
      if (a.driveFileId !== undefined) a.driveFileId = clean.fileId;
      else a.drive_file_id = clean.fileId;
    }
    delete a.base64;
    delete a.attachment_base64;
    delete a.dataUrl;
    return a;
  });
}

function cleanCommentList(comments) {
  if (!Array.isArray(comments)) return [];
  return comments.map((c) => {
    const out = { ...c };
    if (out.html !== undefined) out.html = stripInlineDataImages(out.html);
    if (out.message_html !== undefined) out.message_html = stripInlineDataImages(out.message_html);
    if (out.text !== undefined) out.text = stripInlineDataImages(out.text);
    if (out.message !== undefined) out.message = stripInlineDataImages(out.message);
    if (Array.isArray(out.attachments)) {
      out.attachments = cleanAttachmentList(out.attachments);
    }
    delete out.base64;
    delete out.attachment_base64;
    return out;
  });
}

function toNullableTimestamp(val) {
  const s = String(val ?? "").trim();
  return s ? s : null;
}

function extractMissingColumnFromError(err) {
  const msg = String((err && err.message) || "");
  const m = msg.match(/Could not find the '([^']+)' column/i);
  return m ? m[1] : null;
}

async function sbWriteStripMissingColumns(cfg, path, options = {}, maxRetries = 5) {
  let body = options.body;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await sbFetch(cfg, path, { ...options, body });
    } catch (err) {
      const missingCol = extractMissingColumnFromError(err);
      if (!missingCol || attempt === maxRetries) throw err;
      if (Array.isArray(body)) {
        body = body.map((row) => {
          const copy = { ...row };
          delete copy[missingCol];
          return copy;
        });
      } else if (body && typeof body === "object") {
        const copy = { ...body };
        delete copy[missingCol];
        body = copy;
      } else {
        throw err;
      }
      console.warn(`[api/db] Stripping missing column "${missingCol}" on ${path} and retrying`);
    }
  }
}

async function handleCreateTicket(cfg, data) {
  const t = data.ticketData || {};
  const ticketId = String(t.ticket_id || "").trim();
  if (!ticketId) return { status: "error", message: "No ticket_id provided" };

  const cleanDrive = sanitizeDrivePair(t.attachment_url, t.drive_file_id);
  const attachments = cleanAttachmentList(t.attachments);
  const comments = cleanCommentList(t.comments);

  await sbWriteStripMissingColumns(cfg, `${TABLES.tickets}?on_conflict=ticket_id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: [{
      ticket_id: ticketId,
      title: String(t.title || ""),
      category: String(t.category || ""),
      priority: String(t.priority || "Medium"),
      status: String(t.status || "Open"),
      reporter_name: String(t.reporter_name || ""),
      reporter_dept: String(t.reporter_dept || ""),
      reporter_contact: String(t.reporter_contact || ""),
      description: stripInlineDataImages(t.description),
      created_at: toNullableTimestamp(t.created_at) || getBangkokDateParts().ymdhms,
      sla_target: toNullableTimestamp(t.sla_target),
      assigned_agent: String(t.assigned_agent || ""),
      resolved_at: toNullableTimestamp(t.resolved_at),
      csat_score: parseInt(t.csat_score, 10) || 0,
      csat_feedback: String(t.csat_feedback || ""),
      attachment_name: String(t.attachment_name || ""),
      comments,
      attachment_url: cleanDrive.url,
      drive_file_id: cleanDrive.fileId,
      system_name: String(t.system_name || ""),
      description_html: stripInlineDataImages(t.description_html),
      attachments
    }]
  });

  return {
    status: "success",
    message: "บันทึกเคสแจ้งซ่อมลง Supabase เรียบร้อย",
    ticket_id: ticketId,
    attachment_url: cleanDrive.url,
    drive_file_id: cleanDrive.fileId
  };
}

async function handleUpdateTicket(cfg, data) {
  const tid = String(data.ticketId || "").trim();
  if (!tid) return { status: "error", message: "No ticketId provided" };
  const u = data.updates || {};
  const patch = {};

  if (u.status !== undefined) patch.status = String(u.status);
  if (u.assigned_agent !== undefined) patch.assigned_agent = String(u.assigned_agent);
  if (u.resolved_at !== undefined) patch.resolved_at = toNullableTimestamp(u.resolved_at);
  if (u.csat_score !== undefined) patch.csat_score = parseInt(u.csat_score, 10) || 0;
  if (u.csat_feedback !== undefined) patch.csat_feedback = String(u.csat_feedback);
  if (u.system_name !== undefined) patch.system_name = String(u.system_name);
  if (u.description !== undefined) patch.description = stripInlineDataImages(u.description);
  if (u.description_html !== undefined) patch.description_html = stripInlineDataImages(u.description_html);
  if (u.attachment_name !== undefined) patch.attachment_name = String(u.attachment_name);
  if (u.attachment_url !== undefined || u.drive_file_id !== undefined) {
    const clean = sanitizeDrivePair(u.attachment_url, u.drive_file_id);
    if (u.attachment_url !== undefined) patch.attachment_url = clean.url;
    if (u.drive_file_id !== undefined) patch.drive_file_id = clean.fileId;
  }
  if (u.comments !== undefined) {
    patch.comments = Array.isArray(u.comments) ? cleanCommentList(u.comments) : u.comments;
  }
  if (u.attachments !== undefined) {
    patch.attachments = cleanAttachmentList(u.attachments);
  }

  if (Object.keys(patch).length > 0) {
    await sbWriteStripMissingColumns(cfg, `${TABLES.tickets}?ticket_id=eq.${encodeURIComponent(tid)}`, {
      method: "PATCH",
      body: patch
    });
  }
  return { status: "success", message: "อัปเดตเคสใน Supabase เรียบร้อย" };
}

async function handleSaveKbArticle(cfg, data) {
  const k = data.articleData || {};
  const kbId = String(k.kb_id || "").trim();
  if (!kbId) return { status: "error", message: "No kb_id provided" };

  const cleanDrive = sanitizeDrivePair(k.attachment_url, k.drive_file_id);

  await sbFetch(cfg, `${TABLES.knowledge_base}?on_conflict=kb_id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: [{
      kb_id: kbId,
      category: String(k.category || ""),
      title: String(k.title || ""),
      content: stripInlineDataImages(k.content),
      doc_url: String(k.doc_url || cleanDrive.url || ""),
      attachment_name: String(k.attachment_name || ""),
      attachment_base64: "",
      attachment_url: cleanDrive.url,
      drive_file_id: cleanDrive.fileId
    }]
  });

  return {
    status: "success",
    message: "บันทึกบทความคลังความรู้ลง Supabase เรียบร้อย",
    attachment_url: cleanDrive.url,
    drive_file_id: cleanDrive.fileId
  };
}

async function handleDeleteKbArticle(cfg, data) {
  const kid = String(data.kbId || "").trim();
  if (kid) {
    await sbFetch(cfg, `${TABLES.knowledge_base}?kb_id=eq.${encodeURIComponent(kid)}`, {
      method: "DELETE"
    });
  }
  return { status: "success", message: "ลบบทความจาก Supabase เรียบร้อย" };
}

async function handleSaveEmailSettings(cfg, data) {
  const nowStr = getBangkokDateParts().ymdhms;
  const rows = [];

  if (data.emailNotifyEnabled !== undefined) {
    rows.push({
      setting_key: "emailNotifyEnabled",
      json_value: Boolean(data.emailNotifyEnabled),
      updated_at: nowStr
    });
  }
  if (data.emailConfig !== undefined) {
    const cleanCfg = JSON.parse(JSON.stringify(data.emailConfig || {}));
    delete cleanCfg.hasSmtpPass;
    const passToSave = String(data.smtpPass || cleanCfg.smtpPass || "").replace(/\s+/g, "").trim();
    if (passToSave) {
      cleanCfg.smtpPass = passToSave;
    } else {
      // Preserve existing smtpPass in DB when admin updates other settings without retyping it
      const existingRows = await sbFetchTableSafe(cfg, TABLES.email_settings, "select=json_value&setting_key=eq.emailConfig&limit=1");
      const existingCfg = existingRows[0] ? safeJsonParse(existingRows[0].json_value, null) : null;
      if (existingCfg && existingCfg.smtpPass) {
        cleanCfg.smtpPass = String(existingCfg.smtpPass).trim();
      } else {
        delete cleanCfg.smtpPass;
      }
    }
    cleanCfg.senderEmail = "itsupport@thaichamber.or.th";
    if (!cleanCfg.senderAlias || cleanCfg.senderAlias === "tatitop07@gmail.com") {
      cleanCfg.senderAlias = "itsupport@thaichamber.or.th";
    }
    if (!cleanCfg.replyTo || cleanCfg.replyTo === "tatitop07@gmail.com") {
      cleanCfg.replyTo = "itsupport@thaichamber.or.th";
    }
    if (cleanCfg._notifyPrefsExplicit !== true) {
      cleanCfg.notifyRequester = true;
      cleanCfg.notifyAssignedAgent = true;
      cleanCfg.notifyAdminRoles = true;
    }
    rows.push({
      setting_key: "emailConfig",
      json_value: cleanCfg,
      updated_at: nowStr
    });
  }
  if (data.emailTemplates !== undefined) {
    rows.push({
      setting_key: "emailTemplates",
      json_value: data.emailTemplates,
      updated_at: nowStr
    });
  }

  if (rows.length > 0) {
    await sbFetch(cfg, `${TABLES.email_settings}?on_conflict=setting_key`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: rows
    });
  }

  return { status: "success", message: "บันทึกการตั้งค่าอีเมลลง Supabase เรียบร้อยแล้ว" };
}

function findMatchedUserRow(rawUserRoles, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return null;
  const rows = (rawUserRoles || []).filter((r) => r && r.email);

  // 1. Exact email match
  let found = rows.find((r) => String(r.email || "").trim().toLowerCase() === q);
  if (found) return found;

  // 2. Email prefix match
  const qPrefix = q.includes("@") ? q.split("@")[0] : q;
  found = rows.find((r) => {
    const em = String(r.email || "").trim().toLowerCase();
    return em && em.split("@")[0] === qPrefix;
  });
  if (found) return found;

  // 3. Exact full name match
  const qNorm = q.replace(/\s+/g, " ");
  found = rows.find((r) => {
    const sp = splitName(r.name || "", r.first_name, r.last_name);
    const full1 = String(sp.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    const full2 = String([r.first_name, r.last_name].filter(Boolean).join(" ")).trim().toLowerCase().replace(/\s+/g, " ");
    return (full1 && full1 === qNorm) || (full2 && full2 === qNorm);
  });
  if (found) return found;

  // 4. Unique first_name match
  if (q.length >= 2) {
    const matches = rows.filter((r) => String(r.first_name || "").trim().toLowerCase() === q);
    if (matches.length === 1) return matches[0];
  }
  return null;
}

function toPublicUser(r) {
  const email = String(r.email || "").trim().toLowerCase();
  const sp = splitName(r.name || email.split("@")[0], r.first_name, r.last_name);
  return {
    email,
    first_name: sp.first_name,
    last_name: sp.last_name,
    name: sp.name || email.split("@")[0],
    dept: String(r.dept || "").trim(),
    role: String(r.role || "user").trim(),
    status: String(r.status || "active").trim()
  };
}

async function handleLogin(cfg, data) {
  const emailOrUser = String(data.emailOrUser || data.email || "").trim();
  const password = String(data.password ?? "");
  if (!emailOrUser || !password) {
    return { status: "error", code: "INVALID_INPUT", message: "กรุณาระบุบัญชีผู้ใช้งานและรหัสผ่าน" };
  }

  const rawUserRoles = await sbFetchTableSafe(cfg, TABLES.user_roles, "select=*");
  const matched = findMatchedUserRow(rawUserRoles, emailOrUser);
  if (!matched) {
    return { status: "error", code: "INVALID_CREDENTIALS", message: "⛔ ไม่พบบัญชีผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง" };
  }
  if (String(matched.status || "active").trim().toLowerCase() === "disabled") {
    return { status: "error", code: "ACCOUNT_DISABLED", message: "⛔ บัญชีผู้ใช้นี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ (Super Admin)" };
  }

  const check = verifyPassword(password, matched.password);
  if (!check.ok) {
    return { status: "error", code: "INVALID_CREDENTIALS", message: "⛔ รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบและลองใหม่อีกครั้ง" };
  }

  // Transparently upgrade legacy plaintext password to scrypt hash
  if (check.needsRehash) {
    try {
      await sbFetch(cfg, `${TABLES.user_roles}?email=ilike.${encodeURIComponent(String(matched.email).trim().toLowerCase())}`, {
        method: "PATCH",
        body: { password: hashPassword(password) }
      });
    } catch (_) {}
  }

  const user = toPublicUser(matched);
  const secret = getAuthSecret(cfg.key);
  const token = signSessionToken(user, secret);
  return { status: "success", token, user };
}

async function resolveAuthenticatedUser(cfg, req, data) {
  const token = extractBearerToken(req, data);
  if (!token) return null;
  const secret = getAuthSecret(cfg.key);
  const payload = verifySessionToken(token, secret);
  if (!payload || !payload.email) return null;

  const rows = await sbFetchTableSafe(
    cfg,
    TABLES.user_roles,
    `select=email,first_name,last_name,dept,role,status&email=ilike.${encodeURIComponent(payload.email)}&limit=1`
  );
  const r = rows[0];
  if (!r || String(r.status || "active").trim().toLowerCase() === "disabled") return null;
  return toPublicUser(r);
}

const ADMIN_ACTIONS = new Set([
  "checkDbSetup",
  "returnItem",
  "updateHistoryLog",
  "addItem",
  "updateItem",
  "addDepartment",
  "updateDepartment",
  "deleteDepartment",
  "addTicketCategory",
  "updateTicketCategory",
  "deleteTicketCategory",
  "saveTicketCategoriesOrder",
  "addInternalSystem",
  "updateInternalSystem",
  "deleteInternalSystem",
  "saveInternalSystemsOrder",
  "saveKbArticle",
  "deleteKbArticle",
  "saveEmailSettings"
]);

const SUPERADMIN_ACTIONS = new Set([
  "saveUserRole",
  "saveUserRolesBatch",
  "deleteUserRole"
]);

module.exports = async function handler(req, res) {
  applyCorsHeaders(req, res, "GET, POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.key) {
    const missingParts = [];
    if (!cfg.hasUrl) missingParts.push("SUPABASE_URL");
    if (!cfg.hasKey) missingParts.push("SUPABASE_SERVICE_ROLE_KEY");
    const envInfo = `VERCEL_ENV=${cfg.vercelEnv}, Branch=${cfg.gitBranch}, ตัวแปรที่มีคำว่า SUPABASE ที่ตรวจพบ=[${cfg.detectedSupabaseEnvNames.join(", ") || "ไม่มีเลย"}]`;
    return res.status(200).json({
      status: "error",
      connected: false,
      needsSupabaseConfig: true,
      hasUrl: cfg.hasUrl,
      hasKey: cfg.hasKey,
      vercelEnv: cfg.vercelEnv,
      gitBranch: cfg.gitBranch,
      detectedSupabaseEnvNames: cfg.detectedSupabaseEnvNames,
      message: `ไม่พบค่า ${missingParts.join(" และ ")} ใน Environment ของ Deployment นี้ (${envInfo}) — กรุณาติ๊กเลือกทั้ง Production และ Preview ในหน้า Vercel Environment Variables แล้วกด Redeploy`
    });
  }

  let data = {};
  if (req.method === "GET") {
    data = { action: (req.query && req.query.action) || "getInitialData" };
  } else if (req.method === "POST") {
    try {
      data = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    } catch (_) {
      return res.status(400).json({ status: "error", message: "Invalid JSON payload" });
    }
  } else {
    return res.status(405).json({ status: "error", message: "Method Not Allowed" });
  }

  const action = String(data.action || "").trim();
  const envName = String(data.env || "unknown").toUpperCase();

  try {
    if (action === "login") {
      const loginRes = await handleLogin(cfg, data);
      return res.status(loginRes.status === "success" ? 200 : 401).json(loginRes);
    }

    const authUser = await resolveAuthenticatedUser(cfg, req, data);
    if (!authUser) {
      return res.status(401).json({
        status: "error",
        code: "UNAUTHORIZED",
        message: "กรุณาเข้าสู่ระบบก่อนใช้งาน (เซสชันหมดอายุหรือไม่ถูกต้อง)"
      });
    }

    if (action === "verifySession") {
      return res.status(200).json({ status: "success", user: authUser });
    }

    const isSuper = authUser.role === "superadmin";
    const isAdmin = authUser.role === "admin" || isSuper;

    if (SUPERADMIN_ACTIONS.has(action) && !isSuper) {
      return res.status(403).json({
        status: "error",
        code: "FORBIDDEN",
        message: "สิทธิ์ไม่เพียงพอ (ต้องเป็น Super Admin)"
      });
    }
    if (ADMIN_ACTIONS.has(action) && !isAdmin) {
      return res.status(403).json({
        status: "error",
        code: "FORBIDDEN",
        message: "สิทธิ์ไม่เพียงพอ (ต้องเป็น Admin หรือ Super Admin)"
      });
    }

    // For non-admin users updating a ticket, allow only comments and CSAT feedback
    if (action === "updateTicket" && !isAdmin && data.updates && typeof data.updates === "object") {
      const safeUpdates = {};
      if (data.updates.comments !== undefined) safeUpdates.comments = data.updates.comments;
      if (data.updates.csat_score !== undefined) safeUpdates.csat_score = data.updates.csat_score;
      if (data.updates.csat_feedback !== undefined) safeUpdates.csat_feedback = data.updates.csat_feedback;
      data = { ...data, updates: safeUpdates };
    }

    let result;
    switch (action) {
      case "checkDbSetup":
        result = await handleCheckDbSetup(cfg, envName);
        break;
      case "getInitialData":
        result = await handleGetInitialData(cfg);
        break;
      case "borrowItem":
        result = await handleBorrowItem(cfg, data);
        break;
      case "confirmPickup":
        result = await handleConfirmPickup(cfg, data, authUser);
        break;
      case "returnItem":
        result = await handleReturnItem(cfg, data);
        break;
      case "updateHistoryLog":
        result = await handleUpdateHistoryLog(cfg, data);
        break;
      case "addItem":
        result = await handleAddItem(cfg, data);
        break;
      case "updateItem":
        result = await handleUpdateItem(cfg, data);
        break;
      case "addDepartment":
        result = await handleAddDepartment(cfg, data);
        break;
      case "updateDepartment":
        result = await handleUpdateDepartment(cfg, data);
        break;
      case "deleteDepartment":
        result = await handleDeleteDepartment(cfg, data);
        break;
      case "addTicketCategory":
        result = await handleAddTicketCategory(cfg, data);
        break;
      case "updateTicketCategory":
        result = await handleUpdateTicketCategory(cfg, data);
        break;
      case "deleteTicketCategory":
        result = await handleDeleteTicketCategory(cfg, data);
        break;
      case "saveTicketCategoriesOrder":
        result = await handleSaveTicketCategoriesOrder(cfg, data);
        break;
      case "addInternalSystem":
        result = await handleAddInternalSystem(cfg, data);
        break;
      case "updateInternalSystem":
        result = await handleUpdateInternalSystem(cfg, data);
        break;
      case "deleteInternalSystem":
        result = await handleDeleteInternalSystem(cfg, data);
        break;
      case "saveInternalSystemsOrder":
        result = await handleSaveInternalSystemsOrder(cfg, data);
        break;
      case "saveUserRole":
        result = await handleSaveUserRole(cfg, data);
        break;
      case "saveUserRolesBatch":
        result = await handleSaveUserRolesBatch(cfg, data);
        break;
      case "deleteUserRole":
        result = await handleDeleteUserRole(cfg, data);
        break;
      case "createTicket":
        result = await handleCreateTicket(cfg, data);
        break;
      case "updateTicket":
        result = await handleUpdateTicket(cfg, data);
        break;
      case "saveKbArticle":
        result = await handleSaveKbArticle(cfg, data);
        break;
      case "deleteKbArticle":
        result = await handleDeleteKbArticle(cfg, data);
        break;
      case "saveEmailSettings":
        result = await handleSaveEmailSettings(cfg, data);
        break;
      default:
        return res.status(400).json({ status: "error", message: `Invalid action: ${action}` });
    }
    return res.status(200).json(result);
  } catch (err) {
    console.error(`[api/db] Action "${action}" error:`, err);
    return res.status(500).json({
      status: "error",
      message: err.message || String(err)
    });
  }
};
