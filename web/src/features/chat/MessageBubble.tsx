import ReactMarkdown from "react-markdown";
import { cn } from "../../lib/utils";

type MessageBubbleProps = {
  message: {
    role: "user" | "assistant";
    content: string;
    streaming?: boolean;
  };
};

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <article className={cn("flex flex-col gap-1.5", isUser ? "items-end" : "items-start")} aria-label={isUser ? "You" : "Coach"}>
      <p className={cn("px-1 text-[9px] font-bold uppercase tracking-[0.16em]", isUser ? "text-subtle" : "text-ember")}>
        {isUser ? "You" : "Coach"}
      </p>
      <div
        aria-busy={message.streaming || undefined}
        className={cn(
          "max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-card sm:max-w-[85%]",
          isUser
            ? "rounded-br-md bg-pine text-white"
            : "rounded-bl-md border border-line/80 bg-surface text-ink",
          message.streaming && "opacity-75",
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : (
          <div className="prose prose-sm max-w-none break-words prose-headings:font-display prose-headings:text-2xl prose-headings:text-ink prose-p:my-1 prose-p:leading-6 prose-li:my-0.5 prose-li:marker:text-ember prose-strong:font-semibold prose-strong:text-ink prose-code:break-words prose-code:text-pine prose-pre:max-w-full prose-pre:overflow-x-auto prose-pre:bg-pine prose-pre:text-white">
            <ReactMarkdown>{message.content}</ReactMarkdown>
          </div>
        )}
      </div>
    </article>
  );
}
