import React from 'react';
import * as hiIcons from 'react-icons/hi';
import * as tbIcons from 'react-icons/tb';
import TestRenderer from 'react-test-renderer';
import reactUse from 'react-use';
import cn from 'clsx';
import { shuffle } from 'lodash-es';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { afterEach, beforeEach } from 'node:test';
import ts from 'typescript';
import { mockClock } from './helpers/clock.mjs';

const { act, create } = TestRenderer;
const { usePrevious } = reactUse;
const loadModule = async (path, dependencies = {}) => {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source.replaceAll('import.meta.env.BASE_URL', "'/'"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (name) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    module,
    module.exports,
  );
  return module.exports;
};

const played = [];
const created = [];
globalThis.Audio = class extends EventTarget {
  constructor(url) {
    super();
    this.url = this.src = url;
    this.paused = false;
    created.push(this);
  }
  play() {
    played.push(this);
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
  load() {}
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { connection: { saveData: false } },
});
const documentListeners = new Map();
globalThis.document = {
  addEventListener(name, listener) {
    if (!documentListeners.has(name)) documentListeners.set(name, new Set());
    documentListeners.get(name).add(listener);
  },
  removeEventListener(name, listener) {
    documentListeners.get(name)?.delete(listener);
  },
  querySelector: () => null,
};
const taskResponse = () => ({
  ok: true,
  json: async () => [
    { id: 1, ru: { text: 'Привет', audio: true }, en: { text: 'Hello', audio: true } },
    { id: 2, ru: { text: 'Пока', audio: true }, en: { text: 'Bye', audio: true } },
  ],
});
const withoutDictionary = async (url) =>
  url.endsWith('/words.json') ? { ok: false, status: 404 } : taskResponse();
globalThis.fetch = withoutDictionary;
const withDictionary = async (url) =>
  url.endsWith('/words.json')
    ? {
        ok: true,
        json: async () => [
          {
            id: 1,
            ru: { text: 'кот', audio: true },
            en: { text: 'cat', audio: true, transcription: 'kæt' },
          },
          { id: 2, ru: { text: 'собака', audio: true }, en: { text: 'dog', audio: true } },
        ],
      }
    : taskResponse();
const storage = {
  loadFavoriteTranslations: async () => [],
  loadLastOpenSentences: async () => [],
  saveFavoriteTranslations: async () => {},
  saveLastOpenSentences: async () => {},
};
const Button = await loadModule('../src/components/common/Button/Button.tsx', {
  react: React,
  clsx: cn,
});
const navigation = await loadModule('../src/components/pages/MainPage/Lesson/navigation.ts');
const audioCache = await loadModule('../src/components/pages/MainPage/Lesson/audioCache.ts');
const pressGuard = await loadModule('../src/utils/pressGuard.ts');
const audioPrediction = await loadModule(
  '../src/components/pages/MainPage/Lesson/audioPrediction.ts',
);
let favoriteCues = 0;
const device = await loadModule('../src/utils/device.ts');
const MobileLesson = await loadModule('../src/components/pages/MainPage/Lesson/MobileLesson.tsx', {
  react: React,
  'react-icons/hi': hiIcons,
  'react-icons/tb': tbIcons,
  '@/utils/device.ts': device,
  '@/utils/favoriteCue.ts': { playFavoriteCue: () => favoriteCues++ },
  clsx: cn,
  '@/components/common/Button/Button.tsx': Button,
});
const lodash = { shuffle };
const lessonDependencies = {
  react: React,
  '@tauri-apps/api/core': { isTauri: () => false },
  'react-icons/hi': hiIcons,
  'react-icons/tb': tbIcons,
  'react-use': { usePrevious },
  clsx: cn,
  'lodash-es': lodash,
  '@/components/common/Button/Button.tsx': Button,
  '@/components/common/FullPageSpinner/FullPageSpinner.tsx': () => null,
  '@/utils/ProgressContext.ts': { useProgressStorage: () => storage },
  '@/utils/device.ts': device,
  './LessonTheory.tsx': () => null,
  './MobileLesson.tsx': MobileLesson,
  './navigation.ts': navigation,
  './audioCache.ts': audioCache,
  './audioPrediction.ts': audioPrediction,
};
const lessonModule = '../src/components/pages/MainPage/Lesson/Lesson.tsx';
const { default: Lesson } = await loadModule(lessonModule, lessonDependencies);
let renderer;
let controls;
let inputTime;

beforeEach((t) => {
  inputTime = 0;
  t.mock.method(performance, 'now', () => inputTime);
});
afterEach(() => {
  act(() => renderer?.unmount());
  played.length = 0;
  created.length = 0;
  navigator.connection.saveData = false;
  document.hidden = false;
  globalThis.fetch = withoutDictionary;
});

const renderLesson = async (
  sourceLanguage = 'ru',
  resetOnLessonEnd = false,
  createNodeMock,
  LessonComponent = Lesson,
) => {
  controls = React.createRef();
  const acceptKeyboardPress = pressGuard.createKeyboardPressGuard();
  const Session = () => {
    const [tvAutoPlay, onTvAutoPlayChange] = React.useState(true);
    const [language, setLanguage] = React.useState(sourceLanguage);
    return React.createElement(LessonComponent, {
      ref: controls,
      acceptKeyboardPress,
      course: 'titan',
      lesson: '1',
      settings: { sourceLanguage: language, autoPlayOnReveal: true, tvAutoPlay, resetOnLessonEnd },
      onTvAutoPlayChange,
      onSwapDirection: () => setLanguage((value) => (value === 'ru' ? 'en' : 'ru')),
    });
  };
  await act(async () => {
    renderer = create(React.createElement(Session), { createNodeMock });
  });
};
const button = (label, index = 0) =>
  renderer.root.findAllByType('button').filter((item) => item.children.includes(label))[index];
const reveals = () => renderer.root.findAllByProps({ 'aria-label': 'Открыть перевод' });
const sentences = () => renderer.root.findAll((item) => item.props['data-sentence']);
const clickCell = (idx, detail = 1) => sentences()[idx].parent.props.onClick({ detail });
const dictionary = () => renderer.root.findAllByProps({ 'aria-controls': 'lesson-dictionary' });
const pressTvKey = (key, { elapsed = 100, ...options } = {}) => {
  inputTime += elapsed;
  renderer.root.findByType('dialog').props.onKeyDown({
    key,
    nativeEvent: {},
    preventDefault() {},
    ...options,
  });
};

