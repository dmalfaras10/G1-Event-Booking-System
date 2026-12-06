<template>
  <Teleport to="body">
    <div class="seat-overlay" @click.self="!submitting && emit('close')">
      <div
        class="seat-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Seat selection">
        <button
          type="button"
          class="modal-close"
          aria-label="Close seat selection"
          :disabled="submitting"
          @click="emit('close')">
          <i class="bi bi-x-lg"></i>
        </button>

        <div class="modal-body">
          <span class="modal-kicker">
            <i class="bi bi-ticket-perforated"></i> Seat Selection
          </span>
          <h2 class="modal-title">Choose Your Seats</h2>
          <p class="modal-sub">
            {{ eventName }}<template v-if="tier?.name"> · {{ tier.name }}</template>
            — pick {{ qty }} {{ qty === 1 ? "seat" : "seats" }} in your section on the map below.
          </p>

          <div class="seat-context">
            <span class="context-item"><i class="bi bi-geo-alt"></i> {{ venue }}</span>
            <span class="context-item"><i class="bi bi-clock"></i> {{ when }}</span>
          </div>

          <div v-if="soldOut" class="seat-empty">
            <i class="bi bi-exclamation-triangle-fill"></i>
            No seats are currently available for this allocation.
          </div>

          <template v-else>
            <div class="venue">
              <div class="stage">
                <span class="stage-text">Stage</span>
              </div>

              <div class="seat-map">
                <div
                  v-for="section in sections"
                  :key="section.id"
                  class="seat-section"
                  :class="{ 'section-mine': section.mine }"
                  :style="{ '--tier-color': section.color }"
                  :aria-label="section.name + ' section'">
                  <div class="section-header">
                    <span class="section-name">{{ section.name }}</span>
                    <span class="section-meta">{{ section.seatSection }}</span>
                  </div>

                  <div
                    v-for="row in section.rows"
                    :key="row.key"
                    class="seat-row">
                    <span class="row-label">{{ row.label }}</span>
                    <div class="row-seats">
                      <button
                        v-for="seat in row.seats"
                        :key="seat.code"
                        type="button"
                        class="seat"
                        :class="{
                          'seat-taken': seat.taken,
                          'seat-hold': seat.isHold,
                          'seat-selected': isSelected(seat),
                          'seat-aisle': seat.aisle,
                          'seat-locked': !section.mine,
                          'seat-dimmed':
                            section.mine &&
                            !seat.taken &&
                            !isSelected(seat) &&
                            selected.length >= qty,
                        }"
                        :disabled="
                          submitting ||
                          seat.taken ||
                          !section.mine ||
                          (selected.length >= qty && !isSelected(seat))
                        "
                        :aria-pressed="isSelected(seat)"
                        :title="seatTooltip(seat, section.mine)"
                        @click="toggle(seat)">
                        <span v-if="isSelected(seat)" class="seat-check">
                          <i class="bi bi-check-lg"></i>
                        </span>
                        <span v-else class="seat-num">{{ seat.seatNumber }}</span>
                      </button>
                    </div>
                    <span class="row-label">{{ row.label }}</span>
                  </div>
                </div>
              </div>

              <div class="map-legend">
                <span class="legend-item">
                  <span class="legend-swatch swatch-free"></span> Available
                </span>
                <span class="legend-item">
                  <span class="legend-swatch swatch-hold"></span> Held
                </span>
                <span class="legend-item">
                  <span class="legend-swatch swatch-taken"></span> Taken / Blocked
                </span>
                <span class="legend-item">
                  <span class="legend-swatch swatch-locked"></span> Other Tier
                </span>
                <span class="legend-item">
                  <span class="legend-swatch swatch-picked"></span> Your Seats
                </span>
              </div>
            </div>

            <!-- Selection Summary -->
            <div class="seat-summary">
              <div class="summary-line">
                <span class="summary-label">Selected Seats</span>
                <span class="summary-value">
                  {{ selected.length ? selectedCodes.join(", ") : "None yet" }}
                </span>
              </div>
              <div class="summary-line">
                <span class="summary-label">Selection Progress</span>
                <span class="summary-value">{{ selected.length }} / {{ qty }}</span>
              </div>
              <p v-if="remaining > 0" class="seat-hint">
                <i class="bi bi-info-circle"></i>
                Select {{ remaining }} more {{ remaining === 1 ? "seat" : "seats" }} to continue.
              </p>
              <p v-else class="seat-hint">
                <i class="bi bi-check-circle"></i>
                All seats selected — click Confirm Seats to lock them for 10 minutes.
              </p>
            </div>

            <div class="seat-actions">
              <button
                type="button"
                class="btn-ghost"
                :disabled="submitting || selected.length === 0"
                @click="clearSelection">
                Clear
              </button>
              <button
                type="button"
                class="btn-pay"
                :disabled="submitting || selected.length !== qty"
                @click="confirm">
                <template v-if="submitting">Locking Seats…</template>
                <template v-else>Confirm Seats <i class="bi bi-arrow-right"></i></template>
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from "vue";

