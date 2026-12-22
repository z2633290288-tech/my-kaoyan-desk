import { chromium } from "playwright";

export function launchBrowser() {
  const options = { headless: true };
  if (process.env.PLAYWRIGHT_CHANNEL) options.channel = process.env.PLAYWRIGHT_CHANNEL;
  return chromium.launch(options);
}
