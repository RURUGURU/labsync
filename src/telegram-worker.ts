import {createService} from "./runtime.js";
import {serveTelegramBot} from "./telegram.js";

async function main(): Promise<void> {
  await serveTelegramBot(createService());
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
