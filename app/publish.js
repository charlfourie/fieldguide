// Publishes the map file straight to the person's own GitHub repository, from their browser.
// There is no server in between: the access token goes to api.github.com and nowhere else.
const API = 'https://api.github.com';
const FILE = 'map.json';

// Accepts yourname/my-map, or the address of the repository. Gives null for anything else.
export function repoName(text) {
  const [, owner, name] = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([a-z\d][a-z\d-]*)\/([\w.-]+)(?:[/?#].*)?$/i.exec(String(text ?? '').trim()) ?? [];
  const tidy = name?.replace(/\.git$/i, '');
  return tidy && !/^\.+$/.test(tidy) ? `${owner}/${tidy}` : null;
}

// Which repository a github.io address belongs to. Null for other addresses, such as your own domain.
export function repoOfSite(address) {
  const { hostname, pathname } = new URL(address);
  const owner = /^([a-z\d-]+)\.github\.io$/i.exec(hostname)?.[1];
  if (!owner) return null;
  const folder = pathname.split('/').slice(1, -1)[0];
  return `${owner}/${folder ?? hostname}`;
}

// GitHub's page for a new token, filled in as far as GitHub allows. The person still picks the repository there. The repository may be unknown.
export function tokenPage(repo) {
  const [owner, name] = (repo ?? 'yourname/my-map').split('/');
  const fields = { name: `Field Guide ${name}`.slice(0, 40), description: 'Publishes a map from its setup page.', ...(repo && { target_name: owner }), expires_in: 365, contents: 'write' };
  return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams(fields)}`;
}

// The same fingerprint that Git gives a file, so that a file can be compared with the one on GitHub.
export async function fingerprint(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const whole = new Uint8Array(head.length + bytes.byteLength);
  whole.set(head);
  whole.set(new Uint8Array(bytes), head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', whole))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function base64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// An error whose message can be shown as it is.
export class PublishError extends Error {}

async function ask(path, token, { accept = 'application/vnd.github+json', missingIsFine = false, ...options } = {}) {
  let answer;
  try {
    answer = await fetch(`${API}/repos/${path}`, { ...options, cache: 'no-store', headers: { accept, authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28' } });
  } catch {
    throw new PublishError('GitHub could not be reached. Check your connection and try again.');
  }
  if (answer.ok || (missingIsFine && answer.status === 404)) return answer;
  const { status } = answer;
  if (status === 401) throw new PublishError('GitHub does not accept this token. It may have expired. Make a new one and paste it here.');
  if (status === 429 || (status === 403 && answer.headers.get('x-ratelimit-remaining') === '0')) throw new PublishError('GitHub is asking for a break after many requests. Try again later.');
  if (options.method === 'PUT' && (status === 403 || status === 404)) throw new PublishError('This token may not change the repository. When you make it, choose the repository under “Repository access”, and give “Contents” read and write access.');
  if (status === 404) throw new PublishError('GitHub can’t find this repository. Check the name, and that the token was made for it.');
  if (status === 409) throw new PublishError('The map on GitHub changed at the same moment. Publish again to see what to do.');
  const { message } = await answer.json().catch(() => ({}));
  throw new PublishError(`GitHub could not do this (${status}${message ? `: ${message}` : ''}).`);
}

// Saves the text as map.json on the repository's main branch. `base` is the fingerprint of the published file that
// the draft came from. If GitHub has another file by now, nothing is saved and the answer holds that file instead.
export async function publish({ repo, token, text, base }) {
  if (!globalThis.crypto?.subtle) throw new PublishError('Publishing needs a secure page. Open this page with https:// in front of the address.');
  if (!/^\w+$/.test(token)) throw new PublishError('This does not look like a GitHub token. It is one long word that starts with github_pat_.');
  const { full_name: name, default_branch: branch } = await (await ask(repo, token)).json();
  const file = `${name}/contents/${FILE}`;
  const current = await ask(`${file}?ref=${encodeURIComponent(branch)}`, token, { accept: 'application/vnd.github.raw+json', missingIsFine: true });
  const theirs = current.ok ? await current.arrayBuffer() : null;
  const sha = theirs ? await fingerprint(theirs) : undefined;
  const bytes = new TextEncoder().encode(text);
  const mine = await fingerprint(bytes);
  if (sha === mine) return { result: 'same', sha };
  if (sha && sha !== base) return { result: 'changed', sha, text: new TextDecoder().decode(theirs) };
  await ask(file, token, { method: 'PUT', body: JSON.stringify({ message: 'Update the map from the setup page', content: base64(bytes), branch, sha }) });
  return { result: 'published', sha: mine };
}
