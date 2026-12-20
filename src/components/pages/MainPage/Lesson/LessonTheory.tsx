import React, { Suspense, lazy, useEffect, useState } from 'react';
import { HiChevronDown } from 'react-icons/hi';
import cn from 'clsx';

const importMarkdown = () => import('./TheoryMarkdown.tsx');
const TheoryMarkdown = lazy(importMarkdown);

interface Props {
  lessonPath: string | null;
}

const loadTheory = async (lessonPath: string) => {
  const response = await fetch(`${import.meta.env.BASE_URL}${lessonPath}/theory.md`, {
    headers: { Accept: 'text/markdown, text/plain' },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Failed to load theory: ${response.status}`);
  // Dev server answers unknown paths with index.html.
  if (response.headers.get('Content-Type')?.includes('text/html')) return null;
  const text = await response.text();
  return text.trim() ? text : null;
};

const LessonTheory = ({ lessonPath }: Props) => {
  const [theory, setTheory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;
    setTheory(null);
    setExpanded(false);
    if (!lessonPath) return;
    loadTheory(lessonPath).then(
      (text) => {
        if (!active) return;
        setTheory(text);
        // Load the renderer in advance so opening the block does not wait for it.
        if (text) importMarkdown().catch(() => {});
      },
      (error: unknown) => console.error('Error loading lesson theory:', error),
    );
    return () => {
      active = false;
    };
  }, [lessonPath]);

  useEffect(() => {
    if (expanded) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), 250);
    return () => clearTimeout(timer);
  }, [expanded]);

  if (!theory) return null;

  return (
    <div className="mx-auto my-8 max-w-[800px] overflow-hidden rounded-lg border border-gray3">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="lesson-theory"
        className="flex w-full items-center justify-between bg-white p-4 text-left font-semibold hover:bg-light-gray5 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-blue2"
        onClick={() => setExpanded(!expanded)}
      >
        Теория
        <HiChevronDown
          className={cn('transition-transform duration-200 motion-reduce:transition-none', {
            'rotate-180': expanded,
          })}
          aria-hidden="true"
        />
      </button>
      <div
        id="lesson-theory"
        aria-hidden={!expanded}
        ref={(element) => element?.toggleAttribute('inert', !expanded)}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-in-out motion-reduce:transition-none',
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          {(expanded || mounted) && (
            <div className="prose max-w-none border-t border-gray3 bg-white p-4 prose-headings:text-black prose-h1:mb-4 prose-h1:text-2xl prose-table:my-4 prose-th:bg-light-gray5 prose-th:p-2 prose-td:p-2">
              <Suspense fallback={null}>
                <TheoryMarkdown text={theory} />
              </Suspense>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LessonTheory;
