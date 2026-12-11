<script setup>
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import api from "../api.js";

const router = useRouter();
const carouselId = "featuredEventsCarousel";
const itemsPerSlide = 3;
const events = ref([]);
const isLoading = ref(false);

const formatEvent = (ev) => {
  const dateObj = new Date(ev.date);
  const tickets = ev.tickets || [];
  const prices = tickets.map((t) => Number(t.price)).filter((p) => !Number.isNaN(p));
  const remainingTickets = tickets.reduce(
    (sum, tier) => sum + (tier.seats || []).filter((s) => s.status === "available").length,
    0
  );

  return {
    ...ev,
    dateBadge: dateObj.toLocaleDateString("en-US", { month: "short", day: "2-digit" }).toUpperCase(),
    dayOfWeek: dateObj.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(),
    timeFormatted: `${dateObj.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })} PHT`,
    startingPrice: prices.length ? Math.min(...prices) : 0,
    remainingTickets,
  };
};

const featuredSlides = computed(() => {
  const formatted = events.value.slice(0, 6).map(formatEvent);
  return Array.from({ length: Math.ceil(formatted.length / itemsPerSlide) }, (_, i) =>
    formatted.slice(i * itemsPerSlide, (i + 1) * itemsPerSlide)
  );
});

const formatPrice = (price) => `₱${Number(price).toLocaleString("en-PH")}`;

const goToEventDetails = (eventId) => {
  router.push({ name: "EventDetails", params: { id: eventId } });
};

const fetchEvents = async () => {
  isLoading.value = true;
  try {
    const { data } = await api.get("/events");
    events.value = data.events || [];
  } catch (err) {
    console.error("Failed to load featured events:", err);
  } finally {
    isLoading.value = false;
  }
};

onMounted(fetchEvents);
</script>

