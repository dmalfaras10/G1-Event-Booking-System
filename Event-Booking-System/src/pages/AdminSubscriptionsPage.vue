<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { Notyf } from "notyf";
import "notyf/notyf.min.css";
import api from "../api.js";

const notyf = new Notyf({ duration: 3000, position: { x: "right", y: "top" } });

const planStatuses = ["Active", "Inactive", "Archived"];
const userSubscriptionStatuses = ["Active", "Cancelled", "Expired"];

// --- ACTIVE TAB ('plans' = SUBSCRIPTION_PLAN | 'subscribers' = USER_SUBSCRIPTIONS) ---
const activeTab = ref("plans");

// --- REACTIVE DATA ---
const plans = ref([]);
const userSubscriptions = ref([]);
const isLoadingPlans = ref(false);
const isLoadingSubs = ref(false);
const isSavingPlan = ref(false);

// --- SEARCH, FILTER & PAGINATION STATE ---
const searchQuery = ref("");
const selectedStatus = ref("");
const selectedPlanFilter = ref("");
const currentPage = ref(1);
const itemsPerPage = 5;

// --- MODAL STATES ---
const isPlanModalOpen = ref(false);
const isEditingPlan = ref(false);
const planToDelete = ref(null);
const subscriberToDelete = ref(null);

// --- DEFAULT FORM FOR SUBSCRIPTION_PLAN ---
const getDefaultPlanForm = () => ({
  _id: null,
  subscriptionType: "",
  subscriptionPrice: 999,
  subscriptionPerks: "",
  subscriptionStatus: "Active",
});

const planForm = ref(getDefaultPlanForm());

// --- API FETCHERS ---
const fetchPlans = async () => {
  isLoadingPlans.value = true;
  try {
    const { data } = await api.get("/admin/membership/plans");
    plans.value = Array.isArray(data) ? data : data.plans || [];
  } catch (err) {
    notyf.error(err.response?.data?.message || "Failed to load membership plans.");
  } finally {
    isLoadingPlans.value = false;
  }
};

const fetchUserSubscriptions = async () => {
  isLoadingSubs.value = true;
  try {
    const { data } = await api.get("/admin/membership/subscriptions");
    userSubscriptions.value = Array.isArray(data)
      ? data
      : data.subscriptions || [];
  } catch (err) {
    notyf.error(
      err.response?.data?.message || "Failed to load user subscriptions."
    );
  } finally {
    isLoadingSubs.value = false;
  }
};

// --- HELPERS & NORMALIZERS ---
const plansById = computed(() => {
  const map = {};
  for (const plan of plans.value) {
    if (plan?._id) {
      map[String(plan._id)] = plan;
    }
  }
  return map;
});

const getSubPlanId = (sub) => {
  const refVal = sub.subscriptionPlanId ?? sub.subscriptionPlan_id;
  if (refVal && typeof refVal === "object") return String(refVal._id || "");
  return String(refVal || "");
};

const getSubUserId = (sub) => {
  const refVal = sub.userId ?? sub.user_id;
  if (refVal && typeof refVal === "object") return String(refVal._id || "");
  return String(refVal || "");
};

const getSubStatus = (sub) => {
  if (sub.subscriptionStatus) return sub.subscriptionStatus;
  if (sub.endDate && new Date(sub.endDate).getTime() <= Date.now()) {
    return "Expired";
  }
  return "Active";
};

const getSubPlanInfo = (sub) => {
  const planId = getSubPlanId(sub);
  const matchedPlan = plansById.value[planId] || {};
  const tierName =
    sub.subscriptionType ||
    (typeof sub.subscriptionPlanId === "object"
      ? sub.subscriptionPlanId?.subscriptionType
      : null) ||
    matchedPlan.subscriptionType ||
    "VIP";
  const price =
    sub.subscriptionPrice ??
    (typeof sub.subscriptionPlanId === "object"
      ? sub.subscriptionPlanId?.subscriptionPrice
      : null) ??
    matchedPlan.subscriptionPrice ??
    0;

  return { planId, tierName, price };
};

