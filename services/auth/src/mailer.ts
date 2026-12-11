import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { config } from "./config";

let client: SESv2Client | undefined;

/** Sends sign-in codes with Amazon SES. Never log the code or the address. */
export const mailer = {
  async sendCode(to: string, code: string): Promise<void> {
    client ??= new SESv2Client({});
    const text =
      `Your sign-in code is ${code}\n\n` +
      `It expires in 10 minutes. If you did not try to sign in, you can ignore this email.`;
    const html =
      `<p>Your sign-in code is</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>` +
      `<p>It expires in 10 minutes. If you did not try to sign in, you can ignore this email.</p>`;
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: config().fromEmail,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: `${code} is your sign-in code`, Charset: "UTF-8" },
            Body: { Text: { Data: text, Charset: "UTF-8" }, Html: { Data: html, Charset: "UTF-8" } },
          },
        },
      }),
    );
  },
};