const props = defineProps({
  eventName: { type: String, default: "" },
  venue: { type: String, default: "" },
  when: { type: String, default: "" },
  tier: { type: Object, default: null },
  tiers: { type: Array, default: () => [] },
  qty: { type: Number, default: 1 },
  initialSeats: { type: Array, default: () => [] },
  submitting: { type: Boolean, default: false },
});

const emit = defineEmits(["close", "confirm"]);

const TIER_COLORS = ["#f3c64f", "#c9d1d9", "#cd7f32", "#8b5cf6", "#38bdf8", "#34d399"];
const MAX_SEATS_PER_VISUAL_ROW = 12;

// Render real MongoDB seats grouped by seatRow, chunked cleanly for display
const sections = computed(() => {
  const sortedByPrice = [...(props.tiers || [])].sort(
    (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0)
  );

  return sortedByPrice.map((t, index) => {
    const mine = !!props.tier && t.id === props.tier.id;
    const rawSeats = Array.isArray(t.seats) ? t.seats : [];

    // Group seats by seatRow and sort numerically by seatNumber
    const grouped = new Map();
    rawSeats.forEach((s) => {
      const rowKey = String(s.seatRow || t.seatRow || "A").toUpperCase();
      if (!grouped.has(rowKey)) grouped.set(rowKey, []);
      grouped.get(rowKey).push(s);
    });

    const rows = [];
    grouped.forEach((rowSeatList, rowLabel) => {
      const ordered = [...rowSeatList].sort(
        (a, b) => (Number(a.seatNumber) || 0) - (Number(b.seatNumber) || 0)
      );

      // Split very wide rows into visual lines of at most 12 seats
      for (let i = 0; i < ordered.length; i += MAX_SEATS_PER_VISUAL_ROW) {
        const chunk = ordered.slice(i, i + MAX_SEATS_PER_VISUAL_ROW);
        const aisleIdx = chunk.length >= 6 ? Math.floor(chunk.length / 2) : -1;

        rows.push({
          key: `${t.id}-${rowLabel}-${i}`,
          label: rowLabel,
          seats: chunk.map((s, cIdx) => ({
            code: s.code,
            seatNumber: s.seatNumber,
            status: s.status,
            isHold: s.status === "hold",
            taken: s.status !== "available",
            aisle: cIdx === aisleIdx,
            mine,
          })),
        });
      }
    });

    return {
      id: t.id,
      name: t.name,
      seatSection: t.seatSection || "",
      capacity: rawSeats.filter((s) => s.status === "available").length,
      mine,
      rows,
      color: TIER_COLORS[index % TIER_COLORS.length],
    };
  });
});

const flatSeats = computed(() =>
  sections.value.flatMap((section) => section.rows.flatMap((row) => row.seats))
);
const mySection = computed(() => sections.value.find((section) => section.mine));
const soldOut = computed(() => !mySection.value || mySection.value.capacity === 0);

const selected = ref([]);

// Sync initial or refreshed seat availability
watch(
  [() => props.initialSeats, flatSeats],
  () => {
    const allowed = new Set(
      flatSeats.value.filter((s) => s.mine && !s.taken).map((s) => s.code)
    );
    if (selected.value.length === 0 && props.initialSeats.length > 0) {
      selected.value = props.initialSeats
        .filter((code) => allowed.has(code))
        .slice(0, props.qty);
    } else {
      selected.value = selected.value.filter((code) => allowed.has(code));
    }
  },
  { immediate: true }
);

