**Build a simple REST API with the following stack and requirements:**

**Stack:** Bun, TypeScript, Prisma (PostgreSQL), Docker

**Setup:**

- Initialize a Bun + TypeScript project
- Set up Prisma with PostgreSQL
- Create a `docker-compose.yml` with the API service and a PostgreSQL container
- Include a `Dockerfile` for the Bun app

**Database schema (Prisma):**

- `User` model: id, email (unique), password (hashed), name, createdAt, updatedAt
- `Post` model: id, title, content, published (boolean, default false), authorId (relation to User), createdAt, updatedAt

**Auth endpoints:**

- `POST /auth/register` – register with email, name, password. Hash password with bcrypt.
- `POST /auth/login` – login with email/password, return a JWT token.

**CRUD endpoints (all protected with JWT auth middleware):**

- `GET /posts` – list all posts by the authenticated user
- `GET /posts/:id` – get a single post (only if owned by user)
- `POST /posts` – create a post
- `PUT /posts/:id` – update a post (only if owned by user)
- `DELETE /posts/:id` – delete a post (only if owned by user)

**Requirements:**

- Use `Bun.serve()` with a simple router (no external framework)
- JWT middleware that extracts the user from the `Authorization: Bearer <token>` header
- Proper error handling with appropriate HTTP status codes (401, 403, 404, etc.)
- Include a `.env.example` with `DATABASE_URL` and `JWT_SECRET`
- Include a `README.md` with setup and run instructions

Keep the code minimal and clean. No unnecessary abstractions.
