---
**Create or update `README.md` with comprehensive project documentation and decision rationale.**


**Analyze the entire codebase and write a complete `README.md` that covers the following sections:**


**1. Project Overview**


* Brief description of what this project is and its purpose
* Tech stack summary with versions


**2. Architecture**


* Describe the project folder structure (generate a tree view)
* Explain the request lifecycle: incoming request → auth middleware → handler → Prisma/Redis → response
* Explain how Docker services connect to each other (API ↔ PostgreSQL ↔ Redis)


**3. Technical Decisions — this is the most important section**
For every significant technical choice made in this project, explain **what** was chosen and  **why** . Cover at least:


* Why Bun over Node.js
* Why `Bun.serve()` with a manual router instead of a framework like Hono or Express
* Why Prisma as the ORM and any tradeoffs noticed
* Why PostgreSQL over other databases
* Why Redis for caching and the chosen TTL strategy
* Why JWT for auth instead of sessions
* Why bcrypt for password hashing
* How the cache invalidation strategy works and why it was designed that way
* Why `createMany()` and batching for the seed script
* Why sequential benchmarking instead of concurrent
* Any other decision you made during development — file organization, error handling patterns, environment variable management, etc.


Each decision should follow this format:


>
> **Decision:** what was chosen
> **Why:** reasoning, tradeoffs considered, and what was rejected
>


**4. Setup & Usage**


* Prerequisites (Docker, Bun)
* Step-by-step to run the project (`docker-compose up`, migrations, etc.)
* How to run the seed script
* How to run the benchmark
* Environment variables reference table (variable, description, default/example)


**5. API Reference**


* List every endpoint with: method, path, auth required (yes/no), request body example, response example
* Group by Auth and Posts


**6. Benchmark Results**


* Embed or reference `result.md`
* Add a brief interpretation of the results: what performed well, what was slow, and where Redis caching made the biggest difference


**7. Possible Improvements**


* List 5–10 things you would improve or add if this project were to go to production (rate limiting, refresh tokens, pagination, logging, tests, CI/CD, etc.)


**Requirements:**


* Write in clear, professional English
* Be specific and honest in the decisions section — avoid generic statements like "because it's fast". Explain the actual reasoning based on this project's context.
* Use proper markdown formatting: headers, code blocks, tables, blockquotes
* The README should be useful for a developer seeing this project for the first time
---