const selectedCodes = computed(() => selected.value);
const remaining = computed(() => Math.max(0, props.qty - selected.value.length));
const isSelected = (seat) => selected.value.includes(seat.code);

const seatTooltip = (seat, isMyTier) => {
  if (!isMyTier) return `${seat.code} — other tier`;
  if (seat.status === "hold") return `${seat.code} — currently held`;
  if (seat.status === "sold") return `${seat.code} — sold`;
  if (seat.status === "blocked") return `${seat.code} — unavailable`;
  return `Seat ${seat.code}`;
};

function toggle(seat) {
  if (!seat.mine || seat.taken || props.submitting) return;
  const idx = selected.value.indexOf(seat.code);
  if (idx >= 0) {
    selected.value.splice(idx, 1);
    return;
  }
  if (selected.value.length >= props.qty) return;
  selected.value.push(seat.code);
}

function clearSelection() {
  selected.value = [];
}

function confirm() {
  if (selected.value.length !== props.qty || props.submitting) return;
  emit("confirm", selected.value.slice());
}

const onKeydown = (e) => {
  if (e.key === "Escape" && !props.submitting) emit("close");
};

onMounted(() => {
  document.addEventListener("keydown", onKeydown);
  document.body.style.overflow = "hidden";
});

onUnmounted(() => {
  document.removeEventListener("keydown", onKeydown);
  document.body.style.overflow = "";
});
</script>

<style scoped>
.seat-overlay {
  position: fixed;
  inset: 0;
  z-index: 1080;
  display: flex;
  padding: 4vh 1rem;
  overflow-y: auto;
  background: rgba(5, 5, 6, 0.78);
  backdrop-filter: blur(7px);
  -webkit-backdrop-filter: blur(7px);
}

.seat-modal {
  position: relative;
  width: 100%;
  max-width: 740px;
  margin: auto;
  max-height: 92vh;
  overflow-y: auto;
  background: var(--bg-surface);
  border: 1px solid rgba(243, 198, 79, 0.22);
  border-radius: 1rem;
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.8);
}

.modal-close {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid var(--border-subtle);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-muted);
  cursor: pointer;
  z-index: 2;
}

.modal-close:hover:not(:disabled) {
  color: #0b0b0c;
  background: var(--gold-accent);
  border-color: var(--gold-accent);
}

.modal-body {
  padding: 1.9rem 1.9rem 1.7rem;
}

.modal-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.66rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: var(--gold-accent);
  margin-bottom: 0.5rem;
}

.modal-title {
  font-family: var(--font-serif, Georgia, serif);
  font-size: 1.7rem;
  font-weight: 700;
  margin: 0 0 0.35rem;
  color: var(--text-main);
}

.modal-sub {
  font-size: 0.84rem;
  color: var(--text-muted);
  margin: 0 0 0.85rem;
}

.seat-context {
  display: flex;
  flex-wrap: wrap;
  gap: 1.1rem;
  margin: 0 0 1.2rem;
  font-size: 0.74rem;
  color: var(--text-muted);
}

.context-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.context-item i {
  color: var(--gold-accent);
}

.stage {
  width: 78%;
  height: 2rem;
  margin: 0 auto 1.2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-top: 2px solid rgba(243, 198, 79, 0.55);
  border-radius: 0.4rem 0.4rem 50% 50% / 0.4rem 0.4rem 100% 100%;
  background: linear-gradient(180deg, rgba(243, 198, 79, 0.22), rgba(243, 198, 79, 0.02));
}

.stage-text {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 2px;
  color: var(--gold-accent);
}

.seat-map {
  max-height: 44vh;
  overflow-y: auto;
  padding: 0.2rem;
}

.seat-section {
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 0.65rem;
  padding: 0.7rem 0.75rem 0.45rem;
  margin-bottom: 1rem;
}

.section-mine {
  border-color: var(--tier-color, var(--gold-accent));
  box-shadow: 0 0 8px -2px var(--tier-color, var(--gold-accent));
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.55rem;
  padding: 0 0.2rem;
}

.section-name {
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: var(--tier-color, var(--gold-accent));
}

.section-meta {
  font-size: 0.68rem;
  color: var(--text-muted);
}

.seat-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 0.35rem;
}

