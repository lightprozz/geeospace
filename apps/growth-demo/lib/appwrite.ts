// Appwrite data layer for the growth demo. Reads go straight to TablesDB with the teacher's session;
// every ledger write goes through the growth-api Function (or the gateway on hosts without a Functions executor),
// which validates against the catalog and is the source of truth. The local demo stays in model.ts/seed.ts.
import { Account, Client, Functions, Query, TablesDB, type Models } from 'appwrite';
import type { Activity, Assessment, Award, State } from './model';

export type AppwriteConfig = { endpoint: string; projectId: string; write: 'function' | 'gateway'; functionId: string; gatewayUrl?: string };
export type ConnectionStatus =
  | { kind: 'local'; reason: string }
  | { kind: 'unreachable'; reason: string }
  | { kind: 'signed_out' }
  | { kind: 'connected'; user: { id: string; name: string; email: string } };
export type AssessmentInput = Omit<Assessment, 'score' | 'createdAt'>;
export type WriteResult<T> = { ok: true; value: T; replay: boolean } | { ok: false; code: string; message: string };

// Literal process.env.NEXT_PUBLIC_* references so Next inlines them at build time.
export function appwriteConfig(): AppwriteConfig | null {
  const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  if (!endpoint || !projectId) return null;
  const gatewayUrl = process.env.NEXT_PUBLIC_GROWTH_GATEWAY_URL || undefined;
  return { endpoint, projectId, gatewayUrl, write: gatewayUrl ? 'gateway' : 'function', functionId: process.env.NEXT_PUBLIC_GROWTH_FUNCTION_ID || 'growth-api' };
}

type AssessmentRow = Models.Row & { studentId: string; outcomeCode: string; session: string; ratings: number[]; score: number; evidence: string; assessedAt: string; supersedesId: string | null; status: string; responses?: string[]; formId?: 'A' | 'B' | null; instrumentVersion?: number; conditionPolicyVersion?: number | null };
type AwardRow = Models.Row & { studentId: string; badgeCode: string; reason: string; xp: number; revokedAt: string | null; revokeReason: string | null };
type AuditRow = Models.Row & { studentId: string | null; title: string; detail: string | null };

export const toAssessment = (r: AssessmentRow): Assessment => ({
  id: r.$id, studentId: r.studentId, outcomeId: r.outcomeCode, session: r.session, ratings: r.ratings, score: r.score, evidence: r.evidence, createdAt: r.assessedAt,
  ...(r.supersedesId ? { supersedes: r.supersedesId } : {}),
  ...(r.responses?.length ? { responses: r.responses } : {}),
  ...(r.formId ? { formId: r.formId } : {}),
  ...(r.instrumentVersion ? { instrumentVersion: r.instrumentVersion } : {}),
  ...(r.conditionPolicyVersion ? { conditionPolicyVersion: r.conditionPolicyVersion } : {}),
});
export const toAward = (r: AwardRow): Award => ({
  id: r.$id, studentId: r.studentId, badgeId: r.badgeCode, reason: r.reason, xp: r.xp, createdAt: r.$createdAt,
  ...(r.revokedAt ? { revokedAt: r.revokedAt, revokeReason: r.revokeReason ?? '' } : {}),
});
export const toActivity = (r: AuditRow): Activity => ({ id: r.$id, studentId: r.studentId ?? '', title: r.title, detail: r.detail ?? '', createdAt: r.$createdAt });

