import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type QueryCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";

/**
 * Data access for the single table. Every function takes the sellerId from the
 * verified token (see auth.ts) and builds the PK itself, so no handler can
 * address another seller's items.
 */
export const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

export type Item = Record<string, unknown>;

const KEY_ATTRS = ["PK", "SK", "GSI1PK", "GSI1SK"] as const;

function tableName(): string {
  const name = process.env.TABLE_NAME;
  if (!name) throw new Error("TABLE_NAME is not set");
  return name;
}

export const sellerPk = (sellerId: string) => `SELLER#${sellerId}`;

export const SK = {
  profile: "PROFILE",
  settings: "SETTINGS",
  payments: "PAYMENTS",
  whatsapp: "WHATSAPP",
  product: (id: string) => `PRODUCT#${id}`,
  import: (id: string) => `IMPORT#${id}`,
} as const;

/** Remove key attributes before returning an item to a client. */
export function stripKeys<T extends Item>(item: T): Omit<T, (typeof KEY_ATTRS)[number]> {
  const copy: Item = { ...item };
  for (const k of KEY_ATTRS) delete copy[k];
  return copy as Omit<T, (typeof KEY_ATTRS)[number]>;
}

export async function getItem<T extends Item = Item>(sellerId: string, sk: string): Promise<T | null> {
  const res = await doc.send(
    new GetCommand({ TableName: tableName(), Key: { PK: sellerPk(sellerId), SK: sk } }),
  );
  return (res.Item as T | undefined) ?? null;
}

export type PutMode = "create" | "replace" | "upsert";

/**
 * Write a whole item.
 * - create:  fails with ConditionalCheckFailed if it already exists
 * - replace: fails if it does not exist
 * - upsert:  no condition
 */
export async function putItem(
  sellerId: string,
  sk: string,
  attrs: Item,
  mode: PutMode = "upsert",
): Promise<void> {
  const condition =
    mode === "create"
      ? "attribute_not_exists(PK)"
      : mode === "replace"
        ? "attribute_exists(PK)"
        : undefined;
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      // Keys last so attrs can never override them.
      Item: { ...attrs, PK: sellerPk(sellerId), SK: sk },
      ConditionExpression: condition,
    }),
  );
}

export interface UpdateConditions {
  /** Only update if this attribute is not set yet (e.g. "confirmedAt"). */
  ifMissing?: string;
  /** Only update if these attributes currently have these values. */
  ifEquals?: Record<string, unknown>;
}

/**
 * SET the given attributes on an existing item. Fails with ConditionalCheckFailed
 * if the item does not exist or a condition does not hold.
 */
export async function updateItem(
  sellerId: string,
  sk: string,
  attrs: Item,
  conditions: UpdateConditions = {},
): Promise<void> {
  const entries = Object.entries(attrs).filter(([k]) => !(KEY_ATTRS as readonly string[]).includes(k));
  if (entries.length === 0) return;
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const sets = entries.map(([k, v], i) => {
    names[`#k${i}`] = k;
    values[`:v${i}`] = v;
    return `#k${i} = :v${i}`;
  });
  const conds = ["attribute_exists(PK)"];
  if (conditions.ifMissing) {
    names["#m0"] = conditions.ifMissing;
    conds.push("attribute_not_exists(#m0)");
  }
  Object.entries(conditions.ifEquals ?? {}).forEach(([k, v], i) => {
    names[`#e${i}`] = k;
    values[`:e${i}`] = v;
    conds.push(`#e${i} = :e${i}`);
  });
  await doc.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: sellerPk(sellerId), SK: sk },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ConditionExpression: conds.join(" AND "),
    }),
  );
}

/** All of a seller's items, optionally only those whose SK starts with a prefix. */
export async function queryItems<T extends Item = Item>(
  sellerId: string,
  skPrefix?: string,
  projection?: string[],
): Promise<T[]> {
  const input: QueryCommandInput = {
    TableName: tableName(),
    KeyConditionExpression: skPrefix ? "PK = :pk AND begins_with(SK, :sk)" : "PK = :pk",
    ExpressionAttributeValues: skPrefix
      ? { ":pk": sellerPk(sellerId), ":sk": skPrefix }
      : { ":pk": sellerPk(sellerId) },
  };
  if (projection?.length) {
    input.ProjectionExpression = projection.map((_, i) => `#p${i}`).join(", ");
    input.ExpressionAttributeNames = Object.fromEntries(projection.map((p, i) => [`#p${i}`, p]));
  }
  const items: T[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const res = await doc.send(new QueryCommand({ ...input, ExclusiveStartKey: startKey }));
    items.push(...((res.Items ?? []) as T[]));
    startKey = res.LastEvaluatedKey;
  } while (startKey);
  return items;
}

/**
 * GSI1 lookup: which seller (if any) has connected this WhatsApp phone number.
 * The only read that is not scoped to the caller's own seller; it returns just
 * the owning seller's id so a number cannot be connected to two sellers.
 */
export async function findSellerIdByPhoneNumberId(phoneNumberId: string): Promise<string | null> {
  const res = await doc.send(
    new QueryCommand({
      TableName: tableName(),
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk",
      ExpressionAttributeValues: { ":pk": `PHONE#${phoneNumberId}` },
      ProjectionExpression: "GSI1SK",
      Limit: 1,
    }),
  );
  const sk = res.Items?.[0]?.GSI1SK;
  return typeof sk === "string" ? sk.replace(/^SELLER#/, "") : null;
}

export function isConditionFailed(err: unknown): boolean {
  return (
    err instanceof ConditionalCheckFailedException ||
    (err instanceof Error && err.name === "ConditionalCheckFailedException")
  );
}

export const nowIso = () => new Date().toISOString();
