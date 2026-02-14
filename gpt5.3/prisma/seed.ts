import { PrismaClient } from "@prisma/client";
import { faker } from "@faker-js/faker";

const prisma = new PrismaClient();

const TOTAL_USERS = 10_000;
const USER_BATCH_SIZE = 1_000;
const POST_BATCH_SIZE = 5_000;
const SEED_PASSWORD = "password123";

async function main(): Promise<void> {
  const start = performance.now();
  const sharedPasswordHash = await Bun.password.hash(SEED_PASSWORD, {
    algorithm: "bcrypt"
  });

  await prisma.$executeRawUnsafe('TRUNCATE TABLE "Post", "User" RESTART IDENTITY CASCADE');

  let totalPosts = 0;
  let postRows: Array<{ title: string; content: string; published: boolean; authorId: number }> = [];

  for (let offset = 0; offset < TOTAL_USERS; offset += USER_BATCH_SIZE) {
    const batchSize = Math.min(USER_BATCH_SIZE, TOTAL_USERS - offset);
    const users: Array<{ email: string; name: string; password: string }> = [];
    const batchPostRows: Array<{ title: string; content: string; published: boolean; authorId: number }> = [];

    for (let i = 0; i < batchSize; i += 1) {
      const userNumber = offset + i + 1;
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      const name = `${firstName} ${lastName}`;

      users.push({
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${userNumber}@example.com`,
        name,
        password: sharedPasswordHash
      });

      const authorId = userNumber;
      const postCount = faker.number.int({ min: 1, max: 5 });

      for (let postIndex = 0; postIndex < postCount; postIndex += 1) {
        batchPostRows.push({
          title: faker.lorem.sentence({ min: 3, max: 8 }),
          content: faker.lorem.paragraphs({ min: 1, max: 3 }, "\n\n"),
          published: faker.datatype.boolean(),
          authorId
        });
      }
    }

    await prisma.user.createMany({
      data: users,
      skipDuplicates: true
    });

    postRows.push(...batchPostRows);
    while (postRows.length >= POST_BATCH_SIZE) {
      const nextChunk = postRows.splice(0, POST_BATCH_SIZE);
      await prisma.post.createMany({ data: nextChunk });
      totalPosts += nextChunk.length;
    }

    const insertedUsers = offset + batchSize;
    if (insertedUsers % 1_000 === 0) {
      console.log(`Seeded ${insertedUsers}/${TOTAL_USERS} users`);
    }
  }

  if (postRows.length > 0) {
    await prisma.post.createMany({ data: postRows });
    totalPosts += postRows.length;
  }

  const end = performance.now();
  console.log(`Done. Seeded ${TOTAL_USERS} users and ${totalPosts} posts in ${(end - start).toFixed(2)}ms`);
  console.log(`Shared seed password: ${SEED_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
