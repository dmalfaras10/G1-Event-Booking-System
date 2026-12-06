<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { eventCategories } from "../data/mockEvents";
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

const toFormEvent = (event) => ({
  ...event,
  id: event.id || event._id,
  date: toDateTimeLocal(event.date),
  tickets: (event.tickets || []).map((ticket) => ({
    ...ticket,
    perksInput: (ticket.ticketPerks || []).join(", "),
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
      seats: Array.from({ length: 16 }, (_, i) =>
        buildSeat("Main Hall", "A", i + 1),
      ),
    },
  ],
});

// Strip the UI-only fields (perksInput, tier-level seatSection/seatRow, ids and
// timestamps) so the body matches what the API accepts.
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

const categories = ref(eventCategories);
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
    const matchesCategory = selectedCategory.value
      ? event.category === selectedCategory.value
      : true;
    return matchesSearch && matchesCategory;
  });
});

const totalPages = computed(
  () => Math.ceil(filteredEvents.value.length / itemsPerPage) || 1,
);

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

    events.value = events.value.filter(
      (e) => e.id !== eventToDelete.value.id,
    );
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
    seats: Array.from({ length: 12 }, (_, i) =>
      buildSeat("Section " + rowName, rowName, i + 1),
    ),
  });
};

const removeTicketTier = (index) => {
  if (form.value.tickets.length > 1) form.value.tickets.splice(index, 1);
};

const generateSeatsForTier = (ticket) => {
  const count = Math.max(1, Math.min(500, Number(ticket.quantity) || 1));
  const row = (ticket.seatRow || "A").trim().toUpperCase();
  const section = (ticket.seatSection || "Section " + row).trim();
  ticket.seats = Array.from({ length: count }, (_, i) =>
    buildSeat(section, row, i + 1),
  );
  // Keep the declared quantity in step with the seats just generated
  ticket.quantity = count;
};

const cycleSeatStatus = async (seat) => {
  const event = activeSeatMapEvent.value;
  if (!event || isSaving.value) return;

  // Seats are nested under a tier, so find the one that owns this seat
  const ticket = (event.tickets || []).find((t) =>
    (t.seats || []).some((s) => s.code === seat.code),
  );

  if (!ticket) {
    notyf.error("Could not find the ticket tier for this seat.");
    return;
  }

  const order = ["available", "hold", "sold", "blocked"];
  const nextStatus = order[(order.indexOf(seat.status) + 1) % order.length];

  isSaving.value = true;
  try {
    const response = await api.patch(
      `/admin/events/${event.id}/tickets/${ticket.id}/seats/${encodeURIComponent(seat.code)}`,
      { status: nextStatus },
    );

    seat.status = nextStatus;
    notyf.success(response.data.message);
  } catch (e) {
    notyf.error(
      e.response?.data?.message || "Failed to update the seat status.",
    );
  } finally {
    isSaving.value = false;
  }
};

const handleImageUpload = (e) => {
  const file = e.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      form.value.image = event.target.result;
    };
    reader.readAsDataURL(file);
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
  tickets
    ? tickets.reduce((sum, t) => sum + (t.seats ? t.seats.length : 0), 0)
    : 0;
</script>

<template>
  <div
    class="admin-event-dashboard container-fluid py-5 px-3 px-md-4 d-flex flex-column justify-content-between">
    <div>
      <!-- Header -->
      <header
        class="admin-event-dashboard-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4 pb-3 gap-3">
        <div>
          <h1 class="h3 fw-bold mb-1 admin-event-dashboard-title">
            Event Ticketing & Seat Allocation
          </h1>
          <p class="small mb-0 admin-event-dashboard-subtitle">
            Manage events, venues, ticket tiers, and real-time seat statuses
          </p>
        </div>
        <button
          class="btn fw-semibold px-4 py-2 d-inline-flex align-items-center gap-2 shadow-sm border-0 admin-event-create-btn"
          @click="openModal()">
          <span class="fs-5 lh-1">+</span> Create Event
        </button>
      </header>

      <!-- Filters & Search -->
      <div class="row g-3 mb-4">
        <div class="col-12 col-md-8">
          <div
            class="input-group admin-event-search-group rounded-3 overflow-hidden">
            <span
              class="input-group-text bg-transparent border-0 ps-3 admin-event-search-icon-wrap"
              >🔍</span
            >
            <input
              v-model="searchQuery"
              @input="handleSearchOrFilterChange"
              type="text"
              placeholder="Search by event name, artist, venue..."
              class="form-control bg-transparent border-0 shadow-none py-2 px-2 admin-event-search-input" />
          </div>
        </div>
        <div class="col-12 col-md-4">
          <select
            v-model="selectedCategory"
            @change="handleSearchOrFilterChange"
            class="form-select py-2 shadow-none admin-event-category-select">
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
        @confirm-delete="(ev) => (eventToDelete = ev)" />

      <!-- Loading State -->
      <div
        v-else-if="isLoading"
        class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div
          class="spinner-border spinner-border-sm me-2"
          role="status"
          aria-hidden="true"></div>
        <span class="admin-event-dashboard-subtitle">Loading events...</span>
      </div>

      <!-- Empty State -->
      <div
        v-else
        class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="fs-1 mb-2">🎟️</div>
        <p class="mb-3 admin-event-dashboard-subtitle">
          No events found matching your criteria.
        </p>
        <button
          class="btn btn-sm admin-event-reset-filter-btn"
          @click="
            searchQuery = '';
            selectedCategory = '';
            currentPage = 1;
          ">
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
      @generate-seats="generateSeatsForTier"
      @cycle-seat="cycleSeatStatus" />

    <SeatMapModal
      :event="activeSeatMapEvent"
      @close="activeSeatMapEvent = null"
      @cycle-seat="cycleSeatStatus" />

    <DeleteConfirmModal
      :event="eventToDelete"
      @close="eventToDelete = null"
      @confirm="deleteEvent" />
  </div>
</template>
