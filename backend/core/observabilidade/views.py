import hmac
import os

from django.conf import settings
from django.http import HttpResponse
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    REGISTRY,
    CollectorRegistry,
    generate_latest,
    multiprocess,
)

from core.observabilidade.processos import ProcessosCollector
from core.observabilidade.versao import VersaoCollector

_registro_processos = CollectorRegistry(auto_describe=True)
_registro_processos.register(ProcessosCollector())
_registro_processos.register(VersaoCollector())


def _registro_aplicacao():
    # Com Gunicorn multi-worker, cada processo grava suas métricas em arquivos
    # e o MultiProcessCollector agrega todos na resposta.
    if os.environ.get('PROMETHEUS_MULTIPROC_DIR'):
        registro = CollectorRegistry()
        multiprocess.MultiProcessCollector(registro)
        return registro
    return REGISTRY


def metrics(request):
    """Expõe as métricas Prometheus.

    Se METRICS_TOKEN estiver definido, exige o header
    `Authorization: Bearer <token>` (use em ambientes expostos à internet).
    """
    token = getattr(settings, 'METRICS_TOKEN', '')
    if token:
        recebido = request.headers.get('Authorization', '')
        if not hmac.compare_digest(recebido.encode(), f'Bearer {token}'.encode()):
            return HttpResponse(status=401)

    conteudo = generate_latest(_registro_aplicacao()) + generate_latest(_registro_processos)
    return HttpResponse(conteudo, content_type=CONTENT_TYPE_LATEST)
