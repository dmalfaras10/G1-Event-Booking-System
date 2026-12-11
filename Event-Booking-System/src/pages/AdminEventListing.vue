<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { Notyf } from "notyf";
import api from "../api.js";

// Import child components
import EventTable from "../components/EventTable.vue";
import EventModal from "../components/EventModal.vue";
import SeatMapModal from "../components/SeatMapModal.vue";
import DeleteConfirmModal from "../components/DeleteConfirmModal.vue";

const notyf = new Notyf();

// The API stores dates as ISO strings and returns Mongo ids; the form uses a
// datetime-local string and a plain `id`, so events are mapped on the way in.
const toDateTimeLocal = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// UI-only per-row seat assignment for a tier: one entry per row with its
// own section and seat count, e.g. [{ section: "Orchestra", row: "A", count: 12 }]
const deriveSeatRows = (ticket) => {
  const groups = new Map();
  (ticket.seats || []).forEach((seat) => {
    const section = seat.seatSection || ticket.seatSection || "Main Hall";
    const row = String(
      seat.seatRow ||
        ticket.seatRow ||
        String(seat.code || "")
          .split("-")
          .slice(0, -1)
          .join("-") ||
        "A",
    ).toUpperCase();
    const key = `${section}||${row}`;
    if (!groups.has(key)) groups.set(key, { section, row, count: 0 });
    groups.get(key).count++;
  });
  if (groups.size > 0) return [...groups.values()];
  return [
    {
      section: ticket.seatSection || "Section A",
      row: String(ticket.seatRow || "A").toUpperCase(),
      count: Math.max(1, Number(ticket.quantity) || 12),
    },
  ];
};

const toFormEvent = (event) => ({
  ...event,
  id: event.id || event._id,
  date: toDateTimeLocal(event.date),
  tickets: (event.tickets || []).map((ticket) => ({
    ...ticket,
    perksInput: (ticket.ticketPerks || []).join(", "),
    seatRows: deriveSeatRows(ticket),
  })),
});

// Seats carry their own section and row — a tier does not.
const buildSeat = (seatSection, seatRow, seatNumber) => ({
  seatSection,
  seatRow,
  seatNumber,
  code: `${seatRow}-${seatNumber}`,
  status: "available",
});

const getDefaultForm = () => ({
  id: null,
  image: "",
  name: "",
  artist: "",
  artistDescription: "",
  category: "",
  description: "",
  date: "",
  status: "Upcoming",
  venueName: "",
  address: "",
  venueCapacity: 100,
  tickets: [
    {
      ticketType: "General Admission",
      ticketDescription: "Standard admission ticket",
      ticketPerks: ["Standard Entry"],
      perksInput: "Standard Entry",
      price: 1500,
      seatSection: "Main Hall",
      seatRow: "A",
      quantity: 16,
      seatRows: [{ section: "Main Hall", row: "A", count: 16 }],
      seats: Array.from({ length: 16 }, (_, i) => buildSeat("Main Hall", "A", i + 1)),
    },
  ],
});

// Strip the UI-only fields (perksInput, seatRows, tier-level seatSection/seatRow,
// ids and timestamps) so the body matches what the API accepts.
const buildEventPayload = (form) => ({
  name: form.name,
  artist: form.artist,
  artistDescription: form.artistDescription,
  category: form.category,
  description: form.description,
  image: form.image,
  date: form.date,
  status: form.status,
  venueName: form.venueName,
  address: form.address,
  venueCapacity: Number(form.venueCapacity),
  tickets: (form.tickets || []).map((ticket) => {
    const seats = (ticket.seats || []).map((seat) => ({
      seatSection: seat.seatSection,
      seatRow: seat.seatRow,
      seatNumber: Number(seat.seatNumber),
      code: seat.code,
      status: seat.status,
    }));

    return {
      ticketType: ticket.ticketType,
      ticketDescription: ticket.ticketDescription,
      ticketPerks: ticket.ticketPerks || [],
      price: Number(ticket.price),
      // The tier's declared quantity always matches the seats it owns
      quantity: seats.length || Number(ticket.quantity) || 0,
      seats,
    };
  }),
});

// Hardcoded: the mock data these categories came from was deleted in a08bd4e.
const categories = ref(["Live Concert", "Classical & Gala", "Jazz & Lounge", "Nightlife & DJ"]);
const events = ref([]);
const isLoading = ref(false);
const isSaving = ref(false);

