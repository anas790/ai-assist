"""Keyboard automation utilities placeholder."""

def type_text(text: str):
    return {'status': 'ok', 'action': 'type_text', 'text': text}


def hotkey(*keys: str):
    return {'status': 'ok', 'action': 'hotkey', 'keys': keys}
