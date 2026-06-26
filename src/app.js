const STORAGE_KEY = "tournament-travel-tracker-state";
const DB_NAME = "tournament-travel-tracker";
const DB_VERSION = 1;
const RECEIPT_STORE = "reservationReceipts";
const API_BASE = "/api";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const ESSENTIAL_TYPES = ["Hotel", "Car rental"];

const state = {
  tournaments: [],
  reservations: [],
  activeView: "dashboard",
  tournament: "all",
  type: "all",
  search: "",
};

const els = {
  tabs: [...document.querySelectorAll(".tab")],
  views: {
    dashboard: document.querySelector("#dashboardView"),
    tournaments: document.querySelector("#tournamentsView"),
    reservations: document.querySelector("#reservationsView"),
  },
  viewTitle: document.querySelector("#viewTitle"),
  tournamentFilter: document.querySelector("#tournamentFilter"),
  typeFilter: document.querySelector("#typeFilter"),
  searchInput: document.querySelector("#searchInput"),
  upcomingCount: document.querySelector("#upcomingCount"),
  bookedCount: document.querySelector("#bookedCount"),
  missingCount: document.querySelector("#missingCount"),
  totalCost: document.querySelector("#totalCost"),
  readinessList: document.querySelector("#readinessList"),
  tournamentCards: document.querySelector("#tournamentCards"),
  reservationRows: document.querySelector("#reservationRows"),
  addTournamentButton: document.querySelector("#addTournamentButton"),
  addReservationButton: document.querySelector("#addReservationButton"),
  exportCsvButton: document.querySelector("#exportCsvButton"),
  exportJsonButton: document.querySelector("#exportJsonButton"),
  exportPackageButton: document.querySelector("#exportPackageButton"),
  importButton: document.querySelector("#importButton"),
  importFile: document.querySelector("#importFile"),
  resetButton: document.querySelector("#resetButton"),
  tournamentDialog: document.querySelector("#tournamentDialog"),
  tournamentForm: document.querySelector("#tournamentForm"),
  tournamentDialogTitle: document.querySelector("#tournamentDialogTitle"),
  deleteTournamentButton: document.querySelector("#deleteTournamentButton"),
  closeTournamentDialogButton: document.querySelector("#closeTournamentDialogButton"),
  cancelTournamentDialogButton: document.querySelector("#cancelTournamentDialogButton"),
  reservationDialog: document.querySelector("#reservationDialog"),
  reservationForm: document.querySelector("#reservationForm"),
  reservationDialogTitle: document.querySelector("#reservationDialogTitle"),
  deleteReservationButton: document.querySelector("#deleteReservationButton"),
  closeReservationDialogButton: document.querySelector("#closeReservationDialogButton"),
  cancelReservationDialogButton: document.querySelector("#cancelReservationDialogButton"),
  receiptInput: document.querySelector("#receiptInput"),
  attachReceiptButton: document.querySelector("#attachReceiptButton"),
  viewReceiptButton: document.querySelector("#viewReceiptButton"),
  removeReceiptButton: document.querySelector("#removeReceiptButton"),
  receiptStatus: document.querySelector("#receiptStatus"),
  extractionStatus: document.querySelector("#extractionStatus"),
  tournamentFields: {
    id: document.querySelector("#tournamentId"),
    name: document.querySelector("#tournamentNameInput"),
    team: document.querySelector("#teamInput"),
    location: document.querySelector("#locationInput"),
    venue: document.querySelector("#venueInput"),
    startDate: document.querySelector("#startDateInput"),
    endDate: document.querySelector("#endDateInput"),
    notes: document.querySelector("#tournamentNotesInput"),
  },
  reservationFields: {
    id: document.querySelector("#reservationId"),
    tournamentId: document.querySelector("#reservationTournamentInput"),
    type: document.querySelector("#reservationTypeInput"),
    provider: document.querySelector("#providerInput"),
    confirmation: document.querySelector("#confirmationInput"),
    startDate: document.querySelector("#reservationStartInput"),
    endDate: document.querySelector("#reservationEndInput"),
    status: document.querySelector("#statusInput"),
    cost: document.querySelector("#costInput"),
    details: document.querySelector("#detailsInput"),
  },
};

let receiptDbPromise;
let activeReceipt = null;
let serverStorageAvailable = false;

