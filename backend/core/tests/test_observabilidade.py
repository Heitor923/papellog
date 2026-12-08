import json
import logging

from django.http import HttpResponse
from unittest import mock

from django.test import RequestFactory, TestCase, override_settings

from core.observabilidade.formatters import JsonFormatter
from core.observabilidade.middleware import RequestLogMiddleware
from core.observabilidade.processos import ProcessosCollector


class JsonFormatterTest(TestCase):
    def test_gera_json_com_campos_extras(self):
        registro = logging.LogRecord('teste', logging.INFO, __file__, 1, 'ola %s', ('mundo',), None)
        registro.status = 200
        registro.duration_ms = 12.5

        dados = json.loads(JsonFormatter().format(registro))

        self.assertEqual(dados['message'], 'ola mundo')
        self.assertEqual(dados['level'], 'INFO')
        self.assertEqual(dados['status'], 200)
        self.assertEqual(dados['duration_ms'], 12.5)
        self.assertIn('timestamp', dados)


class RequestLogMiddlewareTest(TestCase):
    def setUp(self):
        self.factory = RequestFactory()

    def test_registra_status_e_latencia(self):
        middleware = RequestLogMiddleware(lambda request: HttpResponse(status=404))
        request = self.factory.get('/web/produtos/')

        with self.assertLogs('papellog.requests', level='INFO') as logs:
            middleware(request)

        registro = logs.records[0]
        self.assertEqual(registro.levelno, logging.WARNING)
        self.assertEqual(registro.status, 404)
        self.assertEqual(registro.method, 'GET')
        self.assertGreaterEqual(registro.duration_ms, 0)

    def test_erro_500_registrado_como_error(self):
        middleware = RequestLogMiddleware(lambda request: HttpResponse(status=500))

        with self.assertLogs('papellog.requests', level='INFO') as logs:
            middleware(self.factory.get('/vendas'))

        self.assertEqual(logs.records[0].levelno, logging.ERROR)

    def test_ignora_endpoint_de_metricas(self):
        middleware = RequestLogMiddleware(lambda request: HttpResponse())
        logger = logging.getLogger('papellog.requests')

        with self.assertNoLogs(logger, level='INFO'):
            middleware(self.factory.get('/metrics'))


class MetricsEndpointTest(TestCase):
    def test_expoe_metricas_prometheus(self):
        self.client.get('/web/login/')
        resposta = self.client.get('/metrics')

        self.assertEqual(resposta.status_code, 200)
        self.assertIn(b'django_http_requests_total_by_method', resposta.content)

    @override_settings(METRICS_TOKEN='segredo-de-teste')
    def test_exige_token_quando_configurado(self):
        self.assertEqual(self.client.get('/metrics').status_code, 401)

        resposta = self.client.get('/metrics', HTTP_AUTHORIZATION='Bearer segredo-de-teste')
        self.assertEqual(resposta.status_code, 200)


class ProcessosCollectorTest(TestCase):
    def test_mede_memoria_e_cpu_do_conteiner(self):
        metricas = {m.name: m.samples[0].value for m in ProcessosCollector().collect()}

        self.assertGreater(metricas['papellog_container_memory_rss_bytes'], 0)
        self.assertGreaterEqual(metricas['papellog_container_cpu_seconds'], 0)
        self.assertGreaterEqual(metricas['papellog_container_processes'], 1)

    def test_metricas_de_recursos_aparecem_em_metrics(self):
        resposta = self.client.get('/metrics')

        self.assertIn(b'papellog_container_memory_rss_bytes', resposta.content)
        self.assertIn(b'papellog_container_cpu_seconds_total', resposta.content)


class VersaoTest(TestCase):
    def test_expoe_versao_em_execucao(self):
        with mock.patch.dict('os.environ', {'APP_VERSION': 'sha-abc123'}):
            resposta = self.client.get('/metrics')

        self.assertIn(b'papellog_build_info{version="sha-abc123"} 1.0', resposta.content)
