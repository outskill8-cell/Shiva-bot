FROM node:20-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
ENV NODE_ENV=production
ENV SHIVA_DATA_DIR=/data/shiva
ENV SHIVA_AUTH_DIR=/data/shiva/sessao
CMD ["npm", "start"]