const pressLessonKey = (key, { elapsed = 100, ...options } = {}) => {
  inputTime += elapsed;
  const event = {
    key,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...options,
  };
  for (const listener of documentListeners.get('keydown') || []) listener(event);
};

test('keyboard lesson controls ignore bounce while keeping arrow autorepeat', async (t) => {
  globalThis.fetch = withDictionary;
  globalThis.HTMLElement = class {};
  t.after(() => delete globalThis.HTMLElement);
  await renderLesson();
  await act(async () => pressLessonKey('ArrowRight'));
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  const before = played.length;
  await act(async () => pressLessonKey('ArrowRight', { elapsed: 20 }));
  assert.equal(played.length, before);
  await act(async () => pressLessonKey('ArrowRight', { elapsed: 80 }));
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  await act(async () => pressLessonKey('ArrowRight', { elapsed: 5, repeat: true }));
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  for (const [key, options] of [
    ['Enter', {}],
    [' ', {}],
    ['Escape', {}],
    ['м', { code: 'KeyV' }],
  ]) {
    await act(async () => pressLessonKey(key, options));
    const count = played.length;
    await act(async () => pressLessonKey(key, { ...options, elapsed: 20 }));
    assert.equal(played.length, count, key);
  }
});

test('all TV keyboard controls reject bounce and allow separate buttons and later taps', () => {
  const calls = [];
  const phraseNode = { focus() {} };
  act(() => {
    renderer = create(
      React.createElement(MobileLesson.default, {
        acceptKeyboardPress: pressGuard.createKeyboardPressGuard(),
        dialogRef: { current: null },
        controlsRef: { current: null },
        phrase: { ru: 'Привет', en: 'Hello' },
        sourceLanguage: 'ru',
        revealed: false,
        onArrow: (key) => calls.push(key),
        onReplay: () => calls.push('replay'),
        onRestart: () => calls.push('restart'),
        onToggleDictionary: () => calls.push('dictionary'),
        onAdjacentLesson: (direction) => calls.push(direction),
      }),
      { createNodeMock: () => phraseNode },
    );
  });
  for (const [key, options, expected] of [
    ['ArrowRight', {}, 'ArrowRight'],
    ['ArrowLeft', {}, 'ArrowLeft'],
    ['ArrowUp', {}, 'ArrowUp'],
    ['ArrowDown', {}, 'ArrowDown'],
    ['Enter', { target: phraseNode }, 'replay'],
    [' ', { target: phraseNode }, 'replay'],
    ['Escape', {}, 'restart'],
    ['м', { code: 'KeyV' }, 'dictionary'],
    ['ArrowRight', { shiftKey: true }, 1],
    ['ArrowLeft', { shiftKey: true }, -1],
  ]) {
    const before = calls.length;
    act(() => pressTvKey(key, { ...options, elapsed: 0 }));
    act(() => pressTvKey(key, { ...options, elapsed: 20 }));
    act(() => pressTvKey(key, { ...options, elapsed: 79 }));
    assert.deepEqual(calls.slice(before), [expected], key);
    act(() => pressTvKey(key, { ...options, elapsed: 1 }));
    assert.deepEqual(calls.slice(before), [expected, expected], key);
  }
});

test('TV exit closes on a click', async () => {
  let closed = 0;
  await renderLesson('ru', false, (element) =>
    element.type === 'dialog' ? { showModal() {}, close: () => closed++ } : null,
  );
  await act(async () => button('TV-режим').props.onClick());
  act(() => renderer.root.findByProps({ 'aria-label': 'Выйти' }).props.onClick());
  assert.equal(closed, 1);
});

test('TV mode shows the phrase number and toggles favorites by star and double tap', async (t) => {
  navigator.userAgent = 'Android';
  t.after(() => delete navigator.userAgent);
  const save = t.mock.method(storage, 'saveFavoriteTranslations', async () => {});
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  const tick = mockClock(t);
  const dialog = () => renderer.root.findByType('dialog');
  const star = () =>
    dialog().find((node) => node.type === 'button' && / избранн/.test(node.props['aria-label']));
  const surface = () => dialog().findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const counter = () =>
    dialog()
      .find((node) => node.type === 'span' && node.props.className?.includes('whitespace-nowrap'))
      .children.join('');
  const hidden = () => surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'];
  const press = () => {
    const pointer = {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientY: 0,
      currentTarget: { setPointerCapture() {} },
    };
    surface().props.onPointerDown({ ...pointer, clientX: 0 });
    surface().props.onPointerUp({ ...pointer, clientX: 0 });
  };
  favoriteCues = 0;
  assert.equal(dialog().findAllByType('p')[0].children.join(''), '1');
  assert.equal(counter(), '1 / 2');
  assert.equal(star().props['aria-pressed'], false);
  await act(async () => star().props.onClick());
  assert.equal(star().props['aria-pressed'], true);
  assert.equal(save.mock.calls.at(-1).arguments[0].length, 1);
  await act(async () => press());
  assert.equal(hidden(), false, 'a tap must reveal the translation without waiting');
  assert.equal(star().props['aria-pressed'], true);
  tick(301);
  await act(async () => press());
  assert.equal(star().props['aria-pressed'], true, 'slow taps are not a double tap');
  tick(100);
  await act(async () => press());
  assert.equal(star().props['aria-pressed'], false);
  assert.deepEqual(save.mock.calls.at(-1).arguments, [[]]);
  tick(100);
  await act(async () => press());
  assert.equal(star().props['aria-pressed'], false, 'a third tap must not toggle again');
  assert.equal(favoriteCues, 0, 'the star and removal must be silent');
  tick(100);
  await act(async () => press());
  assert.equal(star().props['aria-pressed'], true);
  assert.equal(favoriteCues, 1, 'adding by a double tap must be audible');
  await act(async () => pressTvKey('ArrowDown'));
  assert.equal(counter(), '2 / 2');

  navigator.userAgent = 'Windows NT 10.0';
  await act(async () => pressTvKey('ArrowUp'));
  assert.equal(star().props['aria-pressed'], true);
  await act(async () => press());
  tick(100);
  await act(async () => press());
  assert.equal(star().props['aria-pressed'], true, 'desktop has no double tap');
  await act(async () => star().props.onClick());
  assert.equal(star().props['aria-pressed'], false);
});

