/**
 * Czech news briefing: fetch a couple of RSS feeds (public broadcasters by
 * default), dedupe near-identical stories, and have Gemini turn the headlines
 * into a short, calm, family-safe spoken summary. No RSS dependency — a tiny
 * regex parser is plenty for "title + perex".
 */
import { summarize, type GeminiDeps } from "./gemini.js";

interface NewsItem {
  title: string;
  summary: string;
}

function clean(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRss(xml: string, max: number): NewsItem[] {
  const items: NewsItem[] = [];
  for (const block of xml.split(/<item[\s>]/i).slice(1)) {
    const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "");
    if (!title) continue;
    const desc = clean(
      /<description[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? "",
    );
    items.push({ title, summary: desc.slice(0, 240) });
    if (items.length >= max) break;
  }
  return items;
}

async function fetchFeed(url: string, max: number): Promise<NewsItem[]> {
  try {
    const res = await fetch(url, { headers: { "user-agent": "Glassick/0.1" } });
    if (!res.ok) return [];
    return parseRss(await res.text(), max);
  } catch {
    return [];
  }
}

const NEWS_SYSTEM = [
  "Shrň tyto titulky do krátkého mluveného přehledu zpráv v češtině, maximálně 5 vět, neutrálně a klidně.",
  "Vynech násilné, kriminální a tragické detaily i bulvár — má to být vhodné pro rodinu s dětmi.",
  "Nečti URL ani čísla pořadí. Na konci řekni jednou větou zdroj: „Zdroj: Český rozhlas a Česká televize.“",
].join(" ");

export async function newsBriefing(
  feeds: string[],
  maxItems: number,
  deps: GeminiDeps,
): Promise<string> {
  const perFeed = Math.max(3, Math.ceil(maxItems / Math.max(feeds.length, 1)) + 2);
  const all = (await Promise.all(feeds.map((f) => fetchFeed(f, perFeed)))).flat();

  const seen = new Set<string>();
  const unique: NewsItem[] = [];
  for (const it of all) {
    const key = it.title.toLowerCase().slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(it);
    if (unique.length >= maxItems) break;
  }
  if (!unique.length) return "Zprávy se teď nepodařilo načíst.";

  const blob = unique
    .map((it, i) => `${i + 1}. ${it.title}${it.summary ? " — " + it.summary : ""}`)
    .join("\n");
  return summarize(NEWS_SYSTEM, blob, deps);
}
