<template>
  <!-- Loading State -->
  <div v-if="isLoading" class="container py-5 text-center" style="min-height: 70vh">
    <div class="spinner-border text-warning mt-5 mb-3" role="status">
      <span class="visually-hidden">Loading event details...</span>
    </div>
    <p class="text-secondary small">Loading event details and live seat availability...</p>
  </div>

  <!-- Error / Not Found State -->
  <div v-else-if="loadError || !event" class="container py-5 text-center" style="min-height: 70vh">
    <i class="bi bi-exclamation-circle display-4 text-warning mt-5 mb-3 d-block"></i>
    <h3 class="fw-bold text-white mb-2">Event Unavailable</h3>
    <p class="text-secondary small mb-4">{{ loadError || "This event could not be found." }}</p>
    <div class="d-flex justify-content-center gap-2">
      <button type="button" class="btn btn-outline-light btn-sm px-3" @click="router.push('/events')">
        <i class="bi bi-arrow-left me-1"></i>Back to Events
      </button>
      <button type="button" class="btn btn-gold btn-sm px-4" @click="fetchEvent">
        <i class="bi bi-arrow-clockwise me-1"></i>Retry
      </button>
    </div>
  </div>

  <!-- Dynamic Event Details Layout -->
  <div v-else class="event-page">
    <!-- ============ LEFT COLUMN: EVENT CONTENT ============ -->
    <div class="event-content">
      <div class="banner">
        <div class="banner-media">
          <img
            :src="event.image || fallbackImage"
            :alt="event.name"
            class="banner-img" />
        </div>
        <div class="badge-row">
          <span class="badge badge-magenta">{{ event.category }}</span>
          <span class="badge badge-dark">{{ event.status }}</span>
          <span v-if="isBookableEvent && allSoldOut" class="badge badge-sold-out">
            Sold Out
          </span>
        </div>
        <div class="banner-strip">
          <div class="strip-left">
            <i class="bi bi-geo-alt-fill"></i> {{ event.venueName }}
            <span class="strip-sep">|</span>
            <span class="strip-detail">{{ event.venueCapacity }} capacity</span>
          </div>
          <div class="strip-right">
            <i class="bi bi-ticket-perforated"></i> {{ totalSeatsLeft }}
            {{ totalSeatsLeft === 1 ? "Seat" : "Seats" }} Left
          </div>
        </div>
      </div>

      <div class="mt-3">
        <span class="event-kicker">
          <i class="bi bi-stars"></i> G-ONE Curated Event // {{ event.category }}
        </span>
        <h1 class="event-title">{{ event.name }}</h1>
      </div>

      <!-- 3-Column Event Metadata -->
      <div class="meta-grid">
        <div class="meta-card">
          <div class="meta-label">Date &amp; Evening</div>
          <div class="meta-value">
            <i class="bi bi-calendar-event"></i> {{ dateLong }}
          </div>
          <div class="meta-sub">Doors open at {{ doorsOpen }}</div>
        </div>
        <div class="meta-card">
          <div class="meta-label">Show Start</div>
          <div class="meta-value">
            <i class="bi bi-clock"></i> {{ time24 }} Sharp
          </div>
          <div class="meta-sub">Status: {{ event.status }}</div>
        </div>
        <div class="meta-card">
          <div class="meta-label">Venue</div>
          <div class="meta-value">
            <i class="bi bi-geo-alt"></i> {{ event.venueName }}
          </div>
          <div class="meta-sub">{{ event.address }}</div>
        </div>
      </div>

      <!-- Event Description -->
      <div class="event-section">
        <div class="section-head">
          <h2 class="section-title">Event Details</h2>
        </div>
        <p class="lead">
          {{ event.description || "Join us for an exclusive live performance hosted through G-ONE." }}
        </p>
      </div>

      <!-- Featured Artist -->
      <div class="event-section">
        <div class="section-head">
          <h2 class="section-title">Featured Artist</h2>
        </div>
        <div class="artist-profile">
          <div class="artist-name">{{ event.artist }}</div>
          <p class="lead">
            {{ event.artistDescription || "Featured live performer for this G-ONE event." }}
          </p>
        </div>
      </div>
    </div>

    <!-- ============ RIGHT COLUMN: BOOKING PANEL ============ -->
    <div class="booking-panel">
      <div class="booking-card">
        <div class="allocation">
          <span class="alloc-badge">Patron Allocation</span>
            <span :class="['alloc-badge', allocationBadgeClass]">
              {{ allocationBadgeText }}
            </span>
        </div>

        <div class="price-range">
          <span class="price-big">{{ priceRange }}</span>
          <span class="price-sub">/ attendee</span>
        </div>
        <p class="price-note">
          Select a seating tier and quantity below to choose your exact seats on the venue map.
        </p>

        <div class="tier-title">
          <span class="tier-label">Select Your Access Tier</span>
        </div>

        <!-- Ticket Tiers from MongoDB -->
        <div v-if="tiers.length > 0" class="tiers">
          <div
            v-for="tier in tiers"
            :key="tier.id"
            :class="[
              'tier-card',
              { selected: selectedTierId === tier.id, 'opacity-50': tier.capacity === 0 },
            ]"
            @click="selectTier(tier)">
            <input
              type="radio"
              :name="event._id"
              :id="tier.id"
              :checked="selectedTierId === tier.id"
              :disabled="tier.capacity === 0"
              @change="selectTier(tier)"
              class="tier-radio" />
            <div class="tier-body">
              <div class="tier-name-row">
                <span class="tier-name">{{ tier.name }}</span>
                <span class="tier-price">{{ peso(tier.price) }}</span>
              </div>
              <p class="tier-desc">
                {{ tier.desc || `${tier.seatSection} — Row ${tier.seatRow}` }}
              </p>
              <div class="d-flex align-items-center justify-content-between gap-2">
                <span v-if="tier.badge" class="tier-badge">{{ tier.badge }}</span>
                <span class="small text-secondary ms-auto">
                  {{ tier.capacity > 0 ? `${tier.capacity} left` : "Sold Out" }}
                </span>
              </div>
            </div>
          </div>
        </div>
        <p v-else class="perks-empty mb-3">No ticket tiers configured for this event yet.</p>

        <!-- Quantity Stepper -->
        <div class="attendees">
          <label class="att-label">Attendees</label>
          <div class="att-control">
            <button
              type="button"
              class="att-btn"
              :disabled="!selectedTier || qty <= 1"
              @click="changeQty(-1)">
              −
            </button>
            <span class="att-qty">{{ qty }}</span>
            <button
              type="button"
              class="att-btn"
              :disabled="!selectedTier || qty >= maxQty"
              @click="changeQty(1)">
              +
            </button>
          </div>
          <span class="att-note">Max 6 seats per patron order</span>
        </div>

        <!-- Sold-out or Closed Guard -->
        <div v-if="!isBookableEvent" class="alert alert-warning mt-3 py-2 small">
          <i class="bi bi-info-circle-fill me-1"></i>
          Bookings are currently closed because this event is <strong>{{ event.status }}</strong>.
        </div>
        <div v-else-if="allSoldOut" class="alert alert-danger mt-3 py-2 small">
          <i class="bi bi-exclamation-triangle-fill me-1"></i>
          All seating tiers are currently sold out.
        </div>

        <!-- Perks -->
        <div class="addons-section">
          <h4 class="addons-title">Included With Your Seating</h4>
          <ul v-if="selectedTier && selectedTier.perks.length" class="perks-list">
            <li v-for="perk in selectedTier.perks" :key="perk" class="perk-item">
              {{ perk }}
            </li>
          </ul>
          <p v-else class="perks-empty">
            {{ selectedTier ? "Standard admission entry included." : "Select a seating tier to see what is included." }}
          </p>
        </div>

        <!-- Order Summary -->
        <div class="order-summary">
          <div v-if="selectedTier" class="order-line">
            <span class="order-line-name">
              Pass Allocation ({{ selectedTier.name }} × {{ qty }})
            </span>
            <span class="order-line-price">{{ peso(orderTotal) }}</span>
          </div>
          <div v-else class="order-empty">
            Select a seating tier to see your order summary.
          </div>
          <div class="order-divider"></div>
          <div class="order-total-header">
            <span class="order-total-label">TOTAL INVESTMENT</span>
            <span class="order-tax-right">Taxes Included</span>
          </div>
          <span class="order-total-big">{{ peso(orderTotal) }}</span>
        </div>

        <!-- Primary Action -->
        <button
          type="button"
          class="btn btn-gold w-100 checkout-btn"
          :disabled="!canCheckout"
          @click="openSeatSelection">
          {{ checkoutButtonLabel }}
        </button>
        <p class="secure-note">
          Real-Time Seat Locking · 10-Minute Checkout Hold
        </p>
      </div>

      <!-- Accommodations Card -->
      <div class="patron-accom">
        <div class="accom-row">
          <span class="accom-icon">🎟️</span>
          <div class="accom-text">
            <div class="accom-title">Special Patron Accommodations?</div>
            <div class="accom-sub">
              Contact our support team for ADA seating or dietary requests.
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Step 1: Real Seat Selection Modal -->
    <SeatSelection
      v-if="step === 'seats'"
      :event-name="event.name"
      :venue="event.venueName"
      :when="dateLong + ' · ' + time24"
      :tier="selectedTier"
      :tiers="tiers"
      :qty="qty"
      :initial-seats="selectedSeats"
      :submitting="isLockingSeats"
      @close="closeSeats"
      @confirm="onSeatsConfirmed" />

    <!-- Step 2: Live Checkout & Confirmation Modal -->
    <BookingCheckout
      v-if="step === 'payment' && pendingBooking"
      :booking="pendingBooking"
      :event-name="event.name"
      :venue="event.venueName"
      :when="dateLong + ' · ' + time24"
      :tier-name="selectedTier?.name"
      :qty="qty"
      :seats="selectedSeats"
      :subtotal="pendingBooking.totalAmount"
      :total="pendingBooking.totalAmount"
      currency="₱"
      @cancel-hold="handleCancelHold"
      @confirmed="handleBookingConfirmed"
      @reset="resetFlow" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Notyf } from "notyf";
