<template>
  <Teleport to="body">
    <div class="checkout-overlay" @click.self="handleClose">
      <div
        class="checkout-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Subscription checkout">
        <button
          type="button"
          class="modal-close"
          aria-label="Close checkout"
          :disabled="submitting"
          @click="handleClose">
          <i class="bi bi-x-lg"></i>
        </button>

        <!-- STEP 1: PAYMENT -->
        <div v-if="step === 'payment'" class="modal-body">
          <span class="modal-kicker mb-2">
            <i class="bi bi-shield-lock"></i> VIP Membership Checkout
          </span>
          <h2 class="modal-title">Activate {{ plan.subscriptionType }} Tier</h2>
          <p class="modal-sub">
            30-day membership pass — confirm your payment details to activate immediately.
          </p>

          <div class="order-strip">
            <div class="order-strip-row">
              <span class="order-strip-label">Subscription Tier</span>
              <span class="order-strip-value">{{ plan.subscriptionType }} Tier</span>
            </div>
            <div class="order-strip-row order-strip-row-sub">
              <span class="order-strip-label">Perks Included</span>
              <span class="order-strip-value">{{ plan.subscriptionPerks }}</span>
            </div>
            <div class="order-strip-row order-strip-total">
              <span>Total Due</span>
              <span class="order-strip-value gold">{{ money(plan.subscriptionPrice) }}</span>
            </div>
          </div>

          <form @submit.prevent="submitSubscription">
            <div class="field">
              <label for="sub-cardholder">Cardholder Name</label>
              <input
                id="sub-cardholder"
                v-model="pay.cardholder"
                type="text"
                placeholder="Name on card"
                required />
            </div>
            <div class="field">
              <label for="sub-number">Card Number</label>
              <input
                id="sub-number"
                v-model="pay.number"
                type="text"
                placeholder="1234 5678 9012 3456"
                inputmode="numeric"
                required />
            </div>
            <div class="field-row">
              <div class="field">
                <label for="sub-expiry">Expiry</label>
                <input
                  id="sub-expiry"
                  v-model="pay.expiry"
                  type="text"
                  placeholder="MM/YY"
                  required />
              </div>
              <div class="field">
                <label for="sub-cvc">CVC</label>
                <input
                  id="sub-cvc"
                  v-model="pay.cvc"
                  type="text"
                  placeholder="123"
                  maxlength="4"
                  inputmode="numeric"
                  required />
              </div>
            </div>

            <label class="check-row">
              <input v-model="pay.terms" type="checkbox" required />
              <span>
                I agree to the <router-link to="/about">Membership Terms</router-link> and 30-day pass conditions.
              </span>
            </label>

            <div v-if="payError" class="pay-error">
              <i class="bi bi-exclamation-triangle-fill"></i> {{ payError }}
            </div>

            <div class="d-flex gap-2">
              <button
                type="button"
                class="btn-ghost"
                :disabled="submitting"
                @click="handleClose">
                Cancel
              </button>
              <button class="btn-pay flex-grow-1" type="submit" :disabled="submitting">
                {{ submitting ? "Activating Pass…" : `Subscribe · ${money(plan.subscriptionPrice)}` }}
              </button>
            </div>
          </form>

          <p class="secure-note">
            <i class="bi bi-lock-fill"></i> Simulated checkout · card details are never stored
          </p>
        </div>

        <!-- STEP 2: CONFIRMATION -->
        <div v-else class="modal-body">
          <div class="confirm-head">
            <span class="confirm-badge">
              <i class="bi bi-check-circle-fill"></i> VIP Pass Active
            </span>
            <h2 class="modal-title">
              Welcome to <span class="gold">{{ plan.subscriptionType }}</span>
            </h2>
            <p class="modal-sub">
              Your membership is now active and reflected on your profile.
            </p>
          </div>

          <div class="order-strip">
            <div class="order-strip-row">
              <span class="order-strip-label">Tier</span>
              <span class="order-strip-value">{{ plan.subscriptionType }} Tier</span>
            </div>
            <div class="order-strip-row">
              <span class="order-strip-label">Valid Until</span>
              <span class="order-strip-value gold">{{ formattedEndDate }}</span>
            </div>
            <div class="order-strip-row order-strip-total">
              <span>Amount Paid</span>
              <span class="order-strip-value gold">{{ money(plan.subscriptionPrice) }}</span>
            </div>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-ghost" @click="emit('close')">
              Stay on VIP Page
            </button>
            <button type="button" class="btn-pay btn-pay-inline" @click="goToProfile">
              <i class="bi bi-person-badge"></i> View Profile Status
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import { Notyf } from "notyf";
import api from "../api.js";
import { useGlobalStore } from "../stores/global.js";

const props = defineProps({
  plan: { type: Object, required: true },
});

const emit = defineEmits(["close", "subscribed"]);

const router = useRouter();
const { getUserSubscriptions } = useGlobalStore();
const notyf = new Notyf({ duration: 3500, position: { x: "right", y: "top" } });