test('TV mode selects text instead of revealing and swipes on mobile only', async (t) => {
  let selection = '';
  globalThis.getSelection = () => ({ toString: () => selection });
  t.after(() => {
    delete globalThis.getSelection;
    delete navigator.userAgent;
  });
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  const surface = () => renderer.root.findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const hidden = () => surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'];
  const gesture = (pointerType, x, selected = selection) =>
    act(async () => {
      const pointer = {
        pointerId: 1,
        pointerType,
        isPrimary: true,
        button: 0,
        clientY: 0,
        currentTarget: { setPointerCapture() {} },
      };
      surface().props.onPointerDown({ ...pointer, clientX: 0 });
      selection = selected;
      surface().props.onPointerUp({ ...pointer, clientX: x });
    });

  navigator.userAgent = 'Windows NT 10.0';
  await gesture('mouse', -60);
  assert.equal(hidden(), true, 'desktop has no swipes');
  await gesture('mouse', 10, 'При');
  assert.equal(hidden(), true, 'a short mouse selection is not a click');

  act(() => renderer.unmount());
  navigator.userAgent = 'Android';
  selection = '';
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  await gesture('touch', 0, 'Привет');
  assert.equal(hidden(), true, 'a long press selection is not a tap');
  await gesture('touch', -60);
  assert.equal(hidden(), false, 'mobile swipes work even with an existing selection');
});

test('disabled TV autoplay stays silent until a revealed phrase is pressed', async () => {
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  const surface = () => renderer.root.findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const hidden = () => surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'];
  const sound = () => renderer.root.findByProps({ 'aria-label': 'Автоматическая озвучка' });
  const click = () => act(async () => surface().props.onClick({ detail: 0 }));
  assert.equal(sound().props['aria-pressed'], true);
  const opening = played.at(-1);
  await act(async () => sound().props.onClick());
  assert.equal(sound().props['aria-pressed'], false);
  assert.equal(opening.paused, true, 'turning the sound off stops the current phrase');

  const count = played.length;
  await click();
  assert.equal(hidden(), false);
  assert.equal(played.length, count, 'revealing is silent');
  await click();
  assert.equal(played.length, count + 1);
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  await act(async () => pressTvKey('ArrowRight'));
  await act(async () => pressTvKey('ArrowRight'));
  assert.equal(played.length, count + 1, 'navigation is silent');
  assert.equal(played.at(-1).paused, true);
  await act(async () => sound().props.onClick());
  assert.equal(played.length, count + 1);
  await act(async () => pressTvKey('ArrowLeft'));
  assert.equal(played.length, count + 2);
});

test('TV mode chevrons page phrases like swipes on desktop only', async (t) => {
  t.after(() => delete navigator.userAgent);
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  const surface = () => renderer.root.findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const source = () => surface().findAllByProps({ lang: 'ru' }).at(-1).children.join('');
  const hidden = () => surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'];
  const chevron = (label) => renderer.root.findAllByProps({ 'aria-label': label });
  const click = (label) => act(async () => chevron(label)[0].props.onClick());
  await click('Следующая фраза');
  assert.deepEqual([source(), hidden()], ['Привет', false]);
  await click('Следующая фраза');
  assert.deepEqual([source(), hidden()], ['Пока', true]);
  await click('Предыдущая фраза');
  assert.deepEqual([source(), hidden()], ['Привет', true]);

  act(() => renderer.unmount());
  navigator.userAgent = 'Android';
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(chevron('Следующая фраза').length + chevron('Предыдущая фраза').length, 0);
});

test('a slightly shifted desktop click still reveals the translation', async (t) => {
  globalThis.getSelection = () => ({ toString: () => 'П' });
  t.after(() => delete globalThis.getSelection);
  await renderLesson();
  await act(async () => button('TV-режим').props.onClick());
  const surface = () => renderer.root.findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientY: 0 };
  await act(async () => {
    surface().props.onPointerDown({ ...pointer, clientX: 0 });
    surface().props.onPointerUp({ ...pointer, clientX: 3 });
  });
  assert.equal(surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'], false);
});

test('TV mode keeps a removed favorite until exit so it can be restored', async (t) => {
  const items = [
    { ru: 'Привет', en: 'Hello' },
    { ru: 'Пока', en: 'Bye' },
  ];
  t.mock.method(storage, 'loadFavoriteTranslations', async () => items);
  await act(async () => {
    renderer = create(
      React.createElement(Lesson, {
        acceptKeyboardPress: pressGuard.createKeyboardPressGuard(),
        course: 'favorites',
        lesson: '',
        lessonTitle: '',
        settings: { sourceLanguage: 'ru', tvAutoPlay: true },
      }),
    );
  });
  const dialog = () => renderer.root.findByType('dialog');
  const star = () =>
    dialog().find((node) => node.type === 'button' && / избранн/.test(node.props['aria-label']));
  await act(async () => button('TV-режим').props.onClick());
  await act(async () => star().props.onClick());
  assert.equal(star().props['aria-pressed'], false);
  await act(async () => star().props.onClick());
  assert.equal(star().props['aria-pressed'], true);
  await act(async () => star().props.onClick());
  await act(async () => dialog().props.onClose());
  assert.deepEqual(
    sentences().map((item) => item.props.lang),
    ['ru', 'en'],
  );
});

