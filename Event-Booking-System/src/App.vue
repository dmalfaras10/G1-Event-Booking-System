<script setup>
import { useRoute } from "vue-router";
import { useGlobalStore } from "./stores/global";
import { onBeforeMount } from "vue";
import Navbar from "./components/Navbar.vue";
import Footer from "./components/Footer.vue";

const { getUserDetails } = useGlobalStore();
onBeforeMount(() => getUserDetails(localStorage.getItem("token")));
const route = useRoute();
</script>

<template>
  <Navbar />
  <div class="main-wrapper">
    <div :class="{ container: !route.meta.fullWidth }">
      <RouterView />
    </div>
  </div>
  <Footer />
</template>
