import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

type Item = Record<string, unknown>;

/**
 * In-memory implementation of the document-client calls lib/db.ts makes.
 * Used by unit tests and the local dev server. Records every PK touched.
 */
export function createMemoryDynamo() {
  const store = new Map<string, Item>();
  const touchedPks: string[] = [];
  const k = (pk: unknown, sk: unknown) => `${pk}|${sk}`;
  const fail = () => {
    throw new ConditionalCheckFailedException({ message: "The conditional request failed", $metadata: {} });
  };
  /** Evaluates the small condition language lib/db.ts uses. */
  const checkCondition = (
    cond: string | undefined,
    item: Item | undefined,
    names: Record<string, string> = {},
    values: Record<string, unknown> = {},
  ) => {
    if (!cond) return;
    const resolve = (n: string) => names[n] ?? n;
    for (const clause of cond.split(" AND ")) {
      let m: RegExpExecArray | null;
      if ((m = /^attribute_exists\((.+)\)$/.exec(clause))) {
        if (!item || item[resolve(m[1])] === undefined) fail();
      } else if ((m = /^attribute_not_exists\((.+)\)$/.exec(clause))) {
        if (item && item[resolve(m[1])] !== undefined) fail();
      } else if ((m = /^(#\w+) = (:\w+)$/.exec(clause))) {
        if (!item || item[resolve(m[1])] !== values[m[2]]) fail();
      } else {
        throw new Error(`memoryDynamo: unsupported condition ${clause}`);
      }
    }
  };

  async function send(cmd: unknown): Promise<unknown> {
    if (cmd instanceof GetCommand) {
      const { PK, SK } = cmd.input.Key as Item;
      touchedPks.push(String(PK));
      const item = store.get(k(PK, SK));
      return { Item: item ? structuredClone(item) : undefined };
    }
    if (cmd instanceof PutCommand) {
      const item = cmd.input.Item as Item;
      touchedPks.push(String(item.PK));
      checkCondition(cmd.input.ConditionExpression, store.get(k(item.PK, item.SK)));
      const clean = Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined));
      store.set(k(item.PK, item.SK), structuredClone(clean));
      return {};
    }
    if (cmd instanceof UpdateCommand) {
      const { PK, SK } = cmd.input.Key as Item;
      touchedPks.push(String(PK));
      const existing = store.get(k(PK, SK));
      const names = cmd.input.ExpressionAttributeNames ?? {};
      const values = cmd.input.ExpressionAttributeValues ?? {};
      checkCondition(cmd.input.ConditionExpression, existing, names, values);
      const updated: Item = { ...(existing ?? { PK, SK }) };
      for (const part of cmd.input.UpdateExpression!.replace(/^SET /, "").split(", ")) {
        const [n, v] = part.split(" = ");
        updated[names[n]] = values[v];
      }
      store.set(k(PK, SK), updated);
      return {};
    }
    if (cmd instanceof QueryCommand && cmd.input.IndexName === "GSI1") {
      const pk = (cmd.input.ExpressionAttributeValues as Item)[":pk"];
      return { Items: structuredClone([...store.values()].filter((i) => i.GSI1PK === pk)) };
    }
    if (cmd instanceof QueryCommand) {
      const values = cmd.input.ExpressionAttributeValues as Item;
      const pk = values[":pk"] as string;
      const prefix = values[":sk"] as string | undefined;
      touchedPks.push(pk);
      const items = [...store.values()].filter((i) => i.PK === pk && (!prefix || String(i.SK).startsWith(prefix)));
      return { Items: structuredClone(items) };
    }
    throw new Error(`memoryDynamo: unsupported command ${(cmd as object).constructor.name}`);
  }

  return {
    send,
    store,
    touchedPks,
    get: (pk: string, sk: string) => store.get(k(pk, sk)),
    put: (item: Item) => store.set(k(item.PK, item.SK), structuredClone(item)),
  };
}
