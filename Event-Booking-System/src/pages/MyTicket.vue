<script setup>
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { Notyf } from "notyf";
import api from "../api.js";
import { useGlobalStore } from "../stores/global.js";

const router = useRouter();
const { user } = useGlobalStore();
const notyf = new Notyf({ duration: 3500, position: { x: "right", y: "top" } });

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80";

// --- STATE ---
const bookings = ref([]);
const isLoading = ref(true);
const loadError = ref("");
const searchQuery = ref("");
const selectedStatus = ref("all"); // 'all' | 'confirmed' | 'pending' | 'cancelled' | 'refunded'

// Modal states
const activeTicketsBooking = ref(null);
const bookingToCancel = ref(null);
const actionLoadingId = ref(null);

const statusFilters = [
  { label: "All", value: "all" },
  { label: "Confirmed", value: "confirmed" },
  { label: "Pending", value: "pending" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Refunded", value: "refunded" },
];

// --- FETCH USER BOOKINGS ---
const fetchMyBookings = async () => {
  const token = user?.token || localStorage.getItem("token");
  if (!token) {
    notyf.error("Please log in to view your tickets.");
    router.push({ name: "Login" });
    return;
  }

  isLoading.value = true;
  loadError.value = "";
  try {
    const { data } = await api.get("/bookings");
    bookings.value = Array.isArray(data.bookings) ? data.bookings : [];
  } catch (err) {
    const status = err.response?.status;
    if (status === 401 || status === 403) {
      notyf.error("Session expired. Please log in again.");
      router.push({ name: "Login" });
      return;
    }
    loadError.value =
      err.response?.data?.message || "Failed to load your bookings. Please try again.";
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  fetchMyBookings();
});

// --- NORMALIZED VIEW & FILTERING ---
const normalizedBookings = computed(() => {
  return bookings.value.map((b) => {
    const ev = b.event_id || {};
    const items = Array.isArray(b.items) ? b.items : [];
    const primaryItem = items[0] || {};
    const seatCodes = items.flatMap((i) => i.seatCodes || []);
    const totalQty = items.reduce((sum, i) => sum + (Number(i.ticketQuantity) || 0), 0);

    return {
      ...b,
      eventId: ev._id || null,
      eventName: ev.name || "Event Unavailable",
      artistName: ev.artist || "",
      eventDate: ev.date || null,
      venueName: ev.venueName || "Venue TBA",
      address: ev.address || "",
      eventImage: ev.image || FALLBACK_IMAGE,
      ticketType: primaryItem.ticketType || "Standard",
      seatSection: primaryItem.seatSection || "",
      seatCodes,
      totalQty,
      tickets: Array.isArray(b.tickets) ? b.tickets : [],
    };
  });
});

const filteredBookings = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return normalizedBookings.value.filter((b) => {
    const matchesStatus =
      selectedStatus.value === "all" ||
      String(b.bookingStatus).toLowerCase() === selectedStatus.value;

    const matchesSearch =
      !q ||
      b.bookingRef?.toLowerCase().includes(q) ||
      b.eventName.toLowerCase().includes(q) ||
      b.venueName.toLowerCase().includes(q) ||
      b.ticketType.toLowerCase().includes(q) ||
      b.seatCodes.some((code) => code.toLowerCase().includes(q));

    return matchesStatus && matchesSearch;
  });
});

// --- CANCEL CONFIRMED BOOKING OR RELEASE PENDING HOLD ---
const confirmCancelOrRelease = async () => {
  const target = bookingToCancel.value;
  if (!target) return;

  actionLoadingId.value = target._id;
  try {
    if (target.bookingStatus === "pending") {
      await api.delete(`/bookings/${target._id}`);
      bookings.value = bookings.value.filter((b) => b._id !== target._id);
      notyf.success("Pending seat hold released.");
    } else {
      const { data } = await api.patch(`/bookings/${target._id}/cancel`);
      const idx = bookings.value.findIndex((b) => b._id === target._id);
      if (idx !== -1) {
        bookings.value[idx].bookingStatus = data.booking?.bookingStatus || "cancelled";
        bookings.value[idx].tickets = (bookings.value[idx].tickets || []).map((t) => ({
          ...t,
          ticketStatus: "cancelled",
        }));
      }
      notyf.success("Booking cancelled and seats released.");
    }
  } catch (err) {
    notyf.error(err.response?.data?.message || "Could not cancel booking.");
  } finally {
    actionLoadingId.value = null;
    bookingToCancel.value = null;
  }
};

