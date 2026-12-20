import React from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const TheoryMarkdown = ({ text }: { text: string }) => (
  <Markdown
    remarkPlugins={[remarkGfm]}
    components={{
      table: ({ children }) => (
        <div className="overflow-x-auto">
          <table>{children}</table>
        </div>
      ),
    }}
  >
    {text}
  </Markdown>
);

export default TheoryMarkdown;
