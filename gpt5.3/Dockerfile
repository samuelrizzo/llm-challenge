FROM oven/bun:1.2

WORKDIR /app

COPY package.json bun.lock* ./
RUN bun install

COPY . .

RUN bunx prisma generate

EXPOSE 3000

CMD ["sh", "-c", "bunx prisma db push && bun run src/index.ts"]
