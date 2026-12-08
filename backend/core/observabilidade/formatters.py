import json
import logging
from datetime import datetime, timezone

# Atributos que todo LogRecord já possui; o que sobrar veio de `extra=`.
_ATRIBUTOS_PADRAO = set(vars(logging.LogRecord('', 0, '', 0, '', (), None))) | {
    'message',
    'asctime',
}


class JsonFormatter(logging.Formatter):
    """Formata cada registro como uma linha JSON (lida pelo Loki/Grafana)."""

    def format(self, record):
        payload = {
            'timestamp': datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            'level': record.levelname,
            'logger': record.name,
            'message': record.getMessage(),
        }

        for chave, valor in record.__dict__.items():
            if chave in _ATRIBUTOS_PADRAO or chave.startswith('_'):
                continue
            if chave == 'request':
                # O logger django.request envia o objeto HttpRequest; guardamos só o caminho.
                payload.setdefault('path', getattr(valor, 'path', None))
                continue
            payload[chave] = valor

        if record.exc_info:
            payload['exception'] = self.formatException(record.exc_info)

        return json.dumps(payload, ensure_ascii=False, default=str)
