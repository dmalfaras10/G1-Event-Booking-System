<script setup>
import { computed } from "vue";

const props = defineProps({
  event: { type: Object, default: null },
});

defineEmits(["close"]);

const adminEventGetSeatStatusClass = (status) => {
  switch (status?.toLowerCase()) {
    case "available":
      return "admin-event-status-available";
    case "hold":
      return "admin-event-status-hold";
    case "sold":
      return "admin-event-status-sold";
    case "blocked":
      return "admin-event-status-blocked";
    default:
      return "admin-event-status-available";
  }
};

// Seats own their section and row (a tier does not), so group from the seats
// themselves, falling back to the tier's UI-only fields, then the "A-1" code.
const seatNumberOf = (seat, index) => {
  const number = Number(seat.seatNumber);
  if (Number.isFinite(number) && number > 0) return number;
  const fromCode = Number(String(seat.code || "").split("-").pop());
  return Number.isFinite(fromCode) && fromCode > 0 ? fromCode : index + 1;
};

const rowOf = (seat, ticket) => {
  if (seat.seatRow) return String(seat.seatRow);
  if (ticket.seatRow) return String(ticket.seatRow);
  const prefix = String(seat.code || "").split("-").slice(0, -1).join("-");
  return prefix || "—";
};

const sectionOf = (seat, ticket) =>
  seat.seatSection || ticket.seatSection || "General Admission";

// Per tier: section -> one line per row -> seats in seatNumber (column)
// order. Columns span the widest seat number in the section, with empty
// cells for missing numbers, so seats align by column across rows.
const tierGroups = computed(() =>
  (props.event?.tickets || [])
    .map((ticket) => {
      const sections = new Map();

      (ticket.seats || []).forEach((seat, index) => {
        const sectionName = sectionOf(seat, ticket);
        const rowName = rowOf(seat, ticket);
        if (!sections.has(sectionName)) {
          sections.set(sectionName, { name: sectionName, rows: new Map() });
        }
        const section = sections.get(sectionName);
        if (!section.rows.has(rowName)) section.rows.set(rowName, []);
        section.rows.get(rowName).push({
          ...seat,
          seatNumber: seatNumberOf(seat, index),
        });
      });

      return {
        ticket,
        sections: [...sections.values()].map((section) => {
          const rows = [...section.rows.entries()]
            .sort(([a], [b]) =>
              a.localeCompare(b, undefined, {
                numeric: true,
                sensitivity: "base",
              }),
            )
            .map(([row, seats]) => ({
              row,
              seats: [...seats].sort((a, b) => a.seatNumber - b.seatNumber),
            }));
          const columns = Math.max(
            0,
            ...rows.flatMap((r) => r.seats.map((s) => s.seatNumber)),
          );
          return {
            ...section,
            columns,
            rows: rows.map((r) => {
              const byNumber = new Map(r.seats.map((s) => [s.seatNumber, s]));
              return {
                ...r,
                cells: Array.from({ length: columns }, (_, i) =>
                  byNumber.get(i + 1),
                ),
              };
            }),
          };
        }),
      };
    })
    .filter((group) => group.sections.length > 0),
);
</script>

<template>
  <div
    v-if="event"
    class="position-fixed top-0 start-0 w-100 h-100 d-flex justify-content-center align-items-center p-3 admin-event-custom-modal-backdrop"
    @click.self="$emit('close')">
    <div
      class="rounded-4 w-100 shadow-lg overflow-hidden d-flex flex-column admin-event-custom-modal-dialog">
      <div
        class="modal-header p-4 d-flex justify-content-between align-items-start admin-event-custom-modal-header">
        <div>
          <h2 class="h5 fw-bold mb-1 admin-event-title-text">
            Seat Map — {{ event.name }}
          </h2>
          <p class="small mb-0 admin-event-dashboard-subtitle">
            Venue: {{ event.venueName }} | Capacity: {{ event.venueCapacity }}
          </p>
        </div>
        <button
          class="btn-close btn-close-white shadow-none"
          @click="$emit('close')"></button>
      </div>

      <div
        class="mx-4 mt-3 py-2 text-center fw-bold fs-7 rounded-2 admin-event-stage-banner-box">
        STAGE / PERFORMANCE AREA
      </div>

      <div
        class="d-flex justify-content-center gap-3 px-4 py-2 small flex-wrap admin-event-dashboard-subtitle admin-event-stage-legend-bar">
        <span class="d-flex align-items-center gap-1"
          ><span class="seat-map-legend-seat admin-event-status-available"></span>
          Available</span
        >
        <span class="d-flex align-items-center gap-1"
          ><span class="seat-map-legend-seat admin-event-status-hold"></span>
          Hold</span
        >
        <span class="d-flex align-items-center gap-1"
          ><span class="seat-map-legend-seat admin-event-status-sold"></span>
          Sold</span
        >
        <span class="d-flex align-items-center gap-1"
          ><span class="seat-map-legend-seat admin-event-status-blocked"></span>
          Blocked</span
        >
      </div>

      <div class="modal-body p-4 overflow-y-auto seat-map-body">
        <div
          v-for="(group, tIdx) in tierGroups"
          :key="tIdx"
          class="p-3 rounded-3 admin-event-stage-tier-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <strong class="admin-event-title-text">{{
              group.ticket.ticketType
            }}</strong>
            <span class="fw-semibold admin-event-capacity-allocated-text"
              >₱{{
                Number(group.ticket.price || 0).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              }}</span
            >
          </div>

          <div v-for="section in group.sections" :key="section.name" class="mb-3">
            <div class="small fw-medium mb-2 admin-event-dashboard-subtitle">
              {{ section.name }}
            </div>

            <div class="seat-map-scroll">
              <div
                class="seat-map-grid"
                :style="{ '--seat-columns': section.columns }">
                <template v-for="row in section.rows" :key="row.row">
                  <span class="seat-map-row-label">Row {{ row.row }}</span>
                  <template v-for="(seat, cIdx) in row.cells" :key="cIdx">
                    <span
                      v-if="seat"
                      class="seat-map-seat"
                      :class="adminEventGetSeatStatusClass(seat.status)"
                      :title="`Seat ${seat.code || `${row.row}-${seat.seatNumber}`} — ${seat.status}`">
                      {{ seat.seatNumber }}
                    </span>
                    <span
                      v-else
                      class="seat-map-seat-empty"
                      aria-hidden="true"></span>
                  </template>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        class="modal-footer p-3 d-flex justify-content-end admin-event-custom-modal-footer">
        <button
          class="btn fw-semibold px-4 admin-event-publish-action-btn"
          @click="$emit('close')">
          Done
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.seat-map-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.seat-map-scroll {
  overflow-x: auto;
  padding-bottom: 0.25rem;
}

.seat-map-grid {
  display: grid;
  grid-template-columns: 2rem repeat(var(--seat-columns, 0), 2rem);
  gap: 0.4rem;
  align-items: center;
  min-width: max-content;
  width: fit-content;
  margin-inline: auto;
}

.seat-map-row-label {
  font-size: 0.75rem;
  font-weight: 700;
  text-align: center;
  white-space: nowrap;
}

/* Plain square per seat, placed on the row/column grid. */
.seat-map-seat {
  width: 2rem;
  height: 2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 700;
  border-radius: 0.25rem;
  cursor: default;
  user-select: none;
}

.seat-map-seat-empty {
  width: 2rem;
  height: 2rem;
}

.seat-map-legend-seat {
  width: 1.125rem;
  height: 1.125rem;
  border-radius: 0.2rem;
  display: inline-block;
}
</style>
