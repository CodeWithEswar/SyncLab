import { createHash } from 'node:crypto';
import type { PublicIncidentSummary } from './types.js';

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function computeFeedEtag(xml: string): string {
  return `"${createHash('sha256').update(xml, 'utf8').digest('hex').slice(0, 16)}"`;
}

export interface FeedBuildOptions {
  readonly siteUrl: string;
  readonly updatedAt: string;
  readonly items: readonly PublicIncidentSummary[];
}

export function buildRssFeed(options: FeedBuildOptions): string {
  const base = options.siteUrl.replace(/\/+$/, '');
  const statusUrl = `${base}/status`;
  const lastBuildDate = new Date(options.updatedAt).toUTCString();

  const entries = options.items
    .map((item) => {
      const link = `${statusUrl}/incidents/${encodeURIComponent(item.id)}`;
      const pubDate = new Date(item.latestUpdate?.publishedAt ?? item.updatedAt).toUTCString();
      const summary = item.latestUpdate?.message ?? `${item.kind} status: ${item.status}`;
      const category = item.kind === 'maintenance' ? 'Maintenance' : `Incident (${item.impact})`;
      return [
        '    <item>',
        `      <title>${escapeXml(`[${item.status.toUpperCase()}] ${item.title}`)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(`synclab-status:${item.id}:${item.updatedAt}`)}</guid>`,
        `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
        `      <category>${escapeXml(category)}</category>`,
        `      <description>${escapeXml(summary)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>SyncLab Status</title>',
    `    <link>${escapeXml(statusUrl)}</link>`,
    '    <description>Public infrastructure availability, incidents, and maintenance updates for SyncLab.</description>',
    '    <language>en-us</language>',
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${statusUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    entries,
    '  </channel>',
    '</rss>',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

export function buildAtomFeed(options: FeedBuildOptions): string {
  const base = options.siteUrl.replace(/\/+$/, '');
  const statusUrl = `${base}/status`;

  const entries = options.items
    .map((item) => {
      const link = `${statusUrl}/incidents/${encodeURIComponent(item.id)}`;
      const updated = new Date(item.latestUpdate?.publishedAt ?? item.updatedAt).toISOString();
      const published = new Date(item.startedAt).toISOString();
      const summary = item.latestUpdate?.message ?? `${item.kind} status: ${item.status}`;
      return [
        '  <entry>',
        `    <title>${escapeXml(`[${item.status.toUpperCase()}] ${item.title}`)}</title>`,
        `    <id>${escapeXml(`urn:synclab:status:${item.id}:${item.updatedAt}`)}</id>`,
        `    <link href="${escapeXml(link)}" />`,
        `    <published>${escapeXml(published)}</published>`,
        `    <updated>${escapeXml(updated)}</updated>`,
        `    <summary type="text">${escapeXml(summary)}</summary>`,
        '  </entry>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <title>SyncLab Status</title>',
    '  <subtitle>Public infrastructure availability, incidents, and maintenance updates for SyncLab.</subtitle>',
    `  <id>${escapeXml(`${statusUrl}/atom.xml`)}</id>`,
    `  <link href="${escapeXml(statusUrl)}" />`,
    `  <link href="${escapeXml(`${statusUrl}/atom.xml`)}" rel="self" type="application/atom+xml" />`,
    `  <updated>${escapeXml(new Date(options.updatedAt).toISOString())}</updated>`,
    '  <author><name>SyncLab Monitoring</name></author>',
    entries,
    '</feed>',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}
