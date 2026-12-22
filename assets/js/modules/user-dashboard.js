/* USER DASHBOARD (สถิติสำหรับผู้ใช้งานทั่วไป - ไม่แสดงข้อมูล SLA) */

function escapeHtmlSafe(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function getUserDashboardScopeData() {
  const user = state.currentUser;
  const scope = document.getElementById("myDashboardScopeSelect")?.value || "dept";
  const uEmail = normalizeEmailDomainTypos(user?.email || "").toLowerCase().trim();
  const uName = (user?.name || "").trim();
  const uDept = getCurrentUserEffectiveDept(user);

  const inScope = (contact, name, dept) => {
    const c = normalizeEmailDomainTypos(contact || "").toLowerCase();
    const n = String(name || "");
    const isMine = !!user && ((uEmail && c.includes(uEmail)) || (uName && n.includes(uName)));
    if (isMine) return true;
    if (scope === "mine") return false;
    return !!user && !!uDept && isSameDepartmentName(uDept, String(dept || "").trim());
  };

  return {
    scope,
    uDept,
    activeBorrows: (state.activeBorrows || []).filter(b => inScope(b.borrower_contact, b.borrower_name, b.borrower_dept)),
    logs: (state.allLogs || []).filter(l => inScope(l.borrower_contact, l.borrower_name, l.borrower_dept)),
    tickets: (state.tickets || []).filter(t => inScope(t.reporter_contact, t.reporter_name, t.reporter_dept))
  };
}

function renderMyDashboard() {
  const container = document.getElementById("tabContent-myDashboardTab");
  if (!container) return;

  const yearSelect = document.getElementById("myDashboardYearSelect");
  const currentYear = new Date().getFullYear();
  if (yearSelect && yearSelect.options.length === 0) {
    for (let y = currentYear; y >= currentYear - 3; y--) {
      const opt = document.createElement("option");
      opt.value = y;
      opt.innerText = `พ.ศ. ${y + 543} (${y})`;
      if (y === currentYear) opt.selected = true;
      yearSelect.appendChild(opt);
    }
  }

  const setText = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };

  if (state.isInitialLoading) {
    ["myKpiActiveBorrows", "myKpiOverdue", "myKpiOpenTickets", "myKpiResolvedTickets"].forEach(id => setText(id, "..."));
    const loadingBlock = getDatabaseLoadingBlockHtml("กำลังโหลดสถิติจากฐานข้อมูล...");
    ["myDashBorrowChart", "myDashTicketChart", "myDashCategoryList", "myDashDueSoonList", "myDashRecentTickets"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = loadingBlock;
    });
    return;
  }

  const selectedYear = yearSelect ? parseInt(yearSelect.value, 10) : currentYear;
  const data = getUserDashboardScopeData();

  setText("myDashScopeHint", data.scope === "mine"
    ? "แสดงเฉพาะข้อมูลที่เป็นชื่อของคุณ"
    : (data.uDept ? `แสดงข้อมูลของคุณและเพื่อนร่วมฝ่าย/แผนก ${data.uDept}` : "แสดงข้อมูลของคุณ"));

  // KPI cards
  const today = getOffsetDate(0);
  const overdue = data.activeBorrows.filter(b => b.expected_return && b.expected_return < today);
  const openTickets = data.tickets.filter(t => t.status === "Open" || t.status === "In Progress");
  const doneTickets = data.tickets.filter(t => t.status === "Resolved" || t.status === "Closed");
  setText("myKpiActiveBorrows", data.activeBorrows.length);
  setText("myKpiOverdue", overdue.length);
  setText("myKpiOpenTickets", openTickets.length);
  setText("myKpiResolvedTickets", doneTickets.length);

  // Monthly aggregation
  const monthlyBorrow = THAI_MONTHS.map(m => ({ monthName: m, borrows: 0, returned: 0 }));
  const monthlyTicket = THAI_MONTHS.map(m => ({ monthName: m, total: 0, resolved: 0 }));
  let yearBorrowTotal = 0;
  let yearTicketTotal = 0;
  let yearTicketResolved = 0;

  data.logs.forEach(l => {
    const dStr = l.borrow_date || (l.timestamp ? String(l.timestamp).split(" ")[0] : "");
    const p = String(dStr).split("-");
    if (p.length >= 2 && parseInt(p[0], 10) === selectedYear) {
      const mIdx = parseInt(p[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        monthlyBorrow[mIdx].borrows += 1;
        yearBorrowTotal += 1;
        if (l.trans_status === "Returned") monthlyBorrow[mIdx].returned += 1;
      }
    }
  });

  data.tickets.forEach(t => {
    const dStr = t.created_at ? String(t.created_at).split(" ")[0] : "";
    const p = dStr.split("-");
    if (p.length >= 2 && parseInt(p[0], 10) === selectedYear) {
      const mIdx = parseInt(p[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        monthlyTicket[mIdx].total += 1;
        yearTicketTotal += 1;
        if (t.status === "Resolved" || t.status === "Closed") {
          monthlyTicket[mIdx].resolved += 1;
          yearTicketResolved += 1;
        }
      }
    }
  });

  setText("myDashBorrowYearBadge", `รวม ${yearBorrowTotal} ครั้ง`);
  setText("myDashTicketYearBadge", `รวม ${yearTicketTotal} เคส (ปิดแล้ว ${yearTicketResolved})`);

  const renderBars = (rows, keyA, keyB, colorA, colorB, labelA, labelB) => {
    const maxVal = Math.max(1, ...rows.map(r => Math.max(r[keyA], r[keyB])));
    return rows.map(r => {
      const hA = r[keyA] > 0 ? Math.max(Math.round((r[keyA] / maxVal) * 100), 6) : 0;
      const hB = r[keyB] > 0 ? Math.max(Math.round((r[keyB] / maxVal) * 100), 6) : 0;
      return `
        <div class="flex-1 min-w-0 flex flex-col items-center justify-end h-full">
          <div class="w-full flex items-end justify-center gap-0.5 h-32">
            <div style="height: ${hA}%;" class="w-1/2 max-w-[12px] ${colorA} rounded-t relative flex justify-center" title="${r.monthName}: ${labelA} ${r[keyA]}">
              ${r[keyA] > 0 ? `<span class="text-[9px] text-slate-700 -mt-4 font-bold leading-none">${r[keyA]}</span>` : ""}
            </div>
            <div style="height: ${hB}%;" class="w-1/2 max-w-[12px] ${colorB} rounded-t relative flex justify-center" title="${r.monthName}: ${labelB} ${r[keyB]}">
              ${r[keyB] > 0 ? `<span class="text-[9px] text-slate-700 -mt-4 font-bold leading-none">${r[keyB]}</span>` : ""}
            </div>
          </div>
          <span class="text-[10px] text-slate-500 mt-1.5 whitespace-nowrap">${r.monthName}</span>
        </div>`;
    }).join("");
  };

  const borrowChart = document.getElementById("myDashBorrowChart");
  if (borrowChart) borrowChart.innerHTML = renderBars(monthlyBorrow, "borrows", "returned", "bg-amber-400", "bg-emerald-500", "ยืม", "คืนแล้ว");
  const ticketChart = document.getElementById("myDashTicketChart");
  if (ticketChart) ticketChart.innerHTML = renderBars(monthlyTicket, "total", "resolved", "bg-rose-500", "bg-emerald-500", "แจ้งซ่อม", "ปิดเคสแล้ว");

  // Ticket categories
  const catCount = {};
  data.tickets.forEach(t => { const c = t.category || "อื่นๆ"; catCount[c] = (catCount[c] || 0) + 1; });
  const catEntries = Object.entries(catCount).sort((a, b) => b[1] - a[1]);
  const catContainer = document.getElementById("myDashCategoryList");
  if (catContainer) {
    const totalT = Math.max(data.tickets.length, 1);
    catContainer.innerHTML = catEntries.length === 0
      ? '<p class="text-xs text-slate-400 py-4 text-center">ยังไม่มีข้อมูลการแจ้งซ่อม</p>'
      : catEntries.map(([cName, count]) => {
        const pct = Math.round((count / totalT) * 100);
        return `
          <div>
            <div class="flex justify-between text-xs mb-1">
              <span class="font-medium text-slate-700">${escapeHtmlSafe(cName)}</span>
              <span class="font-bold text-slate-900">${count} เคส (${pct}%)</span>
            </div>
            <div class="w-full bg-slate-100 rounded-full h-2 overflow-hidden"><div class="bg-tcc-600 h-2 rounded-full" style="width: ${pct}%"></div></div>
          </div>`;
      }).join("");
  }

  // Borrows due soon
  const dueList = document.getElementById("myDashDueSoonList");
  if (dueList) {
    const sorted = [...data.activeBorrows].sort((a, b) => String(a.expected_return || "9999").localeCompare(String(b.expected_return || "9999"))).slice(0, 5);
    dueList.innerHTML = sorted.length === 0
      ? '<p class="text-xs text-slate-400 py-4 text-center">ไม่มีรายการยืมค้างอยู่ 🎉</p>'
      : sorted.map(b => {
        const item = (state.items || []).find(i => i.item_id === b.item_id);
        const isOver = b.expected_return && b.expected_return < today;
        return `
          <div class="p-2.5 rounded-xl border ${isOver ? "border-rose-300 bg-rose-50/50" : "border-slate-200 bg-slate-50"} flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-xs font-medium text-slate-900 truncate">${escapeHtmlSafe(item?.item_name || b.item_id)}</p>
              <p class="text-[10px] text-slate-400 truncate">${escapeHtmlSafe(b.borrower_name || "-")}</p>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${isOver ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}">${isOver ? "⚠️ เกินกำหนด " : "⏳ คืน "}${escapeHtmlSafe(b.expected_return || "-")}</span>
          </div>`;
      }).join("");
  }

  // Recent tickets
  const recentContainer = document.getElementById("myDashRecentTickets");
  if (recentContainer) {
    const statusLabel = { "Open": ["เปิดเคส", "bg-blue-100 text-blue-800"], "In Progress": ["กำลังดำเนินการ", "bg-amber-100 text-amber-800"], "Pending User": ["รอข้อมูลจากผู้ใช้", "bg-purple-100 text-purple-800"], "Waiting Vendor": ["ส่งต่อผู้พัฒนาระบบ", "bg-orange-100 text-orange-800"], "Resolved": ["แก้ไขเสร็จแล้ว", "bg-emerald-100 text-emerald-800"], "Closed": ["ปิดเคสแล้ว", "bg-slate-200 text-slate-700"] };
    const recent = [...data.tickets].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))).slice(0, 5);
    recentContainer.innerHTML = recent.length === 0
      ? '<p class="text-xs text-slate-400 py-4 text-center">ยังไม่มีเคสแจ้งซ่อม</p>'
      : recent.map(t => {
        const st = statusLabel[t.status] || [t.status, "bg-slate-100 text-slate-700"];
        return `
          <div onclick="openTicketDetailModal('${escapeQuotes(t.ticket_id)}')" class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-tcc-400 cursor-pointer flex items-center justify-between gap-2 transition">
            <div class="min-w-0">
              <p class="text-xs"><span class="font-mono font-bold text-slate-700">${escapeHtmlSafe(t.ticket_id)}</span> <span class="font-medium text-slate-900">${escapeHtmlSafe(t.title || "")}</span></p>
              <p class="text-[10px] text-slate-400">${escapeHtmlSafe(String(t.created_at || "").split(" ")[0])}</p>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${st[1]}">${st[0]}</span>
          </div>`;
      }).join("");
  }
}
