<template>
  <Teleport to="body">
    <div class="checkout-overlay" @click.self="handleClose">
      <div class="checkout-modal" role="dialog" aria-modal="true" aria-label="Subscription checkout">
        <button
          type="button"
          class="modal-close"
          aria-label="Close checkout"
          :disabled="submitting"
          @click="handleClose"
        >
          <i class="bi bi-x-lg"></i>
        </button>

        <!-- STEP 1: PAYMENT -->
        <div v-if="step === 'payment'" class="modal-body">
          <span class="modal-kicker mb-2">
            <i class="bi bi-shield-lock"></i> VIP Membership Checkout
          </span>
          <h2 class="modal-title">Activate {{ plan.subscriptionType }} Tier</h2>
          <p class="modal-sub">30-day membership pass — confirm your payment details to activate immediately.</p>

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

          <form novalidate @submit.prevent="submitSubscription">
            <!-- Cardholder Name -->
            <div class="field">
              <label for="sub-cardholder">Cardholder Name</label>
              <input
                id="sub-cardholder"
                v-model="pay.cardholder"
                type="text"
                autocomplete="cc-name"
                maxlength="60"
                placeholder="e.g., Juan Dela Cruz"
                :class="{ 'input-invalid': fieldErrors.cardholder }"
                @input="clearFieldError('cardholder')"
                @blur="validateField('cardholder')"
              />
              <span v-if="fieldErrors.cardholder" class="field-error">
                <i class="bi bi-exclamation-circle"></i> {{ fieldErrors.cardholder }}
              </span>
            </div>

            <!-- Card Number -->
            <div class="field">
              <div class="field-label-row">
                <label for="sub-number">Card Number</label>
                <span v-if="cardBrand" class="card-brand-pill">{{ cardBrand }}</span>
              </div>
              <input
                id="sub-number"
                :value="pay.number"
                type="text"
                autocomplete="cc-number"
                inputmode="numeric"
                :maxlength="cardBrand === 'Amex' ? 17 : 19"
                placeholder="4242 4242 4242 4242"
                :class="{ 'input-invalid': fieldErrors.number }"
                @input="onCardNumberInput"
                @blur="validateField('number')"
              />
              <span v-if="fieldErrors.number" class="field-error">
                <i class="bi bi-exclamation-circle"></i> {{ fieldErrors.number }}
              </span>
            </div>

            <!-- Expiry & CVC -->
            <div class="field-row">
              <div class="field">
                <label for="sub-expiry">Expiry</label>
                <input
                  id="sub-expiry"
                  :value="pay.expiry"
                  type="text"
                  autocomplete="cc-exp"
                  inputmode="numeric"
                  maxlength="5"
                  placeholder="MM/YY"
                  :class="{ 'input-invalid': fieldErrors.expiry }"
                  @input="onExpiryInput"
                  @blur="validateField('expiry')"
                />
                <span v-if="fieldErrors.expiry" class="field-error">
                  <i class="bi bi-exclamation-circle"></i> {{ fieldErrors.expiry }}
                </span>
              </div>

              <div class="field">
                <label for="sub-cvc">CVC</label>
                <input
                  id="sub-cvc"
                  :value="pay.cvc"
                  type="text"
                  autocomplete="cc-csc"
                  inputmode="numeric"
                  :maxlength="expectedCvcLength"
                  :placeholder="expectedCvcLength === 4 ? '1234' : '123'"
                  :class="{ 'input-invalid': fieldErrors.cvc }"
                  @input="onCvcInput"
                  @blur="validateField('cvc')"
                />
                <span v-if="fieldErrors.cvc" class="field-error">
                  <i class="bi bi-exclamation-circle"></i> {{ fieldErrors.cvc }}
                </span>
              </div>
            </div>

            <!-- Membership Terms Agreement -->
            <div class="terms-wrap">
              <label class="check-row">
                <input
                  v-model="pay.terms"
                  type="checkbox"
                  @change="clearFieldError('terms')"
                />
                <span>
                  I agree to the <router-link to="/about">Membership Terms</router-link> and 30-day pass conditions.
                </span>
              </label>
              <span v-if="fieldErrors.terms" class="field-error">
                <i class="bi bi-exclamation-circle"></i> {{ fieldErrors.terms }}
              </span>
            </div>

            <div v-if="payError" class="pay-error">
              <i class="bi bi-exclamation-triangle-fill"></i> {{ payError }}
            </div>

            <div class="d-flex gap-2">
              <button type="button" class="btn-ghost" :disabled="submitting" @click="handleClose">Cancel</button>
              <button class="btn-pay flex-grow-1" type="submit" :disabled="submitting">
                {{ submitting ? "Activating Pass…" : `Subscribe · ${money(plan.subscriptionPrice)}` }}
              </button>
            </div>
          </form>

          <p class="secure-note"><i class="bi bi-lock-fill"></i> Simulated checkout · card details are never stored</p>
        </div>

        <!-- STEP 2: CONFIRMATION -->
        <div v-else class="modal-body">
          <div class="confirm-head">
            <span class="confirm-badge"> <i class="bi bi-check-circle-fill"></i> VIP Pass Active </span>
            <h2 class="modal-title">
              Welcome to <span class="gold">{{ plan.subscriptionType }}</span>
            </h2>
            <p class="modal-sub">Your membership is now active and reflected on your profile.</p>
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
            <button type="button" class="btn-ghost" @click="emit('close')">Stay on VIP Page</button>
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
import { ref, reactive, computed, onMounted, onUnmounted } from "vue";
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
const notyf = new Notyf({ duration: 3500, position: { x: "bottom", y: "right" } });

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

const fieldErrors = reactive({
  cardholder: "",
  number: "",
  expiry: "",
  cvc: "",
  terms: "",
});

