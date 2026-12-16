'use strict';

const {createHash} = require('node:crypto');
const {contentHash} = require('./article-covers');

const kinds = {
  preview: 'preview', match_preview: 'preview',
  report: 'report', match_report: 'report', score_update: 'report'
};

function occupancyFor(kind) {
  return {preview: 'empty', report: 'full'}[kind];
}

function stadiumFor(fixture, homeTeam) {
  const normalize = value => String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const venue = fixture.venueId || fixture.venue?.id || fixture.venue?.name || fixture.venueName;
  if (venue) return 'venue:' + normalize(venue);
  if (fixture.neutralVenue === true || fixture.neutralGround === true || fixture.neutral === true || fixture.venue?.neutral === true) return 'neutral:unknown';
  const home = normalize(homeTeam);
  return home ? 'home:' + (home === 'azalkmaar' ? 'az' : home) : '';
}

// Keep only the verified provider venue and absolute kickoff for report artwork.
// The same canonical representation is used by discovery and draft persistence.
function registeredVenue(fixture = {}, requiredStatus) {
  const {venue, venueId, date, status} = fixture || {};
  if (status !== requiredStatus || !Number.isSafeInteger(venueId) || venueId <= 0 ||
      !venue || venue.id !== venueId || typeof venue.name !== 'string' ||
      venue.name.trim().length < 2 || venue.name.trim().length > 120 ||
      /[\x00-\x1f]/.test(venue.name) ||
      !Number.isFinite(venue.latitude) || Math.abs(venue.latitude) > 90 ||
      !Number.isFinite(venue.longitude) || Math.abs(venue.longitude) > 180 ||
      (venue.latitude === 0 && venue.longitude === 0) ||
      typeof date !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(date) ||
      !Number.isFinite(Date.parse(date))) return {};
  return {date: new Date(date).toISOString(), status,
    venue: {id: venueId, name: venue.name.trim(), latitude: venue.latitude, longitude: venue.longitude},
    venueId, venueName: venue.name.trim()};
}

function registeredReportVenue(fixture) { return registeredVenue(fixture, 'FT'); }
function registeredPreviewVenue(fixture) { return registeredVenue(fixture, 'NS'); }

function matchImageContext(article, category, clubs, kickoff) {
  const imageKind = Object.hasOwn(kinds, category) ? kinds[category] : undefined;
  if (!imageKind) return {};
  const fixture = article.fixture || article.match || {};
  const stadiumIdentity = stadiumFor(fixture, clubs[0]);
  const stadiumOccupancy = occupancyFor(imageKind);
  const fixtureId = article.matchId || fixture.id || '';
  const kickoffTime = kickoff?.date || fixture.date || fixture.playedAt;
  // Legacy articles have no provider ID. Keep their key scoped to the
  // ordered pairing and kickoff, or to the same copy before and after publication.
  const fixtureIdentity = fixtureId || JSON.stringify([clubs, kickoffTime || contentHash(article)]);
  const imageIdentity = createHash('sha256')
    .update(JSON.stringify([imageKind, fixtureIdentity, stadiumIdentity, stadiumOccupancy]))
    .digest('hex');
  return {imageKind, stadiumOccupancy, stadiumIdentity, imageIdentity};
}

module.exports = {matchImageContext, stadiumFor, occupancyFor, registeredReportVenue, registeredPreviewVenue};
