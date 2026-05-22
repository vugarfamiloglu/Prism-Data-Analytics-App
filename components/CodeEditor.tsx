'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';

// Monaco bundles a chunky amount of JS. Load it client-side only.
const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full grid place-items-center bg-ink-900">
      <div className="text-[12.5px] text-chalk-500">loading editor…</div>
    </div>
  ),
});

interface Props {
  language: 'sql' | 'python' | 'markdown';
  value: string;
  onChange: (v: string) => void;
  height?: string | number;
  readOnly?: boolean;
  onRun?: () => void;
}

/**
 * Wraps Monaco with the Prism colour scheme + a Ctrl/Cmd+Enter "run" binding.
 *
 * Note: we register a tiny custom theme so the editor's background matches
 * our ink-900 panel instead of standing out.
 */
export default function CodeEditor({ language, value, onChange, height = '100%', readOnly = false, onRun }: Props) {
  const editorRef = useRef<any>(null);
  const onRunRef = useRef<typeof onRun>(onRun);
  useEffect(() => { onRunRef.current = onRun; }, [onRun]);

  // Map our "python" alias to a sensible Monaco language. SQL is built-in.
  const monacoLang = language === 'python' ? 'python' : language;

  return (
    <MonacoEditor
      height={height}
      language={monacoLang}
      value={value}
      onChange={(v) => onChange(v ?? '')}
      theme="prism-dark"
      options={{
        fontSize: 13,
        fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, monospace',
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        wrappingIndent: 'indent',
        renderLineHighlight: 'all',
        padding: { top: 12, bottom: 12 },
        scrollbar: { useShadows: false, verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        readOnly,
        cursorBlinking: 'phase',
        smoothScrolling: true,
        renderWhitespace: 'selection',
        guides: { indentation: true, highlightActiveIndentation: false, bracketPairs: true },
        bracketPairColorization: { enabled: true },
        tabSize: 2,
      }}
      beforeMount={(monaco) => {
        // Prism-dark — high-contrast on ink-900.
        monaco.editor.defineTheme('prism-dark', {
          base: 'vs-dark',
          inherit: true,
          rules: [
            { token: 'keyword',           foreground: 'a78bfa' },
            { token: 'keyword.sql',       foreground: 'a78bfa' },
            { token: 'string',            foreground: '67e8f9' },
            { token: 'string.sql',        foreground: '67e8f9' },
            { token: 'number',            foreground: '34d399' },
            { token: 'number.sql',        foreground: '34d399' },
            { token: 'identifier',        foreground: 'e5e7eb' },
            { token: 'operator',          foreground: 'd1d5db' },
            { token: 'predefined.sql',    foreground: 'f59e0b' },
            { token: 'comment',           foreground: '6b7280', fontStyle: 'italic' },
          ],
          colors: {
            'editor.background':            '#0a0d18',
            'editor.foreground':            '#e5e7eb',
            'editor.lineHighlightBackground': '#11141f',
            'editorLineNumber.foreground':  '#3d4561',
            'editorLineNumber.activeForeground': '#a78bfa',
            'editorIndentGuide.background': '#1a1f2e',
            'editorIndentGuide.activeBackground': '#222738',
            'editorBracketHighlight.foreground1': '#a78bfa',
            'editorBracketHighlight.foreground2': '#22d3ee',
            'editorBracketHighlight.foreground3': '#34d399',
            'editorCursor.foreground':      '#a78bfa',
            'editor.selectionBackground':   '#7c3aed44',
            'editor.findMatchBackground':   '#22d3ee44',
          },
        });
      }}
      onMount={(editor, monaco) => {
        editorRef.current = editor;
        // Cmd/Ctrl+Enter → run
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => onRunRef.current?.());
      }}
    />
  );
}
