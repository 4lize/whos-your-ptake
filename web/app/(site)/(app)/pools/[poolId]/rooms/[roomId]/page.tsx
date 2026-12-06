"use client";

import { useParams } from "next/navigation";
import { ChatLayout } from "@/components/chat/ChatLayout";

export default function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>()!;
  return <ChatLayout roomId={Number(roomId)} />;
}