import api from "../api.js";
import { useGlobalStore } from "../stores/global.js";
import BookingCheckout from "../components/BookingCheckout.vue";
import SeatSelection from "../components/SeatSelection.vue";

const props = defineProps({
  id: { type: String, default: "" },
});

const route = useRoute();
const router = useRouter();
const { user } = useGlobalStore();
const notyf = new Notyf({ duration: 3500, position: { x: "right", y: "top" } });

const fallbackImage =
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80";

// --- EVENT & LOADING STATE ---
const event = ref(null);
const isLoading = ref(true);
const loadError = ref("");

// --- BOOKING FLOW STATE ---
const step = ref("select"); // 'select' | 'seats' | 'payment'
const selectedTierId = ref(null);
const qty = ref(1);
const selectedSeats = ref([]);
const isLockingSeats = ref(false);
const pendingBooking = ref(null);

const currentEventId = computed(() => props.id || route.params.id);
const isLoggedIn = computed(() => Boolean(user?.token || localStorage.getItem("token")));

// --- FETCH LIVE EVENT & SEATS ---
const fetchEvent = async (silent = false) => {
  if (!silent) {
    isLoading.value = true;
    loadError.value = "";
  }
  try {
    const { data } = await api.get(`/events/${currentEventId.value}`);
    event.value = data.event || null;

    // Keep selectedTierId valid if event refreshed
    if (selectedTierId.value) {
      const stillExists = tiers.value.find(
        (t) => t.id === selectedTierId.value && t.capacity > 0
      );
      if (!stillExists) {
        selectedTierId.value = null;
      } else {
        qty.value = Math.min(qty.value, maxQty.value);
      }
    }
  } catch (err) {
    if (!silent) {
      loadError.value =
        err.response?.data?.message || "Unable to load this event right now.";
    }
  } finally {
    if (!silent) isLoading.value = false;
  }
};

