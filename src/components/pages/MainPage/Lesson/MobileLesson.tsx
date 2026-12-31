import React, {
  CSSProperties,
  PointerEvent,
  RefObject,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { HiOutlineStar, HiStar, HiX } from 'react-icons/hi';
import { TbVolume, TbVolume3 } from 'react-icons/tb';
import cn from 'clsx';
import Button from '@/components/common/Button/Button.tsx';
import { Translation } from '@/types';
import { isMobileDevice } from '@/utils/device.ts';
import { playFavoriteCue } from '@/utils/favoriteCue.ts';
import { GamepadAction } from '@/utils/gamepad.ts';
import { KeyboardPressGuard } from '@/utils/pressGuard.ts';
import { ArrowKey, SentenceSelection } from './navigation.ts';

export type SlideDirection = 'forward' | 'backward';

export interface MobileLessonControls {
  handleGamepad: (action: GamepadAction) => boolean;
  prepareTransition: (direction: SlideDirection) => void;
}

interface Props {
  acceptKeyboardPress: KeyboardPressGuard;
  lessonTitle: string;
  position: number;
  total: number;
  autoPlay: boolean;
  onToggleAutoPlay: () => void;
  dialogRef: RefObject<HTMLDialogElement>;
  controlsRef: RefObject<MobileLessonControls>;
  phrase: Translation | null;
  sourceLanguage: SentenceSelection['column'];
  revealed: boolean;
  favorite: boolean;
  onToggleFavorite: () => void;
  onArrow: (key: ArrowKey) => void;
  onSwipe: (key: ArrowKey) => void;
  onReplay: () => void;
  onRestart: () => void;
  onToggleDictionary: () => void;
  onAdjacentLesson?: (direction: number) => void;
  onReady?: () => void;
  onReveal: () => void;
  onClose: () => void;
  onRetryAudio?: () => void;
}

const getScreenAngle = () =>
  globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation;

const headerButton =
  'pointer-events-auto flex min-h-11 min-w-11 touch-manipulation items-center justify-center rounded text-gray4 focus-visible:outline-blue2';

const DOUBLE_TAP_MS = 300;
// A mouse click may shift slightly and select a letter; it must still count as a click.
const CLICK_SLOP_PX = 4;

const getSelectedText = () => globalThis.getSelection?.()?.toString() ?? '';

const MobileLesson = ({
  acceptKeyboardPress,
  lessonTitle,
  position,
  total,
  autoPlay,
  onToggleAutoPlay,
  dialogRef,
  controlsRef,
  phrase,
  sourceLanguage,
  revealed,
  favorite,
  onToggleFavorite,
  onArrow,
  onSwipe,
  onReplay,
  onRestart,
  onToggleDictionary,
  onAdjacentLesson,
  onReady,
  onReveal,
  onClose,
  onRetryAudio,
}: Props) => {
  const start = useRef<{
    id: number;
    x: number;
    y: number;
    angle: number | undefined;
    selection: string;
  } | null>(null);
  const lastTap = useRef<number | null>(null);
  const phraseButton = useRef<HTMLDivElement>(null);
  const hasPhrase = phrase !== null;
  const swipeable = isMobileDevice();
  useEffect(() => {
    if (hasPhrase) phraseButton.current?.focus();
  }, [hasPhrase]);
  useEffect(() => {
    lastTap.current = null;
  }, [phrase]);
  const targetLanguage = sourceLanguage === 'ru' ? 'en' : 'ru';
  const previous = useRef({ phrase, revealed });
  const incoming = useRef<HTMLSpanElement>(null);
  const motion = useRef({ direction: 'forward' as SlideDirection, offset: 0 });
  const [transition, setTransition] = useState<{
    id: number;
    direction: SlideDirection;
    offset: number;
    outgoing: { phrase: Translation; revealed: boolean } | null;
  }>({ id: 0, ...motion.current, outgoing: null });

  if (previous.current.phrase !== phrase) {
    const outgoing = previous.current.phrase
      ? { phrase: previous.current.phrase, revealed: previous.current.revealed }
      : null;
    previous.current = { phrase, revealed };
    setTransition({
      id: transition.id + 1,
      ...motion.current,
      outgoing: phrase ? outgoing : null,
    });
  } else {
    previous.current.revealed = revealed;
  }

  const renderPhrase = (item: Translation, isRevealed: boolean) => (
    <>
      <span lang={sourceLanguage}>{item[sourceLanguage]}</span>
      <span className="relative block text-blue1">
        <span
          lang={targetLanguage}
          aria-hidden={!isRevealed}
          className={cn(!isRevealed && 'select-none opacity-0')}
        >
          {item[targetLanguage]}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'absolute -inset-0.5 rounded-sm bg-gray5',
            isRevealed && 'pointer-events-none opacity-0 transition-opacity',
          )}
        />
      </span>
    </>
  );

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    start.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      angle: getScreenAngle(),
      // A mouse press drops the old selection, while a touch keeps it until the tap ends.
      selection: event.pointerType === 'mouse' ? '' : getSelectedText(),
    };
    if (swipeable) event.currentTarget.setPointerCapture(event.pointerId);
  };

  useImperativeHandle(controlsRef, () => ({
    prepareTransition(direction) {
      const item = incoming.current;
      const offset =
        transition.outgoing && item?.parentElement
          ? item.getBoundingClientRect().left - item.parentElement.getBoundingClientRect().left
          : 0;
      motion.current = { direction, offset };
    },
    handleGamepad(action) {
      const dialog = dialogRef.current;
      if (!dialog?.open) return false;
      switch (action) {
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown':
          onArrow(action);
          break;
        case 'replay':
          onReplay();
          break;
        case 'restart':
          onRestart();
          break;
        case 'toggleDictionary':
          onToggleDictionary();
          break;
        case 'previousLesson':
        case 'nextLesson':
          onAdjacentLesson?.(action === 'nextLesson' ? 1 : -1);
          break;
      }
      return true;
    },
  }));

  // Every tap must reveal immediately; never delay it to wait for a possible double tap.
  const onTap = () => {
    onReveal();
    if (!swipeable) return;
    const now = performance.now();
    if (lastTap.current !== null && now - lastTap.current <= DOUBLE_TAP_MS) {
      lastTap.current = null;
      if (!favorite) playFavoriteCue();
      onToggleFavorite();
    } else {
      lastTap.current = now;
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = start.current;
    if (gesture?.id !== event.pointerId) return;
    start.current = null;
    // Pointer coordinates follow the viewport, so a rotation invalidates the starting point.
    if (gesture.angle !== getScreenAngle()) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const selection = getSelectedText();
    if (
      selection &&
      selection !== gesture.selection &&
      (event.pointerType !== 'mouse' || Math.hypot(dx, dy) >= CLICK_SLOP_PX)
    ) {
      lastTap.current = null;
      return;
    }
    const horizontal = Math.abs(dx) > Math.abs(dy);
    if (Math.abs(horizontal ? dx : dy) < 24) {
      onTap();
      return;
    }
    lastTap.current = null;
    if (!swipeable) return;
    if (horizontal) onSwipe(dx < 0 ? 'ArrowRight' : 'ArrowLeft');
    else onSwipe(dy < 0 ? 'ArrowDown' : 'ArrowUp');
  };

  useLayoutEffect(() => {
    onReady?.();
  }, [onReady]);

  return (
    <dialog
      ref={dialogRef}
      data-gamepad=""
      aria-label="TV-режим"
      onKeyDown={(event) => {
        const { key } = event;
        if (
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.nativeEvent?.isComposing
        )
          return;
        if (event.shiftKey) {
          if (key === 'ArrowLeft' || key === 'ArrowRight') {
            event.preventDefault();
            if (!event.repeat && acceptKeyboardPress(event))
              onAdjacentLesson?.(key === 'ArrowRight' ? 1 : -1);
          }
          return;
        }
        const action =
          event.code === 'KeyV'
            ? onToggleDictionary
            : key === 'Escape'
              ? onRestart
              : (key === ' ' || key === 'Enter') && event.target === phraseButton.current
                ? onReplay
                : null;
        if (action) {
          event.preventDefault();
          if (!event.repeat && acceptKeyboardPress(event)) action();
          return;
        }
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown')
          return;
        event.preventDefault();
        if (acceptKeyboardPress(event)) onArrow(key);
      }}
      onClose={onClose}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden overscroll-none bg-white p-0"
    >
      <p className="pointer-events-none absolute left-5 top-4 m-0 text-sm text-gray3">
        {lessonTitle}
      </p>
      <div className="pointer-events-none absolute right-4 top-4 z-10 flex flex-wrap items-center justify-end gap-2">
        {onRetryAudio && (
          <Button
            intent="outline"
            className="pointer-events-auto min-h-11 touch-manipulation"
            onClick={onRetryAudio}
          >
            Включить звук
          </Button>
        )}
        {phrase && (
          <span className="whitespace-nowrap text-sm text-gray3">
            {position} / {total}
          </span>
        )}
        <button
          type="button"
          className={headerButton}
          aria-label="Автоматическая озвучка"
          aria-pressed={autoPlay}
          // Keep focus on the phrase so that its keyboard controls continue to work.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleAutoPlay}
        >
          {autoPlay ? (
            <TbVolume size={24} aria-hidden="true" />
          ) : (
            <TbVolume3 size={24} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={headerButton}
          aria-label="Выйти"
          onClick={() => dialogRef.current?.close()}
        >
          <HiX size={24} aria-hidden="true" />
        </button>
      </div>
      {phrase && (
        // Browsers do not allow selecting text inside a native button.
        <div
          ref={phraseButton}
          role="button"
          tabIndex={0}
          className={cn(
            'flex h-full w-full touch-none select-text items-center justify-center py-16 text-center focus-visible:outline focus-visible:-outline-offset-4 focus-visible:outline-blue2',
            swipeable ? 'px-5' : 'px-20',
          )}
          aria-describedby="mobile-lesson-help"
          onMouseDown={(event) => {
            // A double tap toggles the favorite and must not highlight a word.
            if (swipeable && event.detail > 1) event.preventDefault();
          }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onLostPointerCapture={(event) => {
            if (start.current?.id === event.pointerId) start.current = null;
          }}
          onClick={(event) => {
            if (event.detail === 0) onReveal();
          }}
        >
          <span
            style={{ '--phrase-start': `${transition.offset}px` } as CSSProperties}
            className={cn(
              'relative block w-full max-w-2xl text-xl leading-snug sm:text-3xl',
              transition.direction === 'backward' && 'mobile-phrase-reverse',
            )}
          >
            {transition.outgoing && (
              <span
                key={`out-${transition.id}`}
                aria-hidden="true"
                className="mobile-phrase-out absolute inset-0 flex select-none flex-col justify-center gap-6 break-words"
                onAnimationEnd={() => setTransition((current) => ({ ...current, outgoing: null }))}
              >
                {renderPhrase(transition.outgoing.phrase, transition.outgoing.revealed)}
              </span>
            )}
            <span
              key={transition.id}
              ref={incoming}
              className={cn(
                'flex flex-col gap-6 break-words',
                transition.outgoing && 'mobile-phrase-in',
              )}
            >
              {renderPhrase(phrase, revealed)}
            </span>
            <span className="sr-only select-none">
              {revealed ? 'Повторить перевод' : 'Показать перевод'}
            </span>
          </span>
        </div>
      )}
      {phrase &&
        !swipeable &&
        (
          [
            ['ArrowLeft', 'Предыдущая фраза', 'left-0', 'M32 4 4 46 32 88'],
            ['ArrowRight', 'Следующая фраза', 'right-0', 'M4 4 32 46 4 88'],
          ] as const
        ).map(([key, label, side, path]) => (
          <button
            key={key}
            type="button"
            className={cn(
              'absolute top-1/2 z-10 -translate-y-1/2 rounded px-5 py-2 focus-visible:outline-blue2',
              side,
            )}
            aria-label={label}
            // Keep focus on the phrase so that its keyboard controls continue to work.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSwipe(key)}
          >
            <svg
              width={36}
              height={92}
              viewBox="0 0 36 92"
              fill="none"
              stroke="currentColor"
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-gray5"
              aria-hidden="true"
            >
              <path d={path} />
            </svg>
          </button>
        ))}
      {phrase && (
        <button
          type="button"
          className="absolute bottom-4 right-4 z-10 flex min-h-11 min-w-11 touch-manipulation items-center justify-center rounded focus-visible:outline-blue2"
          aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-pressed={favorite}
          // Keep focus on the phrase so that its keyboard controls continue to work.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleFavorite}
        >
          {favorite ? (
            <HiStar size={24} className="text-orange5 opacity-50" aria-hidden="true" />
          ) : (
            <HiOutlineStar size={24} className="text-gray4" aria-hidden="true" />
          )}
        </button>
      )}
      <p id="mobile-lesson-help" className="sr-only">
        Стрелка вправо сначала показывает перевод, затем переключает на следующую фразу. Стрелка
        влево идёт в обратном порядке, включая переводы. Стрелки вверх и вниз переходят между
        строками на том же языке.
      </p>
    </dialog>
  );
};

export default MobileLesson;
