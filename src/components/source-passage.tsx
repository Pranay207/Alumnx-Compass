"use client";

import { useId } from "react";
import { sourceBlocks } from "@/lib/source-preview";
import type { Source } from "@/lib/types";

export function SourcePassage({ source }: { source: Source }) {
  const id = useId();
  return (
    <div className="source-content" role="region" aria-label="Source passage" tabIndex={0}>
      {sourceBlocks(source).map((block, index) => {
        if (block.kind === "paragraph") return <p key={index}>{block.text}</p>;
        if (block.kind === "list") return (
          <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
        );
        return (
          <table className="source-table" role="table" key={index}>
            <thead role="rowgroup">
              <tr role="row">
                {block.headers.map((header, column) => (
                  <th id={`${id}-${index}-${column}`} role="columnheader" scope="col" key={column}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {block.rows.map((row, rowIndex) => (
                <tr role="row" key={rowIndex}>
                  {row.map((cell, column) => (
                    <td role="cell" headers={`${id}-${index}-${column}`} data-label={block.headers[column]} key={column}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