export function createAppwriteBackend(config: AppwriteConfig) {
  const client = new Client().setEndpoint(config.endpoint).setProject(config.projectId);
  const account = new Account(client);
  const tables = new TablesDB(client);
  const functions = new Functions(client);

  async function listAll<R extends Models.Row>(databaseId: string, tableId: string, queries: string[] = []): Promise<R[]> {
    const out: R[] = [];
    for (let cursor: string | undefined; ; ) {
      const page = await tables.listRows<R>({ databaseId, tableId, queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
      out.push(...page.rows);
      if (page.rows.length < 100) return out;
      cursor = page.rows.at(-1)!.$id;
    }
  }

  async function call<T>(action: string, payload: unknown): Promise<WriteResult<T>> {
    const body = JSON.stringify({ action, payload });
    let status: number, text: string;
    try {
      if (config.write === 'gateway') {
        const { jwt } = await account.createJWT();
        const res = await fetch(`${config.gatewayUrl}/v1/growth`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-appwrite-jwt': jwt }, body });
        status = res.status; text = await res.text();
      } else {
        const ex = await functions.createExecution({ functionId: config.functionId, body, async: false });
        status = ex.responseStatusCode; text = ex.responseBody;
      }
    } catch (e) {
      return { ok: false, code: 'network', message: e instanceof Error ? e.message : 'Không gọi được máy chủ.' };
    }
    try {
      const json = JSON.parse(text);
      if (json.ok) return { ok: true, value: json as T, replay: !!json.replay };
      return { ok: false, code: json.code ?? String(status), message: json.message ?? 'Máy chủ từ chối yêu cầu.' };
    } catch {
      return { ok: false, code: String(status), message: 'Phản hồi không hợp lệ từ máy chủ.' };
    }
  }

  return {
    mode: 'appwrite' as const,
    config,
    /** Live check: pings the server, then asks for the signed-in user. Env vars alone never count as connected. */
    async status(): Promise<ConnectionStatus> {
      try { await client.ping(); } catch (e) { return { kind: 'unreachable', reason: e instanceof Error ? e.message : String(e) }; }
      try { const u = await account.get(); return { kind: 'connected', user: { id: u.$id, name: u.name, email: u.email } }; } catch { return { kind: 'signed_out' }; }
    },
    signIn: (email: string, password: string) => account.createEmailPasswordSession({ email, password }),
    signOut: () => account.deleteSession({ sessionId: 'current' }),
    /** Loads the state the demo renders. Rows are filtered by Appwrite permissions (class team). */
    async loadState(): Promise<State> {
      const [assessments, awards, activity] = await Promise.all([
        listAll<AssessmentRow>('learning', 'assessment_records', [Query.notEqual('status', 'rejected'), Query.orderAsc('$createdAt')]),
        // Rule badges are derived from signals in the UI as on the server; only teacher-granted awards belong in State.awards.
        listAll<AwardRow>('achievements', 'awards', [Query.equal('source', 'manual'), Query.orderAsc('$createdAt')]),
        listAll<AuditRow>('achievements', 'audit_log', [Query.orderDesc('$createdAt')]),
      ]);
      return { version: 1, assessments: assessments.map(toAssessment), awards: awards.map(toAward), activity: activity.map(toActivity) };
    },
    async appendAssessment(input: AssessmentInput): Promise<WriteResult<Assessment>> {
      const r = await call<{ record: AssessmentRow }>('createAssessment', input);
      return r.ok ? { ...r, value: toAssessment(r.value.record) } : r;
    },
    async grantBadge(input: { id: string; studentId: string; badgeId: string; reason: string }): Promise<WriteResult<Award>> {
      const r = await call<{ award: AwardRow }>('grantBadge', input);
      return r.ok ? { ...r, value: toAward(r.value.award) } : r;
    },
    async revokeBadge(input: { id: string; reason: string }): Promise<WriteResult<Award>> {
      const r = await call<{ award: AwardRow }>('revokeBadge', input);
      return r.ok ? { ...r, value: toAward(r.value.award) } : r;
    },
  };
}
export type AppwriteBackend = ReturnType<typeof createAppwriteBackend>;

/** Returns the Appwrite backend when configured, else null: callers then stay on the local demo and must label it as such. */
export function appwriteBackend(): AppwriteBackend | null {
  const config = appwriteConfig();
  return config ? createAppwriteBackend(config) : null;
}
