import logging
import time

logger = logging.getLogger('papellog.requests')

CAMINHOS_IGNORADOS = ('/metrics', '/static/', '/favicon.ico')


class RequestLogMiddleware:
    """Registra uma linha de log estruturada por requisição, com status e latência."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        inicio = time.perf_counter()
        response = self.get_response(request)
        duracao_ms = round((time.perf_counter() - inicio) * 1000, 2)

        if request.path.startswith(CAMINHOS_IGNORADOS):
            return response

        status = response.status_code
        if status >= 500:
            nivel = logging.ERROR
        elif status >= 400:
            nivel = logging.WARNING
        else:
            nivel = logging.INFO

        usuario = getattr(request, 'user', None)
        resolver = getattr(request, 'resolver_match', None)

        logger.log(
            nivel,
            '%s %s %s',
            request.method,
            request.path,
            status,
            extra={
                'event': 'http_request',
                'method': request.method,
                'path': request.path,
                'view': resolver.view_name if resolver else None,
                'status': status,
                'duration_ms': duracao_ms,
                'user_id': usuario.pk if usuario is not None and usuario.is_authenticated else None,
            },
        )
        return response