onMounted(() => {
  fetchEvent();
});

watch(currentEventId, () => {
  resetFlow();
  fetchEvent();
});

// --- DERIVED EVENT DATES & TIERS ---
const hhmm = (d) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const eventDate = computed(() => (event.value?.date ? new Date(event.value.date) : new Date()));
const dateLong = computed(() =>
  eventDate.value.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  })
);
const time24 = computed(() => hhmm(eventDate.value));
const doorsOpen = computed(() =>
  hhmm(new Date(eventDate.value.getTime() - 60 * 60 * 1000))
);

const tiers = computed(() =>
  (event.value?.tickets || []).map((ticket) => {
    const seats = Array.isArray(ticket.seats) ? ticket.seats : [];
    const availableCount = seats.filter((s) => s.status === "available").length;
    return {
      id: ticket._id, // Real MongoDB subdocument ObjectId for POST /bookings
      name: ticket.ticketType,
      price: Number(ticket.price) || 0,
      capacity: availableCount,
      desc: ticket.ticketDescription,
      badge: ticket.ticketPerks?.[0] || null,
      seatSection: ticket.seatSection,
      seatRow: ticket.seatRow,
      perks: ticket.ticketPerks || [],
      seats, // Real embedded seat objects from MongoDB
    };
  })
);

const isBookableEvent = computed(() =>
  ["Upcoming", "Live"].includes(event.value?.status)
);
const selectedTier = computed(() =>
  tiers.value.find((t) => t.id === selectedTierId.value)
);
const allSoldOut = computed(
  () => tiers.value.length === 0 || tiers.value.every((t) => t.capacity === 0)
);
const canCheckout = computed(
  () =>
    isBookableEvent.value &&
    !!selectedTier.value &&
    qty.value > 0 &&
    selectedTier.value.capacity > 0
);