test('TV mode enters fullscreen on mobile only and exits it when closed', async (t) => {
  navigator.userAgent = 'Mozilla/5.0 (iPhone) Mobile';
  let requests = 0;
  let exits = 0;
  const topLayer = [];
  const dialog = { showModal: () => topLayer.push('dialog') };
  document.documentElement = {
    requestFullscreen: async () => {
      requests++;
      document.fullscreenElement = document.documentElement;
      topLayer.push('fullscreen');
    },
  };
  document.exitFullscreen = async () => {
    exits++;
    document.fullscreenElement = null;
  };
  t.after(() => {
    delete document.documentElement;
    delete document.fullscreenElement;
    delete document.exitFullscreen;
    delete navigator.userAgent;
  });
  await renderLesson('en', false, (element) => (element.type === 'dialog' ? dialog : null));
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(requests, 1);
  assert.equal(topLayer.at(-1), 'dialog', 'TV dialog must appear above the fullscreen page');
  await act(async () => renderer.root.findByType('dialog').props.onClose());
  assert.equal(exits, 1);
  navigator.userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(requests, 1);
  assert.equal(topLayer.at(-1), 'dialog');
  await act(async () => renderer.root.findByType('dialog').props.onClose());
  assert.equal(exits, 1);
});

test('Android media navigation slides in the direction reported by the lesson', async (t) => {
  navigator.userAgent = 'Android';
  globalThis.window = new EventTarget();
  t.after(() => {
    act(() => renderer.unmount());
    delete globalThis.window;
    delete navigator.userAgent;
  });
  let id;
  const { default: AndroidLesson } = await loadModule(lessonModule, {
    ...lessonDependencies,
    '@tauri-apps/api/core': {
      isTauri: () => true,
      invoke: async (_, { request }) => {
        if (request.action === 'start') id = request.id;
      },
    },
  });
  await renderLesson('ru', false, undefined, AndroidLesson);
  await act(async () => button('TV-режим').props.onClick());

  const move = (idx, direction) => {
    const event = new Event('android-tv-audio');
    event.detail = { id, idx, direction, column: 'ru', revealed: false, order: [0, 1] };
    act(() => window.dispatchEvent(event));
  };
  const hasReverseSlide = () =>
    renderer.root.findAll((node) => node.props.className?.includes('mobile-phrase-reverse'))
      .length > 0;
  move(1, 'forward');
  assert.equal(hasReverseSlide(), false);
  move(0, 'backward');
  assert.equal(hasReverseSlide(), true);
  move(1, 'forward');
  assert.equal(hasReverseSlide(), false);
});

