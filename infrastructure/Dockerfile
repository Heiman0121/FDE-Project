FROM rust:1-bookworm AS rust
WORKDIR /worker
COPY services/recovery/Cargo.* ./
COPY services/recovery/src ./src
RUN cargo build --release --locked

FROM oven/bun:1.3.11 AS bun
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock bunfig.toml ./
COPY packages ./packages
COPY apps/web/package.json ./apps/web/
RUN bun install --frozen-lockfile
COPY apps/web ./apps/web
COPY tsconfig.json ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN bun run next build apps/web

FROM node:24-bookworm-slim AS web
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY --from=rust /worker/target/release/recovery /usr/local/bin/recovery
COPY --from=build --chown=node:node /app/apps/web/.next ./apps/web/.next
COPY --from=build /app/node_modules ./node_modules
COPY apps/web/package.json apps/web/next.config.mjs ./apps/web/
COPY packages ./packages
COPY services/investigator/results.json ./services/investigator/results.json
COPY package.json ./
ENV NORTHBANK_ROOT=/app ENGINE_PATH=/usr/local/bin/recovery NEXT_TELEMETRY_DISABLED=1
USER node
EXPOSE 4317
CMD ["node","node_modules/next/dist/bin/next","start","apps/web","-H","0.0.0.0","-p","4317"]
