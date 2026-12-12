FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8081

COPY package.json ./
COPY src ./src

USER node
EXPOSE 8081

CMD ["node", "src/server.mjs"]
