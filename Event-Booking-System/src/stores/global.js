import { defineStore } from "pinia";
import { reactive, ref } from "vue";
import api from "../api";

// Global store managing authenticated user state and profile details
export const useGlobalStore = defineStore("global", () => {
  // Reactive user session object initialized with any persisted token
  let user = reactive({
    token: localStorage.getItem("token"),
    email: null,
    isAdmin: null,
  });

  const userSubscriptions = ref([]);

  async function getUserSubscriptions() {
    if (!user.token) {
      userSubscriptions.value = [];
      return [];
    }

    try {
      const { data } = await api.get("/membership/subscriptions/me");
      userSubscriptions.value = Array.isArray(data) ? data : data.subscriptions || [];
      return userSubscriptions.value;
    } catch {
      userSubscriptions.value = [];
      return [];
    }
  }

  // Fetches current user details when a token is provided, or clears user state when missing
  async function getUserDetails(token) {
    if (!token) {
      user.token = null;
      user.email = null;
      user.isAdmin = null;
      userSubscriptions.value = [];
      return;
    }

    // Request user profile details from the API and sync store state
    let { data } = await api.get("/users/details");
    user.token = token;
    user.email = data.user.email;
    user.isAdmin = Boolean(data.user.isAdmin);
    await getUserSubscriptions();
  }

  return {
    user,
    userSubscriptions,
    getUserDetails,
    getUserSubscriptions,
  };
});
