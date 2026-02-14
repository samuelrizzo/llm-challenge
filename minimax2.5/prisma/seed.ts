import { PrismaClient } from '@prisma/client';
import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const TOTAL_USERS = 10000;
const BATCH_SIZE = 1000;
const CACHED_PASSWORD_HASH = '$2a$10$xmlpCkddfxUfyfxS4MdYNuroNfoO.bVTMFVD02UNYuyPC1WJ.rzL.';

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function seed() {
  console.log('Starting seed...');
  console.log(`Creating ${TOTAL_USERS} users with 1-5 posts each...`);

  let createdUsers = 0;

  for (let batch = 0; batch < TOTAL_USERS / BATCH_SIZE; batch++) {
    const users = [];
    const start = batch * BATCH_SIZE + 1;
    const end = Math.min((batch + 1) * BATCH_SIZE, TOTAL_USERS);

    for (let i = start; i <= end; i++) {
      users.push({
        email: `user${i}@example.com`,
        password: CACHED_PASSWORD_HASH,
        name: faker.person.fullName(),
      });
    }

    await prisma.user.createMany({ data: users });

    const userCount = await prisma.user.count();
    console.log(`Created ${BATCH_SIZE} users (total: ${userCount})`);
  }

  const allUsers = await prisma.user.findMany({ select: { id: true }, skip: 0, take: TOTAL_USERS });
  console.log(`All ${TOTAL_USERS} users created. Now creating posts...`);

  const totalPosts = TOTAL_USERS * 3;
  let postCount = 0;

  for (let i = 0; i < allUsers.length; i++) {
    const user = allUsers[i];
    const numPosts = faker.number.int({ min: 1, max: 5 });
    const posts = [];

    for (let j = 0; j < numPosts; j++) {
      posts.push({
        title: faker.lorem.sentence({ min: 3, max: 8 }),
        content: faker.lorem.paragraphs({ min: 1, max: 3 }),
        published: faker.datatype.boolean(),
        authorId: user.id,
      });
    }

    await prisma.post.createMany({ data: posts });
    postCount += numPosts;

    if ((i + 1) % 1000 === 0) {
      console.log(`Created ${postCount} posts so far...`);
    }
  }

  const finalUserCount = await prisma.user.count();
  const finalPostCount = await prisma.post.count();

  console.log('\n✅ Seed complete!');
  console.log(`Total users: ${finalUserCount}`);
  console.log(`Total posts: ${finalPostCount}`);
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
