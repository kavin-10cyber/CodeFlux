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
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

// Vite bundles these workers locally; Monaco does not need a CDN at runtime.
globalThis.MonacoEnvironment = {
  getWorker(_workerId, label) {
    if (label === 'typescript' || label === 'javascript') {
      return new TypeScriptWorker();
    }
    return new EditorWorker();
  },
};

const STARTER_COMMENTS: Record<string, string> = {
  typescript: '// TypeScript — write your code below',
  javascript: '// JavaScript — write your code below',
  python: '# Python — write your code below',
  java: '// Java — write your code below',
  c: '// C — write your code below',
  cpp: '// C++ — write your code below',
};

const ALL_STARTER_COMMENTS = new Set(Object.values(STARTER_COMMENTS));

interface CodeEditorProps {
  document: Y.Doc;
  language: string;
  canSeed?: boolean;
}

export default function CodeEditor({
  document,
  language,
  canSeed = false,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    if (!containerRef.current) return;

    const text = document.getText('content');
    const model = monaco.editor.createModel('', 'plaintext');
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
    const binding = new MonacoBinding(text, model, new Set([editor]));
    return () => {
      binding.destroy();
      editor.dispose();
      model.dispose();
      editorRef.current = null;
    };
  }, [document]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (model) monaco.editor.setModelLanguage(model, language);

    if (!canSeed) return;
    const starter = STARTER_COMMENTS[language];
    if (!starter) return;

    const text = document.getText('content');
    const content = text.toString();
    if (content.length === 0) {
      document.transact(() => {
        text.insert(0, `${starter}\n`);
      });
      editor?.setPosition({ lineNumber: 2, column: 1 });
      return;
    }

    const firstLineEnd = content.indexOf('\n');
    const firstLine =
      firstLineEnd === -1 ? content : content.slice(0, firstLineEnd);
    if (ALL_STARTER_COMMENTS.has(firstLine) && firstLine !== starter) {
      document.transact(() => {
        text.delete(0, firstLine.length);
        text.insert(0, starter);
      });
    }
  }, [document, language, canSeed]);

  return <div className="monaco-container" ref={containerRef} />;
}
