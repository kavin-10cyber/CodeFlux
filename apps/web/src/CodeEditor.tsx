import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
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

interface CodeEditorProps {
  value: string;
  language: string;
  onChange: (value: string) => void;
}

export default function CodeEditor({
  value,
  language,
  onChange,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const textRef = useRef<Y.Text | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current) return;

    const document = new Y.Doc();
    const text = document.getText('content');
    text.insert(0, value);
    textRef.current = text;
    const model = monaco.editor.createModel('', language);
    const editor = monaco.editor.create(containerRef.current, {
      model,
      automaticLayout: true,
      ariaLabel: 'Source code editor',
      minimap: { enabled: false },
      fontSize: 13,
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      padding: { top: 16 },
    });
    editorRef.current = editor;
    const binding = new MonacoBinding(text, model, new Set([editor]));
    const onTextChange = () => changeRef.current(text.toString());
    text.observe(onTextChange);

    return () => {
      text.unobserve(onTextChange);
      binding.destroy();
      editor.dispose();
      model.dispose();
      document.destroy();
      editorRef.current = null;
      textRef.current = null;
    };
    // The document and model belong to this mount. Props are updated below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const text = textRef.current;
    if (text && text.toString() !== value) {
      text.doc?.transact(() => {
        text.delete(0, text.length);
        text.insert(0, value);
      });
    }
  }, [value]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) monaco.editor.setModelLanguage(model, language);
  }, [language]);

  return <div className="monaco-container" ref={containerRef} />;
}
