import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audioFreshnessSummary } from './freshness-report.mjs';

export const marker = '<!-- city-changers:audio-freshness -->';
const title = 'Update the audio edition';

export async function syncAudioReminder({ status, repository, runUrl, deploymentUrl, request }) {
  // Paginate instead of relying on search indexing or creating an issue per push.
  let issue;
  for (let page = 1; ; page++) {
    const issues = await request('GET', `/repos/${repository}/issues?state=all&per_page=100&page=${page}`);
    issue = issues.find(item => !item.pull_request && item.user?.type === 'Bot' && item.body?.startsWith(marker));
    if (issue || issues.length < 100) break;
  }
  if (!issue && !status.stale) return;
  const body = [marker, audioFreshnessSummary(status).replace('(audio/README.md)', `(https://github.com/${repository}/blob/main/audio/README.md)`), '',
    `Latest successful production deployment: [workflow run](${runUrl}) · [site](${deploymentUrl})`, '',
    'This issue is maintained automatically after successful production deployments. It closes when audio is current and reopens if another update is needed.'].join('\n');
  if (!issue) {
    await request('POST', `/repos/${repository}/issues`, { title, body });
  } else {
    await request('PATCH', `/repos/${repository}/issues/${issue.number}`, { body, state: status.stale ? 'open' : 'closed', ...(!status.stale ? { state_reason: 'completed' } : {}) });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const repository = process.env.GITHUB_REPOSITORY;
    await syncAudioReminder({ status: JSON.parse(process.env.AUDIO_STATUS), repository,
      runUrl: `${process.env.GITHUB_SERVER_URL}/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`,
      deploymentUrl: process.env.DEPLOYMENT_URL,
      request: async (method, path, body) => {
        const response = await fetch(`${process.env.GITHUB_API_URL}${path}`, { method,
          headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`GitHub issue update failed (${response.status}): ${await response.text()}`);
        return response.json();
      } });
  } catch (error) {
    console.error('::warning title=Audio reminder not updated::Could not maintain the reminder issue. Check issue permissions and the workflow logs.');
    console.error(error.message);
    process.exitCode = 1;
  }
}
