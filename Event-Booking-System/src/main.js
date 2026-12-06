import { createApp, h } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import { createPinia } from "pinia";
import "bootstrap/dist/css/bootstrap.css";
import "bootstrap/dist/js/bootstrap.min.js";
import "bootstrap-icons/font/bootstrap-icons.min.css";
import "./assets/main.css";
import "notyf/notyf.min.css";
import App from "./App.vue";
import HomePage from "./pages/HomePage.vue";
import EventListingsPage from "./pages/EventListingsPage.vue";
import EventDetailsPage from "./pages/EventDetailsPage.vue";
import LoginPage from "./pages/LoginPage.vue";
import RegisterPage from "./pages/RegisterPage.vue";
import LogoutPage from "./pages/LogoutPage.vue";
import ForgotPassword from "./pages/ForgotPassword.vue";
import ResetPassword from "./pages/ResetPassword.vue";
import ErrorPage from "./pages/ErrorPage.vue";
import AboutContactPage from "./pages/AboutContactPage.vue";
import UserProfile from "./pages/UserProfile.vue";
import BookingHistory from "./pages/MyTicket.vue";
import VipPage from "./pages/Vip.vue";
// Admin Side
import AdminEventListing from "./pages/AdminEventListing.vue";
import AdminUserBookings from "./pages/AdminUserBookings.vue";
import AdminSubscriptionsPage from "./pages/AdminSubscriptionsPage.vue";


const routes = [
  { path: "/", name: "home", component: HomePage },
  { path: "/register", name: "Register", component: RegisterPage },
  { path: "/login", name: "Login", component: LoginPage },
  {
    path: "/profile",
    name: "Profile",
    component: UserProfile,
    meta: { fullWidth: true },
  },
  { path: "/MyTickets", name: "Tickets", component: BookingHistory },
  {
    path: "/forgot-password",
    name: "Forgot-Password",
    component: ForgotPassword,
  },
  {
    path: "/reset-password",
    name: "Reset-Password",
    component: ResetPassword,
  },
  { path: "/logout", name: "logout", component: LogoutPage },
  { path: "/events", name: "EventListings", component: EventListingsPage },
  {
    path: "/events/:id",
    name: "EventDetails",
    component: EventDetailsPage,
    props: true,
  },
  { path: "/vip", name: "Vip", component: VipPage },
  { path: "/about", name: "About", component: AboutContactPage },
  { path: "/contact", name: "Contact", component: AboutContactPage },
  {
    path: "/AdminEventList",
    name: "AdminEventListing",
    component: AdminEventListing,
  },
  {
    path: "/AdminUserBookings",
    name: "AdminUserBookings",
    component: AdminUserBookings,
  },
  {
    path: "/AdminSubscriptions",
    name: "AdminSubscriptions",
    component: AdminSubscriptionsPage,
  },
  { path: "/:pathMatch(.*)*", name: "not-found", component: ErrorPage },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (to.name === "About" || to.name === "Contact") {
      return false;
    }
    if (savedPosition) {
      return savedPosition;
    }
    return { top: 0, behavior: "instant" };
  },
});

createApp(App).use(router).use(createPinia()).mount("#app");
