<template>
  <div class="h-screen w-full overflow-hidden">
    <transition name="fade-slide">
      <ChatBox />
    </transition>
  </div>
</template>

<script setup>
import ChatBox from './components/ChatBox.vue';
</script>

<style scoped>
:global(body) {
  margin: 0;
}
</style>