test('gamepad, keyboard and media keys navigate the same lesson controls', async (t) => {
  const gamepad = await loadModule('../src/utils/gamepad.ts', { './pressGuard.ts': pressGuard });
  const useGamepad = await loadModule('../src/utils/useGamepad.ts', {
    react: React,
    './gamepad.ts': gamepad,
  });
  const useMediaKeys = await loadModule('../src/utils/useMediaKeys.ts', {
    react: React,
    '@tauri-apps/api/core': { isTauri: () => false },
    './mediaKeys.ts': await loadModule('../src/utils/mediaKeys.ts'),
    './pressGuard.ts': pressGuard,
  });
  const settings = {
    sourceLanguage: 'ru',
    gamepadEnabled: true,
    autoPlayOnReveal: true,
    tvAutoPlay: true,
  };
  const { default: MainPage } = await loadModule('../src/components/pages/MainPage/MainPage.tsx', {
    react: React,
    'react-icons/hi': hiIcons,
    'react-icons/tb': tbIcons,
    '@/components/common/Button/Button.tsx': Button,
    '@/components/common/FullPageSpinner/FullPageSpinner.tsx': () => null,
    '@/components/common/Select/Select.tsx': () => null,
    '@/components/common/UserButton/UserButton.tsx': () => null,
    '@/components/pages/MainPage/About.tsx': () => null,
    '@/components/pages/MainPage/ControlsHelp.tsx': () => null,
    '@/components/pages/MainPage/Lesson/Lesson.tsx': { default: Lesson, __esModule: true },
    '@/components/pages/MainPage/Settings.tsx': () => null,
    '@/utils/ProgressContext.ts': {
      useProgressStorage: () => progress,
    },
    '@/utils/settings.ts': { loadSettings: () => settings },
    '@/utils/pressGuard.ts': pressGuard,
    '@/utils/useGamepad.ts': useGamepad,
    '@/utils/useMediaKeys.ts': useMediaKeys,
  });
  const progress = {
    loadLastCourse: async () => 'titan',
    loadLastLesson: async () => '1',
    saveLastLesson: async () => {},
  };
  const saveLesson = t.mock.method(progress, 'saveLastLesson');
  globalThis.fetch = withDictionary;
  let frame;
  let focused;
  let phraseNode;
  let dialogProps;
  let otherDialogOpen = false;
  let dialog;
  const makeDialog = () => ({
    open: false,
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
      dialogProps.onClose();
    },
  });
  const globals = {
    window: new EventTarget(),
    HTMLElement: class {},
    requestAnimationFrame: (callback) => (frame = callback),
    cancelAnimationFrame: () => {},
  };
  Object.assign(globalThis, globals);
  Object.assign(document, { visibilityState: 'visible', hasFocus: () => true });
  t.mock.method(document, 'querySelector', (selector) => {
    const gamepadDialog = dialog.open && 'data-gamepad' in dialogProps;
    if (otherDialogOpen) return {};
    if (dialog.open && (!selector.includes(':not') || !gamepadDialog)) return dialog;
    return null;
  });
  const pad = { connected: true, mapping: 'standard', buttons: [], axes: [0, 0] };
  navigator.getGamepads = () => [pad];
  t.after(() => {
    for (const name of Object.keys(globals)) delete globalThis[name];
    delete document.hasFocus;
    delete document.visibilityState;
    delete navigator.getGamepads;
  });
  await act(async () => {
    renderer = create(React.createElement(MainPage, { isLocal: true }), {
      createNodeMock(element) {
        if (element.type === 'dialog') {
          dialogProps = element.props;
          return (dialog = makeDialog());
        }
        if (element.props['aria-describedby'] === 'mobile-lesson-help') {
          return (phraseNode = { focus: () => (focused = true) });
        }
        return null;
      },
    });
  });
  let pollTime = -100;
  const poll = async (button, now = pollTime + 100) => {
    pollTime = now;
    pad.buttons = [];
    if (button !== undefined) pad.buttons[button] = { pressed: true };
    await act(async () => frame(now));
  };
  const surface = () => renderer.root.findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const source = () => surface().findAllByProps({ lang: 'ru' }).at(-1).children.join('');
  const hidden = () => surface().findAllByProps({ lang: 'en' }).at(-1).props['aria-hidden'];

  await act(async () => button('TV-режим').props.onClick());
  assert.equal(source(), 'Привет');
  await poll(15);
  assert.equal(source(), 'Привет', 'first gamepad Right must stay on the current phrase');
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  await poll(15, 500);
  assert.equal(source(), 'Пока', 'holding Right repeats navigation in TV mode');
  await act(async () => pressTvKey('ArrowUp'));
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  await act(async () => pressTvKey('ArrowDown'));
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => pressTvKey('Enter', { target: phraseNode }));
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await poll(0);
  assert.equal(hidden(), true, 'gamepad A must replay the source without revealing translation');
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => pressTvKey('ArrowRight'));
  assert.equal(focused, true, 'the phrase must receive focus when TV mode opens');
  await act(async () => pressTvKey('ArrowLeft'));
  assert.equal(source(), 'Пока');
  assert.equal(hidden(), true);
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => pressTvKey('ArrowLeft'));
  assert.equal(source(), 'Привет');
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  await act(async () => surface().props.onClick({ detail: 0 }));
  assert.equal(hidden(), false);

  otherDialogOpen = true;
  await poll(15);
  assert.equal(source(), 'Привет');
  otherDialogOpen = false;
  await poll(15);
  assert.equal(source(), 'Привет', 'held controls must wait for release after a modal');
  await poll();
  await poll(15);
  assert.equal(source(), 'Пока');
  await poll(8);
  assert.match(played.at(-1).url, /words_001_ru\.m4a$/);
  await act(async () => pressTvKey('v', { code: 'KeyV' }));
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  let finishLoading;
  globalThis.fetch = (url) =>
    url.endsWith('/titan/2/tasks.json')
      ? new Promise((resolve) => {
          finishLoading = () => resolve(taskResponse());
        })
      : withDictionary(url);
  await poll(5);
  assert.deepEqual(saveLesson.mock.calls.at(-1).arguments, ['titan', '2']);
  assert.equal(renderer.root.findAllByProps({ 'data-tv-loading': '' }).length, 1);
  await act(async () => finishLoading());
  assert.equal(dialog.open, true);
  assert.equal(renderer.root.findAllByProps({ 'data-tv-loading': '' }).length, 0);
  assert.match(played.at(-1).url, /lesson-next\.wav$/);
  await act(async () => played.at(-1).onended());
  assert.match(played.at(-1).url, /titan\/2\/audio\/tasks_001_ru\.m4a$/);
  await act(async () => pressTvKey('ArrowLeft', { shiftKey: true }));
  assert.deepEqual(saveLesson.mock.calls.at(-1).arguments, ['titan', '1']);
  assert.equal(dialog.open, true);
  assert.match(played.at(-1).url, /lesson-previous\.wav$/);
  await act(async () => played.at(-1).onended());
  assert.match(played.at(-1).url, /titan\/1\/audio\/tasks_001_ru\.m4a$/);
  const saved = saveLesson.mock.calls.length;
  await poll(4);
  assert.equal(saveLesson.mock.calls.length, saved);
  assert.match(played.at(-1).url, /lesson-unavailable\.wav$/);
  await poll(9);
  assert.equal(dialog.open, true);
  assert.match(played.at(-1).url, /lesson-complete\.wav$/);
  await act(async () => pressTvKey('Escape'));
  assert.equal(dialog.open, true);
  assert.match(played.at(-1).url, /lesson-complete\.wav$/);

  dialog.open = false;
  await act(async () => renderer.root.findByType('dialog').props.onClose());
  const selectLesson = (id) => renderer.root.findByProps({ label: 'Урок' }).props.onChange(id);
  await act(async () => selectLesson('3'));
  assert.match(played.at(-1).url, /lesson-next\.wav$/);
  await act(async () => selectLesson('1'));
  assert.match(played.at(-1).url, /lesson-previous\.wav$/);
  await poll(4);
  assert.match(played.at(-1).url, /lesson-unavailable\.wav$/);

  await act(async () => pressLessonKey('ArrowRight', { shiftKey: true }));
  const afterKeyboardStep = saveLesson.mock.calls.length;
  assert.deepEqual(saveLesson.mock.calls.at(-1).arguments, ['titan', '2']);
  await act(async () => pressLessonKey('ArrowRight', { shiftKey: true, elapsed: 20 }));
  assert.equal(saveLesson.mock.calls.length, afterKeyboardStep);
  await act(async () => pressLessonKey('ArrowRight', { shiftKey: true, elapsed: 80 }));
  assert.deepEqual(saveLesson.mock.calls.at(-1).arguments, ['titan', '3']);

  const tick = mockClock(t);
  Object.assign(window, {
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (id) => clearTimeout(id),
  });
  const mediaKey = (type) => {
    const event = { key: 'MediaTrackNext', preventDefault() {} };
    for (const listener of documentListeners.get(type) || []) listener(event);
  };
  await act(async () => selectLesson('46'));
  const beforeTap = saveLesson.mock.calls.length;
  act(() => {
    mediaKey('keydown');
    tick(100);
    mediaKey('keyup');
    tick(2_000);
  });
  assert.equal(
    saveLesson.mock.calls.length,
    beforeTap,
    'the first media tap must stay in lesson 46',
  );
  assert.match(played.at(-1).url, /titan\/46\/audio\/tasks_001_ru\.m4a$/);

  act(() => {
    mediaKey('keydown');
    tick(1_500);
  });
  assert.equal(saveLesson.mock.calls.length, beforeTap);
  await act(async () => tick(1));
  assert.deepEqual(saveLesson.mock.calls.at(-1).arguments, ['titan', '47']);
  act(() => {
    mediaKey('keyup');
    tick(5_000);
  });
  assert.equal(
    saveLesson.mock.calls.length,
    beforeTap + 1,
    'one hold must change exactly one lesson',
  );

  act(() => mediaKey('keydown'));
  await act(async () => selectLesson('50'));
  const afterManualChange = saveLesson.mock.calls.length;
  act(() => tick(2_000));
  assert.equal(
    saveLesson.mock.calls.length,
    afterManualChange,
    'a previous lesson hold must be canceled',
  );
});

