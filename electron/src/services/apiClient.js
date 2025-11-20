import axios from 'axios';

const client = axios.create({
  baseURL: 'http://127.0.0.1:8765/api',
  timeout: 10000,
});

client.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('API error', error);
    return Promise.reject(error);
  },
);

export async function ping() {
  const { data } = await client.get('/ping/');
  return data;
}

export async function sendChat(message) {
  const { data } = await client.post('/chat/', { message });
  return data;
}
