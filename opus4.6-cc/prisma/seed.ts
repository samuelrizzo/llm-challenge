import { PrismaClient } from "@prisma/client";
import { faker } from "@faker-js/faker";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const TOTAL_USERS = 10_000;
const BATCH_SIZE = 500;

async function main() {
  console.log("Seeding database...");
  const sharedHash = await bcrypt.hash("password123", 10);

  let totalPosts = 0;

  for (let i = 0; i < TOTAL_USERS; i += BATCH_SIZE) {
    const batchEnd = Math.min(i + BATCH_SIZE, TOTAL_USERS);
    const users = [];

    for (let j = i; j < batchEnd; j++) {
      users.push({
        email: faker.internet.email({ firstName: faker.person.firstName(), lastName: `${faker.person.lastName()}${j}` }),
        password: sharedHash,
        name: faker.person.fullName(),
      });
    }

    const created = await prisma.user.createManyAndReturn({
      data: users,
      select: { id: true },
    });

    const posts = [];
    for (const user of created) {
      const count = faker.number.int({ min: 1, max: 5 });
      for (let p = 0; p < count; p++) {
        posts.push({
          title: faker.lorem.sentence(),
          content: faker.lorem.paragraphs(2),
          published: faker.datatype.boolean(),
          authorId: user.id,
        });
      }
    }

    await prisma.post.createMany({ data: posts });
    totalPosts += posts.length;

    if (batchEnd % 1000 === 0 || batchEnd === TOTAL_USERS) {
      console.log(`Progress: ${batchEnd}/${TOTAL_USERS} users, ${totalPosts} posts`);
    }
  }

  console.log(`Done! Created ${TOTAL_USERS} users and ${totalPosts} posts.`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
