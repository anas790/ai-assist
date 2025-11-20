import json
import os
from channels.generic.websocket import AsyncWebsocketConsumer
from openai import AsyncOpenAI
from django.conf import settings
from asgiref.sync import sync_to_async
from .models import Message


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        await self.accept()
        await self.send(text_data=json.dumps({
            'type': 'connection',
            'status': 'connected',
        }))

    async def disconnect(self, close_code):
        pass

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
            message_text = data.get('message', '').strip()

            if not message_text:
                await self.send(text_data=json.dumps({
                    'type': 'error',
                    'error': 'Message is required',
                }))
                return

            # Save user message
            await self._save_message(Message.Role.USER, message_text)

            # Echo user message back
            await self.send(text_data=json.dumps({
                'type': 'user_message',
                'message': message_text,
            }))

            # Check if OpenAI is configured
            api_key = os.environ.get('OPENAI_API_KEY', '').strip()
            if not api_key:
                # Fallback to echo mode
                reply_text = f"You said: {message_text}"
                await self._save_message(Message.Role.ASSISTANT, reply_text)
                await self.send(text_data=json.dumps({
                    'type': 'assistant_message',
                    'message': reply_text,
                    'source': 'echo',
                    'done': True,
                }))
                return

            # Stream from OpenAI
            await self._stream_openai_response(message_text, api_key)

        except json.JSONDecodeError:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'error': 'Invalid JSON',
            }))
        except Exception as e:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'error': str(e),
            }))

    async def _stream_openai_response(self, user_message, api_key):
        """Stream OpenAI response chunk by chunk."""
        try:
            client = AsyncOpenAI(api_key=api_key)

            # Get conversation history
            history = await self._get_conversation_history()

            # Build messages for OpenAI
            messages = [
                {
                    'role': 'system',
                    'content': (
                        'You are a helpful AI assistant integrated into a macOS desktop app. '
                        'You can help with tasks, answer questions, and provide information. '
                        'Be concise and friendly.'
                    ),
                }
            ]
            messages.extend(history)
            messages.append({'role': 'user', 'content': user_message})

            # Start streaming
            await self.send(text_data=json.dumps({
                'type': 'stream_start',
                'source': 'openai',
                'model': settings.OPENAI_MODEL,
            }))

            full_response = ''
            async for chunk in await client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                messages=messages,
                stream=True,
            ):
                if chunk.choices and chunk.choices[0].delta.content:
                    content = chunk.choices[0].delta.content
                    full_response += content
                    await self.send(text_data=json.dumps({
                        'type': 'stream_chunk',
                        'chunk': content,
                    }))

            # Save complete response
            await self._save_message(Message.Role.ASSISTANT, full_response)

            # Signal completion
            await self.send(text_data=json.dumps({
                'type': 'stream_end',
                'full_message': full_response,
            }))

        except Exception as e:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'error': f'OpenAI error: {str(e)}',
            }))

    @sync_to_async
    def _save_message(self, role, text):
        """Save message to database."""
        Message.objects.create(role=role, text=text)

    @sync_to_async
    def _get_conversation_history(self):
        """Get recent conversation history."""
        limit = settings.CHAT_HISTORY_LIMIT
        messages = Message.objects.order_by('-created_at')[:limit]
        history = []
        for msg in reversed(messages):
            history.append({
                'role': msg.role,
                'content': msg.text,
            })
        return history

