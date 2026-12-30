import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  addMember,
  createWorkspace,
  getWorkspace,
  listMembers,
  listWorkspaces,
  type Workspace,
  type WorkspaceMember,
} from './workspaces';

interface Props {
  onHome: () => void;
  onOpen: (workspace: Workspace) => void;
}

export function WorkspaceDashboard({ onHome, onOpen }: Props) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [email, setEmail] = useState('');
  const [memberBusy, setMemberBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const controller = new AbortController();
    listWorkspaces(controller.signal)
      .then(({ workspaces: items }) => {
        if (!controller.signal.aborted) setWorkspaces(items);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setError(
            err instanceof Error ? err.message : 'Unable to load workspaces.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setDetails(null);
    setMembers([]);
    setDetailsError('');
    setNotice('');
    setEmail('');
    setDetailsLoading(true);
    Promise.all([
      getWorkspace(selected, controller.signal),
      listMembers(selected, controller.signal),
    ])
      .then(([workspace, memberList]) => {
        if (!controller.signal.aborted) {
          setDetails(workspace.workspace);
          setMembers(memberList.members);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setDetailsError(
            err instanceof Error ? err.message : 'Unable to load workspace.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailsLoading(false);
      });
    return () => controller.abort();
  }, [selected]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || Array.from(trimmed).length > 80) {
      setError('Enter a workspace name of 1–80 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { workspace } = await createWorkspace(trimmed);
      setWorkspaces((previous) => [workspace, ...previous]);
      setName('');
      setShowCreate(false);
      setSelected(workspace.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create workspace.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const workspaceId = selected;
    setMemberBusy(true);
    setDetailsError('');
    setNotice('');
    try {
      const result = await addMember(workspaceId, email);
      if (selectedRef.current === workspaceId) {
        setEmail('');
        setNotice(result.message);
      }
      try {
        const updated = await listMembers(workspaceId);
        if (selectedRef.current === workspaceId) setMembers(updated.members);
      } catch {
        if (selectedRef.current === workspaceId)
          setDetailsError(
            'The member was added, but the list could not be refreshed. Reopen this workspace to check.',
          );
      }
    } catch (err) {
      if (selectedRef.current === workspaceId)
        setDetailsError(
          err instanceof Error ? err.message : 'Unable to add member.',
        );
    } finally {
      setMemberBusy(false);
    }
  }

  return (
    <div className="dashboard-layout">
      <aside className="dashboard-sidebar" aria-label="Dashboard navigation">
        <div className="sidebar-intro">
          <span className="sidebar-intro-icon" aria-hidden="true">
            &lt;/&gt;
          </span>
          <span>
            <strong>Your space</strong>
            <small>Build better together</small>
          </span>
        </div>
        <span className="dashboard-sidebar-label">NAVIGATION</span>
        <span className="dashboard-nav-active" aria-current="page">
          <span aria-hidden="true">▤</span> Workspaces{' '}
          <span className="sidebar-nav-count">
            {loading ? '–' : workspaces.length}
          </span>
        </span>
        <button type="button" onClick={onHome}>
          ← &nbsp; Home
        </button>
        <div className="sidebar-note">
          <span aria-hidden="true">✦</span>
          <strong>Made for teamwork</strong>
          <p>Open a workspace to create and collaborate.</p>
        </div>
      </aside>
      <main className="dashboard page-width">
        <div className="breadcrumbs">
          <button onClick={onHome}>Home</button>
          <span>/</span>
          <span>Dashboard</span>
        </div>
        <div className="dashboard-heading">
          <div>
            <h1>Your workspaces</h1>
            <p>Your projects and teammates, all in one place.</p>
          </div>
          <button
            className="button button-primary"
            type="button"
            disabled={loading}
            onClick={() => {
              setShowCreate(!showCreate);
              setError('');
            }}
            aria-expanded={showCreate}
            aria-controls="create-workspace"
          >
            {showCreate ? 'Cancel' : '+ New workspace'}
          </button>
        </div>
        <div className="notice">
          <div>
            <span className="notice-eyebrow">YOUR WORKSPACE</span>
            <strong>A little progress, together.</strong>
            <span>Open a workspace to collaborate with your team.</span>
          </div>
        </div>
        <div className="section-heading">
          <div>
            <h2>
              All workspaces {!loading && <span>{workspaces.length}</span>}
            </h2>
            <p>Choose a workspace to start collaborating.</p>
          </div>
        </div>
        {showCreate && (
          <form
            id="create-workspace"
            className="workspace-form"
            onSubmit={(event) => void handleCreate(event)}
          >
            <label htmlFor="workspace-name">Workspace name</label>
            <div className="workspace-form-row">
              <input
                id="workspace-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                placeholder="e.g. Team project"
                required
              />
              <button className="button button-primary" disabled={busy}>
                {busy ? 'Creating…' : 'Create workspace'}
              </button>
            </div>
          </form>
        )}
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        {loading ? (
          <p role="status">Loading workspaces…</p>
        ) : workspaces.length === 0 && !error ? (
          <p className="empty-workspaces">
            No workspaces yet. Create one to add your teammates.
          </p>
        ) : workspaces.length > 0 ? (
          <div className="workspace-grid">
            {workspaces.map((workspace) => (
              <article className="workspace-card" key={workspace.id}>
                <div className="workspace-card-top">
                  <div className="folder-icon" aria-hidden="true">
                    {workspace.name.slice(0, 2).toUpperCase()}
                  </div>
                  <span className="sample-label">{workspace.role}</span>
                </div>
                <h3>{workspace.name}</h3>
                <p>Shared workspace for your team's files and code.</p>
                <div className="workspace-card-bottom">
                  <span className="workspace-card-role">
                    {workspace.role === 'owner' ? 'Owned by you' : 'Member'}
                  </span>
                  <div className="workspace-card-actions">
                    <button
                      className="workspace-open"
                      type="button"
                      onClick={() => onOpen(workspace)}
                    >
                      Open editor ↗
                    </button>
                    <button
                      className="workspace-members"
                      type="button"
                      onClick={() => setSelected(workspace.id)}
                    >
                      View members ↗
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : null}
        {selected && (
          <section
            className="workspace-details"
            aria-labelledby="workspace-details-heading"
          >
            <div className="workspace-details-heading">
              <h2 id="workspace-details-heading">
                {details?.name ?? 'Workspace details'}
              </h2>
              <button
                type="button"
                className="toolbar-button"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            {detailsLoading && <p role="status">Loading members…</p>}
            {detailsError && (
              <div className="auth-error" role="alert">
                {detailsError}
              </div>
            )}
            {notice && (
              <div className="auth-verified" role="status">
                {notice}
              </div>
            )}
            {details && (
              <>
                <p className="workspace-detail-description">
                  {details.role === 'owner'
                    ? 'You are the owner.'
                    : 'You are a member.'}{' '}
                  Members can see this list.
                </p>
                <ul className="member-list">
                  {members.map((member) => (
                    <li key={member.user_id}>
                      <span>{member.email ?? 'Email unavailable'}</span>
                      <span className="sample-label">{member.role}</span>
                    </li>
                  ))}
                </ul>
                {details.role === 'owner' && (
                  <form
                    className="workspace-form member-form"
                    onSubmit={(event) => void handleAddMember(event)}
                  >
                    <label htmlFor="member-email">
                      Add an existing registered user
                    </label>
                    <p>
                      Use their confirmed account email. No invitation email
                      will be sent.
                    </p>
                    <div className="workspace-form-row">
                      <input
                        id="member-email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="teammate@example.com"
                        maxLength={254}
                        required
                      />
                      <button
                        className="button button-primary"
                        disabled={memberBusy}
                      >
                        {memberBusy ? 'Adding…' : 'Add member'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