// --- CARD BRAND DETECTION ---
const rawCardDigits = computed(() => pay.value.number.replace(/\D/g, ""));

const cardBrand = computed(() => {
  const digits = rawCardDigits.value;
  if (!digits) return "";
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return "Mastercard";
  if (/^3[47]/.test(digits)) return "Amex";
  if (/^35/.test(digits)) return "JCB";
  return "";
});

const expectedCardLength = computed(() => (cardBrand.value === "Amex" ? 15 : 16));
const expectedCvcLength = computed(() => (cardBrand.value === "Amex" ? 4 : 3));

// --- INPUT FORMATTERS ---
function onCardNumberInput(e) {
  let digits = e.target.value.replace(/\D/g, "");
  const isAmex = /^3[47]/.test(digits);
  digits = digits.slice(0, isAmex ? 15 : 16);

  if (isAmex) {
    pay.value.number = [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)]
      .filter(Boolean)
      .join(" ");
  } else {
    pay.value.number = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
    if (pay.value.cvc.length > 3) {
      pay.value.cvc = pay.value.cvc.slice(0, 3);
    }
  }

  e.target.value = pay.value.number;
  clearFieldError("number");
}

function onExpiryInput(e) {
  let digits = e.target.value.replace(/\D/g, "").slice(0, 4);

  // Auto-prepend leading 0 if user enters 2–9 as the first digit (e.g., "5" -> "05")
  if (digits.length === 1 && Number(digits) > 1) {
    digits = "0" + digits;
  }

  pay.value.expiry = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  e.target.value = pay.value.expiry;
  clearFieldError("expiry");
}

function onCvcInput(e) {
  const digits = e.target.value.replace(/\D/g, "").slice(0, expectedCvcLength.value);
  pay.value.cvc = digits;
  e.target.value = digits;
  clearFieldError("cvc");
}

// --- LUHN & FIELD VALIDATION ---
function passesLuhn(digits) {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function clearFieldError(field) {
  fieldErrors[field] = "";
  payError.value = "";
}

function validateField(field) {
  if (field === "cardholder") {
    const name = pay.value.cardholder.trim();
    if (!name) {
      fieldErrors.cardholder = "Cardholder name is required.";
    } else if (name.length < 2) {
      fieldErrors.cardholder = "Enter at least 2 characters.";
    } else if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s'.-]*$/.test(name)) {
      fieldErrors.cardholder = "Use letters, spaces, hyphens, or apostrophes only.";
    } else {
      fieldErrors.cardholder = "";
    }
    return !fieldErrors.cardholder;
  }

  if (field === "number") {
    const digits = rawCardDigits.value;
    if (!digits) {
      fieldErrors.number = "Card number is required.";
    } else if (digits.length !== expectedCardLength.value) {
      fieldErrors.number = `Card number must be ${expectedCardLength.value} digits.`;
    } else if (!passesLuhn(digits)) {
      fieldErrors.number = "Invalid card number. Please check the digits.";
    } else {
      fieldErrors.number = "";
    }
    return !fieldErrors.number;
  }

  if (field === "expiry") {
    const val = pay.value.expiry.trim();
    const match = val.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!val) {
      fieldErrors.expiry = "Expiry date is required.";
    } else if (!match) {
      fieldErrors.expiry = "Use MM/YY format (e.g., 08/29).";
    } else {
      const expMonth = Number(match[1]);
      const expYear = 2000 + Number(match[2]);
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;

      if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
        fieldErrors.expiry = "This card has expired.";
      } else if (expYear > currentYear + 20) {
        fieldErrors.expiry = "Enter a valid expiration year.";
      } else {
        fieldErrors.expiry = "";
      }
    }
    return !fieldErrors.expiry;
  }

  if (field === "cvc") {
    const cvc = pay.value.cvc.trim();
    if (!cvc) {
      fieldErrors.cvc = "CVC is required.";
    } else if (!new RegExp(`^\\d{${expectedCvcLength.value}}$`).test(cvc)) {
      fieldErrors.cvc = `Enter a ${expectedCvcLength.value}-digit security code.`;
    } else {
      fieldErrors.cvc = "";
    }
    return !fieldErrors.cvc;
  }

  if (field === "terms") {
    fieldErrors.terms = pay.value.terms
      ? ""
      : "Please accept the membership terms to continue.";
    return !fieldErrors.terms;
  }

  return true;
}

function validateAllFields() {
  const checks = [
    validateField("cardholder"),
    validateField("number"),
    validateField("expiry"),
    validateField("cvc"),
    validateField("terms"),
  ];
  return checks.every(Boolean);
}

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
  payError.value = "";

  if (!validateAllFields()) {
    payError.value = "Please correct the highlighted payment details before continuing.";
    return;
  }

  submitting.value = true;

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
    const msg = err.response?.data?.message || "Could not complete subscription. Please try again.";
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

.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.32rem;
}

.field-label-row label {
  margin-bottom: 0;
}

.card-brand-pill {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: var(--gold-accent);
  background: rgba(243, 198, 79, 0.14);
  border: 1px solid rgba(243, 198, 79, 0.35);
  border-radius: 4px;
  padding: 0.1rem 0.45rem;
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
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.field input:focus {
  outline: none;
  border-color: var(--gold-accent);
  box-shadow: 0 0 0 3px rgba(243, 198, 79, 0.16);
}

.field input.input-invalid {
  border-color: #f87171;
  box-shadow: 0 0 0 2px rgba(248, 113, 113, 0.18);
}

.field-error {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.3rem;
  font-size: 0.72rem;
  color: #fca5a5;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.terms-wrap {
  margin: 0.4rem 0 1rem;
}

.check-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--text-muted);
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