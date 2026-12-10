# PapelLog

<p align="center">
  <img src="./img/PapelLog-Photoroom.png" width="200px" alt="Logo do PapelLog">
</p>

<p align="center">
  <img src="https://github.com/Heitor923/papellog/actions/workflows/ci.yml/badge.svg" alt="CI">
  <img src="https://github.com/Heitor923/papellog/actions/workflows/devsecops.yml/badge.svg" alt="DevSecOps">
  <img src="https://github.com/Heitor923/papellog/actions/workflows/cd.yml/badge.svg" alt="CD">
  <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-blue" alt="Licença">
  <img src="https://img.shields.io/badge/python-3.12-3670A0?style=flat-square&logo=python&logoColor=ffdd54" alt="Python">
  <img src="https://img.shields.io/badge/django-5.2_LTS-%23092e20.svg?style=flat-square&logo=django&logoColor=white" alt="Django">
  <img src="https://img.shields.io/badge/PostgreSQL-16-316192?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Grafana-observabilidade-F46800?style=flat-square&logo=grafana&logoColor=white" alt="Grafana">
</p>

## Sumário

1. [Sobre o projeto](#sobre-o-projeto)
2. [Arquitetura da solução](#arquitetura-da-solução)
3. [Pipeline CI/CD e DevSecOps](#pipeline-cicd-e-devsecops)
4. [Observabilidade e telemetria](#observabilidade-e-telemetria)
5. [Execução local](#execução-local)
6. [Testes](#testes)
7. [Análise de riscos](#análise-de-riscos)
8. [Post-mortem: dependências vulneráveis detectadas pelo pipeline](#post-mortem-dependências-vulneráveis-detectadas-pelo-pipeline)
9. [Referência da aplicação (regras, rotas e API)](#referência-da-aplicação)
10. [Estrutura do projeto](#estrutura-do-projeto)

---

## Sobre o projeto

O **PapelLog** é um **Sistema de Gestão Comercial (SGC)** para pequenas papelarias e microempreendedores. Ele controla estoque, clientes e vendas, e usa análise do histórico de vendas para apontar produtos mais vendidos, com baixa saída ou parados, apoiando decisões de reposição.

O projeto foi desenvolvido na disciplina de **Construção de Software** e evoluiu em três entregas:

| Entrega | Conteúdo |
|---|---|
| A1 | Requisitos, arquitetura em camadas, API REST, interface web, testes |
| A2 | Docker, Docker Compose, pipeline de CD com publicação no GHCR, homologação e rollback |
| A3 | Pipeline **DevSecOps**, **observabilidade** (Prometheus, Loki e Grafana) e documentação técnica |

### Funcionalidades

- Autenticação JWT (API) e por sessão (interface web), com perfis **ADMIN** e **FUNCIONARIO**.
- CRUD de clientes, produtos e usuários; produtos ativos e inativos.
- Vendas com múltiplos itens, baixa automática de estoque na finalização e cancelamento com motivo e autorização gerencial.
- Relatórios por período, cliente, usuário e status; dashboard comercial.
- Análise de vendas: mais vendidos, menos vendidos e parados.
- Métricas Prometheus em `/metrics` e logs estruturados em JSON.

---

## Arquitetura da solução

### Visão geral

```mermaid
flowchart LR
    subgraph Dev["Desenvolvimento"]
        DEV[Desenvolvedor] -->|push / PR| GH[GitHub]
    end

    subgraph CICD["GitHub Actions"]
        GH --> CI[CI<br/>testes]
        GH --> SEC[DevSecOps<br/>SAST + SCA + Trivy]
        CI & SEC --> CD[CD<br/>build + scan + push]
    end

    CD -->|imagem aprovada| GHCR[(GHCR<br/>ghcr.io/heitor923/papellog)]
    GHCR --> HML[Homologação<br/>temporária]

    subgraph Runtime["Execução (Docker Compose)"]
        USER[Usuário] -->|HTTP :8000| WEB[web<br/>Django + Gunicorn]
        WEB --> DB[(db<br/>PostgreSQL 16)]
        PROM[Prometheus] -->|coleta /metrics| WEB
        PROM -->|coleta| CADV[cAdvisor]
        ALLOY[Alloy] -->|lê stdout| WEB
        ALLOY --> LOKI[(Loki)]
        GRAF[Grafana :3000] --> PROM
        GRAF --> LOKI
    end

    GHCR -.->|docker pull| WEB
```

### Camadas da aplicação

O backend Django segue uma arquitetura em camadas. Cada camada só conhece a camada abaixo dela:

```text
Views (API REST e Web)  →  Services (regras de negócio)  →  Repositories (acesso a dados)  →  Models  →  PostgreSQL
```

| Camada | Responsabilidade | Local |
|---|---|---|
| Views | Recebem requisições da API (DRF) e da interface web (MVT) | `backend/core/views/` |
| Serializers | Validação e conversão de dados da API | `backend/core/serializers/` |
| Services | Regras de negócio (estoque, cancelamento, permissões) | `backend/core/service/` |
| Repositories | Consultas e persistência | `backend/core/repository/` |
| Models | Entidades do domínio | `backend/core/models/` |
| Observabilidade | Middleware de logs, formatador JSON, `/metrics` e coletor de recursos | `backend/core/observabilidade/` |

Os diagramas de classe, de domínio e o modelo lógico do banco estão em [`Diagrama/`](./Diagrama).

### Componentes em execução

| Serviço | Imagem | Porta local | Função |
|---|---|---|---|
| `web` | `papellog:local` (build do `Dockerfile`) | `127.0.0.1:8000` | Aplicação Django servida pelo Gunicorn (2 workers, usuário não-root) |
| `db` | `postgres:16` | interna | Banco de dados |
| `prometheus` | `prom/prometheus:v2.55.1` | `127.0.0.1:9090` | Coleta de métricas e avaliação de alertas |
| `cadvisor` | `gcr.io/cadvisor/cadvisor:v0.49.1` | interna | Métricas de CPU, memória e rede dos contêineres |
| `loki` | `grafana/loki:3.3.2` | interna | Armazenamento de logs |
| `alloy` | `grafana/alloy:v1.5.1` | interna | Leitura dos logs dos contêineres e envio ao Loki |
| `grafana` | `grafana/grafana:11.4.0` | `127.0.0.1:3000` | Dashboards (provisionados automaticamente) |

Todas as portas são publicadas apenas em `127.0.0.1`, para não ficarem expostas na rede local.

---

## Pipeline CI/CD e DevSecOps

### Diagrama do pipeline

```mermaid
flowchart TD
    A([push / pull request]) --> CI
    A --> DS
    S([agendamento semanal<br/>segunda 06:17]) --> DS

    subgraph CI["CI - ci.yml"]
        C1[Instalar dependências] --> C2[compileall] --> C3[manage.py check + migrate] --> C4[130 testes automatizados]
    end

    subgraph DS["DevSecOps - devsecops.yml"]
        direction LR
        subgraph SAST
            B1[Bandit]
            B2[Semgrep<br/>Python, Django, segredos]
            B3[SonarCloud<br/>opcional]
        end
        subgraph SCA["Dependências e IaC"]
            D1[pip-audit]
            D2[Trivy fs<br/>CVEs, segredos, Dockerfile]
        end
        subgraph CONT["Contêiner"]
            E1[build da imagem] --> E2[Trivy image]
        end
    end

    M([merge na main / tag v*]) --> CD

    subgraph CD["CD - cd.yml"]
        V[validar<br/>testes] --> P
        G[seguranca<br/>reusa devsecops.yml] --> P
        P[publicar<br/>build → Trivy → push GHCR] --> H[homologacao<br/>deploy temporário]
        H --> H1[verifica /web/login/] --> H2[verifica /metrics]
        H2 --> L[deploy-local<br/>runner no PC da equipe]
        L --> L1[pull da imagem e<br/>troca do contêiner web] --> L2[verifica versão<br/>em /metrics] --> L3[marca o deploy<br/>no Grafana]
    end

    L3 -.-> GRAF[(Dashboard<br/>Grafana)]

    DS -. SARIF .-> SECTAB[(Aba Security<br/>do GitHub)]
    DEP[Dependabot<br/>PRs semanais] -.-> A
```

### Etapas de segurança e critérios de bloqueio

| Etapa | Ferramenta | O que analisa | Bloqueia quando |
|---|---|---|---|
| SAST | **Bandit** | Código Python (injeção, criptografia fraca, `eval`, etc.) | Achado de severidade alta |
| SAST | **Semgrep** (`p/python`, `p/django`, `p/secrets`) | Padrões inseguros de Python/Django e segredos no código | Achado de severidade ERROR |
| SAST | **SonarCloud** (opcional) | Qualidade e vulnerabilidades do código | Quality Gate reprovado |
| SCA | **pip-audit** | CVEs nas dependências de `requirements.txt` e `backend/requirements.txt` | Qualquer vulnerabilidade conhecida |
| SCA / IaC | **Trivy fs** | Dependências, segredos e más configurações do `Dockerfile` | HIGH/CRITICAL com correção disponível |
| Contêiner | **Trivy image** | Pacotes do Debian e bibliotecas Python da imagem final | HIGH/CRITICAL com correção disponível |
| Atualização | **Dependabot** | pip, imagem base e GitHub Actions | Abre PRs semanais agrupados, validados pelo pipeline |

Outras medidas aplicadas:

- **Portão de segurança no CD:** a imagem só é publicada no GHCR se os testes e todo o DevSecOps passarem. O Trivy roda de novo sobre a imagem exata que será publicada.
- **Actions fixadas por hash:** o Trivy é referenciado pelo SHA do commit, não por tag (ver post-mortem).
- **Imagem endurecida:** `apt-get upgrade` dos pacotes do sistema, execução como usuário sem privilégios (`uid 10001`) e remoção do `pip` da imagem final.
- **Relatórios em SARIF** enviados para *Security → Code scanning* do GitHub. No Trivy, só entram vulnerabilidades com correção disponível, para a aba mostrar apenas o que é acionável.

Detalhes e comandos para rodar as verificações localmente: [`docs/devsecops.md`](./docs/devsecops.md).

### Deploy no ambiente monitorado

O job `deploy-local` roda num **runner self-hosted** do GitHub instalado no PC da equipe. Depois da
homologação, ele baixa a imagem recém-publicada no GHCR, substitui o contêiner `web` da stack local
(`docker-compose.deploy.yml`), confere em `/metrics` que a nova versão está em execução e cria uma
anotação no Grafana. Assim o dashboard mostra a versão implantada e uma linha marcando o momento de
cada deploy. O job só roda em push na `main` e com a variável `DEPLOY_LOCAL_ENABLED=true`.

### Versionamento e rollback

Pushes na `main` geram imagens `sha-<commit>`; tags `vX.Y.Z` geram imagens versionadas. O procedimento de rollback para uma versão anterior está testado e documentado em [`docs/rollback.md`](./docs/rollback.md).

---

## Observabilidade e telemetria

A aplicação é instrumentada para os **quatro sinais de ouro**: tráfego, erros, latência e saturação (consumo de recursos).

| Sinal | Métrica / fonte | Painel no Grafana |
|---|---|---|
| Tráfego | `django_http_requests_total_by_method_total` | Requisições por segundo por método; respostas por status |
| Erros | `django_http_responses_total_by_status_total`, `django_http_exceptions_total_by_type_total` | Taxa de erros 4xx/5xx; exceções por tipo |
| Latência | `django_http_requests_latency_including_middlewares_seconds` (histograma) | p50/p95/p99; p95 por view |
| Recursos | `papellog_container_memory_rss_bytes`, `papellog_container_cpu_seconds_total`, cAdvisor | CPU, memória e rede por serviço |
| Versão | `papellog_build_info{version}` e anotações de deploy | Versão em execução; linha vertical a cada deploy |
| Logs | Linha JSON por requisição (método, rota, view, status, `duration_ms`, `user_id`) | Logs por nível; busca de logs |

### Como funciona

- **Métricas:** `django-prometheus` mede cada requisição. Como o Gunicorn roda com vários workers, as métricas são agregadas pelo modo *multiprocess* do `prometheus_client` (`PROMETHEUS_MULTIPROC_DIR`). Um coletor próprio lê `/proc` do contêiner e expõe CPU e memória da aplicação, o que funciona mesmo no Docker Desktop para Windows, onde o cAdvisor não identifica os contêineres.
- **Logs:** o `RequestLogMiddleware` grava uma linha JSON por requisição no stdout. O Alloy lê os logs do Docker, extrai o nível e envia ao Loki.
- **Dashboard:** o Grafana é provisionado automaticamente com as fontes de dados e o painel **PapelLog - Observabilidade**, que abre como página inicial.
- **Alertas** (`observability/prometheus/alertas.yml`): aplicação fora do ar por 1 minuto; mais de 5% de respostas 5xx por 5 minutos; latência p95 acima de 1 segundo por 5 minutos.
- **Proteção do `/metrics`:** com a variável `METRICS_TOKEN` definida, o endpoint exige `Authorization: Bearer <token>`.

Exemplo de log:

```json
{"timestamp": "2026-12-08T01:20:00+00:00", "level": "INFO", "logger": "papellog.requests",
 "message": "GET /web/produtos/ 200", "event": "http_request", "method": "GET",
 "path": "/web/produtos/", "view": "web_produtos", "status": 200, "duration_ms": 18.4, "user_id": 1}
```

Mais detalhes: [`docs/observabilidade.md`](./docs/observabilidade.md).

---

## Execução local

### Opção 1: Docker Compose (recomendada)

Sobe a aplicação, o banco e toda a stack de observabilidade.

**Pré-requisitos:** Docker Desktop (no Windows, com WSL 2) e Git.

```bash
git clone https://github.com/Heitor923/papellog.git
cd papellog
```

Crie o arquivo `.env` na raiz a partir de [`.env.example`](./.env.example):

```env
SECRET_KEY=troque-por-uma-chave-secreta-forte
DB_PASSWORD=troque-pela-senha-do-banco
GRAFANA_ADMIN_PASSWORD=troque-pela-senha-do-grafana
```

Suba os serviços (as migrações rodam automaticamente):

```bash
docker compose up -d --build
docker compose ps                                        # os 7 serviços devem estar "running"
docker compose exec web python manage.py createsuperuser # primeiro acesso
```

| Endereço | O que é |
|---|---|
| http://localhost:8000/web/login/ | Interface web |
| http://localhost:8000/admin/ | Painel administrativo |
| http://localhost:8000/metrics | Métricas Prometheus |
| http://localhost:9090 | Prometheus (aba *Alerts*) |
| http://localhost:3000 | Grafana (usuário `admin`, senha do `.env`) |

Para gerar tráfego e ver o dashboard em ação (PowerShell):

```powershell
1..200 | ForEach-Object { Invoke-WebRequest http://localhost:8000/web/login/ -UseBasicParsing | Out-Null }
```

Para desligar: `docker compose down` (adicione `-v` para apagar também os volumes de dados).

### Opção 2: Python local (sem Docker)

Requer Python 3.12 e um PostgreSQL acessível.

```bash
python -m venv venv
venv\Scripts\activate            # Windows
# source venv/bin/activate       # Linux/Mac
pip install -r requirements.txt
cd backend
```

Crie `backend/.env` a partir de [`backend/.env.example`](./backend/.env.example). Para rodar localmente sem HTTPS:

```env
SECRET_KEY=sua_chave_secreta
DEBUG=True
DB_NAME=papellog
DB_USER=postgres
DB_PASSWORD=sua_senha
DB_HOST=localhost
DB_PORT=5432
SECURE_SSL_REDIRECT=False
SESSION_COOKIE_SECURE=False
CSRF_COOKIE_SECURE=False
LOG_FORMAT=text
```

```bash
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

### Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `SECRET_KEY` | — | Chave secreta do Django (obrigatória) |
| `DEBUG` | `False` | Modo de depuração |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,.onrender.com` | Hosts aceitos |
| `DATABASE_URL` | — | URL do PostgreSQL (tem prioridade sobre `DB_*`) |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` | — | Conexão com o PostgreSQL |
| `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` | `not DEBUG` | Segurança de HTTPS e cookies |
| `LOG_LEVEL` | `INFO` | Nível mínimo dos logs |
| `LOG_FORMAT` | `json` | `json` (para o Loki) ou `text` (leitura humana) |
| `METRICS_TOKEN` | vazio | Se definido, protege `/metrics` com token Bearer |
| `GUNICORN_WORKERS` | `2` | Quantidade de workers do Gunicorn |
| `GRAFANA_ADMIN_PASSWORD` | — | Senha do Grafana (Docker Compose) |

---

## Testes

```bash
# Com Docker
docker compose run --rm web python manage.py test

# Sem Docker
cd backend
python manage.py test
```

O projeto tem **130 testes automatizados**, que cobrem serviços, permissões, dashboard, IA, regras de negócio, rotas e a camada de observabilidade (formato dos logs, middleware, `/metrics` e coletor de recursos). Eles rodam em todo push no workflow de CI.

---

## Análise de riscos

Probabilidade (P) e impacto (I) avaliados como **Baixo / Médio / Alto**.

| # | Risco | P | I | Mitigação implementada | Risco residual |
|---|---|---|---|---|---|
| R1 | Vulnerabilidade conhecida em dependência Python | Alto | Alto | pip-audit e Trivy bloqueiam o pipeline; Dependabot semanal; execução agendada do DevSecOps | Vulnerabilidades ainda sem correção (*unfixed*) não bloqueiam nem geram alerta; passam a aparecer quando a correção é publicada (scan semanal) |
| R2 | Vulnerabilidade na imagem base (Debian/Python) | Médio | Alto | `apt-get upgrade` no build; Trivy na imagem antes do push; pip removido; Dependabot para a imagem base | Nova CVE entre um build e outro |
| R3 | Segredo commitado (senha, `SECRET_KEY`) | Médio | Alto | `.env` no `.gitignore` e `.dockerignore`; Trivy e Semgrep procuram segredos; secrets do GitHub no CD | Segredo já presente no histórico do Git precisaria ser revogado |
| R4 | Falha de autenticação ou permissão | Baixo | Alto | JWT com PyJWT atualizado; perfis ADMIN/FUNCIONARIO; testes de permissão; Bandit e Semgrep | — |
| R5 | Deploy de versão defeituosa | Médio | Médio | Testes e segurança como portão; homologação com verificação de `/web/login/` e `/metrics`; rollback por tag semântica testado | Rollback manual |
| R6 | Ação de terceiros do GitHub alterada ou removida (cadeia de suprimentos) | Médio | Médio | Trivy fixado por hash de commit; Dependabot para GitHub Actions | Outras actions ainda referenciadas por tag de versão principal |
| R7 | Lentidão ou queda sem que ninguém perceba | Médio | Médio | Dashboard dos sinais de ouro; alertas de indisponibilidade, taxa de 5xx e latência p95 | Alertas não notificam por e-mail/chat (sem Alertmanager) |
| R8 | Exposição do endpoint `/metrics` | Baixo | Baixo | Portas ligadas só a `127.0.0.1`; `METRICS_TOKEN` opcional | Em produção, o token precisa ser configurado |
| R9 | Dados pessoais em logs | Baixo | Médio | Logs registram só rota, status, latência e `user_id`; sem query string, corpo ou dados de cliente | — |
| R10 | Perda de dados do banco | Baixo | Alto | Volume persistente do Docker | Sem rotina de backup automatizada (ação pendente) |

---

## Post-mortem: dependências vulneráveis detectadas pelo pipeline

> Formato *blameless*: o objetivo é entender o processo e evitar repetição, não apontar culpados.

| | |
|---|---|
| **Data** | 07/12/2026 |
| **Duração** | cerca de 1h20 (22:33 às 23:50, horário de Brasília) |
| **Severidade** | Alta (uma vulnerabilidade CRITICAL de desvio de autenticação) |
| **Impacto** | Nenhum incidente em produção. As imagens já publicadas `v1.0.0` e `v1.0.1` continham as versões vulneráveis |
| **Detecção** | Automática, na primeira execução do pipeline DevSecOps (PR #10) |

### Resumo

Ao introduzir o pipeline DevSecOps, a primeira execução bloqueou o PR em três jobs. A investigação revelou dois problemas distintos: uma falha do próprio pipeline (a referência da action do Trivy deixou de existir) e vulnerabilidades reais nas dependências, entre elas uma **CRITICAL no PyJWT**, a biblioteca que valida os tokens de login da API.

### Linha do tempo

| Horário (aprox.) | Evento |
|---|---|
| 22:33 | Primeira execução do DevSecOps no PR #10: falham `pip-audit`, `Trivy fs` e `Trivy image` |
| 22:35 | Os jobs do Trivy falham em 2 a 4 segundos, sem chegar a analisar nada. A tag `0.28.0` não existe mais em `aquasecurity/trivy-action`: o projeto passou a publicar apenas tags com prefixo `v` |
| 22:38 | Trivy fixado pelo hash do commit da `v0.36.0`. `pip-audit` aponta o **Django 4.2.13**, cuja série 4.2 está sem suporte de segurança desde abril de 2026. Migração para o **Django 5.2.20 LTS**, com DRF, SimpleJWT, Gunicorn, WhiteNoise e django-prometheus atualizados; `STATICFILES_STORAGE` substituído por `STORAGES` |
| 22:39 | Suíte local: 129 testes passam no Django 5.2 |
| 22:41 | Nova execução: `pip-audit` e os dois Trivy ainda falham, agora analisando de fato |
| 22:51 | Scans reproduzidos localmente. Achados: **PyJWT 2.12.1** (CVE-2026-102268 CRITICAL, desvio de autenticação; mais 4 HIGH), **sqlparse 0.5.5** (3 HIGH, negação de serviço) no `requirements.txt` da raiz; **setuptools 70.3.0** (CVE-2025-47273, HIGH) na imagem |
| 22:55 | O setuptools não estava instalado: era a cópia embutida no pip, identificada pelo SBOM do próprio pip |
| 22:58 | Correções: PyJWT 2.15.1, sqlparse 0.6.1 e remoção do pip da imagem final. Scans locais limpos |
| 23:00 | Pipeline verde (DevSecOps #4 e CI #31). Merge do PR #10 |
| 23:13 | Dependabot abre PRs de atualização. O PR para o Django 6.1.4 é barrado pelo CI (mudança incompatível) |
| 23:50 | Dependabot configurado para manter o Django 5.2 LTS e agrupar atualizações menores |

### Causa raiz

1. **Não havia verificação de vulnerabilidades** antes da A3: as versões foram fixadas na A1 e nunca reavaliadas.
2. **Dois arquivos de dependências divergentes:** o `requirements.txt` da raiz (usado no CI) fixava versões antigas de dependências indiretas, como PyJWT e sqlparse, enquanto o `backend/requirements.txt` (usado na imagem) as deixava livres.
3. **Action referenciada por tag mutável:** tags podem ser removidas ou reapontadas pelo mantenedor, o que quebrou o pipeline e também representa risco de cadeia de suprimentos.
4. **Ferramentas desnecessárias na imagem de produção:** o pip trazia bibliotecas embutidas sinalizadas pelos scanners.

### O que funcionou

- O portão de segurança bloqueou o merge antes de qualquer publicação de imagem vulnerável nova.
- A reprodução local dos scans (`pip-audit` e Trivy via Docker) deu a lista exata de pacotes e versões corrigidas.
- A suíte de 129 testes deu confiança para migrar o Django de versão principal no mesmo dia.
- O pipeline também barrou o PR automático do Django 6.1.4, que quebraria o sistema.

### Ações

| Ação | Status |
|---|---|
| Migrar para Django 5.2 LTS e atualizar dependências vulneráveis | Concluída |
| Fixar actions de terceiros críticas por hash de commit | Concluída (Trivy) |
| Remover o pip da imagem final | Concluída |
| Dependabot com grupos e bloqueio de versões principais do Django | Concluída |
| DevSecOps agendado semanalmente, para pegar CVEs novas sem mudança de código | Concluída |
| Publicar nova versão (`v1.1.0`) e atualizar a versão padrão de `docker-compose.rollback.yml`, para não fazer rollback para imagens vulneráveis | Pendente |
| Unificar os dois `requirements.txt` | Pendente |
| Fixar as demais GitHub Actions por hash | Pendente |
| Configurar notificação dos alertas (Alertmanager) e rotina de backup do banco | Pendente |

### Lições aprendidas

- Fixar versões sem um processo de atualização apenas congela vulnerabilidades: o Dependabot e o agendamento semanal resolvem isso.
- A primeira execução de um scanner num projeto existente sempre encontra algo; vale reservar tempo para ela.
- Um job que falha em poucos segundos indica erro de configuração do pipeline, não um achado de segurança.

Um segundo exercício, a simulação de falha de deploy e rollback da A2, está documentado em [`docs/rollback.md`](./docs/rollback.md).

---

## Referência da aplicação

### Regras de negócio

- Apenas usuários autenticados acessam as funcionalidades protegidas.
- Existem dois perfis principais: **ADMIN** e **FUNCIONARIO**.
- Apenas **ADMIN** pode criar, editar e excluir produtos pela API.
- **FUNCIONARIO** pode visualizar produtos e realizar operações permitidas.
- Apenas **ADMIN** pode excluir clientes.
- Não é permitido registrar venda com quantidade zero ou negativa.
- Não é permitido vender produto inativo.
- Produto duplicado na mesma venda é rejeitado.
- O estoque é reduzido somente ao finalizar a venda.
- Venda cancelada exige motivo.
- Funcionário precisa de autorização gerencial para cancelar venda.
- Vendas pendentes e canceladas não entram nos indicadores de vendas reais.
- Dashboard e análises de IA consideram apenas vendas finalizadas para rankings e métricas de venda real.

### Perfis de acesso

| Perfil | Permissões |
|---|---|
| **ADMIN** | Controle completo de clientes, produtos, usuários, vendas, relatórios e análises |
| **FUNCIONARIO** | Cadastro de clientes, registro de vendas, visualização de produtos, relatórios e análises permitidas |

Clientes não possuem login no sistema.

---

### Autenticação

O sistema possui dois tipos de autenticação:

| Ambiente | Tipo de autenticação |
|---|---|
| Interface Web | Sessão do Django |
| API REST | JWT |

#### Rotas de autenticação

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/auth/login` | Gera token JWT |
| `POST` | `/auth/refresh` | Renova token JWT |
| `GET/POST` | `/web/login/` | Login da interface web |
| `GET` | `/web/logout/` | Logout da interface web |

Para usar a API, envie o token no header:

```http
Authorization: Bearer <token>
```

---

### Observação sobre as rotas

A interface web utiliza barra final:

```text
/web/login/
/web/dashboard/
```

A API REST não utiliza barra final:

```text
/clientes
/produtos
/vendas
```

---

### Rotas da Interface Web

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET/POST` | `/web/login/` | Login da interface web | Público |
| `GET` | `/web/logout/` | Logout da interface web | Usuário logado recomendado |
| `GET` | `/web/menu/` | Redireciona para o menu conforme perfil | Login |
| `GET` | `/web/menu/admin/` | Menu administrativo | ADMIN |
| `GET` | `/web/menu/funcionario/` | Menu de funcionário | Login |
| `GET` | `/web/dashboard/` | Dashboard operacional | ADMIN ou FUNCIONARIO |
| `GET` | `/web/clientes/` | Lista clientes | ADMIN ou FUNCIONARIO |
| `POST` | `/web/clientes/` | Cadastra cliente | ADMIN ou FUNCIONARIO |
| `GET/POST` | `/web/clientes/<id>/editar/` | Edita cliente | ADMIN ou FUNCIONARIO |
| `POST` | `/web/clientes/<id>/excluir/` | Exclui cliente | ADMIN |
| `GET` | `/web/produtos/` | Lista produtos | ADMIN ou FUNCIONARIO |
| `POST` | `/web/produtos/` | Cadastra produto | ADMIN |
| `GET/POST` | `/web/produtos/<id>/editar/` | Edita produto | ADMIN |
| `POST` | `/web/produtos/<id>/excluir/` | Exclui produto | ADMIN |
| `GET` | `/web/vendas/` | Lista vendas | ADMIN ou FUNCIONARIO |
| `POST` | `/web/vendas/` | Registra venda | ADMIN ou FUNCIONARIO |
| `POST` | `/web/vendas/<id>/finalizar/` | Finaliza venda e baixa estoque | ADMIN ou FUNCIONARIO |
| `POST` | `/web/vendas/<id>/cancelar/` | Cancela venda | ADMIN ou FUNCIONARIO com autorização gerencial |
| `GET` | `/web/relatorios/` | Relatórios avançados | ADMIN ou FUNCIONARIO |
| `GET` | `/web/ia/` | Análise de vendas | ADMIN ou FUNCIONARIO |
| `GET/POST` | `/web/usuarios/` | Lista e cria usuários | ADMIN |
| `GET/POST` | `/web/usuarios/<id>/editar/` | Edita usuário | ADMIN |
| `GET/POST` | `/web/usuarios/<id>/senha/` | Redefine senha do usuário | ADMIN |

---

### Rotas da API REST

A API utiliza autenticação JWT por padrão.

#### Clientes

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/clientes` | Lista clientes | ADMIN ou FUNCIONARIO |
| `POST` | `/clientes` | Cria cliente | ADMIN ou FUNCIONARIO |
| `GET` | `/clientes/<id>` | Detalha cliente | ADMIN ou FUNCIONARIO |
| `PUT` | `/clientes/<id>` | Atualiza cliente | ADMIN ou FUNCIONARIO |
| `DELETE` | `/clientes/<id>` | Exclui cliente | ADMIN |

#### Produtos

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/produtos` | Lista produtos | ADMIN ou FUNCIONARIO |
| `POST` | `/produtos` | Cria produto | ADMIN |
| `GET` | `/produtos/<id>` | Detalha produto | ADMIN ou FUNCIONARIO |
| `PUT` | `/produtos/<id>` | Atualiza produto | ADMIN |
| `DELETE` | `/produtos/<id>` | Exclui produto | ADMIN |

#### Vendas

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/vendas` | Lista vendas | ADMIN ou FUNCIONARIO |
| `POST` | `/vendas` | Cria venda pendente | ADMIN ou FUNCIONARIO |
| `GET` | `/vendas/<id>` | Detalha venda | ADMIN ou FUNCIONARIO |
| `POST` | `/vendas/<id>/finalizar` | Finaliza venda e baixa estoque | ADMIN ou FUNCIONARIO |
| `POST` | `/vendas/<id>/cancelar` | Cancela venda | ADMIN ou FUNCIONARIO com autorização gerencial |

#### Relatórios

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/relatorios/vendas/periodo?inicio=YYYY-MM-DD&fim=YYYY-MM-DD` | Lista vendas por período | ADMIN ou FUNCIONARIO |
| `GET` | `/relatorios/vendas/cliente/<cliente_id>` | Lista vendas por cliente | ADMIN ou FUNCIONARIO |

#### IA e Análises

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/ia/mais-vendidos` | Ranking de produtos mais vendidos | ADMIN ou FUNCIONARIO |
| `GET` | `/ia/menos-vendidos` | Ranking de produtos menos vendidos | ADMIN ou FUNCIONARIO |
| `GET` | `/ia/produtos-parados` | Produtos sem venda finalizada | ADMIN ou FUNCIONARIO |

---

### Painel Administrativo

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| `GET` | `/admin/` | Painel administrativo do Django | Staff/Superuser |

---

### Relatórios, Dashboard e IA

| Rota | Tipo | Descrição |
|---|---|---|
| `/web/dashboard/` | Web | Exibe vendas do dia, total do mês, estoque baixo, rankings, previsão e reposição |
| `/web/relatorios/` | Web | Relatório avançado com filtros por data, cliente, usuário e status |
| `/web/ia/` | Web | Exibe produtos mais vendidos, menos vendidos e parados |
| `/relatorios/vendas/periodo` | API | Retorna vendas por período |
| `/relatorios/vendas/cliente/<cliente_id>` | API | Retorna vendas por cliente |
| `/ia/mais-vendidos` | API | Retorna ranking de produtos mais vendidos |
| `/ia/menos-vendidos` | API | Retorna ranking de produtos menos vendidos |
| `/ia/produtos-parados` | API | Retorna produtos sem venda finalizada |

As rotas de IA e os rankings do dashboard consideram apenas vendas com status **FINALIZADA**.

---

## Estrutura do projeto

```text
papellog/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml              # Testes automatizados
│   │   ├── devsecops.yml       # SAST, SCA e scan de contêiner
│   │   └── cd.yml              # Build, scan, publicação no GHCR e homologação
│   └── dependabot.yml
├── scripts/
│   └── gerar_trafego.ps1       # Tráfego contínuo para a demonstração
├── backend/
│   ├── core/
│   │   ├── models/  repository/  service/  serializers/  views/
│   │   ├── observabilidade/    # Logs JSON, middleware, /metrics, coletor de recursos
│   │   ├── templates/
│   │   └── tests/
│   ├── papellog/               # settings, urls, wsgi
│   ├── gunicorn.conf.py
│   └── requirements.txt        # Dependências da imagem
├── observability/
│   ├── prometheus/             # Coleta e alertas
│   ├── alloy/                  # Envio de logs ao Loki
│   └── grafana/                # Fontes de dados e dashboard provisionados
├── docs/                       # devsecops.md, observabilidade.md, rollback.md
├── Diagrama/                   # Classes, domínio e banco
├── Dockerfile
├── docker-compose.yml          # Aplicação + stack de observabilidade
├── docker-compose.deploy.yml   # Override usado pelo deploy local (imagem do GHCR)
├── docker-compose.rollback.yml
├── sonar-project.properties
├── requirements.txt            # Dependências do CI
└── README.md
```

---

## Roadmap

- [x] Requisitos, arquitetura e CRUDs (A1)
- [x] API REST com JWT, interface web, dashboard e análise de vendas (A1)
- [x] Testes automatizados (A1)
- [x] Docker, Docker Compose, CD com GHCR, homologação e rollback (A2)
- [x] Pipeline DevSecOps com SAST, SCA e scan de contêiner (A3)
- [x] Observabilidade com Prometheus, Loki e Grafana (A3)
- [x] Documentação técnica, análise de riscos e post-mortem (A3)
- [ ] Notificação de alertas e backup automatizado do banco

---

## Como contribuir

Pull requests são bem-vindos. Todo PR passa pelo CI e pelo pipeline DevSecOps antes do merge. Para mudanças maiores, abra uma **issue** primeiro.

## Autor

**Heitor Costa Silva**, projeto da disciplina de **Construção de Software**.

## Licença

Este projeto está sob a licença [MIT](https://choosealicense.com/licenses/mit/).
