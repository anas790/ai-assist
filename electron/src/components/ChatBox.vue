<template>
  <div
    class="chat-window h-full w-full bg-slate-900/80 backdrop-blur-xl rounded-none shadow-2xl border-l border-white/10 flex flex-col"
  >
    <header class="chat-drag flex items-center justify-between px-5 py-3 border-b border-white/5">
      <div>
        <p class="text-sm font-semibold tracking-wide">AI Assistant</p>
        <p class="text-xs text-slate-400">Listening locally</p>
      </div>
      <div class="flex gap-2">
        <button
          class="px-3 py-1 text-xs font-semibold rounded-full bg-white/10 hover:bg-white/20"
          @click="refreshBackend"
        >
          Restart
        </button>
        <button
          class="px-3 py-1 text-xs font-semibold rounded-full bg-brand hover:bg-brand-dark"
          @click="toggle"
        >
          Hide
        </button>
      </div>
    </header>

    <section ref="messagesPane" class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
      <div
        v-for="message in messages"
        :key="message.id"
        :class="[
          'flex flex-col gap-1 max-w-[90%]',
          message.role === 'user' ? 'ml-auto items-end' : 'mr-auto items-start',
        ]"
      >
        <span class="text-[11px] uppercase tracking-widest text-slate-500">
          {{ getLabel(message) }}
        </span>
        <p
          :class="[
            'px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-lg',
            message.role === 'user'
              ? 'bg-brand text-white rounded-br-md'
              : 'bg-white/10 text-slate-100 rounded-bl-md',
          ]"
        >
          {{ message.text }}
        </p>
      </div>
      <p v-if="error" class="text-xs text-red-400 text-center">{{ error }}</p>
    </section>

    <footer class="px-5 pb-5 pt-2 space-y-2">
      <textarea
        v-model="draft"
        rows="2"
        placeholder="Ask me to summarize, open apps, or run automations..."
        class="w-full resize-none rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand min-h-[80px]"
        @keydown.enter.prevent="send"
      ></textarea>
      <div class="flex items-center justify-between">
        <span class="text-xs text-slate-500">
          {{ loading ? 'Thinking…' : statusMessage }}
        </span>
        <button
          class="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-sm font-semibold shadow-lg hover:bg-brand-dark disabled:opacity-40"
          :disabled="!draft.trim() || loading"
          @click="send"
        >
          Send
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ping } from '../services/apiClient';
import wsClient from '../services/websocketClient';

const messages = ref([
  {
    id: crypto.randomUUID(),
    role: 'assistant',
    text: 'Hey! I am ready to help. Ask me anything or trigger an automation.',
    meta: 'Assistant',
  },
]);
const draft = ref('');
const loading = ref(false);
const error = ref('');
const messagesPane = ref(null);
const backendMode = ref('unknown');
const backendModel = ref('');
const wsConnected = ref(false);
const streamingMessageId = ref(null);
const streamBuffer = ref('');

async function ensureBackendAlive() {
  try {
    await ping();
    error.value = '';
  } catch (err) {
    console.error(err);
    error.value = 'Backend offline — retrying…';
  }
}

function scrollToBottom() {
  nextTick(() => {
    const pane = messagesPane.value;
    if (pane) {
      pane.scrollTop = pane.scrollHeight;
    }
  });
}

function send() {
  if (!draft.value.trim() || loading.value) return;
  const text = draft.value.trim();
  draft.value = '';
  loading.value = true;
  error.value = '';
  streamBuffer.value = '';

  messages.value.push({
    id: crypto.randomUUID(),
    role: 'user',
    text,
  });
  scrollToBottom();

  if (!wsConnected.value) {
    error.value = 'WebSocket not connected. Retrying…';
    loading.value = false;
    return;
  }

  wsClient.send({ message: text });
}

async function refreshBackend() {
  await ensureBackendAlive();
  window.assistantBridge?.restart();
}

function toggle() {
  window.assistantBridge?.toggleWindow();
}

function getLabel(message) {
  if (message.role === 'user') return 'You';
  return message.meta || 'Assistant';
}

const statusMessage = computed(() => {
  if (error.value) {
    return error.value;
  }
  if (!wsConnected.value) {
    return 'Connecting to WebSocket…';
  }
  if (backendMode.value === 'openai') {
    return backendModel.value
      ? `Streaming via OpenAI (${backendModel.value})`
      : 'Streaming via OpenAI';
  }
  if (backendMode.value === 'echo') {
    return 'Echo mode — add OPENAI_API_KEY for streaming AI responses';
  }
  return 'Connected via WebSocket';
});

function handleWebSocketMessage(data) {
  switch (data.type) {
    case 'connection':
      wsConnected.value = true;
      break;

    case 'user_message':
      // User message echo - already added locally
      break;

    case 'stream_start':
      backendMode.value = data.source || 'unknown';
      backendModel.value = data.model || '';
      streamBuffer.value = '';
      streamingMessageId.value = crypto.randomUUID();
      messages.value.push({
        id: streamingMessageId.value,
        role: 'assistant',
        text: '',
        meta: data.source === 'openai' ? 'OpenAI' : 'Assistant',
      });
      scrollToBottom();
      break;

    case 'stream_chunk':
      if (streamingMessageId.value) {
        streamBuffer.value += data.chunk;
        const msg = messages.value.find((m) => m.id === streamingMessageId.value);
        if (msg) {
          msg.text = streamBuffer.value;
          scrollToBottom();
        }
      }
      break;

    case 'stream_end':
      if (streamingMessageId.value) {
        const msg = messages.value.find((m) => m.id === streamingMessageId.value);
        if (msg) {
          msg.text = data.full_message || streamBuffer.value;
        }
      }
      streamingMessageId.value = null;
      streamBuffer.value = '';
      loading.value = false;
      scrollToBottom();
      break;

    case 'assistant_message':
      // Non-streaming response (echo mode)
      backendMode.value = data.source || 'echo';
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        text: data.message,
        meta: 'Assistant',
      });
      loading.value = false;
      scrollToBottom();
      break;

    case 'error':
      error.value = data.error || 'Unknown error';
      loading.value = false;
      break;

    default:
      console.warn('Unknown WebSocket message type:', data.type);
  }
}

function handleConnectionChange({ connected }) {
  wsConnected.value = connected;
  if (!connected) {
    error.value = 'WebSocket disconnected. Reconnecting…';
  } else {
    error.value = '';
  }
}

onMounted(() => {
  ensureBackendAlive();
  setInterval(ensureBackendAlive, 10_000);

  wsClient.connect();
  wsClient.onMessage(handleWebSocketMessage);
  wsClient.onConnection(handleConnectionChange);
});

onBeforeUnmount(() => {
  wsClient.disconnect();
});

watch(messages, scrollToBottom, { deep: true });
</script>

<style scoped>
.chat-window {
  animation: slideIn 0.3s ease;
}

.chat-drag {
  -webkit-app-region: drag;
}

.chat-drag button {
  -webkit-app-region: no-drag;
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateX(60px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
</style>