.row-label {
  flex-shrink: 0;
  min-width: 1.4rem;
  text-align: center;
  font-size: 0.6rem;
  font-weight: 800;
  color: var(--text-muted);
}

.row-seats {
  flex: 1;
  display: flex;
  justify-content: center;
  gap: 0.28rem;
}

.seat {
  flex-shrink: 0;
  width: 1.55rem;
  height: 1.55rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.28rem;
  border: 1px solid rgba(243, 198, 79, 0.32);
  background: rgba(243, 198, 79, 0.1);
  color: var(--text-main);
  cursor: pointer;
  transition: all 0.14s ease;
}

.seat-num {
  font-size: 0.58rem;
  font-weight: 700;
  line-height: 1;
}

.seat:hover:not(:disabled) {
  background: rgba(243, 198, 79, 0.26);
  border-color: var(--gold-accent);
  transform: translateY(-1px);
}

.seat-aisle {
  margin-left: 0.7rem;
}

.seat-taken {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.25);
  cursor: not-allowed;
}

.seat-hold {
  background: rgba(234, 179, 8, 0.14);
  border-color: rgba(234, 179, 8, 0.4);
  color: #facc15;
  cursor: not-allowed;
}

.seat-locked {
  opacity: 0.4;
  cursor: not-allowed;
}

.seat-selected,
.seat-selected:hover:not(:disabled) {
  background: var(--gold-accent);
  border-color: var(--gold-accent);
  color: #0b0b0c;
}

.seat-dimmed {
  opacity: 0.32;
}

.seat-check {
  color: #0b0b0c;
  font-size: 0.7rem;
  line-height: 1;
}

.map-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.9rem;
  margin-top: 1rem;
  font-size: 0.7rem;
  color: var(--text-muted);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.legend-swatch {
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 0.22rem;
  border: 1px solid rgba(243, 198, 79, 0.32);
  background: rgba(243, 198, 79, 0.1);
}

.swatch-hold {
  background: rgba(234, 179, 8, 0.18);
  border-color: rgba(234, 179, 8, 0.5);
}

.swatch-taken {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.1);
}

.swatch-locked {
  opacity: 0.4;
}

.swatch-picked {
  background: var(--gold-accent);
  border-color: var(--gold-accent);
}

.seat-summary {
  margin-top: 1.1rem;
  background: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  border-radius: 0.7rem;
  padding: 0.85rem 1rem;
}

.summary-line {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 1rem;
  font-size: 0.84rem;
  margin-bottom: 0.35rem;
}

.summary-label {
  color: var(--text-muted);
}

.summary-value {
  font-weight: 700;
  color: var(--text-main);
  text-align: right;
}

.seat-hint {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.76rem;
  color: var(--text-muted);
  margin: 0.5rem 0 0;
}

.seat-hint i {
  color: var(--gold-accent);
}

.seat-empty {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  background: rgba(190, 40, 60, 0.14);
  border: 1px solid rgba(248, 113, 113, 0.45);
  color: #fecaca;
  border-radius: 0.6rem;
  padding: 0.8rem 0.9rem;
  font-size: 0.82rem;
}

.seat-actions {
  display: flex;
  gap: 0.6rem;
  margin-top: 1.2rem;
}

.seat-actions .btn-pay {
  flex: 1;
}

.btn-pay {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  background: var(--gold-accent);
  color: #0b0b0c;
  border: none;
  border-radius: 0.6rem;
  padding: 0.85rem 1.25rem;
  font-size: 0.82rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  cursor: pointer;
}

.btn-pay:hover:not(:disabled) {
  background: var(--gold-accent-hover);
}

.btn-pay:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--text-main);
  border: 1px solid var(--border-subtle);
  border-radius: 0.6rem;
  padding: 0.8rem 1.25rem;
  font-size: 0.78rem;
  font-weight: 800;
  text-transform: uppercase;
  cursor: pointer;
}

.btn-ghost:hover:not(:disabled) {
  border-color: var(--gold-accent);
  color: var(--gold-accent);
}

.btn-ghost:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 640px) {
  .seat {
    width: 1.25rem;
    height: 1.25rem;
  }
  .seat-num {
    font-size: 0.5rem;
  }
  .seat-aisle {
    margin-left: 0.35rem;
  }
  .seat-actions {
    flex-direction: column-reverse;
  }
}
</style>