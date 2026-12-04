/**
 * All Thai UI text lives here (one place to read, fix and reword).
 * Components import `t` and never hard-code Thai strings.
 * Glossary: บ้าน = pool · พี่เทค = senior · น้องเทค = junior · ผู้ชม = observer ·
 * ผู้ดูแลบ้าน = admin · อวตาร = a พี่'s alias · สวมรอย = impersonation · กระซิบ = whisper.
 */
export const t = {
  brand: {
    name: "พี่เทคของฉันคือใคร",
    short: "พี่เทค",
    tagline: "กิจกรรมบัดดี้ที่พี่เทคแอบดูแลน้องเทค จนถึงวันเฉลย",
  },

  common: {
    loading: "กำลังโหลด…",
    retry: "ลองอีกครั้ง",
    cancel: "ยกเลิก",
    save: "บันทึก",
    copy: "คัดลอก",
    copied: "คัดลอกแล้ว",
    back: "กลับ",
    required: "จำเป็นต้องกรอก",
    networkError: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองอีกครั้งในอีกสักครู่",
    unknownError: "มีบางอย่างผิดพลาด ลองอีกครั้ง",
  },

  nav: {
    home: "หน้าแรก",
    missions: "ภารกิจ",
    karma: "คะแนนวิบากกรรม",
    chat: "แชท",
    profileMenu: "เมนูบัญชี",
    logout: "ออกจากระบบ",
    mainNav: "เมนูหลัก",
    poolNav: "เมนูของบ้าน",
    houseInfo: "ข้อมูลบ้าน",
    joinMore: "เข้าบ้านเพิ่ม",
    createHouse: "สร้างบ้านใหม่",
    myHouses: "บ้านของฉัน",
    noHouses: "ยังไม่ได้อยู่บ้านไหนเลย",
  },

  auth: {
    loginTitle: "เข้าสู่ระบบ",
    loginSubtitle: "ยินดีต้อนรับกลับ เข้ามาดูว่าวันนี้ในบ้านมีอะไรบ้าง",
    loginSubmit: "เข้าสู่ระบบ",
    loginBusy: "กำลังเข้าสู่ระบบ…",
    noAccount: "ยังไม่มีบัญชี?",
    goRegister: "สร้างบัญชี",
    registerTitle: "สร้างบัญชี",
    registerSubtitle: "กรอกข้อมูลจริงของคุณ เพื่อนในบ้านจะเห็นชื่อนี้ ส่วนพี่เทคจะใช้ชื่ออวตารแทนจนถึงวันเฉลย",
    registerSubmit: "สร้างบัญชี",
    registerBusy: "กำลังสร้างบัญชี…",
    haveAccount: "มีบัญชีอยู่แล้ว?",
    goLogin: "เข้าสู่ระบบ",
    email: "อีเมล",
    password: "รหัสผ่าน",
    passwordHint: "อย่างน้อย 8 ตัวอักษร",
    realName: "ชื่อ-นามสกุลจริง",
    nickname: "ชื่อเล่น",
    contact1: "ช่องทางติดต่อ (ไม่บังคับ)",
    contact1Hint: "เช่น ไอจี ไลน์ เบอร์โทร ที่อยากให้เพื่อนเห็นเมื่อถึงวันเฉลย",
    contact2: "ช่องทางติดต่อ 2 (ไม่บังคับ)",
    showPassword: "แสดงรหัสผ่าน",
    hidePassword: "ซ่อนรหัสผ่าน",
    forgotNote: "ลืมรหัสผ่าน? ตอนนี้ยังรีเซ็ตเองไม่ได้ ติดต่อผู้ดูแลระบบ",
    invalidEmail: "รูปแบบอีเมลไม่ถูกต้อง",
    passwordTooShort: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  },

  hub: {
    title: "บ้านของฉัน",
    greeting: (nickname: string) => `สวัสดี ${nickname}`,
    soon: "หน้าบ้านของคุณกำลังมา: สร้างบ้าน เข้าบ้านด้วยรหัส และดูรายชื่อบ้านจะอยู่ที่นี่",
  },
} as const;
