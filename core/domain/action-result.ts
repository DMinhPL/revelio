export type ActionIssue = { path: string; message: string };

export type ActionResult<O = unknown> =
  | { ok: true; data: O; message?: string }
  | { ok: false; error: string; issues?: ActionIssue[] };

/** Signature that works for <form action>, useActionState and direct calls. */
export type ServerAction<O = unknown> = (a: unknown, b?: unknown) => Promise<ActionResult<O>>;
