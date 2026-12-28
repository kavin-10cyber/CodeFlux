import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/editor/browser/coreCommands.js';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js';
import 'monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js';
import 'monaco-editor/editor/contrib/tokenization/browser/tokenization.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import 'monaco-editor/editor/contrib/codelens/browser/codeLensCache.js';
import 'monaco-editor/editor/contrib/inlayHints/browser/inlayHintsController.js';
import 'monaco-editor/editor/common/services/treeViewsDndService.js';
import 'monaco-editor/features/find/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/python/register.js';
import 'monaco-editor/languages/definitions/java/register.js';
import 'monaco-editor/languages/definitions/cpp/register.js';
import 'monaco-editor/languages/features/typescript/register.js';
import * as Y from 'yjs';
import { MonacoBinding } from 'y-monaco';
import type { Awareness } from 'y-protocols/awareness';
import { presenceColors, presenceName } from './presence';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import { languageHints, type Language } from './language-hints';

// Vite bundles these workers locally; Monaco does not need a CDN at runtime.
globalThis.MonacoEnvironment = {
  getWorker(_workerId, label) {
    if (label === 'typescript' || label === 'javascript') {
      return new TypeScriptWorker();
    }
    return new EditorWorker();
  },
};

interface CodeEditorProps {
  document: Y.Doc;
  awareness: Awareness | null;
  language: Language;
  readOnly?: boolean;
}

export default function CodeEditor({
  document,
  awareness,
  language,
  readOnly = false,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const hintRef = useRef(languageHints[language]);
  const updateHintRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!containerRef.current) return;

    const text = document.getText('content');
    const model = monaco.editor.createModel('', 'plaintext');
    // Y.Text offsets count LF as one character. Monaco otherwise uses CRLF by
    // default on Windows, which can shift collaborative edits on multiline text.
    model.setEOL(monaco.editor.EndOfLineSequence.LF);
    const editor = monaco.editor.create(containerRef.current, {
      model,
      automaticLayout: true,
      ariaLabel: 'Source code editor',
      minimap: { enabled: false },
      fontSize: 15,
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      padding: { top: 16 },
    });
    editorRef.current = editor;
    const binding = new MonacoBinding(
      text,
      model,
      new Set([editor]),
      awareness,
    );
    const style = window.document.createElement('style');
    window.document.head.appendChild(style);
    const updatePresenceStyles = () => {
      const rules: string[] = [];
      awareness?.getStates().forEach((state, id) => {
        if (id === document.clientID) return;
        const name = presenceName(state);
        if (!name || !Number.isSafeInteger(id) || id < 0) return;
        const color = presenceColors[id % presenceColors.length];
        rules.push(
          `.yRemoteSelection-${id} { background: ${color}33; } .yRemoteSelectionHead-${id} { border-left: 2px solid ${color}; position: relative; } .yRemoteSelectionHead-${id}::after { content: ${JSON.stringify(name)}; position: absolute; left: -2px; bottom: 100%; z-index: 5; background: ${color}; color: white; border-radius: 3px 3px 3px 0; padding: 1px 4px; font: 11px sans-serif; white-space: nowrap; pointer-events: none; }`,
        );
      });
      style.textContent = rules.join('\n');
    };
    awareness?.on('change', updatePresenceStyles);
    updatePresenceStyles();
    const hint = editor.createDecorationsCollection();
    const updateHint = () => {
      hint.set(
        model.getValueLength() === 0
          ? [
              {
                range: new monaco.Range(1, 1, 1, 1),
                options: {
                  after: {
                    content: hintRef.current,
                    inlineClassName: 'editor-empty-hint',
                    cursorStops: monaco.editor.InjectedTextCursorStops.None,
                  },
                  showIfCollapsed: true,
                },
              },
            ]
          : [],
      );
    };
    updateHintRef.current = updateHint;
    const modelChange = model.onDidChangeContent(updateHint);
    updateHint();
    return () => {
      updateHintRef.current = null;
      modelChange.dispose();
      hint.clear();
      binding.destroy();
      awareness?.off('change', updatePresenceStyles);
      style.remove();
      editor.dispose();
      model.dispose();
      editorRef.current = null;
    };
  }, [document, awareness]);

  useEffect(() => {
    hintRef.current = languageHints[language];
    const model = editorRef.current?.getModel();
    if (model) monaco.editor.setModelLanguage(model, language);
    updateHintRef.current?.();
  }, [document, awareness, language]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly });
  }, [document, awareness, readOnly]);

  return <div className="monaco-container" ref={containerRef} />;
}
