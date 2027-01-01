"use client";

import { Children, isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function childrenOf(value: ReactNode): ReactNode[] {
  return isValidElement<{ children?: ReactNode }>(value)
    ? Children.toArray(value.props.children) : [];
}

// The cards reuse the rendered table cells, including links and emphasis.
// No facts are extracted, rewritten or added by the presentation layer.
function ComparisonTable({ children }: { children?: ReactNode }) {
  const sections = Children.toArray(children);
  const head = sections.find((section) => isValidElement(section) && section.type === "thead");
  const body = sections.find((section) => isValidElement(section) && section.type === "tbody");
  const headers = childrenOf(childrenOf(head)[0]);
  const rows = childrenOf(body).map(childrenOf);
  const cards = headers.length > 1 && rows.length > 0;
  return (
    <div className={`answer-comparison ${cards ? "has-cards" : ""}`}>
      <div className="answer-table-scroll" role="region" aria-label="Comparison table" tabIndex={0}>
        <table>{children}</table>
      </div>
      {cards && (
        <div className="answer-comparison-cards" aria-label="Comparison details">
          {rows.map((cells, index) => (
            <article key={index}>
              <h4>{childrenOf(cells[0])}</h4>
              <dl>
                {cells.slice(1).map((cell, column) => (
                  <div key={column}>
                    <dt>{childrenOf(headers[column + 1])}</dt>
                    <dd>{childrenOf(cell)}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnswerMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
      a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
      table: ComparisonTable,
    }}>
      {children}
    </ReactMarkdown>
  );
}
