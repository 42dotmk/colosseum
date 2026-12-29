import { SENATUS_URL } from '@/config';

interface ThumbnailSource {
  thumbnail?: { url?: string } | null;
  thumbnailUrl?: string | null;
}

export function resolveThumbnail(item?: ThumbnailSource | null): string {
  if (!item) {
    return '';
  }

  if (item.thumbnail?.url) {
    if (item.thumbnail.url.startsWith('http')) {
      return item.thumbnail.url;
    }

    return `${SENATUS_URL}${item.thumbnail.url}`;
  }

  return item.thumbnailUrl ?? '';
}