const loadEvents = async () => {
  isLoading.value = true;
  try {
    // The page filters and paginates locally, so pull a full page of results
    const response = await api.get("/admin/events", {
      params: { page: 1, limit: 100 },
    });
    events.value = (response.data.events || []).map(toFormEvent);
  } catch (e) {
    notyf.error(e.response?.data?.message || "Failed to load events.");
  } finally {
    isLoading.value = false;
  }
};

onMounted(loadEvents);

const searchQuery = ref("");
const selectedCategory = ref("");
const isModalOpen = ref(false);
const isEditing = ref(false);
const eventToDelete = ref(null);
const activeSeatMapEvent = ref(null);

const currentPage = ref(1);
const itemsPerPage = 5;
const form = ref(getDefaultForm());

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

watch(currentPage, () => {
  scrollToTop();
});

const isOverCapacity = computed(() => {
  const cap = Number(form.value.venueCapacity) || 0;
  return cap > 0 && getTotalSeatsCount(form.value.tickets) > cap;
});

const filteredEvents = computed(() => {
  const query = searchQuery.value.toLowerCase();

  // API payloads can omit optional strings, so coerce before matching
  const matchesQuery = (value) =>
    String(value || "")
      .toLowerCase()
      .includes(query);

  return events.value.filter((event) => {
    const matchesSearch =
      matchesQuery(event.name) ||
      matchesQuery(event.artist) ||
      matchesQuery(event.artistDescription) ||
      matchesQuery(event.venueName) ||
      matchesQuery(event.address);
    const matchesCategory = selectedCategory.value ? event.category === selectedCategory.value : true;
    return matchesSearch && matchesCategory;
  });
});

const totalPages = computed(() => Math.ceil(filteredEvents.value.length / itemsPerPage) || 1);

const paginatedEvents = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage;
  return filteredEvents.value.slice(start, start + itemsPerPage);
});

const handleSearchOrFilterChange = () => {
  currentPage.value = 1;
};

const openModal = (event = null) => {
  if (event) {
    isEditing.value = true;
    form.value = JSON.parse(JSON.stringify(event));
  } else {
    isEditing.value = false;
    form.value = getDefaultForm();
  }
  isModalOpen.value = true;
};

const closeModal = () => {
  isModalOpen.value = false;
  form.value = getDefaultForm();
};

const saveEvent = async () => {
  if (isSaving.value) return;
  isSaving.value = true;
  try {
    const payload = buildEventPayload(form.value);

    if (isEditing.value) {
      const response = await api.put(`/admin/events/${form.value.id}`, payload);
      const index = events.value.findIndex((e) => e.id === form.value.id);
      if (index !== -1) {
        events.value[index] = toFormEvent(response.data.event);
      }
      notyf.success(response.data.message);
    } else {
      const response = await api.post("/admin/events", payload);
      events.value.unshift(toFormEvent(response.data.event));
      currentPage.value = 1;
      notyf.success(response.data.message);
    }

    closeModal();
  } catch (e) {
    notyf.error(e.response?.data?.message || "Failed to save the event.");
  } finally {
    isSaving.value = false;
  }
};

const deleteEvent = async () => {
  if (!eventToDelete.value || isSaving.value) return;
  isSaving.value = true;
  try {
    const response = await api.delete(`/admin/events/${eventToDelete.value.id}`);

    events.value = events.value.filter((e) => e.id !== eventToDelete.value.id);
    eventToDelete.value = null;

    if (currentPage.value > totalPages.value) {
      currentPage.value = Math.max(1, totalPages.value);
    }

    notyf.success(response.data.message);
  } catch (e) {
    notyf.error(e.response?.data?.message || "Failed to delete the event.");
  } finally {
    isSaving.value = false;
  }
};

const addTicketTier = () => {
  const rowName = String.fromCharCode(65 + form.value.tickets.length);
  form.value.tickets.push({
    ticketType: "",
    ticketDescription: "",
    ticketPerks: [],
    perksInput: "",
    seatSection: "Section " + rowName,
    seatRow: rowName,
    price: 0,
    quantity: 12,
    seatRows: [{ section: "Section " + rowName, row: rowName, count: 12 }],
    seats: Array.from({ length: 12 }, (_, i) => buildSeat("Section " + rowName, rowName, i + 1)),
  });
};

