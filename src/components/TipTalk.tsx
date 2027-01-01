import type { TipMessage } from "@/lib/tipQuestions";

/** What was asked and answered about a tip, the oldest first. `names`: for admins, who wrote it. */
export default function TipTalk({ messages, names }: { messages: TipMessage[]; names?: boolean }) {
  return (
    <ul className="space-y-2">
      {messages.map((m) => (
        <li key={m.id} className={`rounded-xl px-3.5 py-2 leading-snug ${m.admin ? "bg-sand" : "bg-[#f4f4f3]"}`}>
          <p className="text-[15px] break-words text-muted">{names ? m.author : m.admin ? "An admin" : "You"}, {m.when}</p>
          <p className="break-words whitespace-pre-line">{m.text}</p>
        </li>
      ))}
    </ul>
  );
}
