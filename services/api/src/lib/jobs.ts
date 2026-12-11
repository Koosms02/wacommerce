import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";

const client = new LambdaClient({});

export interface ImportJob {
  sellerId: string;
  importId: string;
}

export interface AssistantJob {
  sellerId: string;
  chatId: string;
  messageId: string;
}

/** Background jobs. One object so tests and the dev server can replace it. */
export const jobs = {
  /** Start the import worker asynchronously (InvocationType "Event"); returns immediately. */
  async startImport(job: ImportJob): Promise<void> {
    const fn = process.env.IMPORT_WORKER_FUNCTION;
    if (!fn) throw new Error("IMPORT_WORKER_FUNCTION is not set");
    await client.send(
      new InvokeCommand({ FunctionName: fn, InvocationType: "Event", Payload: JSON.stringify(job) }),
    );
  },

  /** Start the assistant worker for a new customer message (async; returns immediately). */
  async startAssistant(job: AssistantJob): Promise<void> {
    const fn = process.env.ASSISTANT_WORKER_FUNCTION;
    if (!fn) throw new Error("ASSISTANT_WORKER_FUNCTION is not set");
    await client.send(
      new InvokeCommand({ FunctionName: fn, InvocationType: "Event", Payload: JSON.stringify(job) }),
    );
  },
};
