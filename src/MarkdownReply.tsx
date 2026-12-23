import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

// Model output is untrusted. No raw HTML, embedded images, or non-HTTPS URLs.
export default function MarkdownReply({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return <div className="alpha-message markdown-reply" aria-live={streaming ? "off" : undefined}>
    <Markdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      disallowedElements={["img"]}
      urlTransform={safeUrl}
      components={{
        a: ({ href, children }) => href
          ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
          : <span>{children}</span>,
        table: ({ children }) => <div className="markdown-table" tabIndex={0} role="region" aria-label="Response table"><table>{children}</table></div>,
      }}
    >{text}</Markdown>
  </div>;
}
