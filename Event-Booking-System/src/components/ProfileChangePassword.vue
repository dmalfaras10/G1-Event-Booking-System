<script setup>
import { ref, computed, watch, onBeforeMount } from "vue";
import { Notyf } from "notyf";
import "notyf/notyf.min.css";
import api from "../api.js";
import { useGlobalStore } from "../stores/global";

const { user } = useGlobalStore();
const notyf = new Notyf();

const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const showCurrentPassword = ref(false);
const showNewPassword = ref(false);
const showConfirmPassword = ref(false);
const isEnabled = ref(false);
const passwordMismatch = ref(false);
const isUpdating = ref(false);

const mobileNo = ref("");
const email = ref("");

const hasChanges = computed(() => {
  return (
    currentPassword.value !== "" ||
    newPassword.value !== "" ||
    confirmPassword.value !== ""
  );
});

watch([currentPassword, newPassword, confirmPassword], (currentValue) => {
  passwordMismatch.value =
    currentValue[2] !== "" && currentValue[1] !== currentValue[2];

  if (
    currentValue.every((input) => input !== "") &&
    currentValue[1] === currentValue[2] &&
    currentValue[1].length >= 8
  ) {
    isEnabled.value = true;
  } else {
    isEnabled.value = false;
  }
});

function discardChanges() {
  currentPassword.value = "";
  newPassword.value = "";
  confirmPassword.value = "";
  showCurrentPassword.value = false;
  showNewPassword.value = false;
  showConfirmPassword.value = false;
  passwordMismatch.value = false;
  isEnabled.value = false;
}

async function handleUpdatePassword(event) {
  event.preventDefault();
  isUpdating.value = true;

  try {
    const response = await api.put("/users/change-password", {
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    });

    if (response.status === 200) {
      notyf.success(response.data.message);
      discardChanges();
    }
  } catch (e) {
    if (
      e.response?.status === 400 ||
      e.response?.status === 401 ||
      e.response?.status === 404
    ) {
      notyf.error(e.response.data?.message);
    } else {
      notyf.error("Something went wrong while updating the password.");
    }
  } finally {
    isUpdating.value = false;
  }
}

async function fetchAuthContactDetails() {
  if (!user.token) return;

  try {
    const { data } = await api.get("/users/details");
    const fetchedUser = data.user || {};
    mobileNo.value = fetchedUser.mobileNo || "";
    email.value = fetchedUser.email || "";
  } catch {
    // Keep empty/default state if request fails
  }
}

onBeforeMount(async () => {
  await fetchAuthContactDetails();
});
</script>

