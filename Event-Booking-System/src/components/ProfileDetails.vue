<script setup>
import { ref, computed, watch, onBeforeMount } from "vue";
import { Notyf } from "notyf";
import "notyf/notyf.min.css";
import api from "../api.js";
import { useRouter } from "vue-router";
import { useGlobalStore } from "../stores/global";

const emit = defineEmits(["updated"]);

const router = useRouter();
const { user, getUserDetails } = useGlobalStore();
const notyf = new Notyf();

const profileDetails = ref(null);
const isLoading = ref(true);
const isSaving = ref(false);
const isEnabled = ref(false);
const hasChanges = ref(false);

const firstName = ref("");
const lastName = ref("");
const email = ref("");
const mobileNo = ref("");

const syncProfileDetails = (details) => {
  profileDetails.value = details;
  firstName.value = details?.firstName || "";
  lastName.value = details?.lastName || "";
  email.value = details?.email || "";
  mobileNo.value = details?.mobileNo || "";
  hasChanges.value = false;
  isEnabled.value = false;
};

watch([firstName, lastName, mobileNo], ([fName, lName, mobile]) => {
  const allFilled = [fName, lName, mobile].every((val) => val.trim() !== "");
  const changed =
    fName.trim() !== (profileDetails.value?.firstName || "") ||
    lName.trim() !== (profileDetails.value?.lastName || "") ||
    mobile.trim() !== (profileDetails.value?.mobileNo || "");

  hasChanges.value = changed;
  isEnabled.value = allFilled && changed;
});

const fullName = computed(() => {
  if (!profileDetails.value) return "";
  return [profileDetails.value.firstName, profileDetails.value.lastName]
    .filter(Boolean)
    .join(" ");
});

const formattedMemberSince = computed(() => {
  const rawDate = profileDetails.value?.createdAt;
  if (!rawDate) return "";

  const parsedDate = new Date(rawDate);
  if (Number.isNaN(parsedDate.getTime())) return rawDate;

  return parsedDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
});

const initials = computed(() => {
  const source = fullName.value || "A";
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
});

function discardRevisions() {
  syncProfileDetails(profileDetails.value);
  notyf.success("Changes discarded.");
}

async function saveChanges() {
  isSaving.value = true;

  try {
    const payload = {
      firstName: firstName.value.trim(),
      lastName: lastName.value.trim(),
      mobileNo: mobileNo.value.trim(),
    };

    const response = await api.patch("/users/details", payload);
    const updatedUser = response.data.user || {
      ...profileDetails.value,
      ...payload,
    };

    syncProfileDetails(updatedUser);

    if (user.token) {
      await getUserDetails(user.token);
    }

    emit("updated");
    notyf.success(response.data.message);
  } catch (e) {
    if (
      e.response?.status === 400 ||
      e.response?.status === 401 ||
      e.response?.status === 404
    ) {
      notyf.error(e.response.data?.message);
    } else {
      notyf.error("Failed to save profile changes. Please try again.");
    }
  } finally {
    isSaving.value = false;
  }
}

onBeforeMount(async () => {
  if (!user.token) {
    router.push({ path: "/login" });
    return;
  }

  try {
    const response = await api.get("/users/details");
    syncProfileDetails(response.data.user || null);
  } catch (e) {
    if (e.response?.status === 404) {
      syncProfileDetails(null);
      notyf.error(e.response.data?.message);
    } else {
      notyf.error("Failed to fetch profile. Please try again.");
    }
  } finally {
    isLoading.value = false;
  }
});
</script>