// --- SCROLL & TAB WATCHERS ---
const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

watch(currentPage, () => {
  scrollToTop();
});

const switchTab = (tab) => {
  activeTab.value = tab;
  resetFilters();
  if (tab === "subscribers" && userSubscriptions.value.length === 0) {
    fetchUserSubscriptions();
  }
};

const handleSearchOrFilterChange = () => {
  currentPage.value = 1;
};

const resetFilters = () => {
  searchQuery.value = "";
  selectedStatus.value = "";
  selectedPlanFilter.value = "";
  currentPage.value = 1;
};

// --- COMPUTED: SUBSCRIPTION_PLAN FILTERING & PAGINATION ---
const filteredPlans = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return plans.value.filter((plan) => {
    const matchesSearch =
      !query ||
      String(plan.subscriptionType || "")
        .toLowerCase()
        .includes(query) ||
      String(plan.subscriptionPerks || "")
        .toLowerCase()
        .includes(query) ||
      String(plan.userId || "")
        .toLowerCase()
        .includes(query) ||
      String(plan._id || "")
        .toLowerCase()
        .includes(query);

    const matchesStatus = selectedStatus.value
      ? plan.subscriptionStatus === selectedStatus.value
      : true;

    return matchesSearch && matchesStatus;
  });
});

// --- COMPUTED: USER_SUBSCRIPTIONS FILTERING & PAGINATION ---
const filteredUserSubscriptions = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return userSubscriptions.value.filter((sub) => {
    const { planId, tierName } = getSubPlanInfo(sub);
    const { userId, fullName, email } = getSubUserInfo(sub);

    const matchesSearch =
      !query ||
      fullName.toLowerCase().includes(query) ||
      email.toLowerCase().includes(query) ||
      userId.toLowerCase().includes(query) ||
      tierName.toLowerCase().includes(query) ||
      String(sub.transactionRef || "").toLowerCase().includes(query) ||
      String(sub._id || "").toLowerCase().includes(query);

    const matchesStatus = selectedStatus.value
      ? status === selectedStatus.value
      : true;

    const matchesPlan = selectedPlanFilter.value
      ? planId === String(selectedPlanFilter.value)
      : true;

    return matchesSearch && matchesStatus && matchesPlan;
  });
});

const totalPages = computed(() => {
  const totalItems =
    activeTab.value === "plans"
      ? filteredPlans.value.length
      : filteredUserSubscriptions.value.length;
  return Math.ceil(totalItems / itemsPerPage) || 1;
});

watch(totalPages, (newTotal) => {
  if (currentPage.value > newTotal) {
    currentPage.value = Math.max(1, newTotal);
  }
});

const paginatedPlans = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage;
  return filteredPlans.value.slice(start, start + itemsPerPage);
});

const paginatedUserSubscriptions = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage;
  return filteredUserSubscriptions.value.slice(start, start + itemsPerPage);
});

// --- SUBSCRIPTION_PLAN CRUD ACTIONS ---
const openPlanModal = (plan = null) => {
  if (plan) {
    isEditingPlan.value = true;
    planForm.value = {
      _id: plan._id,
      subscriptionType: plan.subscriptionType || "",
      subscriptionPrice: Number(plan.subscriptionPrice ?? 0),
      subscriptionPerks: plan.subscriptionPerks || "",
      subscriptionStatus: plan.subscriptionStatus || "Active",
    };
  } else {
    isEditingPlan.value = false;
    planForm.value = getDefaultPlanForm();
  }
  isPlanModalOpen.value = true;
};

const closePlanModal = () => {
  isPlanModalOpen.value = false;
  planForm.value = getDefaultPlanForm();
};

