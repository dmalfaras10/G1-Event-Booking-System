<script setup>
import { ref, computed, onMounted } from "vue";
import api from "../api.js";

const props = defineProps({
  events: {
    type: Array,
    default: () => [],
  },
  carouselId: {
    type: String,
    default: "gOneHeroCarousel",
  },
  interval: {
    type: Number,
    default: 5500,
  },
});

const apiEvents = ref([]);
const isLoading = ref(false);

const formatEvent = (ev) => {
  const dateObj = new Date(ev.date);
  const tickets = ev.tickets || [];
  const remainingTickets =
    ev.remainingTickets ??
    tickets.reduce(
      (sum, tier) =>
        sum + (tier.seats || []).filter((s) => s.status === "available").length,
      0
    );

  return {
    ...ev,
    eventName: ev.eventName ?? ev.name,
    eventCategory: ev.eventCategory ?? ev.category,
    location: ev.location ?? ev.address,
    eventImage: ev.eventImage ?? ev.image,
    eventDescription: ev.eventDescription ?? ev.description,
    dateBadge:
      ev.dateBadge ??
      dateObj
        .toLocaleDateString("en-US", { month: "short", day: "2-digit" })
        .toUpperCase(),
    timeFormatted:
      ev.timeFormatted ??
      `${dateObj.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })} PHT`,
    remainingTickets,
  };
};

const featuredEvents = computed(() => {
  const source = props.events.length ? props.events : apiEvents.value;
  return source.slice(0, 3).map(formatEvent);
});

const fetchEvents = async () => {
  if (props.events.length) return;
  isLoading.value = true;
  try {
    const { data } = await api.get("/events");
    apiEvents.value = data.events || [];
  } catch (err) {
    console.error("Failed to load hero events:", err);
  } finally {
    isLoading.value = false;
  }
};

onMounted(fetchEvents);
</script>

