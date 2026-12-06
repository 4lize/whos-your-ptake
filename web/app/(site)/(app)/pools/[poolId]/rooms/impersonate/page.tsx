import { ChatLayout } from "@/components/chat/ChatLayout";

/** Frame 006: the impersonation request lives inside the chat page (owner 17:00), not in the left bar. */
export default function ImpersonatePage() {
  return <ChatLayout roomId={null} view="impersonate" />;
}
