<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { useRouter } from "vue-router";
import { Notyf } from "notyf";
import api from "../api.js";

const router = useRouter();
const notyf = new Notyf({ duration: 3500, position: { x: "right", y: "top" } });

const rawBookings = ref([]);
const isLoading = ref(true);
const loadError = ref("");
const updatingId = ref(null);
const bookingToDelete = ref(null);
const isDeleting = ref(false);

const bookingStatuses = ["Confirmed", "Pending", "Cancelled", "Refunded"];

const searchQuery = ref("");
const selectedStatus = ref("");
const currentPage = ref(1);
const itemsPerPage = 5;

const capitalize = (str) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "Pending";

// --- FETCH ALL BOOKINGS (ADMIN) ---
const fetchBookings = async () => {
  isLoading.value = true;
  loadError.value = "";
  try {
    const { data } = await api.get("/bookings/admin/all");
    rawBookings.value = Array.isArray(data.bookings) ? data.bookings : [];
  } catch (err) {
    const status = err.response?.status;
    if (status === 401 || status === 403) {
      notyf.error("Admin authorization required.");
      router.push({ name: "Login" });
      return;
    }
    loadError.value =
      err.response?.data?.message || "Failed to load user bookings.";
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  fetchBookings();
});

// Normalize populated MongoDB Booking documents to match the table columns
const bookings = computed(() => {
  return rawBookings.value.map((b) => {
    const customer = b.user_id || {};
    const ev = b.event_id || {};
    const items = Array.isArray(b.items) ? b.items : [];
    const primaryItem = items[0] || {};
    const seatCodes = items.flatMap((i) => i.seatCodes || []);
    const quantity = items.reduce((sum, i) => sum + (Number(i.ticketQuantity) || 0), 0);
    const fullName =
      [customer.firstName, customer.lastName].filter(Boolean).join(" ") ||
      "Unknown Customer";

    return {
      id: b._id,
      bookingCode: b.bookingRef,
      fullName,
      email: customer.email || "",
      eventName: ev.name || "Deleted Event",
      eventDate: ev.date || null,
      ticketType: primaryItem.ticketType || "Standard",
      seatSection: primaryItem.seatSection || "",
      seatCodes,
      quantity,
      unitPrice: Number(primaryItem.ticketPrice) || 0,
      totalPrice: Number(b.totalAmount) || 0,
      status: capitalize(b.bookingStatus),
    };
  });
});

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

watch(currentPage, () => {
  scrollToTop();
});

const filteredBookings = computed(() => {
  return bookings.value.filter((booking) => {
    const query = searchQuery.value.toLowerCase();
    const matchesSearch =
      booking.fullName.toLowerCase().includes(query) ||
      booking.email.toLowerCase().includes(query) ||
      booking.eventName.toLowerCase().includes(query) ||
      booking.ticketType.toLowerCase().includes(query) ||
      (booking.bookingCode &&
        booking.bookingCode.toLowerCase().includes(query));
    const matchesStatus = selectedStatus.value
      ? booking.status === selectedStatus.value
      : true;
    return matchesSearch && matchesStatus;
  });
});

const totalPages = computed(
  () => Math.ceil(filteredBookings.value.length / itemsPerPage) || 1
);

watch(totalPages, (newTotal) => {
  if (currentPage.value > newTotal) {
    currentPage.value = Math.max(1, newTotal);
  }
});

const paginatedBookings = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage;
  return filteredBookings.value.slice(start, start + itemsPerPage);
});

const handleSearchOrFilterChange = () => {
  currentPage.value = 1;
};

const resetFilters = () => {
  searchQuery.value = "";
  selectedStatus.value = "";
  currentPage.value = 1;
};

