import { PrismaClient } from "@prisma/client";
import { faker } from "@faker-js/faker";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();
const BATCH_SIZE = 500;

async function seed() {
  console.log("🌱 Starting database seed...");
  
  const startTime = performance.now();
  
  // Create a shared password hash for all users (for speed)
  console.log("🔐 Hashing shared password...");
  const sharedPassword = await hash("password123", 10);
  
  const totalUsers = 10000;
  let totalPosts = 0;
  
  // Generate all users
  console.log(`👤 Creating ${totalUsers} users...`);
  
  for (let batchStart = 0; batchStart < totalUsers; batchStart += BATCH_SIZE) {
    const batchEnd = Math.min(batchStart + BATCH_SIZE, totalUsers);
    const batchSize = batchEnd - batchStart;
    
    const users = [];
    const posts = [];
    
    for (let i = 0; i < batchSize; i++) {
      const userIndex = batchStart + i;
      const userId = `user_${userIndex}`;
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      
      // Use deterministic unique email to avoid duplicates
      users.push({
        id: userId,
        email: `user_${userIndex}@example.com`,
        password: sharedPassword,
        name: `${firstName} ${lastName}`,
      });
      
      // Each user gets 1-5 posts
      const postCount = Math.floor(Math.random() * 5) + 1;
      totalPosts += postCount;
      
      for (let j = 0; j < postCount; j++) {
        posts.push({
          id: `post_${userIndex}_${j}`,
          title: faker.lorem.sentence({ min: 3, max: 8 }),
          content: faker.lorem.paragraphs({ min: 1, max: 5 }),
          published: Math.random() > 0.5,
          authorId: userId,
          createdAt: faker.date.past({ years: 1 }),
          updatedAt: new Date(),
        });
      }
    }
    
    // Insert batch
    await prisma.user.createMany({
      data: users,
    });
    
    await prisma.post.createMany({
      data: posts,
    });
    
    console.log(`  ✅ Progress: ${batchEnd}/${totalUsers} users created`);
  }
  
  const duration = ((performance.now() - startTime) / 1000).toFixed(2);
  console.log(`\n✨ Seed complete!`);
  console.log(`   👥 Users: ${totalUsers}`);
  console.log(`   📝 Posts: ${totalPosts}`);
  console.log(`   ⏱️  Duration: ${duration}s`);
  
  await prisma.$disconnect();
}

seed()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  });
