import { dirname, resolve } from 'node:path';
import { hashFile } from '../server/src/resource-integrity.ts';

export async function checkBrowser(browser, onFailure) {
  const executable = process.env.PROMPT_OPTIMIZER_CHROME || browser.path;
  const { 'chrome.exe': executableHash, ...companions } = browser.files;
  for (const [name, expected] of Object.entries({ 'chrome.exe': executableHash, ...companions })) {
    const path = name === 'chrome.exe' ? executable : resolve(dirname(executable), name);
    let actual;
    try {
      actual = await hashFile(path);
    } catch (error) {
      onFailure(error.message);
      continue;
    }
    if (actual !== expected) onFailure('SHA-256 불일치 ' + path);
  }
  return executable;
}
