import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { ulid } from "ulid";
import { required } from "./config";

/**
 * AuthTable items (PK = EMAIL#<lowercased email>):
 *   SK USER  userId, email, createdAt
 *   SK CODE  hash, salt, codeExpiresAt, attempts, sentAt, sendCount, windowStart, expiresAt (TTL)
 */
export interface CodeRecord {
  email: string;
  /** HMAC of the code; absent once the code was used. */
  hash?: string;
  salt?: string;
  codeExpiresAt?: number;
  attempts: number;
  sentAt: number;
  /** Codes sent in the current one-hour window that started at windowStart. */
  sendCount: number;
  windowStart: number;
}

export interface Store {
  getCode(email: string): Promise<CodeRecord | undefined>;
  putCode(record: CodeRecord): Promise<void>;
  /** Puts back the previous record (or removes it) when the email could not be sent. */
  restoreCode(email: string, previous: CodeRecord | undefined): Promise<void>;
  /** Atomically counts one attempt on this exact code. False if the code changed, was used or ran out of attempts. */
  claimAttempt(email: string, hash: string, maxAttempts: number): Promise<boolean>;
  /** Marks the code used. False if it was used already (or replaced). */
  consumeCode(email: string, hash: string): Promise<boolean>;
  /** Returns the user's stable ID, creating the user on first sign-in. */
  getOrCreateUser(email: string, now: number): Promise<string>;
}

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const pk = (email: string) => `EMAIL#${email}`;
const table = () => required("TABLE_NAME");

async function conditional(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

export const store: Store = {
  async getCode(email) {
    const res = await doc.send(
      new GetCommand({ TableName: table(), Key: { PK: pk(email), SK: "CODE" }, ConsistentRead: true }),
    );
    return res.Item as CodeRecord | undefined;
  },

  async putCode(record) {
    // Keep the item for the whole rate-limit window, then let TTL delete it.
    const expiresAt = Math.max(record.codeExpiresAt ?? 0, record.windowStart + 3600);
    await doc.send(
      new PutCommand({
        TableName: table(),
        Item: { PK: pk(record.email), SK: "CODE", ...record, expiresAt },
      }),
    );
  },

  async restoreCode(email, previous) {
    if (previous) return store.putCode(previous);
    await doc.send(new DeleteCommand({ TableName: table(), Key: { PK: pk(email), SK: "CODE" } }));
  },

  claimAttempt(email, hash, maxAttempts) {
    return conditional(() =>
      doc.send(
        new UpdateCommand({
          TableName: table(),
          Key: { PK: pk(email), SK: "CODE" },
          UpdateExpression: "SET attempts = attempts + :one",
          ConditionExpression: "#h = :h AND attempts < :max",
          ExpressionAttributeNames: { "#h": "hash" },
          ExpressionAttributeValues: { ":one": 1, ":h": hash, ":max": maxAttempts },
        }),
      ),
    );
  },

  consumeCode(email, hash) {
    return conditional(() =>
      doc.send(
        new UpdateCommand({
          TableName: table(),
          Key: { PK: pk(email), SK: "CODE" },
          UpdateExpression: "REMOVE #h, salt, codeExpiresAt",
          ConditionExpression: "#h = :h",
          ExpressionAttributeNames: { "#h": "hash" },
          ExpressionAttributeValues: { ":h": hash },
        }),
      ),
    );
  },

  async getOrCreateUser(email, now) {
    const key = { PK: pk(email), SK: "USER" };
    const existing = await doc.send(new GetCommand({ TableName: table(), Key: key, ConsistentRead: true }));
    if (existing.Item) return existing.Item.userId as string;

    const userId = ulid();
    const created = await conditional(() =>
      doc.send(
        new PutCommand({
          TableName: table(),
          Item: { ...key, userId, email, createdAt: new Date(now * 1000).toISOString() },
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      ),
    );
    if (created) return userId;
    // Another request created the user at the same moment.
    const again = await doc.send(new GetCommand({ TableName: table(), Key: key, ConsistentRead: true }));
    return again.Item!.userId as string;
  },
};
