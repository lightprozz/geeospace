// Appwrite Function entry (runtime node-22). Execute with users permission; Appwrite injects the caller id and a dynamic key.
import { createService, serverClient, dispatch } from '../../core/service.mjs';

export default async ({ req, res, error }) => {
  const client = serverClient({ endpoint: process.env.APPWRITE_FUNCTION_API_ENDPOINT, projectId: process.env.APPWRITE_FUNCTION_PROJECT_ID, key: req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY });
  const out = await dispatch(createService(client), req.headers['x-appwrite-user-id'], req.bodyJson ?? req.body);
  if (out.status === 500) error(JSON.stringify(out.body));
  return res.json(out.body, out.status);
};
