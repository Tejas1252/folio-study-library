import type { BookPage } from "./books";

export type SectionPhoto = {
  url: string;
  creditUrl: string;
  author: string;
  license: string;
  alt: string;
};

const headers = { "User-Agent": "FolioResearchLibrary/1.0 (educational reading app)" };
type WikiResult<T> = { query?: { pages?: T[] } };
type PageImage = { title: string; pageimage?: string; images?: { title: string }[] };
type Metadata = Record<string, { value: string }>;
type CommonsImage = { title: string; imageinfo?: { thumburl?: string; thumbwidth?: number; thumbheight?: number; extmetadata?: Metadata }[] };

async function wiki<T>(host: string, parameters: Record<string, string>) {
  const url = new URL(`https://${host}/w/api.php`);
  url.search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...parameters }).toString();
  const result = await fetch(url, { headers, signal: AbortSignal.timeout(6500) });
  if (!result.ok) return [];
  const data = await result.json() as WikiResult<T>;
  return data.query?.pages ?? [];
}

function text(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&(amp|quot|lt|gt|nbsp|#39);/g, (_, entity: string) => {
    const entities: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", nbsp: " ", "#39": "'" };
    return entities[entity];
  }).replace(/\s+/g, " ").trim();
}

export async function sectionPhotos(pages: BookPage[]) {
  const sources = await Promise.all(["en.wikipedia.org", "en.wikibooks.org"].map(async host => {
    const sections = pages.filter(page => new URL(page.url).hostname === host && !page.title.includes("|"));
    if (!sections.length) return [];
    const found = await wiki<PageImage>(host, {
      prop: "pageimages|images", piprop: "name", pilicense: "free", imlimit: "max",
      titles: sections.map(page => page.title).join("|"),
    }).catch(() => []);
    return found.flatMap(image => {
      const source = sections.find(section => section.title === image.title);
      if (!source) return [];
      const filenames = [image.pageimage ?? "", ...(image.images ?? []).map(item => item.title.replace(/^File:/, ""))]
        .filter(name => /\.jpe?g$/i.test(name) && !/\b(?:logo|flag|icon)\b/i.test(name));
      return [...new Set(filenames.map(name => name.replaceAll("_", " ")))].slice(0, 3)
        .map(filename => ({ source, filename }));
    });
  }));
  const matches = sources.flat();
  const photos = new Map<string, SectionPhoto>();
  if (!matches.length) return photos;
  const commons = await wiki<CommonsImage>("commons.wikimedia.org", {
    prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "500",
    iiextmetadatafilter: "Artist|Attribution|LicenseShortName|Restrictions",
    titles: [...new Set(matches.map(match => "File:" + match.filename))].join("|"),
  }).catch(() => []);
  const files = new Map(commons.map(file => [file.title.replaceAll("_", " "), file.imageinfo?.[0]]));
  const usedPhotos = new Set<string>();
  for (const { source, filename } of matches) {
    if (photos.has(source.url) || usedPhotos.has(filename)) continue;
    const info = files.get(("File:" + filename).replaceAll("_", " "));
    const url = info?.thumburl;
    const license = info?.extmetadata?.LicenseShortName?.value ?? "";
    const author = text(info?.extmetadata?.Attribution?.value || info?.extmetadata?.Artist?.value || "");
    if (!url || !/^https:\/\/(?:thumb|upload)\.wikimedia\.org\/wikipedia\/commons\//.test(url) ||
        Math.min(info?.thumbwidth ?? 0, info?.thumbheight ?? 0) < 100 ||
        !/^(?:CC BY(?:-SA)? \d\.\d|CC0|Public domain)$/i.test(license) ||
        author.length > 300 || (!author && /^CC BY/i.test(license)) || info?.extmetadata?.Restrictions?.value) continue;
    usedPhotos.add(filename);
    photos.set(source.url, {
      url: url.split("?")[0].replace("https://thumb.wikimedia.org/", "https://upload.wikimedia.org/"), author, license,
      creditUrl: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(filename.replaceAll(" ", "_")),
      alt: filename.replace(/\.jpe?g$/i, "").replaceAll("_", " "),
    });
  }
  return photos;
}

export async function downloadPhoto(photo: SectionPhoto) {
  try {
    const response = await fetch(photo.url, { headers, signal: AbortSignal.timeout(6500), redirect: "manual" });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg")) {
      console.warn("Folio photo download unavailable", response.status, response.headers.get("content-type"));
      return;
    }
    const maxBytes = 512_000;
    if (Number(response.headers.get("content-length")) > maxBytes || !response.body) return;
    const reader = response.body.getReader();
    const buffer = new Uint8Array(maxBytes);
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (bytes + value.length > maxBytes) {
        await reader.cancel();
        return;
      }
      buffer.set(value, bytes);
      bytes += value.length;
    }
    const data = buffer.subarray(0, bytes);
    if (data[0] !== 255 || data[1] !== 216) return;
    for (let offset = 2; offset + 9 < data.length && data[offset] === 255;) {
      const marker = data[offset + 1];
      const size = data[offset + 2] * 256 + data[offset + 3];
      if (size < 2 || offset + 2 + size > data.length || marker === 218) return;
      if (marker === 192 || marker === 193 || marker === 194) {
        const height = data[offset + 5] * 256 + data[offset + 6];
        const width = data[offset + 7] * 256 + data[offset + 8];
        const components = data[offset + 9];
        if (!width || !height || data[offset + 4] !== 8 || (components !== 1 && components !== 3)) return;
        return { photo, data, width, height, grayscale: components === 1 };
      }
      offset += 2 + size;
    }
  } catch (failure) {
    console.warn("Folio photo download failed", failure);
  }
}
