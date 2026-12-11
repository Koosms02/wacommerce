import { vi } from "vitest";
import { doc } from "../../src/lib/db";
import { createMemoryDynamo } from "../../dev/memoryDynamo";

/** Replace the DynamoDB client with an in-memory table for the current test. */
export function installFakeDynamo() {
  process.env.TABLE_NAME = "TestTable";
  const mem = createMemoryDynamo();
  const spy = vi.spyOn(doc, "send").mockImplementation(mem.send as never);
  return { ...mem, restore: () => spy.mockRestore() };
}