test('TV mode opens if fullscreen is rejected and leaves existing fullscreen alone', async (t) => {
  navigator.userAgent = 'Android';
  let opened = 0;
  let exits = 0;
  const dialog = { showModal: () => opened++ };
  document.documentElement = {
    requestFullscreen: async () => {
      throw new Error('denied');
    },
  };
  document.exitFullscreen = async () => exits++;
  t.after(() => {
    delete document.documentElement;
    delete document.fullscreenElement;
    delete document.exitFullscreen;
    delete navigator.userAgent;
  });
  await renderLesson('en', false, (element) => (element.type === 'dialog' ? dialog : null));
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(opened, 1);
  await act(async () => renderer.root.findByType('dialog').props.onClose());
  document.fullscreenElement = document.documentElement;
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(opened, 2);
  await act(async () => renderer.root.findByType('dialog').props.onClose());
  assert.equal(exits, 0);
});

test('TV mode discards a swipe interrupted by rotation and follows the rotated screen', async (t) => {
  navigator.userAgent = 'Android';
  const orientation = { angle: 0 };
  globalThis.screen = { orientation };
  t.after(() => {
    delete globalThis.screen;
    delete navigator.userAgent;
  });
  await renderLesson('en');
  await act(async () => button('TV-режим').props.onClick());

  const { onPointerDown, onPointerUp } = renderer.root.findByProps({
    'aria-describedby': 'mobile-lesson-help',
  }).props;
  const pointer = {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    currentTarget: { setPointerCapture() {} },
  };
  const start = () => onPointerDown({ ...pointer, clientX: 100, clientY: 100 });
  const end = (x, y) => onPointerUp({ ...pointer, clientX: x, clientY: y });
  const count = played.length;

  await act(async () => {
    start();
    orientation.angle = 90;
    end(40, 100);
  });
  assert.equal(played.length, count);

  await act(async () => {
    start();
    end(40, 100);
  });
  assert.equal(played.length, count + 1);
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
});

test('mobile gestures share the lesson position and progress while masking each new phrase', async (t) => {
  navigator.userAgent = 'Android';
  t.after(() => delete navigator.userAgent);
  const saveOpen = t.mock.method(storage, 'saveLastOpenSentences', async () => {});
  let incomingLeft = 20;
  await renderLesson('en', false, (element) => {
    if (!element.props.className?.includes('mobile-phrase-in')) return null;
    return {
      getBoundingClientRect: () => ({ left: incomingLeft }),
      parentElement: { getBoundingClientRect: () => ({ left: 20 }) },
    };
  });
  act(() => clickCell(2));

  const dialog = () => renderer.root.findByType('dialog');
  const surface = () => dialog().findByProps({ 'aria-describedby': 'mobile-lesson-help' });
  const source = () => surface().findAllByProps({ lang: 'en' }).at(-1).children.join('');
  const hidden = () => surface().findAllByProps({ lang: 'ru' }).at(-1).props['aria-hidden'];
  const swipe = (x, y) => {
    const pointer = {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      currentTarget: { setPointerCapture() {} },
    };
    surface().props.onPointerDown({ ...pointer, clientX: 0, clientY: 0 });
    surface().props.onPointerUp({ ...pointer, clientX: x, clientY: y });
    surface().props.onClick({ detail: 1 });
  };

  act(() => button('Открыть все').props.onClick());
  await act(async () => button('TV-режим').props.onClick());
  assert.equal(source(), 'Bye');
  assert.equal(hidden(), true);
  assert.match(played.at(-1).url, /tasks_002_en\.m4a$/);

  const beforeBack = played.length;
  await act(async () => swipe(60, 0));
  assert.equal(source(), 'Hello');
  assert.equal(hidden(), true);
  assert.equal(played.length, beforeBack + 1);
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  assert.equal(
    surface().findAll((node) => node.props.className?.includes('mobile-phrase-reverse')).length,
    1,
  );
  const outgoing = surface().findAll((node) => node.props.className?.includes('mobile-phrase-out'));
  assert.equal(outgoing.length, 1);
  assert.equal(outgoing[0].findByProps({ lang: 'en' }).children.join(''), 'Bye');
  act(() => outgoing[0].props.onAnimationEnd());
  assert.equal(surface().findAllByProps({ lang: 'en' }).length, 1);
  await act(async () => swipe(-60, 0));
  assert.equal(source(), 'Hello');
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  assert.equal(surface().findAllByProps({ lang: 'en' }).length, 1);
  await act(async () => swipe(-60, 0));
  assert.equal(source(), 'Bye');
  assert.equal(hidden(), true);
  assert.match(played.at(-1).url, /tasks_002_en\.m4a$/);
  const slideStart = () =>
    surface().find((node) => node.props.style?.['--phrase-start']).props.style['--phrase-start'];
  assert.equal(slideStart(), '0px');
  assert.equal(
    surface().findAll((node) => node.props.className?.includes('mobile-phrase-reverse')).length,
    0,
  );
  incomingLeft = 143;
  await act(async () => pressTvKey('ArrowLeft'));
  assert.equal(source(), 'Hello');
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  assert.equal(slideStart(), '123px');
  assert.equal(
    surface().findAll((node) => node.props.className?.includes('mobile-phrase-reverse')).length,
    1,
  );
  incomingLeft = 20;
  await act(async () => pressTvKey('ArrowRight'));
  assert.equal(source(), 'Bye');
  assert.equal(slideStart(), '0px');
  assert.equal(
    surface().findAll((node) => node.props.className?.includes('mobile-phrase-reverse')).length,
    0,
  );

  await act(async () => dialog().props.onClose());
  act(() => button('Закрыть все').props.onClick());
  await act(async () => button('TV-режим').props.onClick());
  await act(async () => swipe(0, -60));
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  assert.deepEqual(saveOpen.mock.calls.at(-1).arguments, ['titan', '1', [1]]);
  const count = played.length;
  await act(async () => swipe(0, 0));
  assert.equal(played.length, count + 1);
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => swipe(0, -60));
  assert.equal(played.length, count + 2);
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => swipe(0, 60));
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_002_en\.m4a$/);

  const shuffleOrder = t.mock.method(lodash, 'shuffle', (order) => [...order].reverse());
  const beforeRestart = played.length;
  await act(async () => swipe(-60, 0));
  assert.deepEqual(shuffleOrder.mock.calls.at(-1).arguments, [[0, 1]]);
  assert.equal(source(), 'Bye');
  assert.equal(hidden(), true);
  assert.equal(played.length, beforeRestart + 1);
  assert.match(played.at(-1).url, /lesson-complete\.wav$/);
  await act(async () => played.at(-1).onended());
  assert.match(played.at(-1).url, /tasks_002_en\.m4a$/);
  await act(async () => swipe(-60, 0));
  assert.equal(source(), 'Bye');
  assert.equal(hidden(), false);
  assert.match(played.at(-1).url, /tasks_002_ru\.m4a$/);
  await act(async () => swipe(-60, 0));
  assert.equal(source(), 'Hello');
  assert.equal(hidden(), true);
  await act(async () => dialog().props.onClose());
  assert.match(sentences()[2].props.className, /sentence-selected/);
  assert.equal(reveals()[0].props['aria-hidden'], true);
});

