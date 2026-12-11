// Local shim for "@hatch/space-sdk" — lets the online space's server actions
// run unchanged inside the standalone desktop app (Node + better-sqlite3).
// defineAction just keeps the {description, request, response, handler}
// shape; the desktop server validates `request` with zod and calls handler
// with a local Ctx ({ db, invalidateQueries }).
import { z } from "zod";

export { z };

export type Ctx = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: <T>() => any;
  invalidateQueries: () => void;
};

export type ActionDef = {
  description?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  request: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  response: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (ctx: Ctx, args: any) => Promise<any>;
};

export function defineAction<TReq, TRes>(config: {
  description?: string;
  request: import("zod").ZodType<TReq>;
  response: import("zod").ZodType<TRes>;
  handler: (ctx: Ctx, args: TReq) => Promise<TRes>;
}): ActionDef {
  return config as unknown as ActionDef;
}

export type ActionsModule = Record<string, ActionDef>;
