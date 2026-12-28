import React from 'react';
import type { OutlineNode } from '../types/layout.ts';

export interface OutlineDrawerProps {
  open: boolean;
  items: readonly OutlineNode[];
  activePage: number;
  onSelectPage: (pageNumber: number) => void;
  onClose: () => void;
}

const OutlineList: React.FC<{
  nodes: readonly OutlineNode[];
  activePage: number;
  onSelectPage: (pageNumber: number) => void;
}> = ({ nodes, activePage, onSelectPage }) => (
  <ul className="outline-list">
    {nodes.map((node, idx) => (
      <li key={`${node.title}-${idx}`}>
        <button
          type="button"
          className={`outline-item-btn ${node.pageNumber === activePage ? 'is-active' : ''}`}
          disabled={node.pageNumber === null}
          onClick={() => {
            if (node.pageNumber !== null) onSelectPage(node.pageNumber);
          }}
        >
          <span className="outline-item-title">{node.title}</span>
          {node.pageNumber !== null && (
            <span className="outline-item-page">{node.pageNumber}</span>
          )}
        </button>
        {node.children.length > 0 && (
          <OutlineList
            nodes={node.children}
            activePage={activePage}
            onSelectPage={onSelectPage}
          />
        )}
      </li>
    ))}
  </ul>
);

export const OutlineDrawer: React.FC<OutlineDrawerProps> = ({
  open,
  items,
  activePage,
  onSelectPage,
  onClose,
}) => {
  if (!open) return null;

  return (
    <aside
      className="outline-drawer"
      role="navigation"
      aria-label="Table of contents"
      data-testid="outline-drawer"
    >
      <div className="outline-header">
        <h2>Contents</h2>
        <button
          type="button"
          className="toolbar-btn"
          onClick={onClose}
          aria-label="Close table of contents"
        >
          Close
        </button>
      </div>
      {items.length === 0 ? (
        <p className="outline-empty">This PDF does not include an outline or bookmarks.</p>
      ) : (
        <OutlineList
          nodes={items}
          activePage={activePage}
          onSelectPage={(p) => {
            onSelectPage(p);
            onClose();
          }}
        />
      )}
    </aside>
  );
};