<template>
  <section
    class="featured-section py-5 px-3 px-md-4 px-lg-5"
    data-bs-theme="dark">
    <div
      class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-end mb-4 gap-3 animate-fade-in">
      <div>
        <span class="text-uppercase small fw-bold featured-eyebrow">
          <i class="bi bi-fire me-1"></i>Spotlight Highlights
        </span>
        <h3 class="featured-title fw-bold mb-0 mt-1">Featured Experiences</h3>
      </div>

      <div v-if="!isLoading && featuredSlides.length > 1" class="d-flex gap-2">
        <button
          class="btn featured-btn-ctrl"
          type="button"
          :data-bs-target="`#${carouselId}`"
          data-bs-slide="prev"
          aria-label="Previous featured events">
          <i class="bi bi-chevron-left"></i>
        </button>
        <button
          class="btn featured-btn-ctrl"
          type="button"
          :data-bs-target="`#${carouselId}`"
          data-bs-slide="next"
          aria-label="Next featured events">
          <i class="bi bi-chevron-right"></i>
        </button>
      </div>
    </div>

    <!-- 1. Loading State (Skeleton matching card grid layout) -->
    <div
      v-if="isLoading"
      class="row g-4 py-2 placeholder-glow"
      aria-busy="true"
      aria-label="Loading featured experiences">
      <div
        v-for="n in itemsPerSlide"
        :key="`featured-skeleton-${n}`"
        class="col-md-6 col-lg-4">
        <div class="card featured-card h-100 rounded-4 overflow-hidden d-flex flex-column shadow-sm">
          <div class="ratio ratio-16x9 featured-media-wrapper">
            <span class="placeholder w-100 h-100"></span>
          </div>

          <div class="card-body p-4 d-flex flex-column flex-grow-1">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="placeholder col-4 rounded-pill"></span>
              <span class="placeholder col-3 rounded"></span>
            </div>

            <h4 class="h5 mb-1">
              <span class="placeholder col-8 rounded"></span>
            </h4>

            <p class="small mb-3">
              <span class="placeholder col-5 rounded"></span>
            </p>

            <div class="small mb-4">
              <div class="mb-1">
                <span class="placeholder col-9 rounded"></span>
              </div>
              <div>
                <span class="placeholder col-6 rounded"></span>
              </div>
            </div>

            <div
              class="mt-auto pt-3 featured-divider d-flex align-items-center justify-content-between gap-2">
              <div class="w-50">
                <span class="placeholder col-5 rounded d-block mb-1"></span>
                <span class="placeholder col-7 rounded"></span>
              </div>
              <div class="d-flex align-items-center gap-2">
                <span class="btn featured-btn-outline disabled placeholder px-3 py-2"></span>
                <span class="btn featured-btn-buy disabled placeholder col-6 py-2"></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Loaded State (Carousel) -->
    <div
      v-else-if="featuredSlides.length > 0"
      :id="carouselId"
      class="carousel slide carousel-fade"
      data-bs-ride="false">
      <div class="carousel-inner py-2">
        <div
          v-for="(slideGroup, slideIndex) in featuredSlides"
          :key="`featured-slide-${slideIndex}`"
          class="carousel-item"
          :class="{ active: slideIndex === 0 }">
          <div class="row g-4">
            <div
              v-for="(event, eventIndex) in slideGroup"
              :key="event._id"
              class="col-md-6 col-lg-4 animate-slide-up"
              :style="{ animationDelay: `${eventIndex * 0.1}s` }">
              <article
                class="card featured-card h-100 rounded-4 overflow-hidden d-flex flex-column shadow-sm">
                <div
                  class="position-relative overflow-hidden ratio ratio-16x9 featured-media-wrapper"
                  role="button"
                  tabindex="0"
                  @click="goToEventDetails(event._id)"
                  @keydown.enter="goToEventDetails(event._id)">
                  <img
                    :src="event.image"
                    :alt="event.name"
                    class="card-img-top object-fit-cover featured-img"
                    loading="lazy" />
                  <div class="p-3 d-flex align-items-start justify-content-start z-1">
                    <span class="badge featured-date-badge py-2 px-3 rounded-pill">
                      <i class="bi bi-calendar3 me-1"></i>
                      {{ event.dateBadge }}
                    </span>
                  </div>
                </div>

                <div class="card-body p-4 d-flex flex-column flex-grow-1">
                  <div class="d-flex justify-content-between align-items-center mb-2">
                    <span class="badge featured-category-badge text-uppercase fw-semibold">
                      {{ event.category }}
                    </span>
                    <span class="featured-genre small">{{ event.genre }}</span>
                  </div>

                  <h4
                    class="h5 fw-bold mb-1 featured-card-title"
                    role="button"
                    @click="goToEventDetails(event._id)">
                    {{ event.name }}
                  </h4>

                  <p class="featured-artist small mb-3">
                    {{ event.artist }}
                  </p>

                  <div class="featured-meta small mb-4">
                    <div class="mb-1">
                      <i class="bi bi-geo-alt-fill me-1"></i>
                      {{ event.venueName }}, {{ event.address }}
                    </div>
                    <div>
                      <i class="bi bi-clock me-1"></i>
                      {{ event.dayOfWeek }} &bull; {{ event.timeFormatted }}
                    </div>
                  </div>

                  <div
                    class="mt-auto pt-3 featured-divider d-flex align-items-center justify-content-between gap-2">
                    <div>
                      <small class="featured-starting-label d-block text-uppercase">
                        Starting at
                      </small>
                      <span class="fs-5 fw-bold featured-price">
                        {{ formatPrice(event.startingPrice) }}
                      </span>
                    </div>

                    <div class="d-flex align-items-center gap-2">
                      <button
                        type="button"
                        class="btn featured-btn-outline"
                        title="View Details"
                        aria-label="View Details"
                        @click="goToEventDetails(event._id)">
                        <i class="bi bi-compass"></i>
                      </button>

                      <button
                        type="button"
                        class="btn featured-btn-buy fw-semibold px-3 py-2"
                        :disabled="event.remainingTickets === 0"
                        @click="goToEventDetails(event._id)">
                        <i
                          :class="
                            event.remainingTickets === 0
                              ? 'bi bi-bell me-1'
                              : 'bi bi-ticket-perforated-fill me-1'
                          "></i>
                        {{ event.remainingTickets === 0 ? "Sold Out" : "Get Tickets" }}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Empty State -->
    <div
      v-else
      class="card featured-card rounded-4 p-4 p-md-5 text-center shadow-sm animate-fade-in">
      <div class="py-3 mx-auto col-lg-6">
        <div class="mb-3">
          <i class="bi bi-calendar2-x display-5 featured-eyebrow"></i>
        </div>
        <h4 class="h4 featured-title fw-bold mb-2">No Featured Experiences Yet</h4>
        <p class="featured-meta mb-4">
          We're lining up our next spotlight events and shows. Refresh now or check back soon for new releases.
        </p>
        <button
          type="button"
          class="btn featured-btn-buy fw-semibold px-4 py-2"
          @click="fetchEvents">
          <i class="bi bi-arrow-clockwise me-2"></i>
          Refresh Events
        </button>
      </div>
    </div>
  </section>
</template>