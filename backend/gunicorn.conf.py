"""Configuração do Gunicorn (carregada automaticamente a partir de /app/backend)."""
import os
import shutil

bind = os.getenv('GUNICORN_BIND', '0.0.0.0:8000')
workers = int(os.getenv('GUNICORN_WORKERS', '2'))
# O log de cada requisição é feito em JSON pelo RequestLogMiddleware.
accesslog = None
errorlog = '-'

_MULTIPROC_DIR = os.getenv('PROMETHEUS_MULTIPROC_DIR')


def on_starting(server):
    # Com vários workers, cada processo grava suas métricas neste diretório.
    # Ele precisa começar vazio a cada inicialização.
    if _MULTIPROC_DIR:
        shutil.rmtree(_MULTIPROC_DIR, ignore_errors=True)
        os.makedirs(_MULTIPROC_DIR, exist_ok=True)


def child_exit(server, worker):
    if _MULTIPROC_DIR:
        from prometheus_client import multiprocess

        multiprocess.mark_process_dead(worker.pid)