<template>
  <section class="hero-section py-5 px-3 px-md-4 px-lg-5">
    <!-- 1. Loading State (Skeleton matching hero-slide layout) -->
    <div
      v-if="isLoading"
      class="hero-carousel-wrapper rounded-4 overflow-hidden"
      aria-busy="true"
      aria-label="Loading featured events">
      <div class="hero-slide bg-dark position-relative">
        <div class="hero-overlay"></div>
        <div
          class="hero-content position-relative z-2 p-4 p-md-5 w-100 placeholder-glow">
          <div class="col-lg-8 col-xl-7">
            <!-- Badge Skeletons -->
            <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
              <span class="placeholder col-3 rounded-pill py-2"></span>
              <span class="placeholder col-2 rounded-pill py-2"></span>
            </div>
            <!-- Title Skeleton -->
            <h1 class="display-5 mb-3">
              <span class="placeholder col-8 rounded"></span>
            </h1>
            <!-- Meta Skeleton -->
            <div class="d-flex flex-wrap align-items-center gap-3 mb-3">
              <span class="placeholder col-4 rounded"></span>
              <span class="placeholder col-2 rounded"></span>
            </div>
            <!-- Description Skeleton -->
            <p class="lead mb-4">
              <span class="placeholder col-11 rounded mb-2"></span>
              <span class="placeholder col-9 rounded"></span>
            </p>
            <!-- Action Button Skeletons -->
            <div class="d-flex flex-wrap align-items-center gap-3">
              <span class="btn hero-btn-gold disabled placeholder col-3 py-2"></span>
              <span class="btn hero-btn-surface disabled placeholder col-3 py-2"></span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Loaded State (Carousel) -->
    <div
      v-else-if="featuredEvents.length > 0"
      :id="carouselId"
      class="carousel slide carousel-fade hero-carousel-wrapper rounded-4 overflow-hidden"
      data-bs-ride="carousel"
      :data-bs-interval="interval">
      <!-- Carousel Indicators -->
      <div class="carousel-indicators hero-indicators">
        <button
          v-for="(event, index) in featuredEvents"
          :key="`indicator-${event._id}`"
          type="button"
          :data-bs-target="`#${carouselId}`"
          :data-bs-slide-to="index"
          :class="{ active: index === 0 }"
          :aria-current="index === 0 ? 'true' : undefined"
          :aria-label="`Slide ${index + 1}`"></button>
      </div>
      <!-- Carousel Slides -->
      <div class="carousel-inner">
        <div
          v-for="(event, index) in featuredEvents"
          :key="event._id"
          class="carousel-item"
          :class="{ active: index === 0 }">
          <div
            class="hero-slide"
            :style="{ backgroundImage: `url(${event.eventImage})` }">
            <div class="hero-overlay"></div>

            <div class="hero-content position-relative z-2 p-4 p-md-5 w-100">
              <div class="col-lg-8 col-xl-7">
                <!-- Meta & Ticket Inventory Badges -->
                <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
                  <span class="hero-badge">
                    <i class="bi bi-star-fill me-1"></i>
                    {{ event.eventCategory }} &bull; {{ event.dateBadge }}
                  </span>
                  <!-- Inventory status badge driven by remainingTickets -->
                  <span
                    class="hero-status-badge"
                    :class="{
                      'hero-status-urgent': event.remainingTickets <= 20,
                    }">
                    <i
                      :class="
                        event.remainingTickets === 0
                          ? 'bi bi-x-circle-fill me-1'
                          : 'bi bi-fire me-1'
                      "></i>
                    <template v-if="event.remainingTickets === 0"
                      >Sold Out</template
                    >
                    <template v-else-if="event.remainingTickets <= 20"
                      >Low Stock &bull;
                      {{ event.remainingTickets }} left</template
                    >
                    <template v-else
                      >Selling Fast &bull;
                      {{ event.remainingTickets }} left</template
                    >
                  </span>
                </div>
                <!-- Title -->
                <h1 class="hero-title display-5 fw-bold mb-3">
                  {{ event.eventName }}
                </h1>
                <!-- Venue & Time Meta -->
                <div
                  class="hero-meta d-flex flex-wrap align-items-center gap-3 mb-3">
                  <span>
                    <i class="bi bi-geo-alt-fill me-1 hero-text-gold"></i>
                    {{ event.venueName }}, {{ event.location }}
                  </span>
                  <span class="hero-meta-divider">&bull;</span>
                  <span>
                    <i class="bi bi-clock me-1 hero-text-gold"></i>
                    {{ event.timeFormatted }}
                  </span>
                </div>
                <!-- Description -->
                <p class="hero-description lead mb-4">
                  {{ event.eventDescription }}
                </p>
                <!-- Action Buttons (Disabled if remainingTickets === 0) -->
                <div class="d-flex flex-wrap align-items-center gap-3">
                  <router-link
                    :to="
                      event.remainingTickets === 0
                        ? ''
                        : { name: 'EventDetails', params: { id: event._id } }
                    "
                    class="btn hero-btn-gold px-4 py-2"
                    :class="{ disabled: event.remainingTickets === 0 }"
                    :aria-disabled="event.remainingTickets === 0"
                    :tabindex="event.remainingTickets === 0 ? -1 : undefined"
                    @click="event.remainingTickets === 0 && $event.preventDefault()">
                    <i class="bi bi-ticket-perforated-fill me-2"></i>
                    Buy Tickets
                  </router-link>

                  <router-link
                    :to="{ name: 'EventDetails', params: { id: event._id } }"
                    class="btn hero-btn-surface px-4 py-2">
                    <i class="bi bi-compass me-2"></i>
                    Explore Details
                  </router-link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <!-- Carousel Controls -->
      <button
        class="carousel-control-prev hero-control"
        type="button"
        :data-bs-target="`#${carouselId}`"
        data-bs-slide="prev"
        aria-label="Previous slide">
        <span class="hero-btn-slider-ctrl">
          <i class="bi bi-chevron-left"></i>
        </span>
      </button>
      <button
        class="carousel-control-next hero-control"
        type="button"
        :data-bs-target="`#${carouselId}`"
        data-bs-slide="next"
        aria-label="Next slide">
        <span class="hero-btn-slider-ctrl">
          <i class="bi bi-chevron-right"></i>
        </span>
      </button>
    </div>

    <!-- 3. Empty State -->
    <div
      v-else
      class="hero-carousel-wrapper rounded-4 overflow-hidden">
      <div
        class="hero-slide bg-dark d-flex align-items-center justify-content-center text-center">
        <div class="hero-overlay"></div>
        <div class="hero-content position-relative z-2 p-4 p-md-5 col-lg-6">
          <div class="mb-3">
            <i class="bi bi-calendar2-x display-4 hero-text-gold"></i>
          </div>
          <h2 class="hero-title h2 fw-bold mb-2">No Featured Events Yet</h2>
          <p class="hero-description mb-4">
            We're currently lining up our next big shows and experiences. Check
            back soon or refresh to see what's coming up.
          </p>
          <button
            v-if="!props.events.length"
            type="button"
            class="btn hero-btn-gold px-4 py-2"
            @click="fetchEvents">
            <i class="bi bi-arrow-clockwise me-2"></i>
            Refresh Events
          </button>
        </div>
      </div>
    </div>
  </section>
</template>