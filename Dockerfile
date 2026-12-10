FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Aplica correcoes de seguranca dos pacotes do sistema da imagem base.
# SECURITY_UPDATES_DATE muda todo dia no CI: invalida o cache desta camada e
# garante que correcoes novas (ex.: libc) entrem mesmo com cache do GitHub Actions.
ARG SECURITY_UPDATES_DATE=manual
RUN echo "Atualizacoes de seguranca: ${SECURITY_UPDATES_DATE}" \
    && apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend

# Dependencias primeiro para aproveitar o cache de camadas.
# O pip e removido em seguida: ele nao e usado em execucao e carrega
# bibliotecas embutidas (ex.: setuptools) que o Trivy aponta como vulneraveis.
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt \
    && pip uninstall -y pip

# Copia somente o backend; o .dockerignore exclui segredos locais.
COPY backend/ ./

# Arquivos estaticos para o WhiteNoise. Valores abaixo sao descartaveis
# e utilizados apenas durante a construcao, sem acessar o banco.
RUN SECRET_KEY=chave-temporaria-apenas-para-build \
    DB_NAME=build \
    DB_USER=build \
    DB_PASSWORD=build \
    python manage.py collectstatic --noinput

# Metricas Prometheus compartilhadas entre os workers do Gunicorn.
ENV PROMETHEUS_MULTIPROC_DIR=/tmp/prometheus-multiproc

# Versao gravada pelo CD (ex.: sha-1a2b3c4d5e6f); exibida no Grafana.
ARG APP_VERSION=local
ENV APP_VERSION=${APP_VERSION}

# Executar o servidor sem privilegios de root.
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p "$PROMETHEUS_MULTIPROC_DIR" \
    && chown -R appuser:appuser /app "$PROMETHEUS_MULTIPROC_DIR"
USER appuser

EXPOSE 8000

# Bind, workers e hooks de metricas ficam em backend/gunicorn.conf.py.
CMD ["gunicorn", "papellog.wsgi:application"]
