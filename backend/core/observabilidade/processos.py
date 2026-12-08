"""Consumo de recursos do contêiner medido pela própria aplicação.

Lê /proc (Linux). Dentro do contêiner, /proc só enxerga os processos do
próprio contêiner (Gunicorn master + workers), então a soma representa o
consumo do serviço. Funciona mesmo onde o cAdvisor não identifica os
contêineres (ex.: Docker Desktop no Windows).
"""
import os

from prometheus_client.core import CounterMetricFamily, GaugeMetricFamily


def _ler_processos():
    pagina = os.sysconf('SC_PAGE_SIZE')
    ticks = os.sysconf('SC_CLK_TCK')
    memoria = 0
    cpu = 0.0
    quantidade = 0

    for nome in os.listdir('/proc'):
        if not nome.isdigit():
            continue
        try:
            with open(f'/proc/{nome}/stat', encoding='ascii') as arquivo:
                conteudo = arquivo.read()
        except OSError:
            continue
        # O nome do processo fica entre parênteses e pode conter espaços.
        campos = conteudo.rsplit(')', 1)[1].split()
        cpu += (int(campos[11]) + int(campos[12])) / ticks  # utime + stime
        memoria += int(campos[21]) * pagina  # rss (em páginas)
        quantidade += 1

    return memoria, cpu, quantidade


class ProcessosCollector:
    def collect(self):
        if not os.path.isdir('/proc') or not hasattr(os, 'sysconf'):
            return
        memoria, cpu, quantidade = _ler_processos()
        yield GaugeMetricFamily(
            'papellog_container_memory_rss_bytes',
            'Memoria residente somada dos processos do conteiner da aplicacao.',
            value=memoria,
        )
        yield CounterMetricFamily(
            'papellog_container_cpu_seconds',
            'Tempo de CPU (usuario + sistema) somado dos processos do conteiner.',
            value=cpu,
        )
        yield GaugeMetricFamily(
            'papellog_container_processes',
            'Quantidade de processos em execucao no conteiner da aplicacao.',
            value=quantidade,
        )
