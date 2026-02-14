FROM oven/bun:1 AS base
WORKDIR /app

FROM base AS install
COPY package.json bun.lock ./
COPY prisma ./prisma/
RUN bun install --frozen-lockfile
RUN bunx prisma generate

FROM base AS release
COPY --from=install /app/node_modules ./node_modules
COPY --from=install /app/prisma ./prisma
COPY package.json bun.lock tsconfig.json ./
COPY src ./src

EXPOSE 3000
CMD ["sh", "-c", "bunx prisma migrate deploy && bun run src/index.ts"]
