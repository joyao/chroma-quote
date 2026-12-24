import type {
  MakerWorldInspectResponse,
  MakerWorldProfileSummary,
} from './types';

const ALLOWED_MAKERWORLD_HOSTS = new Set([
  'makerworld.com',
  'www.makerworld.com',
  'makerworld.com.cn',
  'www.makerworld.com.cn',
]);

export interface ParsedMakerWorldUrl {
  canonicalUrl: string;
  modelId: string;
  profileId?: string;
  slugTitle: string;
}

function slugToTitle(slug: string): string {
  const cleaned = slug
    .replace(/^[\d-]+/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(/\s+/)
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

export function parseMakerWorldUrl(rawInput: string): ParsedMakerWorldUrl | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MAKERWORLD_HOSTS.has(host)) return null;

  // Match /models/123456 or /zh/models/123456-some-title or /en/models/123456-some-title
  const modelMatch = parsed.pathname.match(/\/models\/(\d+)(?:-([^/]+))?/i);
  if (!modelMatch) return null;

  const modelId = modelMatch[1];
  const rawSlug = modelMatch[2] ? decodeURIComponent(modelMatch[2]) : '';
  const slugTitle = slugToTitle(rawSlug) || `MakerWorld #${modelId}`;

  // Extract profileId from hash (#profileId-123456) or query (?profileId=123456)
  const hashProfileMatch = parsed.hash.match(/profileId[-=](\d+)/i);
  const queryProfile = parsed.searchParams.get('profileId');
  const profileId = hashProfileMatch?.[1] || queryProfile || undefined;

  const baseHost = host.endsWith('.cn') ? 'makerworld.com.cn' : 'makerworld.com';
  const langMatch = parsed.pathname.match(/^\/([a-z]{2}(?:-[a-z]{2})?)\/models\//i);
  const lang = langMatch?.[1] || 'en';
  const slugPart = rawSlug ? `-${encodeURIComponent(rawSlug)}` : '';
  const hashPart = profileId ? `#profileId-${profileId}` : '';

  return {
    canonicalUrl: `https://${baseHost}/${lang}/models/${modelId}${slugPart}${hashPart}`,
    modelId,
    profileId,
    slugTitle,
  };
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const pattern2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const match = html.match(pattern1) || html.match(pattern2);
  if (!match?.[1]) return undefined;
  return match[1]
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function extractMakerWorldMetadataFromHtml(
  html: string,
  parsed: ParsedMakerWorldUrl
): MakerWorldInspectResponse {
  let title = parsed.slugTitle;
  let coverImage: string | undefined;
  const profiles: MakerWorldProfileSummary[] = [];

  const ogTitle = extractMetaContent(html, 'og:title');
  if (ogTitle) {
    title = ogTitle.replace(/\s*[-|]\s*MakerWorld.*$/i, '').trim() || title;
  }

  const ogImage = extractMetaContent(html, 'og:image');
  if (ogImage && /^https?:\/\//i.test(ogImage)) {
    coverImage = ogImage;
  }

  // Attempt to read public __NEXT_DATA__ print profile stats if exposed
  const nextDataMatch = html.match(
    /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (nextDataMatch?.[1]) {
    try {
      const json = JSON.parse(nextDataMatch[1]) as {
        props?: {
          pageProps?: {
            design?: {
              title?: string;
              cover?: string;
              instances?: Array<{
                id?: number | string;
                title?: string;
                extention?: {
                  modelInfo?: {
                    plates?: Array<{
                      weight?: number;
                      prediction?: number;
                      filaments?: unknown[];
                    }>;
                  };
                };
              }>;
            };
          };
        };
      };

      const design = json?.props?.pageProps?.design;
      if (design?.title) title = String(design.title).trim();
      if (design?.cover && /^https?:\/\//i.test(design.cover)) {
        coverImage = design.cover;
      }

      if (Array.isArray(design?.instances)) {
        for (const inst of design.instances.slice(0, 8)) {
          const plates = inst?.extention?.modelInfo?.plates;
          if (!Array.isArray(plates) || plates.length === 0) continue;

          let weightGrams = 0;
          let printSeconds = 0;
          let maxFilaments = 1;
          for (const plate of plates) {
            weightGrams += Number(plate.weight || 0);
            printSeconds += Number(plate.prediction || 0);
            if (Array.isArray(plate.filaments)) {
              maxFilaments = Math.max(maxFilaments, plate.filaments.length);
            }
          }

          if (weightGrams > 0 || printSeconds > 0) {
            profiles.push({
              profileId: String(inst.id || ''),
              title: String(inst.title || `Profile #${inst.id || ''}`).trim(),
              weightGrams: Math.round(weightGrams * 10) / 10,
              printSeconds: Math.round(printSeconds),
              plateCount: plates.length,
              filamentCount: maxFilaments,
            });
          }
        }
      }
    } catch {
      // Ignore malformed embedded JSON; keep OG/slug metadata
    }
  }

  return {
    valid: true,
    canonicalUrl: parsed.canonicalUrl,
    modelId: parsed.modelId,
    profileId: parsed.profileId,
    title,
    coverImage,
    fetchedMetadata: Boolean(ogTitle || profiles.length > 0),
    profiles,
  };
}
