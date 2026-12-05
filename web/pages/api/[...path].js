// ประตูเดียวของ backend: ทุก request ที่ขึ้นต้นด้วย /api/ ส่งให้แอป Express ใน server/app.js ตอบ
// หน้าเว็บ (Next.js) กับ backend (Express) จึงอยู่ใน deploy เดียวกัน ใช้ URL เดียวกัน
// ใช้โฟลเดอร์ pages/api เพราะตรงนี้ Next ส่ง req/res แบบ Node มาให้ ซึ่งเป็นแบบเดียวกับที่ Express ใช้
// ผลข้างเคียง: พอมีโฟลเดอร์ pages ชนิดข้อมูลของ usePathname()/useParams() จะเป็น null ได้ หน้าใน app/ จึงมี `?? ""` กับ `!`
import app from "../../../server/app.js";

// Next แปะตัวช่วยของตัวเองไว้บน req/res (req.query, res.json, res.status ...) ชื่อซ้ำกับของ Express
// ลบออกก่อน แล้ว Express จะใช้ของตัวเองครบ เหมือนตอนรันแยกด้วย node app.js
const NEXT_REQ_HELPERS = ["query", "cookies", "body", "env", "preview", "previewData", "draftMode"];
const NEXT_RES_HELPERS = ["status", "send", "json", "redirect", "setDraftMode", "setPreviewData", "clearPreviewData", "revalidate"];

export default function handler(req, res) {
  for (const key of NEXT_REQ_HELPERS) delete req[key];
  for (const key of NEXT_RES_HELPERS) delete res[key];
  return app(req, res);
}

export const config = {
  api: {
    bodyParser: false, // ให้ Express อ่าน body เอง (JSON เป็นข้อความ + ไฟล์รูปดิบ)
    externalResolver: true, // Express เป็นคนตอบ: Next ไม่ต้องเตือนว่า "ไม่ได้ส่งคำตอบ"
    responseLimit: false,
  },
};