// --- PRINT / DOWNLOAD DIGITAL E-TICKET ---
const printTicketPass = (booking, singleTicket = null) => {
  const ticketsToPrint = singleTicket ? [singleTicket] : booking.tickets;
  if (!ticketsToPrint.length) return;

  const printWin = window.open("", "_blank", "width=760,height=680");
  if (!printWin) {
    notyf.error("Please allow pop-ups to print or save your e-ticket as PDF.");
    return;
  }

  const cardsHtml = ticketsToPrint
    .map(
      (t) => `
      <div class="pass">
        <div class="header">
          <div>
            <div class="brand">G-ONE DIGITAL E-TICKET</div>
            <h2>${booking.eventName}</h2>
            <p>${booking.venueName}${booking.address ? ` · ${booking.address}` : ""}</p>
            <p>${formatDateTime(booking.eventDate)}</p>
          </div>
          <div class="status">${String(t.ticketStatus || "valid").toUpperCase()}</div>
        </div>
        <div class="meta">
          <div><span>Booking Ref</span><strong>${booking.bookingRef}</strong></div>
          <div><span>Tier</span><strong>${t.ticketType || booking.ticketType}</strong></div>
          <div><span>Seat</span><strong>${t.seatCode}</strong></div>
          <div><span>Ticket Code</span><strong class="code">${t.ticketCode}</strong></div>
        </div>
      </div>`
    )
    .join("");

  printWin.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>G-ONE E-Ticket — ${booking.bookingRef}</title>
        <style>
          body { font-family: Arial, sans-serif; background: #0b0b0c; color: #f4f4f5; padding: 24px; }
          .pass { border: 2px dashed #f3c64f; border-radius: 12px; padding: 20px; margin-bottom: 18px; background: #141416; page-break-inside: avoid; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid rgba(255,255,255,0.12); padding-bottom: 12px; margin-bottom: 14px; }
          .brand { font-size: 11px; letter-spacing: 1.5px; color: #f3c64f; font-weight: bold; }
          h2 { margin: 6px 0 4px; font-size: 20px; }
          p { margin: 2px 0; font-size: 13px; color: #9ca3af; }
          .status { padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: bold; background: #9e1c4e; color: #fff; }
          .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; font-size: 13px; }
          .meta span { display: block; font-size: 11px; color: #9ca3af; text-transform: uppercase; }
          .code { color: #f3c64f; letter-spacing: 1px; font-family: monospace; }
          @media print { body { background: #fff; color: #111; } .pass { background: #fff; border-color: #111; } p, .meta span { color: #555; } .code, .brand { color: #111; } }
        </style>
      </head>
      <body>
        ${cardsHtml}
        <script>window.onload = function() { window.print(); };<\/script>
      </body>
    </html>
  `);
  printWin.document.close();
};

// --- FORMATTERS ---
const formatDateTime = (dateString) => {
  if (!dateString) return "Schedule TBA";
  return new Date(dateString).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const formatCurrency = (amount) =>
  "₱" +
  Number(amount || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const statusBadgeClass = (status) => {
  switch (String(status).toLowerCase()) {
    case "confirmed":
    case "valid":
      return "ticket-badge-confirmed";
    case "pending":
      return "ticket-badge-pending";
    case "cancelled":
    case "refunded":
      return "ticket-badge-cancelled";
    default:
      return "ticket-badge-neutral";
  }
};
</script>

<template>
  <section class="py-5 my-tickets-page">
    <!-- Header -->
    <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-end gap-3 mb-4 pb-3 border-bottom border-subtle">
      <div>
        <span class="text-uppercase small fw-bold text-gold tracking-label">
          <i class="bi bi-ticket-perforated-fill me-1"></i>Patron Pass Vault
        </span>
        <h1 class="h2 fw-bold text-white mb-1 mt-1">My Tickets &amp; Bookings</h1>
        <p class="small text-secondary mb-0">
          Access your digital e-tickets, check booking statuses, or manage active reservations.
        </p>
      </div>

      <div class="d-flex gap-2">
        <button
          type="button"
          class="btn btn-sm bg-surface border border-subtle text-white px-3 py-2"
          :disabled="isLoading"
          @click="fetchMyBookings">
          <i class="bi bi-arrow-clockwise me-1"></i>Refresh
        </button>
        <router-link to="/events" class="btn btn-gold btn-sm px-3 py-2">
          <i class="bi bi-compass me-1"></i>Browse Events
        </router-link>
      </div>
    </div>

    <!-- Filter Pills & Search -->
    <div class="row g-3 align-items-center mb-4">
      <div class="col-12 col-lg-7 d-flex flex-wrap gap-2">
        <button
          v-for="st in statusFilters"
          :key="st.value"
          type="button"
          class="btn btn-sm rounded-pill px-3 py-1 filter-pill"
          :class="{ active: selectedStatus === st.value }"
          @click="selectedStatus = st.value">
          {{ st.label }}
        </button>
      </div>

      <div class="col-12 col-lg-5">
        <div class="input-group input-group-sm">
          <span class="input-group-text bg-surface border-subtle text-gold">
            <i class="bi bi-search"></i>
          </span>
          <input
            v-model="searchQuery"
            type="text"
            class="form-control"
            placeholder="Search by booking ref, event, venue, or seat..." />
        </div>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="isLoading" class="bg-surface border border-subtle rounded-4 p-5 text-center">
      <div class="spinner-border text-warning mb-3" role="status">
        <span class="visually-hidden">Loading bookings...</span>
      </div>
      <p class="small text-secondary mb-0">Fetching your tickets...</p>
    </div>

    <!-- Error -->
    <div v-else-if="loadError" class="bg-surface border border-subtle rounded-4 p-5 text-center">
      <i class="bi bi-exclamation-triangle display-5 text-warning mb-3 d-block"></i>
      <h5 class="text-white fw-bold mb-2">Unable to Load Bookings</h5>
      <p class="small text-secondary mb-4">{{ loadError }}</p>
      <button type="button" class="btn btn-gold btn-sm px-4 py-2" @click="fetchMyBookings">
        Retry
      </button>
    </div>

    <!-- Bookings List -->
    <div v-else-if="filteredBookings.length > 0" class="d-flex flex-column gap-3">
      <article
        v-for="booking in filteredBookings"
        :key="booking._id"
        class="bg-surface border border-subtle rounded-4 overflow-hidden booking-card">
        <div class="row g-0">
          <!-- Event Image -->
          <div class="col-md-3 position-relative">
            <img
              :src="booking.eventImage"
              :alt="booking.eventName"
              class="w-100 h-100 object-fit-cover booking-thumb" />
            <span
              class="position-absolute top-0 start-0 m-3 badge text-uppercase"
              :class="statusBadgeClass(booking.bookingStatus)">
              {{ booking.bookingStatus }}
            </span>
          </div>

          <!-- Booking Info -->
          <div class="col-md-9 p-4 d-flex flex-column justify-content-between gap-3">
            <div>
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                <div>
                  <span class="extra-small font-monospace text-gold fw-bold">
                    REF #{{ booking.bookingRef }}
                  </span>
                  <h5 class="fw-bold text-white mb-1 mt-1">{{ booking.eventName }}</h5>
                  <div class="small text-secondary">
                    <i class="bi bi-calendar-event text-gold me-1"></i>
                    {{ formatDateTime(booking.eventDate) }}
                    <span class="mx-2">&bull;</span>
                    <i class="bi bi-geo-alt-fill text-gold me-1"></i>
                    {{ booking.venueName }}<template v-if="booking.address">, {{ booking.address }}</template>
                  </div>
                </div>

                <div class="text-md-end">
                  <div class="extra-small text-secondary text-uppercase">Total Paid</div>
                  <div class="fs-5 fw-bold text-gold">{{ formatCurrency(booking.totalAmount) }}</div>
                </div>
              </div>

              <!-- Tier & Seat Chips -->
              <div class="d-flex flex-wrap align-items-center gap-2 pt-2">
                <span class="badge bg-dark border border-subtle text-white px-2 py-1">
                  {{ booking.ticketType }} ({{ booking.totalQty }}
                  {{ booking.totalQty === 1 ? "seat" : "seats" }})
                </span>
                <span
                  v-if="booking.seatSection"
                  class="badge bg-dark border border-subtle text-secondary px-2 py-1">
                  <i class="bi bi-geo me-1 text-gold"></i>{{ booking.seatSection }}
                </span>
                <span
                  v-for="code in booking.seatCodes"
                  :key="code"
                  class="badge badge-magenta px-2 py-1">
                  Seat {{ code }}
                </span>
              </div>
            </div>

            <!-- Action Bar -->
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-3 border-top border-subtle">
              <div class="extra-small text-secondary">
                Booked on {{ formatDateTime(booking.createdAt) }}
              </div>

              <div class="d-flex flex-wrap gap-2">
                <button
                  v-if="booking.eventId"
                  type="button"
                  class="btn btn-sm bg-dark border border-subtle text-white px-3"
                  @click="router.push({ name: 'EventDetails', params: { id: booking.eventId } })">
                  View Event
                </button>

                <button
                  v-if="booking.tickets.length > 0"
                  type="button"
                  class="btn btn-gold btn-sm px-3"
                  @click="activeTicketsBooking = booking">
                  <i class="bi bi-qr-code me-1"></i>
                  View E-Tickets ({{ booking.tickets.length }})
                </button>

                <button
                  v-if="booking.bookingStatus === 'confirmed' || booking.bookingStatus === 'pending'"
                  type="button"
                  class="btn btn-sm btn-cancel-outline px-3"
                  :disabled="actionLoadingId === booking._id"
                  @click="bookingToCancel = booking">
                  <i class="bi bi-x-circle me-1"></i>
                  {{ booking.bookingStatus === "pending" ? "Release Hold" : "Cancel Booking" }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>

    <!-- Empty State -->
    <div v-else class="bg-surface border border-subtle rounded-4 p-5 text-center">
      <i class="bi bi-ticket-detailed display-4 text-gold mb-3 d-block"></i>
      <h4 class="text-white fw-bold mb-2">
        {{ bookings.length === 0 ? "No Tickets Yet" : "No Matching Bookings" }}
      </h4>
      <p class="small text-secondary mx-auto mb-4" style="max-width: 420px">
        {{
          bookings.length === 0
            ? "You haven't booked any events yet. Explore upcoming shows and reserve your seats."
            : "No bookings match your current filter or search text."
        }}
      </p>
      <router-link v-if="bookings.length === 0" to="/events" class="btn btn-gold px-4 py-2">
        Explore Upcoming Events
      </router-link>
      <button
        v-else
        type="button"
        class="btn btn-gold btn-sm px-4 py-2"
        @click="
          searchQuery = '';
          selectedStatus = 'all';
        ">
        Reset Filters
      </button>
    </div>

    <!-- MODAL 1: DIGITAL E-TICKETS VIEWER -->
    <div
      v-if="activeTicketsBooking"
      class="admin-modal-backdrop"
      @click.self="activeTicketsBooking = null">
      <div class="card rounded-4 p-4 shadow-lg admin-modal-card" style="max-width: 680px">
        <div class="d-flex justify-content-between align-items-start mb-3 pb-3 border-bottom border-subtle">
          <div>
            <span class="extra-small text-gold fw-bold text-uppercase font-monospace">
              Booking Ref #{{ activeTicketsBooking.bookingRef }}
            </span>
            <h5 class="fw-bold text-white mb-0 mt-1">{{ activeTicketsBooking.eventName }}</h5>
            <div class="extra-small text-secondary mt-1">
              {{ activeTicketsBooking.venueName }} &bull;
              {{ formatDateTime(activeTicketsBooking.eventDate) }}
            </div>
          </div>
          <button
            type="button"
            class="btn-close btn-close-white"
            @click="activeTicketsBooking = null"></button>
        </div>

        <div class="d-flex flex-column gap-3 overflow-auto" style="max-height: 55vh">
          <div
            v-for="ticket in activeTicketsBooking.tickets"
            :key="ticket._id || ticket.ticketCode"
            class="p-3 rounded-3 ticket-pass-box">
            <div class="d-flex justify-content-between align-items-start gap-2 pb-2 mb-2 border-bottom border-subtle">
              <div>
                <div class="fw-bold text-gold small">{{ ticket.ticketType }}</div>
                <div class="extra-small text-secondary">
                  Seat <strong class="text-white">{{ ticket.seatCode }}</strong>
                  <template v-if="ticket.seatSection"> · {{ ticket.seatSection }}</template>
                </div>
              </div>
              <span
                class="badge text-uppercase extra-small"
                :class="statusBadgeClass(ticket.ticketStatus)">
                {{ ticket.ticketStatus }}
              </span>
            </div>

            <div class="d-flex justify-content-between align-items-center gap-2">
              <div>
                <span class="d-block extra-small text-secondary text-uppercase">Entry Code</span>
                <span class="fw-bold font-monospace text-white">{{ ticket.ticketCode }}</span>
              </div>
              <div class="d-flex align-items-center gap-3">
                <i class="bi bi-qr-code fs-2 text-gold"></i>
                <button
                  type="button"
                  class="btn btn-sm bg-dark border border-subtle text-gold"
                  @click="printTicketPass(activeTicketsBooking, ticket)">
                  <i class="bi bi-printer me-1"></i>Print / PDF
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top border-subtle">
          <button
            type="button"
            class="btn btn-sm bg-dark border border-subtle text-white px-3"
            @click="activeTicketsBooking = null">
            Close
          </button>
          <button
            type="button"
            class="btn btn-gold btn-sm px-4"
            @click="printTicketPass(activeTicketsBooking)">
            <i class="bi bi-download me-1"></i>Print / Save All Passes
          </button>
        </div>
      </div>
    </div>

    <!-- MODAL 2: CANCEL / RELEASE CONFIRMATION -->
    <div
      v-if="bookingToCancel"
      class="admin-modal-backdrop"
      @click.self="bookingToCancel = null">
      <div class="card rounded-4 p-4 shadow-lg admin-modal-card admin-delete-modal-card">
        <h5 class="fw-bold text-white mb-2">
          {{ bookingToCancel.bookingStatus === "pending" ? "Release Seat Hold" : "Cancel Booking" }}
        </h5>
        <p class="small text-secondary mb-4">
          Are you sure you want to
          {{ bookingToCancel.bookingStatus === "pending" ? "release your hold" : "cancel your booking" }}
          for <strong class="text-white">{{ bookingToCancel.eventName }}</strong>
          (Ref <span class="text-gold font-monospace">#{{ bookingToCancel.bookingRef }}</span>)?
          Your reserved seats ({{ bookingToCancel.seatCodes.join(", ") }}) will be returned to public availability.
        </p>
        <div class="d-flex justify-content-end gap-2">
          <button
            type="button"
            class="btn btn-sm bg-dark border border-subtle text-white px-3"
            :disabled="actionLoadingId === bookingToCancel._id"
            @click="bookingToCancel = null">
            Keep Booking
          </button>
          <button
            type="button"
            class="btn btn-sm admin-event-delete-confirm-btn px-3"
            :disabled="actionLoadingId === bookingToCancel._id"
            @click="confirmCancelOrRelease">
            {{ actionLoadingId === bookingToCancel._id ? "Processing..." : "Yes, Confirm" }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.my-tickets-page {
  min-height: 80vh;
}

.tracking-label {
  letter-spacing: 1.4px;
}

.extra-small {
  font-size: 0.74rem;
}

.booking-card {
  transition: border-color 0.2s ease, transform 0.2s ease;
}

.booking-card:hover {
  border-color: rgba(243, 198, 79, 0.38) !important;
}

.booking-thumb {
  min-height: 190px;
  max-height: 240px;
}

.ticket-badge-confirmed {
  background-color: rgba(34, 197, 94, 0.22);
  border: 1px solid rgba(34, 197, 94, 0.5);
  color: #4ade80;
}

.ticket-badge-pending {
  background-color: rgba(234, 179, 8, 0.22);
  border: 1px solid rgba(234, 179, 8, 0.5);
  color: #facc15;
}

.ticket-badge-cancelled {
  background-color: rgba(133, 13, 13, 0.75);
  border: 1px solid rgba(133, 13, 13, 0.45);
  color: #f87171;
}

.ticket-badge-neutral {
  background-color: rgba(156, 163, 175, 0.2);
  border: 1px solid rgba(156, 163, 175, 0.4);
  color: #d1d5db;
}

.btn-cancel-outline {
  background-color: rgba(133, 13, 13, 0.1);
  border: 1px solid rgba(133, 13, 13, 0.35);
  color: #f87171;
}

.btn-cancel-outline:hover:not(:disabled) {
  background-color: #850d0d;
  color: #ffffff;
}

.ticket-pass-box {
  background-color: var(--bg-primary);
  border: 1px dashed rgba(243, 198, 79, 0.35);
}
</style>