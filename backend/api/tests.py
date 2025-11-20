from django.test import Client, TestCase
from django.urls import reverse


class APITestCase(TestCase):
    def setUp(self):
        self.client = Client()

    def test_ping_endpoint(self):
        response = self.client.get(reverse('ping'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json().get('status'), 'ok')

    def test_chat_echo(self):
        response = self.client.post(
            reverse('chat'),
            data='{\"message\": \"hello\"}',
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn('You said: hello', payload.get('reply'))
        self.assertEqual(payload.get('source'), 'echo')
