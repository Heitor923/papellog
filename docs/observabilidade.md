# PapelLog — Observabilidade e Telemetria

## O que foi instrumentado

| Sinal | Como é coletado | Onde ver |
|---|---|---|
| **Tráfego** (req/s por método e status) | `django-prometheus` em `/metrics` | Grafana → Prometheus |
| **Latência** (p50/p95/p99 total e p95 por view) | Histogramas do `django-prometheus` | Grafana → Prometheus |
| **Taxa de erros** (4xx, 5xx, exceções por tipo) | Contadores do `django-prometheus` | Grafana → Prometheus |
| **Recursos** (CPU e memória da aplicação) | Coletor próprio lendo `/proc` do contêiner (`papellog_container_*`) | Grafana → Prometheus |
| **Recursos** (banco e rede) | cAdvisor | Grafana → Prometheus |
| **Logs** (uma linha JSON por requisição) | `RequestLogMiddleware` + Alloy | Grafana → Loki |

Cada requisição gera um log JSON como:

```json
{"timestamp": "2026-12-08T00:10:00+00:00", "level": "INFO", "logger": "papellog.requests",
 "message": "GET /web/produtos/ 200", "event": "http_request", "method": "GET",
 "path": "/web/produtos/", "view": "web_produtos", "status": 200, "duration_ms": 18.4, "user_id": 1}
```

## Arquitetura

```text
             métricas (/metrics)                      ┌──────────────┐
 ┌────────┐ ◄──────────────────── ┌────────────┐      │   Grafana    │
 │  web   │                       │ Prometheus │ ───► │  :3000       │
 │ Django │ ── logs (stdout) ─┐   └────────────┘      │  dashboard   │
 └────────┘                   │         ▲             │  PapelLog    │
     │                        ▼         │ CPU/memória └──────────────┘
 ┌────────┐            ┌───────┐   ┌──────────┐              ▲
 │   db   │            │ Alloy │   │ cAdvisor │              │
 └────────┘            └───────┘   └──────────┘              │
                           │                                 │
                           ▼                                 │
                       ┌──────┐ ─────────────────────────────┘
                       │ Loki │
                       └──────┘
```

## Como executar

1. Crie o arquivo `.env` na raiz a partir de `.env.example` (`SECRET_KEY`, `DB_PASSWORD` e `GRAFANA_ADMIN_PASSWORD`).
2. Suba tudo:

   ```bash
   docker compose up -d --build
   ```

3. Acesse:
   - Aplicação: http://localhost:8000/web/login/
   - Métricas brutas: http://localhost:8000/metrics
   - Prometheus: http://localhost:9090 (aba *Alerts* mostra os alertas)
   - Grafana: http://localhost:3000 (usuário `admin`, senha do `.env`). O dashboard **PapelLog - Observabilidade** abre como página inicial.

4. Para ver dados no painel, navegue pelo sistema ou gere tráfego:

   ```powershell
   1..200 | ForEach-Object { Invoke-WebRequest http://localhost:8000/web/login/ -UseBasicParsing | Out-Null }
   ```

## Alertas configurados (`observability/prometheus/alertas.yml`)

- `PapelLogFora`: o Prometheus não consegue coletar a aplicação há 1 minuto.
- `TaxaDeErros5xxAlta`: mais de 5% das respostas são 5xx por 5 minutos.
- `LatenciaP95Alta`: latência p95 acima de 1 segundo por 5 minutos.

## Segurança do endpoint `/metrics`

No Docker Compose a aplicação só escuta em `127.0.0.1`. Em ambientes expostos à internet,
defina `METRICS_TOKEN` no Django: `/metrics` passa a exigir `Authorization: Bearer <token>`.
Nesse caso, grave o token em `observability/prometheus/metrics_token` e descomente o bloco
`authorization` em `observability/prometheus/prometheus.yml`.

## Observações

- O Gunicorn roda com vários workers; as métricas são agregadas pelo modo *multiprocess* do
  `prometheus_client` (`PROMETHEUS_MULTIPROC_DIR`, configurado no `Dockerfile` e em
  `backend/gunicorn.conf.py`).
- No Docker Desktop (Windows), o cAdvisor nem sempre consegue identificar os contêineres. Por isso
  a CPU e a memória da aplicação são medidas pela própria aplicação; as séries do banco e de rede,
  que vêm do cAdvisor, podem ficar vazias nesse ambiente.