test('mobile mode uses browser speech when a phrase has no recording', async (t) => {
  const spoken = [];
  globalThis.speechSynthesis = { cancel() {}, speak: (utterance) => spoken.push(utterance) };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  t.after(() => {
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  });
  globalThis.fetch = async (url) =>
    url.endsWith('/words.json')
      ? withoutDictionary(url)
      : {
          ok: true,
          json: async () => [{ id: 1, ru: { text: 'Привет' }, en: { text: 'Hello' } }],
        };

  await renderLesson('ru', true);
  await act(async () => button('TV-режим').props.onClick());
  await act(async () => pressTvKey('ArrowRight'));
  await act(async () => pressTvKey('ArrowRight'));
  assert.match(played.at(-1).url, /lesson-complete\.wav$/);
  assert.equal(spoken.length, 2);
  await act(async () => played.at(-1).onended());
  assert.deepEqual(
    spoken.map(({ text, lang }) => [text, lang]),
    [
      ['Привет', 'ru'],
      ['Hello', 'en'],
      ['Привет', 'ru'],
    ],
  );
});

test('a lesson without tasks loads its dictionary collapsed', async () => {
  globalThis.fetch = async (url) =>
    url.endsWith('/tasks.json') ? { ok: false, status: 404 } : withDictionary(url);
  await renderLesson();
  assert.equal(renderer.root.findAllByProps({ role: 'alert' }).length, 0);
  assert.equal(dictionary()[0].props['aria-expanded'], false);
  assert.equal(sentences().length, 0);
  act(() => dictionary()[0].props.onClick());
  assert.equal(sentences()[0].findByType('span').children.join(''), 'кот');
});

test('both toolbars have icons; swapping exchanges languages, closes answers and stops audio', async () => {
  await renderLesson();
  assert.equal(dictionary().length, 0);
  for (const label of ['Поменять', 'Перемешать', 'Открыть все', 'Закрыть все']) {
    for (const index of [0, 1]) assert.equal(button(label, index).findAllByType('svg').length, 1);
  }
  assert.deepEqual(
    sentences().map((item) => item.props.lang),
    ['ru', 'en', 'ru', 'en'],
  );
  await act(async () => reveals()[0].props.onClick());
  const audio = played.at(-1);
  assert.match(audio.url, /tasks_001_en\.m4a$/);
  assert.equal(reveals()[0].props['aria-hidden'], true);

  act(() => button('Поменять').props.onClick());
  assert.equal(audio.paused, true);
  assert.deepEqual(
    sentences().map((item) => item.props.lang),
    ['en', 'ru', 'en', 'ru'],
  );
  assert.equal(sentences()[0].findByType('span').children.join(''), 'Hello');
  assert.equal(sentences()[1].findByType('span').children.join(''), 'Привет');
  assert.ok(reveals().every((item) => item.props['aria-hidden'] === false));
  await act(async () => reveals()[0].props.onClick());
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);

  act(() => button('Открыть все').props.onClick());
  assert.ok(reveals().every((item) => item.props['aria-hidden'] === true));
  act(() => button('Закрыть все', 1).props.onClick());
  assert.ok(reveals().every((item) => item.props['aria-hidden'] === false));
  act(() => button('Поменять', 1).props.onClick());
  assert.equal(sentences()[0].props.lang, 'ru');
});

test('English-first controls reveal and replay Russian, then restart with English and hide answers', async () => {
  await renderLesson('en', true);
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
  assert.equal(reveals()[0].props['aria-hidden'], false);
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  assert.equal(reveals()[0].props['aria-hidden'], true);
  await act(async () => controls.current.replay());
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  await act(async () => controls.current.navigate('ArrowRight'));
  await act(async () => controls.current.navigate('ArrowRight'));
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /lesson-complete\.wav$/);
  assert.ok(reveals().every((item) => item.props['aria-hidden'] === false));
  await act(async () => played.at(-1).onended());
  assert.match(played.at(-1).url, /_en\.m4a$/);
});

test('vertical navigation preloads one language and plays the same cached element from its beginning', async (t) => {
  const tick = mockClock(t);
  await renderLesson();
  tick();
  assert.equal(created.length, 0);
  await act(async () => controls.current.navigate('ArrowDown'));
  tick();
  assert.equal(created.length, 2);
  assert.ok(created.every((audio) => audio.url.endsWith('_ru.m4a')));
  const next = created.find((audio) => audio.url.endsWith('tasks_002_ru.m4a'));
  await act(async () => controls.current.navigate('ArrowDown'));
  assert.equal(played.at(-1), next);
  next.currentTime = 1.5;
  await act(async () => controls.current.replay());
  assert.equal(played.at(-1), next);
  assert.equal(next.currentTime, 0);
  assert.equal(created.length, 2);
});

test('horizontal navigation warms both languages immediately; changing columns cancels old requests', async (t) => {
  const tick = mockClock(t);
  await renderLesson();
  await act(async () => controls.current.navigate('ArrowRight'));
  tick();
  const answer = created.find((audio) => audio.url.endsWith('tasks_001_en.m4a'));
  assert.ok(answer);
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.equal(played.at(-1), answer);
  act(() => button('Поменять').props.onClick());
  assert.equal(answer.paused, true);
  assert.ok(created.every((audio) => audio.src === ''));
  const count = created.length;
  tick(20_000);
  assert.equal(created.length, count);
  await act(async () => controls.current.navigate('ArrowDown'));
  tick();
  assert.ok(created.slice(count).every((audio) => audio.url.endsWith('_en.m4a')));
});