const addSeatRow = (ticket) => {
  if (!ticket.seatRows?.length) ticket.seatRows = deriveSeatRows(ticket);
  const last = ticket.seatRows[ticket.seatRows.length - 1];
  ticket.seatRows.push({
    section: last?.section || ticket.seatSection || "Main Hall",
    row: String.fromCharCode(65 + ticket.seatRows.length),
    count: Number(last?.count) || 12,
  });
};

const removeSeatRow = (ticket, index) => {
  if (ticket.seatRows?.length > 1) ticket.seatRows.splice(index, 1);
};

const removeTicketTier = (index) => {
  if (form.value.tickets.length > 1) form.value.tickets.splice(index, 1);
};

const generateSeatsForTier = (ticket) => {
  // Merge duplicate section+row entries so seat codes stay unique per row
  const merged = new Map();
  (ticket.seatRows?.length ? ticket.seatRows : deriveSeatRows(ticket)).forEach((cfg) => {
    const section = String(cfg.section || "").trim() || "Main Hall";
    const row =
      String(cfg.row || "")
        .trim()
        .toUpperCase() || "A";
    const count = Math.max(1, Math.min(500, Number(cfg.count) || 1));
    const key = `${section}||${row}`;
    const prev = merged.get(key);
    merged.set(key, { section, row, count: (prev?.count || 0) + count });
  });

  const rows = [...merged.values()];
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total > 500) {
    notyf.error("A ticket tier can have at most 500 seats. Reduce the seats per row.");
    return;
  }

  ticket.seatRows = rows;

  // Regenerating renumbers each row from 1, but a seat that keeps its code
  // (same section + row + number) keeps its current status
  const existingStatus = new Map((ticket.seats || []).map((s) => [`${s.seatSection || ""}|${s.code}`, s.status]));
  ticket.seats = rows.flatMap((r) =>
    Array.from({ length: r.count }, (_, i) => {
      const seat = buildSeat(r.section, r.row, i + 1);
      seat.status = existingStatus.get(`${r.section}|${seat.code}`) || "available";
      return seat;
    }),
  );

  // Keep the declared quantity in step with the seats just generated
  ticket.quantity = total;
  if (rows[0]) {
    ticket.seatSection = rows[0].section;
    ticket.seatRow = rows[0].row;
  }
};

// Seat cycling lives on the edit form (the seat map modal is view-only), so
// it targets the tickets in `form`, not the event shown in the seat map.
// Local only: clicking a seat just changes the form state — nothing is sent
// to the API until Save Changes submits the whole event (buildEventPayload
// includes each seat's status), and Cancel discards the change.
const cycleSeatStatus = (seat, ticket) => {
  if (!seat) return;

  const owner = ticket || (form.value.tickets || []).find((t) => (t.seats || []).some((s) => s.code === seat.code));
  if (!owner) {
    notyf.error("Could not find the ticket tier for this seat.");
    return;
  }

  const order = ["available", "hold", "sold", "blocked"];
  seat.status = order[(order.indexOf(seat.status) + 1) % order.length];
};

// Compress an image file to a base64 data URL before it is stored in the
// event document (which has a 16 MB MongoDB limit). Returns a Promise.
const compressImageToDataUrl = (file, { maxWidth = 1200, maxHeight = 900, quality = 0.8, mimeType = "image/jpeg" } = {}) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.naturalWidth;
      let height = img.naturalHeight;

      // Scale down to fit within maxWidth / maxHeight while preserving aspect ratio
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width = Math.floor(width * ratio);
        height = Math.floor(height * ratio);
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not create canvas context."));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      try {
        const dataUrl = canvas.toDataURL(mimeType, quality);
        if (!dataUrl || dataUrl.length === 0) {
          throw new Error("Canvas produced an empty data URL.");
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to load image file."));
    };

    img.src = objectUrl;
  });
};

const handleImageUpload = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    form.value.image = await compressImageToDataUrl(file);
  } catch (err) {
    // Fallback: try the raw FileReader if compression fails
    try {
      form.value.image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = () => reject(new Error("FileReader failed."));
        reader.readAsDataURL(file);
      });
    } catch (fallbackErr) {
      notyf.error("Failed to process the image. Please try a different file.");
      form.value.image = "";
    }
  }
};

