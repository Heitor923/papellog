import os

from prometheus_client.core import GaugeMetricFamily


def versao_em_execucao():
    """Versão da imagem em execução (tag gerada pelo CD, ex.: sha-1a2b3c4d5e6f)."""
    return os.environ.get('APP_VERSION', 'local')


class VersaoCollector:
    """Publica `papellog_build_info{version="..."} 1` para o Grafana exibir a versão."""

    def collect(self):
        metrica = GaugeMetricFamily(
            'papellog_build_info',
            'Versao da aplicacao em execucao (valor sempre 1).',
            labels=['version'],
        )
        metrica.add_metric([versao_em_execucao()], 1)
        yield metrica