async function loadInitialData() {
  try {
    const response = await fetch(`${API_BASE}/state`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      state.tournaments = data.tournaments || [];
      state.reservations = data.reservations || [];
      serverStorageAvailable = true;
      return;
    }
  } catch (error) {
    serverStorageAvailable = false;
  }

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    Object.assign(state, JSON.parse(saved));
    return;
  }

  if (window.TRAVEL_TRACKER_SEED) {
    state.tournaments = window.TRAVEL_TRACKER_SEED.tournaments || [];
    state.reservations = window.TRAVEL_TRACKER_SEED.reservations || [];
    return;
  }

  state.tournaments = [
    {
      id: "sample-1",
      name: "Summer Slam Classic",
      team: "12U Baseball",
      location: "Phoenix, AZ",
      venue: "Desert Sports Complex",
      startDate: "2026-07-10",
      endDate: "2026-07-12",
      notes: "Pool play starts Friday afternoon.",
    },
  ];
  state.reservations = [
    {
      id: "sample-hotel",
      tournamentId: "sample-1",
      type: "Hotel",
      provider: "Hampton Inn Phoenix",
      confirmation: "HTL48219",
      startDate: "2026-07-09",
      endDate: "2026-07-12",
      status: "Booked",
      cost: 612.3,
      details: "Two queen room. Free cancellation until July 7.",
      receipt: null,
    },
    {
      id: "sample-car",
      tournamentId: "sample-1",
      type: "Car rental",
      provider: "",
      confirmation: "",
      startDate: "2026-07-09",
      endDate: "2026-07-12",
      status: "Needed",
      cost: 0,
      details: "Need SUV or minivan.",
      receipt: null,
    },
  ];
}

async function persist() {
  if (serverStorageAvailable) {
    try {
      await fetch(`${API_BASE}/state`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournaments: state.tournaments,
          reservations: state.reservations,
        }),
      });
      return;
    } catch (error) {
      console.warn("Unable to save to shared server storage. Falling back to this browser.", error);
      serverStorageAvailable = false;
    }
  }

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      tournaments: state.tournaments,
      reservations: state.reservations,
      activeView: state.activeView,
      tournament: state.tournament,
      type: state.type,
      search: state.search,
    }),
  );
}

