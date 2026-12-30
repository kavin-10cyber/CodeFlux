import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useAuth } from './useAuth';
import { useCollaboration } from './useCollaboration';
import type { Workspace } from './workspaces';
import type { Language } from './language-hints';
import {
  listFiles,
  createFile,
  renameFile,
  languageForFile,
  type WorkspaceFile,
} from './files';
import './App.css';

type View = 'welcome' | 'dashboard' | 'workspace' | 'auth';
const loadEditor = () => import('./CodeEditor');
const CodeEditor = lazy(loadEditor);
const AuthPanel = lazy(() =>
  import('./AuthPanel').then(({ AuthPanel }) => ({ default: AuthPanel })),
);
const WorkspaceDashboard = lazy(() =>
  import('./WorkspaceDashboard').then(({ WorkspaceDashboard }) => ({
    default: WorkspaceDashboard,
  })),
);
const SnapshotPanel = lazy(() =>
  import('./SnapshotPanel').then(({ SnapshotPanel }) => ({
    default: SnapshotPanel,
  })),
);
const PresenceBar = lazy(() =>
  import('./PresenceBar').then(({ PresenceBar }) => ({ default: PresenceBar })),
);
const ExecutionPanel = lazy(() =>
  import('./ExecutionPanel').then(({ ExecutionPanel }) => ({
    default: ExecutionPanel,
  })),
);

function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        &lt;/&gt;
      </span>
      <span>CodeFlux</span>
    </span>
  );
}