// PATCH /bookings/admin/:id/status — cycle status & sync seats/tickets on backend
const cycleBookingStatus = async (booking) => {
  if (updatingId.value === booking.id) return;

  const currentIdx = bookingStatuses.indexOf(booking.status);
  const nextLabel = bookingStatuses[(currentIdx + 1) % bookingStatuses.length];
  const nextApiStatus = nextLabel.toLowerCase();

  updatingId.value = booking.id;
  try {
    const { data } = await api.patch(`/bookings/admin/${booking.id}/status`, {
      bookingStatus: nextApiStatus,
    });

    const rawIdx = rawBookings.value.findIndex((b) => b._id === booking.id);
    if (rawIdx !== -1) {
      rawBookings.value[rawIdx].bookingStatus =
        data.booking?.bookingStatus || nextApiStatus;
    }

    notyf.success(`Booking #${booking.bookingCode} updated to ${nextLabel}.`);
  } catch (err) {
    notyf.error(
      err.response?.data?.message || "Failed to update booking status."
    );
  } finally {
    updatingId.value = null;
  }
};

// DELETE /bookings/:id — remove booking & release associated seats
const confirmDeleteBooking = async () => {
  if (!bookingToDelete.value || isDeleting.value) return;

  const target = bookingToDelete.value;
  isDeleting.value = true;
  try {
    await api.delete(`/bookings/${target.id}`);
    rawBookings.value = rawBookings.value.filter((b) => b._id !== target.id);
    notyf.success(`Booking #${target.bookingCode} removed and seats released.`);
    bookingToDelete.value = null;
  } catch (err) {
    notyf.error(err.response?.data?.message || "Failed to remove booking.");
  } finally {
    isDeleting.value = false;
  }
};

const formatDateTime = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getBookingStatusBadgeClass = (status) => {
  switch (status?.toLowerCase()) {
    case "confirmed":
      return "admin-event-badge-upcoming";
    case "pending":
      return "admin-event-badge-live";
    case "cancelled":
    case "refunded":
      return "admin-event-badge-cancelled";
    default:
      return "admin-event-badge-completed";
  }
};

