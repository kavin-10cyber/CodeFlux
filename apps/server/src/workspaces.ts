import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import type { SupabaseAuthConfig } from './auth.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validFileName = (value: string) =>
  Array.from(value).length >= 1 &&
  Array.from(value).length <= 100 &&
  value !== '.' &&
  value !== '..' &&
  !Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return character === '/' || character === '\\' || code < 32 || code === 127;
  });

type RpcResult =
  { ok: true; data: unknown } | { ok: false; status: number; message: string };

async function rpc(
  config: SupabaseAuthConfig,
  req: Request,
  name: string,
  args: object,
): Promise<RpcResult> {
  try {
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: req.headers.authorization ?? '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    const payload: unknown =
      response.status === 204 ? null : await response.json();
    if (response.ok) return { ok: true, data: payload };
    const code =
      typeof payload === 'object' && payload !== null && 'code' in payload
        ? String(payload.code)
        : '';
    if (code === '42501' || response.status === 403)
      return {
        ok: false,
        status: 403,
        message: 'Workspace not found or access denied.',
      };
    if (code === 'P0002')
      return {
        ok: false,
        status: 404,
        message: 'Registered user not available.',
      };
    if (code === '23505')
      return {
        ok: false,
        status: 409,
        message: 'That user is already a member.',
      };
    if (code === '22023')
      return {
        ok: false,
        status: 400,
        message: 'Invalid workspace information.',
      };
    if (response.status === 401 || code === '28000')
      return { ok: false, status: 401, message: 'Please sign in again.' };
    return {
      ok: false,
      status: 503,
      message: 'Workspace service is unavailable. Check database setup.',
    };
  } catch {
    return {
      ok: false,
      status: 503,
      message: 'Workspace service is unavailable. Please try again.',
    };
  }
}

function sendError(res: Response, result: Extract<RpcResult, { ok: false }>) {
  res.status(result.status).json({ error: result.message });
}

export function createWorkspaceRouter(
  config: SupabaseAuthConfig,
  requireAuth: RequestHandler,
) {
  const router = Router();
  router.use(requireAuth);

  router.get('/:workspaceId/files', async (req, res) => {
    if (!uuid.test(req.params.workspaceId))
      return void res.status(400).json({ error: 'Invalid workspace ID.' });
    const result = await rpc(config, req, 'codeflux_list_files', {
      p_workspace_id: req.params.workspaceId,
    });
    if (!result.ok) return sendError(res, result);
    if (!Array.isArray(result.data))
      return void res
        .status(503)
        .json({ error: 'File service returned an unexpected response.' });
    res.json({ files: result.data });
  });

  router.post('/:workspaceId/files', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!uuid.test(req.params.workspaceId) || !validFileName(name))
      return void res.status(400).json({
        error: 'Enter a valid file name of 1-100 characters without slashes.',
      });
    const result = await rpc(config, req, 'codeflux_create_file', {
      p_workspace_id: req.params.workspaceId,
      p_name: name,
    });
    if (!result.ok)
      return void res.status(result.status).json({
        error:
          result.status === 409
            ? 'A file with this name already exists.'
            : result.message,
      });
    if (!Array.isArray(result.data) || result.data.length !== 1)
      return void res
        .status(503)
        .json({ error: 'File service returned an unexpected response.' });
    res.status(201).json({ file: result.data[0] });
  });

  router.patch('/:workspaceId/files/:fileId', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (
      !uuid.test(req.params.workspaceId) ||
      !uuid.test(req.params.fileId) ||
      !validFileName(name)
    )
      return void res.status(400).json({
        error: 'Enter a valid file name of 1-100 characters without slashes.',
      });
    const result = await rpc(config, req, 'codeflux_rename_file', {
      p_workspace_id: req.params.workspaceId,
      p_file_id: req.params.fileId,
      p_name: name,
    });
    if (!result.ok)
      return void res.status(result.status).json({
        error:
          result.status === 409
            ? 'A file with this name already exists.'
            : result.status === 404
              ? 'File not found.'
              : result.message,
      });
    if (!Array.isArray(result.data) || result.data.length !== 1)
      return void res
        .status(503)
        .json({ error: 'File service returned an unexpected response.' });
    res.json({ file: result.data[0] });
  });

  router.get('/', async (req, res) => {
    const result = await rpc(config, req, 'codeflux_list_workspaces', {});
    if (!result.ok) return sendError(res, result);
    if (!Array.isArray(result.data))
      return void res
        .status(503)
        .json({ error: 'Workspace service returned an unexpected response.' });
    res.json({ workspaces: result.data });
  });

  router.post('/', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || Array.from(name).length > 80)
      return void res
        .status(400)
        .json({ error: 'Enter a workspace name of 1–80 characters.' });
    const result = await rpc(config, req, 'codeflux_create_workspace', {
      p_name: name,
    });
    if (!result.ok) return sendError(res, result);
    if (!Array.isArray(result.data) || result.data.length !== 1)
      return void res
        .status(503)
        .json({ error: 'Workspace service returned an unexpected response.' });
    res.status(201).json({ workspace: result.data[0] });
  });

  router.get('/:workspaceId', async (req, res) => {
    if (!uuid.test(req.params.workspaceId))
      return void res.status(400).json({ error: 'Invalid workspace ID.' });
    const result = await rpc(config, req, 'codeflux_workspace_details', {
      p_workspace_id: req.params.workspaceId,
    });
    if (!result.ok) return sendError(res, result);
    if (!Array.isArray(result.data))
      return void res
        .status(503)
        .json({ error: 'Workspace service returned an unexpected response.' });
    if (result.data.length === 0)
      return void res
        .status(404)
        .json({ error: 'Workspace not found or access denied.' });
    if (result.data.length !== 1)
      return void res
        .status(503)
        .json({ error: 'Workspace service returned an unexpected response.' });
    res.json({ workspace: result.data[0] });
  });

  router.get('/:workspaceId/members', async (req, res) => {
    if (!uuid.test(req.params.workspaceId))
      return void res.status(400).json({ error: 'Invalid workspace ID.' });
    const result = await rpc(config, req, 'codeflux_list_workspace_members', {
      p_workspace_id: req.params.workspaceId,
    });
    if (!result.ok) return sendError(res, result);
    if (!Array.isArray(result.data))
      return void res
        .status(503)
        .json({ error: 'Workspace service returned an unexpected response.' });
    res.json({ members: result.data });
  });

  router.post('/:workspaceId/members', async (req, res) => {
    if (!uuid.test(req.params.workspaceId))
      return void res.status(400).json({ error: 'Invalid workspace ID.' });
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    if (email.length > 254 || !emailPattern.test(email))
      return void res
        .status(400)
        .json({ error: 'Enter a valid email address.' });
    const result = await rpc(config, req, 'codeflux_add_workspace_member', {
      p_workspace_id: req.params.workspaceId,
      p_email: email,
    });
    if (!result.ok) return sendError(res, result);
    res
      .status(201)
      .json({ message: 'Member added. No invitation email was sent.' });
  });

  return router;
}