export function App() {
  const [view, setView] = useState<View>('welcome');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [warmAuth, setWarmAuth] = useState(false);
  const authRequested = useRef(false);
  if (view !== 'welcome') authRequested.current = true;
  const auth = useAuth(authRequested.current || warmAuth);
  const authenticated = Boolean(auth.user);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [fileId, setFileId] = useState<string | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [fileForm, setFileForm] = useState<'create' | 'rename' | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const workspaceRef = useRef<string | null>(null);
  const filesRevision = useRef(0);
  workspaceRef.current = workspace?.id ?? null;
  const activeFile =
    files.find(
      (file) => file.id === fileId && file.workspace_id === workspace?.id,
    ) ?? null;
  const { document, awareness, status, saveStatus, message } = useCollaboration(
    authenticated && !auth.loading ? (workspace?.id ?? null) : null,
    authenticated && !auth.loading ? (activeFile?.id ?? null) : null,
    authenticated && !auth.loading ? (auth.user?.id ?? null) : null,
    authenticated && !auth.loading
      ? (auth.user?.email?.split('@')[0] ?? null)
      : null,
  );
  const [language, setLanguage] = useState<Language>('typescript');
  const [showFiles, setShowFiles] = useState(true);
  const [showOutput, setShowOutput] = useState(true);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const visibleView =
    (view === 'dashboard' || view === 'workspace') &&
    (!authenticated || auth.loading)
      ? 'auth'
      : view;

  useEffect(() => {
    const timer = window.setTimeout(() => setWarmAuth(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!auth.loading && !authenticated) setWorkspace(null);
  }, [auth.loading, authenticated]);

  useEffect(() => {
    const workspaceId = authenticated && !auth.loading ? workspace?.id : null;
    setFiles([]);
    setFileId(null);
    setFilesError('');
    setFileForm(null);
    setFileBusy(false);
    if (!workspaceId) {
      setFilesLoading(false);
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let initial = true;
    setFilesLoading(true);
    async function refresh() {
      const revision = filesRevision.current;
      try {
        const result = await listFiles(workspaceId!, controller.signal);
        if (!controller.signal.aborted && revision === filesRevision.current) {
          setFiles(result.files);
          setFileId((current) =>
            result.files.some((file) => file.id === current)
              ? current
              : (result.files[0]?.id ?? null),
          );
          setFilesError('');
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setFilesError(
            error instanceof Error ? error.message : 'Unable to load files.',
          );
      } finally {
        if (!controller.signal.aborted) {
          if (initial) {
            setFilesLoading(false);
            initial = false;
          }
          timer = setTimeout(() => void refresh(), 8000);
        }
      }
    }
    void refresh();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [workspace?.id, authenticated, auth.loading]);

  const activeFileName = activeFile?.name;
  useEffect(() => {
    if (activeFileName) setLanguage(languageForFile(activeFileName));
  }, [fileId, activeFileName]);

  function canLeaveFile(): boolean {
    if (restoring) {
      window.alert(
        'Please wait until the restore finishes before switching files.',
      );
      return false;
    }
    return (
      !document ||
      (status === 'connected' && saveStatus === 'saved') ||
      window.confirm(
        'This file may have unsaved changes. Switch anyway? Copy your code first if needed.',
      )
    );
  }

  async function handleFileForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const workspaceId = workspace?.id;
    if (!workspaceId || !fileForm || fileBusy) return;
    if (fileForm === 'create' && !canLeaveFile()) return;
    setFileBusy(true);
    setFilesError('');
    filesRevision.current++;
    try {
      const result =
        fileForm === 'create'
          ? await createFile(workspaceId, fileName)
          : await renameFile(workspaceId, activeFile!.id, fileName);
      if (workspaceRef.current !== workspaceId) return;
      filesRevision.current++;
      setFiles((current) =>
        fileForm === 'create'
          ? [...current, result.file]
          : current.map((file) =>
              file.id === result.file.id ? result.file : file,
            ),
      );
      if (fileForm === 'create') setFileId(result.file.id);
      setFileForm(null);
      setFileName('');
    } catch (error) {
      if (workspaceRef.current === workspaceId)
        setFilesError(
          error instanceof Error ? error.message : 'Unable to manage files.',
        );
    } finally {
      if (workspaceRef.current === workspaceId) setFileBusy(false);
    }
  }

  // Prepare the editor only after the user reaches the dashboard. The welcome
  // page stays lightweight, while its large editor modules can load in parallel
  // with workspace selection and membership requests.
  useEffect(() => {
    if (visibleView !== 'dashboard') return;
    const timer = window.setTimeout(() => {
      void Promise.all([
        loadEditor(),
        import('yjs'),
        import('y-websocket'),
      ]).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [visibleView]);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (
        restoring ||
        (document && (status !== 'connected' || saveStatus !== 'saved'))
      ) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [document, status, saveStatus, restoring]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand-button"
          onClick={() => setView('welcome')}
          disabled={restoring}
          aria-label="CodeFlux home"
        >
          <Brand />
        </button>
        <div className="topbar-right">
          <button
            className="top-link"
            disabled={restoring}
            onClick={() => setView('dashboard')}
          >
            Workspaces <span aria-hidden="true">↗</span>
          </button>
          <button
            className="top-link"
            disabled={restoring}
            onClick={() => setView('auth')}
          >
            {auth.user ? (auth.user.email ?? 'Account') : 'Sign in'}
          </button>
        </div>
      </header>

      <Suspense
        fallback={
          <main className="screen-loading" role="status">
            Loading…
          </main>
        }
      >
        {visibleView === 'auth' && (
          <AuthPanel
            user={auth.user}
            loading={auth.loading}
            error={auth.error}
            notice={auth.notice}
            isConfigured={auth.isConfigured}
            requiresSignIn={view === 'dashboard' || view === 'workspace'}
            onError={auth.setError}
            onSignIn={auth.signIn}
            onSignUp={auth.signUp}
            onSignOut={async () => {
              if (restoring) {
                window.alert(
                  'Please wait until the restore finishes before signing out.',
                );
                return;
              }
              if (
                workspace &&
                document &&
                (status !== 'connected' || saveStatus !== 'saved') &&
                !window.confirm(
                  'Your code is not saved. Sign out and leave the workspace?',
                )
              )
                return;
              await auth.signOut();
            }}
            onVerifyWithServer={auth.verifyWithServer}
            onBack={() => setView('welcome')}
          />
        )}

        {visibleView === 'welcome' && (
          <main className="welcome-page">
            <section className="welcome-hero">
              <div className="welcome-copy">
                <p className="welcome-badge">BUILT FOR BUILDING TOGETHER</p>
                <h1>
                  Code together.
                  <br />
                  Build something
                  <br />
                  <em>great.</em>
                </h1>
                <p className="hero-description">
                  A shared space for ideas, code, and the people behind them.
                  Create a workspace and make progress together in real time.
                </p>
                <div className="hero-actions">
                  <button
                    className="button button-primary"
                    onClick={() => setView('dashboard')}
                  >
                    Start a workspace <span aria-hidden="true">&rarr;</span>
                  </button>
                  <a className="button button-secondary" href="#features">
                    Explore CodeFlux
                  </a>
                </div>
                <p className="hero-bottom">
                  &#9679; &nbsp;Real-time collaboration{' '}
                  <span>&#9679; &nbsp;Shared workspaces</span>
                </p>
              </div>
              <div className="hero-art" aria-hidden="true">
                <div className="floating-card">
                  <div className="floating-top">
                    <span>&#9679; &nbsp;&#9679; &nbsp;&#9679;</span>
                    <span>team-workspace / app.tsx</span>
                    <span />
                  </div>
                  <div className="floating-code">
                    <p>
                      <b>01</b> const build = (team) =&gt; {'{'}
                    </p>
                    <p>
                      <b>02</b> &nbsp; shareIdeas();
                    </p>
                    <p>
                      <b>03</b> &nbsp; writeCodeTogether();
                    </p>
                    <p>
                      <b>04</b> &nbsp; return somethingGreat;
                    </p>
                    <p>
                      <b>05</b> {'}'};
                    </p>
                  </div>
                  <span className="hero-presence">
                    &#9679; &nbsp;Your team is here
                  </span>
                </div>
                <div className="art-label">
                  <strong>&#9679; &nbsp;Live collaboration</strong>
                  <small>Your team, in sync</small>
                </div>
              </div>
            </section>
            <section className="welcome-features" id="features">
              <h2>Everything your team needs to stay in flow</h2>
              <p>
                From the first idea to the final line, keep work moving
                together.
              </p>
              <div className="feature-grid">
                <article>
                  <span>01</span>
                  <h3>Code in sync</h3>
                  <p>
                    See your teammates in the editor and work on the same files
                    together.
                  </p>
                </article>
                <article>
                  <span>02</span>
                  <h3>A home for every project</h3>
                  <p>Organize files and add members to dedicated workspaces.</p>
                </article>
                <article>
                  <span>03</span>
                  <h3>Keep your progress</h3>
                  <p>
                    Save your work and return to snapshots when you need them.
                  </p>
                </article>
              </div>
            </section>
            <section className="welcome-cta">
              <h2>Good work happens together.</h2>
              <p>Bring your team and your code into one shared space.</p>
              <button
                className="button button-primary"
                onClick={() => setView('dashboard')}
              >
                Get started <span aria-hidden="true">&rarr;</span>
              </button>
            </section>
            <footer className="welcome-footer">
              <strong>CodeFlux</strong>
              <span>Made for teams who build together.</span>
            </footer>
          </main>
        )}

        {visibleView === 'dashboard' && (
          <WorkspaceDashboard
            key={auth.user?.id}
            onHome={() => setView('welcome')}
            onOpen={(next) => {
              if (workspace && workspace.id !== next.id && !canLeaveFile())
                return;
              void loadEditor().catch(() => {});
              setWorkspace(next);
              setView('workspace');
            }}
          />
        )}

        {visibleView === 'workspace' && (
          <main className="workspace-page">
            <div className="workspace-header">
              <div>
                <div className="breadcrumbs">
                  <button
                    disabled={restoring}
                    onClick={() => setView('dashboard')}
                  >
                    Workspaces
                  </button>
                  <span>/</span>
                  <span>{workspace?.name}</span>
                </div>
                <h1>
                  {workspace?.name}{' '}
                  <span className="sample-label">{workspace?.role}</span>
                </h1>
              </div>
              <div className="workspace-actions">
                <span className="preview-text">
                  <span className="tiny-dot" /> Shared workspace
                </span>
                <button
                  className="button toolbar-button"
                  disabled={restoring}
                  onClick={() => setView('dashboard')}
                >
                  Manage members
                </button>
              </div>
            </div>
            <div className="workspace-notice" role="note">
              <span className="notice-symbol" aria-hidden="true">
                !
              </span>
              <span>
                <strong>Automatic saving:</strong> Wait for the Saved indicator
                before leaving. If saving fails, copy your code and keep this
                page open.
              </span>
            </div>
            {status === 'disconnected' && (
              <div className="connection-help" role="status">
                {message ||
                  'Cannot reach collaboration. Check your connection and workspace access.'}{' '}
                Copy unsaved code and keep this page open while we retry.
              </div>
            )}
            <div className="workspace-toolbar">
              <div className="workspace-toolbar-actions">
                <button
                  className="toolbar-button"
                  onClick={() => setShowFiles(!showFiles)}
                  aria-expanded={showFiles}
                  aria-controls="file-explorer"
                >
                  <span aria-hidden="true">☷</span>{' '}
                  {showFiles ? 'Hide files' : 'Show files'}
                </button>
                <button
                  className="toolbar-button"
                  type="button"
                  disabled={!activeFile || restoring}
                  aria-expanded={showSnapshots}
                  aria-controls="snapshot-panel"
                  onClick={() => setShowSnapshots(!showSnapshots)}
                >
                  {showSnapshots ? 'Hide snapshots' : 'Snapshots'}
                </button>
              </div>
              <span className="toolbar-hint">
                Each file keeps its own code. Language changes highlighting.
              </span>
            </div>
            {showSnapshots && workspace && activeFile && (
              <div id="snapshot-panel">
                <Suspense fallback={<p role="status">Loading snapshots…</p>}>
                  <SnapshotPanel
                    key={`${workspace.id}:${activeFile.id}`}
                    workspaceId={workspace.id}
                    fileId={activeFile.id}
                    fileName={activeFile.name}
                    document={document}
                    canModify={
                      status === 'connected' &&
                      saveStatus === 'saved' &&
                      !restoring
                    }
                    onRestoring={setRestoring}
                    onClose={() => setShowSnapshots(false)}
                  />
                </Suspense>
              </div>
            )}
            <div className={`ide${showFiles ? '' : ' ide-files-hidden'}`}>
              <aside
                id="file-explorer"
                className="file-sidebar"
                aria-label="Files"
                hidden={!showFiles}
              >
                <div className="panel-title">
                  <span>EXPLORER</span>
                  <span className="file-count">{files.length}</span>
                </div>
                <div className="project-label">
                  <span className="project-icon" aria-hidden="true">
                    &lt;/&gt;
                  </span>
                  <span className="project-name">
                    {workspace?.name}
                    <small>Workspace files</small>
                  </span>
                </div>
                <div className="file-actions">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => {
                      setFileForm('create');
                      setFileName('');
                      setFilesError('');
                    }}
                  >
                    + New file
                  </button>
                  <button
                    type="button"
                    disabled={!activeFile || restoring}
                    onClick={() => {
                      setFileForm('rename');
                      setFileName(activeFile?.name ?? '');
                      setFilesError('');
                    }}
                  >
                    Rename
                  </button>
                </div>
                {fileForm && (
                  <form
                    className="file-form"
                    onSubmit={(event) => void handleFileForm(event)}
                  >
                    <label htmlFor="file-name">
                      {fileForm === 'create' ? 'New file name' : 'Rename file'}
                    </label>
                    <input
                      id="file-name"
                      value={fileName}
                      onChange={(event) => setFileName(event.target.value)}
                      placeholder="e.g. main.c"
                      maxLength={100}
                      required
                      autoFocus
                      disabled={restoring}
                    />
                    <div>
                      <button type="submit" disabled={fileBusy || restoring}>
                        {fileBusy
                          ? 'Saving...'
                          : fileForm === 'create'
                            ? 'Create'
                            : 'Rename'}
                      </button>
                      <button
                        type="button"
                        disabled={fileBusy || restoring}
                        onClick={() => setFileForm(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
                {filesError && (
                  <p className="file-error" role="alert">
                    {filesError}
                  </p>
                )}
                {filesLoading && (
                  <p className="sidebar-hint" role="status">
                    Loading files...
                  </p>
                )}
                <nav className="file-list" aria-label="Workspace files">
                  {files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      disabled={restoring}
                      className={
                        file.id === activeFile?.id
                          ? 'file-entry file-entry-active'
                          : 'file-entry'
                      }
                      aria-current={
                        file.id === activeFile?.id ? 'page' : undefined
                      }
                      onClick={() => {
                        if (file.id !== activeFile?.id && canLeaveFile()) {
                          setFileId(file.id);
                          setFileForm(null);
                        }
                      }}
                    >
                      <span className="file-type" aria-hidden="true">
                        &lt;/&gt;
                      </span>
                      <span>{file.name}</span>
                    </button>
                  ))}
                </nav>
              </aside>
              <section
                className={`editor-pane${showOutput ? '' : ' output-collapsed'}`}
                aria-label="Code editor"
              >
                <div className="editor-tabs">
                  <div className="active-tab">
                    <span className="file-type">&lt;/&gt;</span>{' '}
                    {activeFile?.name ?? 'Select a file'}
                  </div>
                  <div className="editor-controls">
                    <label className="language-control">
                      <span>Language</span>
                      <select
                        title="Changes highlighting for this file; create a new file to keep separate code."
                        value={language}
                        onChange={(event) =>
                          setLanguage(event.target.value as Language)
                        }
                      >
                        <option value="typescript">TypeScript</option>
                        <option value="javascript">JavaScript</option>
                        <option value="python">Python</option>
                        <option value="java">Java</option>
                        <option value="c">C</option>
                        <option value="cpp">C++</option>
                      </select>
                    </label>
                  </div>
                </div>
                <div className="editor-content">
                  <Suspense fallback={null}>
                    <PresenceBar
                      awareness={awareness}
                      connected={status === 'connected'}
                    />
                  </Suspense>
                  <div className="editor-breadcrumb">
                    {workspace?.name} <span>›</span>{' '}
                    <strong>{activeFile?.name ?? 'Select a file'}</strong>
                  </div>
                  <Suspense
                    fallback={
                      <p className="editor-loading" role="status">
                        Loading editor…
                      </p>
                    }
                  >
                    {document ? (
                      <CodeEditor
                        document={document}
                        awareness={awareness}
                        language={language}
                        readOnly={restoring}
                      />
                    ) : (
                      <p className="editor-loading" role="status">
                        {filesError && !activeFile
                          ? 'Unable to load files. Check the workspace setup.'
                          : filesLoading || !activeFile
                            ? 'Loading workspace files...'
                            : status === 'error'
                              ? 'Unable to start the editor. Please reload the page.'
                              : 'Preparing workspace…'}
                      </p>
                    )}
                  </Suspense>
                </div>
                <div className="output-panel">
                  <div className="output-header">
                    <button
                      className="output-toggle"
                      onClick={() => setShowOutput(!showOutput)}
                      aria-expanded={showOutput}
                      aria-controls="output-content"
                    >
                      Run &amp; output{' '}
                      <span aria-hidden="true">{showOutput ? '−' : '+'}</span>
                    </button>
                    <span className="coming-soon">CURRENT FILE</span>
                  </div>
                  <div id="output-content" hidden={!showOutput}>
                    {document && workspace && activeFile && (
                      <Suspense fallback={<p role="status">Loading output…</p>}>
                        <ExecutionPanel
                          key={activeFile.id}
                          workspaceId={workspace.id}
                          fileId={activeFile.id}
                          document={document}
                          language={language}
                          enabled={status === 'connected' && !restoring}
                        />
                      </Suspense>
                    )}
                  </div>
                </div>
                <div className="editor-footer">
                  <span>✳ &nbsp; CodeFlux preview</span>
                  <span
                    className={`connection-status connection-${status}`}
                    role="status"
                    aria-live="polite"
                  >
                    {status === 'connected'
                      ? saveStatus === 'saved'
                        ? 'Saved'
                        : saveStatus === 'error'
                          ? 'Save failed or unavailable - copy your code'
                          : saveStatus === 'saving'
                            ? 'Saving…'
                            : 'Checking save status…'
                      : status === 'syncing'
                        ? 'Connected, syncing…'
                        : status === 'connecting'
                          ? 'Connecting…'
                          : status === 'error'
                            ? 'Unable to start workspace'
                            : 'Disconnected - edits remain on this page'}
                  </span>
                </div>
              </section>
            </div>
            <div className="workspace-caption">
              <span>MADE FOR MAKING, TOGETHER.</span>
              <button disabled={restoring} onClick={() => setView('dashboard')}>
                ← Back to workspaces
              </button>
            </div>
          </main>
        )}
      </Suspense>
    </div>
  );
}
