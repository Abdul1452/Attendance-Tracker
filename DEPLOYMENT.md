# Container and deployment guide

## Run with Docker Compose

Install Docker Engine with the Compose plugin, then run these commands from the repository root:

```sh
docker compose up --build -d
docker compose ps
```

Open `http://localhost:4173`. To use another host port, set `ATTENDANCE_PORT` (for example, `ATTENDANCE_PORT=8080 docker compose up --build -d`) or put it in a root `.env` file. The container listens on port 4173 internally. Compose reports the service as healthy after the app responds to an HTTP request.

Stop it with `docker compose down`.

## Current demo limits

The app and demo API run in one container. The API is part of `client/vite.config.ts` and keeps accounts, sessions, tokens, and attendance in memory. Restarting or replacing the container clears that data, so Compose intentionally has no database volume. The sample accounts and `Demo123!` password are for local coursework demonstrations only.

No production API or database has been selected yet, so there is no separate API image, storage service, migration job, or production secret to configure. Before deploying real attendance data, select and implement the backend, persist records in a database, move authentication secrets to the host's secret store, and point the client at that API. Then add its service, health check, and persistent database volume to Compose.

## Deploy on a Docker host

On a host that supports Docker Compose, copy or check out the repository, install Docker Engine and its Compose plugin, and run `docker compose up --build -d` from the repository root. Allow inbound traffic only on the chosen host port. For public access, place the service behind the host's HTTPS reverse proxy and configure TLS there. Keep the host port and TLS configuration in the host environment rather than committing deployment credentials.

For a registry-based release, build `client/Dockerfile` with the repository's `client` directory as the build context, tag and push the image to the team's registry, then change the Compose service from `build` to that image tag on the host. Pin releases to an explicit version tag.

## CI

GitHub Actions runs `npm ci`, Oxlint, the TypeScript/Vite production build, and a Docker image build for changes to the client or deployment files. The workflow validates that the image builds; it does not publish an image or deploy to a host.
