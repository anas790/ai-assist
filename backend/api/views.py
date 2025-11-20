import json
import logging
import os

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .models import Message

try:
    from openai import OpenAI
except ImportError:  # pragma: no cover - optional dependency during tests
    OpenAI = None

logger = logging.getLogger(__name__)
_openai_client = None


def _cors(response):
    response['Access-Control-Allow-Origin'] = '*'
    response['Access-Control-Allow-Headers'] = 'Content-Type'
    response['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    return response


def ping(request):
    response = JsonResponse({'status': 'ok'})
    return _cors(response)


def _get_openai_client():
    global _openai_client
    if _openai_client is not None:
        return _openai_client
    api_key = os.environ.get('OPENAI_API_KEY')
    if not api_key or OpenAI is None:
        return None
    _openai_client = OpenAI(api_key=api_key)
    return _openai_client


def _build_conversation():
    history = list(
        Message.objects.order_by('-created_at')[: settings.CHAT_HISTORY_LIMIT]
    )
    history = list(reversed(history))
    messages = [
        {
            'role': 'system',
            'content': (
                'You are a helpful macOS desktop assistant. '
                'Keep responses concise and actionable.'
            ),
        }
    ]
    messages.extend({'role': msg.role, 'content': msg.text} for msg in history)
    return messages


def _call_openai(message_text: str):
    client = _get_openai_client()
    if client is None:
        return None, 'missing_api_key'
    conversation = _build_conversation()
    try:
        completion = client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            messages=conversation,
        )
    except Exception as exc:  # noqa: BLE001
        logger.error('OpenAI chat completion failed: %s', exc, exc_info=True)
        return None, 'api_error'
    choice = completion.choices[0].message
    content = (choice.content or '').strip()
    if not content:
        return None, 'empty_response'
    return content, 'openai'


@csrf_exempt
def chat(request):
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({}))

    if request.method != 'POST':
        response = JsonResponse({'error': 'Method not allowed'}, status=405)
        return _cors(response)

    try:
        payload = json.loads(request.body.decode('utf-8'))
    except json.JSONDecodeError:
        response = JsonResponse({'error': 'Invalid JSON'}, status=400)
        return _cors(response)

    message_text = payload.get('message', '').strip()
    if not message_text:
        response = JsonResponse({'error': 'Message is required'}, status=400)
        return _cors(response)

    Message.objects.create(role=Message.Role.USER, text=message_text)

    reply_text, source = _call_openai(message_text)
    if not reply_text:
        reply_text = f"You said: {message_text}"
        source = 'echo'

    Message.objects.create(role=Message.Role.ASSISTANT, text=reply_text)

    response = JsonResponse(
        {
            'reply': reply_text,
            'source': source,
            'model': settings.OPENAI_MODEL if source == 'openai' else None,
        }
    )
    return _cors(response)
