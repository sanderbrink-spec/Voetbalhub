'use strict';

const crypto = require('node:crypto');
const DEFAULT_ARCHIVE_URL = 'https://raw.githubusercontent.com/sanderbrink-spec/Voetbalhub/editorial-media/feed-backup.json';

function checksum(articles) {
  return crypto.createHash('sha256').update(JSON.stringify(articles)).digest('hex');
}
function canonical(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function validateArticles(articles) {
  if (!Array.isArray(articles) || !articles.length || articles.length > 2000)
    throw Error('FEED_BACKUP_INVALID_COUNT');
  const ids = new Set(), headlines = new Set(), matches = new Set();
  for (const article of articles) {
    if (!article || article.status !== 'published' || !/^[0-9a-f-]{36}$/i.test(article.id || '') ||
        !article.headline || !Array.isArray(article.body) || !article.body.length ||
        !Number.isFinite(Date.parse(article.publishedAt || '')) ||
        !['cleared','licensed','not_needed'].includes(article.imageRights))
      throw Error('FEED_BACKUP_INVALID_ARTICLE');
    if (ids.has(article.id)) throw Error('FEED_BACKUP_DUPLICATE_ID');
    ids.add(article.id);
    const headline = canonical(article.headline);
    if (headlines.has(headline)) throw Error('FEED_BACKUP_DUPLICATE_HEADLINE');
    headlines.add(headline);
    if (article.match) {
      const match = [article.match.playedAt, canonical(article.match.homeTeam), canonical(article.match.awayTeam)].join('|');
      if (matches.has(match)) throw Error('FEED_BACKUP_DUPLICATE_MATCH');
      matches.add(match);
    }
  }
  return articles;
}
function buildArchive(articles, generatedAt = new Date().toISOString()) {
  const safe = validateArticles(articles);
  return {version:1, generatedAt, count:safe.length, sha256:checksum(safe), articles:safe};
}
function validateArchive(value) {
  if (!value || value.version !== 1 || !Number.isFinite(Date.parse(value.generatedAt || '')))
    throw Error('FEED_BACKUP_INVALID_MANIFEST');
  const articles = validateArticles(value.articles);
  if (value.count !== articles.length || value.sha256 !== checksum(articles))
    throw Error('FEED_BACKUP_CHECKSUM_MISMATCH');
  return articles;
}
async function restore(client, {fetchImpl = fetch, archiveUrl = DEFAULT_ARCHIVE_URL, logger = console} = {}) {
  const response = await fetchImpl(archiveUrl, {headers:{accept:'application/json'}, signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('FEED_BACKUP_UNAVAILABLE_'+response.status);
  const articles = validateArchive(await response.json());
  let restored = 0;
  for (const article of articles) {
    const result = await client.set('article:'+article.id, JSON.stringify(article), {NX:true});
    if (result !== null) restored++;
  }
  logger.info('Durable article backup checked:', articles.length, 'restored:', restored);
  return {checked:articles.length, restored};
}

module.exports = {DEFAULT_ARCHIVE_URL, buildArchive, checksum, restore, validateArchive, validateArticles};
