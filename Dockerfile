# API container baseline; finalized in T-02 when the API package is scaffolded.
FROM node:22-alpine
WORKDIR /app
COPY . .
CMD ["sh", "-c", "echo 'API Docker build is finalized in T-02' && sleep infinity"]