const allocationBadgeText = computed(() => {
  if (!isBookableEvent.value) return event.value?.status || "Closed";
  if (allSoldOut.value) return "Sold Out";
  return "Live Booking Open";
});

const allocationBadgeClass = computed(() => {
  if (!isBookableEvent.value) return "alloc-closed";
  if (allSoldOut.value) return "alloc-sold-out";
  return "alloc-active";
});

const MAX_SEATS_PER_ORDER = 6;
const maxQty = computed(() =>
  Math.min(selectedTier.value?.capacity ?? MAX_SEATS_PER_ORDER, MAX_SEATS_PER_ORDER)
);

const orderTotal = computed(() =>
  selectedTier.value ? selectedTier.value.price * qty.value : 0
);

const peso = (v) => "₱" + Number(v || 0).toLocaleString("en-PH");

const priceRange = computed(() => {
  const prices = tiers.value.map((t) => t.price).filter((p) => p >= 0);
  if (!prices.length) return "—";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? peso(low) : `${peso(low)} — ${peso(high)}`;
});

const totalSeatsLeft = computed(() =>
  tiers.value.reduce((sum, t) => sum + t.capacity, 0)
);

const checkoutButtonLabel = computed(() => {
  if (!isBookableEvent.value) return `Event ${event.value?.status}`;
  if (allSoldOut.value) return "Sold Out";
  if (!selectedTier.value) return "Select seating to continue";
  return "Select Seats & Checkout";
});

// --- ACTIONS ---
function selectTier(t) {
  if (t.capacity === 0) return;
  selectedTierId.value = t.id;
  qty.value = Math.min(qty.value, maxQty.value);
}

function changeQty(d) {
  if (!selectedTier.value) return;
  const next = qty.value + d;
  if (next < 1 || next > maxQty.value) return;
  qty.value = next;
}

async function openSeatSelection() {
  if (!canCheckout.value) return;

  if (!isLoggedIn.value) {
    notyf.error("Please log in to select seats and book tickets.");
    router.push({ name: "Login" });
    return;
  }

  if (user?.isAdmin) {
    notyf.error("Admin accounts cannot place customer bookings.");
    return;
  }

  // Refresh latest seats before opening seat map
  await fetchEvent(true);
  if (!selectedTier.value || selectedTier.value.capacity < qty.value) {
    notyf.error("Not enough seats remaining in this tier. Please adjust your selection.");
    return;
  }

  step.value = "seats";
}

// POST /bookings — lock selected seats & create 10-minute pending hold
async function onSeatsConfirmed(seatCodes) {
  if (!selectedTier.value || isLockingSeats.value) return;
  isLockingSeats.value = true;

  try {
    const { data } = await api.post("/bookings", {
      event_id: event.value._id,
      ticketType_id: selectedTier.value.id,
      seatCodes,
    });

    pendingBooking.value = data.booking;
    selectedSeats.value = seatCodes;
    step.value = "payment";
    notyf.success("Seats locked for 10 minutes. Complete payment to confirm.");
  } catch (err) {
    const status = err.response?.status;
    const msg =
      err.response?.data?.message || "Could not lock selected seats. Please try again.";
    notyf.error(msg);

    if (status === 401 || status === 403) {
      step.value = "select";
      router.push({ name: "Login" });
    } else {
      // Refresh live map (e.g. on 409 Conflict if another user grabbed a seat)
      selectedSeats.value = [];
      await fetchEvent(true);
    }
  } finally {
    isLockingSeats.value = false;
  }
}

// DELETE /bookings/:id — release seat hold when user backs out or closes checkout modal
async function handleCancelHold(reason = "") {
  const bookingId = pendingBooking.value?._id;
  pendingBooking.value = null;

  if (bookingId) {
    try {
      await api.delete(`/bookings/${bookingId}`);
      if (reason === "expired") {
        notyf.error("Your seat hold expired and the seats have been released.");
      } else {
        notyf.success("Seat hold released.");
      }
    } catch {
      // Hold may have already expired or been cleared server-side
    }
  }

  await fetchEvent(true);
  selectedSeats.value = [];
  step.value = reason === "expired" ? "select" : "seats";
}

async function handleBookingConfirmed() {
  // Refresh event inventory in the background so sold seats update immediately
  await fetchEvent(true);
}

function closeSeats() {
  step.value = "select";
  selectedSeats.value = [];
}

function resetFlow() {
  step.value = "select";
  pendingBooking.value = null;
  selectedSeats.value = [];
  selectedTierId.value = null;
  qty.value = 1;
}
</script>

<style scoped src="../assets/EventDetailsPage.css"></style>