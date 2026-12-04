/** Preset avatar pictures (P0 has no upload). The key is what the database stores (`avatarKey`). */
export const avatarPresets = [
  { key: "fox", emoji: "🦊", bg: "#FFE3CC", label: "จิ้งจอก" },
  { key: "panda", emoji: "🐼", bg: "#E4E9EF", label: "แพนด้า" },
  { key: "tiger", emoji: "🐯", bg: "#FFEBB8", label: "เสือ" },
  { key: "frog", emoji: "🐸", bg: "#DDF2D3", label: "กบ" },
  { key: "octopus", emoji: "🐙", bg: "#FCDDE4", label: "ปลาหมึก" },
  { key: "owl", emoji: "🦉", bg: "#EADFD2", label: "นกฮูก" },
  { key: "whale", emoji: "🐳", bg: "#D2EBF8", label: "วาฬ" },
  { key: "unicorn", emoji: "🦄", bg: "#EEE2FA", label: "ยูนิคอร์น" },
  { key: "bee", emoji: "🐝", bg: "#FFF3B0", label: "ผึ้ง" },
  { key: "turtle", emoji: "🐢", bg: "#CFEBDD", label: "เต่า" },
  { key: "penguin", emoji: "🐧", bg: "#D6E4F5", label: "เพนกวิน" },
  { key: "rabbit", emoji: "🐰", bg: "#FBE4EE", label: "กระต่าย" },
] as const;

export const findAvatarPreset = (key: string | null | undefined) => avatarPresets.find((p) => p.key === key);