const savePlan = async () => {
  if (!planForm.value.subscriptionType.trim() || isSavingPlan.value) return;

  isSavingPlan.value = true;
  const payload = {
    subscriptionType: planForm.value.subscriptionType.trim(),
    subscriptionPrice: Number(planForm.value.subscriptionPrice) || 0,
    subscriptionPerks: planForm.value.subscriptionPerks.trim(),
    subscriptionStatus: planForm.value.subscriptionStatus,
  };

  try {
    if (isEditingPlan.value && planForm.value._id) {
      const { data } = await api.patch(
        `/admin/membership/plans/${planForm.value._id}`,
        payload
      );
      const updatedPlan = data.plan || {
        ...plans.value.find((p) => p._id === planForm.value._id),
        ...payload,
      };
      const idx = plans.value.findIndex((p) => p._id === planForm.value._id);
      if (idx !== -1) {
        plans.value[idx] = updatedPlan;
      }
      notyf.success(data.message || "Plan updated successfully!");
    } else {
      const { data } = await api.post("/admin/membership/plans", payload);
      const createdPlan = data.result || data.plan;
      if (createdPlan) {
        plans.value.unshift(createdPlan);
      } else {
        await fetchPlans();
      }
      currentPage.value = 1;
      notyf.success(data.message || "Plan created successfully!");
    }
    closePlanModal();
  } catch (err) {
    notyf.error(err.response?.data?.message || "Failed to save membership plan.");
  } finally {
    isSavingPlan.value = false;
  }
};

const cyclePlanStatus = async (plan) => {
  const currentIdx = planStatuses.indexOf(plan.subscriptionStatus);
  const nextStatus =
    planStatuses[(currentIdx + 1) % planStatuses.length] || "Active";

  try {
    const { data } = await api.patch(`/admin/membership/plans/${plan._id}`, {
      subscriptionStatus: nextStatus,
    });
    plan.subscriptionStatus = data.plan?.subscriptionStatus || nextStatus;
    if (data.plan?.updatedAt) plan.updatedAt = data.plan.updatedAt;
    notyf.success(`Status updated to ${plan.subscriptionStatus}`);
  } catch (err) {
    notyf.error(err.response?.data?.message || "Failed to update plan status.");
  }
};

const confirmDeletePlan = async () => {
  if (!planToDelete.value) return;
  const targetId = planToDelete.value._id;

  try {
    const { data } = await api.delete(`/admin/membership/plans/${targetId}`);
    plans.value = plans.value.filter((p) => p._id !== targetId);
    planToDelete.value = null;
    notyf.success(data.message || "Plan deleted successfully!");
  } catch (err) {
    notyf.error(err.response?.data?.message || "Failed to delete plan.");
  }
};

// --- USER_SUBSCRIPTIONS ACTIONS ---
const cycleUserSubStatus = async (sub) => {
  const currentStatus = getSubStatus(sub);
  const currentIdx = userSubscriptionStatuses.indexOf(currentStatus);
  const nextStatus =
    userSubscriptionStatuses[(currentIdx + 1) % userSubscriptionStatuses.length] ||
    "Active";

  try {
    const { data } = await api.patch(
      `/admin/membership/subscriptions/${sub._id}/status`,
      { subscriptionStatus: nextStatus }
    );
    const updated = data.subscription || {};
    sub.subscriptionStatus = updated.subscriptionStatus || nextStatus;
    if (updated.endDate) sub.endDate = updated.endDate;
    notyf.success(`Subscription status updated to ${sub.subscriptionStatus}`);
  } catch (err) {
    notyf.error(
      err.response?.data?.message || "Failed to update subscription status."
    );
  }
};

const confirmDeleteSubscriber = async () => {
  if (!subscriberToDelete.value) return;
  const targetId = subscriberToDelete.value._id;

  try {
    const { data } = await api.delete(
      `/admin/membership/subscriptions/${targetId}`
    );
    userSubscriptions.value = userSubscriptions.value.filter(
      (s) => s._id !== targetId
    );
    subscriberToDelete.value = null;
    notyf.success(data.message || "Subscription removed!");
  } catch (err) {
    notyf.error(
      err.response?.data?.message || "Failed to remove subscription."
    );
  }
};

