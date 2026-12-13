/* 한결 사무 운영 데스크 — 화면 동작 */

(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const docs = DOCS.map((d) => ({ ...d, line: d.line.map((p) => ({ ...p })) }));
  const state = {
    view: "today",
    filter: "all",
    query: "",
    calYear: 2026,
    calMonth: 11,
    selectedDay: TODAY,
    pendingBooking: null,
    activeDocId: null,
    drawerOpen: false,
    paletteOpen: false,
    paletteIndex: 0,
    paletteItems: [],
    lastFocus: null,
  };

  const STATUS = {
    pending: { label: "내 차례", cls: "pending" },
    progress: { label: "진행 중", cls: "progress" },
    done: { label: "승인", cls: "done" },
    rejected: { label: "반려", cls: "rejected" },
  };
  const VIEW_LABEL = { today: "오늘", approvals: "결재함", calendar: "일정", rooms: "회의실" };
  const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

  const esc = (value) =>
    String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const won = (n) => {
    if (n === null || n === undefined) return "—";
    if (n >= 1e8) {
      const v = Math.round((n / 1e8) * 10) / 10;
      return `${v}억원`;
    }
    if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString("ko-KR")}만원`;
    return `${n.toLocaleString("ko-KR")}원`;
  };

  const pill = (status) => {
    const s = STATUS[status] || STATUS.progress;
    return `<span class="pill pill--${s.cls}"><span class="pill__dot" aria-hidden="true"></span>${s.label}</span>`;
  };

  const chevron = `<svg class="queue__chev" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 4.5L13.5 10 8 15.5"/></svg>`;

  const formatDate = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return `${y}. ${m}. ${d}.`;
  };

  const dateLabel = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    const wd = WEEKDAY[new Date(y, m - 1, d).getDay()];
    return `${m}월 ${d}일 ${wd}요일`;
  };

  /* ---------- 수치 애니메이션 ---------- */

  const animateNumber = (node, target, decimals = 0) => {
    if (!node) return;
    if (reduceMotion) {
      node.textContent = target.toFixed(decimals);
      return;
    }
    const from = 0;
    const duration = 620;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      node.textContent = (from + (target - from) * eased).toFixed(decimals);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ---------- 공통 수치 ---------- */

  const pendingDocs = () => docs.filter((d) => d.status === "pending");
  const dueToday = () => pendingDocs().filter((d) => d.dueDate === TODAY).length;

  const updateCounts = () => {
    const n = pendingDocs().length;
    $$("[data-pending-badge]").forEach((el) => (el.textContent = n));
    $$("[data-kpi-pending-inline], [data-kpi-pending-inline2]").forEach((el) => (el.textContent = n));
  };

  /* ---------- 오늘 ---------- */

  const renderToday = (animate = false) => {
    const kpis = {
      pending: pendingDocs().length,
      due: dueToday(),
      week: 24,
      hours: 4.2,
    };
    Object.entries(kpis).forEach(([key, value]) => {
      const node = $(`[data-kpi="${key}"]`);
      if (!node) return;
      if (animate && value > 0) animateNumber(node, value, key === "hours" ? 1 : 0);
      else node.textContent = key === "hours" ? value.toFixed(1) : value;
    });

    const queue = $("[data-queue]");
    const items = pendingDocs();
    if (!items.length) {
      queue.innerHTML = `<li class="queue-empty">결재 대기 문서가 없습니다.</li>`;
    } else {
      queue.innerHTML = items
        .map(
          (d) => `<li>
        <button class="queue__btn" type="button" data-doc="${esc(d.id)}">
          <span class="queue__no">${esc(d.id.replace("DOC-", ""))}</span>
          <span class="queue__main">
            <span class="queue__title">${esc(d.title)}</span>
            <span class="queue__sub">
              <span>${esc(d.drafter)}</span><span class="dot-sep" aria-hidden="true"></span>
              <span>${esc(d.dept)}</span><span class="dot-sep" aria-hidden="true"></span>
              <span>${esc(d.kind)}</span>
              ${d.urgent ? '<span class="tag tag--urgent"><span class="tag__dot" aria-hidden="true"></span>긴급</span>' : ""}
            </span>
          </span>
          <span class="queue__right">
            <span class="queue__due ${d.dueDate === TODAY ? "is-today" : ""}">${esc(d.dueLabel)}</span>
            ${chevron}
          </span>
        </button>
      </li>`
        )
        .join("");
    }

    const recent = docs
      .filter((d) => d.status === "done" || d.status === "rejected")
      .sort((a, b) => (b.decidedAt === "방금" ? 1 : 0) - (a.decidedAt === "방금" ? 1 : 0))
      .slice(0, 4);
    $("[data-recent]").innerHTML = recent
      .map(
        (d) => `<li>
        <button class="recent__btn" type="button" data-doc="${esc(d.id)}">
          <span>
            <span class="recent__title">${esc(d.title)}</span>
            <span class="recent__sub">${esc(d.drafter)} · ${esc(d.kind)}</span>
          </span>
          <span class="recent__right">
            <span class="recent__date">${esc(d.decidedAt || d.submitted)}</span>
            ${pill(d.status)}
          </span>
        </button>
      </li>`
      )
      .join("");

    const agenda = EVENTS.filter((e) => e.date === TODAY).sort((a, b) => a.time.localeCompare(b.time));
    $("[data-agenda]").innerHTML = agenda
      .map(
        (e) => `<li>
        <span class="agenda__time">${esc(e.time)}</span>
        <span class="agenda__rule ${e.type === "deadline" ? "is-dim" : ""}" aria-hidden="true"></span>
        <span class="agenda__body">
          <span class="agenda__title">${esc(e.title)}</span>
          <span class="agenda__where">${esc(e.where)}</span>
        </span>
      </li>`
      )
      .join("");

    const max = Math.max(...DEPT_LOAD.map((d) => d.value));
    $("[data-dept-bars]").innerHTML = DEPT_LOAD.map(
      (d) => `<li>
        <span class="bars__name">${esc(d.name)}</span>
        <span class="bars__track"><span class="bars__fill" data-w="${Math.round((d.value / max) * 100)}"></span></span>
        <span class="bars__value">${d.value}</span>
      </li>`
    ).join("");

    const fills = $$("[data-dept-bars] .bars__fill");
    if (reduceMotion) {
      fills.forEach((f) => (f.style.width = `${f.dataset.w}%`));
    } else {
      requestAnimationFrame(() => requestAnimationFrame(() => fills.forEach((f) => (f.style.width = `${f.dataset.w}%`))));
    }
  };

  /* ---------- 결재함 ---------- */

  const filteredDocs = () => {
    const q = state.query.trim().toLowerCase();
    return docs.filter((d) => {
      const matchFilter = state.filter === "all" || d.status === state.filter;
      const haystack = `${d.title} ${d.drafter} ${d.dept} ${d.id}`.toLowerCase();
      return matchFilter && (!q || haystack.includes(q));
    });
  };

  const renderApprovals = () => {
    const rows = filteredDocs();
    const tbody = $("[data-doc-rows]");
    $("[data-doc-empty]").hidden = rows.length > 0;
    $("[data-approval-count]").textContent = rows.length;

    tbody.innerHTML = rows
      .map(
        (d) => `<tr data-doc="${esc(d.id)}">
        <td class="c-no">${esc(d.id.replace("DOC-", ""))}</td>
        <td class="c-title">
          <button type="button" data-doc="${esc(d.id)}" aria-label="${esc(d.title)} 문서 열기">
            <strong>${esc(d.title)}</strong>
          </button>
        </td>
        <td class="c-drafter">${esc(d.drafter)}</td>
        <td class="c-kind">${esc(d.kind)}</td>
        <td class="c-amount num">${won(d.amount)}</td>
        <td class="c-date">${esc(d.submitted)}</td>
        <td class="c-status">${pill(d.status)}</td>
      </tr>`
      )
      .join("");
  };

  /* ---------- 서랍 ---------- */

  const renderDrawerContent = (doc) => {
    $("[data-doc-no]").textContent = doc.id;
    $("[data-doc-title]").textContent = doc.title;
    $("[data-doc-status]").innerHTML =
      pill(doc.status) + (doc.urgent && doc.status === "pending" ? '<span class="tag tag--urgent"><span class="tag__dot" aria-hidden="true"></span>긴급</span>' : "");

    const meta = [
      ["기안", `${doc.drafter} · ${doc.dept}`],
      ["구분", doc.kind],
      ["금액", won(doc.amount)],
      ["상신일", doc.submitted],
      ["마감", doc.dueLabel],
    ];
    $("[data-doc-meta]").innerHTML = meta
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd class="${k === "금액" || k === "상신일" ? "mono" : ""}">${esc(v)}</dd>`)
      .join("");

    const stateLabel = { done: "완료", active: "진행", wait: "대기", rejected: "반려" };
    $("[data-doc-line]").innerHTML = doc.line
      .map(
        (p) => `<li>
        <span class="line__badge" aria-hidden="true">${esc(p.name.charAt(0))}</span>
        <span><span class="line__name">${esc(p.name)}</span><span class="line__role">${esc(p.role)}</span></span>
        <span class="line__state ${p.state === "active" ? "is-active" : p.state === "done" ? "is-done" : ""}">${stateLabel[p.state] || ""}</span>
      </li>`
      )
      .join("");

    $("[data-doc-body]").innerHTML = `<p class="doc-body__lead">${esc(doc.lead)}</p>${doc.body
      .map((p) => `<p>${esc(p)}</p>`)
      .join("")}`;

    $("[data-doc-files]").innerHTML = doc.files
      .map(([name, size]) => `<li>${esc(name)}<span>${esc(size)}</span></li>`)
      .join("");

    const opinionBlock = $("[data-opinion-block]");
    const opinion = $("[data-opinion]");
    opinionBlock.hidden = doc.status !== "pending";
    opinion.value = "";
    opinion.removeAttribute("aria-invalid");
    const oldError = $(".field-error");
    if (oldError) oldError.remove();

    const actions = $("[data-doc-actions]");
    if (doc.status === "pending") {
      actions.innerHTML = `
        <button class="btn btn--ghost" type="button" data-act="reject">반려</button>
        <button class="btn btn--primary" type="button" data-act="approve">승인</button>`;
    } else if (doc.status === "progress") {
      actions.innerHTML = `<p class="verdict"><span class="verdict__dot" aria-hidden="true"></span>결재가 진행 중입니다. 내 차례가 아닙니다.</p>`;
    } else if (doc.status === "done") {
      actions.innerHTML = `<p class="verdict"><span class="verdict__dot" aria-hidden="true"></span><strong>승인 완료</strong> · ${esc(doc.decidedAt || "—")}</p>`;
    } else {
      actions.innerHTML = `<p class="verdict verdict--rejected"><span class="verdict__dot" aria-hidden="true"></span><strong>반려 처리</strong> · ${esc(doc.decidedAt || "—")}</p>`;
    }
  };

  const lockBody = () => {
    document.body.style.overflow = state.drawerOpen || state.paletteOpen ? "hidden" : "";
  };

  const openDoc = (id, opener) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    state.activeDocId = id;
    state.lastFocus = opener || document.activeElement;
    renderDrawerContent(doc);
    const drawer = $("[data-drawer]");
    const scrim = $("[data-scrim]");
    drawer.hidden = false;
    scrim.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      drawer.classList.add("is-open");
      scrim.classList.add("is-open");
    });
    state.drawerOpen = true;
    lockBody();
    $("[data-drawer] .drawer__body").scrollTop = 0;
  };

  const closeDrawer = () => {
    const drawer = $("[data-drawer]");
    const scrim = $("[data-scrim]");
    drawer.classList.remove("is-open");
    scrim.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    state.drawerOpen = false;
    state.activeDocId = null;
    lockBody();
    window.setTimeout(() => {
      if (!state.drawerOpen) {
        drawer.hidden = true;
        scrim.hidden = true;
      }
    }, 260);
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus();
  };

  const decide = (id, decision) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc || doc.status !== "pending") return;

    if (decision === "reject") {
      const opinion = $("[data-opinion]");
      if (!opinion.value.trim()) {
        let error = $(".field-error");
        if (!error) {
          error = document.createElement("p");
          error.className = "field-error";
          error.textContent = "반려 사유를 입력해 주세요.";
          $("[data-opinion-block]").appendChild(error);
        }
        opinion.setAttribute("aria-invalid", "true");
        opinion.focus();
        return;
      }
    }

    doc.status = decision === "approve" ? "done" : "rejected";
    doc.decidedAt = "방금";
    doc.line = doc.line.map((p) =>
      p.name === "김서연" ? { ...p, state: decision === "approve" ? "done" : "rejected" } : p
    );

    renderDrawerContent(doc);
    $("[data-drawer] .drawer__body").scrollTop = 0;
    updateCounts();
    if (state.view === "today") renderToday(false);
    if (state.view === "approvals") renderApprovals();
  };

  /* ---------- 일정 ---------- */

  const pad = (n) => String(n).padStart(2, "0");
  const isoOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

  const renderDayPanel = () => {
    const items = EVENTS.filter((e) => e.date === state.selectedDay).sort((a, b) => a.time.localeCompare(b.time));
    $("[data-day-title]").textContent = dateLabel(state.selectedDay);
    $("[data-day-count]").textContent = `${items.length}건`;
    $("[data-day-list]").innerHTML = items.length
      ? items
          .map(
            (e) => `<li class="day-item">
          <span class="day-item__time">${esc(e.time)}</span>
          <span>
            <span class="day-item__title">${esc(e.title)}</span>
            <span class="day-item__where">${esc(e.where)}</span>
          </span>
        </li>`
          )
          .join("")
      : `<li class="day-empty">이 날짜에 등록된 일정이 없습니다.</li>`;
  };

  const renderCalendar = () => {
    const { calYear: y, calMonth: m } = state;
    $("[data-month-label]").textContent = `${y}년 ${m + 1}월`;

    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;

    const cells = [];
    for (let i = 0; i < total; i += 1) {
      const dayNum = i - offset + 1;
      const cellDate = new Date(y, m, dayNum);
      const iso = isoOf(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate());
      const outside = dayNum < 1 || dayNum > daysInMonth;
      const weekday = cellDate.getDay();
      const events = EVENTS.filter((e) => e.date === iso);

      const classes = ["cal-cell"];
      if (outside) classes.push("is-outside");
      if (iso === TODAY) classes.push("is-today");
      if (iso === state.selectedDay) classes.push("is-selected");
      if (weekday === 6) classes.push("is-sat");
      if (weekday === 0) classes.push("is-sun");

      const shown = events.slice(0, 2);
      const eventHtml = shown
        .map((e) => `<span class="cal-event cal-event--${esc(e.type)}">${esc(e.title)}</span>`)
        .join("");
      const more = events.length > shown.length ? `<span class="cal-more">+${events.length - shown.length}</span>` : "";

      cells.push(
        `<button class="${classes.join(" ")}" type="button" data-date="${iso}" ${
          outside ? "disabled" : ""
        } aria-label="${cellDate.getMonth() + 1}월 ${cellDate.getDate()}일, 일정 ${events.length}건" ${
          iso === state.selectedDay ? 'aria-pressed="true"' : 'aria-pressed="false"'
        }>
          <span class="cal-cell__num"><span>${cellDate.getDate()}</span></span>
          <span class="cal-events">${eventHtml}${more}</span>
        </button>`
      );
    }

    $("[data-calendar]").innerHTML = cells.join("");
    renderDayPanel();
  };

  const changeMonth = (delta) => {
    const next = new Date(state.calYear, state.calMonth + delta, 1);
    state.calYear = next.getFullYear();
    state.calMonth = next.getMonth();
    const prefix = `${state.calYear}-${pad(state.calMonth + 1)}`;
    const firstEvent = EVENTS.find((e) => e.date.startsWith(prefix));
    if (!state.selectedDay.startsWith(prefix)) {
      state.selectedDay = firstEvent ? firstEvent.date : `${prefix}-01`;
    }
    renderCalendar();
  };

  /* ---------- 회의실 ---------- */

  const roomName = (id) => (ROOMS.find((r) => r.id === id) || {}).name || id;

  const renderRooms = () => {
    const scroller = $("[data-rooms]");
    const keepLeft = scroller.scrollLeft;

    const head = `<div class="room-row room-row--head">
      <div class="room-head">회의실</div>
      ${ROOM_HOURS.map((h) => `<div>${pad(h)}:00</div>`).join("")}
    </div>`;

    const rows = ROOMS.map((room) => {
      const slots = ROOM_HOURS.map((hour) => {
        const booking = BOOKINGS.find((b) => b.room === room.id && b.hour === hour);
        const picked =
          state.pendingBooking &&
          state.pendingBooking.room === room.id &&
          state.pendingBooking.hour === hour;

        if (picked) {
          return `<button class="slot slot--picked" type="button" data-room="${room.id}" data-hour="${hour}" aria-label="${room.name} ${pad(hour)}:00 선택됨">
            <strong>선택</strong><span>${pad(hour)}:00–${pad(hour + 1)}:00</span>
          </button>`;
        }
        if (booking) {
          const cls = booking.mine ? "slot--mine" : "slot--taken";
          return `<button class="slot ${cls}" type="button" disabled aria-label="${room.name} ${pad(hour)}:00 사용 중, ${booking.purpose}, ${booking.owner}">
            <strong>${booking.mine ? "내 예약" : esc(booking.purpose)}</strong><span>${esc(booking.owner)}</span>
          </button>`;
        }
        return `<button class="slot slot--free" type="button" data-room="${room.id}" data-hour="${hour}" aria-label="${room.name} ${pad(hour)}:00 예약 가능">
          <span class="slot__hint">예약</span>
        </button>`;
      }).join("");

      return `<div class="room-row">
        <div class="room-name"><strong>${esc(room.name)}</strong><span>${esc(room.meta)}</span></div>
        ${slots}
      </div>`;
    });

    scroller.innerHTML = head + rows.join("");
    scroller.scrollLeft = keepLeft;

    const bar = $("[data-reserve-bar]");
    bar.hidden = !state.pendingBooking;
    if (state.pendingBooking) {
      const { hour, room } = state.pendingBooking;
      $("[data-reserve-summary]").textContent = `${pad(hour)}:00–${pad(hour + 1)}:00 · ${roomName(room)}`;
    }
  };

  /* ---------- 검색 팔레트 ---------- */

  const paletteSource = () => {
    const views = Object.entries(VIEW_LABEL).map(([view, label]) => ({
      type: "view",
      id: view,
      label,
      meta: "화면 이동",
      side: "",
    }));
    const docItems = docs.map((d) => ({
      type: "doc",
      id: d.id,
      label: d.title,
      meta: `${d.drafter} · ${d.id.replace("DOC-", "")}`,
      side: STATUS[d.status].label,
    }));
    return [...views, ...docItems];
  };

  const renderPalette = (query) => {
    const q = query.trim().toLowerCase();
    const all = paletteSource();
    const items = q
      ? all.filter((it) => `${it.label} ${it.meta}`.toLowerCase().includes(q))
      : all.slice(0, 4).concat(all.slice(4, 10));

    state.paletteItems = items;
    if (state.paletteIndex >= items.length) state.paletteIndex = 0;

    const list = $("[data-palette-list]");
    if (!items.length) {
      list.innerHTML = `<li class="palette__none">일치하는 문서나 화면이 없습니다.</li>`;
      return;
    }
    list.innerHTML = items
      .map(
        (it, i) => `<li>
        <button type="button" data-pal-index="${i}" class="${i === state.paletteIndex ? "is-active" : ""}">
          <span class="p-kind">${it.type === "view" ? "이동" : "문서"}</span>
          <span class="p-text">${esc(it.label)}</span>
          <span class="p-side">${esc(it.side || it.meta)}</span>
        </button>
      </li>`
      )
      .join("");
  };

  const openPalette = () => {
    state.lastFocus = document.activeElement;
    state.paletteOpen = true;
    const palette = $("[data-palette]");
    const scrim = $("[data-palette-scrim]");
    palette.hidden = false;
    scrim.hidden = false;
    state.paletteIndex = 0;
    const input = $("[data-palette-input]");
    input.value = "";
    renderPalette("");
    requestAnimationFrame(() => {
      palette.classList.add("is-open");
      scrim.classList.add("is-open");
    });
    lockBody();
    input.focus();
  };

  const closePalette = (restore = true) => {
    state.paletteOpen = false;
    const palette = $("[data-palette]");
    const scrim = $("[data-palette-scrim]");
    palette.classList.remove("is-open");
    scrim.classList.remove("is-open");
    lockBody();
    window.setTimeout(() => {
      if (!state.paletteOpen) {
        palette.hidden = true;
        scrim.hidden = true;
      }
    }, 220);
    if (restore && state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus();
  };

  const choosePaletteItem = (item) => {
    if (!item) return;
    const opener = $("[data-open-palette]");
    if (item.type === "view") {
      setView(item.id);
      closePalette();
    } else {
      closePalette(false);
      setView("approvals");
      openDoc(item.id, opener);
    }
  };

  /* ---------- 화면 전환 ---------- */

  const setView = (view) => {
    if (!VIEW_LABEL[view]) return;
    state.view = view;
    $$("[data-section]").forEach((section) => {
      const current = section.dataset.section === view;
      section.hidden = !current;
      section.classList.toggle("is-current", current);
    });
    $$(".nav-item").forEach((item) => {
      const active = item.dataset.view === view;
      item.classList.toggle("is-active", active);
      if (active) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    $("[data-crumb]").textContent = VIEW_LABEL[view];
    $(".main").scrollTop = 0;
    window.scrollTo({ top: 0 });

    if (view === "today") renderToday(false);
    if (view === "approvals") renderApprovals();
    if (view === "calendar") renderCalendar();
    if (view === "rooms") renderRooms();
  };

  /* ---------- 이벤트 연결 ---------- */

  const init = () => {
    const dateNode = $("[data-today-label]");
    if (dateNode) dateNode.textContent = `${formatDate(TODAY)} ${WEEKDAY[new Date(2026, 11, 13).getDay()]}`;

    $$(".nav-item").forEach((item) => item.addEventListener("click", () => setView(item.dataset.view)));
    $$("[data-goto]").forEach((btn) => btn.addEventListener("click", () => setView(btn.dataset.goto)));

    const main = $(".main");
    main.addEventListener("click", (event) => {
      if (state.view === "today") {
        const docBtn = event.target.closest("[data-queue] [data-doc], [data-recent] [data-doc]");
        if (docBtn) openDoc(docBtn.dataset.doc, docBtn);
      }
    });

    const rows = $("[data-doc-rows]");
    rows.addEventListener("click", (event) => {
      const target = event.target.closest("[data-doc]");
      const opener = event.target.closest("button[data-doc]") || event.target.closest("tr");
      if (target) openDoc(target.dataset.doc, opener);
    });

    $("[data-drawer-close]").addEventListener("click", closeDrawer);
    $("[data-scrim]").addEventListener("click", closeDrawer);

    $("[data-doc-actions]").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-act]");
      if (!btn || !state.activeDocId) return;
      decide(state.activeDocId, btn.dataset.act);
    });

    $$(".segment").forEach((seg) =>
      seg.addEventListener("click", () => {
        state.filter = seg.dataset.filter;
        $$(".segment").forEach((s) => {
          const active = s === seg;
          s.classList.toggle("is-active", active);
          s.setAttribute("aria-selected", String(active));
        });
        renderApprovals();
      })
    );

    $("[data-doc-search]").addEventListener("input", (event) => {
      state.query = event.target.value;
      renderApprovals();
    });

    $$("[data-month]").forEach((btn) =>
      btn.addEventListener("click", () => changeMonth(btn.dataset.month === "next" ? 1 : -1))
    );

    $("[data-calendar]").addEventListener("click", (event) => {
      const cell = event.target.closest("[data-date]");
      if (!cell || cell.disabled) return;
      state.selectedDay = cell.dataset.date;
      renderCalendar();
    });

    $("[data-rooms]").addEventListener("click", (event) => {
      const slot = event.target.closest(".slot--free, .slot--picked");
      if (!slot) return;
      const room = slot.dataset.room;
      const hour = Number(slot.dataset.hour);
      if (slot.classList.contains("slot--picked")) {
        state.pendingBooking = null;
      } else {
        state.pendingBooking = { room, hour };
      }
      renderRooms();
    });

    $("[data-reserve-confirm]").addEventListener("click", () => {
      if (!state.pendingBooking) return;
      BOOKINGS.push({ ...state.pendingBooking, purpose: "내 예약", owner: "김서연", mine: true });
      state.pendingBooking = null;
      renderRooms();
    });
    $("[data-reserve-cancel]").addEventListener("click", () => {
      state.pendingBooking = null;
      renderRooms();
    });

    $("[data-open-palette]").addEventListener("click", openPalette);
    $("[data-palette-scrim]").addEventListener("click", () => closePalette());
    $("[data-palette-list]").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-pal-index]");
      if (!btn) return;
      choosePaletteItem(state.paletteItems[Number(btn.dataset.palIndex)]);
    });

    const paletteInput = $("[data-palette-input]");
    paletteInput.addEventListener("input", (event) => {
      state.paletteIndex = 0;
      renderPalette(event.target.value);
    });
    paletteInput.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!state.paletteItems.length) return;
        const dir = event.key === "ArrowDown" ? 1 : -1;
        state.paletteIndex =
          (state.paletteIndex + dir + state.paletteItems.length) % state.paletteItems.length;
        renderPalette(paletteInput.value);
        const active = $(".palette__list .is-active");
        if (active) active.scrollIntoView({ block: "nearest" });
      }
      if (event.key === "Enter") {
        event.preventDefault();
        choosePaletteItem(state.paletteItems[state.paletteIndex]);
      }
    });

    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (state.paletteOpen) closePalette();
        else openPalette();
        return;
      }
      if (event.key === "Escape") {
        if (state.paletteOpen) {
          event.preventDefault();
          closePalette();
        } else if (state.drawerOpen) {
          event.preventDefault();
          closeDrawer();
        }
      }
    });

    renderToday(true);
    updateCounts();
    renderApprovals();
    renderRooms();
    renderCalendar();
  };

  init();
})();