<template>
  <div v-if="isLoading" class="row g-4" aria-live="polite" aria-busy="true">
    <div class="col-12">
      <div class="bg-surface border border-subtle rounded-3 p-4">
        <div class="placeholder-glow">
          <span class="placeholder col-4 bg-secondary rounded"></span>
          <span class="placeholder col-7 bg-secondary rounded mt-2 d-block"></span>
        </div>
      </div>
    </div>
    <div class="col-12">
      <div class="bg-surface border border-subtle rounded-3 p-4 placeholder-glow">
        <span class="placeholder col-6 bg-secondary rounded d-block mb-3"></span>
        <span class="placeholder col-12 bg-secondary rounded d-block mb-2"></span>
        <span class="placeholder col-10 bg-secondary rounded d-block"></span>
      </div>
    </div>
  </div>

  <div
    v-else-if="!profileDetails"
    class="bg-surface border border-subtle rounded-3 p-4 text-center">
    <p class="text-vault-muted mb-0">No attendee profile details available.</p>
  </div>

  <div v-else class="row g-4">
    <!-- Attendee Profile Header Card -->
    <div class="col-12">
      <div
        class="bg-surface border border-subtle rounded-3 p-4 d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-4">
        <div class="d-flex align-items-center gap-4">
          <div
            class="patron-avatar rounded bg-dark border border-gold border-opacity-50 d-flex align-items-center justify-content-center">
            <span class="text-gold fs-3 fw-bold" aria-hidden="true">{{
              initials
            }}</span>
          </div>
          <div>
            <div class="text-vault-muted small mb-1 text-xs">
              Attendee ID:
              <span class="text-white font-monospace">{{
                profileDetails._id || "—"
              }}</span>
            </div>
            <h2 class="text-white fw-bold mb-2">{{ fullName || "Attendee" }}</h2>
            <div
              class="d-flex flex-wrap gap-3 text-vault-muted small text-meta">
              <span v-if="formattedMemberSince">
                Member since
                <strong class="text-white fw-normal">{{
                  formattedMemberSince
                }}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Attendee & Contact Details Card -->
    <div class="col-12">
      <div
        class="bg-surface border border-subtle rounded-3 p-4 h-100 d-flex flex-column">
        <div class="d-flex justify-content-between align-items-start mb-4">
          <div>
            <h5 class="text-white fw-semibold mb-1">
              Attendee &amp; Contact Details
            </h5>
            <p class="text-vault-muted small mb-0">
              Used for ticket delivery, order confirmations, and event check-in.
            </p>
          </div>
          <i class="bi bi-ticket-perforated text-vault-muted small" aria-hidden="true"></i>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label class="form-label text-vault-muted fw-bold form-field-label"
              >FIRST NAME</label
            >
            <input
              v-model.trim="firstName"
              type="text"
              class="form-control"
              placeholder="First name" />
          </div>
          <div class="col-md-6">
            <label class="form-label text-vault-muted fw-bold form-field-label"
              >LAST NAME</label
            >
            <input
              v-model.trim="lastName"
              type="text"
              class="form-control"
              placeholder="Last name" />
          </div>
        </div>

        <div class="row g-3 mb-2 align-items-end">
          <div class="col-md-6">
            <label class="form-label text-vault-muted fw-bold form-field-label"
              >EMAIL</label
            >
            <input
              v-model.trim="email"
              type="email"
              class="form-control"
              placeholder="name@example.com"
              disabled />
          </div>

          <div class="col-md-6">
            <label class="form-label text-vault-muted fw-bold form-field-label"
              >MOBILE NUMBER</label
            >
            <input
              v-model.trim="mobileNo"
              type="text"
              class="form-control"
              placeholder="+63 912 345 6789" />
          </div>
        </div>
      </div>
    </div>

    <!-- Footer Action Bar -->
    <div class="col-12">
      <div
        class="pt-3 border-top border-subtle d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3">
        <div class="text-vault-muted small text-xs">
          <i class="bi bi-info-circle me-1" aria-hidden="true"></i>
          Updates apply to future ticket bookings and SMS/email alerts.
        </div>
        <div class="d-flex gap-2">
          <button
            type="button"
            class="btn bg-surface border border-subtle text-white px-4 py-2 small"
            :disabled="!hasChanges || isSaving"
            @click="discardRevisions">
            Discard Changes
          </button>
          <button
            type="button"
            class="btn btn-gold px-4 py-2 small"
            :disabled="!isEnabled || isSaving"
            @click="saveChanges">
            {{ isSaving ? "Saving..." : "Save Changes" }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.patron-avatar {
  width: 88px;
  height: 88px;
}

.text-xs {
  font-size: 0.75rem;
}

.text-meta {
  font-size: 0.78rem;
}

.form-field-label {
  font-size: 0.68rem;
  letter-spacing: 0.05em;
  line-height: 1.2;
}

.form-control:disabled {
  background-color: var(--bg-primary);
  color: var(--text-muted);
  border-color: var(--border-subtle);
  opacity: 0.7;
  cursor: not-allowed;
}
</style>