# PapelLog — Roteiro da demonstração ao vivo

Objetivo: mostrar uma alteração de código percorrendo o pipeline completo até aparecer no dashboard.

```text
Commit → CI (testes) + DevSecOps (SAST/SCA) → Build + Trivy + push GHCR → Homologação → Deploy local → Grafana
```

O último passo roda num **runner self-hosted** do GitHub no PC da apresentação: o CD baixa a imagem
recém-publicada, substitui o contêiner `web` local e marca o deploy no Grafana. O dashboard então
mostra a **nova versão em execução** e uma **linha vertical** no momento do deploy.

---

## 1. Preparação (uma única vez)

### 1.1 Instalar o runner no PC

1. No GitHub: **Settings → Actions → Runners → New self-hosted runner → Windows (x64)**.
2. No PowerShell, **fora da pasta do projeto**, siga os comandos exibidos pelo GitHub:

   ```powershell
   mkdir C:\actions-runner; cd C:\actions-runner
   # comandos de download e extração mostrados na página do GitHub
   .\config.cmd --url https://github.com/Heitor923/papellog --token <TOKEN_DA_PAGINA> --labels papellog-local --name pc-apresentacao
   ```

   Aceite os padrões (Enter) nas demais perguntas. **Não** instale como serviço.

### 1.2 Variáveis do repositório

**Settings → Secrets and variables → Actions → aba Variables → New repository variable:**

| Nome | Valor |
|---|---|
| `DEPLOY_LOCAL_ENABLED` | `true` |
| `PAPELLOG_ENV_FILE` | `C:\Users\heito\papellog-main\.env` |

O `.env` precisa ter `SECRET_KEY`, `DB_PASSWORD` e `GRAFANA_ADMIN_PASSWORD`.

### 1.3 Segurança do runner

O repositório é público e o runner executa comandos no PC. Por isso:

- O job `deploy-local` só roda em **push na `main`**, que somente membros da equipe podem fazer.
- Em **Settings → Actions → General → Approval for running fork pull request workflows**, selecione
  **Require approval for all external contributors**.
- Depois da apresentação, defina `DEPLOY_LOCAL_ENABLED` como `false` e feche o runner (Ctrl+C).

### 1.4 Ensaio

Faça um ensaio completo antes do dia: a primeira execução é mais lenta (cache do build vazio).

---

## 2. Antes de começar (5 minutos antes)

```powershell
cd C:\Users\heito\papellog-main
git checkout main
git pull
docker compose up -d                       # garante que a stack está no ar
```

Abra **três janelas do PowerShell**:

| Janela | Comando | Para quê |
|---|---|---|
| 1 — Runner | `cd C:\actions-runner; .\run.cmd` | Deve mostrar `Listening for Jobs` |
| 2 — Tráfego | `cd C:\Users\heito\papellog-main; powershell -ExecutionPolicy Bypass -File scripts\gerar_trafego.ps1` | Mantém os gráficos vivos |
| 3 — Git | `cd C:\Users\heito\papellog-main` | Onde a alteração será feita |

Abas do navegador:

1. Grafana — http://localhost:3000 (dashboard **PapelLog - Observabilidade**, período *Last 15 minutes*)
2. GitHub Actions — https://github.com/Heitor923/papellog/actions
3. Aplicação — http://localhost:8000/web/login/

---

## 3. Roteiro (~10 minutos)

| Tempo | Quem fala | O que mostrar |
|---|---|---|
| 0:00 | Integrante 1 | Grafana: sinais de ouro, **Versão em execução** atual, logs JSON chegando |
| 1:00 | Integrante 1 | Tela de login da aplicação (antes da alteração) |
| 1:30 | Integrante 2 | Fazer a alteração, commit e push (seção 4) |
| 2:00 | Integrante 2 | Actions: **CI** e **DevSecOps** rodando — explicar Bandit, Semgrep, pip-audit e Trivy |
| 4:00 | Integrante 3 | **CD**: `validar` + `seguranca` (portão) → `publicar` (build, Trivy da imagem, push no GHCR) |
| 6:00 | Integrante 3 | `homologacao` (deploy temporário verificado) → `deploy-local` (janela do runner mostrando o job) |
| 8:00 | Integrante 4 | Grafana: **Versão em execução** mudou, **linha azul** do deploy nos gráficos, pico de reinício, logs da nova versão |
| 9:00 | Integrante 4 | Tela de login com a alteração no ar |
| 9:30 | Todos | Perguntas |

Enquanto o pipeline roda, aproveite para mostrar o README (arquitetura, riscos, post-mortem) e a aba
**Security** do GitHub.

---

## 4. A alteração ao vivo

Uma mudança visível e segura: o subtítulo da tela de login.

Arquivo `backend/core/templates/login.html`, logo abaixo de `<h1>PapelLog</h1>`, adicione:

```html
      <p>Versão apresentada ao vivo</p>
```

Depois:

```powershell
git add backend/core/templates/login.html
git commit -m "feat: subtitulo na tela de login (demo ao vivo)"
git push
```

> O push direto na `main` dispara o CD imediatamente. Se preferir mostrar revisão de código, faça em
> uma branch, abra o PR (CI + DevSecOps rodam no PR) e faça o merge ao vivo — o CD começa após o merge.

### Bônus: o pipeline barrando código inseguro

Para mostrar o portão de segurança, numa **branch separada** crie o arquivo
`backend/core/demo_inseguro.py` (ele não é ligado a nenhuma rota):

```python
import subprocess


def executar(comando):
    return subprocess.call(comando, shell=True)  # risco de injeção de comando
```

Abra o PR: o **Bandit** acusa severidade alta (B602) e o job falha, bloqueando o merge.
Feche o PR sem merge e apague a branch.

---

## 5. Se algo der errado

| Sintoma | Causa provável | Ação |
|---|---|---|
| `deploy-local` não aparece no CD | Variável `DEPLOY_LOCAL_ENABLED` diferente de `true` ou push fora da `main` | Conferir a variável |
| `deploy-local` fica em *Queued* | Runner fechado | Janela 1: `.\run.cmd` |
| Erro `Defina a variavel PAPELLOG_ENV_FILE` | Caminho do `.env` errado | Corrigir a variável no GitHub |
| Falha no pull da imagem | Sem login no GHCR | O job faz login sozinho; conferir permissão de *packages* do workflow |
| Versão não muda no Grafana | Painel no período errado | Ajustar para *Last 15 minutes* e atualizar |
| Pipeline vermelho em segurança | Nova CVE publicada | Mostrar como achado real: é o portão funcionando |

Para voltar à versão de desenvolvimento local depois da apresentação: `docker compose up -d --build`.