function openReceiptDb() {
  if (receiptDbPromise) return receiptDbPromise;
  receiptDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECEIPT_STORE)) {
        db.createObjectStore(RECEIPT_STORE, { keyPath: "reservationId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return receiptDbPromise;
}

async function getReceipt(reservationId) {
  if (serverStorageAvailable) {
    const response = await fetch(`${API_BASE}/receipts/${encodeURIComponent(reservationId)}`, { cache: "no-store" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Unable to load receipt from shared storage.");
    return receiptFromServer(await response.json());
  }

  const db = await openReceiptDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECEIPT_STORE, "readonly");
    const request = tx.objectStore(RECEIPT_STORE).get(reservationId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function getAllReceipts(includeData = false) {
  if (serverStorageAvailable) {
    const response = await fetch(`${API_BASE}/receipts${includeData ? "?includeData=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load receipts from shared storage.");
    const receipts = await response.json();
    return Promise.all(receipts.map(receiptFromServer));
  }

  const db = await openReceiptDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECEIPT_STORE, "readonly");
    const request = tx.objectStore(RECEIPT_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function putReceipt(receipt) {
  if (serverStorageAvailable) {
    const dataUrl = receipt.dataUrl || (receipt.blob ? await blobToDataUrl(receipt.blob) : "");
    const response = await fetch(`${API_BASE}/receipts/${encodeURIComponent(receipt.reservationId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reservationId: receipt.reservationId,
        fileName: receipt.fileName,
        type: receipt.type,
        size: receipt.size,
        attachedAt: receipt.attachedAt,
        extracted: receipt.extracted || null,
        dataUrl,
      }),
    });
    if (!response.ok) throw new Error("Unable to save receipt to shared storage.");
    return;
  }

  const db = await openReceiptDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECEIPT_STORE, "readwrite");
    tx.objectStore(RECEIPT_STORE).put(receipt);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteReceipt(reservationId) {
  if (serverStorageAvailable) {
    const response = await fetch(`${API_BASE}/receipts/${encodeURIComponent(reservationId)}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error("Unable to delete receipt from shared storage.");
    return;
  }

  const db = await openReceiptDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECEIPT_STORE, "readwrite");
    tx.objectStore(RECEIPT_STORE).delete(reservationId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearReceipts() {
  if (serverStorageAvailable) {
    const response = await fetch(`${API_BASE}/receipts`, { method: "DELETE" });
    if (!response.ok) throw new Error("Unable to clear shared receipts.");
    return;
  }

  const db = await openReceiptDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECEIPT_STORE, "readwrite");
    tx.objectStore(RECEIPT_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function hydrateReceiptFlags() {
  const receipts = await getAllReceipts();
  const ids = new Set(receipts.map((receipt) => receipt.reservationId));
  state.reservations = state.reservations.map((reservation) => {
    if (ids.has(reservation.id)) return { ...reservation, receipt: reservation.receipt || { fileName: "Receipt attached" } };
    if (reservation.receipt) {
      const next = { ...reservation };
      delete next.receipt;
      return next;
    }
    return reservation;
  });
}

async function receiptFromServer(receipt) {
  return {
    reservationId: receipt.reservationId,
    fileName: receipt.fileName,
    type: receipt.type || "application/octet-stream",
    size: receipt.size || 0,
    attachedAt: receipt.attachedAt,
    extracted: receipt.extracted || null,
    dataUrl: receipt.dataUrl || "",
    blob: receipt.dataUrl ? dataUrlToBlob(receipt.dataUrl, receipt.type) : null,
  };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl, fallbackType = "application/octet-stream") {
  const [header, encoded] = String(dataUrl).split(",");
  if (!encoded) return null;
  const type = header.match(/^data:([^;]+);base64$/)?.[1] || fallbackType;
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type });
}

function tournamentById(id) {
  return state.tournaments.find((tournament) => tournament.id === id);
}

function filteredReservations() {
  const query = state.search.trim().toLowerCase();
  return state.reservations
    .filter((reservation) => state.tournament === "all" || reservation.tournamentId === state.tournament)
    .filter((reservation) => state.type === "all" || reservation.type === state.type)
    .filter((reservation) => {
      if (!query) return true;
      const tournament = tournamentById(reservation.tournamentId);
      return [
        tournament?.name,
        tournament?.location,
        reservation.type,
        reservation.provider,
        reservation.confirmation,
        reservation.status,
        reservation.details,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    })
    .sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
}

function renderFilters() {
  const tournaments = [...state.tournaments].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const types = [...new Set(state.reservations.map((reservation) => reservation.type).filter(Boolean))].sort();

  els.tournamentFilter.innerHTML = [
    `<option value="all">All tournaments</option>`,
    ...tournaments.map((tournament) => `<option value="${escapeHtml(tournament.id)}">${escapeHtml(tournament.name)}</option>`),
  ].join("");
  els.typeFilter.innerHTML = [
    `<option value="all">All types</option>`,
    ...types.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`),
  ].join("");

  els.tournamentFilter.value = state.tournaments.some((tournament) => tournament.id === state.tournament) ? state.tournament : "all";
  els.typeFilter.value = types.includes(state.type) ? state.type : "all";
  els.searchInput.value = state.search;
}

function renderMetrics() {
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = state.tournaments.filter((tournament) => tournament.endDate >= today);
  const booked = state.reservations.filter((reservation) => reservation.status === "Booked");
  const total = state.reservations.reduce((sum, reservation) => sum + Number(reservation.cost || 0), 0);
  const missing = upcoming.reduce((sum, tournament) => sum + missingTypes(tournament).length, 0);

  els.upcomingCount.textContent = String(upcoming.length);
  els.bookedCount.textContent = String(booked.length);
  els.missingCount.textContent = String(missing);
  els.totalCost.textContent = money.format(total);
}

function missingTypes(tournament) {
  const reservations = state.reservations.filter((reservation) => reservation.tournamentId === tournament.id);
  return ESSENTIAL_TYPES.filter((type) => !reservations.some((reservation) => reservation.type === type && reservation.status === "Booked"));
}

function renderReadiness() {
  const tournaments = [...state.tournaments].sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (!tournaments.length) {
    els.readinessList.innerHTML = `<div class="empty-state">Add a tournament to start tracking travel.</div>`;
    return;
  }

  els.readinessList.innerHTML = tournaments
    .map((tournament) => {
      const reservations = state.reservations.filter((reservation) => reservation.tournamentId === tournament.id);
      const missing = missingTypes(tournament);
      const total = reservations.reduce((sum, reservation) => sum + Number(reservation.cost || 0), 0);
      return `
        <article class="readiness-row">
          <div>
            <h3>${escapeHtml(tournament.name)}</h3>
            <p>${escapeHtml(tournament.location)} · ${formatDateRange(tournament.startDate, tournament.endDate)}</p>
          </div>
          <div class="status-stack">
            ${renderStatusPill(missing.length ? `${missing.join(", ")} needed` : "Ready", missing.length ? "Needed" : "Booked")}
            <span>${reservations.length} reservations · ${money.format(total)}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderTournamentCards() {
  const tournaments = [...state.tournaments].sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (!tournaments.length) {
    els.tournamentCards.innerHTML = `<div class="empty-state">No tournaments yet.</div>`;
    return;
  }

  els.tournamentCards.innerHTML = tournaments
    .map((tournament) => {
      const reservations = state.reservations.filter((reservation) => reservation.tournamentId === tournament.id);
      const missing = missingTypes(tournament);
      return `
        <article class="tournament-card">
          <div class="card-heading">
            <div>
              <h3>${escapeHtml(tournament.name)}</h3>
              <p>${escapeHtml(tournament.team || "Team")} · ${escapeHtml(tournament.location)}</p>
            </div>
            <button class="edit-row" data-edit-tournament="${escapeHtml(tournament.id)}" type="button">Edit</button>
          </div>
          <dl>
            <dt>Dates</dt><dd>${formatDateRange(tournament.startDate, tournament.endDate)}</dd>
            <dt>Venue</dt><dd>${escapeHtml(tournament.venue || "-")}</dd>
            <dt>Travel</dt><dd>${missing.length ? escapeHtml(`${missing.join(", ")} needed`) : "Hotel and car booked"}</dd>
          </dl>
          <div class="mini-reservations">
            ${reservations.length ? reservations.map(renderMiniReservation).join("") : `<span class="muted">No reservations linked yet.</span>`}
          </div>
          ${tournament.notes ? `<p class="notes">${escapeHtml(tournament.notes)}</p>` : ""}
        </article>
      `;
    })
    .join("");
}

function renderMiniReservation(reservation) {
  return `
    <button class="mini-reservation" data-edit-reservation="${escapeHtml(reservation.id)}" type="button">
      <span>${escapeHtml(reservation.type)}</span>
      ${renderStatusPill(reservation.status || "Needed", reservation.status || "Needed")}
    </button>
  `;
}

function renderReservationRows(reservations) {
  if (!reservations.length) {
    els.reservationRows.innerHTML = `<tr><td class="empty-state" colspan="9">No reservations match the current filters.</td></tr>`;
    return;
  }

  els.reservationRows.innerHTML = reservations
    .map((reservation) => {
      const tournament = tournamentById(reservation.tournamentId);
      return `
        <tr>
          <td><strong>${escapeHtml(tournament?.name || "Unlinked")}</strong><br><span class="muted">${escapeHtml(tournament?.location || "")}</span></td>
          <td>${escapeHtml(reservation.type)}</td>
          <td>${escapeHtml(reservation.provider || "-")}</td>
          <td>${formatDateRange(reservation.startDate, reservation.endDate)}</td>
          <td>${escapeHtml(reservation.confirmation || "-")}</td>
          <td>${renderStatusPill(reservation.status || "Needed", reservation.status || "Needed")}</td>
          <td>${reservation.receipt ? `<span class="receipt-pill">Attached</span>` : `<span class="muted">None</span>`}</td>
          <td class="amount">${reservation.cost ? money.format(Number(reservation.cost)) : "-"}</td>
          <td class="row-actions"><button class="edit-row" data-edit-reservation="${escapeHtml(reservation.id)}" type="button">Edit</button></td>
        </tr>
      `;
    })
    .join("");
}

function renderStatusPill(label, status) {
  const kind = String(status || "").toLowerCase().replace(/\s+/g, "-");
  return `<span class="status-pill ${escapeHtml(kind)}">${escapeHtml(label)}</span>`;
}

function renderView() {
  els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === state.activeView));
  Object.entries(els.views).forEach(([view, element]) => element.classList.toggle("is-active", view === state.activeView));
  els.viewTitle.textContent = {
    dashboard: "Dashboard",
    tournaments: "Tournaments",
    reservations: "Reservations",
  }[state.activeView];
}

function render() {
  renderFilters();
  renderReservationTournamentOptions();
  renderMetrics();
  renderReadiness();
  renderTournamentCards();
  renderReservationRows(filteredReservations());
  renderView();
  persist();
}

function renderReservationTournamentOptions() {
  const options = state.tournaments
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((tournament) => `<option value="${escapeHtml(tournament.id)}">${escapeHtml(tournament.name)}</option>`);
  els.reservationFields.tournamentId.innerHTML = options.join("");
}

function openTournamentDialog(tournament = null) {
  els.tournamentForm.reset();
  els.tournamentFields.id.value = tournament?.id || "";
  els.tournamentFields.name.value = tournament?.name || "";
  els.tournamentFields.team.value = tournament?.team || "";
  els.tournamentFields.location.value = tournament?.location || "";
  els.tournamentFields.venue.value = tournament?.venue || "";
  els.tournamentFields.startDate.value = tournament?.startDate || new Date().toISOString().slice(0, 10);
  els.tournamentFields.endDate.value = tournament?.endDate || new Date().toISOString().slice(0, 10);
  els.tournamentFields.notes.value = tournament?.notes || "";
  els.tournamentDialogTitle.textContent = tournament ? "Edit Tournament" : "New Tournament";
  els.deleteTournamentButton.hidden = !tournament;
  els.tournamentDialog.showModal();
}

async function openReservationDialog(reservation = null) {
  if (!state.tournaments.length) {
    openTournamentDialog();
    return;
  }

  els.reservationForm.reset();
  renderReservationTournamentOptions();
  els.reservationFields.id.value = reservation?.id || "";
  els.reservationFields.tournamentId.value = reservation?.tournamentId || (state.tournament !== "all" ? state.tournament : state.tournaments[0].id);
  if (!state.tournaments.some((tournament) => tournament.id === els.reservationFields.tournamentId.value)) {
    els.reservationFields.tournamentId.value = state.tournaments[0].id;
  }
  els.reservationFields.type.value = reservation?.type || "Hotel";
  els.reservationFields.provider.value = reservation?.provider || "";
  els.reservationFields.confirmation.value = reservation?.confirmation || "";
  els.reservationFields.startDate.value = reservation?.startDate || "";
  els.reservationFields.endDate.value = reservation?.endDate || "";
  els.reservationFields.status.value = reservation?.status || "Booked";
  els.reservationFields.cost.value = reservation?.cost ?? "";
  els.reservationFields.details.value = reservation?.details || "";
  els.reservationDialogTitle.textContent = reservation ? "Edit Reservation" : "New Reservation";
  els.deleteReservationButton.hidden = !reservation;
  activeReceipt = reservation?.id ? await getReceipt(reservation.id) : null;
  updateReceiptStatus(activeReceipt);
  updateExtractionStatus("");
  els.reservationDialog.showModal();
}

function saveTournament(event) {
  event.preventDefault();
  const id = els.tournamentFields.id.value || `tournament-${crypto.randomUUID()}`;
  const next = {
    id,
    name: els.tournamentFields.name.value.trim(),
    team: els.tournamentFields.team.value.trim(),
    location: els.tournamentFields.location.value.trim(),
    venue: els.tournamentFields.venue.value.trim(),
    startDate: els.tournamentFields.startDate.value,
    endDate: els.tournamentFields.endDate.value,
    notes: els.tournamentFields.notes.value.trim(),
  };

  const index = state.tournaments.findIndex((tournament) => tournament.id === id);
  if (index >= 0) state.tournaments.splice(index, 1, next);
  else state.tournaments.push(next);

  els.tournamentDialog.close();
  render();
}

async function saveReservation(event) {
  event.preventDefault();
  const id = els.reservationFields.id.value || `reservation-${crypto.randomUUID()}`;
  const next = {
    id,
    tournamentId: els.reservationFields.tournamentId.value,
    type: els.reservationFields.type.value,
    provider: els.reservationFields.provider.value.trim(),
    confirmation: els.reservationFields.confirmation.value.trim(),
    startDate: els.reservationFields.startDate.value,
    endDate: els.reservationFields.endDate.value,
    status: els.reservationFields.status.value,
    cost: Number(els.reservationFields.cost.value || 0),
    details: els.reservationFields.details.value.trim(),
    receipt: activeReceipt
      ? {
          fileName: activeReceipt.fileName,
          type: activeReceipt.type,
          size: activeReceipt.size,
          attachedAt: activeReceipt.attachedAt,
        }
      : undefined,
  };

  if (activeReceipt) {
    await putReceipt({ ...activeReceipt, reservationId: id });
  }

  const index = state.reservations.findIndex((reservation) => reservation.id === id);
  if (index >= 0) state.reservations.splice(index, 1, next);
  else state.reservations.push(next);

  els.reservationDialog.close();
  render();
}

async function attachReceipt(file) {
  updateExtractionStatus("Reading receipt...", "neutral");
  activeReceipt = {
    reservationId: els.reservationFields.id.value || null,
    fileName: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    attachedAt: new Date().toISOString(),
    blob: file,
  };
  updateReceiptStatus(activeReceipt);

  try {
    const extracted = await extractReceiptData(file);
    applyExtractedData(extracted);
    activeReceipt.extracted = extracted;
    updateExtractionStatus(
      extracted.fields.length ? `Extracted ${extracted.fields.join(", ")}. Review before saving.` : "Receipt attached. No reservation fields were detected.",
      extracted.fields.length ? "success" : "warning",
    );
  } catch (error) {
    updateExtractionStatus(error.message || "Receipt attached. Enter reservation details manually.", "warning");
  }
}

async function extractReceiptData(file) {
  let text = "";
  if (file.type.startsWith("text/") || file.name.toLowerCase().endsWith(".txt") || file.name.toLowerCase().endsWith(".eml")) {
    text = await file.text();
  } else if (file.type.startsWith("image/")) {
    text = await extractImageText(file);
  } else if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("PDF attached. Automatic extraction is available for plain text emails and supported images; enter PDF details manually.");
  } else {
    throw new Error("Receipt attached. Automatic extraction supports plain text emails, .eml files, and images when browser text detection is available.");
  }
  return parseReservationReceipt(text);
}

async function extractImageText(file) {
  if (!("TextDetector" in window)) {
    throw new Error("This browser does not expose local image text detection. You can still attach the receipt and enter details manually.");
  }
  const detector = new TextDetector();
  const bitmap = await createImageBitmap(file);
  const detected = await detector.detect(bitmap);
  bitmap.close?.();
  return detected.map((item) => item.rawValue).filter(Boolean).join("\n");
}

function parseReservationReceipt(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const joined = lines.join(" ");
  const type = inferReservationType(joined);
  const data = {
    type,
    provider: findProvider(lines, type),
    confirmation: findConfirmation(joined),
    startDate: findFirstDate(joined),
    endDate: findLastDate(joined),
    cost: findAmount(joined),
    status: "Booked",
    details: summarizeDetails(lines),
    fields: [],
    rawText: text,
  };

  for (const key of ["type", "provider", "confirmation", "startDate", "endDate", "cost", "status", "details"]) {
    if (data[key]) data.fields.push(fieldLabel(key));
  }
  return data;
}

function inferReservationType(text) {
  const value = text.toLowerCase();
  if (/hotel|room|check-in|check in|lodging|marriott|hilton|hampton|hyatt|holiday inn/.test(value)) return "Hotel";
  if (/rental car|car rental|vehicle|pickup|pick-up|hertz|avis|budget|enterprise|national|alamo/.test(value)) return "Car rental";
  if (/flight|airline|departure|boarding|airport|delta|united|american airlines|southwest/.test(value)) return "Flight";
  if (/restaurant|catering|meal|dinner|lunch/.test(value)) return "Team meal";
  return "Other";
}

function findProvider(lines, type) {
  const ignored = /^(from|to|subject|date|reservation|confirmation|confirmed|receipt|invoice|itinerary|thank you|total)/i;
  const branded = lines.find((line) => {
    if (ignored.test(line) || line.length > 60) return false;
    if (type === "Hotel") return /hotel|inn|suites|marriott|hilton|hampton|hyatt|holiday/i.test(line);
    if (type === "Car rental") return /hertz|avis|budget|enterprise|national|alamo|rental/i.test(line);
    if (type === "Flight") return /airlines|delta|united|southwest|american/i.test(line);
    return false;
  });
  return branded || lines.find((line) => line.length >= 3 && line.length <= 45 && !ignored.test(line) && !/\$?\d+\.\d{2}/.test(line)) || "";
}

function findConfirmation(text) {
  const patterns = [
    /confirmation(?:\s*(?:number|#|code))?\s*[:#]?\s*([A-Z0-9-]{5,})/i,
    /reservation(?:\s*(?:number|#|code))?\s*[:#]?\s*([A-Z0-9-]{5,})/i,
    /booking(?:\s*(?:number|#|code))?\s*[:#]?\s*([A-Z0-9-]{5,})/i,
  ];
  return patterns.map((pattern) => text.match(pattern)?.[1]).find(Boolean) || "";
}

function findFirstDate(text) {
  return findDates(text)[0] || "";
}

function findLastDate(text) {
  const dates = findDates(text);
  return dates.length > 1 ? dates[dates.length - 1] : dates[0] || "";
}

function findDates(text) {
  const results = [];
  const numeric = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/g;
  for (const match of text.matchAll(numeric)) {
    if (match[1]) results.push(`${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`);
    else results.push(`${match[6]}-${match[4].padStart(2, "0")}-${match[5].padStart(2, "0")}`);
  }
  return [...new Set(results)].sort();
}

function findAmount(text) {
  const amounts = [...text.matchAll(/\$?\s*(\d{1,5}(?:,\d{3})*(?:\.\d{2}))/g)]
    .map((match) => Number(match[1].replaceAll(",", "")))
    .filter((value) => Number.isFinite(value));
  return amounts.length ? Math.max(...amounts).toFixed(2) : "";
}

function summarizeDetails(lines) {
  return lines
    .filter((line) => /address|check|pickup|pick-up|drop|cancel|room|vehicle|airport|arrival|departure/i.test(line))
    .slice(0, 4)
    .join("\n");
}

function applyExtractedData(data) {
  const updates = [
    ["type", data.type],
    ["provider", data.provider],
    ["confirmation", data.confirmation],
    ["startDate", data.startDate],
    ["endDate", data.endDate],
    ["status", data.status],
    ["cost", data.cost],
    ["details", data.details],
  ];

  for (const [field, value] of updates) {
    if (value === undefined || value === null || value === "") continue;
    const input = els.reservationFields[field];
    if (!input.value) input.value = value;
  }
}

function updateReceiptStatus(receipt) {
  const hasReceipt = Boolean(receipt);
  els.receiptStatus.textContent = hasReceipt
    ? `${receipt.fileName} (${formatBytes(receipt.size || receipt.blob?.size || 0)})`
    : "No receipt attached";
  els.viewReceiptButton.disabled = !hasReceipt;
  els.removeReceiptButton.disabled = !hasReceipt;
}

function updateExtractionStatus(message, kind = "neutral") {
  els.extractionStatus.textContent = message;
  els.extractionStatus.dataset.kind = kind;
}

function viewReceipt() {
  if (!activeReceipt?.blob) return;
  const url = URL.createObjectURL(activeReceipt.blob);
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function removeActiveReceipt() {
  const reservationId = els.reservationFields.id.value;
  if (reservationId) await deleteReceipt(reservationId);
  activeReceipt = null;
  updateReceiptStatus(null);
}

function exportCsv() {
  const headers = ["Tournament", "Location", "Type", "Provider", "Confirmation", "Start Date", "End Date", "Status", "Cost", "Details"];
  const rows = filteredReservations().map((reservation) => {
    const tournament = tournamentById(reservation.tournamentId);
    return [
      tournament?.name || "",
      tournament?.location || "",
      reservation.type,
      reservation.provider,
      reservation.confirmation,
      reservation.startDate,
      reservation.endDate,
      reservation.status,
      reservation.cost,
      reservation.details,
    ];
  });
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
  download("tournament-travel-reservations.csv", `${csv}\n`, "text/csv");
}

function exportJson() {
  download(
    "tournament-travel-tracker.json",
    JSON.stringify({ exportedAt: new Date().toISOString(), tournaments: state.tournaments, reservations: state.reservations }, null, 2),
    "application/json",
  );
}

async function exportPackage() {
  const receipts = await getAllReceipts(true);
  const receiptMap = new Map(receipts.map((receipt) => [receipt.reservationId, receipt]));
  const reservations = state.reservations.map((reservation) => {
    const receipt = receiptMap.get(reservation.id);
    return {
      ...reservation,
      receipt: receipt
        ? {
            fileName: receipt.fileName,
            packagePath: `receipts/${safeFileName(reservation.id)}-${safeFileName(receipt.fileName)}`,
            type: receipt.type,
            size: receipt.size,
            attachedAt: receipt.attachedAt,
          }
        : null,
    };
  });
  const manifest = {
    exportedAt: new Date().toISOString(),
    format: "tournament-travel-tracker-package",
    version: 1,
    tournamentCount: state.tournaments.length,
    reservationCount: reservations.length,
    receiptCount: receipts.length,
  };
  const files = [
    { path: "manifest.json", data: textBytes(JSON.stringify(manifest, null, 2)) },
    { path: "travel-tracker.json", data: textBytes(JSON.stringify({ ...manifest, tournaments: state.tournaments, reservations }, null, 2)) },
  ];

  for (const reservation of reservations) {
    if (!reservation.receipt) continue;
    const receipt = receiptMap.get(reservation.id);
    files.push({
      path: reservation.receipt.packagePath,
      data: new Uint8Array(await receipt.blob.arrayBuffer()),
    });
  }

  downloadBlob(`tournament-travel-package-${new Date().toISOString().slice(0, 10)}.zip`, buildZip(files), "application/zip");
}

function importJsonOrCsv(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "");
    if (file.name.toLowerCase().endsWith(".csv")) {
      state.reservations = parseReservationCsv(text);
    } else {
      const data = JSON.parse(text);
      state.tournaments = data.tournaments || [];
      state.reservations = data.reservations || [];
    }
    render();
  };
  reader.readAsText(file);
}

function parseReservationCsv(text) {
  const rows = text.trim().split(/\r?\n/).map(parseCsvLine);
  const headers = rows.shift().map((header) => header.toLowerCase().trim());
  return rows.map((row, index) => {
    const tournamentName = valueFor(row, headers, "tournament");
    let tournament = state.tournaments.find((item) => item.name === tournamentName);
    if (!tournament && tournamentName) {
      tournament = {
        id: `imported-tournament-${Date.now()}-${index}`,
        name: tournamentName,
        team: "",
        location: valueFor(row, headers, "location"),
        venue: "",
        startDate: valueFor(row, headers, "start date"),
        endDate: valueFor(row, headers, "end date"),
        notes: "Created from CSV import.",
      };
      state.tournaments.push(tournament);
    }
    return {
      id: `imported-reservation-${Date.now()}-${index}`,
      tournamentId: tournament?.id || "",
      type: valueFor(row, headers, "type") || "Other",
      provider: valueFor(row, headers, "provider"),
      confirmation: valueFor(row, headers, "confirmation"),
      startDate: valueFor(row, headers, "start date"),
      endDate: valueFor(row, headers, "end date"),
      status: valueFor(row, headers, "status") || "Booked",
      cost: Number(valueFor(row, headers, "cost") || 0),
      details: valueFor(row, headers, "details"),
    };
  });
}

function valueFor(row, headers, name) {
  const index = headers.indexOf(name);
  return index >= 0 ? row[index] || "" : "";
}

function download(filename, content, type) {
  downloadBlob(filename, new Blob([content], { type }), type);
}

function downloadBlob(filename, blob, type) {
  const url = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function textBytes(text) {
  return new TextEncoder().encode(text);
}

function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textBytes(file.path);
    const data = file.data;
    const crc = crc32(data);
    const localHeader = concatBytes([
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), nameBytes,
    ]);
    localParts.push(localHeader, data);
    centralParts.push(
      concatBytes([
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes,
      ]),
    );
    offset += localHeader.length + data.length;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = concatBytes([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(centralDirectory.length), u32(offset), u16(0)]);
  return new Blob([concatBytes([...localParts, centralDirectory, end])], { type: "application/zip" });
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function u16(value) {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function u32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return bytes;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];
    if (char === '"' && quoted && next === '"') {
      current += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function safeFileName(value) {
  return String(value || "file").trim().replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 90);
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function formatDateRange(start, end) {
  if (!start && !end) return "-";
  if (start && end && start !== end) return `${formatDate(start)} - ${formatDate(end)}`;
  return formatDate(start || end);
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fieldLabel(field) {
  return {
    type: "type",
    provider: "provider",
    confirmation: "confirmation",
    startDate: "start date",
    endDate: "end date",
    cost: "cost",
    status: "status",
    details: "details",
  }[field];
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    state.activeView = tab.dataset.view;
    render();
  });
});

els.tournamentFilter.addEventListener("change", () => {
  state.tournament = els.tournamentFilter.value;
  render();
});

els.typeFilter.addEventListener("change", () => {
  state.type = els.typeFilter.value;
  render();
});

els.searchInput.addEventListener("input", () => {
  state.search = els.searchInput.value;
  render();
});

els.addTournamentButton.addEventListener("click", () => openTournamentDialog());
els.addReservationButton.addEventListener("click", () => openReservationDialog());
els.closeTournamentDialogButton.addEventListener("click", () => els.tournamentDialog.close());
els.cancelTournamentDialogButton.addEventListener("click", () => els.tournamentDialog.close());
els.closeReservationDialogButton.addEventListener("click", () => els.reservationDialog.close());
els.cancelReservationDialogButton.addEventListener("click", () => els.reservationDialog.close());
els.tournamentForm.addEventListener("submit", saveTournament);
els.reservationForm.addEventListener("submit", saveReservation);

els.deleteTournamentButton.addEventListener("click", () => {
  const id = els.tournamentFields.id.value;
  state.tournaments = state.tournaments.filter((tournament) => tournament.id !== id);
  state.reservations = state.reservations.filter((reservation) => reservation.tournamentId !== id);
  els.tournamentDialog.close();
  render();
});

els.deleteReservationButton.addEventListener("click", async () => {
  const id = els.reservationFields.id.value;
  state.reservations = state.reservations.filter((reservation) => reservation.id !== id);
  await deleteReceipt(id);
  els.reservationDialog.close();
  render();
});

document.body.addEventListener("click", (event) => {
  const tournamentButton = event.target.closest("[data-edit-tournament]");
  if (tournamentButton) {
    openTournamentDialog(state.tournaments.find((tournament) => tournament.id === tournamentButton.dataset.editTournament));
    return;
  }
  const reservationButton = event.target.closest("[data-edit-reservation]");
  if (reservationButton) {
    openReservationDialog(state.reservations.find((reservation) => reservation.id === reservationButton.dataset.editReservation));
  }
});

els.exportCsvButton.addEventListener("click", exportCsv);
els.exportJsonButton.addEventListener("click", exportJson);
els.exportPackageButton.addEventListener("click", exportPackage);
els.importButton.addEventListener("click", () => els.importFile.click());
els.importFile.addEventListener("change", () => {
  const [file] = els.importFile.files;
  if (file) importJsonOrCsv(file);
  els.importFile.value = "";
});

els.resetButton.addEventListener("click", async () => {
  localStorage.removeItem(STORAGE_KEY);
  await clearReceipts();
  window.location.reload();
});

els.attachReceiptButton.addEventListener("click", () => els.receiptInput.click());
els.receiptInput.addEventListener("change", () => {
  const [file] = els.receiptInput.files;
  if (file) attachReceipt(file);
  els.receiptInput.value = "";
});
els.viewReceiptButton.addEventListener("click", viewReceipt);
els.removeReceiptButton.addEventListener("click", removeActiveReceipt);

loadInitialData().then(hydrateReceiptFlags).then(render).catch((error) => {
  console.error(error);
  document.body.innerHTML = `<main class="empty-state">Unable to load travel tracker data.</main>`;
});