test('pointer selection learns the language pattern, including revealing a translation', async (t) => {
  const tick = mockClock(t);
  await renderLesson();
  await act(async () => {
    sentences()[0].findByType('button').props.onClick();
    clickCell(0);
  });
  tick();
  assert.ok(created.every((audio) => audio.url.endsWith('_ru.m4a')));
  await act(async () => {
    reveals()[0].props.onClick();
    clickCell(1);
  });
  tick();
  assert.ok(created.some((audio) => audio.url.endsWith('tasks_002_en.m4a')));
});

test('the collapsed dictionary shares the toolbars, audio and favorites', async (t) => {
  globalThis.fetch = withDictionary;
  const saveFavorite = t.mock.method(storage, 'saveFavoriteTranslations', async () => {});
  const saveOpen = t.mock.method(storage, 'saveLastOpenSentences', async () => {});
  await renderLesson();
  assert.match(dictionary()[0].children.join(''), /Словарь \(2\)/);
  assert.equal(dictionary()[0].props['aria-expanded'], false);
  assert.equal(sentences().length, 4);

  act(() => button('Открыть все').props.onClick());
  assert.equal(dictionary()[0].props['aria-expanded'], false);
  assert.deepEqual(saveOpen.mock.calls.at(-1).arguments, ['titan', '1', [0, 1]]);
  act(() => dictionary()[0].props.onClick());
  assert.equal(sentences()[0].findByType('span').children.join(''), 'кот');
  assert.equal(sentences()[1].findByType('span').children.join(''), 'cat');
  assert.ok(reveals().every((item) => item.props['aria-hidden']));

  act(() =>
    renderer.root
      .findAllByProps({ 'aria-label': 'Добавить в избранное' })[0]
      .props.onClick({ detail: 1 }),
  );
  const [favorites] = saveFavorite.mock.calls.at(-1).arguments;
  assert.deepEqual(favorites, [
    {
      ru: 'кот',
      en: 'cat',
      audio: {
        ru: 'translations/titan/1/audio/words_001_ru.m4a',
        en: 'translations/titan/1/audio/words_001_en.m4a',
      },
    },
  ]);
  act(() => dictionary()[0].props.onClick());
  act(() => button('Закрыть все').props.onClick());
  act(() => dictionary()[0].props.onClick());
  assert.ok(reveals().every((item) => !item.props['aria-hidden']));
  await act(async () => reveals()[0].props.onClick());
  assert.match(played.at(-1).url, /words_001_en\.m4a$/);

  act(() => dictionary()[0].props.onClick());
  act(() => button('Поменять').props.onClick());
  act(() => dictionary()[0].props.onClick());
  assert.equal(sentences()[0].props.lang, 'en');
  assert.equal(reveals()[0].props['aria-hidden'], false);
});

test('dictionary arrows wrap, and V, Select or a pointer can return to sentences', async (t) => {
  globalThis.fetch = withDictionary;
  globalThis.HTMLElement = class {};
  t.after(() => delete globalThis.HTMLElement);
  await renderLesson('ru', true);
  const keyV = () => {
    inputTime += 100;
    for (const listener of documentListeners.get('keydown')) {
      listener({ key: 'м', code: 'KeyV', preventDefault() {} });
    }
  };
  await act(async () => keyV());
  assert.equal(dictionary()[0].props['aria-expanded'], true);
  assert.match(played.at(-1).url, /words_001_ru\.m4a$/);
  await act(async () => keyV());
  assert.equal(dictionary()[0].props['aria-expanded'], false);
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  await act(async () => keyV());
  assert.equal(dictionary()[0].props['aria-expanded'], true);
  await act(async () => controls.current.navigate('ArrowUp'));
  assert.match(played.at(-1).url, /words_002_ru\.m4a$/);
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /words_002_en\.m4a$/);
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /words_001_ru\.m4a$/);
  await act(async () => controls.current.toggleDictionary());
  assert.equal(dictionary()[0].props['aria-expanded'], false);
  assert.match(played.at(-1).url, /tasks_001_ru\.m4a$/);
  await act(async () => controls.current.toggleDictionary());
  assert.equal(dictionary()[0].props['aria-expanded'], true);
  act(() => clickCell(4, 0));
  await act(async () => controls.current.replay());
  assert.match(played.at(-1).url, /words_001_ru\.m4a$/);
  act(() => clickCell(4));
  await act(async () => controls.current.navigate('ArrowRight'));
  assert.match(played.at(-1).url, /tasks_001_en\.m4a$/);
});

test('shuffling cancels the old lookahead and waits for a new selection', async (t) => {
  const tick = mockClock(t);
  await renderLesson();
  await act(async () => controls.current.navigate('ArrowRight'));
  tick();
  act(() => button('Перемешать').props.onClick());
  assert.equal(played[0].src.endsWith('tasks_001_ru.m4a'), true);
  assert.ok(created.slice(1).every((audio) => audio.src === ''));
  const count = created.length;
  tick(20_000);
  assert.equal(created.length, count);
});

test('data saver and background tabs suspend speculative loading while explicit playback still works', async (t) => {
  const tick = mockClock(t);
  navigator.connection.saveData = true;
  await renderLesson();
  await act(async () => controls.current.navigate('ArrowRight'));
  tick();
  assert.equal(created.length, 1);
  assert.equal(played.length, 1);
  navigator.connection.saveData = false;
  document.hidden = true;
  for (const listener of documentListeners.get('visibilitychange')) listener();
  tick();
  assert.equal(created.length, 1);
  document.hidden = false;
  for (const listener of documentListeners.get('visibilitychange')) listener();
  tick();
  assert.equal(created.length, 3);
  document.hidden = true;
  for (const listener of documentListeners.get('visibilitychange')) listener();
  assert.ok(created.slice(1).every((audio) => audio.src === ''));
  assert.notEqual(played[0].src, '');
});
