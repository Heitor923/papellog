# PapelLog — Pipeline DevSecOps

## Fluxo

```text
push / PR / semanal
        │
        ▼
┌──────────────────────── devsecops.yml ────────────────────────┐
│ SAST            Bandit · Semgrep (Python/Django/segredos)     │
│                 SonarCloud (opcional, com SONAR_TOKEN)        │
│ Dependências    pip-audit · Trivy fs (CVEs, segredos, IaC)    │
│ Contêiner       build da imagem → Trivy image                 │
└───────────────────────────────────────────────────────────────┘

push na main / tag v*  (cd.yml)
  validar (testes) ──┐
  seguranca ─────────┴─► publicar: build → Trivy da imagem → push GHCR
                                         │
                                         ▼
                         homologacao: deploy → /web/login/ → /metrics
```

## Critérios de bloqueio (quality gates)

| Etapa | Ferramenta | Falha o pipeline quando |
|---|---|---|
| SAST | Bandit | Achado de severidade **alta** (confiança média ou alta) |
| SAST | Semgrep | Achado de severidade **ERROR** |
| SAST | SonarCloud | Quality Gate reprovado (se configurado) |
| Dependências | pip-audit | Qualquer CVE conhecida em `requirements.txt` |
| Dependências/IaC | Trivy fs | Vulnerabilidade **HIGH/CRITICAL** com correção, segredo ou má configuração |
| Contêiner | Trivy image | Vulnerabilidade **HIGH/CRITICAL** com correção na imagem |

Os relatórios completos (inclusive achados que não bloqueiam) são enviados em SARIF para a aba
**Security → Code scanning** do GitHub. O Dependabot (`.github/dependabot.yml`) abre PRs semanais
para dependências Python, imagem base Docker e GitHub Actions.

A imagem só é publicada no GHCR se os testes e todas as etapas de segurança passarem, e o
Trivy roda de novo sobre a imagem exata que será publicada.

## Ativar o SonarCloud (opcional)

1. Importe o repositório em https://sonarcloud.io.
2. Confira `sonar.organization` e `sonar.projectKey` em `sonar-project.properties`.
3. Crie o secret `SONAR_TOKEN` em *Settings → Secrets and variables → Actions*.

## Rodar as verificações localmente

```bash
pip install "bandit[sarif]" pip-audit
bandit -r backend -x backend/core/tests,backend/core/migrations --severity-level high
pip-audit -r backend/requirements.txt
docker build -t papellog:scan .
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed papellog:scan
```
