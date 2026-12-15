# Rollcall — Attendance Tracker

Rollcall is a responsive attendance app for instructors and students. A teacher opens a class check-in and shows a QR code that changes regularly. Students scan it on their phones, or type the six-digit code printed under it, and their arrival appears on the teacher's roster.

This README is organised by the project requirements (sections A–F). Each section describes what the application does today and what is still needed.

> **Status (December 2026):** the client, the demo API, the container setup and an end-to-end test all work. The demo API is a single module inside `client/vite.config.ts`. It is not yet split into Clean Architecture layers, and it has no Swagger documentation, unit tests or integration tests. See [Requirements overview](#requirements-overview) and [Remaining work](#remaining-work).

## Contents

- [Run the app](#run-the-app)
- [Requirements overview](#requirements-overview)
- [A. Clean Architecture](#a-clean-architecture)
- [B. Architecture quality and design principles](#b-architecture-quality-and-design-principles)
- [C. Domain-based design and code quality](#c-domain-based-design-and-code-quality)
- [D. Interfaces and integrations](#d-interfaces-and-integrations)
- [E. Documentation and trade-off analysis](#e-documentation-and-trade-off-analysis)
- [F. Testing and QA](#f-testing-and-qa)
- [Remaining work](#remaining-work)

---

## Run the app

### Prerequisites

- **Node.js 22 or newer** and npm, for local development and tests.
- **Docker Engine with the Compose plugin**, only if you want to run the container.

All commands below start from the **repository root** (the folder that contains `client/`, `compose.yaml` and this README). Clone the repository first if needed:

```bash
git clone <repository-url>
cd Attendance-Tracker-
```

### Option 1: Run locally (development)

From the repository root:

```bash
cd client
npm install
npm run dev
```

Open the address Vite prints (normally `http://localhost:5173`). This one command starts the PWA and the demo API together. You don't need a .NET SDK, a database or Docker. Stop it with `Ctrl+C`.

### Option 2: Run with Docker

Run this from the repository root, **not** from `client/`, because `compose.yaml` is in the root:

```bash
docker compose up --build
```

Open `http://localhost:4173`. Stop it with `Ctrl+C`, or with `docker compose down` if you started it with `-d`. [DEPLOYMENT.md](DEPLOYMENT.md) covers changing the port, health checks and the current limits.

### Run the tests and checks

Run these from the `client/` folder (`cd client` from the repository root), after `npm install`:

| What | Command | Notes |
|---|---|---|
| End-to-end test | `npm run test:e2e` | Run `npx playwright install chromium` once first. The script starts its own dev server on port 5173. Stop any running `npm run dev` first, otherwise the test runs against that server and its leftover data. |
| Lint | `npm run lint` | Oxlint |
| Type-check and production build | `npm run build` | Runs `tsc -b`, then `vite build`, and writes the output to `client/dist/` |
| Preview the production build | `npm run preview` | Serves `client/dist/` with the demo API at `http://localhost:4173` |

The end-to-end test is described under [F. Testing and QA](#f-testing-and-qa).

### Use the app

**Demo flow:** on the sign-in page, use the teacher or student demo button (the password is `Demo123!`). Sign in as the teacher in one browser and start attendance. Then sign in as Alex in a second browser or a private window, and scan the QR code or type the six-digit code. The teacher's roster refreshes within a few seconds.

Camera check-in uses the browser's `BarcodeDetector` API. It needs camera permission and a secure context (localhost counts). The six-digit code works everywhere.

| Part | Technology |
|---|---|
| Client | React 19, TypeScript, Vite, installable PWA (manifest and service worker) |
| Demo API | Node middleware registered as a Vite plugin in `client/vite.config.ts`, with in-memory data |
| E2E tests | Playwright |
| Lint / build | Oxlint, `tsc -b`, Vite build |
| Delivery | Multi-stage Dockerfile, Docker Compose, GitHub Actions CI |

The design reference is the [Attendance Tracker Prototype in Figma](https://www.figma.com/make/PorOMg0hT9GjNiXGa06Z98/Attendance-Tracker-Prototype?t=HyRmVDl3OcgbmsN9-0).

---

## Requirements overview

✅ = in place, 🟡 = partly in place, ❌ = not started.

| | Criterion | Points | Status |
|---|---|---|---|
| **A** | Architecture follows the dependency rule | 2 | ❌ |
| | Project structure reflects Clean Architecture | 2 | ❌ |
| | Application layer: use cases, services, validation, result types | 2 | ❌ |
| | Interface adapters convert data, no business logic | 1 | ❌ |
| | Frameworks and drivers isolated from business rules | 1 | ❌ |
| **B** | At least two SOLID principles applied | 2 | ❌ |
| | Dependency injection used to decouple components | 1 | ❌ |
| | Maintainability and future extension | 3 | 🟡 |
| | Static typing applied consistently | 2 | 🟡 |
| **C** | Names follow domain terminology | 1 | ✅ |
| | Domain layer with entities and values | 1 | ❌ |
| **D** | RESTful API best practices | 2 | 🟡 |
| | Interactive Swagger/OpenAPI documentation | 2 | ❌ |
| **E** | Layer component diagram plus two other diagrams | 3 | 🟡 |
| | Main architectural decisions documented and justified | 3 | ✅ |
| | Alternatives and trade-offs discussed | 1 | ✅ |
| | Benefits and drawbacks of Clean Architecture evaluated | 2 | ✅ |
| **F** | Unit and integration tests | 1 | 🟡 |
| | Testing follows Clean Architecture principles | 2 | ❌ |
| | **Total** | **33** | |

---

## A. Clean Architecture

### Current structure

All server behaviour lives in one function, `demoApi()`, in `client/vite.config.ts`. That function handles routing, authentication, validation, business rules and in-memory storage together, so there are no separate layers yet and the dependency rule does not apply.

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA"]
    UI["App.tsx<br/>sign-in, teacher dashboard,<br/>student check-in, QR scanner"]
    SW["sw.js<br/>service worker"]
  end
  subgraph Node["Node process (Vite dev or preview server)"]
    Static["Static assets"]
    API["demoApi() plugin<br/>routing + auth + rules + storage"]
    Mem[("In-memory<br/>tokens, sessions, entries")]
  end
  UI -- "fetch /api/* (Bearer token)" --> API
  UI -- "HTML, JS, CSS" --> Static
  API --> Mem
```

### Target layers

Dependencies point inward only. The domain depends on nothing. The application layer depends only on the domain. Adapters and infrastructure depend on the application layer's ports (interfaces).

```mermaid
flowchart TB
  subgraph FD["Frameworks & Drivers"]
    HTTP["HTTP server + Swagger UI"]
    DB[("Database")]
    Clock["System clock / crypto RNG"]
  end
  subgraph IA["Interface Adapters"]
    Ctrl["Controllers<br/>SessionsController, AttendanceController, AuthController"]
    DTO["Request/response DTOs + mappers"]
    Repo["Repository implementations<br/>SessionRepository, StudentRepository"]
  end
  subgraph APP["Application"]
    UC["Use cases<br/>StartSession, RefreshCode, CloseSession,<br/>CheckIn, GetRoster, GetMyAttendance"]
    Ports["Ports (interfaces)<br/>ISessionRepository, IStudentRepository,<br/>IClock, ICodeGenerator, ITokenService"]
    Result["Result&lt;T, Error&gt; + validation"]
  end
  subgraph DOM["Domain"]
    Ent["Entities<br/>ClassSession, Student, AttendanceRecord"]
    VO["Value objects<br/>CheckInCode, AttendanceStatus, SessionId"]
  end
  HTTP --> Ctrl
  Ctrl --> DTO
  Ctrl --> UC
  UC --> Ports
  UC --> Ent
  Repo -. implements .-> Ports
  Repo --> DB
  Clock -. implements .-> Ports
  Ent --> VO
```

| Layer | Responsibility | Must not depend on |
|---|---|---|
| **Domain** | Entities, value objects, domain errors and the attendance rules | Anything else |
| **Application** | Use cases, application services, input validation, `Result<T, Error>` error handling, port interfaces | Adapters, frameworks, database |
| **Interface adapters** | Controllers that turn HTTP requests into use-case input and results into HTTP responses; DTO mappers; repository implementations | Frameworks beyond what they adapt; no business rules |
| **Frameworks & drivers** | Web server bootstrap, database client, DI container, OpenAPI/Swagger setup, clock and random number source | — (outermost layer) |

### Target project structure

```text
server/
  src/
    domain/            entities, value objects, domain errors (no imports from other layers)
    application/       use cases, ports, Result type, input validation
    adapters/          HTTP controllers, DTOs and mappers, repository implementations
    infrastructure/    web framework bootstrap, DB client, DI container, OpenAPI setup
  tests/
    unit/              domain + use cases with in-memory fakes for ports
    integration/       HTTP + real repositories against a test database
client/                React PWA (talks to the server only over HTTP)
```

### Moving today's code into the layers

| Code in `vite.config.ts` today | Destination |
|---|---|
| `DemoSession`, `Entry`, `DemoUser` types | `domain/` entities with behaviour such as `session.checkIn(student, code, now)` and `session.refreshCode()` |
| `code`, `status: 'Present'`, `codeExpiresAt` | `CheckInCode` value object (six digits, expiry) and an `AttendanceStatus` enum |
| Expired-code and duplicate check-in checks | `CheckIn` use case returning `Result<AttendanceRecord, CheckInError>` |
| `teacherOnly()` and the role checks | Authorisation policy at the adapter boundary |
| `sessions[]`, `tokens` Map | Repository implementations behind ports |
| `randomInt`, `Date.now()` | `ICodeGenerator` and `IClock` ports, so tests can control time and codes |
| URL matching and `send()` | Controllers and DTO mapping |

---

## B. Architecture quality and design principles

### SOLID principles (planned)

| Principle | How it applies in the target design |
|---|---|
| **Single Responsibility** | Each use case does one job (`CheckIn`, `StartSession`, `RefreshCode`). Controllers only translate HTTP. Repositories only store data. Today one function does all of these. |
| **Dependency Inversion** | Use cases depend on `ISessionRepository`, `IClock` and `ICodeGenerator` interfaces, not on concrete storage, `Date.now()` or `crypto`. |
| **Open/Closed** | New attendance statuses (`Late`, `Excused`) or a new storage engine are added as new values or new port implementations, without editing existing use cases. |
| **Interface Segregation** | Small ports per need (a clock, a code generator, a session repository) instead of one large "data service". |

### Dependency injection

The composition root in `infrastructure/` creates concrete implementations and passes them to use cases through their constructors. Tests pass in-memory fakes instead. The current demo API does not use dependency injection.

### Maintainability and extension

- **Today:** the client and API communicate only over HTTP and JSON, so the API can be rewritten without changing the client. Inside the API, any change touches the single handler function.
- **Target:** switching from in-memory storage to a database, from demo tokens to school SSO, or from polling to Server-Sent Events each means adding one adapter. The domain and use cases stay unchanged.

### Static typing

All code is TypeScript. The source has no `any`, and request, session, entry and user shapes have named types in both the client and the API. Two gaps remain:

- Request bodies are parsed as `Record<string, unknown>` and checked by hand rather than validated against a schema.
- The tsconfig files should set `"strict": true` explicitly.

---

## C. Domain-based design and code quality

### Domain model

| Concept | Meaning | Rules already in the code |
|---|---|---|
| **Teacher** | Runs class sessions and sees the roster | Only teachers can start, refresh or close sessions and read the dashboard |
| **Student** | Enrolled in a course and checks in to sessions | Only students can check in and read their own history |
| **Class session** | One class meeting (course, room, start time) with a live check-in code | Only one session is open at a time. Starting a new one closes the others |
| **Check-in code** | Six-digit code shown as a QR code and as text | Valid for 60 seconds. The teacher can refresh it |
| **Attendance entry** | A student's record for one session | Recorded as `Present`. A second check-in returns the existing entry instead of a duplicate |

### Naming

Code uses the domain's own words: `Session`, `Entry`, `Student`, `checkIn`, `refresh-code`, `codeExpiresAt`, `isOpen`, `recordedAt`. Error messages talk in the user's language ("This check-in session has ended", "That code has expired").

### Gap

Today these concepts are plain TypeScript types with no behaviour. The rules sit in route handlers. The target domain layer has `ClassSession`, `Student` and `AttendanceRecord` entities and `CheckInCode`, `AttendanceStatus` and `SessionId` value objects, with the rules as methods on them.

---

## D. Interfaces and integrations

### REST API

Every route except login needs `Authorization: Bearer <token>`. Errors are returned as `{ "message": "..." }`.

| Method | Route | Role | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/login` | — | 200 `{ accessToken, user }` | 401 |
| GET | `/api/dashboard` | Teacher | 200 course summary and roster | 401, 403 |
| POST | `/api/sessions` | Teacher | 200 new session with code | 401, 403 |
| GET | `/api/sessions/active` | Any | 200 session (no code), 204 if none | — |
| POST | `/api/sessions/{id}/refresh-code` | Teacher | 200 session with new code | 401, 403, 404 |
| POST | `/api/sessions/{id}/close` | Teacher | 204 | 401, 403, 404 |
| GET | `/api/sessions/{id}/attendance` | Teacher | 200 entries | 401, 403, 404 |
| POST | `/api/attendance/check-in` | Student | 200 `{ message, entry }` | 400, 401, 403, 404 |
| GET | `/api/me/attendance` | Student | 200 the student's own history | 403 |

**Already following REST practice:** routes are named after resources and nested under their parent (`/sessions/{id}/attendance`). The API uses 401 and 403 correctly, returns 204 for empty responses, and never sends the check-in code to students from `/sessions/active`.

**Still to change:**

- `POST /sessions` should return **201 Created** with a `Location` header.
- `close` and `refresh-code` are verbs. A resource form would be `PATCH /sessions/{id}` with `{ "isOpen": false }` and `POST /sessions/{id}/codes`.
- `check-in` would be `POST /sessions/{id}/attendance`.
- Checking in to a closed or missing session returns **400**. It should return **404** or **409**.
- A duplicate check-in returns **200** with the existing entry. This is reasonable but should be documented in the API contract.
- `GET /api/sessions/active` does not check for a token.
- Add `/api/v1` versioning.

### Swagger / OpenAPI

Not implemented yet. The target server publishes an OpenAPI 3 document generated from the controller and DTO definitions and serves interactive Swagger UI at `/swagger`, including the Bearer authentication scheme so routes can be tried from the browser.

---

## E. Documentation and trade-off analysis

### Diagrams

| Diagram | Location |
|---|---|
| Layer component diagram (target) | [A. Target layers](#target-layers) |
| Current component diagram | [A. Current structure](#current-structure) |
| C4 Level 1: System context | [below](#c4-level-1-system-context) |
| C4 Level 2: Containers (current and target) | [below](#c4-level-2-containers) |
| C4 Level 3: Components of the target API | [below](#c4-level-3-components-target-api) |
| Check-in sequence diagram | below |
| Deployment and CI diagram | below |

### C4 model

The [C4 model](https://c4model.com/) describes the system at increasing levels of detail. In the diagrams, blue boxes are parts of Rollcall, grey boxes are external systems, and dashed boxes are planned but not built.

#### C4 Level 1: System context

Who uses Rollcall and which outside systems it touches.

```mermaid
flowchart TB
  teacher["👤 <b>Teacher</b><br/>[Person]<br/>Opens class check-ins, shows the QR code,<br/>watches the live roster"]
  student["👤 <b>Student</b><br/>[Person]<br/>Checks in by scanning the QR code<br/>or typing the six-digit code"]
  rollcall["<b>Rollcall</b><br/>[Software System]<br/>Records class attendance with<br/>rotating check-in codes"]
  camera["<b>Phone camera / BarcodeDetector</b><br/>[External system: browser API]<br/>Reads the QR code"]
  sso["<b>School identity provider</b><br/>[External system, planned]<br/>Single sign-on for staff and students"]

  teacher -- "Starts sessions, refreshes codes,<br/>views roster [HTTPS]" --> rollcall
  student -- "Checks in, views own history [HTTPS]" --> rollcall
  student -- "Scans QR code with" --> camera
  rollcall -. "Authenticates users via [OIDC]" .-> sso

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#999,stroke:#6b6b6b,color:#fff
  classDef planned fill:#999,stroke:#6b6b6b,color:#fff,stroke-dasharray:5 5
  class teacher,student person
  class rollcall system
  class camera external
  class sso planned
```

#### C4 Level 2: Containers

**Current:** the PWA and the demo API are served by the same Node process.

```mermaid
flowchart TB
  teacher["👤 <b>Teacher</b><br/>[Person]"]
  student["👤 <b>Student</b><br/>[Person]"]

  subgraph rollcall["Rollcall [Software System]"]
    pwa["<b>Web / mobile PWA</b><br/>[Container: React 19, TypeScript, Vite]<br/>Sign-in, teacher dashboard with QR code,<br/>student check-in and history"]
    sw["<b>Service worker</b><br/>[Container: sw.js]<br/>Makes the app installable"]
    api["<b>Demo API</b><br/>[Container: Node, Vite plugin in vite.config.ts]<br/>Auth, sessions, check-in rules"]
    mem[("<b>In-memory store</b><br/>[Container: JS Map and arrays]<br/>Tokens, sessions, attendance.<br/>Cleared on restart")]
  end

  teacher -- "Uses [HTTPS]" --> pwa
  student -- "Uses [HTTPS]" --> pwa
  pwa -- "Registers" --> sw
  pwa -- "Calls /api/* every 2.5 s<br/>[JSON/HTTP, Bearer token]" --> api
  api -- "Reads and writes" --> mem

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef container fill:#438dd5,stroke:#2e6295,color:#fff
  classDef store fill:#438dd5,stroke:#2e6295,color:#fff
  class teacher,student person
  class pwa,sw,api container
  class mem store
  style rollcall fill:none,stroke:#0b4884,stroke-dasharray:4 4
```

**Target:** the API becomes a separate Clean Architecture service with a database and Swagger UI.

```mermaid
flowchart TB
  teacher["👤 <b>Teacher</b><br/>[Person]"]
  student["👤 <b>Student</b><br/>[Person]"]
  sso["<b>School identity provider</b><br/>[External system]"]

  subgraph rollcall["Rollcall [Software System]"]
    web["<b>Web / mobile PWA</b><br/>[Container: React, TypeScript,<br/>static files served by nginx]"]
    server["<b>Attendance API</b><br/>[Container: server/, Clean Architecture]<br/>Use cases for sessions, check-in, roster"]
    swagger["<b>Swagger UI</b><br/>[Container: OpenAPI 3 at /swagger]<br/>Interactive API documentation"]
    db[("<b>Attendance database</b><br/>[Container: relational DB]<br/>Courses, enrolments, sessions,<br/>attendance records")]
  end

  teacher -- "Uses [HTTPS]" --> web
  student -- "Uses [HTTPS]" --> web
  web -- "Calls /api/v1/* [JSON/HTTPS]" --> server
  server -- "Serves OpenAPI document to" --> swagger
  server -- "Reads and writes [SQL]" --> db
  server -- "Validates tokens with [OIDC]" --> sso

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef planned fill:#438dd5,stroke:#2e6295,color:#fff,stroke-dasharray:5 5
  classDef external fill:#999,stroke:#6b6b6b,color:#fff
  class teacher,student person
  class web,server,swagger,db planned
  class sso external
  style rollcall fill:none,stroke:#0b4884,stroke-dasharray:4 4
```

#### C4 Level 3: Components (target API)

Inside the planned Attendance API container. The arrows follow the dependency rule: every dependency points inward towards the domain, and the outer layers implement the ports defined by the application layer.

```mermaid
flowchart TB
  web["<b>Web / mobile PWA</b><br/>[Container]"]
  db[("<b>Attendance database</b><br/>[Container]")]

  subgraph server["Attendance API [Container]"]
    subgraph adapters["Interface adapters"]
      authCtrl["<b>AuthController</b><br/>[Component]<br/>POST /auth/login"]
      sessCtrl["<b>SessionsController</b><br/>[Component]<br/>Start, close, refresh code, roster"]
      attCtrl["<b>AttendanceController</b><br/>[Component]<br/>Check in, my attendance"]
      repoImpl["<b>SessionRepository,<br/>StudentRepository</b><br/>[Component]<br/>Implement repository ports"]
    end
    subgraph application["Application"]
      ucSess["<b>StartSession, CloseSession,<br/>RefreshCode, GetRoster</b><br/>[Use cases]"]
      ucAtt["<b>CheckIn, GetMyAttendance</b><br/>[Use cases]<br/>Return Result&lt;T, Error&gt;"]
      ports["<b>Ports</b><br/>ISessionRepository, IStudentRepository,<br/>IClock, ICodeGenerator, ITokenService"]
    end
    subgraph domain["Domain"]
      entities["<b>ClassSession, Student,<br/>AttendanceRecord</b><br/>[Entities]"]
      values["<b>CheckInCode, AttendanceStatus,<br/>SessionId</b><br/>[Value objects]"]
    end
    subgraph infra["Frameworks & drivers"]
      http["<b>HTTP server + OpenAPI</b><br/>[Component]<br/>Routing, Swagger UI"]
      di["<b>Composition root</b><br/>[Component]<br/>Dependency injection wiring"]
      clock["<b>SystemClock, CryptoCodeGenerator</b><br/>[Component]"]
    end
  end

  web -- "JSON/HTTPS" --> http
  http --> authCtrl & sessCtrl & attCtrl
  sessCtrl --> ucSess
  attCtrl --> ucAtt
  ucSess & ucAtt --> ports
  ucSess & ucAtt --> entities
  entities --> values
  repoImpl -. "implements" .-> ports
  clock -. "implements" .-> ports
  repoImpl -- "SQL" --> db
  di -. "injects implementations into" .-> ucSess & ucAtt

  classDef ext fill:#438dd5,stroke:#2e6295,color:#fff
  classDef comp fill:#85bbf0,stroke:#5d82a8,color:#000,stroke-dasharray:5 5
  class web,db ext
  class authCtrl,sessCtrl,attCtrl,repoImpl,ucSess,ucAtt,ports,entities,values,http,di,clock comp
```

#### Check-in sequence

```mermaid
sequenceDiagram
  actor T as Teacher
  actor S as Student
  participant C as Client (PWA)
  participant A as API
  T->>C: Start attendance
  C->>A: POST /api/sessions
  A-->>C: 200 session + 6-digit code (expires in 60 s)
  C-->>T: QR code + fallback code
  S->>C: Scan QR or type code
  C->>A: POST /api/attendance/check-in {sessionId, code}
  alt code matches and is not expired
    A-->>C: 200 "You're checked in" + entry
  else expired or wrong code
    A-->>C: 400 "That code has expired…"
  end
  loop every 2.5 s
    C->>A: GET /api/dashboard
    A-->>C: roster with new "Present" entry
  end
```

#### Deployment and CI

```mermaid
flowchart LR
  Dev["Developer push / PR"] --> CI["GitHub Actions<br/>npm ci → oxlint → tsc + vite build → docker build"]
  subgraph Host["Docker host"]
    subgraph Container["attendance container (node:22-alpine)"]
      Preview["vite preview :4173<br/>dist/ + demoApi()"]
    end
  end
  User["Browser"] -- "http://host:${ATTENDANCE_PORT:-4173}" --> Preview
  Compose["compose.yaml<br/>healthcheck: fetch /"] -.-> Container
```

### Architectural decisions

#### ADR-1: Run the demo API inside Vite instead of a separate service

- **Context:** the first version had a .NET solution with `Api`, `Gateway`, `Application`, `Domain` and `Infrastructure` projects. The Application project was empty, and most logic sat in `Api/Program.cs`. Running the demo meant installing the .NET SDK and starting several processes.
- **Decision:** commit `97c365e` removed the .NET projects and moved the same routes into a Vite plugin, so `npm run dev` starts everything.
- **Alternatives:** (a) keep .NET and fill in the layers; (b) a separate Node/Express service; (c) mock the API in the browser with MSW.
- **Trade-offs:** setup is much simpler, and CI and Docker need only one image. The cost is that the API has no layering, no persistence and no Swagger. This decision is temporary and is replaced by the target `server/`.

#### ADR-2: Rotating six-digit code shown as a QR code

- **Decision:** each session has a random six-digit code that expires after 60 seconds. The teacher can refresh it, and it is shown both as a QR code and as text.
- **Alternatives:** a static QR per class; a signed JWT inside the QR; Bluetooth or geolocation proximity checks.
- **Trade-offs:** a short expiry limits code sharing between students. The typed fallback works on any phone. Six digits can be guessed without rate limiting, which still needs adding. Signed tokens would resist forgery better but could not be typed by hand.

#### ADR-3: Polling instead of WebSockets for live roster updates

- **Decision:** the client polls every 2.5 seconds.
- **Alternatives:** WebSockets, Server-Sent Events.
- **Trade-offs:** polling is simple, works through any proxy and needs no extra server code. It wastes requests when nothing changes and adds up to 2.5 seconds of delay. That is acceptable for a classroom of about 30 students, but SSE is the natural upgrade.

#### ADR-4: Responsive PWA instead of native mobile apps

- **Decision:** one React codebase with a web manifest and a service worker.
- **Alternatives:** React Native or native iOS/Android apps.
- **Trade-offs:** one codebase that is installable and deployable via a URL. Camera scanning depends on `BarcodeDetector`, which some browsers lack, so the typed code is required as a fallback.

#### ADR-5: Opaque in-memory Bearer tokens

- **Decision:** login returns a random UUID token, which the server maps to the user in memory.
- **Alternatives:** signed JWTs; cookie sessions; an external identity provider such as the school's SSO.
- **Trade-offs:** trivial to build, and tokens can be revoked by restarting. Tokens are lost on restart and can't be shared across instances. That is acceptable for a demo but needs replacing before production.

#### ADR-6: Single container with Compose and CI image build

- **Decision:** one multi-stage `node:22-alpine` image runs `vite preview` (static files plus the demo API). Compose adds a health check, and CI builds the image on every change.
- **Alternatives:** an nginx static image plus a separate API image; a PaaS without containers.
- **Trade-offs:** matches ADR-1 and needs one service to run. Shipping Vite as a runtime server is unusual, and once the API is a separate service the client should be served as static files by nginx.

#### ADR-7: Adopt Clean Architecture for the server

- **Decision:** rebuild the API as `server/` with domain, application, adapter and infrastructure layers.
- **Alternatives:** (a) keep the single-module API; (b) a conventional layered MVC (controller → service → repository) without ports; (c) hexagonal architecture.
- **Trade-offs:** see the evaluation below. Layered MVC is simpler, but its services usually depend on the database directly, which makes rules hard to test. Hexagonal architecture is very close to Clean Architecture. We use Clean Architecture's layer names because they match the course and make the dependency rule explicit.

### Clean Architecture: benefits and drawbacks

**Benefits for this application**

- **Business rules can be tested on their own.** Code expiry, duplicate check-ins, one open session and role rules are the core of the app. Today they can only be tested through the HTTP server. As domain and use-case code they can be unit-tested in milliseconds, with a fake `IClock` to test expiry precisely.
- **Infrastructure can be replaced.** Moving from in-memory storage to a database, from UUID tokens to SSO, or from polling to SSE changes one adapter rather than the rules.
- **Parallel development.** Work splits by layer (domain rules, adapters, infrastructure, client), so changes in one area rarely conflict with another.
- **The API contract is explicit.** DTOs at the adapter boundary make an OpenAPI document straightforward and keep internal entities private, as the current code already does by hiding the code from students.

**Drawbacks and costs**

- **More files and indirection.** One route becomes a controller, a DTO, a use case, a port and a repository. For a nine-route API this is a lot of ceremony.
- **Empty layers are a real risk.** The earlier .NET version had layer projects, but an empty Application project and logic in `Program.cs`. Layers don't help unless the dependency rule is actually enforced.
- **Slower start and more setup.** ADR-1 traded the layered structure for a one-command demo. Rebuilding the layers brings back a separate backend process, configuration and DI wiring.
- **Mapping overhead.** Converting between DTOs, entities and persistence models adds code that has to be kept in sync.

**Evaluation:** for a prototype, the single-module API was the faster choice. Once the app needs persistence, real authentication, more statuses and reliable tests, the rules are worth isolating. Clean Architecture is a good fit if the layers stay thin: a few use cases, one port per external dependency, and no generic repository or mediator frameworks that the app doesn't need.

---

## F. Testing and QA

### Current tests

Install the Playwright browser once, then run the test:

```bash
cd client
npx playwright install chromium
npm run test:e2e
```

`client/e2e/attendance.spec.ts` starts the app, signs in as the teacher, starts a session and reads the code. It then signs in as a student on a mobile viewport, submits the code, checks the confirmation, and confirms that the teacher's roster shows `Present`.

CI (`.github/workflows/ci.yml`) runs lint, the type-checked build and the Docker build. It does not run tests yet.

### Testing by layer

| Level | Tests | Depends on |
|---|---|---|
| **Unit: domain** | `CheckInCode` expiry and format; `ClassSession.checkIn` rejects wrong or expired codes and returns the existing entry on a duplicate | Nothing (pure code) |
| **Unit: application** | `CheckIn`, `StartSession` and `RefreshCode` use cases return the correct `Result`, using in-memory fakes for repositories, a fixed `IClock` and a predictable `ICodeGenerator` | Domain plus fakes for ports |
| **Integration: adapters** | HTTP routes map results to the correct status codes; repositories work against a test database | Real framework and DB, no browser |
| **End-to-end** | The existing Playwright flow, plus closed sessions, expired codes and wrong roles | Running app |

Following the dependency rule in tests means that domain and use-case tests never start a server or database. Only the integration tests use real infrastructure. Unit and integration tests are not written yet.

---

## Remaining work

What is still needed to meet each requirement:

- [ ] **A:** Create `server/` with `domain`, `application`, `adapters` and `infrastructure` folders, and move the rules out of `client/vite.config.ts`.
- [ ] **A:** Return `Result<T, Error>` from use cases and map results to HTTP status codes in the controllers.
- [ ] **A, B:** Define ports (`ISessionRepository`, `IStudentRepository`, `IClock`, `ICodeGenerator`) and wire them in a composition root with dependency injection.
- [ ] **B:** Add schema validation for request bodies and set `"strict": true` in tsconfig.
- [ ] **C:** Turn session, student and attendance types into entities with behaviour, and add `CheckInCode` and `AttendanceStatus` value objects.
- [ ] **D:** Apply the REST changes listed in [D](#rest-api) and add `/api/v1`.
- [ ] **D:** Publish an OpenAPI 3 document and Swagger UI at `/swagger`.
- [ ] **E:** Update the layer component diagram to match the built code.
- [ ] **F:** Write unit tests for the domain and use cases with fakes, and integration tests for the HTTP routes.
- [ ] **F:** Run unit, integration and E2E tests in CI.
- [ ] Point the client and Docker Compose at the new server, and add a database service with a persistent volume.
