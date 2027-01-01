import ReactMarkdown, { type Components } from "react-markdown";

const CITATION_PREFIX = "#source-";
const CODE_OR_CITATION =
  /(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\[S(\d+)\]/g;

/** Turns [S1] markers outside code into links that AnswerText renders as buttons. */
function linkCitations(text: string): string {
  return text.replace(
    CODE_OR_CITATION,
    (match, code: string | undefined, number: string | undefined) =>
      code !== undefined ? match : `[${number}](${CITATION_PREFIX}${number})`
  );
}

// Images and other links are left out on purpose: text from an uploaded document could use
// them to send data to another site.
const ALLOWED_ELEMENTS = [
  "a",
  "blockquote",
  "br",
  "code",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "strong",
  "ul",
];

function Heading({ children }: { children?: React.ReactNode }) {
  return <p className="pt-1 font-medium text-ink">{children}</p>;
}

const TEXT_COMPONENTS: Components = {
  h1: Heading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  ul: ({ children }) => (
    <ul className="list-disc space-y-1.5 pl-5">{children}</ul>
  ),
  ol: ({ children, start }) => (
    <ol start={start} className="list-decimal space-y-1.5 pl-5">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="space-y-2 pl-1">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-medium text-ink">{children}</strong>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-border-strong pl-3">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg border border-border-subtle bg-canvas p-3 font-mono text-xs leading-relaxed text-ink [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="break-words rounded border border-border-subtle bg-canvas px-1 py-0.5 font-mono text-xs text-ink">
      {children}
    </code>
  ),
};

interface AnswerTextProps {
  text: string;
  onCitationClick?: (number: number) => void;
}

/** Renders a safe subset of Markdown from the AI service. */
export function AnswerText({ text, onCitationClick }: AnswerTextProps) {
  return (
    <div className="space-y-3 break-words text-sm leading-relaxed text-ink-secondary">
      <ReactMarkdown
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        components={{
          ...TEXT_COMPONENTS,
          a: ({ href, children }) => {
            if (!onCitationClick || !href?.startsWith(CITATION_PREFIX)) {
              return <>{children}</>;
            }
            const number = Number(href.slice(CITATION_PREFIX.length));
            return (
              <button
                type="button"
                onClick={() => onCitationClick(number)}
                aria-label={`Go to source ${number}`}
                className="mx-0.5 inline-flex h-[18px] min-w-[18px] cursor-pointer items-center justify-center rounded border border-border-strong bg-surface-elevated px-1 align-text-bottom font-mono text-[11px] text-accent transition-colors duration-150 hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {number}
              </button>
            );
          },
        }}
      >
        {linkCitations(text)}
      </ReactMarkdown>
    </div>
  );
}