const formatCurrency = (amount) => {
  return Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};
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
            Event Bookings &amp; Orders
          </h1>
          <p class="small mb-0 admin-event-dashboard-subtitle">
            View attendee reservations, ticket tiers, quantities, and payment totals
          </p>
        </div>

        <button
          type="button"
          class="btn btn-sm px-3 py-2 admin-event-action-edit-btn"
          :disabled="isLoading"
          @click="fetchBookings">
          <i class="bi bi-arrow-clockwise me-1"></i>Refresh Bookings
        </button>
      </header>

      <!-- Filters & Search -->
      <div class="row g-3 mb-4">
        <div class="col-12 col-md-8">
          <div
            class="input-group admin-event-search-group rounded-3 overflow-hidden">
            <span
              class="input-group-text bg-transparent border-0 ps-3 admin-event-search-icon-wrap">
              🔍
            </span>
            <input
              v-model="searchQuery"
              @input="handleSearchOrFilterChange"
              type="text"
              placeholder="Search by full name, email, event name, ticket tier, or ref code..."
              class="form-control bg-transparent border-0 shadow-none py-2 px-2 admin-event-search-input" />
          </div>
        </div>
        <div class="col-12 col-md-4">
          <select
            v-model="selectedStatus"
            @change="handleSearchOrFilterChange"
            class="form-select py-2 shadow-none admin-event-category-select">
            <option value="">All Statuses</option>
            <option v-for="st in bookingStatuses" :key="st" :value="st">
              {{ st }}
            </option>
          </select>
        </div>
      </div>

      <!-- Loading State -->
      <div
        v-if="isLoading"
        class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="spinner-border text-warning mx-auto mb-3" role="status">
          <span class="visually-hidden">Loading bookings...</span>
        </div>
        <p class="mb-0 admin-event-dashboard-subtitle">
          Loading customer bookings...
        </p>
      </div>

      <!-- Error State -->
      <div
        v-else-if="loadError"
        class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="fs-1 mb-2">⚠️</div>
        <p class="mb-3 admin-event-dashboard-subtitle">{{ loadError }}</p>
        <button
          type="button"
          class="btn btn-sm admin-event-create-btn px-4"
          @click="fetchBookings">
          Retry
        </button>
      </div>

      <!-- Bookings Table List -->
      <div v-else-if="filteredBookings.length > 0">
        <div
          class="card rounded-4 overflow-hidden shadow-lg admin-event-table-container-card mb-3">
          <div class="table-responsive mb-0">
            <table
              class="table table-hover align-middle mb-0 admin-event-custom-table">
              <thead>
                <tr class="text-uppercase fs-7 admin-event-table-header-tr">
                  <th class="py-3 px-3 ps-4">Full Name</th>
                  <th class="py-3 px-3">Event Name</th>
                  <th class="py-3 px-3">Tickets</th>
                  <th class="py-3 px-3 text-center">Quantity</th>
                  <th class="py-3 px-3">Price</th>
                  <th class="py-3 px-3 pe-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="booking in paginatedBookings"
                  :key="booking.id"
                  class="admin-event-table-body-tr">
                  <!-- Full Name -->
                  <td class="py-3 px-3 ps-4">
                    <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                      <span class="fw-semibold admin-event-title-text">
                        {{ booking.fullName }}
                      </span>
                      <span
                        :class="[
                          'badge fs-8 text-uppercase fw-bold',
                          getBookingStatusBadgeClass(booking.status),
                        ]">
                        {{ booking.status }}
                      </span>
                    </div>
                    <div
                      v-if="booking.email"
                      class="small admin-event-dashboard-subtitle">
                      {{ booking.email }}
                    </div>
                    <div
                      v-if="booking.bookingCode"
                      class="fs-8 mt-1 admin-event-capacity-allocated-text">
                      Ref: #{{ booking.bookingCode }}
                    </div>
                  </td>

                  <!-- Event Name -->
                  <td class="py-3 px-3">
                    <div class="fw-medium mb-1 admin-event-title-text">
                      {{ booking.eventName }}
                    </div>
                    <div
                      v-if="booking.eventDate"
                      class="small admin-event-dashboard-subtitle">
                      {{ formatDateTime(booking.eventDate) }}
                    </div>
                  </td>

                  <!-- Tickets -->
                  <td class="py-3 px-3">
                    <div
                      class="p-2 rounded-3 d-flex flex-column gap-1 admin-event-ticket-tier-inner-card">
                      <div
                        class="d-flex justify-content-between align-items-center gap-2">
                        <span class="fw-semibold small admin-event-title-text">
                          {{ booking.ticketType }}
                        </span>
                        <span
                          v-if="booking.seatSection"
                          class="small admin-event-dashboard-subtitle">
                          📍 {{ booking.seatSection }}
                        </span>
                      </div>
                      <div
                        v-if="booking.seatCodes && booking.seatCodes.length"
                        class="d-flex flex-wrap gap-1 mt-1">
                        <span
                          v-for="(code, idx) in booking.seatCodes"
                          :key="idx"
                          class="badge fw-normal fs-8 admin-event-custom-magenta-badge">
                          {{ code }}
                        </span>
                      </div>
                    </div>
                  </td>

                  <!-- Quantity -->
                  <td class="py-3 px-3 text-center">
                    <span class="fw-bold admin-event-title-text">
                      {{ booking.quantity }}
                    </span>
                    <div class="fs-8 admin-event-dashboard-subtitle">
                      {{ booking.quantity === 1 ? "ticket" : "tickets" }}
                    </div>
                  </td>

                  <!-- Price -->
                  <td class="py-3 px-3">
                    <div class="fw-bold admin-event-title-text">
                      ₱{{ formatCurrency(booking.totalPrice) }}
                    </div>
                    <div
                      v-if="booking.unitPrice"
                      class="fs-8 admin-event-dashboard-subtitle">
                      ₱{{ formatCurrency(booking.unitPrice) }} each
                    </div>
                  </td>

                  <!-- Actions -->
                  <td class="py-3 px-3 pe-4 text-center">
                    <div
                      class="d-flex flex-column gap-2 align-items-center mx-auto"
                      style="width: 110px">
                      <button
                        class="btn btn-sm w-100 py-1 fs-8 admin-event-action-edit-btn"
                        :disabled="updatingId === booking.id"
                        @click="cycleBookingStatus(booking)"
                        title="Cycle booking status">
                        {{ updatingId === booking.id ? "Saving..." : "Toggle Status" }}
                      </button>
                      <button
                        class="btn btn-sm w-100 py-1 fs-8 admin-event-action-delete-btn"
                        :disabled="updatingId === booking.id"
                        @click="bookingToDelete = booking">
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Pagination Controls -->
        <nav
          v-if="totalPages > 1"
          class="d-flex justify-content-between align-items-center px-2 py-3">
          <div class="small admin-event-dashboard-subtitle">
            Showing page
            <strong class="admin-event-title-text">{{ currentPage }}</strong> of
            <strong class="admin-event-title-text">{{ totalPages }}</strong>
            ({{ filteredBookings.length }} total bookings)
          </div>
          <ul class="pagination pagination-sm mb-0">
            <li :class="['page-item', { disabled: currentPage === 1 }]">
              <button
                class="page-link admin-event-pagination-btn"
                @click="currentPage--"
                :disabled="currentPage === 1">
                Previous
              </button>
            </li>
            <li
              v-for="page in totalPages"
              :key="page"
              :class="['page-item', { active: page === currentPage }]">
              <button
                class="page-link admin-event-pagination-btn"
                @click="currentPage = page">
                {{ page }}
              </button>
            </li>
            <li
              :class="['page-item', { disabled: currentPage === totalPages }]">
              <button
                class="page-link admin-event-pagination-btn"
                @click="currentPage++"
                :disabled="currentPage === totalPages">
                Next
              </button>
            </li>
          </ul>
        </nav>
      </div>

      <!-- Empty State -->
      <div
        v-else
        class="card rounded-4 p-5 text-center admin-event-empty-state-box">
        <div class="fs-1 mb-2">🧾</div>
        <p class="mb-3 admin-event-dashboard-subtitle">
          No bookings found matching your criteria.
        </p>
        <button
          v-if="searchQuery || selectedStatus"
          class="btn btn-sm admin-event-reset-filter-btn"
          @click="resetFilters">
          Reset Filters
        </button>
      </div>
    </div>

    <!-- Delete Confirmation Modal -->
    <div
      v-if="bookingToDelete"
      class="admin-modal-backdrop"
      @click.self="!isDeleting && (bookingToDelete = null)">
      <div class="card rounded-4 p-4 shadow-lg admin-modal-card admin-delete-modal-card">
        <h5 class="fw-bold mb-2 admin-event-title-text">Remove Booking</h5>
        <p class="small admin-event-dashboard-subtitle mb-3">
          Are you sure you want to permanently remove booking
          <strong class="text-white">#{{ bookingToDelete.bookingCode }}</strong>
          for <strong class="text-white">{{ bookingToDelete.fullName }}</strong>?
          All associated seats ({{ bookingToDelete.seatCodes.join(", ") }}) will be released back to available inventory.
        </p>
        <div class="d-flex justify-content-end gap-2">
          <button
            type="button"
            class="btn btn-sm px-3 admin-event-action-edit-btn"
            :disabled="isDeleting"
            @click="bookingToDelete = null">
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-sm px-3 admin-event-action-delete-btn"
            :disabled="isDeleting"
            @click="confirmDeleteBooking">
            {{ isDeleting ? "Removing..." : "Confirm Remove" }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>