const step = ref("payment");
const submitting = ref(false);
const payError = ref("");
const createdSub = ref(null);

const pay = ref({
  cardholder: "",
  number: "",
  expiry: "",
  cvc: "",
  terms: false,
});

const money = (v) => "₱" + Number(v || 0).toLocaleString("en-PH");

const formattedEndDate = computed(() => {
  const raw = createdSub.value?.endDate;
  const date = raw ? new Date(raw) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
});

async function submitSubscription() {
  if (!pay.value.terms) {
    payError.value = "Please accept the membership terms to continue.";
    return;
  }

  submitting.value = true;
  payError.value = "";

  try {
    const { data } = await api.post("/membership/subscriptions", {
      subscriptionPlanId: props.plan._id,
    });

    createdSub.value = data.result || null;
    await getUserSubscriptions();
    step.value = "confirmation";
    notyf.success(`${props.plan.subscriptionType} membership activated!`);
    emit("subscribed", data.result);
  } catch (err) {
    const msg =
      err.response?.data?.message || "Could not complete subscription. Please try again.";
    payError.value = msg;
    notyf.error(msg);
  } finally {
    submitting.value = false;
  }
}

function handleClose() {
  if (!submitting.value) {
    emit("close");
  }
}

function goToProfile() {
  emit("close");
  router.push({ name: "Profile" });
}

const onKeydown = (e) => {
  if (e.key === "Escape") handleClose();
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
.checkout-overlay {
  position: fixed;
  inset: 0;
  z-index: 1080;
  display: flex;
  padding: 4vh 1rem;
  overflow-y: auto;
  background: rgba(5, 5, 6, 0.78);
  backdrop-filter: blur(7px);
}

.checkout-modal {
  position: relative;
  width: 100%;
  max-width: 600px;
  margin: auto;
  background: var(--bg-surface);
  border: 1px solid rgba(243, 198, 79, 0.22);
  border-radius: 1rem;
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.8);
  overflow: hidden;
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
  margin: 0 0 1.25rem;
}

.gold {
  color: var(--gold-accent);
}

.order-strip {
  background: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  border-radius: 0.7rem;
  padding: 0.85rem 1rem;
  margin-bottom: 1.35rem;
}

.order-strip-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 1rem;
  font-size: 0.86rem;
  color: var(--text-main);
  margin-bottom: 0.4rem;
}

.order-strip-label {
  color: var(--text-muted);
}

.order-strip-value {
  font-weight: 700;
  text-align: right;
}

.order-strip-row-sub {
  padding-left: 0.9rem;
  font-size: 0.8rem;
}

.order-strip-total {
  border-top: 1px solid var(--border-subtle);
  padding-top: 0.55rem;
  margin: 0.55rem 0 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.order-strip-total .order-strip-value {
  font-size: 1.15rem;
  font-weight: 800;
}

.field {
  margin-bottom: 0.85rem;
}

.field label {
  display: block;
  font-size: 0.66rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: var(--text-muted);
  margin-bottom: 0.32rem;
}

.field input {
  width: 100%;
  background: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  border-radius: 0.5rem;
  color: var(--text-main);
  font-size: 0.88rem;
  padding: 0.62rem 0.75rem;
}

.field input:focus {
  outline: none;
  border-color: var(--gold-accent);
  box-shadow: 0 0 0 3px rgba(243, 198, 79, 0.16);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.check-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--text-muted);
  margin: 0.4rem 0 1rem;
  cursor: pointer;
}

.check-row input {
  margin-top: 0.15rem;
  accent-color: var(--gold-accent);
}

.check-row a {
  color: var(--gold-accent);
  text-decoration: none;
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
  opacity: 0.55;
  cursor: progress;
}

.btn-pay-inline {
  width: auto;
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

.pay-error {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  background: rgba(190, 40, 60, 0.14);
  border: 1px solid rgba(248, 113, 113, 0.45);
  color: #fecaca;
  border-radius: 0.5rem;
  padding: 0.6rem 0.8rem;
  font-size: 0.8rem;
  margin-bottom: 0.9rem;
}

.secure-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  font-size: 0.68rem;
  color: var(--text-muted);
  margin: 0.75rem 0 0;
}

.confirm-head {
  text-align: center;
  margin-bottom: 1.4rem;
}

.confirm-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(16, 185, 129, 0.55);
  color: #6ee7b7;
  font-size: 0.66rem;
  font-weight: 800;
  text-transform: uppercase;
  border-radius: 50px;
  padding: 0.35rem 0.8rem;
  margin-bottom: 0.75rem;
}

.modal-actions {
  display: flex;
  gap: 0.6rem;
  justify-content: flex-end;
}

@media (max-width: 640px) {
  .field-row {
    grid-template-columns: 1fr;
  }
  .modal-actions {
    flex-direction: column-reverse;
  }
  .modal-actions .btn-pay-inline,
  .modal-actions .btn-ghost {
    width: 100%;
  }
}
</style>