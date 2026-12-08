/**
 * D1 (owner card, 17:36Z): "the team tests chat and task assignment before
 * pushing". The web chat names people only from the chat API (`sender_name`,
 * the channel members' `name`, with `state` for an erased or unnamed account);
 * it reads no e-mail or phone and nothing from /members. So a worker and an
 * admin see the same thread: every sender by name or by the chat's own word,
 * never an empty label, never an id, never a contact.
 */
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import viMessages from "@/messages/vi.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import type { ChatMember, ChatMessage } from "@/lib/api/chat-client";

vi.mock("@/components/chat/chat-attachment-image", () => ({
  ChatAttachmentImage: () => <div data-testid="chat-attachment" />,
}));
vi.mock("@/components/chat/chat-attachment-audio", () => ({
  ChatAttachmentAudio: () => <div data-testid="chat-attachment-audio" />,
}));

import { ChatMessageList } from "@/components/chat/chat-message-list";

const WORKER = "6e6e6e6e-1111-4111-8111-00000000000a";
const ADMIN = "7f7f7f7f-2222-4222-8222-00000000000b";
const UNNAMED = "8a8a8a8a-3333-4333-8333-00000000000c";
const GONE = "9b9b9b9b-4444-4444-8444-00000000000d";

const MEMBERS: ChatMember[] = [
  { id: WORKER, name: "Phạm Đức Long" },
  { id: ADMIN, name: "Nguyễn Thị Lan" },
  // A phone sign-up without a name: the server sends a placeholder and its state.
  { id: UNNAMED, name: "Unnamed member", state: "unnamed" },
  { id: GONE, name: "Deleted account", state: "deleted" },
];

function thread(viewer: string): ChatMessage[] {
  const at = (minute: number) => new Date(2026, 11, 8, 9, minute).toISOString();
  return MEMBERS.map((m, i) => ({
    id: `m${i}`,
    channel_key: "project:p-1",
    sender_id: m.id,
    sender_name: m.name,
    sender_state: m.state ?? null,
    body: `Tin ${i}`,
    attachment: null,
    created_at: at(i),
    mine: m.id === viewer,
    reactions: [],
  }));
}

const LOCALES = [
  ["vi", viMessages],
  ["en", en],
  ["fr", fr],
] as const;
const VIEWERS = [
  ["a worker", WORKER],
  ["an admin", ADMIN],
] as const;
const CASES = LOCALES.flatMap(([locale, messages]) =>
  VIEWERS.map(([who, viewer]) => [who, locale, messages, viewer] as const)
);

describe("Chat names under D1, for a worker and for an admin", () => {
  it.each(CASES)("%s (%s): every sender reads by name or the chat's own word", (_who, locale, messages, viewer) => {
    const seen = new Map([["m3", MEMBERS]]);
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <ChatMessageList messages={thread(viewer)} members={MEMBERS} seen={seen} viewerId={viewer} />
      </NextIntlClientProvider>
    );
    const expected: Record<string, string> = {
      [WORKER]: "Phạm Đức Long",
      [ADMIN]: "Nguyễn Thị Lan",
      [UNNAMED]: messages.chat.unnamedMember,
      [GONE]: messages.chat.deletedAccount,
    };
    const incoming = screen.getAllByTestId("chat-message-incoming");
    // The viewer's own message is not "incoming": three others are.
    expect(incoming).toHaveLength(3);
    for (const m of MEMBERS.filter((member) => member.id !== viewer)) {
      const bubble = incoming.find((el) => within(el).queryByText(`Tin ${MEMBERS.indexOf(m)}`));
      expect(bubble, m.id).toBeDefined();
      expect(bubble!).toHaveTextContent(expected[m.id]);
    }
    // "Seen by" names everyone the same way.
    const seenBy = screen.getByTestId("chat-seen-by");
    for (const name of Object.values(expected)) expect(seenBy.getAttribute("title")).toContain(name);

    // No id, no e-mail, no phone number anywhere in the thread.
    const text = `${screen.getByTestId("chat-message-list").textContent} ${seenBy.getAttribute("title")}`;
    for (const id of [WORKER, ADMIN, UNNAMED, GONE]) expect(text).not.toContain(id.slice(0, 8));
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\d[\d .]{7,}\d/);
  });
});
