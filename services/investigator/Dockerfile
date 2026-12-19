FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen && useradd -r service && mkdir -p /budget && chown service /budget
COPY agent.py ./
ENV BUDGET_DB=/budget/budget.sqlite
USER service
CMD [".venv/bin/uvicorn","agent:app","--host","0.0.0.0","--port","8751","--no-access-log"]
