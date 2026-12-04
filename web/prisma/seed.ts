// ใส่ข้อมูลเดโม:  npx prisma db seed            (มีบ้านเดโมอยู่แล้ว = ไม่ทำอะไร)
//                 npx prisma db seed -- --reset  (ลบ "เฉพาะบ้านเดโม" แล้วสร้างใหม่ — ใช้ก่อนวันโชว์งาน)
// ฐานข้อมูลปลายทาง = DATABASE_URL ของ shell / web/.env
import "dotenv/config";
import { db } from "@/lib/db";
import { DEMO_ACCOUNTS, demoEmail, seedDemo } from "./seed-demo";

async function main() {
  const reset = process.argv.includes("--reset");
  const result = await seedDemo(db, { reset, password: process.env.SEED_DEMO_PASSWORD || undefined });
  if (result.skipped) {
    console.log("มีบ้านเดโมอยู่แล้ว ไม่ได้แก้อะไร (อยากสร้างใหม่: npx prisma db seed -- --reset)");
    return;
  }
  console.log("สร้างข้อมูลเดโมแล้ว\n");
  for (const p of result.pools) {
    console.log(`${p.name}  (poolId ${p.poolId})  รหัสพี่ ${p.seniorCode} · รหัสน้อง ${p.juniorCode}`);
  }
  console.log("\nบัญชีเดโม (รหัสผ่าน: ดู DEMO_PASSWORD ใน prisma/seed-demo.ts หรือค่า SEED_DEMO_PASSWORD ที่ตั้งไว้)");
  for (const a of DEMO_ACCOUNTS) console.log(`  ${demoEmail(a.who).padEnd(18)} ${a.note}`);
  console.log("\nหมายเหตุ: สิทธิ์สวมรอยที่ใช้งานอยู่หมดใน 22 ชม. หลังรันคำสั่งนี้");
}

main()
  .catch((err) => {
    console.error("seed ไม่สำเร็จ:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
