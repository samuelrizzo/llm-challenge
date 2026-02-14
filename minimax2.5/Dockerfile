FROM oven/bun:1

WORKDIR /app

COPY package.json ./
RUN bun install --frozen-lockfile

COPY prisma ./prisma/
RUN bunx prisma generate

COPY . .

EXPOSE 3000

CMD ["bun", "run", "src/index.ts"]
