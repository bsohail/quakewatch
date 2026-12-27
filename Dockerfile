FROM node:22-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.24-alpine AS server
WORKDIR /src
COPY go.mod *.go ./
COPY --from=web /web/dist ./web/dist
RUN CGO_ENABLED=0 go build -o /quakewatch .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=server /quakewatch /quakewatch
EXPOSE 8080
ENTRYPOINT ["/quakewatch"]
