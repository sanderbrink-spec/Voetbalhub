'use strict';

const {buildArchive, validateArchive} = require('../article-feed-recovery');
const repository = process.env.GITHUB_REPOSITORY || 'sanderbrink-spec/Voetbalhub';
const token = process.env.GITHUB_TOKEN || '';
const branch = process.env.FEED_BACKUP_BRANCH || 'editorial-media';
const path = process.env.FEED_BACKUP_PATH || 'feed-backup.json';
const endpoint = process.env.PUBLIC_ARTICLE_ENDPOINT || 'https://voetbalhub-redactie.onrender.com/articles?view=all';
const api = 'https://api.github.com/repos/'+repository+'/contents/'+path;
const headers = {accept:'application/vnd.github+json', authorization:'Bearer '+token,
  'x-github-api-version':'2022-11-28', 'user-agent':'veldio-feed-backup'};

async function json(url, options = {}) {
  const response = await fetch(url, {...options, signal:AbortSignal.timeout(15000)});
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw Error('HTTP '+response.status+' '+String(value.message || url).slice(0,200));
  return value;
}
async function main() {
  if (!token) throw Error('GITHUB_TOKEN ontbreekt.');
  const feed = await json(endpoint);
  const articles = Array.isArray(feed) ? feed : feed.articles;
  const archive = buildArchive(articles);
  // Refresh priorities even when the archive itself has not changed.
  if (process.env.GITHUB_ACTIONS === 'true') {
    try { require('./stadium-briefs142d').report(archive.articles); }
    catch { console.warn('::warning::Stadionoverzicht ontbreekt. De back-up gaat door.'); }
  }
  let current, sha;
  try {
    const file = await json(api+'?ref='+encodeURIComponent(branch), {headers});
    sha = file.sha;
    current = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    const previous = validateArchive(current);
    const currentIds = new Set(archive.articles.map(article => article.id));
    if (previous.some(article => !currentIds.has(article.id)))
      throw Error('Feedbackup geweigerd: openbare feed mist eerder bewaarde artikelen.');
  } catch (error) {
    if (!/^HTTP 404 /.test(error.message)) throw error;
  }
  if (current?.sha256 === archive.sha256) {
    console.log('Feedbackup ongewijzigd:', archive.count);
    return;
  }
  await json(api, {method:'PUT', headers:{...headers,'content-type':'application/json'}, body:JSON.stringify({
    message:'Bewaar controleerbare openbare Veldio-feed', branch, ...(sha ? {sha} : {}),
    content:Buffer.from(JSON.stringify(archive,null,2)+'\n').toString('base64')
  })});
  console.log('Feedbackup bijgewerkt:', archive.count);
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode=1; });
module.exports = {main};
