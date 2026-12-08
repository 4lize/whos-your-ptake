// รูปจิ๋วสำหรับเทส: มีแค่ magic bytes (เซิร์ฟเวอร์เช็กเฉพาะส่วนหัว ไม่ได้ถอดรูป)
const filler = Buffer.alloc(16, 1);
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler]);
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), filler]);
export const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), filler]);

export const upload = (client, bytes, type) =>
  client.request("POST", "/api/uploads", { raw: bytes, headers: { "Content-Type": type } });

// อัป 1 รูป คืน url
export async function uploaded(client) {
  const res = await upload(client, PNG, "image/png");
  if (res.status !== 201) throw new Error(`อัปโหลดไม่สำเร็จ: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.url;
}
