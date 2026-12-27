import { lazy, Suspense, useState } from 'react';
import './App.css';

type View = 'welcome' | 'dashboard' | 'workspace';
const CodeEditor = lazy(() => import('./CodeEditor'));

const sampleCode = `// Your shared workspace starts here.
// This scratch file is kept in memory only.

function welcome(team: string) {
  return \`Let's build something, \${team}.\`;
}

console.log(welcome('together'));`;

function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        ✳
      </span>
      <span>
        codeflux<span className="brand-dot">.</span>
      </span>
    </span>
  );
}

export function App() {
  const [view, setView] = useState<View>('welcome');
  const [code, setCode] = useState(sampleCode);
  const [language, setLanguage] = useState('typescript');

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand-button"
          onClick={() => setView('welcome')}
          aria-label="CodeFlux home"
        >
          <Brand />
        </button>
        <div className="topbar-right">
          <span className="preview-pill">
            <span /> PREVIEW MODE
          </span>
          <button className="top-link" onClick={() => setView('dashboard')}>
            Dashboard <span aria-hidden="true">↗</span>
          </button>
        </div>
      </header>

      {view === 'welcome' && (
        <main className="welcome-page">
          <div className="welcome-copy">
            <div className="section-kicker">
              <span className="kicker-line" /> A BETTER WAY TO BUILD TOGETHER
            </div>
            <h1>
              Good ideas are
              <br />
              <em>better together.</em>
            </h1>
            <p className="hero-description">
              One shared space for your team to think, write, and create.
              CodeFlux brings your ideas and your people together.
            </p>
            <div className="hero-actions">
              <button
                className="button button-primary"
                onClick={() => setView('dashboard')}
              >
                Explore workspace <span aria-hidden="true">↗</span>
              </button>
              <span className="action-note">
                A first look at what’s coming.
              </span>
            </div>
            <div className="hero-bottom">
              <span className="mini-avatars" aria-hidden="true">
                <i>A</i>
                <i>K</i>
                <i>S</i>
              </span>
              <span>Made for teams who make things.</span>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-star star-one">✳</div>
            <div className="art-star star-two">✦</div>
            <div className="floating-card">
              <div className="floating-top">
                <span className="window-dots">● ● ●</span>
                <span>our-next-idea.ts</span>
                <span>↗</span>
              </div>
              <div className="floating-code">
                <p>
                  <b>01</b> <span className="purple">const</span> idea = {'{'}
                </p>
                <p>
                  <b>02</b> &nbsp; people:{' '}
                  <span className="green">'together'</span>,
                </p>
                <p>
                  <b>03</b> &nbsp; possibilities:{' '}
                  <span className="green">'endless'</span>
                </p>
                <p>
                  <b>04</b> {'}'};
                </p>
                <p>
                  <b>05</b>
                </p>
                <p>
                  <b>06</b> <span className="purple">let's</span> create
                  <span className="code-cursor">│</span>
                </p>
              </div>
            </div>
            <div className="art-label">
              <span className="label-icon">✦</span>
              <span>
                <strong>Better, together</strong>
                <small>A little collaboration goes a long way.</small>
              </span>
            </div>
          </div>
          <div className="welcome-footer">
            <span>YOUR IDEAS, IN GOOD COMPANY.</span>
            <span>01 / 03 &nbsp; ━━━</span>
          </div>
        </main>
      )}

      {view === 'dashboard' && (
        <main className="dashboard page-width">
          <div className="breadcrumbs">
            <button onClick={() => setView('welcome')}>Home</button>
            <span>/</span>
            <span>Dashboard</span>
          </div>
          <div className="dashboard-heading">
            <div>
              <p className="section-kicker">
                <span className="kicker-line" /> YOUR SPACE TO CREATE
              </p>
              <h1>
                Welcome to <em>CodeFlux.</em>
              </h1>
              <p>
                Everything starts with a little idea and a place to build it.
              </p>
            </div>
            <span className="outline-icon" aria-hidden="true">
              ✳
            </span>
          </div>
          <div className="notice">
            <span className="notice-icon" aria-hidden="true">
              i
            </span>
            <span>
              <strong>You’re exploring a preview.</strong> Sign-in and saved
              workspaces are coming soon.
            </span>
          </div>
          <div className="section-heading">
            <div>
              <p className="overline">PICK UP WHERE YOU LEFT OFF</p>
              <h2>
                Your workspaces <span>01</span>
              </h2>
            </div>
            <button className="button button-disabled" disabled>
              + &nbsp; New workspace
            </button>
          </div>
          <article className="workspace-card">
            <div className="workspace-card-top">
              <div className="folder-icon" aria-hidden="true">
                ⌘
              </div>
              <span className="sample-label">SAMPLE</span>
            </div>
            <h3>First workspace</h3>
            <p>A little preview of your future workspace.</p>
            <div className="workspace-card-bottom">
              <span>
                <span className="tiny-dot" /> Preview only
              </span>
              <button
                onClick={() => setView('workspace')}
                aria-label="Open sample workspace"
              >
                Open workspace <span aria-hidden="true">↗</span>
              </button>
            </div>
          </article>
          <div className="dashboard-footnote">
            <span>✳</span>
            <p>
              <strong>Something good is taking shape.</strong>
              <br />
              Your team’s workspaces will live here once they’re ready.
            </p>
          </div>
        </main>
      )}

      {view === 'workspace' && (
        <main className="workspace-page">
          <div className="workspace-header">
            <div>
              <div className="breadcrumbs">
                <button onClick={() => setView('dashboard')}>Workspaces</button>
                <span>/</span>
                <span>First workspace</span>
              </div>
              <h1>
                First workspace <span className="sample-label">SAMPLE</span>
              </h1>
            </div>
            <div className="workspace-actions">
              <span className="preview-text">
                <span className="tiny-dot" /> Preview only
              </span>
              <button className="button button-disabled" disabled>
                Invite team
              </button>
            </div>
          </div>
          <div className="workspace-notice">
            Your edits are temporary and will be lost when you refresh or close
            this page. Saving, collaboration and execution are not available
            yet.
          </div>
          <div className="ide">
            <aside className="file-sidebar" aria-label="Files">
              <div className="panel-title">
                <span>EXPLORER</span>
                <span aria-hidden="true">···</span>
              </div>
              <div className="project-label">
                <span>⌄</span> FIRST WORKSPACE
              </div>
              <div className="file-active">
                <span className="file-type">✎</span> Scratch file{' '}
                <span className="file-dot">●</span>
              </div>
              <p className="sidebar-hint">File management is coming soon.</p>
            </aside>
            <section className="editor-pane" aria-label="Code editor">
              <div className="editor-tabs">
                <div className="active-tab">
                  <span className="file-type">✎</span> Scratch file
                </div>
                <label className="language-control">
                  <span>Language</span>
                  <select
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                  >
                    <option value="typescript">TypeScript</option>
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="java">Java</option>
                    <option value="cpp">C++</option>
                  </select>
                </label>
              </div>
              <div className="editor-content">
                <div className="editor-breadcrumb">
                  first-workspace <span>›</span> <strong>Scratch file</strong>
                </div>
                <Suspense
                  fallback={
                    <p className="editor-loading" role="status">
                      Loading editor…
                    </p>
                  }
                >
                  <CodeEditor
                    value={code}
                    language={language}
                    onChange={setCode}
                  />
                </Suspense>
              </div>
              <div className="output-panel">
                <div className="output-header">
                  <span>OUTPUT</span>
                  <span>TERMINAL</span>
                  <span className="coming-soon">COMING SOON</span>
                </div>
                <p>
                  <span>›_</span> Run output will appear here once code
                  execution is available.
                </p>
              </div>
              <div className="editor-footer">
                <span>✳ &nbsp; CodeFlux preview</span>
                <span>Temporary scratch file &nbsp; · &nbsp; UTF-8</span>
              </div>
            </section>
          </div>
          <div className="workspace-caption">
            <span>MADE FOR MAKING, TOGETHER.</span>
            <button onClick={() => setView('dashboard')}>
              ← Back to workspaces
            </button>
          </div>
        </main>
      )}
    </div>
  );
}
