import { createApp } from 'vue';
import App from './App.vue';
import './assets/styles/tailwind.css';

const app = createApp(App);

app.config.errorHandler = (err) => {
  console.error('Vue error:', err);
};

app.mount('#app');