const updatePerks = (ticket) => {
  if (ticket.perksInput) {
    ticket.ticketPerks = ticket.perksInput
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
  } else {
    ticket.ticketPerks = [];
  }
};

const getTotalSeatsCount = (tickets) =>
  tickets ? tickets.reduce((sum, t) => sum + (t.seats ? t.seats.length : 0), 0) : 0;
</script>

<template>
  <div class="admin-event-dashboard container-fluid py-5 px-3 px-md-4 d-flex flex-column justify-content-between">
    <div>
      <!-- Header -->
      <header
        class="admin-event-dashboard-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4 pb-3 gap-3"
      >
        <div>
          <h1 class="h3 fw-bold mb-1 admin-event-dashboard-title">Event Ticketing & Seat Allocation</h1>
          <p class="small mb-0 admin-event-dashboard-subtitle">
            Manage events, venues, ticket tiers, and real-time seat statuses
          </p>
        </div>
        <button
          class="btn fw-semibold px-4 py-2 d-inline-flex align-items-center gap-2 shadow-sm border-0 admin-event-create-btn"
          @click="openModal()"
        >
          <span class="fs-5 lh-1">+</span> Create Event
        </button>
      </header>

      <!-- Filters & Search -->
      <div class="row g-3 mb-4">
        <div class="col-12 col-md-8">
          <div class="input-group admin-event-search-group rounded-3 overflow-hidden">
            <span class="input-group-text bg-transparent border-0 ps-3 admin-event-search-icon-wrap">🔍</span>
            <input
              v-model="searchQuery"
              @input="handleSearchOrFilterChange"
              type="text"
              placeholder="Search by event name, artist, venue..."
              class="form-control bg-transparent border-0 shadow-none py-2 px-2 admin-event-search-input"
            />
          </div>
        </div>
        <div class="col-12 col-md-4">
          <select
            v-model="selectedCategory"
            @change="handleSearchOrFilterChange"
            class="form-select py-2 shadow-none admin-event-category-select"
          >
            <option value="">All Categories</option>
            <option v-for="cat in categories" :key="cat" :value="cat">
              {{ cat }}
            </option>
          </select>
        </div>
      </div>

      <!-- Event Table Component -->
      <EventTable
        v-if="!isLoading && paginatedEvents.length > 0"
        :events="paginatedEvents"
        :current-page="currentPage"
        :total-pages="totalPages"
        :filtered-events-length="filteredEvents.length"
        @page-change="(p) => (currentPage = p)"
        @open-seat-map="(ev) => (activeSeatMapEvent = ev)"
        @edit-event="(ev) => openModal(ev)"
        @confirm-delete="(ev) => (eventToDelete = ev)"
      />

      <!-- Loading State -->
      <div v-else-if="isLoading" class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></div>
        <span class="admin-event-dashboard-subtitle">Loading events...</span>
      </div>

      <!-- Empty State -->
      <div v-else class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="fs-1 mb-2">🎟️</div>
        <p class="mb-3 admin-event-dashboard-subtitle">No events found matching your criteria.</p>
        <button
          class="btn btn-sm admin-event-reset-filter-btn"
          @click="
            searchQuery = '';
            selectedCategory = '';
            currentPage = 1;
          "
        >
          Reset Filters
        </button>
      </div>
    </div>

    <!-- Modals -->
    <EventModal
      :is-open="isModalOpen"
      :is-editing="isEditing"
      :form="form"
      :categories="categories"
      :is-over-capacity="isOverCapacity"
      @close="closeModal"
      @save="saveEvent"
      @image-upload="handleImageUpload"
      @add-tier="addTicketTier"
      @remove-tier="removeTicketTier"
      @update-perks="updatePerks"
      @add-seat-row="addSeatRow"
      @remove-seat-row="removeSeatRow"
      @generate-seats="generateSeatsForTier"
      @cycle-seat="cycleSeatStatus"
    />

    <SeatMapModal :event="activeSeatMapEvent" @close="activeSeatMapEvent = null" />

    <DeleteConfirmModal :event="eventToDelete" @close="eventToDelete = null" @confirm="deleteEvent" />
  </div>
</template>
