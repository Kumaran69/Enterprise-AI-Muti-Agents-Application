FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
ENV FASTEMBED_CACHE_PATH=/srv/models
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt \
 && python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5')"
COPY backend backend
COPY --from=web /web/dist frontend/dist
RUN useradd --create-home app && mkdir -p /srv/data && chown -R app /srv/data /srv/models
USER app
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ.get('PORT','8000')+'/api/ready')"
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000}"]
