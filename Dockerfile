FROM oven/bun:canary-alpine

WORKDIR /app

COPY . .

RUN bun install

EXPOSE ${PORT:-3000}

CMD ["bun", "run", "start"]
