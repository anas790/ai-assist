"""Browser automation helpers placeholder."""

def open_url(url: str):
    return {'status': 'ok', 'action': 'open_url', 'url': url}


def fill_field(selector: str, value: str):
    return {'status': 'ok', 'action': 'fill_field', 'selector': selector, 'value': value}
