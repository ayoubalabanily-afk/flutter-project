
# MISHWAR

MISHWAR is a Libyan ride-hailing platform under development, with an initial launch target in Tripoli and plans to expand across Libya.

The project is designed to support passengers and approved drivers through a unified transportation platform.

## Project Status

The repository currently contains the backend API and its supporting infrastructure.

Mobile application development and the administrative dashboard are separate development workstreams and should not be considered complete based on this repository snapshot.

## Technology Stack

### Backend
- NestJS 10
- TypeScript
- Prisma ORM
- PostgreSQL
- PostGIS
- Redis
- REST API
- Socket.IO
- Transactional Outbox

### Infrastructure
- Docker
- Docker Compose
- PostgreSQL with PostGIS
- Redis

## Repository Structure

```text
.
├── apps/
│   └── backend/
│       ├── prisma/
│       │   ├── migrations/
│       │   └── schema.prisma
│       └── src/
├── docs/
├── infra/
│   └── postgres/
├── .github/
├── docker-compose.yml
├── package.json
├── pnpm-lock.yaml
└── pnpm-workspace.yaml
```

## Prerequisites

Install the following tools before starting development:

- Node.js 20 or later
- pnpm 9.15.9
- Docker
- Docker Compose

## Environment Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

3. Configure the required environment variables in `.env`.

   Use secure local credentials. Never commit `.env` or production secrets.

## Start Infrastructure

Start PostgreSQL and Redis:

```bash
pnpm infra:up
```

Stop the infrastructure:

```bash
pnpm infra:down
```

The Docker Compose configuration includes PostgreSQL with PostGIS, Redis, and the backend service.

## Backend Development

Generate the Prisma client:

```bash
pnpm --filter backend prisma:generate
```

Start the backend in development mode:

```bash
pnpm backend:dev
```

The backend API uses the `/api/v1` global route prefix.

The default backend port configured in Docker Compose is `3000`.

## Testing and Build

Run backend tests:

```bash
pnpm --filter backend test
```

Build the backend:

```bash
pnpm --filter backend build
```

## Database and Migrations

Database schema and migration history are maintained in:

```text
apps/backend/prisma/
```

Review migrations before applying database changes.

Do not modify or remove existing migrations to perform routine cleanup.

## Product Scope

MISHWAR is intended to support these six ride categories:

- ECONOMY
- COMFORT
- FAMILY
- WOMEN
- GOODS
- MOTORCYCLE

The auction feature is planned for a future phase and is not a ride category.

## Development Principles

- Keep the backend as the source of truth for business data.
- Preserve database integrity and migration history.
- Protect passenger and driver data.
- Enforce driver approval before enabling driver operations.
- Keep realtime events consistent with persisted ride state.
- Use the transactional outbox for reliable event processing.
- Do not expose secrets or production credentials in source control.

## Documentation

Project planning and technical documentation are maintained in the `docs/` directory.

---

MISHWAR — Built for mobility in Libya.
