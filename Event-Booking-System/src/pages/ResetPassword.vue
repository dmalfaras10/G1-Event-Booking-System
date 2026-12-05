<script setup>
import { ref, watch, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Notyf } from "notyf";
import api from "../api";

const route = useRoute();
const router = useRouter();
const notyf = new Notyf();

const email = ref("");
const token = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const showNewPassword = ref(false);
const showConfirmPassword = ref(false);
const isEnabled = ref(false);
const isLoading = ref(false);

onMounted(() => {
  if (typeof route.query.email === "string") {
    email.value = route.query.email;
  }
  if (typeof route.query.token === "string") {
    token.value = route.query.token;
  }
});

watch([email, token, newPassword, confirmPassword], () => {
  if (
    email.value.trim() !== "" &&
    token.value.trim() !== "" &&
    newPassword.value.trim() !== "" &&
    newPassword.value === confirmPassword.value
  ) {
    isEnabled.value = true;
  } else {
    isEnabled.value = false;
  }
});

async function handleSubmit(event) {
  event.preventDefault();
  if (!isEnabled.value || isLoading.value) return;

  isLoading.value = true;
  try {
    const response = await api.post("/users/reset-password", {
      email: email.value.trim(),
      token: token.value.trim(),
      newPassword: newPassword.value
    });

    notyf.success(response.data?.message);
    email.value = "";
    token.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
    router.push({ path: "/login" });
  } catch (error) {
    notyf.error(error?.response?.data?.message);
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <div
    data-bs-theme="dark"
    class="forgot-page container-fluid min-vh-100 d-flex justify-content-center align-items-start pt-5 pb-5 px-3">
    <div
      class="card forgot-card w-100 mt-3 mt-md-4 rounded-4 shadow-lg overflow-hidden">
      <div class="forgot-card-accent"></div>

      <div
        class="card-body p-4 p-md-5 d-flex flex-column justify-content-between">
        <!-- Header with Centered Bootstrap Icon -->
        <div class="text-center mb-4 pb-3 border-bottom forgot-border-subtle">
          <div class="forgot-icon-container mb-3 mx-auto">
            <i class="bi bi-shield-lock-fill fs-3"></i>
          </div>
          <span class="badge rounded-pill forgot-badge text-uppercase mb-2">
            Account Recovery
          </span>
          <h1 class="h2 fw-bold forgot-text-main mb-1">Reset Password</h1>
          <p class="forgot-text-muted mb-0">
            Enter your new password below
          </p>
        </div>

        <!-- Warning if link is missing token or email -->
        <div
          v-if="!token || !email"
          class="alert alert-warning small mb-3"
          role="alert">
          Invalid or incomplete reset link. Please open the full reset link sent to your email.
        </div>

        <!-- Reset Password Form -->
        <form @submit="handleSubmit" class="d-flex flex-column gap-3">
          <div>
            <label
              for="new-password"
              class="form-label fw-semibold small forgot-form-label">
              New Password
            </label>
            <div class="input-group input-group-lg">
              <input
                id="new-password"
                v-model="newPassword"
                :type="showNewPassword ? 'text' : 'password'"
                class="form-control forgot-custom-input border-end-0"
                placeholder="Enter new password"
                autocomplete="new-password"
                :disabled="isLoading"
                required />
              <button
                type="button"
                class="btn forgot-custom-toggle-btn border-start-0 px-3"
                :disabled="isLoading"
                @click="showNewPassword = !showNewPassword">
                {{ showNewPassword ? "Hide" : "Show" }}
              </button>
            </div>
          </div>

          <div>
            <label
              for="confirm-password"
              class="form-label fw-semibold small forgot-form-label">
              Confirm New Password
            </label>
            <div class="input-group input-group-lg">
              <input
                id="confirm-password"
                v-model="confirmPassword"
                :type="showConfirmPassword ? 'text' : 'password'"
                class="form-control forgot-custom-input border-end-0"
                placeholder="Confirm new password"
                autocomplete="new-password"
                :disabled="isLoading"
                required />
              <button
                type="button"
                class="btn forgot-custom-toggle-btn border-start-0 px-3"
                :disabled="isLoading"
                @click="showConfirmPassword = !showConfirmPassword">
                {{ showConfirmPassword ? "Hide" : "Show" }}
              </button>
            </div>
            <small
              v-if="confirmPassword && newPassword !== confirmPassword"
              class="text-danger mt-1 d-block">
              Passwords do not match.
            </small>
          </div>

          <div class="d-grid mt-2">
            <button
              type="submit"
              class="btn btn-lg forgot-submit-btn fw-bold py-3"
              :disabled="!isEnabled || isLoading">
              <span v-if="isLoading">
                <span
                  class="spinner-border spinner-border-sm me-2"
                  role="status"></span>
                Resetting...
              </span>
              <span v-else>
                Reset Password <span class="ms-1">→</span>
              </span>
            </button>
          </div>

          <p class="text-center forgot-text-muted small mb-0 mt-1">
            Back to
            <router-link to="/login" class="forgot-gold-link fw-semibold ms-1"
              >Sign in</router-link
            >
          </p>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.forgot-card {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  color: var(--text-main);
  max-width: 680px;
  min-height: 440px;
}

.forgot-card-accent {
  height: 4px;
  width: 100%;
  background: linear-gradient(90deg, var(--magenta-badge), var(--gold-accent));
}

.forgot-border-subtle {
  border-color: var(--border-subtle) !important;
}

.forgot-text-main {
  color: var(--text-main);
}

.forgot-text-muted {
  color: var(--text-muted);
}

.forgot-icon-container {
  width: 48px;
  height: 48px;
  background-color: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--gold-accent);
}

.forgot-badge {
  background-color: var(--magenta-badge);
  color: var(--text-main);
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  padding: 0.45em 0.9em;
}

.forgot-form-label {
  color: var(--text-muted);
}

.forgot-custom-input,
.forgot-custom-toggle-btn {
  background-color: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  color: var(--text-main);
  font-size: 0.95rem;
}

.forgot-custom-input {
  padding: 0.85rem 1rem;
  border-radius: 0.65rem;
}

.input-group .forgot-custom-input {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.forgot-custom-toggle-btn {
  color: var(--gold-muted);
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-top-right-radius: 0.65rem;
  border-bottom-right-radius: 0.65rem;
  padding-inline: 1rem;
}

.forgot-custom-toggle-btn:hover:not(:disabled) {
  background-color: var(--bg-surface-hover);
  color: var(--gold-accent);
  border-color: var(--border-subtle);
}

.forgot-custom-input::placeholder {
  color: var(--text-muted);
  opacity: 0.5;
}

.forgot-custom-input:hover,
.forgot-custom-input:focus {
  background-color: var(--bg-surface-hover);
  color: var(--text-main);
}

.forgot-custom-input:focus {
  border-color: var(--gold-accent);
  box-shadow: 0 0 0 0.2rem
    color-mix(in srgb, var(--gold-accent) 22%, transparent);
}

.input-group:focus-within .forgot-custom-input,
.input-group:focus-within .forgot-custom-toggle-btn {
  border-color: var(--gold-accent);
  background-color: var(--bg-surface-hover);
}

.forgot-submit-btn {
  background-color: var(--gold-accent);
  color: var(--bg-primary);
  border: none;
  border-radius: 0.65rem;
  font-size: 1rem;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.forgot-submit-btn:hover:not(:disabled),
.forgot-submit-btn:focus-visible:not(:disabled) {
  background-color: var(--gold-accent-hover);
  color: var(--bg-primary);
}

.forgot-submit-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.forgot-submit-btn:active:not(:disabled) {
  transform: scale(0.99);
}

.forgot-gold-link {
  color: var(--gold-accent);
  text-decoration: none;
}

.forgot-gold-link:hover {
  color: var(--gold-accent-hover);
  text-decoration: underline;
}
</style>