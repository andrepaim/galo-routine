import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { fetchGaloNews } from '../scripts/galo-matches.mjs';
import { mergeClubNews } from './club-news.mjs';

const project = 'galo-routine-spark';
const database = 'projects/' + project + '/databases/(default)/documents';
const endpoint = 'https://firestore.googleapis.com/v1/' + database;
const path = '/clubFeed/current';

async function publisherToken(refreshToken) {
  const config = await fetch('https://' + project + '.web.app/__/firebase/init.json', { signal: AbortSignal.timeout(10_000) });
  if (!config.ok) throw Error('Firebase Hosting configuration unavailable');
  const { apiKey, projectId } = await config.json();
  if (projectId !== project || !apiKey || !refreshToken) throw Error('Missing feed publisher configuration');
  const response = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(apiKey), {
    method: 'POST',
    body: new URLSearchParams({grant_type: 'refresh_token', refresh_token: refreshToken}),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Error('Publisher sign-in failed (' + response.status + ')');
  const { id_token, user_id } = await response.json();
  if (!id_token || user_id !== 'galo-club-feed') throw Error('Unexpected publisher identity');
  return id_token;
}

function decodeStories(snapshot) {
  const entries = snapshot.fields?.items?.arrayValue?.values ?? [];
  return entries.map(entry => Object.fromEntries(Object.entries(entry.mapValue?.fields ?? {})
    .map(([name, field]) => [name, field.stringValue])));
}

function encodeStory(story) {
  const fields = Object.fromEntries(Object.entries(story).map(([name, value]) => [name, {stringValue: value}]));
  return {mapValue: {fields}};
}

export async function publishHeadlines(token, fresh) {
  const headers = {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'};
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(endpoint + path, {headers, signal: AbortSignal.timeout(15_000)});
    if (!response.ok && response.status !== 404) throw Error('Feed read failed (' + response.status + ')');
    const snapshot = response.ok ? await response.json() : {};
    const current = decodeStories(snapshot);
    const items = mergeClubNews(fresh, current);
    if (!items) throw Error('No valid recent stories. Preserved the previous feed.');
    if (isDeepStrictEqual(current, items)) return 'Current edition already up to date.';
    const write = {
      update: {name: database + path, fields: {items: {arrayValue: {values: items.map(encodeStory)}}}},
      updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
      currentDocument: snapshot.updateTime ? {updateTime: snapshot.updateTime} : {exists: false},
    };
    const result = await fetch(endpoint + ':commit', {
      method: 'POST', headers, body: JSON.stringify({writes: [write]}), signal: AbortSignal.timeout(15_000),
    });
    if (result.ok) return 'Published ' + items.length + ' headlines. Latest publication ' + items[0].publishedAt;
    const error = await result.json();
    if (!['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS'].includes(error.error?.status)) {
      throw Error('Feed write failed (' + result.status + ')');
    }
  }
  throw Error('The feed changed during all three attempts.');
}

export async function refresh(refreshToken) {
  const fresh = await fetchGaloNews();
  if (!fresh.length) throw Error('News sources unavailable. Preserved the previous feed.');
  return publishHeadlines(await publisherToken(refreshToken), fresh);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await refresh(process.env.GALO_NEWS_PUBLISHER));
}