<template>
  <div class="d-flex flex-column gap-4">
    <!-- Page Header -->
    <div>
      <h1 class="text-white fw-bold mb-1">Preferences &amp; Security</h1>
    </div>

    <div class="row g-4">
      <!-- Left Column: Update Password Form -->
      <div class="col-12 col-xl-7">
        <div class="bg-surface border border-subtle rounded-3 p-4">
          <div class="d-flex justify-content-between align-items-start mb-4">
            <div>
              <h5 class="text-white fw-semibold mb-1">Update Password</h5>
            </div>
          </div>

          <form @submit="handleUpdatePassword">
            <div class="mb-3">
              <label
                for="currentPassword"
                class="form-label text-vault-muted small fw-bold"
                >CURRENT PASSWORD</label
              >
              <div class="input-group">
                <input
                  id="currentPassword"
                  v-model="currentPassword"
                  :type="showCurrentPassword ? 'text' : 'password'"
                  autocomplete="current-password"
                  class="form-control vault-password-input border-end-0"
                  placeholder="••••••••••••"
                  :disabled="isUpdating"
                  required />
                <button
                  type="button"
                  class="btn vault-toggle-btn border-start-0 px-3"
                  :disabled="isUpdating"
                  @click="showCurrentPassword = !showCurrentPassword">
                  {{ showCurrentPassword ? "Hide" : "Show" }}
                </button>
              </div>
            </div>

            <hr class="border-subtle my-4" />

            <div class="mb-3">
              <label
                for="newPassword"
                class="form-label text-vault-muted small fw-bold"
                >NEW PASSWORD</label
              >
              <div class="input-group">
                <input
                  id="newPassword"
                  v-model="newPassword"
                  :type="showNewPassword ? 'text' : 'password'"
                  minlength="8"
                  autocomplete="new-password"
                  class="form-control vault-password-input border-end-0"
                  placeholder="At least 8 characters"
                  :disabled="isUpdating"
                  required />
                <button
                  type="button"
                  class="btn vault-toggle-btn border-start-0 px-3"
                  :disabled="isUpdating"
                  @click="showNewPassword = !showNewPassword">
                  {{ showNewPassword ? "Hide" : "Show" }}
                </button>
              </div>
            </div>

            <div class="mb-4">
              <label
                for="confirmPassword"
                class="form-label text-vault-muted small fw-bold"
                >CONFIRM NEW PASSWORD</label
              >
              <div class="input-group has-validation">
                <input
                  id="confirmPassword"
                  v-model="confirmPassword"
                  :type="showConfirmPassword ? 'text' : 'password'"
                  minlength="8"
                  autocomplete="new-password"
                  class="form-control vault-password-input border-end-0"
                  :class="{ 'is-invalid': passwordMismatch }"
                  placeholder="Re-enter new passphrase"
                  :disabled="isUpdating"
                  required />
                <button
                  type="button"
                  class="btn vault-toggle-btn border-start-0 px-3"
                  :class="{ 'is-invalid-toggle': passwordMismatch }"
                  :disabled="isUpdating"
                  @click="showConfirmPassword = !showConfirmPassword">
                  {{ showConfirmPassword ? "Hide" : "Show" }}
                </button>
                <div v-if="passwordMismatch" class="invalid-feedback">
                  Passwords do not match.
                </div>
              </div>
            </div>

            <div class="d-flex justify-content-end gap-2">
              <button
                type="button"
                class="btn btn-outline-light btn-sm px-3 py-2 border-subtle"
                :disabled="!hasChanges || isUpdating"
                @click="discardChanges">
                Discard Changes
              </button>
              <button
                type="submit"
                class="btn btn-gold btn-sm px-4 py-2"
                :disabled="!isEnabled || isUpdating">
                {{ isUpdating ? "Updating..." : "Update Password" }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Right Column: Two-Factor Authentication (Mobile Phone & Email) -->
      <div class="col-12 col-xl-5 d-flex flex-column gap-4">
        <div class="bg-surface border border-subtle rounded-3 p-4">
          <h6 class="text-white fw-semibold mb-1">Two-Factor Authentication</h6>
          <p class="text-vault-muted small mb-3">
            One-time passcode verification sent to your registered Philippine
            mobile number and email address.
          </p>

          <div class="d-flex flex-column gap-2">
            <div
              class="p-3 rounded bg-dark border border-subtle d-flex justify-content-between align-items-center">
              <div>
                <div class="text-white small fw-semibold">
                  Mobile SMS Verification
                </div>
                <div class="text-vault-muted text-xs font-monospace">
                  {{ mobileNo || "Not set" }}
                </div>
              </div>
              <span
                class="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25"
                >Active</span
              >
            </div>

            <div
              class="p-3 rounded bg-dark border border-subtle d-flex justify-content-between align-items-center">
              <div>
                <div class="text-white small fw-semibold">
                  Email OTP Verification
                </div>
                <div class="text-vault-muted text-xs font-monospace">
                  {{ email || "Not set" }}
                </div>
              </div>
              <span
                class="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25"
                >Active</span
              >
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.text-xs {
  font-size: 0.7rem;
}

.vault-password-input,
.vault-toggle-btn {
  background-color: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  color: var(--text-main);
}

.vault-toggle-btn {
  color: var(--gold-muted);
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.vault-toggle-btn:hover:not(:disabled) {
  background-color: var(--bg-surface-hover);
  color: var(--gold-accent);
  border-color: var(--border-subtle);
}

.vault-password-input:focus {
  border-color: var(--gold-accent);
  background-color: var(--bg-surface-hover);
  color: var(--text-main);
  box-shadow: 0 0 0 0.2rem
    color-mix(in srgb, var(--gold-accent) 22%, transparent);
}

.input-group:focus-within .vault-password-input:not(.is-invalid),
.input-group:focus-within .vault-toggle-btn:not(.is-invalid-toggle) {
  border-color: var(--gold-accent);
  background-color: var(--bg-surface-hover);
}

.vault-toggle-btn.is-invalid-toggle {
  border-color: var(--bs-form-invalid-border-color, #dc3545);
}
</style>