// --- FORMATTERS & HELPERS ---
const parsePerksList = (perksStr) => {
  if (!perksStr) return [];
  return String(perksStr)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
};

const getActiveSubscribersCount = (planId) => {
  return userSubscriptions.value.filter(
    (s) => getSubPlanId(s) === String(planId) && getSubStatus(s) === "Active"
  ).length;
};

const formatDateTime = (dateString) => {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatCurrency = (amount) => {
  return Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const getStatusBadgeClass = (status) => {
  switch (status?.toLowerCase()) {
    case "active":
      return "admin-event-badge-upcoming";
    case "pending":
    case "inactive":
      return "admin-event-badge-live";
    case "cancelled":
    case "expired":
    case "archived":
      return "admin-event-badge-cancelled";
    default:
      return "admin-event-badge-completed";
  }
};

const usersById = ref({});

const fetchUsers = async () => {
  try {
    const { data } = await api.get("/users/all");
    const list = Array.isArray(data) ? data : data.users || [];
    const map = {};
    for (const u of list) {
      if (u?._id) {
        map[String(u._id)] = u;
      }
    }
    usersById.value = map;
  } catch {
    usersById.value = {};
  }
};

const getSubUserInfo = (sub) => {
  const userId = getSubUserId(sub);
  const matchedUser = usersById.value[userId] || {};

  const fullName =
    sub.fullName ||
    [matchedUser.firstName, matchedUser.lastName].filter(Boolean).join(" ") ||
    matchedUser.name ||
    "";

  const email = sub.email || matchedUser.email || "";

  return { userId, fullName, email };
};

onMounted(async () => {
  await Promise.all([fetchPlans(), fetchUserSubscriptions(), fetchUsers()]);
});
</script>

<template>
  <div
    class="admin-event-dashboard container-fluid py-5 px-3 px-md-4 d-flex flex-column justify-content-between">
    <div>
      <!-- Header -->
      <header
        class="admin-event-dashboard-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4 pb-3 gap-3">
        <div>
          <h1 class="h3 fw-bold mb-1 admin-event-dashboard-title">
            Membership Plans &amp; User Subscriptions
          </h1>
          <p class="small mb-0 admin-event-dashboard-subtitle">
            Manage subscription tiers and monitor member enrollments
          </p>
        </div>

        <button
          v-if="activeTab === 'plans'"
          class="btn fw-semibold px-4 py-2 d-inline-flex align-items-center gap-2 shadow-sm border-0 admin-event-create-btn"
          @click="openPlanModal()">
          <span class="fs-5 lh-1">+</span> Create Membership Plan
        </button>
      </header>

      <!-- Entity Switcher Tabs -->
      <div class="d-flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          class="btn btn-sm px-3 py-2 fw-semibold rounded-3"
          :class="
            activeTab === 'plans'
              ? 'admin-event-create-btn'
              : 'admin-event-action-edit-btn'
          "
          @click="switchTab('plans')">
          💎 Membership Plans ({{ plans.length }})
        </button>
        <button
          type="button"
          class="btn btn-sm px-3 py-2 fw-semibold rounded-3"
          :class="
            activeTab === 'subscribers'
              ? 'admin-event-create-btn'
              : 'admin-event-action-edit-btn'
          "
          @click="switchTab('subscribers')">
          👥 User Subscriptions ({{ userSubscriptions.length }})
        </button>
      </div>

      <!-- Filters & Search -->
      <div class="row g-3 mb-4">
        <div
          :class="
            activeTab === 'subscribers' ? 'col-12 col-md-6' : 'col-12 col-md-8'
          ">
          <div
            class="input-group admin-event-search-group rounded-3 overflow-hidden">
            <span
              class="input-group-text bg-transparent border-0 ps-3 admin-event-search-icon-wrap"
              >🔍</span
            >
            <input
              v-model="searchQuery"
              @input="handleSearchOrFilterChange"
              type="text"
              :placeholder="
                activeTab === 'plans'
                  ? 'Search by plan tier name, included perks, admin ID, or plan ID...'
                  : 'Search by user ID, plan tier, or subscription ID...'
              "
              class="form-control bg-transparent border-0 shadow-none py-2 px-2 admin-event-search-input" />
          </div>
        </div>

        <!-- Plan Filter when viewing User Subscriptions -->
        <div
          v-if="activeTab === 'subscribers'"
          class="col-12 col-sm-6 col-md-3">
          <select
            v-model="selectedPlanFilter"
            @change="handleSearchOrFilterChange"
            class="form-select py-2 shadow-none admin-event-category-select">
            <option value="">All Plan Tiers</option>
            <option v-for="pl in plans" :key="pl._id" :value="pl._id">
              {{ pl.subscriptionType }}
            </option>
          </select>
        </div>

        <!-- Status Filter -->
        <div
          :class="
            activeTab === 'subscribers'
              ? 'col-12 col-sm-6 col-md-3'
              : 'col-12 col-md-4'
          ">
          <select
            v-model="selectedStatus"
            @change="handleSearchOrFilterChange"
            class="form-select py-2 shadow-none admin-event-category-select">
            <option value="">All Statuses</option>
            <option
              v-for="st in activeTab === 'plans'
                ? planStatuses
                : userSubscriptionStatuses"
              :key="st"
              :value="st">
              {{ st }}
            </option>
          </select>
        </div>
      </div>

      <!-- TAB 1: SUBSCRIPTION_PLAN TABLE -->
      <div v-if="activeTab === 'plans'">
        <div v-if="isLoadingPlans" class="card rounded-4 p-5 text-center admin-event-empty-state-box">
          <p class="mb-0 admin-event-dashboard-subtitle">Loading membership plans...</p>
        </div>

        <div v-else-if="filteredPlans.length > 0">
          <div
            class="card rounded-4 overflow-hidden shadow-lg admin-event-table-container-card mb-3">
            <div class="table-responsive mb-0">
              <table
                class="table table-hover align-middle mb-0 admin-event-custom-table">
                <thead>
                  <tr class="text-uppercase fs-7 admin-event-table-header-tr">
                    <th class="py-3 px-3 ps-4">Plan Tier</th>
                    <th class="py-3 px-3">Price</th>
                    <th class="py-3 px-3">Included Perks</th>
                    <th class="py-3 px-3 text-center">Active Members</th>
                    <th class="py-3 px-3">Created By</th>
                    <th class="py-3 px-3 pe-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="plan in paginatedPlans"
                    :key="plan._id"
                    class="admin-event-table-body-tr">
                    <td class="py-3 px-3 ps-4">
                      <div
                        class="d-flex align-items-center gap-2 flex-wrap mb-1">
                        <span class="fw-bold admin-event-title-text">{{
                          plan.subscriptionType
                        }}</span>
                        <span
                          :class="[
                            'badge fs-8 text-uppercase fw-bold',
                            getStatusBadgeClass(plan.subscriptionStatus),
                          ]">
                          {{ plan.subscriptionStatus }}
                        </span>
                      </div>
                      <div class="fs-8 admin-event-capacity-allocated-text">
                        ID: #{{ plan._id }}
                      </div>
                    </td>

                    <td class="py-3 px-3">
                      <div class="fw-bold admin-event-title-text">
                        ₱{{ formatCurrency(plan.subscriptionPrice) }}
                      </div>
                      <div class="fs-8 admin-event-dashboard-subtitle">
                        per pass
                      </div>
                    </td>

                    <td class="py-3 px-3 admin-perks-cell">
                      <div
                        class="p-2 rounded-3 d-flex flex-wrap gap-1 admin-event-ticket-tier-inner-card">
                        <span
                          v-for="(perk, idx) in parsePerksList(
                            plan.subscriptionPerks
                          )"
                          :key="idx"
                          class="badge fw-normal fs-8 admin-event-custom-magenta-badge">
                          {{ perk }}
                        </span>
                      </div>
                    </td>

                    <td class="py-3 px-3 text-center">
                      <span class="fw-bold admin-event-title-text">
                        {{ getActiveSubscribersCount(plan._id) }}
                      </span>
                      <div class="fs-8 admin-event-dashboard-subtitle">
                        active users
                      </div>
                    </td>

                    <td class="py-3 px-3">
                      <div class="fw-medium small admin-event-title-text font-monospace">
                        {{ plan.userId || "Admin" }}
                      </div>
                      <div class="fs-8 admin-event-dashboard-subtitle">
                        Updated {{ formatDateTime(plan.updatedAt) }}
                      </div>
                    </td>

                    <td class="py-3 px-3 pe-4 text-center">
                      <div
                        class="d-flex flex-column gap-2 align-items-center mx-auto admin-action-col-width">
                        <button
                          class="btn btn-sm w-100 py-1 fs-8 admin-event-action-edit-btn"
                          @click="openPlanModal(plan)">
                          Edit Plan
                        </button>
                        <button
                          class="btn btn-sm w-100 py-1 fs-8 admin-event-action-edit-btn"
                          @click="cyclePlanStatus(plan)"
                          title="Cycle plan availability status">
                          Toggle Status
                        </button>
                        <button
                          class="btn btn-sm w-100 py-1 fs-8 admin-event-action-delete-btn"
                          @click="planToDelete = plan">
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div
          v-else
          class="card rounded-4 p-5 text-center admin-event-empty-state-box">
          <div class="fs-1 mb-2">💎</div>
          <p class="mb-3 admin-event-dashboard-subtitle">
            No membership plans found matching your criteria.
          </p>
          <button
            class="btn btn-sm admin-event-reset-filter-btn"
            @click="resetFilters">
            Reset Filters
          </button>
        </div>
      </div>

      <!-- TAB 2: USER_SUBSCRIPTIONS TABLE -->
      <div v-else>
        <div v-if="isLoadingSubs" class="card rounded-4 p-5 text-center admin-event-empty-state-box">
          <p class="mb-0 admin-event-dashboard-subtitle">Loading user subscriptions...</p>
        </div>

        <div v-else-if="filteredUserSubscriptions.length > 0">
          <div
            class="card rounded-4 overflow-hidden shadow-lg admin-event-table-container-card mb-3">
            <div class="table-responsive mb-0">
              <table
                class="table table-hover align-middle mb-0 admin-event-custom-table">
                <thead>
                  <tr class="text-uppercase fs-7 admin-event-table-header-tr">
                    <th class="py-3 px-3 ps-4">Subscriber</th>
                    <th class="py-3 px-3">Membership Plan</th>
                    <th class="py-3 px-3">Validity Period</th>
                    <th class="py-3 px-3">Price</th>
                    <th class="py-3 px-3 pe-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="sub in paginatedUserSubscriptions"
                    :key="sub._id"
                    class="admin-event-table-body-tr">
                    <td class="py-3 px-3 ps-4">
                      <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                        <span class="fw-semibold admin-event-title-text">
                          {{ getSubUserInfo(sub).fullName || getSubUserInfo(sub).email || "Registered User" }}
                        </span>
                        <span
                          :class="[
                            'badge fs-8 text-uppercase fw-bold',
                            getStatusBadgeClass(getSubStatus(sub)),
                          ]">
                          {{ getSubStatus(sub) }}
                        </span>
                      </div>
                      <div
                        v-if="getSubUserInfo(sub).email"
                        class="small admin-event-dashboard-subtitle">
                        {{ getSubUserInfo(sub).email }}
                      </div>
                      <div class="fs-8 mt-1 admin-event-capacity-allocated-text font-monospace">
                        User ID: {{ getSubUserInfo(sub).userId || "—" }} &bull; Sub ID: #{{ sub._id }}
                      </div>
                    </td>

                    <td class="py-3 px-3">
                      <div
                        class="p-2 rounded-3 d-inline-flex flex-column gap-1 admin-event-ticket-tier-inner-card">
                        <span class="fw-bold small admin-event-title-text">
                          {{ getSubPlanInfo(sub).tierName }} Tier
                        </span>
                        <span class="fs-8 admin-event-dashboard-subtitle">
                          Plan ID: {{ getSubPlanInfo(sub).planId }}
                        </span>
                      </div>
                    </td>

                    <td class="py-3 px-3">
                      <div class="small admin-event-title-text">
                        <strong>Start:</strong>
                        {{ formatDateTime(sub.startDate) }}
                      </div>
                      <div class="small admin-event-dashboard-subtitle">
                        <strong>Ends:</strong> {{ formatDateTime(sub.endDate) }}
                      </div>
                    </td>

                    <td class="py-3 px-3">
                      <div class="fw-bold admin-event-title-text">
                        ₱{{ formatCurrency(getSubPlanInfo(sub).price) }}
                      </div>
                    </td>

                    <td class="py-3 px-3 pe-4 text-center">
                      <div
                        class="d-flex flex-column gap-2 align-items-center mx-auto admin-subscriber-action-col-width">
                        <button
                          class="btn btn-sm w-100 py-1 fs-8 admin-event-action-edit-btn"
                          @click="cycleUserSubStatus(sub)"
                          title="Cycle user subscription status">
                          Toggle Status
                        </button>
                        <button
                          class="btn btn-sm w-100 py-1 fs-8 admin-event-action-delete-btn"
                          @click="subscriberToDelete = sub">
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div
          v-else
          class="card rounded-4 p-5 text-center admin-event-empty-state-box">
          <div class="fs-1 mb-2">👥</div>
          <p class="mb-3 admin-event-dashboard-subtitle">
            No user subscriptions found matching your criteria.
          </p>
          <button
            class="btn btn-sm admin-event-reset-filter-btn"
            @click="resetFilters">
            Reset Filters
          </button>
        </div>
      </div>

      <!-- Pagination Controls -->
      <nav
        v-if="totalPages > 1"
        class="d-flex justify-content-between align-items-center px-2 py-3">
        <div class="small admin-event-dashboard-subtitle">
          Showing page
          <strong class="admin-event-title-text">{{ currentPage }}</strong> of
          <strong class="admin-event-title-text">{{ totalPages }}</strong>
          ({{
            activeTab === "plans"
              ? filteredPlans.length
              : filteredUserSubscriptions.length
          }}
          total records)
        </div>
        <ul class="pagination pagination-sm mb-0">
          <li :class="['page-item', { disabled: currentPage === 1 }]">
            <button
              class="page-link admin-event-pagination-btn"
              @click="currentPage--"
              :disabled="currentPage === 1">
              Previous
            </button>
          </li>
          <li
            v-for="page in totalPages"
            :key="page"
            :class="['page-item', { active: page === currentPage }]">
            <button
              class="page-link admin-event-pagination-btn"
              @click="currentPage = page">
              {{ page }}
            </button>
          </li>
          <li :class="['page-item', { disabled: currentPage === totalPages }]">
            <button
              class="page-link admin-event-pagination-btn"
              @click="currentPage++"
              :disabled="currentPage === totalPages">
              Next
            </button>
          </li>
        </ul>
      </nav>
    </div>

    <!-- MODAL 1: CREATE / EDIT SUBSCRIPTION_PLAN -->
    <div
      v-if="isPlanModalOpen"
      class="admin-modal-backdrop"
      @click.self="closePlanModal">
      <div class="card rounded-4 p-4 shadow-lg admin-modal-card">
        <div
          class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom border-secondary border-opacity-25">
          <h5 class="fw-bold mb-0 admin-event-title-text">
            {{
              isEditingPlan ? "Edit Membership Plan" : "Create Membership Plan"
            }}
          </h5>
          <button
            type="button"
            class="btn-close btn-close-white"
            @click="closePlanModal"></button>
        </div>

        <form @submit.prevent="savePlan">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="form-label small admin-event-dashboard-subtitle">
                Tier Name (subscriptionType) *
              </label>
              <input
                v-model="planForm.subscriptionType"
                type="text"
                class="form-control admin-event-category-select"
                placeholder="e.g., Bronze, Silver, Gold"
                required />
            </div>

            <div class="col-md-6">
              <label class="form-label small admin-event-dashboard-subtitle">
                Plan Price (subscriptionPrice in ₱) *
              </label>
              <input
                v-model.number="planForm.subscriptionPrice"
                type="number"
                min="0"
                step="0.01"
                class="form-control admin-event-category-select"
                required />
            </div>

            <div class="col-md-6">
              <label class="form-label small admin-event-dashboard-subtitle">
                Availability Status (subscriptionStatus)
              </label>
              <select
                v-model="planForm.subscriptionStatus"
                class="form-select admin-event-category-select">
                <option v-for="st in planStatuses" :key="st" :value="st">
                  {{ st }}
                </option>
              </select>
            </div>

            <div class="col-12">
              <label class="form-label small admin-event-dashboard-subtitle">
                Included Benefits (subscriptionPerks — comma-separated)
              </label>
              <textarea
                v-model="planForm.subscriptionPerks"
                rows="3"
                class="form-control admin-event-category-select"
                placeholder="e.g., 15% Ticket Discount, 48-Hour Presale Access, Priority Seat Hold"></textarea>
            </div>
          </div>

          <div
            class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top border-secondary border-opacity-25">
            <button
              type="button"
              class="btn btn-sm px-3 admin-event-action-edit-btn"
              @click="closePlanModal">
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isSavingPlan"
              class="btn btn-sm px-4 fw-semibold admin-event-create-btn">
              {{
                isSavingPlan
                  ? "Saving..."
                  : isEditingPlan
                    ? "Save Changes"
                    : "Create Plan"
              }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL 2: DELETE CONFIRMATION -->
    <div
      v-if="planToDelete || subscriberToDelete"
      class="admin-modal-backdrop"
      @click.self="
        planToDelete = null;
        subscriberToDelete = null;
      ">
      <div
        class="card rounded-4 p-4 shadow-lg admin-modal-card admin-delete-modal-card">
        <h5 class="fw-bold mb-2 admin-event-title-text">Confirm Removal</h5>

        <p
          v-if="planToDelete"
          class="small admin-event-dashboard-subtitle mb-3">
          Are you sure you want to remove the
          <strong class="text-white">{{
            planToDelete.subscriptionType
          }}</strong>
          plan?
          <span
            v-if="getActiveSubscribersCount(planToDelete._id) > 0"
            class="d-block text-warning mt-2">
            ⚠️ Warning: This plan currently has
            {{ getActiveSubscribersCount(planToDelete._id) }} active
            subscriber(s). Consider setting its status to Inactive or Archived
            instead.
          </span>
        </p>

        <p
          v-else-if="subscriberToDelete"
          class="small admin-event-dashboard-subtitle mb-3">
          Are you sure you want to remove the subscription record for
          <strong class="text-white">{{
            subscriberToDelete.fullName ||
            subscriberToDelete.email ||
            getSubUserId(subscriberToDelete)
          }}</strong
          >?
        </p>

        <div class="d-flex justify-content-end gap-2">
          <button
            type="button"
            class="btn btn-sm px-3 admin-event-action-edit-btn"
            @click="
              planToDelete = null;
              subscriberToDelete = null;
            ">
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-sm px-3 admin-event-action-delete-btn"
            @click="
              planToDelete ? confirmDeletePlan() : confirmDeleteSubscriber()
            ">
            Confirm Remove
          </button>
        </div>
      </div>
    </div>
  </div>
</template>