# One image for both services; compose.yaml picks the command.
FROM ghcr.io/astral-sh/uv:0.9-python3.12-trixie-slim AS build
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev

FROM python:3.12-slim-trixie
WORKDIR /app
# A new volume mounted at /state takes over the owner, so the memory is writable.
RUN useradd --create-home lumpi && install -d -o lumpi -g lumpi -m 700 /state
COPY --from=build /app/.venv .venv
COPY lumpi lumpi
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER lumpi
CMD ["python", "-m", "lumpi.worker", "start"]
